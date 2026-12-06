# Flavours Musical Night 2026 — Event Ticketing & Management Platform

Production-ready event ticketing, physical inventory, payment verification, QR gate scanner, and operations platform for **Flavours Restaurant** (**New Year's Eve Musical Night 2026** — 31 December 2026, Gudivada, Krishna District, Andhra Pradesh, India).

## Architecture
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS, Lucide Icons, `qrcode`, `html5-qrcode`, `jsPDF`
- **Backend**: Node.js, Express.js, MongoDB Atlas / Mongoose, JWT Authentication, bcrypt password hashing, Helmet, CORS, Express Rate Limit, Zod validation

## Key Specifications
- **Ticket Price:** ₹1,559 per person (INR, `Asia/Kolkata`)
- **Physical Ticket Series:** `FLV-2026-0001` to `FLV-2026-0200` (200 unique passes, 6 × 2.5 in, 300 GSM recommended, 3mm bleed & crop marks, optional detachable counterfoil stub, duplex back)
- **Digital Tickets:** `FLV-D-2026-0001+` generated upon verified payment, downloadable PDF, SMTP email delivery, WhatsApp shareable pass URL (`/ticket/:qrToken`)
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
