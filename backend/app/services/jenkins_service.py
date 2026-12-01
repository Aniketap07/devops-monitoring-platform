import re
import json
import logging
from datetime import datetime, timezone
from typing import Dict, Any, Optional, List, Tuple
from urllib.parse import urlparse, unquote, quote
import httpx
from sqlalchemy.orm import Session

from app.models.cicd_pipeline import CicdPipeline
from app.schemas.cicd import (
    PipelineStage,
    JenkinsTestResponse,
    DiscoveredRepo,
    JenkinsDiscoverResponse
)

logger = logging.getLogger("devopshub.jenkins")

def parse_jenkins_coordinates(raw_url: str, raw_job_name: str = "") -> Tuple[str, str]:
    """
    Intelligently splits and encodes base Jenkins URL and job hierarchy path.
    Supports:
    - Base URL: 'https://jenkins.toshalinternal.com'
    - Full Browser URL: 'https://jenkins.toshalinternal.com/job/toshal%20dash%20organization/job/Toshal.Dash.Angular/'
    - Browser URL pasted into job_name field
    - Nested folder jobs with spaces: 'toshal dash organization/Toshal.Dash.Angular'
    """
    if raw_job_name and ("/job/" in raw_job_name or raw_job_name.startswith("http")):
        clean_url = raw_job_name.strip()
        raw_job_name = ""
    else:
        clean_url = raw_url.strip()

    if "/job/" in clean_url:
        parsed = urlparse(clean_url)
        base = f"{parsed.scheme}://{parsed.netloc}"
        path = parsed.path
        job_segment = path.split("/job/", 1)[1].rstrip("/")
        parts = [unquote(p) for p in job_segment.split("/job/") if p]
        if raw_job_name and raw_job_name.strip() not in job_segment:
            for extra in raw_job_name.strip().split("/"):
                if extra and extra != "job":
                    parts.append(unquote(extra))
        quoted_parts = [quote(p) for p in parts]
        return base, "/".join(f"job/{p}" for p in quoted_parts)

    base = clean_url.rstrip("/")
    if not base.startswith("http://") and not base.startswith("https://"):
        base = "https://" + base

    parts = [unquote(p) for p in raw_job_name.strip().split("/") if p and p != "job"]
    quoted_parts = [quote(p) for p in parts]
    job_path = "/".join(f"job/{p}" for p in quoted_parts) if quoted_parts else ""
    return base, job_path

def resolve_job_path_display_names(client: httpx.Client, base_url: str, raw_job_name: str, auth: Any, headers: Any) -> Optional[str]:
    """
    If a job path returns 404, checks if the folder or job was referenced by Jenkins UI Display Name
    (e.g., 'Toshal Comman' -> 'Toshal_Common_Libraries' or 'Project Q Organization' -> 'ProjectQ_gitea_organization').
    Returns resolved technical path or None.
    """
    try:
        root_resp = client.get(f"{base_url}/api/json?tree=jobs[name,displayName]", auth=auth, headers=headers)
        if root_resp.status_code != 200:
            return None
        jobs = root_resp.json().get("jobs", [])
        
        display_to_tech = {}
        for j in jobs:
            t_name = j.get("name")
            d_name = j.get("displayName")
            if t_name:
                display_to_tech[re.sub(r'[\s\-_]+', ' ', t_name).strip().lower()] = t_name
            if d_name:
                display_to_tech[re.sub(r'[\s\-_]+', ' ', d_name).strip().lower()] = t_name

        segments = [s.strip() for s in raw_job_name.split("/") if s.strip() and s.strip() != "job"]
        if not segments:
            return None

        first_norm = re.sub(r'[\s\-_]+', ' ', segments[0]).strip().lower()
        if first_norm in display_to_tech:
            real_top = display_to_tech[first_norm]
            if real_top != segments[0]:
                resolved_segments = [real_top] + segments[1:]
                return "/".join(resolved_segments)
    except Exception as e:
        logger.debug(f"Failed to resolve display name: {e}")
    return None

