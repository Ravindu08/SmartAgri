/**
 * Keeps the account's language in step with the screen's, so e-mails arrive in it.
 *
 * A switch made here is saved. On a browser where nobody has chosen a language yet,
 * the account's saved one is used instead of overwriting it with English.
 */
import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';

import { useApp } from '../context/AppContext';
import { getAuthSession, updateLanguage, updateUserInSession } from '../services/api';

export default function LanguageSync() {
  const { lang, setLang } = useApp();
  const { pathname } = useLocation();
  const previous = useRef(lang);

  // The path is a dependency because signing in changes the user and then the page.
  useEffect(() => {
    const switched = previous.current !== lang;
    previous.current = lang;
    const { token, user } = getAuthSession();
    if (!token || !user) return;

    let chosen = null;
    try {
      chosen = localStorage.getItem('smartagri_lang');
    } catch {
      // Storage blocked: only a switch made now counts.
    }
    const saved = user.language;
    if (!switched && !chosen) {
      if (saved === 'si' || saved === 'ta') setLang(saved);
      return;
    }
    if (!switched && saved === lang) return;

    updateLanguage(lang)
      .then((updated) => {
        const current = getAuthSession().user;
        if (current) updateUserInSession({ ...current, language: updated.language });
      })
      .catch(() => {}); // Tried again at the next page; the screen is already right.
  }, [lang, pathname, setLang]);

  return null;
}
