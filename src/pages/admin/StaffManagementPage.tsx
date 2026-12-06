import React, { useCallback, useEffect, useState } from 'react';
import { UserPlus, RefreshCw, Shield } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { api } from '../../lib/api';
import { formatISTDateTime } from '../../lib/formatters';
import type { StaffProfile, StaffRole } from '../../types/database';

export function StaffManagementPage() {
  const [staffList, setStaffList] = useState<StaffProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [employeeCode, setEmployeeCode] = useState('');
  const [roleId, setRoleId] = useState<StaffRole>('ENTRY_STAFF');

  const loadStaff = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ staff: StaffProfile[] }>('/staff');
      setStaffList(res.staff);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setFeedback(null);

    try {
      await api.post('/staff', {
        full_name: fullName.trim(),
        email: email.trim(),
        phone: phone.trim() || null,
        password,
        employee_code: employeeCode.trim().toUpperCase(),
        role_id: roleId,
      });
      setFeedback(`Staff account created for ${fullName} (${roleId}).`);
      setFullName('');
      setEmail('');
      setPhone('');
      setPassword('');
      setEmployeeCode('');
      await loadStaff();
    } catch (err) {
      setFeedback(`Error: ${(err as Error).message}`);
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (member: StaffProfile) => {
    try {
      await api.patch(`/staff/${member.id}`, {
        is_active: !member.is_active,
      });
      await loadStaff();
    } catch (err) {
      setFeedback(`Error: ${(err as Error).message}`);
    }
  };

  const handleRoleChange = async (member: StaffProfile, nextRole: StaffRole) => {
    try {
      await api.patch(`/staff/${member.id}`, {
        role_id: nextRole,
      });
      await loadStaff();
    } catch (err) {
      setFeedback(`Error: ${(err as Error).message}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
            Role-Based Access Control
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold text-white">Staff Management</h1>
        </div>
        <button
          type="button"
          onClick={loadStaff}
          className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3.5 py-2 text-xs text-neutral-300"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <form onSubmit={handleCreate} className="luxury-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#F0D78C]">
          <UserPlus className="h-4 w-4 text-[#D4AF37]" />
          Create New Staff Account
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Full Name *"
            className="rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3.5 py-2.5 text-sm text-white"
          />
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email Address *"
            className="rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3.5 py-2.5 text-sm text-white"
          />
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Mobile Number"
            className="rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3.5 py-2.5 text-sm text-white"
          />
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Temporary Password (min 8 chars) *"
            className="rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3.5 py-2.5 text-sm text-white"
          />
          <input
            type="text"
            required
            value={employeeCode}
            onChange={(e) => setEmployeeCode(e.target.value)}
            placeholder="Code (e.g. FLV-GATE-01) *"
            className="rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3.5 py-2.5 font-mono-code text-sm text-white"
          />
          <select
            value={roleId}
            onChange={(e) => setRoleId(e.target.value as StaffRole)}
            className="rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3.5 py-2.5 text-sm text-white"
          >
            <option value="ENTRY_STAFF">ENTRY STAFF (QR Scanner Only)</option>
            <option value="MANAGER">MANAGER (Bookings, Inventory, Reports)</option>
            <option value="SUPER_ADMIN">SUPER ADMIN (Full Access)</option>
          </select>
        </div>

        {feedback && (
          <div className="rounded-lg border border-[#D4AF37]/40 bg-[#0A0A0C] px-3.5 py-2.5 text-xs text-[#F0D78C]">
            {feedback}
          </div>
        )}

        <button
          type="submit"
          disabled={creating}
          className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0A0A0C] disabled:opacity-50"
        >
          <Shield className="h-4 w-4" />
          {creating ? 'Creating...' : 'Create Staff Account'}
        </button>
      </form>

      <div className="luxury-card rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-neutral-800 bg-[#0A0A0C] text-[11px] uppercase tracking-wider text-neutral-400">
              <tr>
                <th className="px-4 py-3.5">Code</th>
                <th className="px-4 py-3.5">Staff Member</th>
                <th className="px-4 py-3.5">Role</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5">Created</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/80">
              {staffList.map((m) => (
                <tr key={m.id} className="hover:bg-[#1C1C22]/50">
                  <td className="px-4 py-3.5 font-mono-code text-xs font-bold text-[#D4AF37]">
                    {m.employee_code}
                  </td>
                  <td className="px-4 py-3.5">
                    <p className="font-medium text-white">{m.profile?.full_name}</p>
                    <p className="text-xs text-neutral-400">{m.profile?.email}</p>
                  </td>
                  <td className="px-4 py-3.5">
                    <select
                      value={m.role_id}
                      onChange={(e) => handleRoleChange(m, e.target.value as StaffRole)}
                      className="rounded border border-neutral-700 bg-[#0A0A0C] px-2.5 py-1 text-xs text-white"
                    >
                      <option value="ENTRY_STAFF">ENTRY_STAFF</option>
                      <option value="MANAGER">MANAGER</option>
                      <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                    </select>
                  </td>
                  <td className="px-4 py-3.5">
                    <StatusBadge status={m.is_active ? 'ACTIVE' : 'CANCELLED'} />
                  </td>
                  <td className="px-4 py-3.5 text-xs text-neutral-400">
                    {formatISTDateTime(m.created_at)}
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleToggleActive(m)}
                      className="rounded-md border border-neutral-700 px-3 py-1 text-xs text-neutral-300 hover:border-[#D4AF37]"
                    >
                      {m.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
