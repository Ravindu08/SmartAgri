import { useEffect, useState } from 'react';
import { adminRequest } from '../../services/api';
import { ClipboardList, KeyRound, Package, Pencil, Plus, Trash2, UserRound } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SkeletonTable } from '../../components/Skeleton';
import Pagination from '../../components/Pagination';
import ErrorState from '../../components/ErrorState';
import { formatDateTime } from '../../utils/formatDate';
import { activityText } from '../../utils/labels';

const PAGE_SIZE = 15;

const T = {
  en: {
    title: 'Activity Log',
    loading: 'Loading…',
    noActivity: 'No activity recorded yet',
    user: 'User #',
    byAdmin: 'by Admin #',
    searchPlaceholder: 'Search action, details or user…',
  },
  si: {
    title: 'ක්‍රියාකාරකම් සටහන',
    loading: 'පූරණය වෙමින්...',
    noActivity: 'ක්‍රියාකාරකම් තවම නොමැත',
    user: 'පරිශීලකයා #',
    byAdmin: 'පරිපාලක #',
    searchPlaceholder: 'ක්‍රියාව, විස්තර, හෝ පරිශීලක # සොයන්න...',
  },
  ta: {
    title: 'செயல்பாட்டு பதிவு',
    loading: 'ஏற்றுகிறது...',
    noActivity: 'செயல்பாடு பதிவு செய்யப்படவில்லை',
    user: 'பயனர் #',
    byAdmin: 'நிர்வாகி #',
    searchPlaceholder: 'செயல், விவரங்கள் அல்லது பயனர் # தேடவும்…',
  },
};

const ACTION_ICON = {
  admin_create_user: Plus,
  admin_edit_user: Pencil,
  admin_delete_user: Trash2,
  admin_archive_listing: Package,
  login: KeyRound,
  register: UserRound,
};

export default function AdminActivity() {
  const { lang } = useApp();
  const t = T[lang] || T.en;

  const [activity, setActivity] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const load = () => {
    setLoading(true);
    setFailed(false);
    adminRequest('/activity?limit=200')
      .then((data) => {
        setActivity(data);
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

  useEffect(() => {
    setPage(1);
  }, [search]);

  const filtered = activity.filter((a) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      activityText(a, lang).toLowerCase().includes(q) ||
      a.action?.toLowerCase().includes(q) ||
      a.details?.toLowerCase().includes(q) ||
      a.user_name?.toLowerCase().includes(q) ||
      a.actor_name?.toLowerCase().includes(q) ||
      String(a.user_id ?? '').includes(q) ||
      String(a.actor_id ?? '').includes(q)
    );
  });
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageActivity = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  if (loading) return <SkeletonTable rows={8} cols={3} />;
  if (failed) return <ErrorState onRetry={load} />;

  return (
    <div style={{ padding: '28px', maxWidth: '1600px' }}>
      <h1 style={{ margin: '0 0 20px', fontSize: '24px', color: 'var(--text)' }}>{t.title}</h1>

      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={t.searchPlaceholder}
        style={{
          padding: '8px 12px',
          borderRadius: '8px',
          border: '1px solid var(--border)',
          background: 'var(--input-bg)',
          color: 'var(--text)',
          fontSize: '16px',
          width: '100%',
          maxWidth: '360px',
          marginBottom: '20px',
        }}
      />

      {filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px', color: 'var(--muted)' }}>
          {t.noActivity}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0' }}>
          {pageActivity.map((a, i) => (
            <div
              key={a.id}
              className="dash-row"
              style={{
                '--i': Math.min(i, 12),
                display: 'flex',
                gap: '16px',
                padding: '14px 0',
                borderBottom: i < pageActivity.length - 1 ? '1px solid var(--border)' : 'none',
                alignItems: 'flex-start',
              }}
            >
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '10px',
                  background: 'color-mix(in srgb, var(--accent) 14%, transparent)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '18px',
                  flexShrink: 0,
                }}
              >
                {(() => {
                  const Icon = ACTION_ICON[a.action] || ClipboardList;
                  return (
                    <Icon size={18} aria-hidden="true" style={{ color: 'var(--ink-green)' }} />
                  );
                })()}
              </div>
              <div style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: '8px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <span style={{ fontWeight: 600, fontSize: '16px', color: 'var(--text)' }}>
                      {activityText(a, lang)}
                    </span>
                  </div>
                  <span style={{ fontSize: '14px', color: 'var(--muted)', whiteSpace: 'nowrap' }}>
                    {formatDateTime(a.created_at)}
                  </span>
                </div>
                <div style={{ fontSize: '14px', color: 'var(--muted)', marginTop: '4px' }}>
                  {a.user_id && <span>{a.user_name || `${t.user}${a.user_id}`}</span>}
                  {a.actor_id && (
                    <span style={{ marginLeft: a.user_id ? '8px' : 0 }}>
                      {a.actor_name
                        ? `${a.user_id ? '· ' : ''}${a.actor_name}`
                        : `${t.byAdmin}${a.actor_id}`}
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      <Pagination page={page} totalPages={totalPages} onChange={setPage} />
    </div>
  );
}
