export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    PAID: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    CONFIRMED: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    ACTIVE: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    SENT: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    AVAILABLE: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    APPROVED: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',

    PENDING: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    PENDING_PAYMENT: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    RESERVED: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    UNISSUED: 'border-neutral-600 bg-neutral-800 text-neutral-300',

    CHECKED_IN: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
    SOLD: 'border-[#D4AF37]/50 bg-[#D4AF37]/15 text-[#F0D78C]',

    FAILED: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
    CANCELLED: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
    EXPIRED: 'border-neutral-600 bg-neutral-800 text-neutral-400',
    ARCHIVED: 'border-neutral-700 bg-neutral-900 text-neutral-500',
    DAMAGED: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
    VOID: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
    REFUNDED: 'border-purple-500/40 bg-purple-500/15 text-purple-300',
    ALREADY_USED: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
    INVALID_TICKET: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
    PAYMENT_NOT_VERIFIED: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    CANCELLED_OR_VOID: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  };

  const cls = map[status] ?? 'border-neutral-700 bg-neutral-800 text-neutral-300';
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide uppercase ${cls}`}
    >
      {status.replace(/_/g, ' ')}
    </span>
  );
}
