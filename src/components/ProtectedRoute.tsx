import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import type { StaffRole } from '../types/database';

export function ProtectedRoute({
  children,
  allowedRoles,
}: {
  children: React.ReactNode;
  allowedRoles?: StaffRole[];
}) {
  const { isAuthenticated, staff, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0A0A0C] text-[#D4AF37]">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#D4AF37] border-t-transparent" />
          <p className="mt-3 text-xs tracking-[0.2em] uppercase">Verifying Credentials</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !staff || !staff.is_active) {
    return <Navigate to="/admin/login" state={{ from: location }} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(staff.role_id)) {
    const fallback = staff.role_id === 'ENTRY_STAFF' ? '/admin/scanner' : '/admin';
    return <Navigate to={fallback} replace />;
  }

  return <>{children}</>;
}
