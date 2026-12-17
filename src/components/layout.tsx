import { useEffect, useRef, useState } from 'react'
import { Bell, ChevronRight, ClipboardList, CreditCard, Factory, House, LayoutGrid, LogOut, Menu, PackageCheck, Plus, Settings, UserRound, Users, ChartNoAxesColumnIncreasing, X } from 'lucide-react'
import { Link, NavLink, Outlet, useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { useNotices, useSession, useToast, useUser } from '../state/appStore'
import { services } from '../services/provider'
import { Dialog, Empty, Heading, Loading, Pagination, QueryError } from './ui'
import { displayDate, messageFor } from '../domain/rules'

const adminNav = [
  { name: 'Dashboard', mobile: 'Home', icon: LayoutGrid, path: 'dashboard' },
  { name: 'Orders', mobile: 'Orders', icon: ClipboardList, path: 'orders' },
  { name: 'Customers', mobile: 'Customers', icon: Users, path: 'customers' },
  { name: 'Workshops', mobile: 'Workshops', icon: Factory, path: 'workshops' },
  { name: 'Payments', icon: CreditCard, path: 'payments' },
  { name: 'Reports', icon: ChartNoAxesColumnIncreasing, path: 'reports' },
  { name: 'Settings', icon: Settings, path: 'settings' },
]
const workshopNav = [
  { name: 'Dashboard', mobile: 'Home', icon: House, path: 'dashboard' },
  { name: 'Jobs', mobile: 'Jobs', icon: ClipboardList, path: 'jobs' },
  { name: 'Completed', mobile: 'Completed', icon: PackageCheck, path: 'completed' },
  { name: 'Profile', mobile: 'Profile', icon: UserRound, path: 'profile' },
]
export function Brand({ subtitle }: { subtitle?: string }) {
  return <div className="brand"><img src="/shiva-logo.jpg" alt="Shiva Radium & Digital" className="brand-logo"/><span><strong>Shiva</strong>{subtitle && <small>{subtitle}</small>}</span></div>
}
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()
export function Layout({ role }: { role: 'admin' | 'workshop' }) {
  const { setUserId } = useSession()
  const user = useUser().data
  const location = useLocation()
  const navigationType = useNavigationType()
  const scrollPositions = useRef(new Map<string, number>())
  const navigate = useNavigate()
  const notices = useNotices()
  const [drawer, setDrawer] = useState(false)
  const nav = role === 'admin' ? adminNav : workshopNav
  const unread = notices.data?.filter(item => !item.readAt).length ?? 0
  useEffect(() => {
    const positions = scrollPositions.current
    const path = location.pathname
    const remember = () => positions.set(path, window.scrollY)
    if (location.hash === '') window.scrollTo({ top: navigationType === 'POP' ? positions.get(path) ?? 0 : 0 })
    window.addEventListener('scroll', remember, { passive: true })
    return () => window.removeEventListener('scroll', remember)
  }, [location.pathname, location.hash])
  const signOut = () => { setUserId(''); navigate('/login', { replace: true }) }
  const profilePath = role === 'admin' ? '/admin/settings' : '/workshop/profile'
  const navigation = (mobile = false) => nav.filter(item => !mobile || item.mobile).map(item =>
    <NavLink key={item.path} to={'/' + role + '/' + item.path} onClick={() => setDrawer(false)}><item.icon size={19} strokeWidth={1.8}/><span>{mobile ? item.mobile : item.name}</span></NavLink>)
  return <div className="shell">
    <aside className="sidebar">
      <Link to={'/' + role + '/dashboard'} className="brand-link"><Brand subtitle="RADIUM & DIGITAL"/></Link>
      <div className="sidebar-rule"/>
      <div className="nav-caption">WORKSPACE</div><nav aria-label="Workspace">{navigation()}</nav>
      <div className="sidebar-bottom">
        <button className="sidebar-logout" onClick={signOut}><LogOut size={17}/> Sign out</button>
      </div>
    </aside>
    <div className="shell-main">
      <header className="topbar">
        <div className="topbar-left"><button className="btn icon sidebar-toggle" onClick={() => setDrawer(true)} aria-label="Open navigation"><Menu size={21}/></button><Link className="mobile-brand" to={'/' + role + '/dashboard'}><Brand/></Link></div>
        <div className="topbar-right"><Link className="notification-trigger" to={'/' + role + '/notifications'} aria-label={unread ? 'Notifications, ' + unread + ' unread' : 'Notifications'}><Bell size={20}/>{unread > 0 && <span/>}</Link>
          <Link className="profile-trigger" to={profilePath} aria-label="Account details"><span className="avatar">{initials(user?.name ?? 'User')}</span><span className="account-text"><strong>{user?.name}</strong><small>{role === 'admin' ? 'Administrator' : 'Workshop operator'}</small></span></Link>
        </div>
      </header>
      <main className="content" id="main-content"><Outlet/></main>
    </div>
    <nav className="bottom-nav" aria-label="Mobile navigation">{navigation(true)}{role === 'admin' && <button onClick={() => setDrawer(true)}><Menu size={19}/><span>More</span></button>}</nav>
    {drawer && <Dialog title="Workspace" onClose={() => setDrawer(false)} className="nav-dialog">
      <nav className="drawer-nav" aria-label="All navigation">{navigation()}<Link to={'/' + role + '/notifications'} onClick={() => setDrawer(false)}><Bell size={19}/>Notifications</Link>
      {role === 'admin' && <Link to="/admin/orders/new" onClick={() => setDrawer(false)}><Plus size={19}/>New order</Link>}
      <button onClick={signOut}><LogOut size={19}/>Sign out</button></nav>
      <div className="dialog-actions"><button className="btn" onClick={() => setDrawer(false)}><X size={16}/>Close</button></div>
    </Dialog>}
  </div>
}
const NOTICES_PER_PAGE = 10

export function Notifications() {
  const { userId } = useSession()
  const notices = useNotices()
  const toast = useToast()
  const navigate = useNavigate()
  const [pending, setPending] = useState('')
  const [page, setPage] = useState(0)
  if (notices.isPending) return <Loading/>
  if (notices.isError) return <QueryError retry={() => void notices.refetch()}/>
  const sorted = [...notices.data].sort((a, b) => b.at.localeCompare(a.at))
  const current = Math.min(page, Math.max(0, Math.ceil(sorted.length / NOTICES_PER_PAGE) - 1))
  const visible = sorted.slice(current * NOTICES_PER_PAGE, current * NOTICES_PER_PAGE + NOTICES_PER_PAGE)
  return <><Heading title="Notifications" icon={<Bell size={20}/>}/><section className="panel">
    {sorted.length === 0 && <Empty title="You’re all caught up"/>}
    {visible.map(item => <button key={item.id} className="notice-row" disabled={pending === item.id} onClick={async () => {
      setPending(item.id)
      try { if (!item.readAt) await services.execute(userId, { type: 'readNotice', id: item.id }); navigate(item.href) }
      catch (error) { toast(messageFor(error), true) }
      finally { setPending('') }
    }}><span className="tile-icon tone-teal"><Bell size={17}/></span><span><strong>{item.message}</strong><small>{displayDate(item.at)} · {new Date(item.at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })}{item.readAt ? '' : ' · Unread'}</small></span><ChevronRight size={16}/></button>)}
    <Pagination count={sorted.length} page={current} size={NOTICES_PER_PAGE} setPage={setPage}/>
  </section></>
}

