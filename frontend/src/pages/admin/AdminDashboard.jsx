import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import {
  Ban,
  ChartColumn,
  ClipboardList,
  MessageSquare,
  Package,
  ShoppingCart,
  Sprout,
  Store,
  Tractor,
  Users,
} from 'lucide-react';
import { adminRequest } from '../../services/api';
import { useApp } from '../../context/AppContext';
import { SkeletonStatCards } from '../../components/Skeleton';
import ErrorState from '../../components/ErrorState';
import { useCountUp } from '../../hooks/useCountUp';
import { useHelpTour } from '../../components/tour/HelpProvider';
import { BarList, DashHero, ProgressRing } from '../../components/dash/DashWidgets';
import { formatDateTime } from '../../utils/formatDate';
import { activityText } from '../../utils/labels';

const ADMIN_TOUR_T = {
  en: {
    steps: [
      {
        target: 'admin-dash-stats',
        title: 'Platform at a glance',
        body: 'Users, farms, listings, orders and open feedback — all live.',
      },
      {
        target: 'admin-dash-quicklinks',
        title: 'Quick actions',
        body: 'Jump to feedback or open the full reports page.',
      },
      {
        target: 'admin-dash-activity',
        title: 'Recent activity',
        body: 'A live feed of admin and system actions across the platform.',
      },
    ],
    next: 'Next →',
    back: '← Back',
    skip: 'Skip tour',
    done: 'Got it',
    helpAria: 'Replay the guided tour',
    needHelp: 'Need Help',
  },
  si: {
    steps: [
      {
        target: 'admin-dash-stats',
        title: 'වේදිකාව එක් බැල්මකින්',
        body: 'පරිශීලකයන්, ගොවිපළ, ලැයිස්තු, ඇණවුම් සහ විවෘත ප්‍රතිචාර — සියල්ල සජීවීව.',
      },
      {
        target: 'admin-dash-quicklinks',
        title: 'ඉක්මන් ක්‍රියා',
        body: 'ප්‍රතිචාර වෙත යන්න, හෝ සම්පූර්ණ වාර්තා පිටුව විවෘත කරන්න.',
      },
      {
        target: 'admin-dash-activity',
        title: 'මෑත ක්‍රියාකාරකම්',
        body: 'වේදිකාව පුරා පරිපාලක සහ පද්ධති ක්‍රියා සජීවී සංග්‍රහයක්.',
      },
    ],
    next: 'ඊළඟට →',
    back: '← ආපසු',
    skip: 'මඟ හරින්න',
    done: 'තේරුණා',
    helpAria: 'මාර්ගෝපදේශය නැවත ධාවනය කරන්න',
    needHelp: 'උදව් අවශ්‍යද?',
  },
  ta: {
    steps: [
      {
        target: 'admin-dash-stats',
        title: 'ஒரே பார்வையில் தளம்',
        body: 'பயனர்கள், பண்ணைகள், பட்டியல்கள், ஆர்டர்கள் மற்றும் திறந்த கருத்துக்கள் — அனைத்தும் நேரடியாக.',
      },
      {
        target: 'admin-dash-quicklinks',
        title: 'விரைவு செயல்கள்',
        body: 'கருத்துக்களுக்குச் செல்லவும், அல்லது முழு அறிக்கைகள் பக்கத்தைத் திறக்கவும்.',
      },
      {
        target: 'admin-dash-activity',
        title: 'சமீபத்திய செயல்பாடு',
        body: 'தளம் முழுவதும் நிர்வாக மற்றும் கணினி செயல்களின் நேரடி ஊட்டம்.',
      },
    ],
    next: 'அடுத்து →',
    back: '← பின்',
    skip: 'தவிர்',
    done: 'சரி',
    helpAria: 'வழிகாட்டலை மீண்டும் இயக்கு',
    needHelp: 'உதவி வேண்டுமா?',
  },
};

