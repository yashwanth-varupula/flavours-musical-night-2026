import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, RefreshCw } from 'lucide-react';
import { api } from '../../lib/api';
import { formatINR, formatISTDateTime } from '../../lib/formatters';

interface CustomerWithBookings {
  id: string;
  full_name: string;
  mobile: string;
  email: string | null;
  created_at: string;
  bookings?: Array<{
    id: string;
    booking_reference: string;
    quantity: number;
    total_amount_inr: number;
    payment_status: string;
    status: string;
  }>;
}

export function CustomersPage() {
  const [customers, setCustomers] = useState<CustomerWithBookings[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ customers: CustomerWithBookings[] }>('/customers');
      setCustomers(res.customers);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.full_name.toLowerCase().includes(q) ||
        c.mobile.toLowerCase().includes(q) ||
        (c.email ?? '').toLowerCase().includes(q)
    );
  }, [customers, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
            Guest Directory
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold text-white">Customers</h1>
        </div>
        <button
          type="button"
          onClick={loadCustomers}
          className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3.5 py-2 text-xs text-neutral-300 hover:border-[#D4AF37]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3.5 top-3 h-4 w-4 text-neutral-500" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search customer by name, mobile, or email..."
          className="w-full rounded-lg border border-neutral-800 bg-[#141418] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-neutral-500 focus:border-[#D4AF37] focus:outline-none"
        />
      </div>

      <div className="luxury-card rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-neutral-800 bg-[#0A0A0C] text-[11px] uppercase tracking-wider text-neutral-400">
              <tr>
                <th className="px-4 py-3.5">Customer Name</th>
                <th className="px-4 py-3.5">Mobile</th>
                <th className="px-4 py-3.5">Email</th>
                <th className="px-4 py-3.5">Confirmed Passes</th>
                <th className="px-4 py-3.5">Total Paid</th>
                <th className="px-4 py-3.5">Added</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/80">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-neutral-500">
                    {loading ? 'Loading customers...' : 'No customers found.'}
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const paidBookings = (c.bookings ?? []).filter((b) => b.payment_status === 'PAID');
                  const totalPasses = paidBookings.reduce((acc, b) => acc + b.quantity, 0);
                  const totalSpend = paidBookings.reduce((acc, b) => acc + b.total_amount_inr, 0);
                  return (
                    <tr key={c.id} className="hover:bg-[#1C1C22]/50">
                      <td className="px-4 py-3.5 font-medium text-white">{c.full_name}</td>
                      <td className="px-4 py-3.5 font-mono-code text-xs text-neutral-300">
                        {c.mobile}
                      </td>
                      <td className="px-4 py-3.5 text-neutral-400">{c.email ?? '—'}</td>
                      <td className="px-4 py-3.5 text-white">{totalPasses}</td>
                      <td className="px-4 py-3.5 font-semibold text-[#D4AF37]">
                        {formatINR(totalSpend)}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-neutral-500">
                        {formatISTDateTime(c.created_at)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
