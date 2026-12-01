import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { AuthUser, PermissionLevel, UserPermission } from '../types';
import { api, ApiError } from '../services/api';

const PERMISSION_HIERARCHY: Record<PermissionLevel, number> = {
  no_access: 0,
  read_only: 1,
  read_write: 2,
  execute: 3,
  full_access: 4
};

interface AuthContextType {
  user: AuthUser | null;
  loading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  login: (usernameOrEmail: string, password: string, mfaCode?: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  hasPermission: (module: string, requiredLevel?: PermissionLevel) => boolean;
  hasResourceAccess: (module: string, resourceId: string | number) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  // Initial auth load on mount
  const checkAuth = useCallback(async () => {
    try {
      const token = localStorage.getItem('devopshub_access_token');
      if (!token) {
        setUser(null);
        setLoading(false);
        return;
      }

      const userData = await api.getMe();
      setUser(userData);
    } catch (err: any) {
      console.warn('Authentication check failed:', err?.message || err);
      // Try refresh
      const refToken = localStorage.getItem('devopshub_refresh_token');
      if (refToken) {
        try {
          const refreshed = await api.refreshToken(refToken);
          localStorage.setItem('devopshub_access_token', refreshed.access_token);
          localStorage.setItem('devopshub_refresh_token', refreshed.refresh_token);
          setUser(refreshed.user);
          setLoading(false);
          return;
        } catch {
          // Refresh failed
        }
      }
      localStorage.removeItem('devopshub_access_token');
      localStorage.removeItem('devopshub_refresh_token');
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  const login = async (usernameOrEmail: string, password: string, mfaCode?: string) => {
    const res = await api.login({
      username_or_email: usernameOrEmail,
      password,
      mfa_code: mfaCode
    });

    localStorage.setItem('devopshub_access_token', res.access_token);
    localStorage.setItem('devopshub_refresh_token', res.refresh_token);
    setUser(res.user);
  };

  const logout = async () => {
    try {
      await api.logout();
    } catch (e) {
      // ignore
    } finally {
      localStorage.removeItem('devopshub_access_token');
      localStorage.removeItem('devopshub_refresh_token');
      setUser(null);
    }
  };

  const refreshProfile = async () => {
    try {
      const u = await api.getMe();
      setUser(u);
    } catch {
      // ignore
    }
  };

  const hasPermission = useCallback((module: string, requiredLevel: PermissionLevel = 'read_only'): boolean => {
    if (!user) return false;
    if (user.role === 'admin' || user.is_admin) return true;

    const reqRank = PERMISSION_HIERARCHY[requiredLevel] ?? 1;

    const perm = user.permissions?.find((p) => p.module === module);
    if (perm) {
      const userRank = PERMISSION_HIERARCHY[perm.access_level] ?? 0;
      return userRank >= reqRank;
    }

    // Default fallbacks for standard users
    const defaultReadOnly = ['overview', 'servers', 'processes', 'services', 'docker', 'k8s', 'pipelines', 'network', 'incidents', 'alerts'];
    if (defaultReadOnly.includes(module)) {
      return PERMISSION_HIERARCHY['read_only'] >= reqRank;
    }

    return false;
  }, [user]);

  const hasResourceAccess = useCallback((module: string, resourceId: string | number): boolean => {
    if (!user) return false;
    if (user.role === 'admin' || user.is_admin) return true;

    const perm = user.permissions?.find((p) => p.module === module);
    if (!perm || !perm.allowed_resource_ids || perm.allowed_resource_ids.length === 0) {
      return true; // No restricted scope means access to all permitted in this module
    }

    return perm.allowed_resource_ids.map(String).includes(String(resourceId));
  }, [user]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: !!user,
        isAdmin: !!(user && (user.role === 'admin' || user.is_admin)),
        login,
        logout,
        refreshProfile,
        hasPermission,
        hasResourceAccess
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
