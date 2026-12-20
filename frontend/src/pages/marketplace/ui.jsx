/* Small shared pieces of the Marketplace page: toasts, buttons, cards, fields, dialog, tabs. */

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, X } from 'lucide-react';
import CustomSelect from '../../components/CustomSelect';
import useDialogDismiss from '../../hooks/useDialogDismiss';

// ── Toast (self-contained) ─────────────────────────────────────────────────────
let toastSeq = 0,
  toastState = [];
const toastSubs = new Set();
function emitToasts() {
  toastState = [...toastState];
  toastSubs.forEach((fn) => fn());
}
function pushToast(type, message) {
  const id = ++toastSeq;
  toastState = [...toastState, { id, type, message }];
  emitToasts();
  setTimeout(() => {
    toastState = toastState.filter((t) => t.id !== id);
    emitToasts();
  }, 3200);
}
export const toast = {
  success: (m) => pushToast('success', m),
  error: (m) => pushToast('error', m),
};

export function Toaster() {
  const toasts = useSyncExternalStore(
    (cb) => {
      toastSubs.add(cb);
      return () => toastSubs.delete(cb);
    },
    () => toastState,
    () => toastState,
  );
  return (
    <div
      style={{
        position: 'fixed',
        top: 'calc(var(--nav-h, 72px) + 12px)',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 9999,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        pointerEvents: 'none',
      }}
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '10px 16px',
            borderRadius: 8,
            fontSize: 14,
            fontWeight: 500,
            boxShadow: '0 4px 16px rgba(0,0,0,.15)',
            background: t.type === 'success' ? '#16a34a' : '#dc2626',
            color: '#fff',
          }}
        >
          {t.type === 'success' ? <CheckCircle2 size={16} /> : <X size={16} />}
          {t.message}
        </div>
      ))}
    </div>
  );
}

// ── Inline UI primitives ───────────────────────────────────────────────────────
export function Btn({
  variant = 'primary',
  size = 'md',
  disabled,
  children,
  className = '',
  ...rest
}) {
  const base =
    'inline-flex items-center gap-1.5 rounded-md font-medium transition-colors disabled:opacity-50';
  const v = {
    primary: 'bg-primary text-primary-foreground hover:bg-primary/90',
    outline: 'border border-input bg-background text-foreground hover:bg-accent',
    danger: 'bg-destructive text-white hover:bg-destructive/90',
    ghost: 'text-muted-foreground hover:text-foreground hover:bg-accent',
  };
  const s = { sm: 'px-3 py-1.5 text-xs', md: 'px-4 py-2 text-sm', lg: 'px-5 py-2.5 text-sm' };
  return (
    <button
      disabled={disabled}
      className={`${base} ${v[variant]} ${s[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Card({ className = '', children, ...rest }) {
  return (
    <div className={`rounded-xl border bg-card shadow-sm ${className}`} {...rest}>
      {children}
    </div>
  );
}

export function Badge({ color = 'default', children }) {
  const colors = {
    default: 'bg-secondary text-secondary-foreground',
    green: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
    amber: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
    blue: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
    red: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
    purple: 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300',
    muted: 'bg-muted text-muted-foreground',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${colors[color] || colors.default}`}
    >
      {children}
    </span>
  );
}

export function Field({ label, children }) {
  return (
    <div className="grid content-start gap-1.5">
      <label className="text-sm font-medium text-foreground">{label}</label>
      {children}
    </div>
  );
}

export function Input({ className = '', ...rest }) {
  return (
    <input
      className={`flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${className}`}
      {...rest}
    />
  );
}

export function Textarea({ className = '', ...rest }) {
  return (
    <textarea
      className={`flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${className}`}
      style={{ fontFamily: 'inherit' }}
      {...rest}
    />
  );
}

export function Select({ options, className = '', value, onChange, ...rest }) {
  return (
    <CustomSelect className={className} value={value} onChange={onChange} {...rest}>
      {options.map((o) =>
        typeof o === 'string' ? (
          <option key={o} value={o}>
            {o}
          </option>
        ) : (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ),
      )}
    </CustomSelect>
  );
}

export function Modal({ open, onClose, title, desc, children }) {
  useDialogDismiss(open, onClose);
  if (!open) return null;
  // Rendered into <body>: a card that is transformed (hover lift, entrance
  // animation) becomes the containing block for position:fixed, which used to
  // squeeze this dialog inside the card that opened it.
  return createPortal(
    <div
      className="marketplace-sprint fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      style={{ animation: 'none' }}
    >
      <div className="mkt-modal__backdrop absolute inset-0" onClick={onClose} />
      <div className="mkt-modal__panel relative z-10 w-full max-w-lg rounded-xl border bg-card p-6 shadow-xl grid gap-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold text-foreground">{title}</h3>
            {desc && <p className="text-sm text-muted-foreground mt-0.5">{desc}</p>}
          </div>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground shrink-0"
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function Tabs({ tabs, value, onChange }) {
  const wrapRef = useRef(null);
  const [pill, setPill] = useState(null);
  const labelKey = tabs.map((t) => t.label).join('|'); // changes when a label (or the language) does
  // The highlight is one element that slides to whichever tab is active, so
  // it has to be measured rather than styled per button.
  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return undefined;
    const measure = () => {
      const btn = wrap.querySelector('[data-active="true"]');
      if (btn)
        setPill({
          left: btn.offsetLeft,
          top: btn.offsetTop,
          width: btn.offsetWidth,
          height: btn.offsetHeight,
        });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [value, labelKey]);

  return (
    <div ref={wrapRef} className="mkt-tabs inline-flex flex-wrap gap-1 rounded-lg bg-muted p-1">
      {pill && <span className="mkt-tabs__pill" style={pill} aria-hidden="true" />}
      {tabs.map((t) => (
        <button
          key={t.value}
          data-active={value === t.value}
          onClick={() => onChange(t.value)}
          className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${value === t.value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
