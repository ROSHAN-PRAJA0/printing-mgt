import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'
import './styles.css'
import { env } from './config/env'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Layout, Notifications } from './components/layout'
import { Loading, Missing, QueryError } from './components/ui'
import { AppState, useSession, useUser } from './state/appStore'
import { Login } from './pages/auth'
import { Dashboard, Orders } from './pages/admin-overview'
import { OrderFormRoute } from './pages/order-form'
import { OrderDetail } from './pages/order-detail'
import { Customers, Workshops } from './pages/directory'
import { Payments, Reports } from './pages/reports'
import { Settings, WorkshopProfile } from './pages/settings'
import { WorkshopDashboard, WorkshopJobDetail, WorkshopJobs } from './pages/workshop'
import { Tracking } from './pages/tracking'

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: env.queryStaleTimeMs } },
})

// Prevent mouse-wheel scrolling from accidentally changing focused number inputs.
window.addEventListener(
  'wheel',
  () => {
    const active = document.activeElement
    if (active instanceof HTMLInputElement && active.type === 'number') {
      active.blur()
    }
  },
  { passive: true },
)
function Guard({ role }: { role: 'admin' | 'workshop' }) {
  const { userId } = useSession()
  const user = useUser()
  const location = useLocation()
  if (!userId) return <Navigate to="/login" state={{ next: location.pathname + location.search }} replace/>
  if (user.isPending) return <main className="error-page"><Loading/></main>
  if (user.isError) return <main className="error-page"><QueryError retry={() => void user.refetch()}/></main>
  if (!user.data) return <Navigate to="/login" replace/>
  if (user.data.role !== role) return <Navigate to="/403" replace/>
  return <Layout role={role}/>
}
function Home() {
  const user = useUser()
  const { userId } = useSession()
  if (userId && user.isPending) return <main className="error-page"><Loading/></main>
  return <Navigate to={user.data ? '/' + user.data.role + '/dashboard' : '/login'} replace/>
}
function App() {
  return <Routes>
    <Route index element={<Home/>}/>
    <Route path="/login" element={<Login/>}/>
    <Route path="/reset-password" element={<Login recovery/>}/>
    <Route path="/403" element={<main className="error-page"><Missing title="Access denied"/></main>}/>
    <Route path="/404" element={<main className="error-page"><Missing title="Page not found"/></main>}/>
    <Route path="/admin" element={<Guard role="admin"/>}>
      <Route index element={<Navigate to="dashboard" replace/>}/>
      <Route path="dashboard" element={<Dashboard/>}/>
      <Route path="orders" element={<Orders/>}/>
      <Route path="orders/new" element={<OrderFormRoute/>}/>
      <Route path="orders/:id" element={<OrderDetail/>}/>
      <Route path="orders/:id/edit" element={<OrderFormRoute/>}/>
      <Route path="customers" element={<Customers/>}/>
      <Route path="customers/:id" element={<Customers detail/>}/>
      <Route path="workshops" element={<Workshops/>}/>
      <Route path="workshops/:id" element={<Workshops detail/>}/>
      <Route path="payments" element={<Payments/>}/>
      <Route path="reports" element={<Reports/>}/>
      <Route path="settings" element={<Settings/>}/>
      <Route path="notifications" element={<Notifications/>}/>
    </Route>
    <Route path="/workshop" element={<Guard role="workshop"/>}>
      <Route index element={<Navigate to="dashboard" replace/>}/>
      <Route path="dashboard" element={<WorkshopDashboard/>}/>
      <Route path="jobs" element={<WorkshopJobs key="active"/>}/>
      <Route path="jobs/:id" element={<WorkshopJobDetail/>}/>
      <Route path="completed" element={<WorkshopJobs key="completed" completed/>}/>
      <Route path="profile" element={<WorkshopProfile/>}/>
      <Route path="notifications" element={<Notifications/>}/>
    </Route>
    <Route path="/track/:token" element={<Tracking/>}/>
    <Route path="*" element={<Navigate to="/404" replace/>}/>
  </Routes>
}
const container = document.getElementById('root')!
const rootKey = '__shivaRadiumRoot'
const win = window as unknown as Record<string, ReturnType<typeof createRoot> | undefined>
const root = (win[rootKey] ??= createRoot(container))
root.render(
  <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppState>
          <a className="skip-link" href="#main-content">
            Skip to content
          </a>
          <App />
        </AppState>
      </BrowserRouter>
    </QueryClientProvider>
  </ErrorBoundary>,
)

