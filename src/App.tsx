import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { EventProvider } from './context/EventContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { HomePage } from './pages/HomePage';
import { BookingPage } from './pages/BookingPage';
import { BookingSuccessPage } from './pages/BookingSuccessPage';
import { PublicTicketPage } from './pages/PublicTicketPage';
import { AdminLoginPage } from './pages/admin/AdminLoginPage';
import { AdminLayout } from './pages/admin/AdminLayout';
import { OverviewPage } from './pages/admin/OverviewPage';
import { BookingsPage } from './pages/admin/BookingsPage';
import { AddBookingPage } from './pages/admin/AddBookingPage';
import { PaymentsPage } from './pages/admin/PaymentsPage';
import { TicketsPage } from './pages/admin/TicketsPage';

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <EventProvider>
          <Routes>
            {/* Public Customer Routes */}
            <Route path="/" element={<HomePage />} />
            <Route path="/book" element={<BookingPage />} />
            <Route path="/booking/success" element={<BookingSuccessPage />} />
            <Route path="/ticket/:qrToken" element={<PublicTicketPage />} />

            {/* Staff & Admin Auth */}
            <Route path="/admin/login" element={<AdminLoginPage />} />

            {/* Protected Staff Dashboard — 5 Core Sections */}
            <Route
              path="/admin"
              element={
                <ProtectedRoute>
                  <AdminLayout />
                </ProtectedRoute>
              }
            >
              <Route
                index
                element={
                  <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'MANAGER']}>
                    <OverviewPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="bookings"
                element={
                  <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'MANAGER']}>
                    <BookingsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="add-booking"
                element={
                  <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'MANAGER']}>
                    <AddBookingPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="payments"
                element={
                  <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'MANAGER']}>
                    <PaymentsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="tickets"
                element={
                  <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'MANAGER', 'ENTRY_STAFF']}>
                    <TicketsPage />
                  </ProtectedRoute>
                }
              />

              {/* Clean redirects for legacy routes & ENTRY_STAFF default */}
              <Route
                path="scanner"
                element={
                  <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'MANAGER', 'ENTRY_STAFF']}>
                    <TicketsPage />
                  </ProtectedRoute>
                }
              />
              <Route path="desk" element={<Navigate to="/admin/add-booking" replace />} />
              <Route path="inventory" element={<Navigate to="/admin/tickets" replace />} />
              <Route path="digital-tickets" element={<Navigate to="/admin/tickets" replace />} />
              <Route path="ticket-tracking" element={<Navigate to="/admin/tickets" replace />} />
              <Route path="*" element={<Navigate to="/admin" replace />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </EventProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
