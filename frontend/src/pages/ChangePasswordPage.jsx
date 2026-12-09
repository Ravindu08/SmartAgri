// First login of an imported account: swap the shared password for your own.
import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { Eye, EyeOff } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { changePassword, clearAuthSession, getAuthSession, saveAuthSession } from '../services/api';
import { passwordToggleLabel } from '../utils/labels';

const T = {
  en: {
    panelTitle: 'Choose your own password',
    panelCopy:
      'An administrator created this account with a temporary password. Choose a new one to continue.',
    formTitle: 'New Password',
    currentLabel: 'Temporary Password',
    currentPlaceholder: 'The password you were given',
    passLabel: 'New Password',
    passPlaceholder: 'At least 8 characters',
    confirmLabel: 'Confirm Password',
    confirmPlaceholder: 'Repeat your new password',
    errMatch: 'Passwords do not match.',
    errShort: 'Password must be at least 8 characters.',
    errCurrent: 'The temporary password is not correct.',
    errSame: 'The new password must be different from the temporary one.',
    errFailed: 'Could not change the password. Please try again.',
    btnSave: 'Save and continue',
    btnLoading: 'Saving…',
    logout: 'Log out',
  },
  si: {
    panelTitle: 'ඔබේම මුරපදයක් තෝරන්න',
    panelCopy: 'පරිපාලකයෙකු තාවකාලික මුරපදයක් සමඟ මෙම ගිණුම සෑදුවේය. ඉදිරියට යාමට නව මුරපදයක් තෝරන්න.',
    formTitle: 'නව මුරපදය',
    currentLabel: 'තාවකාලික මුරපදය',
    currentPlaceholder: 'ඔබට දුන් මුරපදය',
    passLabel: 'නව මුරපදය',
    passPlaceholder: 'අවම 8 අකුරු',
    confirmLabel: 'මුරපදය තහවුරු කරන්න',
    confirmPlaceholder: 'නව මුරපදය නැවත ඇතුළත් කරන්න',
    errMatch: 'මුරපද ගැළපෙන්නේ නැත.',
    errShort: 'මුරපදය අවම 8 අකුරු විය යුතුය.',
    errCurrent: 'තාවකාලික මුරපදය වැරදිය.',
    errSame: 'නව මුරපදය තාවකාලික මුරපදයට වඩා වෙනස් විය යුතුය.',
    errFailed: 'මුරපදය වෙනස් කළ නොහැකි විය. නැවත උත්සාහ කරන්න.',
    btnSave: 'සුරැකා ඉදිරියට යන්න',
    btnLoading: 'සුරකිමින්…',
    logout: 'පිටවන්න',
  },
  ta: {
    panelTitle: 'உங்கள் சொந்தக் கடவுச்சொல்லைத் தேர்ந்தெடுங்கள்',
    panelCopy:
      'நிர்வாகி தற்காலிகக் கடவுச்சொல்லுடன் இந்தக் கணக்கை உருவாக்கினார். தொடர, புதிய ஒன்றைத் தேர்ந்தெடுங்கள்.',
    formTitle: 'புதிய கடவுச்சொல்',
    currentLabel: 'தற்காலிகக் கடவுச்சொல்',
    currentPlaceholder: 'உங்களுக்குத் தரப்பட்ட கடவுச்சொல்',
    passLabel: 'புதிய கடவுச்சொல்',
    passPlaceholder: 'குறைந்தது 8 எழுத்துகள்', // allow-secret
    confirmLabel: 'கடவுச்சொல்லை உறுதிப்படுத்துங்கள்',
    confirmPlaceholder: 'புதிய கடவுச்சொல்லை மீண்டும் உள்ளிடுங்கள்',
    errMatch: 'கடவுச்சொற்கள் பொருந்தவில்லை.',
    errShort: 'கடவுச்சொல் குறைந்தது 8 எழுத்துகள் இருக்க வேண்டும்.',
    errCurrent: 'தற்காலிகக் கடவுச்சொல் தவறானது.',
    errSame: 'புதிய கடவுச்சொல் தற்காலிகமானதிலிருந்து வேறுபட வேண்டும்.',
    errFailed: 'கடவுச்சொல்லை மாற்ற முடியவில்லை. மீண்டும் முயற்சிக்கவும்.',
    btnSave: 'சேமித்துத் தொடரவும்',
    btnLoading: 'சேமிக்கிறது…',
    logout: 'வெளியேறவும்',
  },
};

