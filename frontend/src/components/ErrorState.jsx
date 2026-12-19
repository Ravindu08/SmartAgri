import { RefreshCw, TriangleAlert } from 'lucide-react';
import { useApp } from '../context/AppContext';

// A failed load, said out loud. The wording is shared by every page that can fail to
// load, so it lives here once (en, si, ta).
const T = {
  en: {
    title: 'Could not load this',
    hint: 'Nothing was lost. Check the connection and try again.',
    retry: 'Try again',
  },
  si: {
    title: 'මෙය පූරණය කිරීමට නොහැකි විය',
    hint: 'කිසිවක් නැති වී නැත. සම්බන්ධතාව පරීක්ෂා කර නැවත උත්සාහ කරන්න.',
    retry: 'නැවත උත්සාහ කරන්න',
  },
  ta: {
    title: 'இதை ஏற்ற முடியவில்லை',
    hint: 'எதுவும் இழக்கப்படவில்லை. இணைப்பைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.',
    retry: 'மீண்டும் முயற்சிக்கவும்',
  },
};

/**
 * Shown in place of a page's content when its data did not load.
 * `onRetry` runs the same load again; the page decides what "again" means.
 */
export default function ErrorState({ onRetry, title }) {
  const { lang } = useApp();
  const t = T[lang] || T.en;
  return (
    <div className="err-state" role="alert">
      <span className="err-state__icon" aria-hidden="true">
        <TriangleAlert size={26} />
      </span>
      <p className="err-state__title">{title || t.title}</p>
      <p className="err-state__hint">{t.hint}</p>
      {onRetry && (
        <button type="button" className="err-state__retry" onClick={onRetry}>
          <RefreshCw size={16} aria-hidden="true" />
          {t.retry}
        </button>
      )}
    </div>
  );
}