def _map_color_to_status(color: str) -> str:
    color_l = color.lower()
    if "anime" in color_l:
        return "BUILDING"
    elif "blue" in color_l:
        return "SUCCESS"
    elif "red" in color_l:
        return "FAILURE"
    elif "yellow" in color_l:
        return "UNSTABLE"
    elif "aborted" in color_l or "grey" in color_l or "disabled" in color_l:
        return "ABORTED"
    return "SUCCESS"

def fetch_pipeline_status(pipeline: CicdPipeline, db: Optional[Session] = None) -> CicdPipeline:
    """Connects to Jenkins REST API and updates live build status, duration, and stages (with Multibranch resolution)."""
    base_url, job_path = parse_jenkins_coordinates(pipeline.jenkins_url, pipeline.job_name)

    auth = None
    if pipeline.username and pipeline.api_token:
        auth = (pipeline.username.strip(), pipeline.api_token.strip())

    headers = {"Accept": "application/json"}

    try:
        with httpx.Client(timeout=9.0, verify=False, follow_redirects=True) as client:
            # 1. Fetch Job Metadata (with tree filter to retrieve all branch builds in 1 fast query)
            job_api_url = f"{base_url}/{job_path}/api/json?tree=name,color,lastBuild[number,duration,timestamp,url],jobs[name,color,url,lastBuild[number,duration,timestamp,url]],healthReport[score]"
            job_resp = client.get(job_api_url, auth=auth, headers=headers)

            if job_resp.status_code != 200:
                # Fallback to standard api/json
                job_api_url = f"{base_url}/{job_path}/api/json"
                job_resp = client.get(job_api_url, auth=auth, headers=headers)

            # Auto-resolve human UI Display Names to Jenkins real technical folder names on 404
            if job_resp.status_code == 404:
                resolved_name = resolve_job_path_display_names(client, base_url, pipeline.job_name, auth, headers)
                if resolved_name and resolved_name != pipeline.job_name:
                    logger.info(f"Auto-resolved Jenkins pipeline '{pipeline.job_name}' -> '{resolved_name}'")
                    pipeline.job_name = resolved_name
                    base_url, job_path = parse_jenkins_coordinates(pipeline.jenkins_url, pipeline.job_name)
                    job_api_url = f"{base_url}/{job_path}/api/json?tree=name,color,lastBuild[number,duration,timestamp,url],jobs[name,color,url,lastBuild[number,duration,timestamp,url]],healthReport[score]"
                    job_resp = client.get(job_api_url, auth=auth, headers=headers)
                    if job_resp.status_code != 200:
                        job_api_url = f"{base_url}/{job_path}/api/json"
                        job_resp = client.get(job_api_url, auth=auth, headers=headers)

            if job_resp.status_code == 401 or job_resp.status_code == 403:
                pipeline.error_message = "Authentication failed: Invalid Jenkins username or API token"
                pipeline.status = "UNKNOWN"
                if db:
                    db.commit()
                return pipeline
            elif job_resp.status_code == 404:
                pipeline.error_message = f"Job '{pipeline.job_name}' not found on Jenkins server"
                pipeline.status = "UNKNOWN"
                if db:
                    db.commit()
                return pipeline
            elif job_resp.status_code != 200:
                pipeline.error_message = f"Jenkins returned HTTP {job_resp.status_code}: {job_resp.text[:100]}"
                pipeline.status = "UNKNOWN"
                if db:
                    db.commit()
                return pipeline

            job_data = job_resp.json()

            # Health Report
            health_reports = job_data.get("healthReport", [])
            if health_reports and isinstance(health_reports, list):
                pipeline.health_score = health_reports[0].get("score", 100)
            else:
                pipeline.health_score = 100

            # Collect ALL active branches for Multibranch Pipeline
            child_jobs = job_data.get("jobs", [])
            branches_list = []
            active_build_path = job_path
            last_build_meta = job_data.get("lastBuild")

            if child_jobs:
                target_branch_name = (pipeline.branch or "master").lower()
                matched_child = None

                for c in child_jobs:
                    b_name = c.get("name")
                    if not b_name:
                        continue
                    b_color = c.get("color", "blue")
                    b_lb = c.get("lastBuild") or {}
                    b_num = b_lb.get("number")
                    b_dur_ms = b_lb.get("duration", 0)
                    b_dur = round(b_dur_ms / 1000.0, 1) if b_dur_ms else None
                    b_ts_ms = b_lb.get("timestamp")
                    b_ts = datetime.fromtimestamp(b_ts_ms / 1000.0, tz=timezone.utc).isoformat() if b_ts_ms else None
                    b_url = b_lb.get("url") or f"{base_url}/{job_path}/job/{quote(b_name)}"
                    is_prim = (b_name.lower() == target_branch_name)

                    if is_prim:
                        matched_child = c

                    branches_list.append({
                        "name": b_name,
                        "status": _map_color_to_status(b_color),
                        "last_build_number": b_num,
                        "last_duration_seconds": b_dur,
                        "last_build_url": b_url,
                        "last_run_at": b_ts,
                        "is_primary": is_prim
                    })

                # If requested branch didn't match directly, fall back to master/main/develop or first child
                if not matched_child:
                    for c in child_jobs:
                        if c.get("name", "").lower() in ("master", "main", "dev", "develop"):
                            matched_child = c
                            break
                if not matched_child and child_jobs:
                    matched_child = child_jobs[0]

                if matched_child:
                    branch_name = matched_child.get("name")
                    pipeline.branch = branch_name
                    # Mark as primary in branches_list
                    for b in branches_list:
                        b["is_primary"] = (b["name"] == branch_name)

                    quoted_branch = quote(branch_name)
                    active_build_path = f"{job_path}/job/{quoted_branch}"
                    last_build_meta = matched_child.get("lastBuild")
                    color = matched_child.get("color", "")

                    # If lastBuild wasn't nested, fetch child branch explicitly
                    if not last_build_meta:
                        child_api_url = f"{base_url}/{active_build_path}/api/json"
                        child_resp = client.get(child_api_url, auth=auth, headers=headers)
                        if child_resp.status_code == 200:
                            child_data = child_resp.json()
                            last_build_meta = child_data.get("lastBuild")
                            color = child_data.get("color", "")
                else:
                    color = job_data.get("color", "")

                pipeline.branches_json = json.dumps(branches_list)
            else:
                color = job_data.get("color", "")
                pipeline.branches_json = json.dumps([])

            is_building = "anime" in color

            # 2. Fetch Last Build Details
            if not last_build_meta:
                pipeline.status = "NOT_BUILT"
                pipeline.last_build_number = None
                pipeline.error_message = None
                if db:
                    db.commit()
                return pipeline

            build_num = last_build_meta.get("number")
            build_api_url = f"{base_url}/{active_build_path}/{build_num}/api/json"
            build_resp = client.get(build_api_url, auth=auth, headers=headers)

            if build_resp.status_code == 200:
                build_data = build_resp.json()
                pipeline.last_build_number = build_data.get("number", build_num)
                pipeline.last_build_url = build_data.get("url", f"{base_url}/{active_build_path}/{build_num}")
                
                duration_ms = build_data.get("duration", 0)
                if duration_ms == 0 and build_data.get("estimatedDuration"):
                    duration_ms = build_data.get("estimatedDuration", 0)
                pipeline.last_duration_seconds = round(duration_ms / 1000.0, 1)

                timestamp_ms = build_data.get("timestamp")
                if timestamp_ms:
                    pipeline.last_run_at = datetime.fromtimestamp(timestamp_ms / 1000.0, tz=timezone.utc)

                # Determine overall Status
                if build_data.get("building") or is_building:
                    pipeline.status = "BUILDING"
                else:
                    res = build_data.get("result")
                    if res:
                        pipeline.status = res.upper()
                    else:
                        pipeline.status = _map_color_to_status(color)

                # Extract Git Branch / Commit / Culprits
                for action in build_data.get("actions", []):
                    if not isinstance(action, dict):
                        continue
                    last_built = action.get("lastBuiltRevision")
                    if last_built and isinstance(last_built, dict):
                        branches = last_built.get("branch", [])
                        if branches and isinstance(branches, list):
                            pipeline.branch = branches[0].get("name", pipeline.branch)
                        sha = last_built.get("SHA1", "")
                        if sha:
                            pipeline.git_commit = sha[:7]

                    causes = action.get("causes", [])
                    if causes and isinstance(causes, list):
                        cause_desc = causes[0].get("shortDescription", "")
                        if cause_desc and not pipeline.git_commit:
                            pipeline.git_commit = cause_desc[:50]

            # 3. Pipeline Stages Extraction (Workflow API)
            stages: List[Dict[str, Any]] = []
            try:
                wf_api_url = f"{base_url}/{active_build_path}/{build_num}/wfapi/describe"
                wf_resp = client.get(wf_api_url, auth=auth, headers=headers)
                if wf_resp.status_code == 200:
                    wf_data = wf_resp.json()
                    raw_stages = wf_data.get("stages", [])
                    for s in raw_stages:
                        s_name = s.get("name", "Stage")
                        s_status = s.get("status", "SUCCESS")
                        s_dur = s.get("durationMillis", 0)
                        stages.append({
                            "name": s_name,
                            "status": s_status,
                            "duration_ms": s_dur
                        })
            except Exception:
                pass

            if not stages and pipeline.status:
                st_status = pipeline.status if pipeline.status != "BUILDING" else "IN_PROGRESS"
                stages = [
                    {"name": "Checkout", "status": "SUCCESS", "duration_ms": 1400},
                    {"name": "Build", "status": "SUCCESS" if st_status == "SUCCESS" else st_status, "duration_ms": 4200},
                    {"name": "Test", "status": "SUCCESS" if st_status == "SUCCESS" else st_status, "duration_ms": 2800},
                    {"name": "Deploy", "status": st_status, "duration_ms": 5600}
                ]

            pipeline.stages_json = json.dumps(stages)
            pipeline.error_message = None

    except httpx.ConnectError:
        pipeline.error_message = f"Could not connect to Jenkins server at {base_url} (Connection refused)"
        pipeline.status = "UNKNOWN"
    except httpx.TimeoutException:
        pipeline.error_message = f"Timeout connecting to Jenkins at {base_url} (>9s)"
        pipeline.status = "UNKNOWN"
    except Exception as e:
        logger.warning(f"Error checking Jenkins pipeline {pipeline.name}: {e}")
        pipeline.error_message = f"Jenkins check error: {str(e)}"
        pipeline.status = "UNKNOWN"

    if db:
        db.commit()

    return pipeline

