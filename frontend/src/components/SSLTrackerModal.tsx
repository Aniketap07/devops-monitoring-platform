import React, { useState, useEffect } from 'react';
import { Server, SSLCertificateItem } from '../types';
import { api } from '../services/api';
import { formatISTDate } from '../utils/timeUtils';
import {
  Lock,
  Plus,
  RefreshCw,
  X,
  Trash2,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  ShieldAlert,
  ShieldCheck
} from 'lucide-react';

interface SSLTrackerModalProps {
  servers: Server[];
  onClose: () => void;
}

export const SSLTrackerModal: React.FC<SSLTrackerModalProps> = ({ servers, onClose }) => {
  const [certs, setCerts] = useState<SSLCertificateItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [domainInput, setDomainInput] = useState('');
  const [portInput, setPortInput] = useState(443);
  const [isChecking, setIsChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [renewingServerId, setRenewingServerId] = useState<number | null>(null);
  const [renewResult, setRenewResult] = useState<string | null>(null);

  const fetchCerts = async () => {
    setIsLoading(true);
    try {
      const data = await api.getSslCertificates();
      setCerts(data);
    } catch (err: any) {
      setError(err.message || 'Failed to list SSL certificates');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchCerts();
  }, []);

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!domainInput.trim()) return;

    setIsChecking(true);
    setError(null);
    try {
      await api.checkSslCertificate(domainInput.trim(), Number(portInput));
      setDomainInput('');
      await fetchCerts();
    } catch (err: any) {
      setError(err.message || 'SSL check failed');
    } finally {
      setIsChecking(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await api.deleteSslCertificate(id);
      await fetchCerts();
    } catch (err: any) {
      alert(`Delete failed: ${err.message}`);
    }
  };

  const handleCertbotRenew = async (serverId: number) => {
    setRenewingServerId(serverId);
    setRenewResult(null);
    try {
      const res = await api.runCertbotRenew(serverId, false);
      setRenewResult(res.output || 'Certbot completed successfully.');
      await fetchCerts();
    } catch (err: any) {
      alert(`Certbot renewal failed: ${err.message}`);
    } finally {
      setRenewingServerId(null);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-4xl w-full h-[750px] flex flex-col p-6 shadow-2xl space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-green-600/20 border border-green-500/30 flex items-center justify-center text-green-400">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">SSL / TLS Certificate Expiry Tracker</h3>
              <p className="text-xs text-slate-400">Track domain certificate renewal dates, issuer details, and trigger Let&apos;s Encrypt renewals</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={fetchCerts}
              disabled={isLoading}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-green-400' : ''}`} />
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

        {/* Check Domain Form */}
        <form onSubmit={handleCheck} className="flex gap-2 text-xs">
          <input
            type="text"
            required
            placeholder="Domain e.g. api.mydomain.com or devopshub.io"
            value={domainInput}
            onChange={(e) => setDomainInput(e.target.value)}
            className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-200 font-mono focus:outline-none focus:border-green-500"
          />
          <input
            type="number"
            value={portInput}
            onChange={(e) => setPortInput(Number(e.target.value))}
            className="w-20 bg-slate-950 border border-slate-800 rounded-lg px-2 py-2 text-slate-200 font-mono text-center focus:outline-none focus:border-green-500"
            title="SSL Port"
          />
          <button
            type="submit"
            disabled={isChecking}
            className="px-4 py-2 rounded-lg bg-green-600 hover:bg-green-500 text-white font-medium transition disabled:opacity-50 flex items-center gap-1.5 shrink-0"
          >
            {isChecking ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{isChecking ? 'Checking...' : 'Track Domain'}</span>
          </button>
        </form>

        {/* Certificates Table */}
        <div className="flex-1 bg-slate-950/70 border border-slate-800 rounded-lg overflow-y-auto">
          {isLoading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-2 text-slate-400 text-xs">
              <RefreshCw className="w-6 h-6 animate-spin text-green-400" />
              <span>Checking certificates...</span>
            </div>
          ) : certs.length === 0 ? (
            <div className="py-20 text-center text-slate-500 text-xs font-mono">
              No domains currently tracked. Enter a domain name above to monitor its SSL certificate expiration.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950 border-b border-slate-800 text-slate-400 select-none sticky top-0">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Domain & Issuer</th>
                  <th className="py-2.5 px-4 font-medium">Valid Until</th>
                  <th className="py-2.5 px-4 font-medium">Days Left</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                {certs.map((c) => {
                  const isValid = c.status === 'valid';
                  const isWarning = c.status === 'warning';
                  const isExpired = c.status === 'expired';

                  return (
                    <tr key={c.id} className="hover:bg-slate-800/40 transition">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-white font-mono flex items-center gap-2">
                          <span>{c.domain}</span>
                          <span className="text-slate-500 font-normal">:{c.port}</span>
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                          Issuer: {c.issuer || 'Unknown'}
                        </div>
                      </td>

                      <td className="py-3 px-4 font-mono text-[11px] text-slate-300">
                        {c.valid_to ? formatISTDate(c.valid_to) : '—'}
                      </td>

                      <td className="py-3 px-4 font-mono text-sm font-bold">
                        <span
                          className={
                            isValid
                              ? 'text-emerald-400'
                              : isWarning
                              ? 'text-amber-400'
                              : 'text-rose-400'
                          }
                        >
                          {c.days_remaining}d
                        </span>
                      </td>

                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${
                            isValid
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : isWarning
                              ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                              : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                          }`}
                        >
                          {isValid ? (
                            <ShieldCheck className="w-3 h-3" />
                          ) : (
                            <ShieldAlert className="w-3 h-3" />
                          )}
                          <span>{c.status.toUpperCase()}</span>
                        </span>
                      </td>

                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => handleDelete(c.id)}
                          className="p-1 rounded text-slate-500 hover:text-rose-400 transition"
                          title="Remove from tracking"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Certbot Renewal Helper */}
        {servers.length > 0 && (
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between text-xs">
            <div>
              <span className="font-semibold text-white block">Automated Certbot Renewal</span>
              <span className="text-[11px] text-slate-400">Trigger `sudo certbot renew` via SSH on connected servers</span>
            </div>
            <div className="flex gap-2">
              {servers.map((s) => (
                <button
                  key={s.id}
                  onClick={() => handleCertbotRenew(s.id)}
                  disabled={renewingServerId === s.id}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition flex items-center gap-1.5 text-[11px]"
                >
                  {renewingServerId === s.id && <RefreshCw className="w-3 h-3 animate-spin" />}
                  <span>Renew on {s.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {renewResult && (
          <div className="p-3 bg-[#090d16] border border-slate-800 rounded-lg text-xs space-y-1">
            <span className="font-semibold text-white">Certbot Output:</span>
            <pre className="font-mono text-[11px] text-slate-300 whitespace-pre-wrap max-h-24 overflow-y-auto">
              {renewResult}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};
