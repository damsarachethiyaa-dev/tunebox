import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { diskReady } from './data/disk';
import '@fontsource-variable/plus-jakarta-sans/wght.css';
import './styles/tunebox.css';
import './styles/music.css';
import './styles/motion.css';

// With last time's answers at hand the first picture is already the full page; not worth a long wait though
void Promise.race([diskReady, new Promise((done) => window.setTimeout(done, 250))]).then(() =>
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  )
);
