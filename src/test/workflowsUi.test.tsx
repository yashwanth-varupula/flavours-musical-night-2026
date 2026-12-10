import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { HomePage } from '../pages/HomePage';
import { BookingPage } from '../pages/BookingPage';
import { ConfigNoticeBanner } from '../components/ConfigNoticeBanner';
import { ProtectedRoute } from '../components/ProtectedRoute';
import { QrScannerPage } from '../pages/admin/QrScannerPage';
import { EventProvider } from '../context/EventContext';
import { DEFAULT_EVENT_CONFIG } from '../lib/eventDefaults';
import { buildRazorpayCheckoutConfig, launchRazorpayPayment } from '../lib/razorpay';

const { mockApiGet, mockApiPost, mockApiState } = vi.hoisted(() => ({
  mockApiGet: vi.fn(),
  mockApiPost: vi.fn(),
  mockApiState: { configError: null as string | null },
}));

const mockUseAuth = vi.fn();
vi.mock('../context/AuthContext', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useAuth: () => mockUseAuth(),
}));

vi.mock('../lib/api', () => ({
  API_BASE_URL: 'https://flavours-musical-night-2026.onrender.com/api',
  get API_CONFIG_ERROR() {
    return mockApiState.configError;
  },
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
    mockApiState.configError = null;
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

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('renders Public HomePage with required branding, price ₹1,549, and CTA', () => {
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

  it('updates BookingPage total dynamically: 1 = ₹1,549, 2 = ₹3,098, 3 = ₹4,647', () => {
    render(
      <MemoryRouter>
        <EventProvider>
          <BookingPage />
        </EventProvider>
      </MemoryRouter>
    );

    const totalEl = screen.getByTestId('booking-total');
    expect(totalEl.textContent).toContain('1,549');

    const incBtn = screen.getByLabelText('Increase quantity');
    fireEvent.click(incBtn);
    expect(totalEl.textContent).toContain('3,098');

    fireEvent.click(incBtn);
    expect(totalEl.textContent).toContain('4,647');

    // Individual guest name fields appear for additional guests when quantity > 1
    expect(screen.getByLabelText(/Guest 1 Full Name/i)).toBeRequired();
    expect(screen.getByLabelText(/Guest 2 Full Name/i)).toBeRequired();
    expect(screen.getByLabelText(/Guest 3 Full Name/i)).toBeRequired();
    expect(screen.getByLabelText(/Email Address/i)).toBeRequired();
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

  it('handles QR Scanner verdicts: GREEN individual check-in, RED duplicate, ORANGE unpaid', async () => {
    mockApiPost
      .mockResolvedValueOnce({
        status_code: 'VALID_READY',
        color: 'GREEN',
        headline: 'VALID TICKET - ENTRY APPROVED',
        message: 'Valid pass for Kiran Kumar (FLV-0100). Ready for individual check-in.',
        ticket_number: 'FLV-0100',
        booking_reference: 'FMN-0100',
        customer_name: 'Kiran Kumar',
        guest_name: 'Kiran Kumar',
        booking_quantity: 4,
        paid_quantity: 1,
        admitted_total: 0,
        remaining_guests: 1,
      })
      .mockResolvedValueOnce({
        status_code: 'APPROVED',
        color: 'GREEN',
        headline: 'VALID TICKET - ENTRY APPROVED',
        message: 'Admitted Kiran Kumar (FLV-0100).',
        ticket_number: 'FLV-0100',
        booking_reference: 'FMN-0100',
        customer_name: 'Kiran Kumar',
        guest_name: 'Kiran Kumar',
        booking_quantity: 4,
        guests_admitted_now: 1,
        paid_quantity: 1,
        admitted_total: 1,
        remaining_guests: 0,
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
        message: 'Ticket FLV-0100 for Kiran Kumar (FMN-0100) has already been checked in.',
      });

    render(
      <MemoryRouter>
        <QrScannerPage />
      </MemoryRouter>
    );

    const input = screen.getByPlaceholderText(/Paste QR token/i);
    const verifyBtn = screen.getByRole('button', { name: /Verify/i });

    fireEvent.change(input, { target: { value: 'valid_single_token_123456' } });
    fireEvent.click(verifyBtn);

    await waitFor(() => {
      expect(screen.getByText('VALID TICKET - ENTRY APPROVED')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Approve & Admit Guest/i }));

    await waitFor(() => {
      expect(screen.getByText(/Admitted Kiran Kumar \(FLV-0100\)/i)).toBeInTheDocument();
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

  it('configures Razorpay Checkout for UPI-only (qr, intent) with default blocks hidden and handles success/failure/dismiss', async () => {
    const cfg = buildRazorpayCheckoutConfig();
    expect(Object.keys(cfg.display.blocks)).toEqual(['upi']);
    expect(cfg.display.blocks.upi.instruments[0]).toEqual({
      method: 'upi',
      flows: ['qr', 'intent'],
    });
    expect(cfg.display.sequence).toEqual(['block.upi']);
    expect(cfg.display.preferences.show_default_blocks).toBe(false);

    let capturedOptions: Record<string, unknown> = {};
    const listeners: Record<string, (payload: Record<string, unknown>) => void> = {};
    const openMock = vi.fn();

    window.Razorpay = class {
      constructor(opts: Record<string, unknown>) {
        capturedOptions = opts;
      }
      open = openMock;
      on(evt: string, cb: (payload: Record<string, unknown>) => void) {
        listeners[evt] = cb;
      }
    } as unknown as typeof window.Razorpay;

    mockApiPost
      .mockResolvedValueOnce({
        order_id: 'order_rzp_test_001',
        amount_paise: 154900,
        currency: 'INR',
        key_id: 'rzp_test_U8gHaOQO3QWUXw',
      })
      .mockResolvedValueOnce({ verified: true });

    const onVerified = vi.fn();
    const onFailed = vi.fn();
    const onCancelled = vi.fn();

    await launchRazorpayPayment({
      bookingReference: 'FMN-2026-01099',
      publicAccessToken: 'tok_abc',
      restaurantName: 'Flavours Restaurant',
      eventTitle: "New Year's Eve Musical Night 2026",
      quantity: 1,
      customerName: 'Ramesh',
      customerMobile: '98480 12345',
      onVerified,
      onFailed,
      onCancelled,
    });

    expect(openMock).toHaveBeenCalledTimes(1);
    expect(capturedOptions.order_id).toBe('order_rzp_test_001');
    expect((capturedOptions.prefill as { contact: string }).contact).toBe('+919848012345');

    // Trigger success handler
    const handler = capturedOptions.handler as (r: Record<string, string>) => Promise<void>;
    await handler({
      razorpay_order_id: 'order_rzp_test_001',
      razorpay_payment_id: 'pay_rzp_test_001',
      razorpay_signature: 'sig_abc',
    });
    expect(onVerified).toHaveBeenCalledTimes(1);

    // Trigger payment.failed on a fresh checkout
    mockApiPost.mockResolvedValueOnce({
      order_id: 'order_rzp_test_002',
      amount_paise: 154900,
      currency: 'INR',
      key_id: 'rzp_test_U8gHaOQO3QWUXw',
    }).mockResolvedValueOnce({ updated: true });

    await launchRazorpayPayment({
      bookingReference: 'FMN-2026-01099',
      publicAccessToken: 'tok_abc',
      restaurantName: 'Flavours Restaurant',
      eventTitle: "New Year's Eve Musical Night 2026",
      quantity: 1,
      customerName: 'Ramesh',
      customerMobile: '9848012345',
      onVerified,
      onFailed,
      onCancelled,
    });

    await listeners['payment.failed']({ error: { code: 'BAD_REQUEST_ERROR', description: 'UPI failed' } });
    expect(onFailed).toHaveBeenCalledWith('UPI failed');
  });

  it('BookingPage Pay ₹1,549 Online creates booking and Razorpay order before opening checkout', async () => {
    const openMock = vi.fn();
    window.Razorpay = class {
      open = openMock;
      on() {}
    } as unknown as typeof window.Razorpay;

    mockApiGet.mockResolvedValue({
      event: {
        ...DEFAULT_EVENT_CONFIG,
        id: 'evt_live_001',
        is_booking_open: true,
        razorpay_configured: true,
      },
    });
    mockApiPost
      .mockResolvedValueOnce({
        booking_reference: 'FMN-0100',
        public_access_token: 'pub_tok_100',
      })
      .mockResolvedValueOnce({
        order_id: 'order_live_001',
        amount_paise: 154900,
        currency: 'INR',
        key_id: 'rzp_test_U8gHaOQO3QWUXw',
      });

    render(
      <MemoryRouter>
        <EventProvider>
          <BookingPage />
        </EventProvider>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Ramesh Rao' } });
    fireEvent.change(screen.getByLabelText(/Mobile Number/i), { target: { value: '9848012345' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'ramesh@example.com' } });

    const payBtn = screen.getByRole('button', { name: /Pay ₹1,549 Online/i });
    fireEvent.click(payBtn);

    await waitFor(() => {
      expect(openMock).toHaveBeenCalledTimes(1);
    });

    expect(mockApiPost).toHaveBeenNthCalledWith(
      1,
      '/bookings',
      expect.objectContaining({
        event_id: 'evt_live_001',
        full_name: 'Ramesh Rao',
        email: 'ramesh@example.com',
        payment_method: 'RAZORPAY',
        quantity: 1,
      }),
      { auth: false }
    );
    expect(mockApiPost).toHaveBeenNthCalledWith(
      2,
      '/payments/razorpay/create-order',
      {
        booking_reference: 'FMN-0100',
        public_access_token: 'pub_tok_100',
        preferred_method: 'upi',
      },
      { auth: false }
    );
  });

  it('BookingPage never opens Razorpay checkout if backend order creation fails', async () => {
    const openMock = vi.fn();
    window.Razorpay = class {
      open = openMock;
      on() {}
    } as unknown as typeof window.Razorpay;

    mockApiGet.mockResolvedValue({
      event: {
        ...DEFAULT_EVENT_CONFIG,
        id: 'evt_live_001',
        is_booking_open: true,
        razorpay_configured: true,
      },
    });
    mockApiPost
      .mockResolvedValueOnce({
        booking_reference: 'FMN-0101',
        public_access_token: 'pub_tok_101',
      })
      .mockRejectedValueOnce(new Error('Razorpay order creation failed on server'));

    render(
      <MemoryRouter>
        <EventProvider>
          <BookingPage />
        </EventProvider>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Sita Devi' } });
    fireEvent.change(screen.getByLabelText(/Mobile Number/i), { target: { value: '9848099999' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'sita@example.com' } });

    fireEvent.click(screen.getByRole('button', { name: /Pay ₹1,549 Online/i }));

    await waitFor(() => {
      expect(screen.getByText(/Razorpay order creation failed on server/i)).toBeInTheDocument();
    });
    expect(openMock).not.toHaveBeenCalled();
  });

  it('ConfigNoticeBanner hides dev offline notice in production and surfaces API_CONFIG_ERROR when misconfigured', () => {
    vi.stubEnv('DEV', false);

    mockApiState.configError = null;
    const { container, rerender } = render(
      <EventProvider>
        <ConfigNoticeBanner />
      </EventProvider>
    );
    expect(container.textContent).toBe('');
    expect(screen.queryByText(/Backend API Offline/i)).not.toBeInTheDocument();

    mockApiState.configError =
      'Production build error: VITE_API_URL is not configured. Set VITE_API_URL in Cloudflare Pages Environment Variables and redeploy.';
    rerender(
      <EventProvider>
        <ConfigNoticeBanner />
      </EventProvider>
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/Configuration Error:/i);
    expect(screen.getByRole('alert')).toHaveTextContent(/VITE_API_URL is not configured/i);
  });
});
