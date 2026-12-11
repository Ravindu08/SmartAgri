import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { restoreSession } from './services/api';
import { startErrorReporting } from './services/errorReporting';

startErrorReporting();

// The access token is kept in memory only, so after a reload it is fetched again before
// any page renders: pages read the signed-in user synchronously.
restoreSession().finally(() => {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
});
