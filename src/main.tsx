import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/noto-sans-devanagari/devanagari-400.css';
import '@fontsource/noto-sans-devanagari/devanagari-600.css';
import '@fontsource/noto-sans-devanagari/devanagari-700.css';
import './styles.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// A new version is applied only when the app comes back to the foreground,
// never while someone is in the middle of speaking.
let updateReady = false;
let hiddenOnce = false;
const updateSW = registerSW({
  onNeedRefresh() {
    updateReady = true;
  },
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') hiddenOnce = true;
  else if (hiddenOnce && updateReady) {
    updateReady = false;
    void updateSW(true);
  }
});
