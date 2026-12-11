import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { useApp } from '../../context/AppContext';
import { showToast } from '../../components/Toast';
import { SkeletonStatCards } from '../../components/Skeleton';
import { fetchMfaStatus, startMfaSetup, enableMfa, disableMfa } from '../../services/api';

const T = {
  en: {
    title: 'Security',
    sub: 'Sign in with a code from an authenticator app as well as your password.',
    loading: 'Loading…',
    failedLoad: 'Could not load your security settings',
    statusOn: 'Authenticator app is on',
    statusOff: 'Authenticator app is off',
    codesLeft: (n) => `${n} recovery codes left`,
    offHelp:
      'Turn it on and a stolen password alone can no longer open this admin account. You will need your phone each time you sign in.',
    setupBtn: 'Set up authenticator app',
    scanTitle: '1. Scan this square',
    scanHelp:
      'Open an authenticator app (such as Google Authenticator, Microsoft Authenticator or Authy) and scan it. Cannot scan? Type this key into the app instead:',
    qrLabel: 'QR code for your authenticator app',
    verifyTitle: '2. Enter the 6-digit code',
    codeLabel: 'Code from the app',
    turnOn: 'Turn on',
    working: 'Please wait…',
    cancel: 'Cancel',
    errCode: 'That code did not work. Check it and try again.',
    recoveryTitle: 'Save your recovery codes',
    recoveryHelp:
      'If you lose your phone, each of these codes lets you sign in once. They are shown only now. Keep them somewhere safe, not on the same phone.',
    copy: 'Copy codes',
    copied: 'Copied',
    saved: 'I have saved them',
    onHelp: 'You will be asked for a code each time you sign in.',
    disableTitle: 'Turn off',
    disableHelp: 'Enter your password and a current code (or a recovery code).',
    passwordLabel: 'Password',
    disableBtn: 'Turn off authenticator app',
    errDisable: 'The password or the code is wrong.',
    toastOn: 'Authenticator app turned on',
    toastOff: 'Authenticator app turned off',
  },
  si: {
    title: 'ආරක්ෂාව',
    sub: 'මුරපදයට අමතරව සත්‍යාපක යෙදුමක කේතයක් භාවිත කර පිවිසෙන්න.',
    loading: 'පූරණය වෙමින්...',
    failedLoad: 'ආරක්ෂක සැකසීම් පූරණය කළ නොහැකි විය',
    statusOn: 'සත්‍යාපක යෙදුම සක්‍රියයි',
    statusOff: 'සත්‍යාපක යෙදුම අක්‍රියයි',
    codesLeft: (n) => `ප්‍රතිසාධන කේත ${n}ක් ඉතිරිය`,
    offHelp:
      'එය සක්‍රිය කළ විට, සොරකම් කළ මුරපදයකින් පමණක් මෙම පරිපාලක ගිණුම විවෘත කළ නොහැක. පිවිසෙන සෑම වාරයකම ඔබගේ දුරකථනය අවශ්‍ය වේ.',
    setupBtn: 'සත්‍යාපක යෙදුම සකසන්න',
    scanTitle: '1. මෙම චතුරස්‍රය ස්කෑන් කරන්න',
    scanHelp:
      'සත්‍යාපක යෙදුමක් (Google Authenticator, Microsoft Authenticator හෝ Authy වැනි) විවෘත කර ස්කෑන් කරන්න. ස්කෑන් කළ නොහැකිද? ඒ වෙනුවට මෙම යතුර යෙදුමට ටයිප් කරන්න:',
    qrLabel: 'ඔබගේ සත්‍යාපක යෙදුම සඳහා QR කේතය',
    verifyTitle: '2. ඉලක්කම් 6ක කේතය ඇතුළත් කරන්න',
    codeLabel: 'යෙදුමේ කේතය',
    turnOn: 'සක්‍රිය කරන්න',
    working: 'රැඳී සිටින්න...',
    cancel: 'අවලංගු කරන්න',
    errCode: 'එම කේතය වැඩ කළේ නැත. පරීක්ෂා කර නැවත උත්සාහ කරන්න.',
    recoveryTitle: 'ඔබගේ ප්‍රතිසාධන කේත සුරකින්න',
    recoveryHelp:
      'ඔබගේ දුරකථනය නැතිවුවහොත්, මෙම එක් එක් කේතයෙන් එක් වරක් පිවිසිය හැක. ඒවා දැන් පමණක් පෙන්වයි. ආරක්ෂිත තැනක තබාගන්න, එම දුරකථනයේම නොවේ.',
    copy: 'කේත පිටපත් කරන්න',
    copied: 'පිටපත් කළා',
    saved: 'මම ඒවා සුරකිනා ලදී',
    onHelp: 'පිවිසෙන සෑම වාරයකම ඔබෙන් කේතයක් ඉල්ලනු ඇත.',
    disableTitle: 'අක්‍රිය කරන්න',
    disableHelp: 'ඔබගේ මුරපදය සහ වත්මන් කේතයක් (හෝ ප්‍රතිසාධන කේතයක්) ඇතුළත් කරන්න.',
    passwordLabel: 'මුරපදය',
    disableBtn: 'සත්‍යාපක යෙදුම අක්‍රිය කරන්න',
    errDisable: 'මුරපදය හෝ කේතය වැරදියි.',
    toastOn: 'සත්‍යාපක යෙදුම සක්‍රිය කළා',
    toastOff: 'සත්‍යාපක යෙදුම අක්‍රිය කළා',
  },
  ta: {
    title: 'பாதுகாப்பு',
    sub: 'கடவுச்சொல்லுடன் அங்கீகரிப்புச் செயலியின் குறியீட்டையும் பயன்படுத்தி உள்நுழையவும்.',
    loading: 'ஏற்றுகிறது...',
    failedLoad: 'பாதுகாப்பு அமைப்புகளை ஏற்ற முடியவில்லை',
    statusOn: 'அங்கீகரிப்புச் செயலி இயக்கத்தில் உள்ளது',
    statusOff: 'அங்கீகரிப்புச் செயலி இயக்கத்தில் இல்லை',
    codesLeft: (n) => `${n} மீட்புக் குறியீடுகள் மீதமுள்ளன`,
    offHelp:
      'இதை இயக்கினால், திருடப்பட்ட கடவுச்சொல் மட்டும் இந்த நிர்வாகி கணக்கைத் திறக்க முடியாது. ஒவ்வொரு முறை உள்நுழையும்போதும் உங்கள் கைபேசி தேவைப்படும்.',
    setupBtn: 'அங்கீகரிப்புச் செயலியை அமைக்கவும்',
    scanTitle: '1. இந்தச் சதுரத்தை ஸ்கேன் செய்யவும்',
    scanHelp:
      'அங்கீகரிப்புச் செயலியைத் (Google Authenticator, Microsoft Authenticator அல்லது Authy போன்றவை) திறந்து ஸ்கேன் செய்யவும். ஸ்கேன் செய்ய முடியவில்லையா? இந்த விசையைச் செயலியில் தட்டச்சு செய்யவும்:',
    qrLabel: 'உங்கள் அங்கீகரிப்புச் செயலிக்கான QR குறியீடு',
    verifyTitle: '2. 6 இலக்கக் குறியீட்டை உள்ளிடவும்',
    codeLabel: 'செயலியில் உள்ள குறியீடு',
    turnOn: 'இயக்கவும்',
    working: 'காத்திருக்கவும்...',
    cancel: 'ரத்து செய்யவும்',
    errCode: 'அந்தக் குறியீடு செல்லுபடியாகவில்லை. சரிபார்த்து மீண்டும் முயலவும்.',
    recoveryTitle: 'உங்கள் மீட்புக் குறியீடுகளைச் சேமிக்கவும்',
    recoveryHelp:
      'உங்கள் கைபேசி தொலைந்துவிட்டால், இந்தக் குறியீடுகள் ஒவ்வொன்றும் ஒருமுறை உள்நுழைய உதவும். அவை இப்போது மட்டுமே காட்டப்படும். பாதுகாப்பான இடத்தில் வைக்கவும், அதே கைபேசியில் அல்ல.',
    copy: 'குறியீடுகளை நகலெடுக்கவும்',
    copied: 'நகலெடுக்கப்பட்டது',
    saved: 'நான் அவற்றைச் சேமித்துவிட்டேன்',
    onHelp: 'ஒவ்வொரு முறை உள்நுழையும்போதும் குறியீடு கேட்கப்படும்.',
    disableTitle: 'நிறுத்தவும்',
    disableHelp: 'உங்கள் கடவுச்சொல்லையும் தற்போதைய குறியீட்டையும் (அல்லது மீட்புக் குறியீட்டையும்) உள்ளிடவும்.',
    passwordLabel: 'கடவுச்சொல்',
    disableBtn: 'அங்கீகரிப்புச் செயலியை நிறுத்தவும்',
    errDisable: 'கடவுச்சொல் அல்லது குறியீடு தவறானது.',
    toastOn: 'அங்கீகரிப்புச் செயலி இயக்கப்பட்டது',
    toastOff: 'அங்கீகரிப்புச் செயலி நிறுத்தப்பட்டது',
  },
};

