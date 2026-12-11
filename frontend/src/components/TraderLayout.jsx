import DeletionBanner from './DeletionBanner';
import { useEffect, useRef, useState } from 'react';
import useDialogDismiss from '../hooks/useDialogDismiss';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router';
import Navbar from './Navbar';
import CustomSelect from './CustomSelect';
import ErrorBoundary from './ErrorBoundary';
import { useApp } from '../context/AppContext';
import {
  getAuthSession,
  logout,
  getActiveRole,
  isDualRole,
  submitFeedback,
  fetchNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from '../services/api';
import { relativeTime } from '../utils/relativeTime';
import { alertIcon, notificationTitle, notificationBody, uiWord } from '../utils/labels';
import { useLiveEvents, useLivePoll } from '../hooks/useLive';
import { ORDER_EVENTS } from '../services/live';
import { mutate } from 'swr';

const TR_LAYOUT_T = {
  en: {
    dashboard: 'Dashboard',
    marketplace: 'Marketplace',
    myRequests: 'My Requests',
    myOrders: 'My Orders',
    history: 'Transaction History',
    settings: 'Settings',
    helpSupport: 'Help & Support',
    trader: 'Trader',
    profileSettings: 'Profile Settings',
    logout: 'Log Out',
    notifications: 'Notifications',
    noNotifications: 'No new notifications.',
    markAllSeen: 'Mark all as seen',
    markSeen: 'Mark as seen',
    seenLabel: 'Seen',
    switchRole: 'Switch to Land Owner',
    sendFeedback: 'Send Feedback',
    fbTitle: 'Send Feedback',
    fbType: 'Type',
    fbSubject: 'Subject',
    fbMessage: 'Message',
    fbSend: 'Send',
    fbSending: 'Sending…',
    fbSent: 'Sent!',
    fbTypes: { feedback: 'Feedback', complaint: 'Complaint', bug: 'Bug Report' },
  },
  si: {
    dashboard: 'ඩැෂ්බෝඩ්',
    marketplace: 'වෙළඳසැල',
    myRequests: 'මගේ ඉල්ලීම්',
    myOrders: 'මගේ ඇණවුම්',
    history: 'ගනුදෙනු ඉතිහාසය',
    settings: 'සැකසීම්',
    helpSupport: 'උදව් සහ සහාය',
    trader: 'වෙළෙන්දා',
    profileSettings: 'පැතිකඩ සැකසීම්',
    logout: 'පිටවන්න',
    notifications: 'දැනුම්දීම්',
    noNotifications: 'නව දැනුම්දීම් නොමැත.',
    markAllSeen: 'සියල්ල දුටු ලෙස ලකුණු කරන්න',
    markSeen: 'දුටු ලෙස ලකුණු කරන්න',
    seenLabel: 'දුටුවා',
    switchRole: 'ඉඩම් හිමිකරුට මාරු වන්න',
    sendFeedback: 'ප්‍රතිචාර යවන්න',
    fbTitle: 'ප්‍රතිචාර යවන්න',
    fbType: 'වර්ගය',
    fbSubject: 'මාතෘකාව',
    fbMessage: 'පණිවිඩය',
    fbSend: 'යවන්න',
    fbSending: 'යවමින්…',
    fbSent: 'යැව්වා!',
    fbTypes: { feedback: 'ප්‍රතිචාර', complaint: 'පැමිණිලි', bug: 'දෝෂ වාර්තාව' },
  },
  ta: {
    dashboard: 'டாஷ்போர்டு',
    marketplace: 'சந்தை',
    myRequests: 'என் கோரிக்கைகள்',
    myOrders: 'என் ஆர்டர்கள்',
    history: 'பரிவர்த்தனை வரலாறு',
    settings: 'அமைப்புகள்',
    helpSupport: 'உதவி & ஆதரவு',
    trader: 'வணிகர்',
    profileSettings: 'சுயவிவர அமைப்புகள்',
    logout: 'வெளியேறவும்',
    notifications: 'அறிவிப்புகள்',
    noNotifications: 'புதிய அறிவிப்புகள் இல்லை.',
    markAllSeen: 'அனைத்தையும் பார்த்ததாகக் குறி',
    markSeen: 'பார்த்ததாகக் குறி',
    seenLabel: 'பார்த்தது',
    switchRole: 'நில உரிமையாளருக்கு மாறவும்',
    sendFeedback: 'கருத்து அனுப்பவும்',
    fbTitle: 'கருத்து அனுப்பவும்',
    fbType: 'வகை',
    fbSubject: 'தலைப்பு',
    fbMessage: 'செய்தி',
    fbSend: 'அனுப்பவும்',
    fbSending: 'அனுப்புகிறது…',
    fbSent: 'அனுப்பப்பட்டது!',
    fbTypes: { feedback: 'கருத்து', complaint: 'புகார்', bug: 'பிழை அறிக்கை' },
  },
};

function FeedbackModal({ t, onClose }) {
  useDialogDismiss(true, onClose);
  const [fbData, setFbData] = useState({ type: 'feedback', subject: '', message: '' });
  const [status, setStatus] = useState('idle');

  const [error, setError] = useState('');

  const handleSend = async (e) => {
    e.preventDefault();
    const subject = fbData.subject.trim();
    const message = fbData.message.trim();
    if (!subject || !message) return;
    setStatus('sending');
    setError('');
    try {
      await submitFeedback({ ...fbData, subject, message });
      setStatus('sent');
      setTimeout(onClose, 1500);
    } catch (err) {
      setError(err.message || 'Could not send. Please try again.');
      setStatus('idle');
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.45)',
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: 'var(--card)',
          borderRadius: '16px',
          padding: '28px',
          width: '100%',
          maxWidth: '440px',
          boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '20px',
          }}
        >
          <h3 style={{ margin: 0, color: 'var(--text)' }}>{t.fbTitle}</h3>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--muted)',
              fontSize: '19px',
            }}
          >
            ✕
          </button>
        </div>
        {status === 'sent' ? (
          <div
            style={{
              textAlign: 'center',
              padding: '24px',
              color: 'var(--green-primary)',
              fontSize: '19px',
            }}
          >
            ✓ {t.fbSent}
          </div>
        ) : (
          <form
            onSubmit={handleSend}
            style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
          >
            <label
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
                fontSize: '16px',
                color: 'var(--muted)',
              }}
            >
              {t.fbType}
              <CustomSelect
                name="type"
                value={fbData.type}
                onChange={(e) => setFbData((d) => ({ ...d, type: e.target.value }))}
              >
                <option value="feedback">{t.fbTypes.feedback}</option>
                <option value="complaint">{t.fbTypes.complaint}</option>
                <option value="bug">{t.fbTypes.bug}</option>
              </CustomSelect>
            </label>
            <label
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
                fontSize: '16px',
                color: 'var(--muted)',
              }}
            >
              {t.fbSubject}
              <input
                required
                maxLength={255}
                value={fbData.subject}
                onChange={(e) => setFbData((d) => ({ ...d, subject: e.target.value }))}
                style={{
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  background: 'var(--input-bg)',
                  color: 'var(--text)',
                  fontSize: '16px',
                }}
              />
            </label>
            <label
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
                fontSize: '16px',
                color: 'var(--muted)',
              }}
            >
              {t.fbMessage}
              <textarea
                required
                rows={4}
                maxLength={5000}
                value={fbData.message}
                onChange={(e) => setFbData((d) => ({ ...d, message: e.target.value }))}
                style={{
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  background: 'var(--input-bg)',
                  color: 'var(--text)',
                  fontSize: '16px',
                  fontFamily: 'inherit',
                  resize: 'vertical',
                }}
              />
            </label>
            {error && (
              <div className="auth-error" role="alert">
                ⚠️ {error}
              </div>
            )}
            <button
              type="submit"
              disabled={status === 'sending' || !fbData.subject.trim() || !fbData.message.trim()}
              style={{
                padding: '10px',
                borderRadius: '8px',
                border: 'none',
                background: '#1565c0',
                color: '#fff',
                fontWeight: 600,
                cursor: 'pointer',
                fontSize: '16px',
              }}
            >
              {status === 'sending' ? t.fbSending : t.fbSend}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default function TraderLayout() {
  const { lang } = useApp();
  const t = TR_LAYOUT_T[lang] || TR_LAYOUT_T.en;
  const { user } = getAuthSession();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [apiNotifs, setApiNotifs] = useState([]);
  const profileRef = useRef(null);
  const notifRef = useRef(null);
  const dualRole = isDualRole();

  useEffect(() => {
    const handler = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) setProfileOpen(false);
      if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const loadNotifsRef = useRef(null);
  const notifPollMs = useLivePoll(30000);
  useLiveEvents(['notification.created'], () => loadNotifsRef.current?.(), Boolean(user?.id));

  useEffect(() => {
    if (!user?.id) return;
    const load = () => {
      fetchNotifications()
        .then((data) => {
          setApiNotifs(
            (data || [])
              .map((n) => ({
                id: n.id,
                seen: !!n.is_read,
                icon:
                  n.type === 'order_confirmed'
                    ? '✅'
                    : n.type === 'order_rejected'
                      ? '❌'
                      : n.type === 'order_delivered'
                        ? '🚚'
                        : n.type === 'order_completed'
                          ? '🎉'
                          : alertIcon(n.type),
                title: n.title,
                body: n.body || '',
                link: n.link || null,
                createdAt: n.created_at,
              }))
              // unseen first; keep seen history but cap it so the panel stays scannable
              .sort((a, b) => a.seen - b.seen)
              .slice(0, 25),
          );
        })
        .catch(() => {});
    };
    loadNotifsRef.current = load;
    load();
    const iv = setInterval(load, notifPollMs);
    return () => clearInterval(iv);
  }, [user?.id, notifPollMs]);

  // The trader pages share one order list; this keeps it current on all of them.
  useLiveEvents(ORDER_EVENTS, () => mutate('/api/marketplace/orders'), Boolean(user?.id));

  const dismissTraderNotif = (id) => {
    markNotificationRead(id).catch(() => {});
    setApiNotifs((prev) => prev.map((n) => (n.id === id ? { ...n, seen: true } : n)));
  };

  const markAllSeen = () => {
    markAllNotificationsRead().catch(() => {});
    setApiNotifs((prev) => prev.map((n) => ({ ...n, seen: true })));
  };

  // Shake the bell whenever the unseen count goes up (new notification arrived)
  const [bellShaking, setBellShaking] = useState(false);
  const prevUnseenRef = useRef(0);
  useEffect(() => {
    const unseen = apiNotifs.filter((n) => !n.seen).length;
    if (unseen > prevUnseenRef.current) {
      setBellShaking(true);
      const id = setTimeout(() => setBellShaking(false), 600);
      prevUnseenRef.current = unseen;
      return () => clearTimeout(id);
    }
    prevUnseenRef.current = unseen;
  }, [apiNotifs]);

  if (!user) return <Navigate to="/login" replace />;
  const userRoles = user.roles?.length ? user.roles : [user.role];
  if (!userRoles.includes('Trader')) return <Navigate to="/login" replace />;
  // They hold this role but are acting as another one (or, for a dual-role
  // account, haven't picked yet) — that's a role choice, not a login problem.
  if (getActiveRole() !== 'Trader') return <Navigate to="/role-select" replace />;

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleSwitchRole = () => {
    localStorage.setItem('sa-active-role', 'Land Owner');
    navigate('/landowner/dashboard', { replace: true });
  };

  const navItems = [
    { to: '/trader/dashboard', icon: '📊', label: t.dashboard },
    { to: '/marketplace', icon: '🏪', label: t.marketplace, tour: 'tr-nav-marketplace' },
    { to: '/trader/requests', icon: '📋', label: t.myRequests },
    { to: '/trader/orders', icon: '📦', label: t.myOrders },
    { to: '/trader/history', icon: '📜', label: t.history },
    { to: '/trader/settings', icon: '⚙️', label: t.settings },
    { to: '/trader/help', icon: '❓', label: t.helpSupport },
  ];

  const initials = user?.full_name
    ? user.full_name
        .split(' ')
        .map((w) => w[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : 'TR';
  const currentLabel =
    navItems.find(
      (n) =>
        location.pathname === n.to ||
        (location.pathname.startsWith(n.to + '/') && n.to !== '/trader/dashboard'),
    )?.label || t.dashboard;

  return (
    <div className="lo-shell">
      <Navbar />
      {sidebarOpen && <div className="lo-sidebar-overlay" onClick={() => setSidebarOpen(false)} />}
      <aside className={`lo-sidebar${sidebarOpen ? ' lo-sidebar--open' : ''}`}>
        <nav className="lo-sidebar__nav">
          {navItems.map(({ to, icon, label, tour }) => (
            <Link
              key={label}
              to={to}
              onClick={() => setSidebarOpen(false)}
              data-tour={tour}
              className={`lo-sidebar__link${
                location.pathname === to ||
                (location.pathname.startsWith(to + '/') && to !== '/trader/dashboard')
                  ? ' active'
                  : ''
              }`}
            >
              <span className="lo-sidebar__link-icon">{icon}</span>
              <span>{label}</span>
            </Link>
          ))}
        </nav>

        {/* Feedback + Switch Role buttons */}
        <div
          style={{ padding: '0 12px 8px', display: 'flex', flexDirection: 'column', gap: '6px' }}
        >
          <button
            onClick={() => setFeedbackOpen(true)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '8px 12px',
              borderRadius: '8px',
              border: '1px solid rgba(255,255,255,0.22)',
              background: 'rgba(255,255,255,0.08)',
              color: 'rgba(255,255,255,0.75)',
              cursor: 'pointer',
              fontSize: '15px',
              width: '100%',
            }}
          >
            💬 {t.sendFeedback}
          </button>
          {dualRole && (
            <button
              onClick={handleSwitchRole}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 12px',
                borderRadius: '8px',
                border: '1px solid rgba(255,255,255,0.45)',
                background: 'rgba(255,255,255,0.14)',
                color: '#fff',
                cursor: 'pointer',
                fontSize: '15px',
                fontWeight: 600,
                width: '100%',
              }}
            >
              🔄 {t.switchRole}
            </button>
          )}
        </div>

        <div className="lo-sidebar__user">
          <div className="lo-sidebar__user-avatar lo-sidebar__user-avatar--large">
            {user?.profile_image ? (
              <img src={user.profile_image} alt={user.full_name || 'avatar'} />
            ) : (
              initials
            )}
          </div>
          <div className="lo-sidebar__user-info">
            <div className="lo-sidebar__user-name">{user?.full_name || t.trader}</div>
            <div className="lo-sidebar__user-role">{t.trader}</div>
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
            ☰
          </button>
          <div id="lo-topbar-title" className="lo-topbar__title">
            {currentLabel}
          </div>
          <div className="lo-topbar__right">
            <div className="lo-topbar__notif-wrap" ref={notifRef}>
              <button
                className="lo-topbar__notif-btn"
                type="button"
                data-tour="tr-notif-bell"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileOpen(false);
                }}
                aria-label={[apiNotifs.filter((n) => !n.seen).length || '', t.notifications]
                  .join(' ')
                  .trim()}
              >
                <span className={bellShaking ? 'bell-shake' : undefined}>🔔</span>
                {apiNotifs.filter((n) => !n.seen).length > 0 && (
                  <span className="lo-topbar__notif-badge">
                    {apiNotifs.filter((n) => !n.seen).length}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="lo-topbar__notif-panel">
                  <div className="lo-topbar__notif-panel-header">
                    <span>{t.notifications}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      {apiNotifs.some((n) => !n.seen) && (
                        <button type="button" className="lo-notif-mark-all" onClick={markAllSeen}>
                          ✓ {t.markAllSeen}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        style={{
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          color: 'var(--muted)',
                          fontSize: '16px',
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                  <div className="lo-topbar__notif-panel-body">
                    {apiNotifs.length === 0 ? (
                      <p className="lo-topbar__notif-empty">{t.noNotifications}</p>
                    ) : (
                      apiNotifs.map((n) => (
                        <div
                          key={n.id}
                          className={`dash-notif-card dash-notif-card--task${n.link ? ' dash-notif-card--clickable' : ''}${n.seen ? ' dash-notif-card--seen' : ''}`}
                          onClick={() => {
                            if (n.link) {
                              navigate(n.link);
                              setNotifOpen(false);
                            }
                          }}
                        >
                          <span className="dash-notif-icon">{n.icon}</span>
                          <div className="dash-notif-body">
                            <strong className="dash-notif-strong">
                              {notificationTitle(n.title, lang)}
                            </strong>
                            {n.body && <p>{notificationBody(n.body, lang)}</p>}
                            {n.createdAt && (
                              <span className="dash-notif-time">{relativeTime(n.createdAt)}</span>
                            )}
                          </div>
                          {n.seen ? (
                            <span className="dash-notif-seen-tag">{t.seenLabel}</span>
                          ) : (
                            <button
                              className="dash-notif-dismiss"
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                dismissTraderNotif(n.id);
                              }}
                              title={t.markSeen}
                            >
                              ✓
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="lo-topbar__profile-wrap" ref={profileRef}>
              <button
                className="lo-topbar__profile-btn"
                type="button"
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotifOpen(false);
                }}
              >
                <span className="sr-only">{uiWord('profile', lang)}</span>
                <div className="lo-topbar__profile-avatar" aria-hidden="true">
                  {user?.profile_image ? (
                    <img src={user.profile_image} alt={user.full_name || 'avatar'} />
                  ) : (
                    initials
                  )}
                </div>
                <div className="lo-topbar__profile-info">
                  <span className="lo-topbar__profile-name">
                    {user?.full_name?.split(' ')[0] || t.trader}
                  </span>
                  <span className="lo-topbar__profile-role">{t.trader}</span>
                </div>
                <span className="lo-topbar__profile-chevron" aria-hidden="true">
                  {profileOpen ? '▲' : '▼'}
                </span>
              </button>
              {profileOpen && (
                <div className="lo-topbar__profile-panel">
                  <div className="lo-topbar__profile-panel-header">
                    <div className="lo-topbar__profile-panel-avatar">
                      {user?.profile_image ? (
                        <img src={user.profile_image} alt={user.full_name || 'avatar'} />
                      ) : (
                        initials
                      )}
                    </div>
                    <div>
                      <div className="lo-topbar__profile-panel-name">
                        {user?.full_name || t.trader}
                      </div>
                      <div className="lo-topbar__profile-panel-role">{t.trader}</div>
                    </div>
                  </div>
                  <div className="lo-topbar__profile-panel-divider" />
                  <Link
                    to="/trader/settings"
                    className="lo-topbar__profile-panel-item"
                    onClick={() => setProfileOpen(false)}
                  >
                    ⚙️ {t.profileSettings}
                  </Link>
                  <Link
                    to="/trader/help"
                    className="lo-topbar__profile-panel-item"
                    onClick={() => setProfileOpen(false)}
                  >
                    ❓ {t.helpSupport}
                  </Link>
                  <div className="lo-topbar__profile-panel-divider" />
                  {dualRole && (
                    <button
                      className="lo-topbar__profile-panel-item"
                      type="button"
                      onClick={handleSwitchRole}
                    >
                      🔄 {t.switchRole}
                    </button>
                  )}
                  <button
                    className="lo-topbar__profile-panel-item lo-topbar__profile-panel-item--danger"
                    type="button"
                    onClick={handleLogout}
                  >
                    🚪 {t.logout}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
        <main className="lo-content">
          <DeletionBanner />
          <div key={location.pathname} className="page-transition">
            <ErrorBoundary resetKey={location.pathname}>
              <Outlet />
            </ErrorBoundary>
          </div>
        </main>
      </div>

      {feedbackOpen && <FeedbackModal t={t} onClose={() => setFeedbackOpen(false)} />}
    </div>
  );
}
