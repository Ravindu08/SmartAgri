import { useEffect, useRef, useState } from 'react';
import useDialogDismiss from '../../hooks/useDialogDismiss';
import { adminRequest } from '../../services/api';
import { useApp } from '../../context/AppContext';
import { SkeletonTable } from '../../components/Skeleton';
import { formatDateTime, formatDate } from '../../utils/formatDate';
import { actionFailedText, feedbackTypeLabel, feedbackStatusLabel } from '../../utils/labels';
import { Bug, Frown, MessageSquare, TriangleAlert } from 'lucide-react';
import ErrorState from '../../components/ErrorState';
import { useConfirm } from '../../components/ConfirmDialog';

const T = {
  en: {
    title: 'Feedback & Complaints',
    loading: 'Loading…',
    noFeedback: 'No feedback yet',
    tabOpen: 'Open',
    tabResolved: 'Resolved',
    tabAll: 'All',
    adminReply: 'Admin reply',
    replyResolve: 'Reply & Resolve',
    replyTo: 'Reply to:',
    replyPlaceholder: 'Type your reply…',
    cancel: 'Cancel',
    sending: 'Sending…',
    sendResolve: 'Send & Resolve',
    resolvedOn: (date) => `Resolved ${date}`,
    deleteItem: 'Delete',
    confirmDelete: 'Delete this feedback? This cannot be undone.',
    deletedUser: 'Deleted account',
  },
  si: {
    title: 'ප්‍රතිචාර සහ පැමිණිලි',
    loading: 'පූරණය වෙමින්...',
    noFeedback: 'ප්‍රතිචාර නොමැත',
    tabOpen: 'විවෘත',
    tabResolved: 'විසඳා ඇත',
    tabAll: 'සියල්ල',
    adminReply: 'පරිපාලක පිළිතුර',
    replyResolve: 'පිළිතුරු දී විසඳන්න',
    replyTo: '↩ පිළිතුරු:',
    replyPlaceholder: 'ඔබේ පිළිතුර ටයිප් කරන්න...',
    cancel: 'අවලංගු කරන්න',
    sending: 'යවමින්...',
    sendResolve: 'යවා විසඳන්න',
    resolvedOn: (date) => `විසඳා ඇත ${date}`,
    deleteItem: 'මකන්න',
    confirmDelete: 'මෙම ප්‍රතිචාරය මකන්නද? මෙය ආපසු හැරවිය නොහැක.',
    deletedUser: 'මකා දැමූ ගිණුම',
  },
  ta: {
    title: 'கருத்துக்கள் & புகார்கள்',
    loading: 'ஏற்றுகிறது...',
    noFeedback: 'கருத்துக்கள் இல்லை',
    tabOpen: 'திறந்திருக்கும்',
    tabResolved: 'தீர்க்கப்பட்டது',
    tabAll: 'அனைத்தும்',
    adminReply: 'நிர்வாகப் பதில்',
    replyResolve: 'பதிலளித்து தீர்க்கவும்',
    replyTo: '↩ பதில்:',
    replyPlaceholder: 'உங்கள் பதிலைத் தட்டச்சு செய்யுங்கள்...',
    cancel: 'ரத்து செய்யவும்',
    sending: 'அனுப்புகிறது...',
    sendResolve: 'அனுப்பி தீர்க்கவும்',
    resolvedOn: (date) => `தீர்க்கப்பட்டது ${date}`,
    deleteItem: 'நீக்கவும்',
    confirmDelete: 'இந்தக் கருத்தை நீக்கவா? இதைத் திரும்பப் பெற முடியாது.',
    deletedUser: 'நீக்கப்பட்ட கணக்கு',
  },
};

const TYPE_COLOR = {
  feedback: 'var(--ink-blue)',
  complaint: 'var(--ink-red)',
  bug: 'var(--ink-amber)',
};
const TYPE_ICON = {
  feedback: <MessageSquare size={22} />,
  complaint: <Frown size={22} />,
  bug: <Bug size={22} />,
};

