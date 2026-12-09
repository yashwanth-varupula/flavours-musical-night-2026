export type StaffRole = 'SUPER_ADMIN' | 'MANAGER' | 'ENTRY_STAFF';

export type BookingSource =
  | 'ONLINE'
  | 'RESTAURANT_DESK'
  | 'WALK_IN'
  | 'PHONE'
  | 'PHYSICAL_ASSIGNMENT';
export type TicketType = 'DIGITAL' | 'PHYSICAL';
export type BookingStatus = 'PENDING_PAYMENT' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED';
export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED' | 'CANCELLED';
export type EmailDeliveryStatus = 'PENDING' | 'SENT' | 'FAILED';
export type PaymentMethod =
  | 'UPI'
  | 'RAZORPAY'
  | 'CASH'
  | 'CARD'
  | 'BANK_TRANSFER'
  | 'PAY_AT_RESTAURANT';
export type TicketStatus = 'UNISSUED' | 'ACTIVE' | 'CHECKED_IN' | 'CANCELLED' | 'VOID';
export type InventoryStatus =
  | 'AVAILABLE'
  | 'RESERVED'
  | 'SOLD'
  | 'DAMAGED'
  | 'CANCELLED'
  | 'ARCHIVED';
export type ScanResult =
  | 'APPROVED'
  | 'ALREADY_USED'
  | 'PAYMENT_NOT_VERIFIED'
  | 'INVALID_TICKET'
  | 'CANCELLED_OR_VOID';

export interface FoodMenuCategory {
  category: string;
  items: string[];
}

export interface EventHighlight {
  title: string;
  description: string;
}

export interface FaqItem {
  q: string;
  a: string;
}

export interface EventRecord {
  id: string;
  slug: string;
  restaurant_name: string;
  event_title: string;
  event_subtitle: string;
  event_date: string;
  doors_open_time: string;
  event_start_time: string;
  event_end_time: string;
  timezone: string;
  venue_name: string;
  venue_address: string;
  city: string;
  district: string;
  state: string;
  country: string;
  ticket_price_inr: number;
  physical_ticket_quota: number;
  digital_ticket_capacity: number;
  overall_capacity: number | null;
  food_menu: FoodMenuCategory[];
  highlights: EventHighlight[];
  terms_and_conditions: string[];
  entry_instructions: string[];
  faq: FaqItem[];
  contact_phone: string;
  contact_email: string;
  upi_id: string;
  upi_merchant_name: string;
  razorpay_enabled: boolean;
  razorpay_configured?: boolean;
  razorpay_mode?: 'TEST' | 'LIVE' | null;
  razorpay_key_id: string;
  is_booking_open: boolean;
  capacity?: {
    physical_quota: number;
    physical_available: number;
    physical_sold: number;
    physical_reserved: number;
    physical_damaged: number;
    physical_cancelled: number;
    physical_handed_over: number;
    physical_pending_unassigned_qty: number;
    physical_remaining_bookable: number;
    digital_allocation: number;
    digital_sequence_used: number;
    digital_active: number;
    digital_checked_in: number;
    digital_cancelled: number;
    digital_pending_qty: number;
    digital_remaining_bookable: number;
    overall_capacity: number | null;
    total_committed_attendance: number;
    overall_remaining: number | null;
  };
  created_at?: string;
  updated_at?: string;
}

export interface CustomerRecord {
  id: string;
  full_name: string;
  mobile: string;
  email: string | null;
  notes: string | null;
  created_at: string;
}

export interface PaymentRecord {
  id: string;
  booking_id: string;
  idempotency_key: string;
  receipt_number?: string | null;
  payment_method: PaymentMethod;
  payment_sub_method?: string | null;
  payment_instrument_summary?: string | null;
  amount_inr: number;
  currency: 'INR';
  status: PaymentStatus;
  transaction_reference: string | null;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  verified_by_staff_id: string | null;
  verified_at: string | null;
  rejection_reason: string | null;
  failure_description?: string | null;
  created_at: string;
}

export interface TicketRecord {
  id: string;
  ticket_number: string;
  event_id: string;
  booking_id: string | null;
  customer_id: string | null;
  guest_name?: string | null;
  ticket_kind: TicketType;
  qr_token: string;
  unit_price_inr: number;
  status: TicketStatus;
  inventory_status?: InventoryStatus | null;
  admitted_count: number;
  handed_over?: boolean;
  handed_over_at?: string | null;
  handed_over_notes?: string | null;
  issued_at: string | null;
  checked_in_at: string | null;
  created_at: string;
}

