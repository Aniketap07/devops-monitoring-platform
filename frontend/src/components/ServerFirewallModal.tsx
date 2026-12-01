import React, { useState, useEffect } from 'react';
import { Server, FirewallStatusResponse, OpenPort, UfwRule } from '../types';
import { api } from '../services/api';
import {
  Shield,
  ShieldAlert,
  ShieldCheck,
  RefreshCw,
  X,
  Plus,
  Trash2,
  Lock,
  Globe,
  AlertCircle,
  Radio
} from 'lucide-react';

interface ServerFirewallModalProps {
  server: Server;
  onClose: () => void;
}

export const ServerFirewallModal: React.FC<ServerFirewallModalProps> = ({ server, onClose }) => {
  const [data, setData] = useState<FirewallStatusResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // New rule inputs
  const [rulePort, setRulePort] = useState('443');
  const [ruleProto, setRuleProto] = useState('tcp');
  const [ruleAction, setRuleAction] = useState<'allow' | 'deny'>('allow');
  const [isSubmittingRule, setIsSubmittingRule] = useState(false);

  const fetchSecurity = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await api.getServerSecurity(server.id);
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Failed to inspect firewall status');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchSecurity();
  }, [server.id]);

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rulePort.trim()) return;

    setIsSubmittingRule(true);
    try {
      await api.manageUfwRule(server.id, rulePort.trim(), ruleAction, ruleProto);
      setRulePort('');
      await fetchSecurity();
    } catch (err: any) {
      alert(`Rule creation failed: ${err.message}`);
    } finally {
      setIsSubmittingRule(false);
    }
  };

  const handleDeleteRule = async (rule: UfwRule) => {
    if (!confirm(`Delete firewall rule for ${rule.to_port}?`)) return;
    try {
      await api.manageUfwRule(server.id, rule.to_port, 'delete');
      await fetchSecurity();
    } catch (err: any) {
      alert(`Failed to delete rule: ${err.message}`);
    }
  };

  const handleToggleUfw = async (enable: boolean) => {
    try {
      await api.toggleUfw(server.id, enable);
      await fetchSecurity();
    } catch (err: any) {
      alert(`UFW toggle failed: ${err.message}`);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-5xl w-full h-[750px] flex flex-col p-6 shadow-2xl space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-rose-600/20 border border-rose-500/30 flex items-center justify-center text-rose-400">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-white">Firewall & Open Port Security Auditor</h3>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-800 text-slate-300 border border-slate-700">
                  {server.name} ({server.ip_address})
                </span>
              </div>
              <p className="text-xs text-slate-400">Audit listening sockets, identify public vulnerabilities, and manage UFW rules</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={fetchSecurity}
              disabled={isLoading}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
              title="Refresh security status"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-rose-400' : ''}`} />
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

        {/* UFW Status Banner */}
        {data && (
          <div className="flex items-center justify-between p-3.5 rounded-xl bg-slate-950 border border-slate-800">
            <div className="flex items-center gap-3">
              {data.is_active ? (
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
              ) : (
                <ShieldAlert className="w-5 h-5 text-amber-400" />
              )}
              <div>
                <span className="text-xs font-semibold text-white block">
                  UFW Status: {data.is_active ? 'ACTIVE & ENFORCED' : 'INACTIVE / UNMANAGED'}
                </span>
                <span className="text-[11px] text-slate-400">
                  {data.is_active
                    ? 'Incoming packets filtered according to active rule table'
                    : 'Firewall disabled. All bound network sockets are exposed directly'}
                </span>
              </div>
            </div>

            <button
              onClick={() => handleToggleUfw(!data.is_active)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                data.is_active
                  ? 'bg-rose-950/40 text-rose-300 border border-rose-800 hover:bg-rose-900/60'
                  : 'bg-emerald-950/40 text-emerald-300 border border-emerald-800 hover:bg-emerald-900/60'
              }`}
            >
              {data.is_active ? 'Disable Firewall' : 'Enable Firewall'}
            </button>
          </div>
        )}

        {/* Two-Column Layout: Listening Ports vs UFW Rules */}
        <div className="flex-1 grid grid-cols-12 gap-4 min-h-0">
          {/* Column 1: Open Listening Ports */}
          <div className="col-span-7 bg-slate-950/70 border border-slate-800 rounded-lg flex flex-col overflow-hidden">
            <div className="p-3 border-b border-slate-800 flex items-center justify-between bg-slate-950 select-none">
              <span className="text-xs font-semibold text-white flex items-center gap-2">
                <Radio className="w-4 h-4 text-cyan-400" />
                Listening Ports & Processes ({data?.open_ports.length || 0})
              </span>
              <span className="text-[10px] text-slate-500 font-mono">ss -tulpn scan</span>
            </div>

            <div className="flex-1 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950 border-b border-slate-800 text-slate-400 select-none sticky top-0">
                  <tr>
                    <th className="py-2 px-3 font-medium">Port / Proto</th>
                    <th className="py-2 px-3 font-medium">Bind Address</th>
                    <th className="py-2 px-3 font-medium">Process Name</th>
                    <th className="py-2 px-3 font-medium text-right">Exposure</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-slate-300">
                  {data?.open_ports.map((p) => (
                    <tr key={`${p.protocol}-${p.port}-${p.bind_address}`} className="hover:bg-slate-800/40 transition">
                      <td className="py-2 px-3 font-mono font-bold text-white">
                        {p.port} <span className="text-slate-500 font-normal">/{p.protocol}</span>
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-400">{p.bind_address}</td>
                      <td className="py-2 px-3 font-mono text-[11px] text-cyan-300 truncate max-w-[140px]">
                        {p.process_name}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono border ${
                            p.is_public
                              ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                              : 'bg-blue-500/10 text-blue-400 border-blue-500/30'
                          }`}
                        >
                          {p.is_public ? <Globe className="w-2.5 h-2.5" /> : <Lock className="w-2.5 h-2.5" />}
                          <span>{p.is_public ? 'Public' : 'Local'}</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Column 2: UFW Firewall Rules & Add Rule */}
          <div className="col-span-5 bg-slate-950/70 border border-slate-800 rounded-lg flex flex-col overflow-hidden">
            <div className="p-3 border-b border-slate-800 flex items-center justify-between bg-slate-950 select-none">
              <span className="text-xs font-semibold text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                Active UFW Rules ({data?.rules.length || 0})
              </span>
            </div>

            {/* Add Rule Form */}
            <form onSubmit={handleAddRule} className="p-3 bg-slate-900 border-b border-slate-800 flex gap-2 text-xs">
              <input
                type="text"
                required
                placeholder="Port e.g. 80"
                value={rulePort}
                onChange={(e) => setRulePort(e.target.value)}
                className="w-24 bg-slate-950 border border-slate-800 rounded px-2 py-1 text-slate-200 font-mono focus:outline-none focus:border-rose-500"
              />
              <select
                value={ruleProto}
                onChange={(e) => setRuleProto(e.target.value)}
                className="bg-slate-950 border border-slate-800 text-slate-300 rounded px-2 py-1 focus:outline-none focus:border-rose-500 font-mono"
              >
                <option value="tcp">tcp</option>
                <option value="udp">udp</option>
              </select>
              <select
                value={ruleAction}
                onChange={(e) => setRuleAction(e.target.value as any)}
                className="bg-slate-950 border border-slate-800 text-slate-300 rounded px-2 py-1 focus:outline-none focus:border-rose-500"
              >
                <option value="allow">Allow</option>
                <option value="deny">Deny</option>
              </select>
              <button
                type="submit"
                disabled={isSubmittingRule}
                className="px-3 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-medium transition disabled:opacity-50 flex items-center gap-1 shrink-0"
              >
                <Plus className="w-3 h-3" />
                <span>Add</span>
              </button>
            </form>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-800/60 text-xs">
              {data?.rules.length === 0 ? (
                <div className="py-14 text-center text-slate-500 text-xs font-mono">No UFW rules configured.</div>
              ) : (
                data?.rules.map((rule, idx) => (
                  <div key={idx} className="p-3 flex items-center justify-between hover:bg-slate-800/40 transition">
                    <div>
                      <div className="font-semibold text-white font-mono text-xs">{rule.to_port}</div>
                      <div className="text-[10px] text-slate-400 font-mono">From: {rule.from_ip}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold border font-mono ${
                          rule.action.includes('ALLOW')
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                            : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                        }`}
                      >
                        {rule.action}
                      </span>
                      <button
                        onClick={() => handleDeleteRule(rule)}
                        className="p-1 rounded text-slate-500 hover:text-rose-400 transition"
                        title="Delete rule"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