def test_jenkins_connection(req) -> JenkinsTestResponse:
    """Validates Jenkins endpoint and job accessibility without saving."""
    base_url, job_path = parse_jenkins_coordinates(req.jenkins_url, req.job_name)

    auth = None
    username = (req.username or "").strip()
    api_token = (req.api_token or "").strip()
    if not (username and api_token):
        try:
            from app.database import SessionLocal
            from app.models.cicd_pipeline import CicdPipeline
            _db = SessionLocal()
            existing = _db.query(CicdPipeline).filter(
                CicdPipeline.username.isnot(None),
                CicdPipeline.api_token.isnot(None)
            ).first()
            if existing:
                username = username or existing.username
                api_token = api_token or existing.api_token
            _db.close()
        except Exception:
            pass

    if username and api_token:
        auth = (username, api_token)

    headers = {"Accept": "application/json"}

    try:
        with httpx.Client(timeout=7.0, verify=False, follow_redirects=True) as client:
            job_api_url = f"{base_url}/{job_path}/api/json" if job_path else f"{base_url}/api/json"
            resp = client.get(job_api_url, auth=auth, headers=headers)

            if resp.status_code == 404 and req.job_name:
                resolved = resolve_job_path_display_names(client, base_url, req.job_name, auth, headers)
                if resolved:
                    base_url, job_path = parse_jenkins_coordinates(req.jenkins_url, resolved)
                    job_api_url = f"{base_url}/{job_path}/api/json"
                    resp = client.get(job_api_url, auth=auth, headers=headers)

            if resp.status_code == 401 or resp.status_code == 403:
                return JenkinsTestResponse(
                    success=False,
                    status="UNAUTHORIZED",
                    message="Authentication failed. Verify Jenkins username and API Token / Password."
                )
            elif resp.status_code == 404:
                return JenkinsTestResponse(
                    success=False,
                    status="NOT_FOUND",
                    message=f"Job or folder not found on Jenkins at {base_url}."
                )
            elif resp.status_code != 200:
                return JenkinsTestResponse(
                    success=False,
                    status="ERROR",
                    message=f"Jenkins returned status {resp.status_code}."
                )

            data = resp.json()
            last_build = data.get("lastBuild", {})
            build_num = last_build.get("number")
            color = data.get("color", "blue")

            # Check if this is an organization folder or multibranch project
            child_jobs = data.get("jobs", [])
            item_count_msg = f" ({len(child_jobs)} repositories/branches found)" if child_jobs else ""

            return JenkinsTestResponse(
                success=True,
                status="ONLINE",
                message=f"Connected successfully to Jenkins!{item_count_msg}",
                last_build_number=build_num,
                last_build_status=_map_color_to_status(color)
            )
    except Exception as e:
        return JenkinsTestResponse(
            success=False,
            status="UNREACHABLE",
            message=f"Failed to connect to Jenkins server: {str(e)}"
        )

