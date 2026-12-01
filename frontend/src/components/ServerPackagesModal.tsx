import React, { useState, useEffect } from 'react';
import {
  X,
  ShieldAlert,
  ShieldCheck,
  RefreshCw,
  Package,
  ArrowUpCircle,
  CheckCircle2,
  AlertTriangle,
  Play
} from 'lucide-react';
import { Server, PackageUpgradeCheckResponse, PackageUpgradeRunResponse } from '../types';
import { api } from '../services/api';

interface ServerPackagesModalProps {
  server: Server;
  onClose: () => void;
}

export const ServerPackagesModal: React.FC<ServerPackagesModalProps> = ({ server, onClose }) => {
  const [data, setData] = useState<PackageUpgradeCheckResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isUpgrading, setIsUpgrading] = useState(false);
  const [upgradeResult, setUpgradeResult] = useState<PackageUpgradeRunResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadPackages = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await api.getServerPackageUpgrades(server.id);
      setData(res);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to scan package updates';
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadPackages();
  }, [server.id]);

  const handleRunUpgrade = async () => {
    setIsUpgrading(true);
    setError(null);
    setUpgradeResult(null);
    try {
      const res = await api.runServerPackageUpgrade(server.id);
      setUpgradeResult(res);
      loadPackages();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Package upgrade failed';
      setError(msg);
    } finally {
      setIsUpgrading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-3xl w-full max-h-[85vh] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">System Packages & Security Updates</h3>
              <p className="text-xs text-slate-400">
                {server.name} ({server.ip_address}) &bull; Manage apt packages and critical security patches
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Status Counters & Run Button */}
        <div className="px-6 py-4 border-b border-slate-800 bg-slate-950/40 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-4 text-xs font-mono">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Total Upgradable:</span>
              <strong className="text-white text-sm">{data?.total_upgrades ?? 0}</strong>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Security Updates:</span>
              <strong className={data?.security_upgrades ? 'text-rose-400 text-sm' : 'text-emerald-400 text-sm'}>
                {data?.security_upgrades ?? 0}
              </strong>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={loadPackages}
              disabled={isLoading}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition"
              title="Rescan packages"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={handleRunUpgrade}
              disabled={isUpgrading || (data?.total_upgrades === 0)}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition disabled:opacity-50 inline-flex items-center gap-1.5 shadow-sm"
            >
              {isUpgrading ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Upgrading System Packages...</span>
                </>
              ) : (
                <>
                  <ArrowUpCircle className="w-3.5 h-3.5" />
                  <span>Run System Upgrade</span>
                </>
              )}
            </button>
          </div>
        </div>

        {error && (
          <div className="mx-6 mt-3 p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs">
            {error}
          </div>
        )}

        {/* Upgrade Output Console */}
        {upgradeResult && (
          <div className="mx-6 mt-3 p-3 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-mono space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-emerald-400 font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                Upgrade Process Finished ({upgradeResult.duration_ms} ms)
              </span>
            </div>
            <pre className="p-2.5 rounded bg-slate-900 text-slate-300 max-h-36 overflow-y-auto whitespace-pre-wrap text-[10px]">
              {upgradeResult.output}
            </pre>
          </div>
        )}

        {/* Package List */}
        <div className="flex-1 overflow-y-auto p-6">
          {isLoading ? (
            <div className="py-16 text-center text-slate-500 text-xs flex items-center justify-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin text-emerald-400" />
              <span>Scanning server package repositories...</span>
            </div>
          ) : !data || data.packages.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <ShieldCheck className="w-10 h-10 text-emerald-400 mx-auto" />
              <p className="text-sm font-semibold text-white">System is Up to Date</p>
              <p className="text-xs text-slate-400">All installed packages and security patches are at their latest version.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {data.packages.map((pkg) => (
                <div
                  key={pkg.package_name}
                  className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    {pkg.is_security ? (
                      <span className="p-1 rounded bg-rose-500/15 text-rose-400 border border-rose-500/30" title="Security Update">
                        <ShieldAlert className="w-3.5 h-3.5" />
                      </span>
                    ) : (
                      <span className="p-1 rounded bg-slate-800 text-slate-400">
                        <Package className="w-3.5 h-3.5" />
                      </span>
                    )}
                    <div>
                      <div className="font-semibold text-white font-mono">{pkg.package_name}</div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {pkg.current_version} &rarr; <span className="text-emerald-400">{pkg.candidate_version}</span>
                      </div>
                    </div>
                  </div>

                  {pkg.is_security && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/30">
                      Security Patch
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
