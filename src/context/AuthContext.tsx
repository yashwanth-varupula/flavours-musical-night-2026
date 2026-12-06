import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, getAuthToken, setAuthToken } from '../lib/api';
import type { StaffProfile, StaffRole } from '../types/database';

interface AuthContextValue {
  isAuthenticated: boolean;
  staff: StaffProfile | null;
  loading: boolean;
  authError: string | null;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  hasRole: (roles: StaffRole[]) => boolean;
  refreshStaff: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [staff, setStaff] = useState<StaffProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadCurrentStaff = useCallback(async () => {
    const token = getAuthToken();
    if (!token) {
      setStaff(null);
      setLoading(false);
      return;
    }

    try {
      const res = await api.get<{ staff: StaffProfile }>('/auth/me');
      setStaff(res.staff);
      setAuthError(null);
    } catch {
      setAuthToken(null);
      setStaff(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCurrentStaff();
  }, [loadCurrentStaff]);

  const signIn = async (email: string, password: string) => {
    setAuthError(null);
    try {
      const res = await api.post<{ token: string; staff: StaffProfile }>(
        '/auth/login',
        { email, password },
        { auth: false }
      );
      setAuthToken(res.token);
      setStaff(res.staff);
      return { error: null };
    } catch (err) {
      const msg = (err as Error).message;
      setAuthError(msg);
      return { error: msg };
    }
  };

  const signOut = async () => {
    setAuthToken(null);
    setStaff(null);
    setAuthError(null);
  };

  const hasRole = useCallback(
    (roles: StaffRole[]) => {
      if (!staff || !staff.is_active) return false;
      return roles.includes(staff.role_id);
    },
    [staff]
  );

  const refreshStaff = async () => {
    await loadCurrentStaff();
  };

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated: Boolean(staff && staff.is_active),
        staff,
        loading,
        authError,
        signIn,
        signOut,
        hasRole,
        refreshStaff,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