// Draws the QR code as an SVG, one rectangle path per dark square. Nothing is
// injected as HTML and no image file is made, so a strict CSP needs no img-src data:.
function QrSvg({ text, label }) {
  const { size, path } = useMemo(() => {
    const { modules } = QRCode.create(text, { errorCorrectionLevel: 'M' });
    const n = modules.size;
    let d = '';
    for (let y = 0; y < n; y += 1) {
      for (let x = 0; x < n; x += 1) {
        if (modules.get(x, y)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
      }
    }
    return { size: n + 8, path: d };
  }, [text]);
  return (
    <svg
      className="mfa-qr"
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

// "ABCD EFGH ..." is easier to type than 32 letters in a row.
const groupKey = (key) => key.replace(/(.{4})/g, '$1 ').trim();

export default function AdminSecurity() {
  const { lang } = useApp();
  const t = T[lang] || T.en;
  const [status, setStatus] = useState(null); // { enabled, recovery_codes_left }
  const [loadError, setLoadError] = useState(false);
  const [setup, setSetup] = useState(null); // { secret, otpauth_uri } while enrolling
  const [codes, setCodes] = useState(null); // recovery codes, shown once
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = async () => {
    try {
      setStatus(await fetchMfaStatus());
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const reset = () => {
    setSetup(null);
    setCode('');
    setPassword('');
    setError('');
  };

  const begin = async () => {
    setBusy(true);
    setError('');
    try {
      setSetup(await startMfaSetup());
    } catch {
      setError(t.failedLoad);
    } finally {
      setBusy(false);
    }
  };

  const turnOn = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const done = await enableMfa(code.trim());
      setCodes(done.recovery_codes);
      reset();
      await load();
      showToast(t.toastOn, 'success');
    } catch {
      setError(t.errCode);
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await disableMfa(password, code.trim());
      reset();
      await load();
      showToast(t.toastOff, 'success');
    } catch {
      setError(t.errDisable);
    } finally {
      setBusy(false);
    }
  };

  const copyCodes = async () => {
    try {
      await navigator.clipboard.writeText(codes.join('\n'));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  if (loadError) {
    return (
      <div className="settings-panel">
        <p className="settings-field__error" role="alert">
          {t.failedLoad}
        </p>
      </div>
    );
  }
  if (!status) return <SkeletonStatCards count={1} />;

  return (
    <div className="mfa-page">
      <h1 className="mfa-page__title">{t.title}</h1>
      <p className="mfa-page__sub">{t.sub}</p>

      {codes && (
        <section className="settings-panel mfa-card mfa-card--codes" aria-labelledby="mfa-codes">
          <h2 id="mfa-codes" className="settings-panel__title">
            🗝️ {t.recoveryTitle}
          </h2>
          <p className="settings-panel__sub">{t.recoveryHelp}</p>
          <ul className="mfa-codes">
            {codes.map((c) => (
              <li key={c}>
                <code>{c}</code>
              </li>
            ))}
          </ul>
          <div className="settings-actions">
            <button type="button" className="button" onClick={copyCodes}>
              {copied ? `✓ ${t.copied}` : t.copy}
            </button>
            <button
              type="button"
              className="button button--primary"
              onClick={() => {
                setCodes(null);
                setCopied(false);
              }}
            >
              {t.saved}
            </button>
          </div>
        </section>
      )}

      <section className="settings-panel mfa-card" aria-labelledby="mfa-status">
        <h2 id="mfa-status" className="settings-panel__title">
          <span className={`mfa-dot${status.enabled ? ' mfa-dot--on' : ''}`} aria-hidden="true" />
          {status.enabled ? t.statusOn : t.statusOff}
        </h2>

        {!status.enabled && !setup && (
          <>
            <p className="settings-panel__sub">{t.offHelp}</p>
            {error && (
              <p className="settings-field__error" role="alert">
                {error}
              </p>
            )}
            <div className="settings-actions">
              <button
                type="button"
                className="button button--primary"
                onClick={begin}
                disabled={busy}
              >
                🔐 {busy ? t.working : t.setupBtn}
              </button>
            </div>
          </>
        )}

        {!status.enabled && setup && (
          <form className="settings-form mfa-columns" onSubmit={turnOn}>
            <div className="mfa-column">
              <h3 className="mfa-step">{t.scanTitle}</h3>
              <p className="settings-panel__sub">{t.scanHelp}</p>
              <div className="mfa-setup">
                <QrSvg text={setup.otpauth_uri} label={t.qrLabel} />
                <code className="mfa-key" dir="ltr">
                  {groupKey(setup.secret)}
                </code>
              </div>
            </div>
            <div className="mfa-column">
              <h3 className="mfa-step">{t.verifyTitle}</h3>
              <div className="settings-field">
                <label htmlFor="mfa-code">{t.codeLabel}</label>
                <input
                  id="mfa-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={7}
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value);
                    setError('');
                  }}
                  required
                />
                {error && (
                  <span className="settings-field__error" role="alert">
                    {error}
                  </span>
                )}
              </div>
              <div className="settings-actions">
                <button type="submit" className="button button--primary" disabled={busy || !code}>
                  {busy ? t.working : t.turnOn}
                </button>
                <button type="button" className="button" onClick={reset} disabled={busy}>
                  {t.cancel}
                </button>
              </div>
            </div>
          </form>
        )}

        {status.enabled && (
          <>
            <p className="settings-panel__sub">
              {t.onHelp} · {t.codesLeft(status.recovery_codes_left)}
            </p>
            <form className="settings-form" onSubmit={turnOff}>
              <h3 className="mfa-step">{t.disableTitle}</h3>
              <p className="settings-panel__sub">{t.disableHelp}</p>
              <div className="settings-field">
                <label htmlFor="mfa-password">{t.passwordLabel}</label>
                <input
                  id="mfa-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError('');
                  }}
                  required
                />
              </div>
              <div className="settings-field">
                <label htmlFor="mfa-off-code">{t.codeLabel}</label>
                <input
                  id="mfa-off-code"
                  autoComplete="one-time-code"
                  maxLength={20}
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value);
                    setError('');
                  }}
                  required
                />
                {error && (
                  <span className="settings-field__error" role="alert">
                    {error}
                  </span>
                )}
              </div>
              <div className="settings-actions">
                <button type="submit" className="button" disabled={busy || !password || !code}>
                  {busy ? t.working : t.disableBtn}
                </button>
              </div>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
