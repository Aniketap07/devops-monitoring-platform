from pydantic_settings import BaseSettings, SettingsConfigDict
from typing import List
import os
import secrets
import base64

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DEFAULT_DB_FILE = os.path.join(ROOT_DIR, "devopshub.db").replace("\\", "/")

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="allow")

    PROJECT_NAME: str = "DevOpsHub"
    API_V1_PREFIX: str = "/api"
    DATABASE_URL: str = f"sqlite:///{DEFAULT_DB_FILE}"
    
    # 32 url-safe base64-encoded bytes for Fernet encryption
    ENCRYPTION_KEY: str = ""

    # JWT Authentication & RBAC Settings
    JWT_SECRET_KEY: str = ""
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    MAX_FAILED_LOGIN_ATTEMPTS: int = 5
    ACCOUNT_LOCKOUT_MINUTES: int = 15
    INITIAL_ADMIN_USERNAME: str = "admin"
    INITIAL_ADMIN_EMAIL: str = "admin@devopshub.local"
    INITIAL_ADMIN_PASSWORD: str = "Admin@12345"
    
    DEMO_MODE: bool = False
    SSH_DEFAULT_TIMEOUT: int = 10
    DOCKER_DEFAULT_TIMEOUT: int = 10
    
    CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://localhost:3000",
        "http://localhost:8080",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:3000",
        "*"
    ]

settings = Settings()

# Ensure ENCRYPTION_KEY is valid
if not settings.ENCRYPTION_KEY:
    key_file = ".encryption_key"
    if os.path.exists(key_file):
        with open(key_file, "r") as f:
            settings.ENCRYPTION_KEY = f.read().strip()
    else:
        generated = base64.urlsafe_b64encode(secrets.token_bytes(32)).decode()
        settings.ENCRYPTION_KEY = generated
        try:
            with open(key_file, "w") as f:
                f.write(generated)
        except Exception:
            pass

# Ensure JWT_SECRET_KEY is valid
if not settings.JWT_SECRET_KEY:
    jwt_file = ".jwt_secret"
    if os.path.exists(jwt_file):
        with open(jwt_file, "r") as f:
            settings.JWT_SECRET_KEY = f.read().strip()
    else:
        generated_jwt = secrets.token_hex(32)
        settings.JWT_SECRET_KEY = generated_jwt
        try:
            with open(jwt_file, "w") as f:
                f.write(generated_jwt)
        except Exception:
            pass
