import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { HomePage } from '../pages/HomePage';
import { BookingPage } from '../pages/BookingPage';
import { ProtectedRoute } from '../components/ProtectedRoute';
import { QrScannerPage } from '../pages/admin/QrScannerPage';
import { EventProvider } from '../context/EventContext';

const mockUseAuth = vi.fn();
vi.mock('../context/AuthContext', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useAuth: () => mockUseAuth(),
}));

const mockApiGet = vi.fn();
const mockApiPost = vi.fn();
vi.mock('../lib/api', () => ({
  API_BASE_URL: 'http://localhost:5000/api',
  getAuthToken: () => null,
  setAuthToken: () => {},
  api: {
    get: (...args: unknown[]) => mockApiGet(...args),
    post: (...args: unknown[]) => mockApiPost(...args),
    patch: vi.fn(),
  },
}));

describe('UI, Booking Calculations, RBAC & QR Scanner Workflows', () => {
  beforeEach(() => {
    mockApiGet.mockReset();
    mockApiPost.mockReset();
    mockApiGet.mockRejectedValue(new Error('offline in unit test'));
    mockUseAuth.mockReturnValue({
      isAuthenticated: false,
      staff: null,
      loading: false,
      authError: null,
      signIn: vi.fn(),
      signOut: vi.fn(),
      hasRole: () => false,
      refreshStaff: vi.fn(),
    });
  });

  it('renders Public HomePage with required branding, price ₹1,559, and CTA', () => {
    render(
      <MemoryRouter>
        <EventProvider>
          <HomePage />
        </EventProvider>
      </MemoryRouter>
    );

    expect(screen.getAllByText(/FLAVOURS RESTAURANT/i).length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: /MUSICAL NIGHT/i, level: 1 })).toBeInTheDocument();
    expect(screen.getAllByText(/31 DECEMBER 2026/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/BOOK YOUR TICKETS/i)).toBeInTheDocument();
    expect(screen.getByText(/Gala Dinner & Refreshments/i)).toBeInTheDocument();
  });

  it('updates BookingPage total dynamically: 1 = ₹1,559, 2 = ₹3,118, 3 = ₹4,677', () => {
    render(
      <MemoryRouter>
        <EventProvider>
          <BookingPage />
        </EventProvider>
      </MemoryRouter>
    );

    const totalEl = screen.getByTestId('booking-total');
    expect(totalEl.textContent).toContain('1,559');

    const incBtn = screen.getByLabelText('Increase quantity');
    fireEvent.click(incBtn);
    expect(totalEl.textContent).toContain('3,118');

    fireEvent.click(incBtn);
    expect(totalEl.textContent).toContain('4,677');
  });

  it('enforces role-based permissions: ENTRY_STAFF redirected from Overview to Scanner', () => {
    mockUseAuth.mockReturnValue({
      isAuthenticated: true,
      staff: { id: 's1', role_id: 'ENTRY_STAFF', is_active: true },
      loading: false,
      authError: null,
      signIn: vi.fn(),
      signOut: vi.fn(),
      hasRole: (roles: string[]) => roles.includes('ENTRY_STAFF'),
      refreshStaff: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'MANAGER']}>
                <div>Admin Overview Secret</div>
              </ProtectedRoute>
            }
          />
          <Route path="/admin/scanner" element={<div>Gate Scanner View</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.queryByText('Admin Overview Secret')).not.toBeInTheDocument();
    expect(screen.getByText('Gate Scanner View')).toBeInTheDocument();
  });

  it('handles QR Scanner verdicts: GREEN group partial check-in, RED duplicate, ORANGE unpaid', async () => {
    mockApiPost
      .mockResolvedValueOnce({
        status_code: 'VALID_READY',
        color: 'GREEN',
        headline: 'VALID TICKET - ENTRY APPROVED',
        message: '4 of 4 guest(s) remaining for entry.',
        ticket_number: 'FLV-D-2026-0010',
        booking_reference: 'FMN-2026-01005',
        customer_name: 'Kiran Kumar',
        paid_quantity: 4,
        admitted_total: 0,
        remaining_guests: 4,
      })
      .mockResolvedValueOnce({
        status_code: 'APPROVED',
        color: 'GREEN',
        headline: 'VALID TICKET - ENTRY APPROVED',
        message: 'Admitted 2 guest(s). Remaining in booking: 2.',
        ticket_number: 'FLV-D-2026-0010',
        booking_reference: 'FMN-2026-01005',
        customer_name: 'Kiran Kumar',
        guests_admitted_now: 2,
        paid_quantity: 4,
        admitted_total: 2,
        remaining_guests: 2,
      })
      .mockResolvedValueOnce({
        status_code: 'PAYMENT_NOT_VERIFIED',
        color: 'ORANGE',
        headline: 'PAYMENT NOT VERIFIED',
        message: 'Booking payment status is PENDING.',
      })
      .mockResolvedValueOnce({
        status_code: 'ALREADY_USED',
        color: 'RED',
        headline: 'TICKET ALREADY USED',
        message: 'All 4 guest(s) have already entered.',
      });

    render(
      <MemoryRouter>
        <QrScannerPage />
      </MemoryRouter>
    );

    const input = screen.getByPlaceholderText(/Paste QR token/i);
    const verifyBtn = screen.getByRole('button', { name: /Verify/i });

    fireEvent.change(input, { target: { value: 'valid_group_token_123456' } });
    fireEvent.click(verifyBtn);

    await waitFor(() => {
      expect(screen.getByText('VALID TICKET - ENTRY APPROVED')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '2' }));
    fireEvent.click(screen.getByRole('button', { name: /Approve & Admit 2 Guests/i }));

    await waitFor(() => {
      expect(screen.getByText(/Remaining in booking: 2/i)).toBeInTheDocument();
    });

    fireEvent.change(input, { target: { value: 'unpaid_token' } });
    fireEvent.click(verifyBtn);

    await waitFor(() => {
      expect(screen.getByText('PAYMENT NOT VERIFIED')).toBeInTheDocument();
    });

    fireEvent.change(input, { target: { value: 'used_token' } });
    fireEvent.click(verifyBtn);

    await waitFor(() => {
      expect(screen.getByText('TICKET ALREADY USED')).toBeInTheDocument();
    });
  });
});
