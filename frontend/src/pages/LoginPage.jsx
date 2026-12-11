import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import {
  loginUser,
  loginWithCode,
  isMfaChallenge,
  saveAuthSession,
  resendVerificationEmail,
} from '../services/api';
import { useApp } from '../context/AppContext';
import { passwordToggleLabel } from '../utils/labels';

const LOGIN_T = {
  en: {
    panelTitle: 'Welcome Back!',
    panelCopy: 'Login to your SmartAgri account and continue your journey towards smarter farming.',
    whoLabel: 'Who can register?',
    whoRoles: 'Traders and Land Owners can create an account.',
    formTitle: 'Login to SmartAgri',
    emailLabel: 'Email Address',
    emailPlaceholder: 'you@example.com',
    passLabel: 'Password',
    passPlaceholder: 'Your password',
    forgotPassword: 'Forgot password?',
    btnLogin: 'Login →',
    btnLoading: 'Signing in...',
    noAccount: "Don't have an account?",
    register: 'Register',
    backHome: 'Back to Home',
    errLoginFailed: 'Incorrect email or password',
    errSuspended: 'Your account has been suspended. Please contact support.',
    errTooMany: 'Too many attempts. Please wait a minute and try again.',
    errNetwork: 'Could not reach the server. Check your connection and try again.',
    registeredOk: 'Account created. You can log in now.',
    errNotVerified: 'Please verify your email before logging in. Check your inbox.',
    resendVerification: 'Resend verification email',
    codeTitle: 'Enter your code',
    codeHelp:
      'Open your authenticator app and enter the 6-digit code for SmartAgri. Lost your phone? Enter a recovery code instead.',
    codeLabel: 'Code',
    codePlaceholder: '123456 or a recovery code',
    codeBtn: 'Verify',
    codeBack: 'Back',
    errCode: 'That code did not work. Check it and try again.',
    resendOk: 'Verification email resent!',
  },
  si: {
    panelTitle: 'නැවත සාදරයෙන් පිළිගනිමු!',
    panelCopy: 'SmartAgri ගිණුමට පිවිසී ස්මාර්ට් ගොවිතැන සඳහා ඔබේ ගමන දිගටම කරගෙන යන්න.',
    whoLabel: 'ලියාපදිංචි විය හැකි අය?',
    whoRoles: 'වෙළෙන්දන්ට සහ ඉඩම් හිමිකරුවන්ට ගිණුමක් සාදාගත හැකිය.',
    formTitle: 'SmartAgri ට පිවිසෙන්න',
    emailLabel: 'ඊමේල් ලිපිනය',
    emailPlaceholder: 'you@example.com',
    passLabel: 'මුරපදය',
    passPlaceholder: 'ඔබේ මුරපදය',
    forgotPassword: 'මුරපදය අමතකද?',
    btnLogin: 'පිවිසෙන්න →',
    btnLoading: 'පිවිසෙමින්...',
    noAccount: 'ගිණුමක් නොමැතිද?',
    register: 'ලියාපදිංචි වන්න',
    backHome: 'මුල් පිටුවට ආපසු',
    errLoginFailed: 'ඊමේල් ලිපිනය හෝ මුරපදය වැරදිය',
    errSuspended: 'ඔබගේ ගිණුම අත්හිටුවා ඇත. කරුණාකර සහාය අමතන්න.',
    errTooMany: 'උත්සාහයන් වැඩියි. විනාඩියක් රැඳී නැවත උත්සාහ කරන්න.',
    errNetwork: 'සේවාදායකයට සම්බන්ධ විය නොහැක. ඔබගේ සම්බන්ධතාව පරීක්ෂා කර නැවත උත්සාහ කරන්න.',
    registeredOk: 'ගිණුම සාදන ලදී. දැන් ඔබට පිවිසිය හැක.',
    errNotVerified: 'පිවිසීමට පෙර ඔබේ ඊමේල් ලිපිනය සත්‍යාපනය කරන්න. ඔබේ එන ලිපි පරීක්ෂා කරන්න.',
    resendVerification: 'සත්‍යාපන ඊමේල් නැවත යවන්න',
    codeTitle: 'ඔබගේ කේතය ඇතුළත් කරන්න',
    codeHelp:
      'ඔබගේ සත්‍යාපක යෙදුම විවෘත කර SmartAgri සඳහා ඉලක්කම් 6ක කේතය ඇතුළත් කරන්න. දුරකථනය නැතිවුණාද? ඒ වෙනුවට ප්‍රතිසාධන කේතයක් ඇතුළත් කරන්න.',
    codeLabel: 'කේතය',
    codePlaceholder: '123456 හෝ ප්‍රතිසාධන කේතයක්',
    codeBtn: 'තහවුරු කරන්න',
    codeBack: 'ආපසු',
    errCode: 'එම කේතය වැඩ කළේ නැත. පරීක්ෂා කර නැවත උත්සාහ කරන්න.',
    resendOk: 'සත්‍යාපන ඊමේල් නැවත යැව්වා!',
  },
  ta: {
    panelTitle: 'மீண்டும் வரவேற்கிறோம்!',
    panelCopy: 'உங்கள் SmartAgri கணக்கில் உள்நுழைந்து சிறந்த விவசாயத்தை நோக்கிய பயணத்தைத் தொடருங்கள்.',
    whoLabel: 'யார் பதிவு செய்யலாம்?',
    whoRoles: 'வணிகர்கள் மற்றும் நில உரிமையாளர்கள் கணக்கை உருவாக்கலாம்.',
    formTitle: 'SmartAgri இல் உள்நுழையுங்கள்',
    emailLabel: 'மின்னஞ்சல் முகவரி',
    emailPlaceholder: 'you@example.com',
    passLabel: 'கடவுச்சொல்',
    passPlaceholder: 'உங்கள் கடவுச்சொல்',
    forgotPassword: 'கடவுச்சொல் மறந்துவிட்டதா?',
    btnLogin: 'உள்நுழை →',
    btnLoading: 'உள்நுழைகிறது...',
    noAccount: 'கணக்கு இல்லையா?',
    register: 'பதிவு செய்க',
    backHome: 'முகப்பு பக்கத்திற்கு',
    errLoginFailed: 'மின்னஞ்சல் முகவரி அல்லது கடவுச்சொல் தவறானது',
    errSuspended: 'உங்கள் கணக்கு இடைநிறுத்தப்பட்டுள்ளது. ஆதரவைத் தொடர்பு கொள்ளவும்.',
    errTooMany: 'அதிக முயற்சிகள். ஒரு நிமிடம் காத்திருந்து மீண்டும் முயற்சிக்கவும்.',
    errNetwork: 'சேவையகத்தை அணுக முடியவில்லை. இணைப்பைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.',
    registeredOk: 'கணக்கு உருவாக்கப்பட்டது. இப்போது உள்நுழையலாம்.',
    errNotVerified: 'உள்நுழைவதற்கு முன் உங்கள் மின்னஞ்சலைச் சரிபாருங்கள். உங்கள் உள்வரும் பெட்டியைப் பாருங்கள்.',
    resendVerification: 'சரிபார்ப்பு மின்னஞ்சலை மீண்டும் அனுப்பு',
    codeTitle: 'உங்கள் குறியீட்டை உள்ளிடவும்',
    codeHelp:
      'உங்கள் அங்கீகரிப்புச் செயலியைத் திறந்து SmartAgri-க்கான 6 இலக்கக் குறியீட்டை உள்ளிடவும். கைபேசி தொலைந்துவிட்டதா? அதற்குப் பதிலாக மீட்புக் குறியீட்டை உள்ளிடவும்.',
    codeLabel: 'குறியீடு',
    codePlaceholder: '123456 அல்லது மீட்புக் குறியீடு',
    codeBtn: 'சரிபார்க்கவும்',
    codeBack: 'பின்செல்லவும்',
    errCode: 'அந்தக் குறியீடு செல்லுபடியாகவில்லை. சரிபார்த்து மீண்டும் முயலவும்.',
    resendOk: 'சரிபார்ப்பு மின்னஞ்சல் மீண்டும் அனுப்பப்பட்டது!',
  },
};

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { lang } = useApp();
  const t = LOGIN_T[lang] || LOGIN_T.en;
  // Arriving from a finished registration: confirm it and carry the e-mail over.
  const justRegistered = Boolean(location.state?.registered);
  const [formData, setFormData] = useState({ email: location.state?.email || '', password: '' });
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [isNotVerified, setIsNotVerified] = useState(false);
  const [resendStatus, setResendStatus] = useState('idle'); // idle | sending | ok
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Set when the password was right but the account also needs an authenticator code.
  const [mfaToken, setMfaToken] = useState('');
  const [code, setCode] = useState('');

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((current) => ({ ...current, [name]: value }));
    setIsNotVerified(false);
    setError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setIsNotVerified(false);
    setIsSubmitting(true);

    try {
      const response = await loginUser(formData);
      if (isMfaChallenge(response)) {
        setMfaToken(response.mfa_token);
        return;
      }
      saveAuthSession(response);
      navigate(response.redirect_to, { replace: true });
    } catch (err) {
      const msg = err.message || '';
      if (msg === 'EMAIL_NOT_VERIFIED') {
        setIsNotVerified(true);
      } else if (/suspended/i.test(msg)) {
        setError(t.errSuspended);
      } else if (/rate limit|too many/i.test(msg)) {
        setError(t.errTooMany);
      } else if (err instanceof TypeError) {
        // fetch() throws a TypeError when the server cannot be reached at all
        setError(t.errNetwork);
      } else {
        setError(t.errLoginFailed);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCodeSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setIsSubmitting(true);
    try {
      const response = await loginWithCode(mfaToken, code.trim());
      saveAuthSession(response);
      navigate(response.redirect_to, { replace: true });
    } catch (err) {
      if (/rate limit|too many/i.test(err.message || '')) setError(t.errTooMany);
      else if (err instanceof TypeError) setError(t.errNetwork);
      else setError(t.errCode);
    } finally {
      setIsSubmitting(false);
    }
  };

  const backToPassword = () => {
    setMfaToken('');
    setCode('');
    setError('');
  };

  const handleResend = async () => {
    if (!formData.email || resendStatus === 'sending') return;
    setResendStatus('sending');
    try {
      await resendVerificationEmail(formData.email);
      setResendStatus('ok');
    } catch {
      setResendStatus('idle');
    }
  };

  return (
    <main className="auth-page">
      <div className="auth-split">
        {/* Left panel */}
        <div className="auth-split__left">
          <Link className="auth-logo" to="/">
            <span>🌿</span> <strong>Smart</strong>Agri
          </Link>
          <div className="auth-split__illustration">
            <svg
              viewBox="0 0 160 160"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              style={{ width: '140px', height: '140px' }}
            >
              <circle
                cx="80"
                cy="80"
                r="72"
                fill="rgba(255,255,255,0.08)"
                stroke="rgba(255,255,255,0.15)"
                strokeWidth="1.5"
              />
              <circle cx="110" cy="38" r="14" fill="#FBC02D" opacity="0.9" />
              <ellipse cx="80" cy="130" rx="54" ry="10" fill="rgba(255,255,255,0.12)" />
              <line
                x1="80"
                y1="128"
                x2="80"
                y2="60"
                stroke="#86efac"
                strokeWidth="3"
                strokeLinecap="round"
              />
              <ellipse cx="80" cy="52" rx="6" ry="12" fill="#FBC02D" opacity="0.95" />
              <ellipse
                cx="73"
                cy="58"
                rx="5"
                ry="10"
                fill="#FBC02D"
                opacity="0.85"
                transform="rotate(-20 73 58)"
              />
              <ellipse
                cx="87"
                cy="58"
                rx="5"
                ry="10"
                fill="#FBC02D"
                opacity="0.85"
                transform="rotate(20 87 58)"
              />
              <ellipse
                cx="68"
                cy="67"
                rx="4"
                ry="8"
                fill="#FBC02D"
                opacity="0.7"
                transform="rotate(-30 68 67)"
              />
              <ellipse
                cx="92"
                cy="67"
                rx="4"
                ry="8"
                fill="#FBC02D"
                opacity="0.7"
                transform="rotate(30 92 67)"
              />
              <path
                d="M80 100 Q60 88 55 72"
                stroke="#86efac"
                strokeWidth="2.5"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M80 90 Q100 78 105 62"
                stroke="#86efac"
                strokeWidth="2.5"
                strokeLinecap="round"
                fill="none"
              />
              <line
                x1="52"
                y1="128"
                x2="108"
                y2="128"
                stroke="rgba(255,255,255,0.25)"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <line
                x1="60"
                y1="133"
                x2="100"
                y2="133"
                stroke="rgba(255,255,255,0.15)"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <h1 className="auth-split__title">{t.panelTitle}</h1>
          <p className="auth-split__copy">{t.panelCopy}</p>
          <div className="auth-who-can">
            <span className="auth-who-can__icon">👥</span>
            <div>
              <div className="auth-who-can__label">{t.whoLabel}</div>
              <div className="auth-who-can__roles">{t.whoRoles}</div>
            </div>
          </div>
        </div>

        {/* Right panel - form */}
        <div className="auth-split__right">
          {mfaToken && (
            <>
              <h2 className="auth-form-title">{t.codeTitle}</h2>
              <form className="auth-form-new" onSubmit={handleCodeSubmit}>
                <p className="auth-code-help">{t.codeHelp}</p>
                <label className="auth-field">
                  <span>{t.codeLabel}</span>
                  <div className="auth-field__input-wrap">
                    <span className="auth-field__icon">🔑</span>
                    <input
                      type="text"
                      name="code"
                      value={code}
                      onChange={(e) => {
                        setCode(e.target.value);
                        setError('');
                      }}
                      placeholder={t.codePlaceholder}
                      inputMode="text"
                      autoComplete="one-time-code"
                      autoFocus
                      required
                    />
                  </div>
                </label>
                {error && <div className="auth-error">⚠️ {error}</div>}
                <button className="auth-submit-btn" type="submit" disabled={isSubmitting}>
                  {isSubmitting ? t.btnLoading : t.codeBtn}
                </button>
                <div className="auth-links-row">
                  <button type="button" className="auth-link-button" onClick={backToPassword}>
                    {t.codeBack}
                  </button>
                </div>
              </form>
            </>
          )}
          {!mfaToken && <h2 className="auth-form-title">{t.formTitle}</h2>}
          <form className="auth-form-new" onSubmit={handleSubmit} hidden={Boolean(mfaToken)}>
            <label className="auth-field">
              <span>{t.emailLabel}</span>
              <div className="auth-field__input-wrap">
                <span className="auth-field__icon">📧</span>
                <input
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder={t.emailPlaceholder}
                  required
                />
              </div>
            </label>
            <label className="auth-field">
              <div
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              >
                <span>{t.passLabel}</span>
                <Link
                  to="/forgot-password"
                  style={{ fontSize: '14px', color: 'var(--green-primary)', fontWeight: 500 }}
                >
                  {t.forgotPassword}
                </Link>
              </div>
              <div className="auth-field__input-wrap">
                <span className="auth-field__icon">🔒</span>
                <input
                  type={showPw ? 'text' : 'password'}
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder={t.passPlaceholder}
                  required
                  style={{ paddingRight: '42px' }}
                />
                <button
                  type="button"
                  onClick={() => setShowPw((p) => !p)}
                  tabIndex={-1}
                  aria-label={passwordToggleLabel(showPw, lang)}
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
                  {showPw ? (
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  ) : (
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            </label>

            {justRegistered && !error && !isNotVerified && (
              <div
                className="auth-error"
                role="status"
                style={{
                  background: 'rgba(34,197,94,0.12)',
                  borderColor: 'rgba(34,197,94,0.45)',
                  color: 'var(--green-primary)',
                }}
              >
                ✓ {t.registeredOk}
              </div>
            )}

            {error && !mfaToken && <div className="auth-error">⚠️ {error}</div>}

            {isNotVerified && (
              <div
                className="auth-error"
                style={{
                  background: 'rgba(234,179,8,0.12)',
                  borderColor: '#ca8a04',
                  color: '#92400e',
                }}
              >
                <p style={{ margin: '0 0 8px' }}>⚠️ {t.errNotVerified}</p>
                {resendStatus === 'ok' ? (
                  <p style={{ margin: 0, fontSize: '15px', color: 'var(--green-primary)' }}>
                    ✓ {t.resendOk}
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={handleResend}
                    disabled={resendStatus === 'sending'}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#92400e',
                      cursor: 'pointer',
                      fontSize: '15px',
                      fontWeight: 600,
                      textDecoration: 'underline',
                      padding: 0,
                    }}
                  >
                    {resendStatus === 'sending' ? '...' : t.resendVerification}
                  </button>
                )}
              </div>
            )}

            <button className="auth-submit-btn" type="submit" disabled={isSubmitting}>
              {isSubmitting ? t.btnLoading : t.btnLogin}
            </button>
            <div className="auth-links-row">
              <span>
                {t.noAccount} <Link to="/register">{t.register}</Link>
              </span>
              <span>|</span>
              <Link to="/">{t.backHome}</Link>
            </div>
          </form>
        </div>
      </div>
    </main>
  );
}
