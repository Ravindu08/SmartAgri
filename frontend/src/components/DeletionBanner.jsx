/**
 * Shown on every signed-in page while an account deletion is waiting out its
 * 7 days, with the one button that stops it.
 */
import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { fetchMe, getAuthSession, keepAccount, updateUserInSession } from '../services/api';
import { formatDate } from '../utils/formatDate';

export const DELETION_T = {
  en: {
    notice: (date) =>
      `Your account will be deleted on or after ${date}. Until then your listings are hidden and no new orders can be placed.`,
    keep: 'Keep my account',
    keeping: 'Saving…',
    failed: 'That did not work. Please try again.',
  },
  si: {
    notice: (date) =>
      `ඔබේ ගිණුම ${date} දින හෝ ඉන් පසුව මකනු ලැබේ. එතෙක් ඔබේ ලැයිස්තු සැඟවී පවතින අතර නව ඇණවුම් කළ නොහැක.`,
    keep: 'මගේ ගිණුම තබාගන්න',
    keeping: 'සුරකිමින්…',
    failed: 'එය සිදු නොවීය. නැවත උත්සාහ කරන්න.',
  },
  ta: {
    notice: (date) =>
      `உங்கள் கணக்கு ${date} அன்று அல்லது அதன் பிறகு நீக்கப்படும். அதுவரை உங்கள் பட்டியல்கள் மறைக்கப்படும், புதிய ஆர்டர்கள் செய்ய முடியாது.`,
    keep: 'என் கணக்கை வைத்திருக்கவும்',
    keeping: 'சேமிக்கிறோம்…',
    failed: 'அது நடக்கவில்லை. மீண்டும் முயலவும்.',
  },
};

export default function DeletionBanner() {
  const { lang } = useApp();
  const t = DELETION_T[lang] || DELETION_T.en;
  const [date, setDate] = useState(() => getAuthSession().user?.deletion_scheduled_for);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const read = () => setDate(getAuthSession().user?.deletion_scheduled_for);
    window.addEventListener('smartagri-user', read);
    // The deletion may have been asked for, or cancelled, on another device.
    if (getAuthSession().user) {
      fetchMe()
        .then(updateUserInSession)
        .catch(() => {});
    }
    return () => window.removeEventListener('smartagri-user', read);
  }, []);

  if (!date) return null;

  const keep = async () => {
    setBusy(true);
    setFailed(false);
    try {
      updateUserInSession(await keepAccount());
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="deletion-banner" role="status">
      <p>⚠️ {failed ? t.failed : t.notice(formatDate(date))}</p>
      <button className="button button--primary" type="button" onClick={keep} disabled={busy}>
        {busy ? t.keeping : t.keep}
      </button>
    </div>
  );
}
