import { Navigate, Route, Routes } from 'react-router'
import { AppLayout } from './components/AppLayout'
import { NoAccess } from './pages/pages'
import AdminDashboard from './pages/admin/DashboardPage'
import { ForgotPassword, Login, ResetPassword } from './pages/auth'
import ProductsPage from './pages/admin/ProductsPage'
import UsersPage from './pages/admin/UsersPage'
import ReportsPage from './pages/admin/ReportsPage'
import BusinessPage from './pages/admin/BusinessPage'
import DataPage from './pages/admin/DataPage'
import OrdersPage from './pages/OrdersPage'
import DeliveriesPage from './pages/DeliveriesPage'
import MyDeliveries from './pages/MyDeliveriesPage'
import EditOrderPage from './pages/EditOrderPage'
import OrderDetailPage from './pages/OrderDetailPage'
import { InvoicePage, SlipPage } from './pages/PrintPages'
import NewOrderPage from './pages/NewOrderPage'
import CustomersPage from './pages/admin/CustomersPage'
import { landingPath, useAuth } from './auth/AuthProvider'
import { AccountError, Loading, RequireAuth, RequireRole } from './auth/guards'

/** "/" sends a signed-in user to their role's landing page, others to login. */
function RoleHome() {
  const { loading, session, profile, loadFailed } = useAuth()
  if (loading) return <Loading />
  if (session && loadFailed) return <AccountError />
  return <Navigate to={profile ? landingPath[profile.role] : '/login'} replace />
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/" element={<RoleHome />} />

      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route element={<RequireRole roles={['admin']} />}>
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/admin/products" element={<ProductsPage />} />
            <Route path="/admin/users" element={<UsersPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/admin/business" element={<BusinessPage />} />
            <Route path="/admin/data" element={<DataPage />} />
          </Route>
          <Route element={<RequireRole roles={['admin', 'staff']} />}>
            <Route path="/orders" element={<OrdersPage />} />
            <Route path="/orders/new" element={<NewOrderPage />} />
            <Route path="/orders/:id" element={<OrderDetailPage />} />
            <Route path="/orders/:id/edit" element={<EditOrderPage />} />
            <Route path="/orders/:id/slip" element={<SlipPage />} />
            <Route path="/orders/:id/invoice" element={<InvoicePage />} />
            <Route path="/customers" element={<CustomersPage />} />
            <Route path="/deliveries" element={<DeliveriesPage />} />
          </Route>
          <Route element={<RequireRole roles={['driver']} />}>
            <Route path="/deliveries/mine" element={<MyDeliveries />} />
          </Route>
          <Route path="/no-access" element={<NoAccess />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
