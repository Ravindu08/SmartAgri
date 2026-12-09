import { showToast } from '../../components/Toast';
import { downloadFailedText } from '../../utils/labels';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { adminRequest, downloadAdminCSV, getAuthSession } from '../../services/api';
import { useApp } from '../../context/AppContext';
import CustomSelect from '../../components/CustomSelect';
import { SkeletonTable } from '../../components/Skeleton';
import Pagination from '../../components/Pagination';
import { formatDate } from '../../utils/formatDate';
import { roleLabel } from '../../utils/labels';

const PAGE_SIZE = 10;

const T = {
  en: {
    title: 'Users',
    loading: 'Loading…',
    addUser: '+ Add User',
    importCsv: 'Import CSV',
    exportCsv: '⬇ Export CSV',
    searchPlaceholder: 'Search name or email…',
    allRoles: 'All roles',
    roleLandOwner: 'Land Owner',
    roleTrader: 'Trader',
    roleAdmin: 'Admin',
    colName: 'Name',
    colEmail: 'Email',
    colRoles: 'Role(s)',
    colJoined: 'Joined',
    colStatus: 'Status',
    colActions: 'Actions',
    statusActive: 'Active',
    statusSuspended: 'Suspended',
    suspend: 'Suspend',
    unsuspend: 'Unsuspend',
    delete: 'Delete',
    noUsers: 'No users found',
    confirmDelete: (name) => `Delete ${name}? This cannot be undone.`,
    toastSuspended: (name) => `${name} suspended`,
    toastUnsuspended: (name) => `${name} unsuspended`,
    toastDeleted: (name) => `${name} deleted`,
  },
  si: {
    title: 'පරිශීලකයන්',
    loading: 'පූරණය වෙමින්...',
    addUser: '+ පරිශීලකයෙකු එකතු කරන්න',
    importCsv: 'CSV ආයාත කරන්න',
    searchPlaceholder: 'නම හෝ ඊමේල් සොයන්න...',
    exportCsv: '⬇ CSV බාගන්න',
    allRoles: 'සියලු භූමිකා',
    roleLandOwner: 'ඉඩම් හිමිකරු',
    roleTrader: 'වෙළෙන්දා',
    roleAdmin: 'පරිපාලක',
    colName: 'නම',
    colEmail: 'ඊමේල්',
    colRoles: 'භූමිකා',
    colJoined: 'එක් වූ දිනය',
    colStatus: 'තත්ත්වය',
    colActions: 'ක්‍රියා',
    statusActive: 'ක්‍රියාකාරී',
    statusSuspended: 'අත්හිටුවා ඇත',
    suspend: 'අත්හිටුවන්න',
    unsuspend: 'නැවත සක්‍රිය කරන්න',
    delete: 'මකන්න',
    noUsers: 'පරිශීලකයන් හමු නොවීය',
    confirmDelete: (name) => `${name} මකන්නද? මෙය ආපසු හැරවිය නොහැක.`,
    toastSuspended: (name) => `${name} අත්හිටුවා ඇත`,
    toastUnsuspended: (name) => `${name} නැවත සක්‍රිය කරන ලදී`,
    toastDeleted: (name) => `${name} මකන ලදී`,
  },
  ta: {
    title: 'பயனர்கள்',
    loading: 'ஏற்றுகிறது...',
    addUser: '+ பயனரைச் சேர்க்கவும்',
    importCsv: 'CSV இறக்குமதி',
    searchPlaceholder: 'பெயர் அல்லது மின்னஞ்சல் தேடவும்...',
    exportCsv: '⬇ CSV பதிவிறக்கவும்',
    allRoles: 'அனைத்துப் பாத்திரங்களும்',
    roleLandOwner: 'நில உரிமையாளர்',
    roleTrader: 'வணிகர்',
    roleAdmin: 'நிர்வாகி',
    colName: 'பெயர்',
    colEmail: 'மின்னஞ்சல்',
    colRoles: 'பாத்திரம்(கள்)',
    colJoined: 'இணைந்தது',
    colStatus: 'நிலை',
    colActions: 'நடவடிக்கைகள்',
    statusActive: 'செயலில்',
    statusSuspended: 'இடைநிறுத்தப்பட்டது',
    suspend: 'இடைநிறுத்தவும்',
    unsuspend: 'மீண்டும் செயல்படுத்தவும்',
    delete: 'நீக்கவும்',
    noUsers: 'பயனர்கள் கிடைக்கவில்லை',
    confirmDelete: (name) => `${name} ஐ நீக்கவா? இதைத் திரும்பப் பெற முடியாது.`,
    toastSuspended: (name) => `${name} இடைநிறுத்தப்பட்டது`,
    toastUnsuspended: (name) => `${name} மீண்டும் செயல்படுத்தப்பட்டது`,
    toastDeleted: (name) => `${name} நீக்கப்பட்டது`,
  },
};

