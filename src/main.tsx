import { render } from 'preact';
import './styles.css';
import { App } from './App';
import { initLang } from './i18n';
import { initTheme } from './ui/theme';
import { watchInstall } from './ui/install';
import { watchUpdates } from './ui/update';

initTheme(); // before the first paint, so a high-contrast phone never flashes the paper theme
initLang(); // set lang + dir on <html> before anything is drawn, so Arabic never flashes LTR
render(<App />, document.getElementById('app')!);
watchInstall();

// Offline: the service worker keeps every app file on the phone after the first visit.
// Production only; in dev it would serve stale files. Feature-detected: no worker, app still works.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .then(watchUpdates)
      .catch(() => {
        // e.g. plain http on a phone: the app works, just not offline
      });
  });
}
