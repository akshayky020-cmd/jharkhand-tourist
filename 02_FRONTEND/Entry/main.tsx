import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import '../Styles/index.css';

const WEB_FONT_STYLESHEET =
  'https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400..700;1,9..40,400..700&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap';

function loadWebFontsDeferred(): void {
  if (document.querySelector('link[data-jt-web-fonts]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = WEB_FONT_STYLESHEET;
  link.dataset.jtWebFonts = '1';
  document.head.appendChild(link);
}

if (typeof window !== 'undefined') {
  const scheduleFontLoad = () => window.setTimeout(loadWebFontsDeferred, 0);
  if (document.readyState === 'complete') {
    scheduleFontLoad();
  } else {
    window.addEventListener('load', scheduleFontLoad, {once: true});
  }
}

createRoot(document.getElementById('root')!).render(<App />);
