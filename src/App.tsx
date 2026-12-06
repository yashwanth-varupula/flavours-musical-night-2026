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
import { CustomersPage } from './pages/admin/CustomersPage';
import { PhysicalInventoryPage } from './pages/admin/PhysicalInventoryPage';
import { DigitalTicketsPage } from './pages/admin/DigitalTicketsPage';
import { PaymentsPage } from './pages/admin/PaymentsPage';
import { QrScannerPage } from './pages/admin/QrScannerPage';
import { EntryManagementPage } from './pages/admin/EntryManagementPage';
import { ReportsPage } from './pages/admin/ReportsPage';
import { EventSettingsPage } from './pages/admin/EventSettingsPage';
import { StaffManagementPage } from './pages/admin/StaffManagementPage';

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

            {/* Protected Staff Dashboard */}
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
                path="customers"
                element={
                  <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'MANAGER']}>
                    <CustomersPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="inventory"
                element={
                  <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'MANAGER']}>
                    <PhysicalInventoryPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="digital-tickets"
                element={
                  <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'MANAGER']}>
                    <DigitalTicketsPage />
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
                path="scanner"
                element={
                  <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'MANAGER', 'ENTRY_STAFF']}>
                    <QrScannerPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="entry"
                element={
                  <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'MANAGER', 'ENTRY_STAFF']}>
                    <EntryManagementPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="reports"
                element={
                  <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'MANAGER']}>
                    <ReportsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="settings"
                element={
                  <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
                    <EventSettingsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="staff"
                element={
                  <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
                    <StaffManagementPage />
                  </ProtectedRoute>
                }
              />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </EventProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
