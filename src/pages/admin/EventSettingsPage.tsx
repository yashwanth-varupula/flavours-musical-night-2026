import React, { useEffect, useState } from 'react';
import { Save, Plus, Trash2 } from 'lucide-react';
import { useEvent } from '../../context/EventContext';
import { api } from '../../lib/api';
import type { FoodMenuCategory } from '../../types/database';

export function EventSettingsPage() {
  const { event, refreshEvent } = useEvent();

  const [ticketPrice, setTicketPrice] = useState(event.ticket_price_inr);
  const [physicalQuota, setPhysicalQuota] = useState(event.physical_ticket_quota);
  const [digitalCapacity, setDigitalCapacity] = useState(event.digital_ticket_capacity);
  const [overallCapacity, setOverallCapacity] = useState<string>(
    event.overall_capacity != null ? String(event.overall_capacity) : ''
  );
  const [isBookingOpen, setIsBookingOpen] = useState(event.is_booking_open);
  const [venueName, setVenueName] = useState(event.venue_name);
  const [venueAddress, setVenueAddress] = useState(event.venue_address);
  const [contactPhone, setContactPhone] = useState(event.contact_phone);
  const [contactEmail, setContactEmail] = useState(event.contact_email);
  const [upiId, setUpiId] = useState(event.upi_id);
  const [upiMerchantName, setUpiMerchantName] = useState(event.upi_merchant_name);
  const [razorpayEnabled, setRazorpayEnabled] = useState(event.razorpay_enabled);
  const [razorpayKeyId, setRazorpayKeyId] = useState(event.razorpay_key_id);
  const [foodMenu, setFoodMenu] = useState<FoodMenuCategory[]>(event.food_menu);

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setTicketPrice(event.ticket_price_inr);
    setPhysicalQuota(event.physical_ticket_quota);
    setDigitalCapacity(event.digital_ticket_capacity);
    setOverallCapacity(event.overall_capacity != null ? String(event.overall_capacity) : '');
    setIsBookingOpen(event.is_booking_open);
    setVenueName(event.venue_name);
    setVenueAddress(event.venue_address);
    setContactPhone(event.contact_phone);
    setContactEmail(event.contact_email);
    setUpiId(event.upi_id);
    setUpiMerchantName(event.upi_merchant_name);
    setRazorpayEnabled(event.razorpay_enabled);
    setRazorpayKeyId(event.razorpay_key_id);
    setFoodMenu(event.food_menu);
  }, [event]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!event.id) return;
    setSaving(true);
    setFeedback(null);

    try {
      const parsedOverall = overallCapacity.trim()
        ? Math.max(1, parseInt(overallCapacity.trim(), 10) || 0)
        : null;
      await api.patch(`/events/${event.id}`, {
        ticket_price_inr: ticketPrice,
        physical_ticket_quota: physicalQuota,
        digital_ticket_capacity: digitalCapacity,
        overall_capacity: parsedOverall,
        is_booking_open: isBookingOpen,
        venue_name: venueName,
        venue_address: venueAddress,
        contact_phone: contactPhone,
        contact_email: contactEmail,
        upi_id: upiId,
        upi_merchant_name: upiMerchantName,
        razorpay_enabled: razorpayEnabled,
        razorpay_key_id: razorpayKeyId,
        food_menu: foodMenu,
      });
      setFeedback('Event settings & culinary menu updated.');
      await refreshEvent();
    } catch (err) {
      setFeedback(`Error: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const updateCategoryName = (idx: number, category: string) => {
    setFoodMenu((prev) => prev.map((c, i) => (i === idx ? { ...c, category } : c)));
  };

  const updateCategoryItems = (idx: number, rawLines: string) => {
    const items = rawLines
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    setFoodMenu((prev) => prev.map((c, i) => (i === idx ? { ...c, items } : c)));
  };

  const addCategory = () => {
    setFoodMenu((prev) => [...prev, { category: 'New Menu Section', items: ['Signature Dish'] }]);
  };

  const removeCategory = (idx: number) => {
    setFoodMenu((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
            Super Admin Configuration
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold text-white">Event Settings</h1>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0A0A0C] hover:bg-[#F0D78C] disabled:opacity-50"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>

      {feedback && (
        <div className="rounded-lg border border-[#D4AF37]/40 bg-[#141418] px-4 py-3 text-xs text-[#F0D78C]">
          {feedback}
        </div>
      )}

      <div className="luxury-card rounded-2xl p-6 space-y-4">
        <h2 className="font-display text-xl font-semibold text-white">
          Ticketing, Venue &amp; Contact
        </h2>
        <div className="grid gap-4 sm:grid-cols-4">
          <div>
            <label className="block text-xs text-neutral-400">Ticket Price (INR)</label>
            <input
              type="number"
              min={1}
              value={ticketPrice}
              onChange={(e) => setTicketPrice(Number(e.target.value) || 1549)}
              className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-neutral-400">Physical Quota (FLV-P)</label>
            <input
              type="number"
              min={0}
              value={physicalQuota}
              onChange={(e) => setPhysicalQuota(Math.max(0, Number(e.target.value) || 0))}
              className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-neutral-400">Digital Allocation (FLV-D)</label>
            <input
              type="number"
              min={0}
              value={digitalCapacity}
              onChange={(e) => setDigitalCapacity(Math.max(0, Number(e.target.value) || 0))}
              className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-neutral-400">Overall Event Capacity (Optional)</label>
            <input
              type="number"
              min={1}
              value={overallCapacity}
              onChange={(e) => setOverallCapacity(e.target.value)}
              placeholder="No combined cap"
              className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3 py-2 text-sm text-white placeholder:text-neutral-600"
            />
          </div>
        </div>
        <div className="pt-1">
          <label className="inline-flex items-center gap-2 text-sm text-white cursor-pointer">
            <input
              type="checkbox"
              checked={isBookingOpen}
              onChange={(e) => setIsBookingOpen(e.target.checked)}
              className="accent-[#D4AF37]"
            />
            Public Online Booking Open
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs text-neutral-400">Venue Name</label>
            <input
              type="text"
              value={venueName}
              onChange={(e) => setVenueName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-neutral-400">Contact Phone</label>
            <input
              type="text"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-neutral-400">Venue Address</label>
            <input
              type="text"
              value={venueAddress}
              onChange={(e) => setVenueAddress(e.target.value)}
              className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-neutral-400">Contact Email</label>
            <input
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3 py-2 text-sm text-white"
            />
          </div>
        </div>
      </div>

      <div className="luxury-card rounded-2xl p-6 space-y-4">
        <h2 className="font-display text-xl font-semibold text-white">
          Payment Gateway Configuration
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs text-neutral-400">Merchant UPI ID</label>
            <input
              type="text"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="flavours@upi"
              className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-neutral-400">UPI Merchant Display Name</label>
            <input
              type="text"
              value={upiMerchantName}
              onChange={(e) => setUpiMerchantName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-neutral-400">
              Razorpay Public Key ID (never store secret keys here)
            </label>
            <input
              type="text"
              value={razorpayKeyId}
              onChange={(e) => setRazorpayKeyId(e.target.value)}
              placeholder="rzp_live_..."
              className="mt-1 w-full rounded-lg border border-neutral-800 bg-[#0A0A0C] px-3 py-2 text-sm font-mono-code text-white"
            />
          </div>
          <div className="flex items-end pb-2">
            <label className="flex items-center gap-2 text-sm text-white cursor-pointer">
              <input
                type="checkbox"
                checked={razorpayEnabled}
                onChange={(e) => setRazorpayEnabled(e.target.checked)}
                className="accent-[#D4AF37]"
              />
              Enable Razorpay Online Checkout
            </label>
          </div>
        </div>
      </div>

      <div className="luxury-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold text-white">
            Food Information Menu (Displayed on Home Page)
          </h2>
          <button
            type="button"
            onClick={addCategory}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/40 px-3 py-1.5 text-xs text-[#F0D78C]"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Category
          </button>
        </div>

        <div className="space-y-4">
          {foodMenu.map((cat, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-neutral-800 bg-[#0A0A0C] p-4 space-y-3"
            >
              <div className="flex items-center gap-3">
                <input
                  type="text"
                  value={cat.category}
                  onChange={(e) => updateCategoryName(idx, e.target.value)}
                  className="flex-1 rounded-lg border border-neutral-800 bg-[#141418] px-3 py-2 text-sm font-semibold text-[#F0D78C]"
                />
                <button
                  type="button"
                  onClick={() => removeCategory(idx)}
                  className="rounded-lg border border-rose-500/40 p-2 text-rose-300 hover:bg-rose-500/15"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <textarea
                rows={3}
                value={cat.items.join('\n')}
                onChange={(e) => updateCategoryItems(idx, e.target.value)}
                placeholder="One dish per line"
                className="w-full rounded-lg border border-neutral-800 bg-[#141418] px-3 py-2 text-xs text-neutral-200"
              />
            </div>
          ))}
        </div>
      </div>
    </form>
  );
}