const HOMES = {
  Admin: '/admin/dashboard',
  'Land Owner': '/landowner/dashboard',
  Trader: '/trader/dashboard',
};

function homeFor(user) {
  if (user.role !== 'Admin' && user.roles?.length > 1) return '/role-select';
  return HOMES[user.role] || '/marketplace';
}

function PasswordField({ name, label, placeholder, value, onChange, autoComplete, lang }) {
  const [show, setShow] = useState(false);
  return (
    <label className="auth-field">
      <span>{label}</span>
      <div className="auth-field__input-wrap">
        <span className="auth-field__icon">🔒</span>
        <input
          type={show ? 'text' : 'password'}
          name={name}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required
          style={{ paddingRight: '42px' }}
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          tabIndex={-1}
          aria-label={passwordToggleLabel(show, lang)}
          style={{
            position: 'absolute',
            right: '12px',
            top: '50%',
            transform: 'translateY(-50%)',
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            padding: '4px',
            color: 'var(--muted)',
            display: 'flex',
            alignItems: 'center',
          }}
        >
          {show ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    </label>
  );
}

export default function ChangePasswordPage() {
  const navigate = useNavigate();
  const { lang } = useApp();
  const t = T[lang] || T.en;
  const { token, user } = getAuthSession();

  const [form, setForm] = useState({ current: '', password: '', confirm: '' });
  const [saving, setSaving] = useState(false);
  // A key of T, so the message follows a change of language.
  const [error, setError] = useState('');

  if (!token || !user) return <Navigate to="/login" replace />;
  // Nothing forced: the ordinary change lives in Settings.
  if (!user.must_change_password) return <Navigate to={homeFor(user)} replace />;

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value }));
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.password.length < 8) {
      setError('errShort');
      return;
    }
    if (form.password !== form.confirm) {
      setError('errMatch');
      return;
    }
    setSaving(true);
    try {
      const { access_token, refresh_token, token_type, ...updated } = await changePassword({
        current_password: form.current,
        new_password: form.password,
      });
      saveAuthSession({ access_token, refresh_token, user: updated });
      navigate(homeFor(updated), { replace: true });
    } catch (err) {
      setError(
        /current password/i.test(err.message)
          ? 'errCurrent'
          : /different/i.test(err.message)
            ? 'errSame'
            : 'errFailed',
      );
      setSaving(false);
    }
  };

  const handleLogout = () => {
    clearAuthSession();
    navigate('/login', { replace: true });
  };

  const field = { lang, onChange: handleChange };

  return (
    <main className="auth-page">
      <div className="auth-split">
        <div className="auth-split__left">
          <Link className="auth-logo" to="/help">
            <span>🌿</span> <strong>Smart</strong>Agri
          </Link>
          <div className="auth-split__illustration">
            <div style={{ fontSize: '80px', marginTop: '32px' }}>🔐</div>
          </div>
          <h1 className="auth-split__title">{t.panelTitle}</h1>
          <p className="auth-split__copy">{t.panelCopy}</p>
        </div>

        <div className="auth-split__right">
          <h2 className="auth-form-title">{t.formTitle}</h2>
          <form className="auth-form-new" onSubmit={handleSubmit}>
            <PasswordField
              {...field}
              name="current"
              value={form.current}
              label={t.currentLabel}
              placeholder={t.currentPlaceholder}
              autoComplete="current-password"
            />
            <PasswordField
              {...field}
              name="password"
              value={form.password}
              label={t.passLabel}
              placeholder={t.passPlaceholder}
              autoComplete="new-password"
            />
            <PasswordField
              {...field}
              name="confirm"
              value={form.confirm}
              label={t.confirmLabel}
              placeholder={t.confirmPlaceholder}
              autoComplete="new-password"
            />
            {error && (
              <div className="auth-error" role="alert">
                ⚠️ {t[error]}
              </div>
            )}
            <button className="auth-submit-btn" type="submit" disabled={saving}>
              {saving ? t.btnLoading : t.btnSave}
            </button>
            <div className="auth-links-row">
              <button
                type="button"
                onClick={handleLogout}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--muted)',
                  cursor: 'pointer',
                  fontSize: 'inherit',
                  textDecoration: 'underline',
                }}
              >
                {t.logout}
              </button>
            </div>
          </form>
        </div>
      </div>
    </main>
  );
}
