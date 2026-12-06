import { useState } from 'react';
import { NavLink, Outlet, Link } from 'react-router-dom';
import {
  LayoutDashboard,
  CalendarCheck,
  Users,
  Layers,
  Ticket,
  IndianRupee,
  QrCode,
  DoorOpen,
  BarChart3,
  Settings,
  UserCog,
  LogOut,
  Menu,
  X,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { StaffRole } from '../../types/database';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: StaffRole[];
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, roles: ['SUPER_ADMIN', 'MANAGER'], end: true },
  { to: '/admin/bookings', label: 'Bookings', icon: CalendarCheck, roles: ['SUPER_ADMIN', 'MANAGER'] },
  { to: '/admin/customers', label: 'Customers', icon: Users, roles: ['SUPER_ADMIN', 'MANAGER'] },
  { to: '/admin/inventory', label: 'Physical Inventory', icon: Layers, roles: ['SUPER_ADMIN', 'MANAGER'] },
  { to: '/admin/digital-tickets', label: 'Digital Tickets', icon: Ticket, roles: ['SUPER_ADMIN', 'MANAGER'] },
  { to: '/admin/payments', label: 'Payment Management', icon: IndianRupee, roles: ['SUPER_ADMIN', 'MANAGER'] },
  { to: '/admin/scanner', label: 'QR Scanner', icon: QrCode, roles: ['SUPER_ADMIN', 'MANAGER', 'ENTRY_STAFF'] },
  { to: '/admin/entry', label: 'Entry Management', icon: DoorOpen, roles: ['SUPER_ADMIN', 'MANAGER', 'ENTRY_STAFF'] },
  { to: '/admin/reports', label: 'Reports', icon: BarChart3, roles: ['SUPER_ADMIN', 'MANAGER'] },
  { to: '/admin/settings', label: 'Event Settings', icon: Settings, roles: ['SUPER_ADMIN'] },
  { to: '/admin/staff', label: 'Staff & Roles', icon: UserCog, roles: ['SUPER_ADMIN'] },
];

export function AdminLayout() {
  const { staff, signOut } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const visibleItems = NAV_ITEMS.filter((item) =>
    staff ? item.roles.includes(staff.role_id) : false
  );

  const renderLinks = (onClick?: () => void) => (
    <nav className="flex-1 space-y-1 px-3 py-4 overflow-y-auto">
      {visibleItems.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onClick}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-xs font-medium tracking-wide transition-colors ${
                isActive
                  ? 'bg-[#D4AF37]/15 text-[#F0D78C] border border-[#D4AF37]/40'
                  : 'text-neutral-400 hover:bg-[#1C1C22] hover:text-white border border-transparent'
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#0A0A0C] text-[#F5F2EB] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-[#D4AF37]/20 bg-[#101013]">
        <div className="border-b border-neutral-800 px-5 py-5">
          <p className="text-[10px] font-semibold tracking-[0.22em] text-[#D4AF37] uppercase">
            Flavours Restaurant
          </p>
          <p className="mt-1 font-display text-lg font-bold text-white">Musical Night 2026</p>
          <p className="mt-1 text-[11px] text-neutral-400">
            {staff?.profile?.full_name ?? 'Staff'} •{' '}
            <span className="text-[#D4AF37]">{staff?.role_id.replace('_', ' ')}</span>
          </p>
        </div>

        {renderLinks()}

        <div className="border-t border-neutral-800 p-4 space-y-2">
          <Link
            to="/"
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs text-neutral-400 hover:bg-[#1C1C22] hover:text-white"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            View Public Website
          </Link>
          <button
            type="button"
            onClick={signOut}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-rose-300 hover:bg-rose-950/30"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Header + Drawer */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="flex items-center justify-between border-b border-[#D4AF37]/20 bg-[#101013] px-4 py-3 lg:hidden">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setSidebarOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#D4AF37]/30 bg-[#141418] text-[#D4AF37]"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-[#D4AF37]">
                Flavours Admin
              </p>
              <p className="text-xs font-medium text-white">
                {staff?.role_id.replace('_', ' ')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={signOut}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-800 px-3 py-1.5 text-xs text-rose-300"
          >
            <LogOut className="h-3.5 w-3.5" />
            Exit
          </button>
        </header>

        {sidebarOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-black/70"
              onClick={() => setSidebarOpen(false)}
            />
            <div className="relative flex w-68 flex-col bg-[#101013] border-r border-[#D4AF37]/25 z-10">
              <div className="flex items-center justify-between border-b border-neutral-800 px-4 py-4">
                <div>
                  <p className="text-xs font-bold text-[#D4AF37]">FLAVOURS 2026</p>
                  <p className="text-xs text-neutral-400">{staff?.profile?.full_name}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  className="text-neutral-400 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              {renderLinks(() => setSidebarOpen(false))}
            </div>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-x-hidden">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
