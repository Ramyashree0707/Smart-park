import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { Activity, CarFront, CircleHelp, LayoutDashboard, LogOut, Menu, Moon, ParkingSquare, ShieldCheck, Sun, X } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
const links = [{ to: '/', label: 'Overview', icon: LayoutDashboard }, { to: '/parking', label: 'Find parking', icon: ParkingSquare }, { to: '/bookings', label: 'My bookings', icon: CarFront }]
export default function Layout() {
  const { user, logout } = useAuth(); const navigate = useNavigate(); const [open, setOpen] = useState(false)
  const [theme, setTheme] = useState(() => localStorage.getItem('parkwise-theme') || 'light')
  const toggleTheme = () => setTheme(current => {
    const next = current === 'light' ? 'dark' : 'light'
    localStorage.setItem('parkwise-theme', next)
    return next
  })
  const nav = items => items.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to === '/'} onClick={() => setOpen(false)} className={({ isActive }) => 'nav-link ' + (isActive ? 'active' : '')}><Icon size={18}/><span>{label}</span></NavLink>)
  return <div className="app-shell" data-theme={theme}><aside className={'sidebar ' + (open ? 'sidebar-open' : '')}>
    <div className="brand"><div className="brand-mark"><ParkingSquare size={22}/></div><span>parkwise<span className="brand-dot">.</span></span><button className="mobile-close" onClick={() => setOpen(false)}><X size={19}/></button></div>
    <div className="workspace-label">WORKSPACE</div><nav>{nav(links)}{user?.role === 'admin' && <div className="admin-nav">{nav([{ to: '/admin', label: 'Administration', icon: ShieldCheck }])}</div>}</nav>
    <div className="sidebar-bottom"><div className="help-box"><div className="help-icon"><CircleHelp size={17}/></div><strong>Need a hand?</strong><span>Visit our help center</span></div><div className="profile"><div className="avatar">{(user?.displayName || user?.email || 'U').slice(0,1).toUpperCase()}</div><div className="profile-meta"><strong>{user?.displayName || 'Driver'}</strong><span>{user?.email}</span></div><button title="Sign out" onClick={async () => { await logout(); navigate('/login') }}><LogOut size={17}/></button></div></div>
  </aside><div className="main-column"><header className="topbar"><button className="menu-button" onClick={() => setOpen(true)}><Menu/></button><div className="breadcrumb"><span>Workspace</span><span className="crumb-slash">/</span><strong>Overview</strong></div><div className="topbar-right"><button type="button" className="theme-toggle" onClick={toggleTheme} aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`} title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}>{theme === 'light' ? <Moon size={17}/> : <Sun size={17}/>}<span>{theme === 'light' ? 'Dark' : 'Light'} mode</span></button><span className="live-dot"/> Live system <div className="top-avatar">{(user?.displayName || 'U').slice(0,1).toUpperCase()}</div></div></header><main className="page-content"><Outlet/></main><footer className="footer"><span>© 2026 Parkwise, Inc.</span><span>Smart parking, made simple <Activity size={14}/></span></footer></div>{open && <button className="scrim" onClick={() => setOpen(false)} aria-label="Close menu"/>}</div>
}
