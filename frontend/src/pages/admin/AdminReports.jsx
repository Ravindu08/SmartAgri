import { showToast } from '../../components/Toast';
import { downloadFailedText } from '../../utils/labels';
import { useEffect, useState } from 'react';
import { adminRequest, downloadAdminCSV } from '../../services/api';
import { Download } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import ErrorState from '../../components/ErrorState';
import { SkeletonStatCards } from '../../components/Skeleton';

const T = {
  en: {
    title: 'Reports',
    loading: 'Loading…',
    failedLoad: 'Failed to load reports',
    exportCsv: 'Export CSV',
    exportFarms: 'Farm Data CSV',
    exportHarvest: 'Harvest CSV',
    exportStats: 'Stats CSV',
    exportOrders: 'Orders CSV',
    exportActivity: 'Activity CSV',
    userDist: 'User Distribution',
    landOwners: 'Land Owners',
    traders: 'Traders',
    suspended: 'Suspended',
    totalUsers: 'Total users:',
    farms: 'Farms',
    totalFarmsReg: 'Total farms registered',
    marketplace: 'Marketplace',
    listings: 'Listings',
    orders: 'Orders',
    feedback: 'Feedback',
    allResolved: 'All resolved ✓',
    openNeedAttention: 'Open items need attention',
  },
  si: {
    title: 'වාර්තා',
    loading: 'පූරණය වෙමින්...',
    failedLoad: 'වාර්තා පූරණය කිරීමට අසමත් විය',
    exportCsv: 'CSV ලෙස බාගන්න',
    exportFarms: 'ගොවිපළ CSV',
    exportHarvest: 'අස්වනු CSV',
    exportStats: 'සංඛ්‍යාලේඛන CSV',
    exportOrders: 'ඇණවුම් CSV',
    exportActivity: 'ක්‍රියාකාරකම් CSV',
    userDist: 'පරිශීලක බෙදාහැරීම',
    landOwners: 'ඉඩම් හිමිකරුවන්',
    traders: 'වෙළෙන්දන්',
    suspended: 'අත්හිටුවා ඇත',
    totalUsers: 'මුළු පරිශීලකයන්:',
    farms: 'ගොවිපළ',
    totalFarmsReg: 'ලියාපදිංචි ගොවිපළ',
    marketplace: 'වෙළඳසැල',
    listings: 'ලැයිස්තු',
    orders: 'ඇණවුම්',
    feedback: 'ප්‍රතිචාර',
    allResolved: 'සියල්ල විසඳා ඇත ✓',
    openNeedAttention: 'විවෘත අයිතම අවධානය අවශ්‍යයි',
  },
  ta: {
    title: 'அறிக்கைகள்',
    loading: 'ஏற்றுகிறது...',
    failedLoad: 'அறிக்கைகளை ஏற்ற முடியவில்லை',
    exportCsv: 'CSV ஆகப் பதிவிறக்கவும்',
    exportFarms: 'பண்ணை CSV',
    exportHarvest: 'அறுவடை CSV',
    exportStats: 'புள்ளிவிவர CSV',
    exportOrders: 'ஆர்டர் CSV',
    exportActivity: 'செயல்பாடு CSV',
    userDist: 'பயனர் விநியோகம்',
    landOwners: 'நில உரிமையாளர்கள்',
    traders: 'வணிகர்கள்',
    suspended: 'இடைநிறுத்தப்பட்டது',
    totalUsers: 'மொத்த பயனர்கள்:',
    farms: 'பண்ணைகள்',
    totalFarmsReg: 'பதிவு செய்யப்பட்ட பண்ணைகள்',
    marketplace: 'சந்தை',
    listings: 'பட்டியல்கள்',
    orders: 'ஆர்டர்கள்',
    feedback: 'கருத்துக்கள்',
    allResolved: 'அனைத்தும் தீர்க்கப்பட்டது ✓',
    openNeedAttention: 'திறந்த உருப்படிகளுக்குக் கவனம் தேவை',
  },
};

function Bar({ label, value, max, color }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div style={{ marginBottom: '14px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
        <span style={{ fontSize: '15px', color: 'var(--muted)' }}>{label}</span>
        <span style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text)' }}>{value}</span>
      </div>
      <div
        style={{
          height: '8px',
          borderRadius: '4px',
          background: 'var(--border)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${pct}%`,
            background: color,
            borderRadius: '4px',
            transition: 'width 0.6s ease',
          }}
        />
      </div>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <div
      className="fx-card"
      style={{
        background: 'var(--card)',
        borderRadius: '14px',
        border: '1px solid var(--border)',
        padding: '24px',
        marginBottom: '20px',
      }}
    >
      <h2 style={{ margin: '0 0 20px', fontSize: '18px', fontWeight: 700, color: 'var(--text)' }}>
        {title}
      </h2>
      {children}
    </div>
  );
}

