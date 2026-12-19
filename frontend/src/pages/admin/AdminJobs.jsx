import { useEffect, useState } from 'react';
import { fetchJobs } from '../../services/api';
import { useApp } from '../../context/AppContext';
import { SkeletonTable } from '../../components/Skeleton';
import ErrorState from '../../components/ErrorState';
import { formatDateTime } from '../../utils/formatDate';
import { useLiveEvents } from '../../hooks/useLive';

// Keys are the task names in the backend's timetable (app/core/celery_app.py).
const T = {
  en: {
    title: 'Scheduled jobs',
    sub: 'Tasks the app runs by itself: when each last ran, how it went, and when it runs next.',
    failedLoad: 'Failed to load the jobs',
    workerOn: 'The worker is running.',
    workerOff: (minutes) =>
      `No job has run in the last ${minutes} minutes. The worker may be stopped.`,
    colJob: 'Job',
    colLast: 'Last run',
    colResult: 'Result',
    colNext: 'Next run',
    status: {
      ok: 'Succeeded',
      failed: 'Failed',
      running: 'Running',
      unfinished: 'Did not finish',
      never: 'Not run yet',
    },
    counts: {
      expired: 'Orders cancelled',
      sent: 'Messages sent',
      deleted_accounts: 'Accounts deleted',
      unverified_accounts: 'Unverified sign-ups removed',
      notifications: 'Old notifications removed',
    },
    jobs: {
      'orders.expire_stale': ['Order expiry', 'Cancels old pending orders.'],
      'alerts.expiring_orders': ['Expiring orders', 'Warns that an order is about to expire.'],
      'accounts.cleanup': ['Clean-up', 'Removes due accounts and old records.'],
      'alerts.weather': ['Weather alerts', 'Warns farmers about the weather.'],
      'alerts.storm': ['Storm warnings', 'Warns about heavy rain within hours.'],
      'alerts.task_reminders': ['Task reminders', 'Emails farmers about tomorrow’s tasks.'],
      'alerts.trader_digest': ['Trader summary', 'Tells traders about new listings.'],
    },
  },
  si: {
    title: 'ස්වයංක්‍රීය කාර්ය',
    sub: 'යෙදුම තනිවම කරන කාර්ය: අවසන් වරට ක්‍රියාත්මක වූයේ කවදාද, ප්‍රතිඵලය කුමක්ද, ඊළඟට ක්‍රියාත්මක වන්නේ කවදාද.',
    failedLoad: 'කාර්ය පූරණය කිරීමට අසමත් විය',
    workerOn: 'කාර්ය ක්‍රියාවලිය ධාවනය වේ.',
    workerOff: (minutes) =>
      `පසුගිය මිනිත්තු ${minutes} තුළ කිසිදු කාර්යයක් ක්‍රියාත්මක වී නැත. කාර්ය ක්‍රියාවලිය නතර වී තිබිය හැක.`,
    colJob: 'කාර්යය',
    colLast: 'අවසන් ධාවනය',
    colResult: 'ප්‍රතිඵලය',
    colNext: 'ඊළඟ ධාවනය',
    status: {
      ok: 'සාර්ථකයි',
      failed: 'අසාර්ථකයි',
      running: 'ධාවනය වෙමින්',
      unfinished: 'අවසන් වූයේ නැත',
      never: 'තවම ධාවනය වී නැත',
    },
    counts: {
      expired: 'අවලංගු කළ ඇණවුම්',
      sent: 'යැවූ පණිවිඩ',
      deleted_accounts: 'මකා දැමූ ගිණුම්',
      unverified_accounts: 'ඉවත් කළ තහවුරු නොකළ ලියාපදිංචි',
      notifications: 'ඉවත් කළ පැරණි දැනුම්දීම්',
    },
    jobs: {
      'orders.expire_stale': ['ඇණවුම් කල් ඉකුත් කිරීම', 'පැරණි පොරොත්තු ඇණවුම් අවලංගු කරයි.'],
      'alerts.expiring_orders': ['කල් ඉකුත් වන ඇණවුම්', 'ඇණවුමක් කල් ඉකුත් වීමට ආසන්න බව දන්වයි.'],
      'accounts.cleanup': ['පිරිසිදු කිරීම', 'නියමිත ගිණුම් සහ පැරණි වාර්තා ඉවත් කරයි.'],
      'alerts.weather': ['කාලගුණ අනතුරු ඇඟවීම්', 'ගොවීන්ට කාලගුණය ගැන දන්වයි.'],
      'alerts.storm': ['තද වැසි අනතුරු ඇඟවීම්', 'පැය කිහිපයක් තුළ තද වැසි ගැන දන්වයි.'],
      'alerts.task_reminders': ['කාර්ය මතක් කිරීම්', 'හෙට කාර්ය ගැන ගොවීන්ට ඊමේල් කරයි.'],
      'alerts.trader_digest': ['වෙළෙන්දන්ගේ සාරාංශය', 'නව ලැයිස්තු ගැන වෙළෙන්දන්ට දන්වයි.'],
    },
  },
  ta: {
    title: 'தானியங்கி பணிகள்',
    sub: 'செயலி தானாகச் செய்யும் பணிகள்: கடைசியாக எப்போது இயங்கியது, என்ன ஆனது, அடுத்து எப்போது இயங்கும்.',
    failedLoad: 'பணிகளை ஏற்ற முடியவில்லை',
    workerOn: 'பணிச் செயலி இயங்குகிறது.',
    workerOff: (minutes) =>
      `கடந்த ${minutes} நிமிடங்களில் எந்தப் பணியும் இயங்கவில்லை. பணிச் செயலி நின்றிருக்கலாம்.`,
    colJob: 'பணி',
    colLast: 'கடைசி இயக்கம்',
    colResult: 'முடிவு',
    colNext: 'அடுத்த இயக்கம்',
    status: {
      ok: 'வெற்றி',
      failed: 'தோல்வி',
      running: 'இயங்குகிறது',
      unfinished: 'முடிவடையவில்லை',
      never: 'இன்னும் இயங்கவில்லை',
    },
    counts: {
      expired: 'ரத்து செய்த ஆர்டர்கள்',
      sent: 'அனுப்பிய செய்திகள்',
      deleted_accounts: 'நீக்கிய கணக்குகள்',
      unverified_accounts: 'நீக்கிய சரிபார்க்காத பதிவுகள்',
      notifications: 'நீக்கிய பழைய அறிவிப்புகள்',
    },
    jobs: {
      'orders.expire_stale': ['ஆர்டர் காலாவதி', 'பழைய நிலுவை ஆர்டர்களை ரத்து செய்கிறது.'],
      'alerts.expiring_orders': ['காலாவதியாகும் ஆர்டர்கள்', 'ஆர்டர் காலாவதியாக உள்ளதை எச்சரிக்கிறது.'],
      'accounts.cleanup': ['சுத்தம் செய்தல்', 'உரிய கணக்குகளையும் பழைய பதிவுகளையும் நீக்குகிறது.'],
      'alerts.weather': ['வானிலை எச்சரிக்கைகள்', 'வானிலை பற்றி விவசாயிகளை எச்சரிக்கிறது.'],
      'alerts.storm': ['கனமழை எச்சரிக்கைகள்', 'சில மணி நேரத்தில் வரும் கனமழையை எச்சரிக்கிறது.'],
      'alerts.task_reminders': ['பணி நினைவூட்டல்கள்', 'நாளைய பணிகளை விவசாயிகளுக்கு மின்னஞ்சல் செய்கிறது.'],
      'alerts.trader_digest': ['வணிகர் சுருக்கம்', 'புதிய பட்டியல்களை வணிகர்களுக்குத் தெரிவிக்கிறது.'],
    },
  },
};