export interface BookingRecord {
  id: string;
  booking_reference: string;
  public_access_token: string;
  event_id: string;
  customer_id: string;
  source: BookingSource;
  ticket_type: TicketType;
  quantity: number;
  guest_names?: string[];
  unit_price_inr: number;
  total_amount_inr: number;
  status: BookingStatus;
  payment_status: PaymentStatus;
  customer_email?: string | null;
  email_delivery_status?: EmailDeliveryStatus;
  email_sent_at?: string | null;
  email_last_attempt_at?: string | null;
  email_error?: string | null;
  email_send_count?: number;
  notes: string | null;
  expires_at?: string | null;
  confirmed_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  customer?: CustomerRecord;
  payments?: PaymentRecord[];
  tickets?: TicketRecord[];
}

export interface PhysicalInventoryRecord {
  id: string;
  event_id: string;
  ticket_id: string;
  serial_number: number;
  ticket_code: string;
  status: InventoryStatus;
  printed_count: number;
  last_printed_at: string | null;
  assigned_customer_id: string | null;
  assigned_booking_id: string | null;
  sold_at: string | null;
  handed_over?: boolean;
  handed_over_at?: string | null;
  handed_over_notes?: string | null;
  damaged_reason: string | null;
  cancelled_reason: string | null;
  reissue_count: number;
  last_reissued_at: string | null;
  ticket?: TicketRecord;
  customer?: CustomerRecord | null;
  booking?: BookingRecord | null;
}

export interface StaffProfile {
  id: string;
  user_id: string;
  role_id: StaffRole;
  employee_code: string;
  is_active: boolean;
  created_at: string;
  profile?: {
    id: string;
    full_name: string;
    email: string | null;
    phone: string | null;
  };
}

export interface EntryLogRecord {
  id: string;
  event_id: string;
  ticket_id: string | null;
  booking_id: string | null;
  staff_id: string;
  scanned_qr_token: string | null;
  guests_admitted: number;
  scan_result: ScanResult;
  notes: string | null;
  scanned_at: string;
  ticket?: { ticket_number: string; ticket_kind: TicketType } | null;
  booking?: { booking_reference: string; customer?: { full_name: string; mobile: string } | null } | null;
  staff?: { employee_code: string; profile?: { full_name: string } | null } | null;
}

export interface DashboardStats {
  physical_printed_tickets: number;
  physical_total_inventory: number;
  physical_available: number;
  physical_sold: number;
  physical_damaged: number;
  physical_cancelled: number;
  physical_handed_over?: number;
  digital_allocation?: number;
  digital_sold: number;
  overall_capacity?: number | null;
  total_tickets_sold: number;
  total_bookings: number;
  confirmed_bookings: number;
  pending_payments: number;
  cancelled_bookings: number;
  total_revenue_inr: number;
  guests_checked_in: number;
}

export interface PublicBookingBundle {
  booking: {
    id: string;
    booking_reference: string;
    source?: BookingSource;
    quantity: number;
    guest_names?: string[];
    unit_price_inr: number;
    total_amount_inr: number;
    status: BookingStatus;
    payment_status: PaymentStatus;
    ticket_type: TicketType;
    expires_at?: string | null;
    created_at: string;
    confirmed_at: string | null;
    customer_name: string;
    customer_mobile: string;
    customer_email: string | null;
    email_delivery_status?: EmailDeliveryStatus;
    email_sent_at?: string | null;
    email_error?: string | null;
    restaurant_name: string;
    event_title: string;
    event_date: string;
    venue_name: string;
    venue_address: string;
    doors_open_time: string;
    event_start_time: string;
    contact_phone: string;
    contact_email: string;
    upi_id: string;
    upi_merchant_name: string;
    payment_id: string | null;
    receipt_number?: string | null;
    payment_method: PaymentMethod | null;
    payment_sub_method?: string | null;
    payment_instrument_summary?: string | null;
    transaction_reference: string | null;
    razorpay_order_id?: string | null;
    razorpay_payment_id?: string | null;
    verified_at?: string | null;
    failure_description?: string | null;
    payment_record_status: PaymentStatus | null;
  };
  tickets: Array<{
    id: string;
    ticket_number: string;
    ticket_kind: TicketType;
    guest_name?: string | null;
    qr_token: string;
    unit_price_inr: number;
    status: TicketStatus;
    admitted_count: number;
    handed_over?: boolean;
    handed_over_at?: string | null;
    issued_at: string | null;
  }>;
}

export interface ScanVerificationResponse {
  status_code: 'VALID_READY' | 'APPROVED' | 'ALREADY_USED' | 'PAYMENT_NOT_VERIFIED' | 'INVALID_TICKET' | 'CANCELLED_OR_VOID' | 'EXCEEDS_REMAINING';
  color: 'GREEN' | 'RED' | 'ORANGE';
  headline: string;
  message: string;
  ticket_number?: string;
  ticket_kind?: TicketType;
  booking_id?: string;
  booking_reference?: string;
  customer_name?: string;
  guest_name?: string;
  booking_quantity?: number;
  customer_mobile?: string;
  guests_admitted_now?: number;
  paid_quantity?: number;
  admitted_total?: number;
  remaining_guests?: number;
}