const T = {
  en: {
    title: 'Admin Dashboard',
    loading: 'Loading…',
    noActivity: 'No activity yet',
    totalUsers: 'Total Users',
    landOwners: 'Land Owners',
    traders: 'Traders',
    suspended: 'Suspended',
    totalFarms: 'Total Farms',
    listings: 'Listings',
    orders: 'Orders',
    openFeedback: 'Open Feedback',
    needsAttention: 'Needs attention',
    allClear: 'All clear',
    viewFeedback: 'View Feedback',
    fullReports: 'Full Reports',
    recentActivity: 'Recent Activity',
    viewAll: 'View all →',
  },
  si: {
    title: 'පරිපාලක ඩැෂ්බෝඩ්',
    loading: 'පූරණය වෙමින්...',
    noActivity: 'ක්‍රියාකාරකම් නොමැත',
    totalUsers: 'මුළු පරිශීලකයන්',
    landOwners: 'ඉඩම් හිමිකරුවන්',
    traders: 'වෙළෙන්දන්',
    suspended: 'අත්හිටුවා ඇත',
    totalFarms: 'මුළු ගොවිපළ',
    listings: 'ලැයිස්තු',
    orders: 'ඇණවුම්',
    openFeedback: 'විවෘත ප්‍රතිචාර',
    needsAttention: 'අවධානය අවශ්‍යයි',
    allClear: 'සියල්ල හොඳයි',
    viewFeedback: 'ප්‍රතිචාර බලන්න',
    fullReports: 'සම්පූර්ණ වාර්තා',
    recentActivity: 'මෑත ක්‍රියාකාරකම්',
    viewAll: 'සියල්ල බලන්න →',
  },
  ta: {
    title: 'நிர்வாக டாஷ்போர்டு',
    loading: 'ஏற்றுகிறது...',
    noActivity: 'செயல்பாடு இல்லை',
    totalUsers: 'மொத்த பயனர்கள்',
    landOwners: 'நில உரிமையாளர்கள்',
    traders: 'வணிகர்கள்',
    suspended: 'இடைநிறுத்தப்பட்டது',
    totalFarms: 'மொத்த பண்ணைகள்',
    listings: 'பட்டியல்கள்',
    orders: 'ஆர்டர்கள்',
    openFeedback: 'திறந்த கருத்துக்கள்',
    needsAttention: 'கவனம் தேவை',
    allClear: 'அனைத்தும் சரி',
    viewFeedback: 'கருத்துக்களைக் காண்க',
    fullReports: 'முழு அறிக்கைகள்',
    recentActivity: 'சமீபத்திய செயல்பாடு',
    viewAll: 'அனைத்தையும் காண்க →',
  },
};

const ADMIN_HERO_T = {
  en: {
    tagline: 'Here is how the platform is doing.',
    ring: 'Active accounts',
    ringSub: (n) => `${n} suspended`,
    glance: 'Platform at a glance',
  },
  si: {
    tagline: 'වේදිකාවේ වත්මන් තත්ත්වය මෙන්න.',
    ring: 'සක්‍රිය ගිණුම්',
    ringSub: (n) => `අත්හිටුවා ඇති ${n}`,
    glance: 'වේදිකාව එක බැල්මකින්',
  },
  ta: {
    tagline: 'தளத்தின் தற்போதைய நிலை இதோ.',
    ring: 'செயலில் உள்ள கணக்குகள்',
    ringSub: (n) => `${n} இடைநிறுத்தம்`,
    glance: 'தளம் ஒரே பார்வையில்',
  },
};