export default function AdminFeedback() {
  const { lang } = useApp();
  const t = T[lang] || T.en;

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('open');
  const [selected, setSelected] = useState(null);
  useDialogDismiss(Boolean(selected), () => setSelected(null));
  const [reply, setReply] = useState('');
  const [replying, setReplying] = useState(false);

  // Only the newest request may fill the list: an older one can answer last.
  const latest = useRef(0);
  const load = (st = filter) => {
    const request = ++latest.current;
    setLoading(true);
    setFailed(false);
    adminRequest(`/feedback${st ? `?feedback_status=${st}` : ''}`)
      .then((data) => {
        if (request !== latest.current) return;
        setItems(data);
        setLoading(false);
      })
      .catch(() => {
        if (request !== latest.current) return;
        setFailed(true);
        setLoading(false);
      });
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load is recreated each render; reload only when the filter changes
  }, [filter]);

  const [error, setError] = useState('');
  const [failed, setFailed] = useState(false);
  const [confirm, confirmDialog] = useConfirm();

  const handleReply = async (e) => {
    e.preventDefault();
    if (!reply.trim()) return;
    setReplying(true);
    setError('');
    try {
      await adminRequest(`/feedback/${selected.id}/reply`, {
        method: 'POST',
        body: JSON.stringify({ reply: reply.trim() }),
      });
      setSelected(null);
      setReply('');
      load();
    } catch {
      setError(actionFailedText(lang));
    } finally {
      setReplying(false);
    }
  };

  const handleDelete = async (item) => {
    if (!(await confirm({ message: t.confirmDelete, confirmLabel: t.deleteItem }))) return;
    setError('');
    try {
      await adminRequest(`/feedback/${item.id}`, { method: 'DELETE' });
      setItems((list) => list.filter((i) => i.id !== item.id));
    } catch {
      setError(actionFailedText(lang));
    }
  };

  const tabs = [
    { value: 'open', label: t.tabOpen },
    { value: 'resolved', label: t.tabResolved },
    { value: '', label: t.tabAll },
  ];

  return (
    <div style={{ padding: '28px', maxWidth: '1600px' }}>
      {confirmDialog}
      <h1 style={{ margin: '0 0 20px', fontSize: '24px', color: 'var(--text)' }}>{t.title}</h1>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '20px' }}>
        {tabs.map(({ value, label }) => (
          <button
            key={value}
            onClick={() => setFilter(value)}
            style={{
              padding: '7px 16px',
              borderRadius: '8px',
              border: 'none',
              cursor: 'pointer',
              fontWeight: 600,
              fontSize: '15px',
              background: filter === value ? 'var(--accent)' : 'var(--card)',
              color: filter === value ? 'var(--accent-text)' : 'var(--muted)',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div className="auth-error" role="alert" style={{ marginBottom: '12px' }}>
          <TriangleAlert size={16} aria-hidden="true" style={{ verticalAlign: '-3px' }} /> {error}
        </div>
      )}

      {loading ? (
        <SkeletonTable rows={5} cols={3} />
      ) : failed ? (
        <ErrorState onRetry={() => load()} />
      ) : items.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px', color: 'var(--muted)' }}>
          {t.noFeedback}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {items.map((item) => (
            <div
              key={item.id}
              className="fx-card"
              style={{
                background: 'var(--card)',
                borderRadius: '12px',
                border: '1px solid var(--border)',
                padding: '18px',
              }}
            >
              <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                <span style={{ color: 'var(--ink-green)', flex: 'none' }}>
                  {TYPE_ICON[item.type] || TYPE_ICON.feedback}
                </span>
                <div style={{ flex: 1 }}>
                  <div
                    style={{
                      display: 'flex',
                      gap: '8px',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      marginBottom: '4px',
                    }}
                  >
                    <span style={{ fontWeight: 700, fontSize: '17px', color: 'var(--text)' }}>
                      {item.subject}
                    </span>
                    <span
                      style={{
                        fontSize: '12.5px',
                        padding: '2px 8px',
                        borderRadius: '99px',
                        fontWeight: 600,
                        background: `color-mix(in srgb, ${TYPE_COLOR[item.type] || '#888'} 10%, transparent)`,
                        color: TYPE_COLOR[item.type] || '#888',
                      }}
                    >
                      {feedbackTypeLabel(item.type, lang)}
                    </span>
                    <span
                      style={{
                        fontSize: '12.5px',
                        padding: '2px 8px',
                        borderRadius: '99px',
                        fontWeight: 600,
                        background:
                          item.status === 'open'
                            ? 'color-mix(in srgb, var(--ink-red) 14%, transparent)'
                            : 'color-mix(in srgb, var(--ink-green) 14%, transparent)',
                        color: item.status === 'open' ? 'var(--ink-red)' : 'var(--ink-green)',
                      }}
                    >
                      {feedbackStatusLabel(item.status, lang)}
                    </span>
                  </div>
                  <p
                    style={{
                      margin: '0 0 8px',
                      color: 'var(--muted)',
                      fontSize: '16px',
                      lineHeight: '1.5',
                    }}
                  >
                    {item.message}
                  </p>
                  <div style={{ fontSize: '14px', color: 'var(--muted)' }}>
                    {item.user_name ? (
                      <>
                        <strong style={{ color: 'var(--text)' }}>{item.user_name}</strong> ·{' '}
                        {item.user_email}
                      </>
                    ) : (
                      t.deletedUser
                    )}
                    {' · '}
                    {formatDateTime(item.created_at)}
                    {item.resolved_at && ` · ${t.resolvedOn(formatDate(item.resolved_at))}`}
                  </div>
                  {item.admin_reply && (
                    <div
                      style={{
                        marginTop: '10px',
                        padding: '10px',
                        background: 'color-mix(in srgb, var(--accent) 14%, transparent)',
                        borderRadius: '8px',
                        borderLeft: '3px solid var(--accent)',
                      }}
                    >
                      <div
                        style={{
                          fontSize: '14px',
                          fontWeight: 600,
                          color: 'var(--ink-green)',
                          marginBottom: '4px',
                        }}
                      >
                        {t.adminReply}
                      </div>
                      <div style={{ fontSize: '15px', color: 'var(--text)' }}>
                        {item.admin_reply}
                      </div>
                    </div>
                  )}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '10px' }}>
                    {item.status === 'open' && (
                      <button
                        onClick={() => {
                          setSelected(item);
                          setReply('');
                        }}
                        style={{
                          padding: '6px 14px',
                          borderRadius: '7px',
                          border: '1px solid var(--accent)',
                          background: 'none',
                          cursor: 'pointer',
                          color: 'var(--ink-green)',
                          fontSize: '15px',
                          fontWeight: 600,
                        }}
                      >
                        {t.replyResolve}
                      </button>
                    )}
                    <button
                      onClick={() => handleDelete(item)}
                      style={{
                        padding: '6px 14px',
                        borderRadius: '7px',
                        border: '1px solid color-mix(in srgb, var(--red) 50%, var(--border))',
                        background: 'none',
                        cursor: 'pointer',
                        color: 'var(--red-text)',
                        fontSize: '15px',
                        fontWeight: 600,
                      }}
                    >
                      {t.deleteItem}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Reply modal */}
      {selected && (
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
          onClick={() => setSelected(null)}
        >
          <div
            className="fx-card"
            style={{
              background: 'var(--card)',
              borderRadius: '16px',
              padding: '28px',
              width: '100%',
              maxWidth: '480px',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 style={{ margin: '0 0 8px', fontSize: '18px', color: 'var(--text)' }}>
              {t.replyTo} {selected.subject}
            </h2>
            <p style={{ fontSize: '15px', color: 'var(--muted)', margin: '0 0 16px' }}>
              {selected.message}
            </p>
            <form
              onSubmit={handleReply}
              style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
            >
              <textarea
                required
                rows={4}
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                placeholder={t.replyPlaceholder}
                style={{
                  padding: '10px 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  background: 'var(--input-bg)',
                  color: 'var(--text)',
                  fontSize: '16px',
                  resize: 'vertical',
                }}
              />
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                    background: 'none',
                    cursor: 'pointer',
                    color: 'var(--text)',
                  }}
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={replying}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: '8px',
                    border: 'none',
                    background: 'var(--accent)',
                    color: 'var(--accent-text)',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {replying ? t.sending : t.sendResolve}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