export default function AdminJobs() {
  const { lang } = useApp();
  const t = T[lang] || T.en;
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);

  const load = () => {
    setFailed(false);
    fetchJobs()
      .then(setData)
      .catch(() => setFailed(true));
  };
  useEffect(() => {
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useLiveEvents(['job.finished'], load);

  if (failed) return <ErrorState title={t.failedLoad} onRetry={load} />;
  if (!data) return <SkeletonTable rows={7} cols={4} />;

  return (
    <div className="adm-jobs">
      <h1 className="adm-jobs__title">{t.title}</h1>
      <p className="adm-jobs__sub">{t.sub}</p>
      <p
        className={`adm-jobs__worker adm-jobs__worker--${data.worker_running ? 'on' : 'off'}`}
        role="status"
      >
        {data.worker_running ? t.workerOn : t.workerOff(data.quiet_minutes)}
      </p>
      <div className="adm-jobs__card fx-card">
        <table className="adm-jobs__table">
          <thead>
            <tr>
              <th scope="col">{t.colJob}</th>
              <th scope="col">{t.colLast}</th>
              <th scope="col">{t.colResult}</th>
              <th scope="col">{t.colNext}</th>
            </tr>
          </thead>
          <tbody>
            {data.jobs.map((job) => {
              const [name, about] = t.jobs[job.name] || [job.name, ''];
              return (
                <tr key={job.name}>
                  <th scope="row">
                    <span className="adm-jobs__name">{name}</span>
                    <span className="adm-jobs__about">{about}</span>
                  </th>
                  <td data-label={t.colLast}>
                    {job.last_started ? formatDateTime(job.last_started) : '—'}
                  </td>
                  <td data-label={t.colResult}>
                    <span className={`adm-jobs__badge adm-jobs__badge--${job.status}`}>
                      {t.status[job.status]}
                    </span>
                    {Object.entries(job.counts || {}).map(([key, value]) => (
                      <span key={key} className="adm-jobs__count">
                        {t.counts[key] || key}: {value}
                      </span>
                    ))}
                    {job.error && <code className="adm-jobs__count">{job.error}</code>}
                  </td>
                  <td data-label={t.colNext}>{formatDateTime(job.next_run)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
