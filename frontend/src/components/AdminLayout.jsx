import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router';
import {
  CalendarDays,
  ChartColumn,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  ShieldCheck,
  Sprout,
  Store,
  Timer,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getAuthSession, logout } from '../services/api';
import Navbar from './Navbar';
import ErrorBoundary from './ErrorBoundary';
import { uiWord } from '../utils/labels';

const ADMIN_T = {
  en: {
    panel: 'Admin Panel',
    dashboard: 'Dashboard',
    users: 'Users',
    marketplace: 'Marketplace',
    farms: 'All Farms',
    activity: 'Activity Log',
    feedback: 'Feedback',
    reports: 'Reports',
    harvestForecast: 'Harvest Forecast',
    jobs: 'Scheduled Jobs',
    admin: 'Admin',
    profileSettings: 'Profile Settings',
    logout: 'Log out',
    systemAdmin: 'System Administrator',
  },
  si: {
    panel: 'පරිපාලක පුවරුව',
    dashboard: 'ඩැෂ්බෝඩ්',
    users: 'පරිශීලකයන්',
    marketplace: 'වෙළඳසැල',
    farms: 'සියලු ගොවිපළ',
    activity: 'ක්‍රියාකාරකම් සටහන',
    feedback: 'ප්‍රතිචාර',
    reports: 'වාර්තා',
    harvestForecast: 'අස්වනු අනාවැකිය',
    jobs: 'ස්වයංක්‍රීය කාර්ය',
    admin: 'පරිපාලක',
    profileSettings: 'පැතිකඩ සැකසීම්',
    logout: 'පිටවන්න',
    systemAdmin: 'පද්ධති පරිපාලක',
  },
  ta: {
    panel: 'நிர்வாகப் பலகை',
    dashboard: 'டாஷ்போர்டு',
    users: 'பயனர்கள்',
    marketplace: 'சந்தை',
    farms: 'அனைத்துப் பண்ணைகள்',
    activity: 'செயல்பாட்டு பதிவு',
    feedback: 'கருத்து',
    reports: 'அறிக்கைகள்',
    harvestForecast: 'அறுவடை முன்னறிவிப்பு',
    jobs: 'தானியங்கி பணிகள்',
    admin: 'நிர்வாகி',
    profileSettings: 'சுயவிவர அமைப்புகள்',
    logout: 'வெளியேறவும்',
    systemAdmin: 'கணினி நிர்வாகி',
  },
};

