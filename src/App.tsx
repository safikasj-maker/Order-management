import { Navigate, Route, Routes } from 'react-router'
import { AppLayout } from './components/AppLayout'
import { AdminDashboard, MyDeliveries, NoAccess, OrdersToday } from './pages/pages'
import { ForgotPassword, Login, ResetPassword } from './pages/auth'
import { landingPath, useAuth } from './auth/AuthProvider'
import { Loading, RequireAuth, RequireRole } from './auth/guards'

/** "/" sends a signed-in user to their role's landing page, others to login. */
function RoleHome() {
  const { loading, profile } = useAuth()
  if (loading) return <Loading />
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
          </Route>
          <Route element={<RequireRole roles={['admin', 'staff']} />}>
            <Route path="/orders" element={<OrdersToday />} />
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
