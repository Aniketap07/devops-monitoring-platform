import React, { useState, useEffect } from 'react';
import { Server, CronJobItem } from '../types';
import { api } from '../services/api';
import {
  Clock,
  Play,
  Trash2,
  Plus,
  RefreshCw,
  X,
  AlertCircle,
  CheckCircle2,
  Calendar,
  Terminal
} from 'lucide-react';

interface ServerCronModalProps {
  server: Server;
  onClose: () => void;
}

const CRON_PRESETS = [
  { label: 'Every 15 Mins', m: '*/15', h: '*', dom: '*', mon: '*', dow: '*' },
  { label: 'Hourly', m: '0', h: '*', dom: '*', mon: '*', dow: '*' },
  { label: 'Daily Midnight', m: '0', h: '0', dom: '*', mon: '*', dow: '*' },
  { label: 'Daily 03:00', m: '0', h: '3', dom: '*', mon: '*', dow: '*' },
  { label: 'Weekly Sunday', m: '0', h: '0', dom: '*', mon: '*', dow: '0' }
];

export const ServerCronModal: React.FC<ServerCronModalProps> = ({ server, onClose }) => {
  const [jobs, setJobs] = useState<CronJobItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // New Cron Form
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [minute, setMinute] = useState('*');
  const [hour, setHour] = useState('*');
  const [dayOfMonth, setDayOfMonth] = useState('*');
  const [month, setMonth] = useState('*');
  const [dayOfWeek, setDayOfWeek] = useState('*');
  const [command, setCommand] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Run Now output drawer
  const [testingJobId, setTestingJobId] = useState<number | null>(null);
  const [runNowResult, setRunNowResult] = useState<{ exit_code: number; output: string; duration_ms: number } | null>(null);

  const fetchCron = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await api.getServerCron(server.id);
      setJobs(res.jobs);
    } catch (err: any) {
      setError(err.message || 'Failed to list crontab');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchCron();
  }, [server.id]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!command.trim()) return;

    setIsSubmitting(true);
    try {
      await api.createCronJob(server.id, {
        minute,
        hour,
        day_of_month: dayOfMonth,
        month,
        day_of_week: dayOfWeek,
        command: command.trim()
      });
      setIsAddOpen(false);
      setCommand('');
      await fetchCron();
    } catch (err: any) {
      alert(`Failed to add cron job: ${err.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (job: CronJobItem) => {
    if (!confirm(`Delete cron job '${job.command}'?`)) return;
    try {
      await api.deleteCronJob(server.id, job.id, job.raw_line);
      await fetchCron();
    } catch (err: any) {
      alert(`Delete failed: ${err.message}`);
    }
  };

  const handleRunNow = async (job: CronJobItem) => {
    setTestingJobId(job.id);
    setRunNowResult(null);
    try {
      const res = await api.runCronNow(server.id, job.command);
      setRunNowResult(res);
    } catch (err: any) {
      alert(`Run failed: ${err.message}`);
    } finally {
      setTestingJobId(null);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-4xl w-full h-[750px] flex flex-col p-6 shadow-2xl space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-orange-600/20 border border-orange-500/30 flex items-center justify-center text-orange-400">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-white">Crontab & Scheduled Jobs Manager</h3>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-800 text-slate-300 border border-slate-700">
                  {server.name} ({server.ip_address})
                </span>
              </div>
              <p className="text-xs text-slate-400">Manage Linux background cron jobs with human-readable schedules & instant test runner</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsAddOpen(!isAddOpen)}
              className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white font-medium text-xs flex items-center gap-1.5 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Cron Job</span>
            </button>
            <button
              onClick={fetchCron}
              disabled={isLoading}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-orange-400' : ''}`} />
            </button>
            <button onClick={onClose} className="text-slate-400 hover:text-white text-xs font-mono">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Add Job Drawer */}
        {isAddOpen && (
          <form onSubmit={handleCreate} className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3 text-xs">
            <div className="font-semibold text-white text-xs">Configure New Cron Schedule</div>

            {/* Presets */}
            <div className="flex flex-wrap gap-1.5 items-center">
              <span className="text-[11px] text-slate-500 mr-1">Presets:</span>
              {CRON_PRESETS.map((p) => (
                <button
                  type="button"
                  key={p.label}
                  onClick={() => {
                    setMinute(p.m);
                    setHour(p.h);
                    setDayOfMonth(p.dom);
                    setMonth(p.mon);
                    setDayOfWeek(p.dow);
                  }}
                  className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-900 border border-slate-800 text-slate-300 hover:text-white"
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* 5-Field Cron Grid */}
            <div className="grid grid-cols-5 gap-2">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Minute (0-59)</label>
                <input
                  type="text"
                  value={minute}
                  onChange={(e) => setMinute(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 text-slate-200 font-mono text-center"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Hour (0-23)</label>
                <input
                  type="text"
                  value={hour}
                  onChange={(e) => setHour(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 text-slate-200 font-mono text-center"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Day of Month</label>
                <input
                  type="text"
                  value={dayOfMonth}
                  onChange={(e) => setDayOfMonth(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 text-slate-200 font-mono text-center"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Month (1-12)</label>
                <input
                  type="text"
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 text-slate-200 font-mono text-center"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Day of Week (0-6)</label>
                <input
                  type="text"
                  value={dayOfWeek}
                  onChange={(e) => setDayOfWeek(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 text-slate-200 font-mono text-center"
                />
              </div>
            </div>

            {/* Command Input */}
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Executable Command *</label>
              <input
                type="text"
                required
                placeholder="e.g. /usr/bin/docker system prune -f"
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 rounded px-3 py-1.5 text-slate-200 font-mono focus:outline-none focus:border-orange-500"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                className="px-3 py-1 rounded bg-slate-800 text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-4 py-1 rounded bg-orange-600 hover:bg-orange-500 text-white font-medium disabled:opacity-50"
              >
                {isSubmitting ? 'Installing...' : 'Save Job'}
              </button>
            </div>
          </form>
        )}

        {/* Jobs List */}
        <div className="flex-1 bg-slate-950/70 border border-slate-800 rounded-lg overflow-y-auto divide-y divide-slate-800/60 text-xs">
          {isLoading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-2 text-slate-400">
              <RefreshCw className="w-6 h-6 animate-spin text-orange-400" />
              <span>Inspecting server crontab...</span>
            </div>
          ) : jobs.length === 0 ? (
            <div className="py-20 text-center text-slate-500 font-mono">
              No cron jobs installed on this server. Click &quot;New Cron Job&quot; above to schedule one.
            </div>
          ) : (
            jobs.map((job) => (
              <div key={job.id} className="p-4 flex items-center justify-between hover:bg-slate-800/40 transition">
                <div className="space-y-1 pr-4">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-white font-mono">{job.human_schedule}</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-900 border border-slate-800 text-orange-300">
                      {job.minute} {job.hour} {job.day_of_month} {job.month} {job.day_of_week}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 truncate max-w-xl">{job.command}</div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleRunNow(job)}
                    disabled={testingJobId === job.id}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs flex items-center gap-1 transition"
                    title="Run command immediately"
                  >
                    {testingJobId === job.id ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Play className="w-3.5 h-3.5 fill-slate-200" />
                    )}
                    <span>Run Now</span>
                  </button>
                  <button
                    onClick={() => handleDelete(job)}
                    className="p-1 rounded text-slate-500 hover:text-rose-400 transition"
                    title="Delete cron job"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Run Now Output Drawer */}
        {runNowResult && (
          <div className="p-3 bg-[#090d16] border border-slate-800 rounded-lg text-xs space-y-1.5 select-text">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white flex items-center gap-1.5 font-mono text-[11px]">
                <Terminal className="w-3.5 h-3.5 text-orange-400" />
                Test Output (exit {runNowResult.exit_code}) in {runNowResult.duration_ms}ms:
              </span>
              <button onClick={() => setRunNowResult(null)} className="text-slate-500 hover:text-white text-xs">
                ✕
              </button>
            </div>
            <pre className="font-mono text-[11px] text-slate-300 whitespace-pre-wrap max-h-32 overflow-y-auto">
              {runNowResult.output}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};
