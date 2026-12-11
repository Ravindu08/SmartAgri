import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { adminRequest } from '../../services/api';
import { useApp } from '../../context/AppContext';
import { parseImport } from '../../utils/csv';

const T = {
  en: {
    title: 'Import Users from CSV',
    instructions:
      'Upload a CSV file with columns: name, email (one user per row, first row is header).',
    sampleRow: 'Example: Kamal Perera, kamal@example.com',
    chooseFile: 'Choose CSV File',
    noFile: 'No file selected',
    preview: 'Preview',
    rows: 'rows',
    more: (n) => `…and ${n} more`,
    defaultPassword: 'Default Password',
    passwordHint:
      'All imported accounts start with this password. Each user must choose a new one at first login.',
    importBtn: (n) => `Import ${n} Users`,
    importing: 'Importing…',
    back: '← Back to Users',
    resultCreated: 'Created',
    resultSkipped: 'Skipped (already exist)',
    resultErrors: 'Errors',
    colName: 'Name',
    colEmail: 'Email',
    rejected: (lines) =>
      `Not imported, because a name or email is missing or invalid. ${lines.length > 1 ? 'Lines' : 'Line'}: ${lines.join(', ')}`,
    errNoFile: 'Please select a CSV file.',
    errNoPassword: 'Please enter a default password (min 8 characters).',
    errNoRows: 'No valid rows found in the CSV file.',
  },
  si: {
    title: 'CSV ගොනුවෙන් පරිශීලකයන් ආයාත කරන්න',
    instructions: 'name, email තීරු සහිත CSV ගොනුවක් උඩුගත කරන්න (පළමු පේළිය header).',
    sampleRow: 'උදාහරණ: කමල් පෙරේරා, kamal@example.com',
    chooseFile: 'CSV ගොනුව තෝරන්න',
    noFile: 'ගොනුවක් තෝරා නැත',
    preview: 'පෙරදසුන',
    rows: 'පේළි',
    more: (n) => `…තවත් ${n} ක්`,
    defaultPassword: 'පෙරනිමි මුරපදය',
    passwordHint:
      'ආයාත කළ සියලු ගිණුම් මෙම මුරපදය භාවිතා කරනු ඇත. සෑම පරිශීලකයෙකුම පළමු පිවිසුමේදී නව මුරපදයක් තෝරාගත යුතුය.',
    importBtn: (n) => `පරිශීලකයන් ${n} ආයාත කරන්න`,
    importing: 'ආයාත කරමින්…',
    back: '← පරිශීලකයන් වෙත ආපසු',
    resultCreated: 'සාදන ලද',
    resultSkipped: 'මඟහරින ලද (දැනටමත් ඇත)',
    resultErrors: 'දෝෂ',
    colName: 'නම',
    colEmail: 'ඊමේල්',
    rejected: (lines) =>
      `නම හෝ ඊමේල් නොමැති හෝ වැරදි නිසා ආයාත නොකෙරේ. ${lines.length > 1 ? 'පේළි' : 'පේළිය'}: ${lines.join(', ')}`,
    errNoFile: 'CSV ගොනුවක් තෝරන්න.',
    errNoPassword: 'පෙරනිමි මුරපදයක් ඇතුළු කරන්න (අවම අකුරු 8).',
    errNoRows: 'CSV ගොනුවේ වලංගු පේළි හමු නොවීය.',
  },
  ta: {
    title: 'CSV இலிருந்து பயனர்களை இறக்குமதி செய்யவும்',
    instructions: 'name, email நெடுவரிசைகளுடன் CSV கோப்பை பதிவேற்றவும் (முதல் வரிசை header).',
    sampleRow: 'உதாரணம்: கமல் பெரேரா, kamal@example.com',
    chooseFile: 'CSV கோப்பை தேர்ந்தெடுக்கவும்',
    noFile: 'கோப்பு தேர்ந்தெடுக்கப்படவில்லை',
    preview: 'முன்னோட்டம்',
    rows: 'வரிசைகள்',
    more: (n) => `…மேலும் ${n}`,
    defaultPassword: 'இயல்புநிலை கடவுச்சொல்',
    passwordHint:
      'இறக்குமதி செய்யப்பட்ட அனைத்துக் கணக்குகளும் இந்தக் கடவுச்சொல்லைப் பயன்படுத்தும். ஒவ்வொரு பயனரும் முதல் உள்நுழைவில் புதிய கடவுச்சொல்லைத் தேர்ந்தெடுக்க வேண்டும்.', // allow-secret
    importBtn: (n) => `${n} பயனர்களை இறக்குமதி செய்யவும்`,
    importing: 'இறக்குமதி செய்கிறது…',
    back: '← பயனர்களுக்குத் திரும்பு',
    resultCreated: 'உருவாக்கப்பட்டது',
    resultSkipped: 'தவிர்க்கப்பட்டது (ஏற்கனவே உள்ளது)',
    resultErrors: 'பிழைகள்',
    colName: 'பெயர்',
    colEmail: 'மின்னஞ்சல்',
    rejected: (lines) =>
      `பெயர் அல்லது மின்னஞ்சல் இல்லாததால் அல்லது தவறானதால் இறக்குமதி செய்யப்படாது. ${lines.length > 1 ? 'வரிசைகள்' : 'வரிசை'}: ${lines.join(', ')}`,
    errNoFile: 'CSV கோப்பை தேர்ந்தெடுக்கவும்.',
    errNoPassword: 'இயல்புநிலை கடவுச்சொல் உள்ளிடவும் (குறைந்தது 8 எழுத்துகள்).',
    errNoRows: 'CSV கோப்பில் செல்லுபடியான வரிசைகள் இல்லை.',
  },
};

