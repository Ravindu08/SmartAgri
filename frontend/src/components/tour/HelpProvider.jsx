// The one Help button of the app. A page with a guided tour hands it over with
// useHelpTour(copy); every other page gets a link to its Help page.
import { createContext, useContext, useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { useApp } from '../../context/AppContext';
import { helpPathFor, HELP_LABEL } from '../../data/helpRoutes';
import HelpButton from './HelpButton';
import SpotlightTour from './SpotlightTour';

const RegisterTour = createContext(() => {});

// `copy` is the page's tour text for the current language (null = no tour now).
// `steps` replaces copy.steps where they depend on the role.
export function useHelpTour(copy, steps) {
  const register = useContext(RegisterTour);
  const list = steps || copy?.steps;
  useEffect(() => {
    if (!copy) return undefined;
    register({ copy, steps: list });
    return () => register(null);
  }, [register, copy, list]);
}

function HelpDock({ tour }) {
  const { lang } = useApp();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  if (!tour) {
    const to = helpPathFor(pathname);
    return to ? <HelpButton to={to} label={HELP_LABEL[lang] || HELP_LABEL.en} /> : null;
  }
  const { copy, steps } = tour;
  return (
    <>
      <HelpButton label={copy.needHelp} ariaLabel={copy.helpAria} onClick={() => setOpen(true)} />
      <SpotlightTour
        steps={steps}
        open={open}
        onClose={() => setOpen(false)}
        labels={{ next: copy.next, back: copy.back, skip: copy.skip, done: copy.done }}
      />
    </>
  );
}

export default function HelpProvider({ children }) {
  const [tour, setTour] = useState(null);
  const { pathname } = useLocation();
  return (
    <RegisterTour.Provider value={setTour}>
      {children}
      {/* Keyed by page, so an open tour never follows you to the next one. */}
      <HelpDock key={pathname} tour={tour} />
    </RegisterTour.Provider>
  );
}
