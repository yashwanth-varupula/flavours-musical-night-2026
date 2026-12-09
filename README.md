# Flavours Musical Night 2026 — Event Ticketing & Management Platform

Production-ready event ticketing, physical inventory, payment verification, QR gate scanner, and operations platform for **Flavours Restaurant** (**New Year's Eve Musical Night 2026** — 31 December 2026, Gudivada, Krishna District, Andhra Pradesh, India).

## Architecture
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS, Lucide Icons, `qrcode`, `html5-qrcode`, `jsPDF`
- **Backend**: Node.js, Express.js, MongoDB Atlas / Mongoose, JWT Authentication, bcrypt password hashing, Helmet, CORS, Express Rate Limit, Zod validation

## Key Specifications
- **Ticket Price:** ₹1,549 per person (INR, `Asia/Kolkata`)
- **Booking References:**
  - Restaurant / Walk-in / Phone / Pay-at-Restaurant: `FMN-0001` through `FMN-0099`
  - Online bookings: `FMN-0100` through `FMN-0250`
  - One shared Booking Reference per booking regardless of ticket quantity
- **Ticket IDs (1 unique Ticket ID + QR + Guest Name per guest):**
  - Physical Tickets: `FLV-0001` through `FLV-0099` (99 quota)
  - Online Tickets: `FLV-0100` through `FLV-0250` (151 capacity), generated upon verified payment with separate personalized PDF email attachments per guest, `/ticket/:qrToken` pass view, and independent per-guest QR validation
- **Security:** Helmet, CORS, rate limiting, Zod validation, bcrypt password hashing, JWT role-based auth (`SUPER_ADMIN`, `MANAGER`, `ENTRY_STAFF`), server-side Razorpay HMAC-SHA256 signature & webhook verification, idempotent payments, atomic conditional MongoDB check-in preventing concurrent duplicate scans.

## Setup Instructions

### 1. Backend (`backend/`)
Copy `backend/.env.example` to `backend/.env` and fill in your credentials:
```env
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/flavours2026
JWT_SECRET=replace-with-a-strong-random-secret-at-least-32-chars
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
FRONTEND_URL=http://localhost:5173
PORT=5000
```

Install, seed the event & initial Super Admin, and start:
```bash
cd backend
npm install
SEED_ADMIN_EMAIL=owner@flavoursrestaurant.in SEED_ADMIN_PASSWORD=StrongPassword123 npm run seed
npm run dev
```

### 2. Frontend (root)
Copy `.env.example` to `.env`:
```env
VITE_API_URL=http://localhost:5000/api
VITE_APP_URL=http://localhost:5173
```

Install and run:
```bash
npm install
npm run dev
```

### 3. Tests & Production Builds
```bash
# Backend integration & security tests (uses in-memory MongoDB)
cd backend && npm test && npm run build

# Frontend unit/UI tests & production build
cd .. && npm test && npm run build
```
