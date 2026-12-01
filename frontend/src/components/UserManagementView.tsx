import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import { AuthUser, UserStats, UserPermission, PermissionLevel, ModuleDefinitionResponse } from '../types';
import { useAuth } from '../context/AuthContext';
import { formatISTDateTime, formatISTDate } from '../utils/timeUtils';
import {
  Users,
  UserPlus,
  Shield,
  ShieldAlert,
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  MoreVertical,
  Lock,
  Unlock,
  KeyRound,
  Trash2,
  Edit,
  Sliders,
  RefreshCw,
  Clock,
  Laptop,
  Check,
  X,
  UserCheck,
  UserX,
  Layers,
  ChevronDown,
  Sparkles
} from 'lucide-react';

const MODULE_PRESETS: Record<string, Record<string, PermissionLevel>> = {
  viewer: {
    overview: 'read_only',
    servers: 'read_only',
    terminal: 'no_access',
    processes: 'read_only',
    services: 'read_only',
    docker: 'read_only',
    k8s: 'read_only',
    pipelines: 'read_only',
    ansible: 'no_access',
    network: 'read_only',
    incidents: 'read_only',
    alerts: 'read_only',
    integrations: 'no_access',
    users: 'no_access',
    audit: 'no_access',
    settings: 'no_access'
  },
  operator: {
    overview: 'read_only',
    servers: 'read_write',
    terminal: 'execute',
    processes: 'execute',
    services: 'execute',
    docker: 'execute',
    k8s: 'read_only',
    pipelines: 'execute',
    ansible: 'execute',
    network: 'read_only',
    incidents: 'read_write',
    alerts: 'read_write',
    integrations: 'read_only',
    users: 'no_access',
    audit: 'read_only',
    settings: 'no_access'
  },
  admin: {
    overview: 'full_access',
    servers: 'full_access',
    terminal: 'full_access',
    processes: 'full_access',
    services: 'full_access',
    docker: 'full_access',
    k8s: 'full_access',
    pipelines: 'full_access',
    ansible: 'full_access',
    network: 'full_access',
    incidents: 'full_access',
    alerts: 'full_access',
    integrations: 'full_access',
    users: 'full_access',
    audit: 'full_access',
    settings: 'full_access'
  }
};

