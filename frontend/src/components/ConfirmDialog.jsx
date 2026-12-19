import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import useDialogDismiss from '../hooks/useDialogDismiss';

// The word for "do not do it". The action's own word ("Delete", "Reject") is passed in
// by the page, so the two buttons never both say "Cancel".
const BACK = { en: 'Go back', si: 'ආපසු', ta: 'திரும்பிச் செல்' };

function Dialog({ message, detail, confirmLabel, onConfirm, onCancel }) {
  const { lang } = useApp();
  const backRef = useRef(null);
  const opener = useRef(document.activeElement);
  useDialogDismiss(true, onCancel);

  // The safe button has the focus; it goes back to where the person was on close.
  useEffect(() => {
    backRef.current?.focus();
    const from = opener.current;
    return () => from?.focus?.();
  }, []);

  // Tab stays inside the dialog.
  const keepFocus = (e) => {
    if (e.key !== 'Tab') return;
    const buttons = [...e.currentTarget.querySelectorAll('button')];
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return createPortal(
    <div
      className="cfm-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        className="cfm"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="cfm-message"
        aria-describedby={detail ? 'cfm-detail' : undefined}
        onKeyDown={keepFocus}
      >
        <span className="cfm__icon" aria-hidden="true">
          <Trash2 size={22} />
        </span>
        <p id="cfm-message" className="cfm__message">
          {message}
        </p>
        {detail && (
          <p id="cfm-detail" className="cfm__detail">
            {detail}
          </p>
        )}
        <div className="cfm__actions">
          <button ref={backRef} type="button" className="cfm__back" onClick={onCancel}>
            {BACK[lang] || BACK.en}
          </button>
          <button type="button" className="cfm__go" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * A question asked in the page. Use it where `window.confirm` would be:
 *
 *   const [confirm, confirmDialog] = useConfirm();
 *   if (!(await confirm({ message, confirmLabel }))) return;
 *   ...
 *   return <>{page}{confirmDialog}</>;
 */
export function useConfirm() {
  const [ask, setAsk] = useState(null);
  const answer = useRef(null);

  const confirm = useCallback(
    (options) =>
      new Promise((resolve) => {
        answer.current = resolve;
        setAsk(options);
      }),
    [],
  );

  const settle = (value) => {
    answer.current?.(value);
    answer.current = null;
    setAsk(null);
  };

  // A page that goes away with a question open counts as "no".
  useEffect(() => () => answer.current?.(false), []);

  const dialog = ask ? (
    <Dialog {...ask} onConfirm={() => settle(true)} onCancel={() => settle(false)} />
  ) : null;
  return [confirm, dialog];
}
