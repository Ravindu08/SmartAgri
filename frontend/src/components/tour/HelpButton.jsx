import { HelpCircle } from 'lucide-react';
import { Link } from 'react-router';

// Fixed bottom-right pill. Opens the page's guided tour, or with `to` links to
// the Help page. Rendered once, by HelpProvider.
export default function HelpButton({ label, ariaLabel, onClick, to }) {
  const content = (
    <>
      <HelpCircle size={18} strokeWidth={2.25} />
      <span className="tour-help-btn__label">{label}</span>
    </>
  );
  // In a landmark, so screen readers can reach it with the other page regions.
  if (to)
    return (
      <nav aria-label={label}>
        <Link className="tour-help-btn" to={to} aria-label={label}>
          {content}
        </Link>
      </nav>
    );
  return (
    <button
      type="button"
      className="tour-help-btn"
      aria-label={ariaLabel ? `${label}: ${ariaLabel}` : label}
      onClick={onClick}
    >
      {content}
    </button>
  );
}
