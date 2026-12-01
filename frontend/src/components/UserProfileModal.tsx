import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { UserSessionItem, PermissionLevel } from '../types';
import { formatISTDateTime, formatISTTime } from '../utils/timeUtils';
import {
  User,
  Shield,
  KeyRound,
  Laptop,
  Clock,
  Calendar,
  Lock,
  X,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  Trash2,
  RefreshCw,
  Sliders,
  BadgeCheck
} from 'lucide-react';

interface UserProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const UserProfileModal: React.FC<UserProfileModalProps> = ({ isOpen, onClose }) => {
  const { user, refreshProfile, logout } = useAuth();

  const [activeTab, setActiveTab] = useState<'profile' | 'permissions' | 'security' | 'sessions'>('profile');

  // Change password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [pwdLoading, setPwdLoading] = useState(false);
  const [pwdSuccess, setPwdSuccess] = useState<string | null>(null);
  const [pwdError, setPwdError] = useState<string | null>(null);

  // Sessions state
  const [sessions, setSessions] = useState<UserSessionItem[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && activeTab === 'sessions') {
      loadSessions();
    }
  }, [isOpen, activeTab]);

  const loadSessions = async () => {
    setSessionsLoading(true);
    setSessionsError(null);
    try {
      const data = await api.getSessions();
      setSessions(data);
    } catch (err: any) {
      setSessionsError(err?.message || 'Failed to load active sessions');
    } finally {
      setSessionsLoading(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    try {
      await api.revokeSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.session_id !== sessionId));
    } catch (err: any) {
      setSessionsError(err?.message || 'Failed to revoke session');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError(null);
    setPwdSuccess(null);

    if (newPassword !== confirmPassword) {
      setPwdError('New passwords do not match');
      return;
    }

    if (newPassword.length < 6) {
      setPwdError('New password must be at least 6 characters');
      return;
    }

    setPwdLoading(true);
    try {
      const res = await api.changePassword({
        current_password: currentPassword,
        new_password: newPassword
      });
      setPwdSuccess(res.message || 'Password changed successfully');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      setPwdError(err?.message || 'Failed to change password');
    } finally {
      setPwdLoading(false);
    }
  };

  if (!isOpen || !user) return null;

  const getPermissionBadge = (level: string) => {
    switch (level) {
      case 'full_access':
        return <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">Full Access</span>;
      case 'execute':
        return <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-amber-500/10 text-amber-400 border border-amber-500/30">Execute</span>;
      case 'read_write':
        return <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-blue-500/10 text-blue-400 border border-blue-500/30">Read / Write</span>;
      case 'read_only':
        return <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-slate-500/10 text-slate-300 border border-slate-700">Read Only</span>;
      default:
        return <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-red-500/10 text-red-400 border border-red-500/30">No Access</span>;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/40">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-blue-600 to-cyan-500 flex items-center justify-center text-white font-bold text-sm shadow-md shadow-blue-500/20">
              {user.username.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-slate-100">
                  {user.full_name || user.username}
                </h2>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-medium uppercase tracking-wider ${
                    user.role === 'admin'
                      ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
                      : 'bg-blue-500/20 text-blue-300 border border-blue-500/40'
                  }`}
                >
                  {user.role}
                </span>
              </div>
              <p className="text-xs text-slate-400">{user.email}</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-100 rounded-lg hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-800 bg-slate-950/20 px-6">
          <button
            onClick={() => setActiveTab('profile')}
            className={`py-3 px-3 text-xs font-medium border-b-2 transition-all flex items-center gap-1.5 ${
              activeTab === 'profile'
                ? 'border-blue-500 text-blue-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <User className="w-4 h-4" />
            <span>Profile Overview</span>
          </button>
          <button
            onClick={() => setActiveTab('permissions')}
            className={`py-3 px-3 text-xs font-medium border-b-2 transition-all flex items-center gap-1.5 ${
              activeTab === 'permissions'
                ? 'border-blue-500 text-blue-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Shield className="w-4 h-4" />
            <span>Assigned Permissions</span>
          </button>
          <button
            onClick={() => setActiveTab('security')}
            className={`py-3 px-3 text-xs font-medium border-b-2 transition-all flex items-center gap-1.5 ${
              activeTab === 'security'
                ? 'border-blue-500 text-blue-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <KeyRound className="w-4 h-4" />
            <span>Change Password</span>
          </button>
          <button
            onClick={() => setActiveTab('sessions')}
            className={`py-3 px-3 text-xs font-medium border-b-2 transition-all flex items-center gap-1.5 ${
              activeTab === 'sessions'
                ? 'border-blue-500 text-blue-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Laptop className="w-4 h-4" />
            <span>Active Sessions</span>
          </button>
        </div>

        {/* Tab Content */}
        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          {activeTab === 'profile' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-slate-950/40 rounded-xl border border-slate-800">
                  <span className="text-[11px] text-slate-400 block mb-0.5">Username</span>
                  <span className="text-sm font-semibold text-slate-100 font-mono">{user.username}</span>
                </div>
                <div className="p-3 bg-slate-950/40 rounded-xl border border-slate-800">
                  <span className="text-[11px] text-slate-400 block mb-0.5">Role</span>
                  <span className="text-sm font-semibold text-slate-100 capitalize">{user.role}</span>
                </div>
                <div className="p-3 bg-slate-950/40 rounded-xl border border-slate-800">
                  <span className="text-[11px] text-slate-400 block mb-0.5">Account Status</span>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    Active & Operational
                  </span>
                </div>
                <div className="p-3 bg-slate-950/40 rounded-xl border border-slate-800">
                  <span className="text-[11px] text-slate-400 block mb-0.5">Two-Factor Authentication</span>
                  <span className="text-xs text-slate-300">
                    {user.mfa_enabled ? 'Enabled' : 'Disabled (Optional)'}
                  </span>
                </div>
                <div className="p-3 bg-slate-950/40 rounded-xl border border-slate-800">
                  <span className="text-[11px] text-slate-400 block mb-0.5">Last Logged In</span>
                  <span className="text-xs text-slate-300 font-mono">
                    {user.last_login_at ? `${formatISTDateTime(user.last_login_at)} IST` : 'First session'}
                  </span>
                </div>
                <div className="p-3 bg-slate-950/40 rounded-xl border border-slate-800">
                  <span className="text-[11px] text-slate-400 block mb-0.5">Last Login IP</span>
                  <span className="text-xs text-slate-300 font-mono">
                    {user.last_login_ip || '127.0.0.1'}
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-blue-950/20 border border-blue-900/40 text-xs text-blue-200 leading-relaxed flex items-start gap-2.5">
                <BadgeCheck className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold block text-blue-300 mb-0.5">Role-Based Access Control Active</span>
                  Your account privileges are cryptographically validated by backend authorization dependencies on every API call and WebSocket session.
                </div>
              </div>
            </div>
          )}

          {activeTab === 'permissions' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                <span>Modules and Assigned Scope</span>
                {user.role === 'admin' && (
                  <span className="text-purple-400 font-medium">Administrator (Full Access Everywhere)</span>
                )}
              </div>

              <div className="border border-slate-800 rounded-xl overflow-hidden divide-y divide-slate-800/80 bg-slate-950/30">
                {user.permissions && user.permissions.length > 0 ? (
                  user.permissions.map((p) => (
                    <div key={p.module} className="p-3 flex items-center justify-between hover:bg-slate-800/30 transition-colors">
                      <div>
                        <span className="text-xs font-semibold text-slate-200 capitalize font-mono">
                          {p.module}
                        </span>
                        {p.allowed_resource_ids && p.allowed_resource_ids.length > 0 && (
                          <span className="text-[10px] text-cyan-400 block">
                            Scoped to: {p.allowed_resource_ids.join(', ')}
                          </span>
                        )}
                      </div>
                      <div>
                        {user.role === 'admin' ? getPermissionBadge('full_access') : getPermissionBadge(p.access_level)}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="p-6 text-center text-xs text-slate-400">
                    {user.role === 'admin'
                      ? 'Administrator account has unrestricted full access across all platform modules.'
                      : 'Standard default access rules applied.'}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'security' && (
            <form onSubmit={handleChangePassword} className="space-y-4 max-w-md mx-auto">
              {pwdError && (
                <div className="p-3 rounded-xl bg-red-950/60 border border-red-800 text-red-200 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                  <span>{pwdError}</span>
                </div>
              )}

              {pwdSuccess && (
                <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-800 text-emerald-200 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{pwdSuccess}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Current Password
                </label>
                <div className="relative">
                  <input
                    type={showCurrent ? 'text' : 'password'}
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full pl-3 pr-10 py-2 bg-slate-950/60 border border-slate-700 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrent(!showCurrent)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-500 hover:text-slate-300"
                  >
                    {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  New Password (min 6 characters)
                </label>
                <div className="relative">
                  <input
                    type={showNew ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full pl-3 pr-10 py-2 bg-slate-950/60 border border-slate-700 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew(!showNew)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-500 hover:text-slate-300"
                  >
                    {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950/60 border border-slate-700 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={pwdLoading}
                  className="w-full py-2 px-4 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-medium transition-colors disabled:opacity-50"
                >
                  {pwdLoading ? 'Updating Password...' : 'Update Password'}
                </button>
              </div>
            </form>
          )}

          {activeTab === 'sessions' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Active authenticated devices and refresh tokens</span>
                <button
                  onClick={loadSessions}
                  disabled={sessionsLoading}
                  className="text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${sessionsLoading ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>

              {sessionsError && (
                <div className="p-3 rounded-xl bg-red-950/60 border border-red-800 text-red-200 text-xs">
                  {sessionsError}
                </div>
              )}

              <div className="space-y-2">
                {sessions.map((s) => (
                  <div
                    key={s.session_id}
                    className="p-3.5 rounded-xl bg-slate-950/40 border border-slate-800 flex items-center justify-between"
                  >
                    <div className="flex items-start gap-3">
                      <div className="p-2 rounded-lg bg-slate-800 text-slate-300 mt-0.5">
                        <Laptop className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-slate-200">
                            {s.user_agent?.includes('Chrome')
                              ? 'Google Chrome Browser'
                              : s.user_agent?.includes('Firefox')
                              ? 'Mozilla Firefox'
                              : 'Web Browser'}
                          </span>
                          {s.is_current && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                              Current Session
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono mt-0.5 flex items-center gap-3">
                          <span>IP: {s.ip_address || '127.0.0.1'}</span>
                          <span>•</span>
                          <span>Last Active: {formatISTTime(s.last_activity_at)} IST</span>
                        </div>
                      </div>
                    </div>

                    {!s.is_current && (
                      <button
                        onClick={() => handleRevokeSession(s.session_id)}
                        className="px-2.5 py-1 text-xs text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-lg transition-colors border border-red-500/20"
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-800 bg-slate-950/40 flex items-center justify-between">
          <button
            onClick={() => {
              onClose();
              logout();
            }}
            className="text-xs text-red-400 hover:text-red-300 font-medium transition-colors"
          >
            Sign Out of Account
          </button>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-medium transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
