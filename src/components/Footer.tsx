import React from 'react';
import { useApp } from '../context/AppContext';

/** Credits Audius on every page, as their license asks */
export const Footer: React.FC = () => {
  const { navigate } = useApp();
  return (
    <footer className="tunebox-footer">
      <div className="footer-bottom">
        <div className="footer-legal-links">
          <button onClick={() => navigate({ page: 'about' })}>About and privacy</button>
          <a href="https://audius.org/open-music-license.pdf" target="_blank" rel="noreferrer">
            Open Music License
          </a>
        </div>
        <div>
          Music and covers from{' '}
          <a href="https://audius.co" target="_blank" rel="noreferrer">
            Audius
          </a>
          ,{' '}
          <a href="https://www.youtube.com" target="_blank" rel="noreferrer">
            YouTube
          </a>
          ,{' '}
          <a href="https://music.apple.com" target="_blank" rel="noreferrer">
            Apple Music
          </a>{' '}
          and{' '}
          <a href="https://www.deezer.com" target="_blank" rel="noreferrer">
            Deezer
          </a>
        </div>
      </div>
    </footer>
  );
};