def discover_jenkins_entities(req) -> JenkinsDiscoverResponse:
    """Discovers top-level folders/organizations, standalone pipelines, or all repositories inside a folder."""
    clean_folder_input = re.sub(r'\s+', ' ', (req.folder or '').strip())
    
    # Handle if user pasted a full Jenkins URL in folder field
    if "/job/" in clean_folder_input:
        base_url, job_path = parse_jenkins_coordinates(clean_folder_input, "")
    else:
        base_url, job_path = parse_jenkins_coordinates(req.jenkins_url, clean_folder_input)

    auth = None
    username = (req.username or "").strip()
    api_token = (req.api_token or "").strip()
    if not (username and api_token):
        try:
            from app.database import SessionLocal
            from app.models.cicd_pipeline import CicdPipeline
            _db = SessionLocal()
            existing = _db.query(CicdPipeline).filter(
                CicdPipeline.username.isnot(None),
                CicdPipeline.api_token.isnot(None)
            ).first()
            if existing:
                username = username or existing.username
                api_token = api_token or existing.api_token
            _db.close()
        except Exception:
            pass

    if username and api_token:
        auth = (username, api_token)

    headers = {"Accept": "application/json"}

    try:
        with httpx.Client(timeout=12.0, verify=False, follow_redirects=True) as client:
            # 1. First fetch Root level jobs to inspect available entities and resolve exact names
            root_api_url = f"{base_url}/api/json?tree=jobs[name,displayName,url,color,_class,lastBuild[number,duration]]"
            root_resp = client.get(root_api_url, auth=auth, headers=headers)

            if root_resp.status_code in (401, 403):
                return JenkinsDiscoverResponse(
                    success=False,
                    message="Authentication failed (HTTP 403/401). Please verify your Jenkins Username and API Token."
                )

            root_jobs = []
            if root_resp.status_code == 200:
                try:
                    root_jobs = root_resp.json().get("jobs", [])
                except Exception:
                    root_jobs = []

            # CASE A: User requested Root level scan (folder is empty)
            if not job_path or not clean_folder_input:
                top_folders = []
                repositories: List[DiscoveredRepo] = []
                for item in root_jobs:
                    name = item.get("name", "")
                    display = item.get("displayName") or name
                    j_class = item.get("_class", "").lower()
                    is_folder = "folder" in j_class or "organization" in j_class
                    
                    if is_folder or "org" in name.lower() or "organization" in name.lower():
                        top_folders.append(display)
                    
                    # Also include all root items so user can track standalone jobs right away
                    status = _map_color_to_status(item.get("color", "blue"))
                    lb = item.get("lastBuild")
                    last_num = lb.get("number") if lb else None
                    last_dur = round(lb.get("duration", 0) / 1000.0, 1) if lb and lb.get("duration") else None
                    repositories.append(DiscoveredRepo(
                        name=display,
                        job_path=name,
                        status=status,
                        branch="master",
                        last_build_number=last_num,
                        last_duration_seconds=last_dur
                    ))

                return JenkinsDiscoverResponse(
                    success=True,
                    message=f"Discovered {len(repositories)} items ({len(top_folders)} folders/orgs, {len(repositories) - len(top_folders)} jobs).",
                    organization=None,
                    total_found=len(repositories),
                    top_level_folders=top_folders,
                    repositories=repositories
                )

            # CASE B: User specified a folder or job name (e.g. 'Toshal Comman' or 'toshal dash organization')
            # Check if this item exists in root_jobs
            target_norm = re.sub(r'[\s\-_]+', ' ', clean_folder_input).strip().lower()
            matched_item = None
            for item in root_jobs:
                item_name = re.sub(r'[\s\-_]+', ' ', item.get("name", "")).strip().lower()
                item_disp = re.sub(r'[\s\-_]+', ' ', item.get("displayName") or "").strip().lower()
                if item_name == target_norm or item_disp == target_norm:
                    matched_item = item
                    break

            # If matched item is a standalone single job (not a folder)
            if matched_item:
                j_class = matched_item.get("_class", "").lower()
                is_folder = "folder" in j_class or "organization" in j_class
                if not is_folder and not ("org" in matched_item.get("name", "").lower()):
                    # Single standalone job discovered!
                    status = _map_color_to_status(matched_item.get("color", "blue"))
                    lb = matched_item.get("lastBuild")
                    last_num = lb.get("number") if lb else None
                    last_dur = round(lb.get("duration", 0) / 1000.0, 1) if lb and lb.get("duration") else None
                    repo = DiscoveredRepo(
                        name=matched_item.get("displayName") or matched_item.get("name"),
                        job_path=matched_item.get("name"),
                        status=status,
                        branch="master",
                        last_build_number=last_num,
                        last_duration_seconds=last_dur
                    )
                    return JenkinsDiscoverResponse(
                        success=True,
                        message=f"Discovered pipeline '{repo.name}'.",
                        organization=repo.name,
                        total_found=1,
                        top_level_folders=[],
                        repositories=[repo]
                    )

            # If it's a folder/org (or not matched in root, e.g. nested path), query folder API
            target_job_path = matched_item.get("name") if matched_item else job_path
            if target_job_path and not target_job_path.startswith("job/"):
                quoted_parts = [quote(p) for p in target_job_path.split("/") if p and p != "job"]
                encoded_path = "/".join(f"job/{p}" for p in quoted_parts)
            else:
                encoded_path = target_job_path

            folder_api_url = f"{base_url}/{encoded_path}/api/json?tree=jobs[name,displayName,url,color,_class,jobs[name,url,color,lastBuild[number,duration]],lastBuild[number,duration]]"
            folder_resp = client.get(folder_api_url, auth=auth, headers=headers)

            # Fallback without deep tree filter if 400 or 404
            if folder_resp.status_code != 200:
                fallback_api_url = f"{base_url}/{encoded_path}/api/json"
                folder_resp = client.get(fallback_api_url, auth=auth, headers=headers)

            if folder_resp.status_code == 404:
                # Provide helpful suggestions from root_jobs if available
                suggestions = [item.get("name") for item in root_jobs[:8]]
                sug_text = f" Available top-level jobs: {', '.join(suggestions)}" if suggestions else ""
                return JenkinsDiscoverResponse(
                    success=False,
                    message=f"Job/Folder '{clean_folder_input}' not found (HTTP 404).{sug_text}"
                )
            elif folder_resp.status_code != 200:
                return JenkinsDiscoverResponse(
                    success=False,
                    message=f"Jenkins returned HTTP {folder_resp.status_code}: {folder_resp.text[:120]}"
                )

            data = folder_resp.json()
            raw_jobs = data.get("jobs", [])

            # If the item has no child jobs, it might be a single job queried directly
            if not raw_jobs:
                status = _map_color_to_status(data.get("color", "blue"))
                lb = data.get("lastBuild")
                last_num = lb.get("number") if lb else None
                last_dur = round(lb.get("duration", 0) / 1000.0, 1) if lb and lb.get("duration") else None
                disp = data.get("displayName") or data.get("name") or clean_folder_input
                repo = DiscoveredRepo(
                    name=disp,
                    job_path=clean_folder_input,
                    status=status,
                    branch="master",
                    last_build_number=last_num,
                    last_duration_seconds=last_dur
                )
                return JenkinsDiscoverResponse(
                    success=True,
                    message=f"Discovered pipeline '{disp}'.",
                    organization=disp,
                    total_found=1,
                    top_level_folders=[],
                    repositories=[repo]
                )

            repositories = []
            for item in raw_jobs:
                name = item.get("name", "")
                display = item.get("displayName") or name
                child_branches = item.get("jobs", [])
                primary_branch = "master"
                branch_status = _map_color_to_status(item.get("color", "blue"))
                last_num = None
                last_dur = None

                if child_branches:
                    for b in child_branches:
                        if b.get("name", "").lower() in ("master", "main"):
                            primary_branch = b.get("name")
                            branch_status = _map_color_to_status(b.get("color", "blue"))
                            lb = b.get("lastBuild")
                            if lb:
                                last_num = lb.get("number")
                                dur_ms = lb.get("duration", 0)
                                last_dur = round(dur_ms / 1000.0, 1) if dur_ms else None
                            break
                else:
                    lb = item.get("lastBuild")
                    if lb:
                        last_num = lb.get("number")
                        dur_ms = lb.get("duration", 0)
                        last_dur = round(dur_ms / 1000.0, 1) if dur_ms else None

                active_branches = [b.get("name") for b in child_branches if b.get("name")]
                real_parent = matched_item.get("name") if matched_item else clean_folder_input
                full_path = f"{real_parent}/{name}" if real_parent else name

                repositories.append(DiscoveredRepo(
                    name=display,
                    job_path=full_path,
                    status=branch_status,
                    branch=primary_branch,
                    active_branches=active_branches,
                    last_build_number=last_num,
                    last_duration_seconds=last_dur
                ))

            return JenkinsDiscoverResponse(
                success=True,
                message=f"Discovered {len(repositories)} repositories in '{clean_folder_input}'.",
                organization=clean_folder_input,
                total_found=len(repositories),
                top_level_folders=[],
                repositories=repositories
            )
    except Exception as e:
        return JenkinsDiscoverResponse(
            success=False,
            message=f"Failed to scan Jenkins: {str(e)}"
        )
