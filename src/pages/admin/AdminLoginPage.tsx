import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, Lock, Mail, AlertCircle, ArrowLeft } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ConfigNoticeBanner } from '../../components/ConfigNoticeBanner';

export function AdminLoginPage() {
  const { signIn, staff, authError, loading } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && staff && staff.is_active) {
      navigate(staff.role_id === 'ENTRY_STAFF' ? '/admin/tickets' : '/admin', { replace: true });
    }
  }, [loading, staff, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const res = await signIn(email.trim(), password);
    if (res.error) {
      setError(res.error);
    }
    setSubmitting(false);
  };

  return (
    <div className="min-h-screen bg-[#0A0A0C] text-[#F5F2EB] flex flex-col">
      <ConfigNoticeBanner />

      <div className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-md space-y-6">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs uppercase tracking-wider text-neutral-400 hover:text-[#D4AF37]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Public Site
          </Link>

          <div className="luxury-card rounded-2xl p-6 sm:p-8">
            <div className="flex items-center gap-3 border-b border-neutral-800 pb-5">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#D4AF37]/40 bg-[#0A0A0C] text-[#D4AF37]">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <p className="text-[11px] font-semibold tracking-[0.2em] text-[#D4AF37] uppercase">
                  Flavours Restaurant
                </p>
                <h1 className="font-display text-2xl font-bold text-white">
                  Staff &amp; Admin Portal
                </h1>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label htmlFor="staff-email" className="block text-xs font-medium text-neutral-300">
                  Staff Email
                </label>
                <div className="relative mt-1.5">
                  <Mail className="absolute left-3.5 top-3.5 h-4 w-4 text-neutral-500" />
                  <input
                    id="staff-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@flavoursrestaurant.in"
                    className="w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] py-3 pl-10 pr-4 text-sm text-white placeholder:text-neutral-600 focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="staff-password"
                  className="block text-xs font-medium text-neutral-300"
                >
                  Password
                </label>
                <div className="relative mt-1.5">
                  <Lock className="absolute left-3.5 top-3.5 h-4 w-4 text-neutral-500" />
                  <input
                    id="staff-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] py-3 pl-10 pr-4 text-sm text-white placeholder:text-neutral-600 focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              {(error || authError) && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>{error || authError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-[#D4AF37] py-3.5 text-xs font-bold uppercase tracking-[0.18em] text-[#0A0A0C] transition-colors hover:bg-[#F0D78C] disabled:opacity-50"
              >
                {submitting ? 'Authenticating...' : 'Sign In to Portal'}
              </button>
            </form>

            <p className="mt-5 text-[11px] leading-relaxed text-neutral-500">
              Access is restricted to authorized Flavours Restaurant personnel (Super Admin,
              Manager, and Entry Staff). All actions are logged.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
