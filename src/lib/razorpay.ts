import { api } from './api';

export type OnlinePreferredMethod = 'upi' | 'card' | 'netbanking';

interface RazorpayInstance {
  open: () => void;
  on: (event: string, cb: (payload: Record<string, unknown>) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

export async function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (window.Razorpay) return true;
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export interface RazorpayCheckoutParams {
  bookingReference: string;
  publicAccessToken: string;
  restaurantName: string;
  eventTitle: string;
  quantity: number;
  customerName: string;
  customerMobile: string;
  customerEmail?: string | null;
  preferredMethod?: OnlinePreferredMethod | null;
  onVerified: () => void | Promise<void>;
  onFailed: (message: string) => void | Promise<void>;
  onCancelled: () => void | Promise<void>;
}

function normalizeContactForRazorpay(rawMobile: string): string {
  const digits = rawMobile.replace(/[^0-9]/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length > 10) return `+${digits}`;
  return rawMobile.trim();
}

export function buildRazorpayCheckoutConfig(_preferredMethod?: OnlinePreferredMethod | null) {
  return {
    display: {
      blocks: {
        upi: {
          name: 'Pay using UPI',
          instruments: [
            {
              method: 'upi',
              flows: ['qr', 'intent'],
            },
          ],
        },
      },
      sequence: ['block.upi'],
      preferences: {
        show_default_blocks: false,
      },
    },
  };
}

export async function launchRazorpayPayment(params: RazorpayCheckoutParams): Promise<void> {
  const loaded = await loadRazorpayScript();
  if (!loaded || !window.Razorpay) {
    throw new Error('Unable to load Razorpay Checkout SDK. Please check your connection.');
  }

  const orderData = await api.post<{
    order_id: string;
    amount_paise: number;
    currency: string;
    key_id: string;
  }>(
    '/payments/razorpay/create-order',
    {
      booking_reference: params.bookingReference,
      public_access_token: params.publicAccessToken,
      preferred_method: params.preferredMethod ?? 'upi',
    },
    { auth: false }
  );

  if (!orderData?.order_id || !orderData?.key_id) {
    throw new Error('Unable to create Razorpay payment order from backend.');
  }

  let settled = false;
  const cleanEmail = params.customerEmail?.trim();

  const rzp = new window.Razorpay({
    key: orderData.key_id,
    amount: orderData.amount_paise,
    currency: orderData.currency,
    name: params.restaurantName,
    description: `${params.eventTitle} (${params.quantity} Pass${params.quantity > 1 ? 'es' : ''})`,
    order_id: orderData.order_id,
    prefill: {
      name: params.customerName.trim(),
      contact: normalizeContactForRazorpay(params.customerMobile),
      ...(cleanEmail ? { email: cleanEmail } : {}),
    },
    config: buildRazorpayCheckoutConfig(params.preferredMethod),
    retry: {
      enabled: true,
      max_count: 3,
    },
    theme: { color: '#D4AF37' },
    modal: {
      ondismiss: async () => {
        if (settled) return;
        settled = true;
        try {
          await api.post(
            '/payments/razorpay/outcome',
            {
              booking_reference: params.bookingReference,
              public_access_token: params.publicAccessToken,
              outcome: 'CANCELLED',
              razorpay_order_id: orderData.order_id,
              error_description: 'Payment checkout closed before completion',
            },
            { auth: false }
          );
        } catch {
          // Non-fatal
        }
        await params.onCancelled();
      },
    },
    handler: async (response: {
      razorpay_order_id: string;
      razorpay_payment_id: string;
      razorpay_signature: string;
    }) => {
      settled = true;
      try {
        const verifyRes = await api.post<{ verified: boolean }>(
          '/payments/razorpay/verify',
          {
            booking_reference: params.bookingReference,
            public_access_token: params.publicAccessToken,
            ...response,
          },
          { auth: false }
        );
        if (verifyRes.verified) {
          await params.onVerified();
        } else {
          await params.onFailed('Payment verification did not complete.');
        }
      } catch (err) {
        await params.onFailed((err as Error).message);
      }
    },
  });

  rzp.on('payment.failed', async (evt) => {
    if (settled) return;
    settled = true;
    const errObj = (evt.error ?? {}) as {
      code?: string;
      description?: string;
      reason?: string;
    };
    const msg =
      errObj.description || errObj.reason || 'Payment failed at gateway. Please try again.';
    try {
      await api.post(
        '/payments/razorpay/outcome',
        {
          booking_reference: params.bookingReference,
          public_access_token: params.publicAccessToken,
          outcome: 'FAILED',
          razorpay_order_id: orderData.order_id,
          error_code: errObj.code ?? null,
          error_description: msg,
        },
        { auth: false }
      );
    } catch {
      // Non-fatal
    }
    await params.onFailed(msg);
  });

  rzp.open();
}
