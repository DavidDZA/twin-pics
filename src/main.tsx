import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { LANG, T } from './i18n';
import './ui/styles.css';
import './cleanup/sort.css';
import './cleanup/junk.css';
import './cleanup/back.css';
import './cleanup/space.css';
import './ui/theme.css';
import './people/people.css';
import './ui/phone.css';

document.documentElement.lang = LANG;
document.title = `Twin Pics · ${T.app.tagline}`;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
