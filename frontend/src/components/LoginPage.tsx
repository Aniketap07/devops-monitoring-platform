import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import {
  Shield,
  Lock,
  User,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  ArrowRight,
  Server,
  Activity,
  Zap,
  HelpCircle,
  X
} from 'lucide-react';

interface LoginPageProps {
  onLoginSuccess?: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onLoginSuccess }) => {
  const { login } = useAuth();

  const [usernameOrEmail, setUsernameOrEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showMfa, setShowMfa] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Forgot password modal state
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotInput, setForgotInput] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotSuccess, setForgotSuccess] = useState<string | null>(null);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [resetTokenInfo, setResetTokenInfo] = useState<string | null>(null);

  // Reset password state
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetMode, setResetMode] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usernameOrEmail.trim() || !password) {
      setError('Please provide your username or email and password.');
      return;
    }

    setError(null);
    setLoading(true);
    try {
      await login(usernameOrEmail.trim(), password, mfaCode.trim() || undefined);
      if (onLoginSuccess) {
        onLoginSuccess();
      }
    } catch (err: any) {
      setError(err?.message || 'Login failed. Please verify your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const fillQuickAdmin = () => {
    setUsernameOrEmail('admin');
    setPassword('Admin@12345');
    setError(null);
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotInput.trim()) return;
    setForgotLoading(true);
    setForgotError(null);
    setForgotSuccess(null);
    try {
      const res = await api.forgotPassword(forgotInput.trim());
      setForgotSuccess(res.message);
      if (res.reset_token) {
        setResetTokenInfo(res.reset_token);
        setResetToken(res.reset_token);
      }
    } catch (err: any) {
      setForgotError(err?.message || 'Failed to process password reset request');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetToken.trim() || !newPassword) return;
    setForgotLoading(true);
    setForgotError(null);
    setForgotSuccess(null);
    try {
      const res = await api.resetPassword({ token: resetToken.trim(), new_password: newPassword });
      setForgotSuccess(res.message + ' You may now log in with your new password.');
      setResetMode(false);
      setPassword(newPassword);
    } catch (err: any) {
      setForgotError(err?.message || 'Failed to reset password');
    } finally {
      setForgotLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#080C14] text-[#F8FAFC] flex flex-col justify-center items-center p-4 relative overflow-hidden font-sans">
      {/* Dynamic Background Glows */}
      <div className="absolute top-1/4 -left-32 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -right-32 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[500px] bg-indigo-500/5 rounded-full blur-3xl pointer-events-none" />

      {/* Main Container Card */}
      <div className="w-full max-w-md relative z-10">
        {/* Brand Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center p-3 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 shadow-lg shadow-blue-500/25 mb-4">
            <Shield className="w-9 h-9 text-white" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white flex items-center justify-center gap-2">
            DevOps<span className="text-[#38BDF8]">Hub</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#94A3B8] mt-1">
            Infrastructure & CI/CD Observability Platform
          </p>
        </div>

        {/* Login Box */}
        <div className="bg-[#111827] border border-[#263449] rounded-2xl shadow-2xl p-6 sm:p-8">
          <div className="mb-6">
            <h2 className="text-lg font-semibold text-[#F8FAFC]">Sign In to Console</h2>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Enter your credentials to access system telemetry and controls
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-[#F43F5E]/10 border border-[#F43F5E]/30 text-rose-300 text-xs flex items-start gap-2.5 animate-fadeIn">
              <AlertCircle className="w-4 h-4 text-[#F43F5E] shrink-0 mt-0.5" />
              <div className="leading-relaxed">{error}</div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Username or Email */}
            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                Username or Email
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#64748B]">
                  <User className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  required
                  value={usernameOrEmail}
                  onChange={(e) => setUsernameOrEmail(e.target.value)}
                  placeholder="admin or user@domain.com"
                  className="w-full pl-10 pr-3.5 py-2.5 bg-[#0F172A] border border-[#263449] rounded-xl text-[#F8FAFC] text-sm placeholder-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#60A5FA]/40 focus:border-[#3B82F6] transition-all"
                  autoComplete="username"
                  autoFocus
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-[#94A3B8]">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setForgotOpen(true);
                    setForgotError(null);
                    setForgotSuccess(null);
                  }}
                  className="text-xs text-[#60A5FA] hover:underline transition-colors"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#64748B]">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full pl-10 pr-10 py-2.5 bg-[#0F172A] border border-[#263449] rounded-xl text-[#F8FAFC] text-sm placeholder-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#60A5FA]/40 focus:border-[#3B82F6] transition-all"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#64748B] hover:text-[#94A3B8] transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* MFA Option Toggle */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowMfa(!showMfa)}
                className="text-xs text-slate-400 hover:text-slate-200 flex items-center gap-1 transition-colors"
              >
                <KeyRound className="w-3.5 h-3.5 text-blue-400" />
                <span>{showMfa ? 'Hide Two-Factor (MFA) input' : 'Enter Two-Factor code (optional)'}</span>
              </button>

              {showMfa && (
                <div className="mt-2.5 animate-fadeIn">
                  <input
                    type="text"
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="6-digit authenticator code"
                    maxLength={8}
                    className="w-full px-3.5 py-2 bg-slate-950/60 border border-slate-700/80 rounded-xl text-slate-100 text-sm placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 font-mono tracking-widest text-center"
                  />
                </div>
              )}
            </div>

            {/* Submit Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-[#3B82F6] hover:bg-[#2563EB] text-white font-medium text-sm rounded-xl shadow-lg shadow-blue-600/25 flex items-center justify-center gap-2 transition-all transform active:scale-[0.99] disabled:opacity-50 disabled:pointer-events-none"
              >
                {loading ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Authenticating...</span>
                  </>
                ) : (
                  <>
                    <span>Sign In to Dashboard</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Quick Demo Fill Pill */}
          <div className="mt-6 pt-5 border-t border-[#263449] flex items-center justify-between text-xs text-[#94A3B8]">
            <span>Demo Credentials:</span>
            <button
              type="button"
              onClick={fillQuickAdmin}
              className="px-2.5 py-1 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-[#60A5FA] font-mono text-xs border border-[#263449] transition-colors flex items-center gap-1.5"
            >
              <Zap className="w-3 h-3 text-amber-400" />
              <span>admin / Admin@12345</span>
            </button>
          </div>
        </div>

        {/* Feature Highlights Footer */}
        <div className="mt-8 grid grid-cols-3 gap-3 text-center text-xs text-[#94A3B8]">
          <div className="p-2.5 rounded-xl bg-[#111827] border border-[#263449]">
            <Server className="w-4 h-4 text-[#3B82F6] mx-auto mb-1" />
            <span className="block font-medium text-[#F8FAFC]">Fleet Control</span>
            <span className="text-[10px] text-[#94A3B8]">SSH & Containers</span>
          </div>
          <div className="p-2.5 rounded-xl bg-[#111827] border border-[#263449]">
            <Activity className="w-4 h-4 text-[#10B981] mx-auto mb-1" />
            <span className="block font-medium text-[#F8FAFC]">Observability</span>
            <span className="text-[10px] text-[#94A3B8]">Real-Time Metrics</span>
          </div>
          <div className="p-2.5 rounded-xl bg-[#111827] border border-[#263449]">
            <Shield className="w-4 h-4 text-[#6366F1] mx-auto mb-1" />
            <span className="block font-medium text-[#F8FAFC]">RBAC Security</span>
            <span className="text-[10px] text-[#94A3B8]">Granular Scopes</span>
          </div>
        </div>

        {/* Developer Credit Tag */}
        <div className="mt-6 text-center text-xs text-[#94A3B8] flex items-center justify-center gap-1.5 select-none">
          <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
          <span>Develop &amp; Design by <strong className="text-[#38BDF8] font-semibold">Aniket Pandav</strong></span>
        </div>
      </div>

      {/* Forgot / Reset Password Modal */}
      {forgotOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fadeIn">
          <div className="bg-[#172033] border border-[#263449] rounded-2xl w-full max-w-md p-6 shadow-2xl relative">
            <button
              onClick={() => {
                setForgotOpen(false);
                setResetMode(false);
                setForgotSuccess(null);
                setForgotError(null);
              }}
              className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-slate-100 rounded-lg hover:bg-slate-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-white">
                  {resetMode ? 'Reset Account Password' : 'Forgot Password'}
                </h3>
                <p className="text-xs text-slate-400">
                  {resetMode
                    ? 'Enter the security token and your new password'
                    : 'We will verify your identity to reset your access'}
                </p>
              </div>
            </div>

            {forgotError && (
              <div className="mb-4 p-3 rounded-xl bg-red-950/60 border border-red-800 text-red-200 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{forgotError}</span>
              </div>
            )}

            {forgotSuccess && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-950/60 border border-emerald-800 text-emerald-200 text-xs flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{forgotSuccess}</span>
              </div>
            )}

            {!resetMode ? (
              <form onSubmit={handleForgotSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Username or Registered Email
                  </label>
                  <input
                    type="text"
                    required
                    value={forgotInput}
                    onChange={(e) => setForgotInput(e.target.value)}
                    placeholder="admin or username"
                    className="w-full px-3 py-2 bg-slate-950/60 border border-slate-700 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {resetTokenInfo && (
                  <div className="p-3 bg-blue-950/40 border border-blue-800 rounded-xl text-xs text-blue-200">
                    <p className="font-semibold text-blue-300 mb-1">Password Reset Token Generated:</p>
                    <code className="block bg-slate-950 p-2 rounded text-[11px] font-mono break-all text-cyan-300 select-all">
                      {resetTokenInfo}
                    </code>
                    <button
                      type="button"
                      onClick={() => setResetMode(true)}
                      className="mt-2 text-xs text-cyan-400 hover:underline font-medium"
                    >
                      Proceed to set new password →
                    </button>
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setResetMode(true)}
                    className="px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200"
                  >
                    Have a reset token?
                  </button>
                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-medium transition-colors disabled:opacity-50"
                  >
                    {forgotLoading ? 'Processing...' : 'Request Reset Token'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleResetSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Reset Token
                  </label>
                  <input
                    type="text"
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="Paste reset token here"
                    className="w-full px-3 py-2 bg-slate-950/60 border border-slate-700 rounded-xl text-slate-100 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    New Password (min 6 characters)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter new password"
                    className="w-full px-3 py-2 bg-slate-950/60 border border-slate-700 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="flex justify-between items-center pt-2">
                  <button
                    type="button"
                    onClick={() => setResetMode(false)}
                    className="text-xs text-slate-400 hover:text-slate-200"
                  >
                    ← Back to request
                  </button>
                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-medium transition-colors disabled:opacity-50"
                  >
                    {forgotLoading ? 'Resetting...' : 'Set New Password'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