const ROLE_COLOR = {
  'Land Owner': 'var(--ink-green)',
  Trader: 'var(--ink-blue)',
  Admin: 'var(--ink-violet)',
  Visitor: 'var(--ink-grey)',
};

export default function AdminUsers() {
  const { lang } = useApp();
  const t = T[lang] || T.en;
  const navigate = useNavigate();

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [toast, setToast] = useState('');
  const [page, setPage] = useState(1);

  // Bumped on every request so a slow earlier response can never overwrite a
  // newer one — without this, typing in the search box could leave the list
  // showing results for a query the user has already moved on from.
  const reqSeq = useRef(0);

  const loadUsers = () => {
    const seq = ++reqSeq.current;
    setLoading(true);
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (roleFilter) params.set('role', roleFilter);
    adminRequest(`/users?${params}`)
      .then((data) => {
        if (seq === reqSeq.current) {
          setUsers(data);
          setLoading(false);
        }
      })
      .catch(() => {
        if (seq === reqSeq.current) setLoading(false);
      });
  };

  // Debounced: the search box fired one request per keystroke before this.
  useEffect(() => {
    const id = setTimeout(loadUsers, 300);
    return () => clearTimeout(id);
  }, [search, roleFilter]);
  useEffect(() => {
    setPage(1);
  }, [search, roleFilter]);

  const totalPages = Math.max(1, Math.ceil(users.length / PAGE_SIZE));
  const pageUsers = users.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  };

  const myId = getAuthSession()?.user?.id;
  const canRemove = (u) => u.id !== myId && !u.is_main_admin;

  const handleSuspend = async (u) => {
    try {
      await adminRequest(`/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_suspended: !u.is_suspended }),
      });
      showToast(u.is_suspended ? t.toastUnsuspended(u.full_name) : t.toastSuspended(u.full_name));
      loadUsers();
    } catch (err) {
      showToast(`Error: ${err.message}`);
    }
  };

  const handleDelete = async (u) => {
    if (!window.confirm(t.confirmDelete(u.full_name))) return;
    try {
      await adminRequest(`/users/${u.id}`, { method: 'DELETE' });
      showToast(t.toastDeleted(u.full_name));
      loadUsers();
    } catch (err) {
      showToast(`Error: ${err.message}`);
    }
  };

  const headers = [t.colName, t.colEmail, t.colRoles, t.colJoined, t.colStatus, t.colActions];

  return (
    <div style={{ padding: '28px', maxWidth: '1600px' }}>
      {toast && (
        <div
          style={{
            position: 'fixed',
            top: '20px',
            right: '20px',
            background: '#333',
            color: '#fff',
            padding: '10px 18px',
            borderRadius: '8px',
            zIndex: 999,
          }}
        >
          {toast}
        </div>
      )}

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '20px',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <h1 style={{ margin: 0, fontSize: '24px', color: 'var(--text)' }}>{t.title}</h1>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() =>
              downloadAdminCSV('users').catch(() => showToast(downloadFailedText(lang)))
            }
            style={{
              padding: '8px 16px',
              borderRadius: '8px',
              background: 'var(--card)',
              border: '1px solid var(--border)',
              color: 'var(--text)',
              fontWeight: 600,
              fontSize: '15px',
              cursor: 'pointer',
            }}
          >
            {t.exportCsv}
          </button>
          <button
            type="button"
            onClick={() => navigate('/admin/users/import')}
            style={{
              padding: '8px 16px',
              borderRadius: '8px',
              background: 'var(--card)',
              border: '1px solid var(--border)',
              color: 'var(--text)',
              fontWeight: 600,
              fontSize: '15px',
              cursor: 'pointer',
            }}
          >
            📥 {t.importCsv}
          </button>
          <Link
            to="/admin/users/create"
            style={{
              padding: '8px 18px',
              borderRadius: '8px',
              background: '#7c3aed',
              color: '#fff',
              fontWeight: 600,
              fontSize: '15px',
              textDecoration: 'none',
            }}
          >
            {t.addUser}
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: '10px', marginBottom: '20px', flexWrap: 'wrap' }}>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t.searchPlaceholder}
          style={{
            flex: '1 1 200px',
            minWidth: 0,
            padding: '8px 12px',
            borderRadius: '8px',
            border: '1px solid var(--border)',
            background: 'var(--input-bg)',
            color: 'var(--text)',
            fontSize: '16px',
          }}
        />
        <CustomSelect
          name="roleFilter"
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          aria-label={t.allRoles}
          style={{ flex: '0 1 240px' }}
        >
          <option value="">{t.allRoles}</option>
          <option value="Land Owner">{t.roleLandOwner}</option>
          <option value="Trader">{t.roleTrader}</option>
          <option value="Admin">{t.roleAdmin}</option>
        </CustomSelect>
      </div>

      {loading ? (
        <SkeletonTable rows={6} cols={5} />
      ) : (
        <div
          className="fx-card"
          style={{
            background: 'var(--card)',
            borderRadius: '14px',
            border: '1px solid var(--border)',
            overflowX: 'auto',
          }}
        >
          <table style={{ width: '100%', minWidth: '760px', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'var(--bg)', borderBottom: '1px solid var(--border)' }}>
                {headers.map((h) => (
                  <th
                    key={h}
                    style={{
                      padding: '12px 16px',
                      textAlign: 'left',
                      fontSize: '14px',
                      fontWeight: 600,
                      color: 'var(--muted)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pageUsers.map((u) => (
                <tr key={u.id} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ padding: '12px 16px' }}>
                    <div style={{ fontWeight: 600, fontSize: '16px', color: 'var(--text)' }}>
                      {u.full_name}
                    </div>
                  </td>
                  <td style={{ padding: '12px 16px', fontSize: '15px', color: 'var(--muted)' }}>
                    {u.email}
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                      {(u.roles || [u.role]).map((r) => (
                        <span
                          key={r}
                          style={{
                            fontSize: '12.5px',
                            padding: '2px 8px',
                            borderRadius: '99px',
                            background: `color-mix(in srgb, ${ROLE_COLOR[r] || '#888'} 10%, transparent)`,
                            color: ROLE_COLOR[r] || '#888',
                            fontWeight: 600,
                          }}
                        >
                          {roleLabel(r, lang)}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td style={{ padding: '12px 16px', fontSize: '15px', color: 'var(--muted)' }}>
                    {formatDate(u.created_at)}
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <span
                      style={{
                        fontSize: '14px',
                        padding: '3px 10px',
                        borderRadius: '99px',
                        fontWeight: 600,
                        background: u.is_suspended ? '#e5393518' : '#2d6a4f18',
                        color: u.is_suspended ? 'var(--ink-red)' : 'var(--ink-green)',
                      }}
                    >
                      {u.is_suspended ? t.statusSuspended : t.statusActive}
                    </span>
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      {/* Never your own account, never the main admin */}
                      {canRemove(u) && (
                        <button
                          onClick={() => handleSuspend(u)}
                          style={{
                            fontSize: '14px',
                            padding: '4px 10px',
                            borderRadius: '6px',
                            border: '1px solid var(--border)',
                            background: 'none',
                            cursor: 'pointer',
                            color: u.is_suspended ? 'var(--ink-green)' : 'var(--ink-amber)',
                          }}
                        >
                          {u.is_suspended ? t.unsuspend : t.suspend}
                        </button>
                      )}
                      {!u.is_verified && u.role !== 'Admin' && (
                        <button
                          onClick={async () => {
                            try {
                              await adminRequest(`/users/${u.id}/resend-verification`, {
                                method: 'POST',
                              });
                              setToast('Verification email resent ✓');
                            } catch (err) {
                              setToast(err.message);
                            }
                          }}
                          style={{
                            fontSize: '14px',
                            padding: '4px 10px',
                            borderRadius: '6px',
                            border: '1px solid #1a7a4a',
                            background: 'none',
                            cursor: 'pointer',
                            color: '#1a7a4a',
                          }}
                          title="Resend verification email"
                        >
                          ✉ Resend
                        </button>
                      )}
                      {canRemove(u) && (
                        <button
                          onClick={() => handleDelete(u)}
                          style={{
                            fontSize: '14px',
                            padding: '4px 10px',
                            borderRadius: '6px',
                            border: '1px solid #e53935',
                            background: 'none',
                            cursor: 'pointer',
                            color: 'var(--ink-red)',
                          }}
                        >
                          {t.delete}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    style={{ padding: '32px', textAlign: 'center', color: 'var(--muted)' }}
                  >
                    {t.noUsers}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} totalPages={totalPages} onChange={setPage} />
    </div>
  );
}