function StatCard({ icon, label, value, color = 'var(--ink-green)', sub }) {
  const displayValue = useCountUp(value ?? 0);
  return (
    <div
      className="stat-card-hover dash-tile"
      style={{
        background: 'var(--card)',
        borderRadius: '14px',
        padding: '20px 12px',
        border: '1px solid var(--border)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: '10px',
        '--tone': color,
      }}
    >
      <div
        className="dash-tile__icon"
        style={{
          color,
          width: '52px',
          height: '52px',
          borderRadius: '12px',
          background: `color-mix(in srgb, ${color} 10%, transparent)`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {icon}
      </div>
      <div style={{ minWidth: 0, maxWidth: '100%', overflowWrap: 'break-word' }}>
        <div
          className="count-up"
          style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text)' }}
        >
          {value == null ? '—' : displayValue}
        </div>
        <div style={{ fontSize: 'clamp(13px, 3.4vw, 15px)', color: 'var(--muted)' }}>{label}</div>
        {sub && <div style={{ fontSize: '14px', color: color, marginTop: '2px' }}>{sub}</div>}
      </div>
    </div>
  );
}

export default function AdminDashboard() {
  const { lang } = useApp();
  const t = T[lang] || T.en;

  const [reports, setReports] = useState(null);
  const [activity, setActivity] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const adminTourT = ADMIN_TOUR_T[lang] || ADMIN_TOUR_T.en;
  useHelpTour(adminTourT);

  const load = () => {
    setLoading(true);
    setFailed(false);
    Promise.all([adminRequest('/reports'), adminRequest('/activity?limit=8')])
      .then(([r, a]) => {
        setReports(r);
        setActivity(Array.isArray(a) ? a : []);
        setLoading(false);
      })
      .catch(() => {
        setFailed(true);
        setLoading(false);
      });
  };
  useEffect(() => {
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <SkeletonStatCards count={8} />;
  if (failed) return <ErrorState onRetry={load} />;

  const quickLinks = [
    {
      to: '/admin/feedback',
      label: t.viewFeedback,
      color: 'var(--ink-green)',
      icon: <MessageSquare size={16} />,
    },
    {
      to: '/admin/reports',
      label: t.fullReports,
      color: 'var(--ink-green)',
      icon: <ChartColumn size={16} />,
    },
  ];

  const heroT = ADMIN_HERO_T[lang] || ADMIN_HERO_T.en;
  const totalUsers = reports?.users?.total || 0;
  const suspended = reports?.users?.suspended || 0;
  const activePct = totalUsers
    ? ((totalUsers - Math.min(suspended, totalUsers)) / totalUsers) * 100
    : 0;
  const glanceRows = [
    {
      icon: <Tractor size={16} />,
      label: t.landOwners,
      value: reports?.users?.land_owners,
      color: 'var(--ink-green)',
    },
    {
      icon: <Store size={16} />,
      label: t.traders,
      value: reports?.users?.traders,
      color: 'var(--ink-green)',
    },
    {
      icon: <Sprout size={16} />,
      label: t.totalFarms,
      value: reports?.farms?.total,
      color: 'var(--ink-green)',
    },
    {
      icon: <Package size={16} />,
      label: t.listings,
      value: reports?.marketplace?.total_listings,
      color: 'var(--ink-green)',
    },
    {
      icon: <ShoppingCart size={16} />,
      label: t.orders,
      value: reports?.marketplace?.total_orders,
      color: 'var(--ink-green)',
    },
    {
      icon: <MessageSquare size={16} />,
      label: t.openFeedback,
      value: reports?.feedback?.open,
      color: 'var(--ink-red)',
    },
  ];

  return (
    <div
      style={{
        padding: '28px',
        maxWidth: '1600px',
        display: 'flex',
        flexDirection: 'column',
        gap: '24px',
      }}
    >
      <DashHero lang={lang} tagline={heroT.tagline}>
        {totalUsers > 0 && (
          <ProgressRing pct={activePct} label={heroT.ring} sub={heroT.ringSub(suspended)} />
        )}
      </DashHero>

      {/* Stats grid */}
      <div className="adm-stats" data-tour="admin-dash-stats">
        <StatCard icon={<Users size={26} />} label={t.totalUsers} value={reports?.users?.total} />
        <StatCard
          icon={<Tractor size={26} />}
          label={t.landOwners}
          value={reports?.users?.land_owners}
        />
        <StatCard icon={<Store size={26} />} label={t.traders} value={reports?.users?.traders} />
        <StatCard
          icon={<Ban size={26} />}
          label={t.suspended}
          value={reports?.users?.suspended}
          color="var(--ink-red)"
        />
        <StatCard icon={<Sprout size={26} />} label={t.totalFarms} value={reports?.farms?.total} />
        <StatCard
          icon={<Package size={26} />}
          label={t.listings}
          value={reports?.marketplace?.total_listings}
        />
        <StatCard
          icon={<ShoppingCart size={26} />}
          label={t.orders}
          value={reports?.marketplace?.total_orders}
        />
        <StatCard
          icon={<MessageSquare size={26} />}
          label={t.openFeedback}
          value={reports?.feedback?.open}
          color={reports?.feedback?.open > 0 ? 'var(--ink-red)' : 'var(--ink-green)'}
          sub={reports?.feedback?.open > 0 ? t.needsAttention : t.allClear}
        />
      </div>

      <BarList title={heroT.glance} rows={glanceRows} />

      {/* Quick links */}
      <div
        style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}
        data-tour="admin-dash-quicklinks"
      >
        {quickLinks.map(({ to, label, color, icon }) => (
          <Link
            key={to}
            to={to}
            className="dash-action"
            style={{
              '--tone': color,
              padding: '8px 18px',
              borderRadius: '8px',
              border: `1px solid ${color}`,
              color,
              fontWeight: 600,
              fontSize: '15px',
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            {icon}
            {label}
          </Link>
        ))}
      </div>

      {/* Recent activity */}
      <div
        style={{
          background: 'var(--card)',
          borderRadius: '14px',
          border: '1px solid var(--border)',
          overflow: 'hidden',
        }}
        data-tour="admin-dash-activity"
      >
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span style={{ fontWeight: 600, color: 'var(--text)' }}>{t.recentActivity}</span>
          <Link to="/admin/activity" style={{ fontSize: '15px', color: 'var(--ink-green)' }}>
            {t.viewAll}
          </Link>
        </div>
        {activity.length === 0 ? (
          <div style={{ padding: '24px', textAlign: 'center', color: 'var(--muted)' }}>
            {t.noActivity}
          </div>
        ) : (
          activity.map((a, i) => (
            <div
              key={a.id}
              className="dash-row"
              style={{
                '--i': i,
                padding: '12px 20px',
                borderBottom: '1px solid var(--border)',
                display: 'flex',
                gap: '12px',
                flexWrap: 'wrap',
                alignItems: 'flex-start',
              }}
            >
              <ClipboardList
                size={20}
                aria-hidden="true"
                style={{ flex: 'none', color: 'var(--ink-green)' }}
              />
              <div style={{ flex: '1 1 220px', minWidth: 0, overflowWrap: 'anywhere' }}>
                <div style={{ fontWeight: 600, fontSize: '16px', color: 'var(--text)' }}>
                  {activityText(a, lang)}
                </div>
              </div>
              <div style={{ fontSize: '14px', color: 'var(--muted)', whiteSpace: 'nowrap' }}>
                {formatDateTime(a.created_at)}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
