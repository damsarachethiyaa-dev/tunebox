import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { checkKey, hasOwnKey, saveKey } from '../data/youtube';

const CONSOLE = 'https://console.cloud.google.com/apis';
const Step: React.FC<{ href: string; children: React.ReactNode }> = ({ href, children }) => (
  <a href={href} target="_blank" rel="noreferrer">
    {children}
  </a>
);

/** Where people put their own free YouTube key. It stays in this browser and only ever goes to Google. */
export const YouTubeKey: React.FC<{ steps?: boolean }> = ({ steps = true }) => {
  const { showToast } = useApp();
  const [key, setKey] = useState('');
  const [problem, setProblem] = useState('');
  const [checking, setChecking] = useState(false);
  const address = `${window.location.origin}/*`;

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const wanted = key.trim();
    if (!wanted) return setProblem('Paste your key first.');
    setChecking(true);
    const answer = await checkKey(wanted);
    setChecking(false);
    if (answer) return setProblem(answer);
    saveKey(wanted);
    window.location.reload();
  };

  if (hasOwnKey) {
    return (
      <div className="key-box">
        <span className="key-state">Your key is working</span>
        <button
          className="follow-outline-btn"
          onClick={() => {
            saveKey('');
            window.location.reload();
          }}
        >
          Remove it
        </button>
      </div>
    );
  }
  return (
    <div className="key-box">
      {steps && (
        <ol>
          <li>
            Sign in at <Step href={`${CONSOLE}/library/youtube.googleapis.com`}>Google Cloud</Step>, make a project and press Enable.
          </li>
          <li>
            Open <Step href={`${CONSOLE}/credentials`}>Credentials</Step>, choose Create credentials, then API key.
          </li>
          <li>
            Limit it to the website{' '}
            <button
              type="button"
              className="key-address"
              title="Copy"
              onClick={() => navigator.clipboard.writeText(address).then(() => showToast('Address copied'), () => undefined)}
            >
              {address}
            </button>{' '}
            and to YouTube Data API v3, then paste it here.
          </li>
        </ol>
      )}
      <form onSubmit={(e) => void add(e)}>
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder="Paste your YouTube key"
          aria-label="Your YouTube key"
          aria-invalid={problem !== ''}
          value={key}
          onChange={(e) => {
            setKey(e.target.value);
            setProblem('');
          }}
        />
        <button className="key-save" disabled={checking}>
          {checking ? 'Checking' : 'Check and save'}
        </button>
      </form>
      {problem && <p className="key-problem" role="alert">{problem}</p>}
    </div>
  );
};

const LATER = 'tunebox:key-later';
/** On the home page until there is a key, or until it is put away */
export const YouTubeKeyCard: React.FC = () => {
  const [later, setLater] = useState(() => localStorage.getItem(LATER) === '1');
  if (later) return null;
  return (
    <section className="setup-card" aria-label="Turn on famous songs">
      <h2>Turn on famous songs</h2>
      <p>
        Independent songs play right away, and so does any YouTube link you paste in the search box. For charts, search and albums by
        famous artists, add your own free YouTube key. It takes about three minutes and stays on this device.
      </p>
      <YouTubeKey />
      <button
        className="key-later"
        onClick={() => {
          localStorage.setItem(LATER, '1');
          setLater(true);
        }}
      >
        Not now, I can do it in Settings
      </button>
    </section>
  );
};