export default function AdminLayout() {
  const { lang } = useApp();
  const t = ADMIN_T[lang] || ADMIN_T.en;
  const { user } = getAuthSession();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef(null);

  useEffect(() => {
    if (!profileOpen) return;
    const handler = (e) => {
      if (!profileRef.current?.contains(e.target)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [profileOpen]);

  if (!user || user.role !== 'Admin') return <Navigate to="/login" replace />;

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const navItems = [
    { to: '/admin/dashboard', icon: <LayoutDashboard size={19} />, label: t.dashboard },
    { to: '/admin/users', icon: <Users size={19} />, label: t.users, tour: 'admin-nav-users' },
    {
      to: '/admin/marketplace',
      icon: <Store size={19} />,
      label: t.marketplace,
      tour: 'admin-nav-marketplace',
    },
    { to: '/admin/farms', icon: <Sprout size={19} />, label: t.farms },
    { to: '/admin/activity', icon: <ClipboardList size={19} />, label: t.activity },
    { to: '/admin/feedback', icon: <MessageSquare size={19} />, label: t.feedback },
    {
      to: '/admin/reports',
      icon: <ChartColumn size={19} />,
      label: t.reports,
      tour: 'admin-nav-reports',
    },
    { to: '/admin/harvest-forecast', icon: <CalendarDays size={19} />, label: t.harvestForecast },
    { to: '/admin/jobs', icon: <Timer size={19} />, label: t.jobs },
  ];

  const initials = user?.full_name
    ? user.full_name
        .split(' ')
        .map((w) => w[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : 'AD';
  const currentLabel =
    navItems.find((n) => location.pathname.startsWith(n.to))?.label || t.dashboard;

  return (
    <>
      <Navbar />
      <div className="lo-shell lo-shell--admin">
        {sidebarOpen && (
          <div className="lo-sidebar-overlay" onClick={() => setSidebarOpen(false)} />
        )}
        {/* Admin sidebar — reuses lo-sidebar CSS but with admin accent color */}
        <aside
          className={`lo-sidebar${sidebarOpen ? ' lo-sidebar--open' : ''}`}
          style={{ '--sidebar-accent': '#7c3aed' }}
        >
          {/* Logo */}
          <div
            style={{ padding: '20px 20px 8px', display: 'flex', alignItems: 'center', gap: '10px' }}
          >
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                background: '#7c3aed',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '19px',
              }}
            >
              <ShieldCheck size={20} aria-hidden="true" />
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: '16px', color: '#fff' }}>SmartAgri</div>
              <div style={{ fontSize: '12.5px', color: 'rgba(200,170,255,0.9)', fontWeight: 600 }}>
                {t.panel}
              </div>
            </div>
          </div>

          <nav className="lo-sidebar__nav">
            {navItems.map(({ to, icon, label, tour }) => (
              <Link
                key={label}
                to={to}
                onClick={() => setSidebarOpen(false)}
                data-tour={tour}
                className={`lo-sidebar__link${location.pathname.startsWith(to) ? ' active' : ''}`}
                style={
                  location.pathname.startsWith(to)
                    ? {
                        '--link-active-bg': '#7c3aed22',
                        '--link-active-color': 'var(--ink-violet)',
                      }
                    : {}
                }
              >
                <span className="lo-sidebar__link-icon" aria-hidden="true">
                  {icon}
                </span>
                <span>{label}</span>
              </Link>
            ))}
          </nav>

          <div className="lo-sidebar__user">
            <div
              className="lo-sidebar__user-avatar lo-sidebar__user-avatar--large"
              style={{ background: '#7c3aed', color: '#fff' }}
            >
              {user?.profile_image ? <img src={user.profile_image} alt="avatar" /> : initials}
            </div>
            <div className="lo-sidebar__user-info">
              <div className="lo-sidebar__user-name">{user?.full_name || t.admin}</div>
              <div className="lo-sidebar__user-role" style={{ color: '#c4a7ff' }}>
                {t.admin}
              </div>
            </div>
          </div>
        </aside>

        <div className="lo-main">
          <div className="lo-topbar" role="region" aria-labelledby="lo-topbar-title">
            <button
              className="lo-hamburger"
              type="button"
              onClick={() => setSidebarOpen((o) => !o)}
              aria-label="Menu"
            >
              <Menu size={20} aria-hidden="true" />
            </button>
            <div id="lo-topbar-title" className="lo-topbar__title">
              {currentLabel}
            </div>
            <div className="lo-topbar__right">
              <div style={{ position: 'relative' }} ref={profileRef}>
                <button
                  className="lo-topbar__profile-btn"
                  type="button"
                  onClick={() => setProfileOpen((o) => !o)}
                >
                  <span className="sr-only">{uiWord('profile', lang)}</span>
                  <div
                    className="lo-topbar__profile-avatar"
                    aria-hidden="true"
                    style={{ background: '#7c3aed', color: '#fff' }}
                  >
                    {user?.profile_image ? <img src={user.profile_image} alt="avatar" /> : initials}
                  </div>
                  <div className="lo-topbar__profile-info">
                    <span className="lo-topbar__profile-name">
                      {user?.full_name?.split(' ')[0] || t.admin}
                    </span>
                    <span
                      className="lo-topbar__profile-role"
                      style={{ color: 'var(--ink-violet)' }}
                    >
                      {t.admin}
                    </span>
                  </div>
                  <span className="lo-topbar__profile-chevron" aria-hidden="true">
                    {profileOpen ? '▲' : '▼'}
                  </span>
                </button>
                {profileOpen && (
                  <div className="lo-topbar__profile-panel">
                    <div className="lo-topbar__profile-panel-header">
                      <div
                        className="lo-topbar__profile-panel-avatar"
                        style={{ background: '#7c3aed', color: '#fff' }}
                      >
                        {initials}
                      </div>
                      <div>
                        <div className="lo-topbar__profile-panel-name">
                          {user?.full_name || t.admin}
                        </div>
                        <div
                          className="lo-topbar__profile-panel-role"
                          style={{ color: 'var(--ink-violet)' }}
                        >
                          {t.systemAdmin}
                        </div>
                      </div>
                    </div>
                    <div className="lo-topbar__profile-panel-divider" />
                    <button
                      className="lo-topbar__profile-panel-item lo-topbar__profile-panel-item--danger"
                      type="button"
                      onClick={handleLogout}
                    >
                      <LogOut size={16} aria-hidden="true" /> {t.logout}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
          <main className="lo-content">
            <div key={location.pathname} className="page-transition">
              <ErrorBoundary resetKey={location.pathname}>
                <Outlet />
              </ErrorBoundary>
            </div>
          </main>
        </div>
      </div>
    </>
  );
}
