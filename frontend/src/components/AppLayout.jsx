/**
 * AppLayout — wraps pages that need the shared Navbar.
 * Reads lang/weather from AppContext and passes them as props to Part 1 ML pages
 * via the Outlet context.
 */
import DeletionBanner from './DeletionBanner';
import { Outlet, useLocation, useNavigate } from 'react-router';
import Navbar from './Navbar';
import Footer from './Footer';
import ErrorBoundary from './ErrorBoundary';
import { useApp } from '../context/AppContext';

export default function AppLayout() {
  const { lang, setLang, weather, setWeather } = useApp();
  const navigate = useNavigate();
  const location = useLocation();

  /** Maps legacy setPage('key') calls from Part 1 pages to react-router navigation */
  const setPage = (key) => {
    const routes = {
      home: '/',
      'crop-recommendation': '/crop-recommendation',
      'crop-guidance': '/crop-guidance',
      weather: '/wx',
      'yield-price': '/yield-price',
      about: '/about',
    };
    navigate(routes[key] ?? '/');
  };

  return (
    <>
      <Navbar />
      <main>
        <DeletionBanner />
        <div key={location.pathname} className="page-transition">
          <ErrorBoundary resetKey={location.pathname}>
            <Outlet context={{ lang, setLang, weather, setWeather, setPage }} />
          </ErrorBoundary>
        </div>
      </main>
      <Footer />
    </>
  );
}
