import React, { useState, useEffect } from 'react';
import { Server, SystemService } from '../types';
import { api } from '../services/api';
import {
  Cog,
  Play,
  Square,
  RotateCw,
  Search,
  RefreshCw,
  X,
  AlertCircle,
  CheckCircle2,
  SlidersHorizontal
} from 'lucide-react';

interface ServerServicesModalProps {
  server: Server;
  onClose: () => void;
}

export const ServerServicesModal: React.FC<ServerServicesModalProps> = ({ server, onClose }) => {
  const [services, setServices] = useState<SystemService[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [stateFilter, setStateFilter] = useState<'all' | 'active' | 'inactive' | 'failed'>('all');
  const [actingService, setActingService] = useState<string | null>(null);
  const [actionSuccessMsg, setActionSuccessMsg] = useState<string | null>(null);

  const fetchServices = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await api.getServerServices(server.id);
      setServices(res.services);
    } catch (err: any) {
      setError(err.message || 'Failed to query system services');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchServices();
  }, [server.id]);

  const handleAction = async (serviceName: string, action: string) => {
    setActingService(serviceName);
    setActionSuccessMsg(null);
    try {
      const res = await api.controlServerService(server.id, serviceName, action);
      setActionSuccessMsg(res.message);
      await fetchServices();
    } catch (err: any) {
      alert(`Service action failed: ${err.message}`);
    } finally {
      setActingService(null);
    }
  };

  const filteredServices = services.filter((s) => {
    const matchesSearch =
      s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesState =
      stateFilter === 'all'
        ? true
        : stateFilter === 'active'
        ? s.active === 'active'
        : stateFilter === 'inactive'
        ? s.active !== 'active' && s.active !== 'failed'
        : s.active === 'failed';
    return matchesSearch && matchesState;
  });

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-4xl w-full h-[700px] flex flex-col p-6 shadow-2xl space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <Cog className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-white">System Services: {server.name}</h3>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-800 text-slate-300 border border-slate-700">
                  {server.ip_address}
                </span>
              </div>
              <p className="text-xs text-slate-400">Inspect & control Linux systemd daemons and background units</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={fetchServices}
              disabled={isLoading}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
              title="Refresh services"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-indigo-400' : ''}`} />
            </button>
            <button onClick={onClose} className="text-slate-400 hover:text-white text-xs font-mono">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {actionSuccessMsg && (
          <div className="p-2.5 rounded-lg bg-emerald-950/40 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{actionSuccessMsg}</span>
          </div>
        )}

        {/* Filter controls */}
        <div className="flex items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
            <input
              type="text"
              placeholder="Search service name or description (e.g. nginx, docker, ssh)..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <select
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value as any)}
            className="bg-slate-950 border border-slate-800 text-slate-300 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:border-indigo-500"
          >
            <option value="all">All States</option>
            <option value="active">Active (Running)</option>
            <option value="inactive">Inactive</option>
            <option value="failed">Failed</option>
          </select>
        </div>

        {/* Services Table */}
        <div className="flex-1 bg-slate-950/60 border border-slate-800 rounded-lg overflow-y-auto">
          {isLoading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-2 text-slate-400 text-xs">
              <RefreshCw className="w-6 h-6 animate-spin text-indigo-400" />
              <span>Querying systemctl units...</span>
            </div>
          ) : error ? (
            <div className="py-16 text-center text-rose-400 text-xs flex flex-col items-center gap-2">
              <AlertCircle className="w-6 h-6" />
              <span>{error}</span>
            </div>
          ) : filteredServices.length === 0 ? (
            <div className="py-16 text-center text-slate-500 text-xs">No services match your search filter.</div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950 border-b border-slate-800 text-slate-400 select-none sticky top-0">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Service Name</th>
                  <th className="py-2.5 px-4 font-medium">Active State</th>
                  <th className="py-2.5 px-4 font-medium">Substate</th>
                  <th className="py-2.5 px-4 font-medium">Description</th>
                  <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                {filteredServices.map((svc) => {
                  const isActive = svc.active === 'active';
                  const isFailed = svc.active === 'failed';
                  const isActing = actingService === svc.name;

                  return (
                    <tr key={svc.name} className="hover:bg-slate-800/40 transition">
                      <td className="py-2.5 px-4 font-semibold text-white font-mono">{svc.name}</td>
                      <td className="py-2.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                            isActive
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : isFailed
                              ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                              : 'bg-slate-800 text-slate-400 border-slate-700'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isActive ? 'bg-emerald-400 animate-pulse' : isFailed ? 'bg-rose-400' : 'bg-slate-500'
                            }`}
                          />
                          {svc.active}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-400">{svc.sub}</td>
                      <td className="py-2.5 px-4 text-slate-400 max-w-[280px] truncate">{svc.description}</td>
                      <td className="py-2.5 px-4 text-right space-x-1.5">
                        {isActive ? (
                          <button
                            onClick={() => handleAction(svc.name, 'stop')}
                            disabled={isActing}
                            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-rose-400 border border-slate-700 text-[10px] transition disabled:opacity-50 inline-flex items-center gap-1"
                            title="Stop Service"
                          >
                            <Square className="w-2.5 h-2.5" />
                            <span>Stop</span>
                          </button>
                        ) : (
                          <button
                            onClick={() => handleAction(svc.name, 'start')}
                            disabled={isActing}
                            className="px-2 py-1 rounded bg-emerald-950/40 hover:bg-emerald-900/60 text-emerald-400 border border-emerald-800 text-[10px] transition disabled:opacity-50 inline-flex items-center gap-1"
                            title="Start Service"
                          >
                            <Play className="w-2.5 h-2.5" />
                            <span>Start</span>
                          </button>
                        )}
                        <button
                          onClick={() => handleAction(svc.name, 'restart')}
                          disabled={isActing}
                          className="px-2 py-1 rounded bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 text-[10px] transition disabled:opacity-50 inline-flex items-center gap-1"
                          title="Restart Service"
                        >
                          <RotateCw className={`w-2.5 h-2.5 ${isActing ? 'animate-spin' : ''}`} />
                          <span>Restart</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