export const UserManagementView: React.FC = () => {
  const { user: currentUser } = useAuth();

  const [stats, setStats] = useState<UserStats | null>(null);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & Search
  const [search, setSearch] = useState<string>('');
  const [roleFilter, setRoleFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');

  // Modals
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [permModalOpen, setPermModalOpen] = useState(false);
  const [resetPwdModalOpen, setResetPwdModalOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<AuthUser | null>(null);

  // Module definitions from backend
  const [moduleDefs, setModuleDefs] = useState<ModuleDefinitionResponse | null>(null);

  // Create User Form State
  const [newUser, setNewUser] = useState({
    username: '',
    email: '',
    password: '',
    full_name: '',
    role: 'user',
    is_active: true,
    preset: 'viewer'
  });

  // Edit User Form State
  const [editUser, setEditUser] = useState({
    full_name: '',
    email: '',
    role: 'user',
    is_active: true,
    new_password: ''
  });

  // Permissions Editor State
  const [userPermissions, setUserPermissions] = useState<Record<string, PermissionLevel>>({});
  const [resourceScopes, setResourceScopes] = useState<Record<string, string>>({});
  const [permSaving, setPermSaving] = useState(false);

  // Admin Reset Password State
  const [adminNewPwd, setAdminNewPwd] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [statsData, usersData, defs] = await Promise.all([
        api.getUserStats(),
        api.getUsers({
          search: search || undefined,
          role: roleFilter || undefined,
          status: statusFilter || undefined,
          limit: 50
        }),
        api.getModuleDefinitions()
      ]);
      setStats(statsData);
      setUsers(usersData.users);
      setTotalCount(usersData.total);
      setModuleDefs(defs);
    } catch (err: any) {
      setError(err?.message || 'Failed to load user management data');
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Create User Handler
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const presetMap = MODULE_PRESETS[newUser.preset] || MODULE_PRESETS['viewer'];
      const permsList = Object.keys(presetMap).map((mod) => ({
        module: mod,
        access_level: presetMap[mod]
      }));

      await api.createUser({
        username: newUser.username.trim(),
        email: newUser.email.trim(),
        password: newUser.password,
        full_name: newUser.full_name.trim() || undefined,
        role: newUser.role,
        is_active: newUser.is_active,
        permissions: newUser.role === 'admin' ? undefined : permsList
      });

      setCreateModalOpen(false);
      setNewUser({
        username: '',
        email: '',
        password: '',
        full_name: '',
        role: 'user',
        is_active: true,
        preset: 'viewer'
      });
      loadData();
    } catch (err: any) {
      alert(`Error creating user: ${err?.message || err}`);
    }
  };

  // Edit User Handler
  const handleEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    try {
      await api.updateUser(selectedUser.id, {
        full_name: editUser.full_name.trim() || undefined,
        email: editUser.email.trim() || undefined,
        role: editUser.role,
        is_active: editUser.is_active,
        password: editUser.new_password ? editUser.new_password : undefined
      });
      setEditModalOpen(false);
      loadData();
    } catch (err: any) {
      alert(`Error updating user: ${err?.message || err}`);
    }
  };

  // Toggle User Status
  const handleToggleStatus = async (user: AuthUser) => {
    try {
      await api.toggleUserStatus(user.id, !user.is_active);
      loadData();
    } catch (err: any) {
      alert(`Failed to update status: ${err?.message || err}`);
    }
  };

  // Unlock User Account
  const handleUnlockUser = async (user: AuthUser) => {
    try {
      await api.unlockUser(user.id);
      loadData();
    } catch (err: any) {
      alert(`Failed to unlock account: ${err?.message || err}`);
    }
  };

  // Delete User Handler
  const handleDeleteUser = async (user: AuthUser) => {
    if (!window.confirm(`Are you sure you want to delete user '${user.username}'? This action cannot be undone.`)) {
      return;
    }
    try {
      await api.deleteUser(user.id);
      loadData();
    } catch (err: any) {
      alert(`Failed to delete user: ${err?.message || err}`);
    }
  };

  // Open Permission Editor
  const openPermissionEditor = async (user: AuthUser) => {
    setSelectedUser(user);
    try {
      const perms = await api.getUserPermissions(user.id);
      const permMap: Record<string, PermissionLevel> = {};
      const scopeMap: Record<string, string> = {};

      perms.forEach((p) => {
        permMap[p.module] = p.access_level;
        if (p.allowed_resource_ids && p.allowed_resource_ids.length > 0) {
          scopeMap[p.module] = p.allowed_resource_ids.join(', ');
        }
      });
      setUserPermissions(permMap);
      setResourceScopes(scopeMap);
      setPermModalOpen(true);
    } catch (err: any) {
      alert(`Failed to fetch permissions: ${err?.message || err}`);
    }
  };

  // Save Permissions
  const handleSavePermissions = async () => {
    if (!selectedUser) return;
    setPermSaving(true);
    try {
      const permsArray: UserPermission[] = Object.keys(userPermissions).map((mod) => {
        const scopesRaw = resourceScopes[mod] || '';
        const scopes = scopesRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        return {
          module: mod,
          access_level: userPermissions[mod],
          allowed_resource_ids: scopes.length > 0 ? scopes : undefined
        };
      });

      await api.updateUserPermissions(selectedUser.id, permsArray);
      setPermModalOpen(false);
      loadData();
    } catch (err: any) {
      alert(`Failed to save permissions: ${err?.message || err}`);
    } finally {
      setPermSaving(false);
    }
  };

  // Apply Preset in Perm Editor
  const applyPermPreset = (presetKey: string) => {
    const preset = MODULE_PRESETS[presetKey];
    if (preset) {
      setUserPermissions({ ...preset });
    }
  };

  // Admin Reset Password Submit
  const handleAdminResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser || !adminNewPwd) return;
    try {
      await api.adminResetPassword(selectedUser.id, adminNewPwd);
      alert(`Password for '${selectedUser.username}' successfully reset.`);
      setResetPwdModalOpen(false);
      setAdminNewPwd('');
    } catch (err: any) {
      alert(`Failed to reset password: ${err?.message || err}`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-100 flex items-center gap-2">
              <Users className="w-6 h-6 text-blue-400" />
              User Management & Access Control
            </h1>
            <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-purple-500/20 text-purple-300 border border-purple-500/40">
              RBAC Engine
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Configure administrative and standard user accounts, authentication security, and granular module permissions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={loadData}
            disabled={loading}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors flex items-center gap-1.5 text-xs"
            title="Refresh Users"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <button
            onClick={() => setCreateModalOpen(true)}
            className="px-4 py-2 bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-blue-500/20 flex items-center gap-1.5 transition-all"
          >
            <UserPlus className="w-4 h-4" />
            <span>Create User</span>
          </button>
        </div>
      </div>

      {/* Metrics Stat Cards */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 shadow-sm">
            <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
              <span>Total Users</span>
              <Users className="w-4 h-4 text-blue-400" />
            </div>
            <div className="text-2xl font-bold text-slate-100 font-mono">{stats.total_users}</div>
            <div className="text-[10px] text-slate-500 mt-0.5">Platform registered</div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 shadow-sm">
            <div className="flex items-center justify-between text-emerald-400 text-xs mb-1">
              <span>Active</span>
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div className="text-2xl font-bold text-emerald-400 font-mono">{stats.active_users}</div>
            <div className="text-[10px] text-slate-500 mt-0.5">Authorized accounts</div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 shadow-sm">
            <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
              <span>Disabled</span>
              <XCircle className="w-4 h-4 text-slate-500" />
            </div>
            <div className="text-2xl font-bold text-slate-400 font-mono">{stats.disabled_users}</div>
            <div className="text-[10px] text-slate-500 mt-0.5">Deactivated accounts</div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 shadow-sm">
            <div className="flex items-center justify-between text-purple-400 text-xs mb-1">
              <span>Administrators</span>
              <Shield className="w-4 h-4" />
            </div>
            <div className="text-2xl font-bold text-purple-400 font-mono">{stats.admin_users}</div>
            <div className="text-[10px] text-slate-500 mt-0.5">Full platform access</div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 shadow-sm">
            <div className="flex items-center justify-between text-blue-400 text-xs mb-1">
              <span>Standard Users</span>
              <Users className="w-4 h-4" />
            </div>
            <div className="text-2xl font-bold text-blue-400 font-mono">{stats.standard_users}</div>
            <div className="text-[10px] text-slate-500 mt-0.5">Granular permissions</div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 shadow-sm">
            <div className="flex items-center justify-between text-amber-400 text-xs mb-1">
              <span>Locked / Failed</span>
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div className="text-2xl font-bold text-amber-400 font-mono">{stats.locked_users_count}</div>
            <div className="text-[10px] text-slate-500 mt-0.5">Security lockouts</div>
          </div>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3 bg-slate-900/70 border border-slate-800 rounded-xl">
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, username or email..."
            className="w-full pl-9 pr-3 py-1.5 bg-slate-950/60 border border-slate-700/80 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="px-3 py-1.5 bg-slate-950/60 border border-slate-700/80 rounded-lg text-xs text-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">All Roles</option>
            <option value="admin">Administrators</option>
            <option value="user">Standard Users</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 bg-slate-950/60 border border-slate-700/80 rounded-lg text-xs text-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="disabled">Disabled Only</option>
            <option value="locked">Locked Only</option>
          </select>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-xl overflow-hidden shadow-lg">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-950/60 text-slate-400 border-b border-slate-800 uppercase tracking-wider font-semibold text-[11px]">
                <th className="py-3 px-4">User</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Account Status</th>
                <th className="py-3 px-4">Permissions Scope</th>
                <th className="py-3 px-4">Last Login</th>
                <th className="py-3 px-4">Created Date</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {users.map((u) => {
                const isLocked = u.is_locked;
                return (
                  <tr key={u.id} className="hover:bg-slate-800/40 transition-colors">
                    {/* User info */}
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-slate-200">
                          {u.username.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-semibold text-slate-200 flex items-center gap-1.5">
                            <span>{u.full_name || u.username}</span>
                            {u.id === currentUser?.id && (
                              <span className="text-[10px] px-1.5 py-0.2 rounded bg-blue-500/20 text-blue-300 border border-blue-500/30">
                                You
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono">@{u.username} • {u.email}</div>
                        </div>
                      </div>
                    </td>

                    {/* Role */}
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
                          u.role === 'admin'
                            ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                            : 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                        }`}
                      >
                        <Shield className="w-3 h-3" />
                        <span className="capitalize">{u.role}</span>
                      </span>
                    </td>

                    {/* Status */}
                    <td className="py-3 px-4">
                      {isLocked ? (
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/20 text-amber-300 border border-amber-500/30">
                            <Lock className="w-3 h-3" />
                            Locked Out
                          </span>
                          <button
                            onClick={() => handleUnlockUser(u)}
                            className="p-1 hover:bg-slate-800 rounded text-cyan-400"
                            title="Unlock account immediately"
                          >
                            <Unlock className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : u.is_active ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                          <CheckCircle2 className="w-3 h-3" />
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-700/50 text-slate-400 border border-slate-700">
                          <XCircle className="w-3 h-3" />
                          Disabled
                        </span>
                      )}
                    </td>

                    {/* Permissions summary */}
                    <td className="py-3 px-4">
                      {u.role === 'admin' ? (
                        <span className="text-purple-400 font-medium text-[11px]">All 16 Modules (Full Access)</span>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <span className="text-slate-300 text-[11px]">
                            {u.permissions?.filter((p) => p.access_level !== 'no_access').length || 10} modules enabled
                          </span>
                          <button
                            onClick={() => openPermissionEditor(u)}
                            className="text-cyan-400 hover:text-cyan-300 text-[11px] font-medium underline flex items-center gap-0.5"
                          >
                            <Sliders className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                        </div>
                      )}
                    </td>

                    {/* Last login */}
                    <td className="py-3 px-4 text-slate-400 text-[11px]">
                      {u.last_login_at ? (
                        <div>
                          <div>{formatISTDateTime(u.last_login_at)} IST</div>
                          <div className="text-[10px] text-slate-500 font-mono">{u.last_login_ip || 'local'}</div>
                        </div>
                      ) : (
                        <span className="text-slate-600">Never</span>
                      )}
                    </td>

                    {/* Created date */}
                    <td className="py-3 px-4 text-slate-400 text-[11px]">
                      {formatISTDate(u.created_at)}
                    </td>

                    {/* Actions */}
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => openPermissionEditor(u)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-400 hover:bg-slate-800 transition-colors"
                          title="Configure granular permissions"
                        >
                          <Sliders className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => {
                            setSelectedUser(u);
                            setEditUser({
                              full_name: u.full_name || '',
                              email: u.email,
                              role: u.role,
                              is_active: u.is_active,
                              new_password: ''
                            });
                            setEditModalOpen(true);
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-blue-400 hover:bg-slate-800 transition-colors"
                          title="Edit user details"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => {
                            setSelectedUser(u);
                            setAdminNewPwd('');
                            setResetPwdModalOpen(true);
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-amber-400 hover:bg-slate-800 transition-colors"
                          title="Reset Password"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                        </button>
                        {u.id !== currentUser?.id && (
                          <>
                            <button
                              onClick={() => handleToggleStatus(u)}
                              className={`p-1.5 rounded-lg transition-colors ${
                                u.is_active
                                  ? 'text-slate-400 hover:text-amber-400 hover:bg-slate-800'
                                  : 'text-slate-400 hover:text-emerald-400 hover:bg-slate-800'
                              }`}
                              title={u.is_active ? 'Deactivate account' : 'Activate account'}
                            >
                              {u.is_active ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              onClick={() => handleDeleteUser(u)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-slate-800 transition-colors"
                              title="Delete user permanently"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {users.length === 0 && !loading && (
                <tr>
                  <td colSpan={7} className="text-center py-8 text-slate-500 text-xs">
                    No users matching criteria found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* CREATE USER MODAL */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl relative">
            <button
              onClick={() => setCreateModalOpen(false)}
              className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-slate-100 rounded-lg hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3 mb-5">
              <div className="p-2 rounded-xl bg-blue-500/10 text-blue-400 border border-blue-500/20">
                <UserPlus className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-white">Create New User</h3>
                <p className="text-xs text-slate-400">Add an administrator or standard team member</p>
              </div>
            </div>

            <form onSubmit={handleCreateUser} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Username *</label>
                  <input
                    type="text"
                    required
                    value={newUser.username}
                    onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                    placeholder="e.g. john.devops"
                    className="w-full px-3 py-2 bg-slate-950/60 border border-slate-700 rounded-xl text-slate-100 text-xs focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Full Name</label>
                  <input
                    type="text"
                    value={newUser.full_name}
                    onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })}
                    placeholder="e.g. John Doe"
                    className="w-full px-3 py-2 bg-slate-950/60 border border-slate-700 rounded-xl text-slate-100 text-xs focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Email Address *</label>
                <input
                  type="email"
                  required
                  value={newUser.email}
                  onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                  placeholder="john@organization.com"
                  className="w-full px-3 py-2 bg-slate-950/60 border border-slate-700 rounded-xl text-slate-100 text-xs focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Initial Password * (min 6 chars)</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  placeholder="••••••••••••"
                  className="w-full px-3 py-2 bg-slate-950/60 border border-slate-700 rounded-xl text-slate-100 text-xs focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Assigned Role</label>
                  <select
                    value={newUser.role}
                    onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950/60 border border-slate-700 rounded-xl text-slate-100 text-xs focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="user">Standard User</option>
                    <option value="admin">Platform Administrator</option>
                  </select>
                </div>

                {newUser.role === 'user' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Initial Permissions Preset</label>
                    <select
                      value={newUser.preset}
                      onChange={(e) => setNewUser({ ...newUser, preset: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-950/60 border border-slate-700 rounded-xl text-slate-100 text-xs focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="viewer">Read-Only Viewer</option>
                      <option value="operator">DevOps Operator (SSH/Restart)</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="userActiveCheck"
                  checked={newUser.is_active}
                  onChange={(e) => setNewUser({ ...newUser, is_active: e.target.checked })}
                  className="rounded border-slate-700 text-blue-600 focus:ring-blue-500"
                />
                <label htmlFor="userActiveCheck" className="text-xs text-slate-300">
                  Activate account immediately upon creation
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-blue-500/20"
                >
                  Create User
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT USER MODAL */}
      {editModalOpen && selectedUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 shadow-2xl relative">
            <button
              onClick={() => setEditModalOpen(false)}
              className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-slate-100 rounded-lg hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3 mb-5">
              <div className="p-2 rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                <Edit className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-white">Edit User: {selectedUser.username}</h3>
                <p className="text-xs text-slate-400">Update account profile and status</p>
              </div>
            </div>

            <form onSubmit={handleEditUser} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Full Name</label>
                <input
                  type="text"
                  value={editUser.full_name}
                  onChange={(e) => setEditUser({ ...editUser, full_name: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950/60 border border-slate-700 rounded-xl text-slate-100 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={editUser.email}
                  onChange={(e) => setEditUser({ ...editUser, email: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950/60 border border-slate-700 rounded-xl text-slate-100 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Platform Role</label>
                <select
                  value={editUser.role}
                  onChange={(e) => setEditUser({ ...editUser, role: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950/60 border border-slate-700 rounded-xl text-slate-100 text-xs"
                >
                  <option value="user">Standard User</option>
                  <option value="admin">Administrator</option>
                </select>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="editActiveCheck"
                  checked={editUser.is_active}
                  onChange={(e) => setEditUser({ ...editUser, is_active: e.target.checked })}
                  className="rounded border-slate-700 text-blue-600 focus:ring-blue-500"
                />
                <label htmlFor="editActiveCheck" className="text-xs text-slate-300">
                  Account is Active
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-blue-500/20"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* GRANULAR PERMISSIONS MODAL (16 MODULES) */}
      {permModalOpen && selectedUser && moduleDefs && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-4xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-800 bg-slate-950/50 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/20">
                  <Sliders className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-white flex items-center gap-2">
                    Granular Permission Matrix: <span className="text-cyan-400">@{selectedUser.username}</span>
                  </h3>
                  <p className="text-xs text-slate-400">
                    Configure module-level access and optional resource scope limits
                  </p>
                </div>
              </div>

              <button
                onClick={() => setPermModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-100 rounded-lg hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Presets Bar */}
            <div className="px-6 py-2.5 bg-slate-950/30 border-b border-slate-800 flex items-center justify-between flex-wrap gap-2 text-xs">
              <span className="text-slate-400">Quick Presets:</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => applyPermPreset('viewer')}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[11px]"
                >
                  Read-Only Viewer
                </button>
                <button
                  type="button"
                  onClick={() => applyPermPreset('operator')}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 text-[11px]"
                >
                  DevOps Operator (SSH/Restart)
                </button>
                <button
                  type="button"
                  onClick={() => applyPermPreset('admin')}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-purple-300 border border-slate-700 text-[11px]"
                >
                  Full Access All
                </button>
              </div>
            </div>

            {/* 16 Module Permission Matrix */}
            <div className="p-6 overflow-y-auto space-y-3 flex-1">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {moduleDefs.modules.map((mod) => {
                  const currentLevel = userPermissions[mod.id] || 'no_access';
                  return (
                    <div
                      key={mod.id}
                      className="p-3.5 rounded-xl bg-slate-950/40 border border-slate-800/80 hover:border-slate-700 transition-all flex flex-col justify-between space-y-2.5"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-xs font-semibold text-slate-200">{mod.name}</span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                            {mod.category}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 leading-snug">{mod.description}</p>
                      </div>

                      <div className="space-y-1.5 pt-1 border-t border-slate-800/60">
                        <div className="flex items-center justify-between">
                          <label className="text-[11px] text-slate-400 font-medium">Access Level:</label>
                          <select
                            value={currentLevel}
                            onChange={(e) =>
                              setUserPermissions({
                                ...userPermissions,
                                [mod.id]: e.target.value as PermissionLevel
                              })
                            }
                            className={`px-2.5 py-1 rounded-lg text-xs font-medium border focus:outline-none focus:ring-1 focus:ring-blue-500 ${
                              currentLevel === 'full_access'
                                ? 'bg-emerald-950/40 border-emerald-700 text-emerald-300'
                                : currentLevel === 'execute'
                                ? 'bg-amber-950/40 border-amber-700 text-amber-300'
                                : currentLevel === 'read_write'
                                ? 'bg-blue-950/40 border-blue-700 text-blue-300'
                                : currentLevel === 'read_only'
                                ? 'bg-slate-800 border-slate-700 text-slate-300'
                                : 'bg-red-950/30 border-red-900 text-red-400'
                            }`}
                          >
                            {moduleDefs.levels.map((lvl) => (
                              <option key={lvl.id} value={lvl.id}>
                                {lvl.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* Optional resource scope input for servers, docker, k8s, pipelines */}
                        {['servers', 'docker', 'k8s', 'pipelines'].includes(mod.id) && currentLevel !== 'no_access' && (
                          <div className="pt-1">
                            <input
                              type="text"
                              value={resourceScopes[mod.id] || ''}
                              onChange={(e) =>
                                setResourceScopes({
                                  ...resourceScopes,
                                  [mod.id]: e.target.value
                                })
                              }
                              placeholder="Allowed IDs/Names (e.g. 1, 2) or empty for all"
                              className="w-full px-2.5 py-1 bg-slate-950/80 border border-slate-800 rounded-lg text-[10px] text-slate-300 placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-blue-500"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-3 border-t border-slate-800 bg-slate-950/50 flex items-center justify-between">
              <span className="text-xs text-slate-400">
                Changes take effect immediately across all active user requests.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPermModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSavePermissions}
                  disabled={permSaving}
                  className="px-4 py-2 bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-blue-500/20 disabled:opacity-50"
                >
                  {permSaving ? 'Saving Permissions...' : 'Save Permissions'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ADMIN RESET PASSWORD MODAL */}
      {resetPwdModalOpen && selectedUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-sm p-6 shadow-2xl relative">
            <button
              onClick={() => setResetPwdModalOpen(false)}
              className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-slate-100 rounded-lg hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-white">Reset User Password</h3>
                <p className="text-xs text-slate-400">Set a new password for @{selectedUser.username}</p>
              </div>
            </div>

            <form onSubmit={handleAdminResetPassword} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  New Password (min 6 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={adminNewPwd}
                  onChange={(e) => setAdminNewPwd(e.target.value)}
                  placeholder="Enter new password"
                  className="w-full px-3 py-2 bg-slate-950/60 border border-slate-700 rounded-xl text-slate-100 text-xs focus:ring-2 focus:ring-blue-500"
                  autoFocus
                />
              </div>

              <p className="text-[11px] text-slate-400">
                Note: Resetting the password will immediately revoke all active sessions for this user.
              </p>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setResetPwdModalOpen(false)}
                  className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-amber-500/20"
                >
                  Confirm Reset
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