export default function AdminReports() {
  const { lang } = useApp();
  const t = T[lang] || T.en;

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = () => {
    setLoading(true);
    setFailed(false);
    adminRequest('/reports')
      .then((d) => {
        setData(d);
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

  const handleExportCSV = () => {
    if (!data) return;
    const rows = [
      ['Metric', 'Value'],
      ['Total Users', data.users.total],
      ['Land Owners', data.users.land_owners],
      ['Traders', data.users.traders],
      ['Suspended', data.users.suspended],
      ['Total Farms', data.farms.total],
      ['Total Listings', data.marketplace.total_listings],
      ['Total Orders', data.marketplace.total_orders],
      ['Open Feedback', data.feedback.open],
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'smartagri-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <SkeletonStatCards count={4} />;
  if (failed || !data) return <ErrorState title={t.failedLoad} onRetry={load} />;

  return (
    <div style={{ padding: '28px', maxWidth: '1600px' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '24px',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <h1 style={{ margin: 0, fontSize: '24px', color: 'var(--text)' }}>{t.title}</h1>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            onClick={handleExportCSV}
            style={{
              padding: '8px 14px',
              borderRadius: '8px',
              border: '1px solid var(--accent)',
              background: 'none',
              color: 'var(--ink-green)',
              fontWeight: 600,
              fontSize: '14px',
              cursor: 'pointer',
            }}
          >
            <>
              <Download
                size={16}
                aria-hidden="true"
                style={{ verticalAlign: '-3px', marginRight: '6px' }}
              />
              {t.exportStats}
            </>
          </button>
          <button
            onClick={() =>
              downloadAdminCSV('orders').catch(() => showToast(downloadFailedText(lang)))
            }
            style={{
              padding: '8px 14px',
              borderRadius: '8px',
              border: '1px solid var(--border)',
              background: 'none',
              color: 'var(--text)',
              fontWeight: 600,
              fontSize: '14px',
              cursor: 'pointer',
            }}
          >
            <>
              <Download
                size={16}
                aria-hidden="true"
                style={{ verticalAlign: '-3px', marginRight: '6px' }}
              />
              {t.exportOrders}
            </>
          </button>
          <button
            onClick={() =>
              downloadAdminCSV('activity').catch(() => showToast(downloadFailedText(lang)))
            }
            style={{
              padding: '8px 14px',
              borderRadius: '8px',
              border: '1px solid var(--border)',
              background: 'none',
              color: 'var(--text)',
              fontWeight: 600,
              fontSize: '14px',
              cursor: 'pointer',
            }}
          >
            <>
              <Download
                size={16}
                aria-hidden="true"
                style={{ verticalAlign: '-3px', marginRight: '6px' }}
              />
              {t.exportActivity}
            </>
          </button>
          <button
            onClick={() =>
              downloadAdminCSV('farms').catch(() => showToast(downloadFailedText(lang)))
            }
            style={{
              padding: '8px 14px',
              borderRadius: '8px',
              border: '1px solid var(--border)',
              background: 'none',
              color: 'var(--text)',
              fontWeight: 600,
              fontSize: '14px',
              cursor: 'pointer',
            }}
          >
            <>
              <Download
                size={16}
                aria-hidden="true"
                style={{ verticalAlign: '-3px', marginRight: '6px' }}
              />
              {t.exportFarms}
            </>
          </button>
          <button
            onClick={() =>
              downloadAdminCSV('harvest').catch(() => showToast(downloadFailedText(lang)))
            }
            style={{
              padding: '8px 14px',
              borderRadius: '8px',
              border: '1px solid var(--border)',
              background: 'none',
              color: 'var(--text)',
              fontWeight: 600,
              fontSize: '14px',
              cursor: 'pointer',
            }}
          >
            <>
              <Download
                size={16}
                aria-hidden="true"
                style={{ verticalAlign: '-3px', marginRight: '6px' }}
              />
              {t.exportHarvest}
            </>
          </button>
        </div>
      </div>

      <Section title={t.userDist}>
        <Bar
          label={t.landOwners}
          value={data.users.land_owners}
          max={data.users.total}
          color="var(--ink-green)"
        />
        <Bar
          label={t.traders}
          value={data.users.traders}
          max={data.users.total}
          color="var(--ink-green)"
        />
        <Bar
          label={t.suspended}
          value={data.users.suspended}
          max={data.users.total}
          color="var(--ink-red)"
        />
        <div
          style={{
            marginTop: '12px',
            padding: '12px 16px',
            background: 'var(--bg)',
            borderRadius: '8px',
            fontSize: '15px',
            color: 'var(--muted)',
          }}
        >
          {t.totalUsers} <strong style={{ color: 'var(--text)' }}>{data.users.total}</strong>
        </div>
      </Section>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: '16px',
        }}
      >
        <Section title={t.farms}>
          <div
            style={{
              fontSize: '36px',
              fontWeight: 700,
              color: 'var(--ink-amber)',
              marginBottom: '4px',
            }}
          >
            {data.farms.total}
          </div>
          <div style={{ fontSize: '15px', color: 'var(--muted)' }}>{t.totalFarmsReg}</div>
        </Section>
        <Section title={t.marketplace}>
          <div style={{ marginBottom: '12px' }}>
            <div style={{ fontSize: '28px', fontWeight: 700, color: 'var(--ink-green)' }}>
              {data.marketplace.total_listings}
            </div>
            <div style={{ fontSize: '14px', color: 'var(--muted)' }}>{t.listings}</div>
          </div>
          <div>
            <div style={{ fontSize: '28px', fontWeight: 700, color: 'var(--ink-green)' }}>
              {data.marketplace.total_orders}
            </div>
            <div style={{ fontSize: '14px', color: 'var(--muted)' }}>{t.orders}</div>
          </div>
        </Section>
        <Section title={t.feedback}>
          <div
            style={{
              fontSize: '36px',
              fontWeight: 700,
              color: data.feedback.open > 0 ? 'var(--ink-red)' : 'var(--ink-green)',
              marginBottom: '4px',
            }}
          >
            {data.feedback.open}
          </div>
          <div style={{ fontSize: '15px', color: 'var(--muted)' }}>
            {data.feedback.open === 0 ? t.allResolved : t.openNeedAttention}
          </div>
        </Section>
      </div>
    </div>
  );
}
