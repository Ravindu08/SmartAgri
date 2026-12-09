import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';

export type Theme = 'light' | 'dark';
export type AppLang = 'en' | 'si' | 'ta';
// The forecast the weather page keeps for other pages; its shape is the ML service's.
export type WeatherState = Record<string, unknown> | null;

export type AppContextValue = {
  lang: AppLang;
  setLang: (code: AppLang) => void;
  weather: WeatherState;
  setWeather: (weather: WeatherState) => void;
  theme: Theme;
  toggleTheme: () => void;
};

const AppContext = createContext<AppContextValue | null>(null);

function getInitialTheme(): Theme {
  try {
    const stored = localStorage.getItem('sa-theme');
    if (stored === 'dark' || stored === 'light') return stored;
  } catch (_) {}
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function getInitialLang(): AppLang {
  try {
    const stored = localStorage.getItem('smartagri_lang');
    if (stored === 'en' || stored === 'si' || stored === 'ta') {
      // Set before the first render: date and time helpers read it.
      document.documentElement.lang = stored;
      return stored;
    }
  } catch (_) {}
  return 'en';
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<AppLang>(getInitialLang);
  const [weather, setWeather] = useState<WeatherState>(null);
  const [theme, setTheme] = useState<Theme>(getInitialTheme);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Auto-follow system theme changes only when user hasn't set an explicit preference
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const handler = (e: MediaQueryListEvent) => {
      try {
        if (!localStorage.getItem('sa-theme')) {
          setTheme(e.matches ? 'dark' : 'light');
        }
      } catch (_) {}
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const toggleTheme = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem('sa-theme', next);
    } catch (_) {}
    const apply = () => {
      setTheme(next);
      // Set here as well as in the effect so the attribute is already in place
      // when the view transition takes its "after" snapshot.
      document.documentElement.setAttribute('data-theme', next);
    };
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // Where supported, the new theme grows out from the toggle (see motion.css).
    if (document.startViewTransition && !still && !document.hidden) {
      const transition = document.startViewTransition(() => flushSync(apply));
      // The browser can abandon the animation (e.g. the tab loses focus); the
      // theme itself has still been applied, so there is nothing to recover.
      transition.ready.catch(() => {});
      transition.finished.catch(() => {});
    } else {
      apply();
    }
  };

  // Screen readers and the date helpers read the language from <html lang>.
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const changeLang = (code: AppLang) => {
    document.documentElement.lang = code;
    setLang(code);
    try {
      localStorage.setItem('smartagri_lang', code);
    } catch (_) {}
  };

  return (
    <AppContext.Provider
      value={{ lang, setLang: changeLang, weather, setWeather, theme, toggleTheme }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used inside <AppProvider>');
  return value;
}