function toUser([full_name, email]) {
  return full_name && email?.includes('@') ? { full_name, email } : null;
}

const card = {
  background: 'var(--card)',
  borderRadius: '14px',
  border: '1px solid var(--border)',
  padding: '24px',
  marginBottom: '20px',
};

export default function AdminUserImport() {
  const { lang } = useApp();
  const t = T[lang] || T.en;
  const navigate = useNavigate();
  const fileRef = useRef(null);

  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState([]);
  const [rejected, setRejected] = useState([]);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState(null);

  const handleFile = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setFileName(file.name);
    setResult(null);
    setError('');
    const reader = new FileReader();
    reader.onload = (ev) => {
      const { records, rejected } = parseImport(ev.target.result, toUser);
      setRows(records);
      setRejected(rejected);
      if (records.length === 0) setError(t.errNoRows);
    };
    reader.readAsText(file);
  };

  const handleImport = async () => {
    if (!fileName) {
      setError(t.errNoFile);
      return;
    }
    if (rows.length === 0) {
      setError(t.errNoRows);
      return;
    }
    if (password.length < 8) {
      setError(t.errNoPassword);
      return;
    }
    setError('');
    setImporting(true);
    try {
      const res = await adminRequest('/users/bulk', {
        method: 'POST',
        body: JSON.stringify({ users: rows, default_password: password, role: 'Land Owner' }),
      });
      setResult(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="adm-import">
      <button
        onClick={() => navigate('/admin/users')}
        type="button"
        style={{
          background: 'none',
          border: 'none',
          color: 'var(--muted)',
          cursor: 'pointer',
          fontSize: '15px',
          marginBottom: '16px',
          padding: 0,
        }}
      >
        {t.back}
      </button>
      <h1 style={{ margin: '0 0 24px', fontSize: '24px', color: 'var(--text)' }}>{t.title}</h1>

      {/* Instructions */}
      <div className="fx-card" style={card}>
        <p style={{ margin: '0 0 6px', fontSize: '16px', color: 'var(--text)' }}>
          {t.instructions}
        </p>
        <p style={{ margin: 0, fontSize: '15px', color: 'var(--muted)', fontFamily: 'monospace' }}>
          {t.sampleRow}
        </p>
      </div>

      {/* File picker */}
      <div className="fx-card" style={card}>
        <input
          ref={fileRef}
          type="file"
          accept=".csv"
          style={{ display: 'none' }}
          onChange={handleFile}
        />
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => fileRef.current.click()}
            style={{
              padding: '9px 18px',
              borderRadius: '8px',
              border: '1px solid var(--border)',
              background: 'var(--bg)',
              color: 'var(--text)',
              fontSize: '15px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            📂 {t.chooseFile}
          </button>
          <span style={{ fontSize: '15px', color: fileName ? 'var(--text)' : 'var(--muted)' }}>
            {fileName || t.noFile}
          </span>
          {rows.length > 0 && (
            <span
              style={{
                fontSize: '14px',
                color: 'var(--ink-green)',
                fontWeight: 600,
                marginLeft: 'auto',
              }}
            >
              ✓ {rows.length} {t.rows}
            </span>
          )}
        </div>
      </div>

      {rejected.length > 0 && (
        <div role="alert" className="adm-import-rejected">
          ⚠️ {t.rejected(rejected)}
        </div>
      )}

      {/* Preview table */}
      {rows.length > 0 && (
        <div className="adm-import__preview" style={{ ...card, padding: 0, overflow: 'hidden' }}>
          <div
            style={{
              padding: '14px 18px',
              borderBottom: '1px solid var(--border)',
              fontWeight: 600,
              fontSize: '15px',
              color: 'var(--text)',
            }}
          >
            {t.preview} ({rows.length} {t.rows})
          </div>
          <div style={{ maxHeight: '240px', overflowY: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--bg)' }}>
                  {[t.colName, t.colEmail].map((h) => (
                    <th
                      key={h}
                      style={{
                        padding: '10px 16px',
                        textAlign: 'left',
                        fontSize: '12.5px',
                        fontWeight: 600,
                        color: 'var(--muted)',
                        textTransform: 'uppercase',
                      }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 50).map((r, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '10px 16px', fontSize: '15px', color: 'var(--text)' }}>
                      {r.full_name}
                    </td>
                    <td style={{ padding: '10px 16px', fontSize: '15px', color: 'var(--muted)' }}>
                      {r.email}
                    </td>
                  </tr>
                ))}
                {rows.length > 50 && (
                  <tr>
                    <td
                      colSpan={2}
                      style={{
                        padding: '10px 16px',
                        fontSize: '14px',
                        color: 'var(--muted)',
                        textAlign: 'center',
                      }}
                    >
                      {t.more(rows.length - 50)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Password + submit */}
      <div className="fx-card" style={card}>
        <label
          style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '16px' }}
        >
          <span style={{ fontSize: '15px', fontWeight: 600, color: 'var(--muted)' }}>
            {t.defaultPassword}
          </span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={8}
            style={{
              padding: '10px 12px',
              borderRadius: '8px',
              border: '1px solid var(--border)',
              background: 'var(--input-bg)',
              color: 'var(--text)',
              fontSize: '16px',
            }}
          />
          <span style={{ fontSize: '14px', color: 'var(--muted)' }}>{t.passwordHint}</span>
        </label>

        {error && (
          <div
            style={{
              color: 'var(--ink-red)',
              fontSize: '15px',
              padding: '8px 12px',
              background: '#e5393512',
              borderRadius: '8px',
              marginBottom: '12px',
            }}
          >
            ⚠️ {error}
          </div>
        )}

        <button
          type="button"
          onClick={handleImport}
          disabled={importing || rows.length === 0}
          style={{
            padding: '10px 24px',
            borderRadius: '8px',
            border: 'none',
            background: '#7c3aed',
            color: '#fff',
            fontWeight: 600,
            fontSize: '16px',
            cursor: 'pointer',
            opacity: importing || rows.length === 0 ? 0.6 : 1,
          }}
        >
          {importing ? t.importing : t.importBtn(rows.length)}
        </button>
      </div>

      {/* Result */}
      {result && (
        <div
          className="adm-import__result"
          style={{ ...card, borderColor: '#2d6a4f44', background: '#2d6a4f0a' }}
        >
          <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: '28px', fontWeight: 700, color: 'var(--ink-green)' }}>
                {result.created}
              </div>
              <div style={{ fontSize: '14px', color: 'var(--muted)' }}>{t.resultCreated}</div>
            </div>
            <div>
              <div style={{ fontSize: '28px', fontWeight: 700, color: 'var(--ink-amber)' }}>
                {result.skipped}
              </div>
              <div style={{ fontSize: '14px', color: 'var(--muted)' }}>{t.resultSkipped}</div>
            </div>
            <div>
              <div style={{ fontSize: '28px', fontWeight: 700, color: 'var(--ink-red)' }}>
                {result.errors?.length || 0}
              </div>
              <div style={{ fontSize: '14px', color: 'var(--muted)' }}>{t.resultErrors}</div>
            </div>
          </div>
          {result.errors?.length > 0 && (
            <div style={{ marginTop: '12px', fontSize: '14px', color: 'var(--ink-red)' }}>
              {result.errors.map((e, i) => (
                <div key={i}>
                  {e.email}: {e.error}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
