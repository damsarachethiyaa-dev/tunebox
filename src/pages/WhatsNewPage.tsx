import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { lookForNew, markRead, useAlerts } from '../data/alerts';
import { latestFromFollowed } from '../data/latest';
import { useQuery } from '../hooks/useQuery';
import { AlertRow } from '../components/Alerts';
import { LoadError, Notice, RowSkeletons } from '../components/Feedback';
import { Footer } from '../components/Footer';
import { RefreshIcon } from '../components/Icons';
import { TrackList } from '../components/TrackList';

const TABS = ['All', 'Albums', 'Singles', 'Videos'] as const;

export const WhatsNewPage: React.FC = () => {
  const { library, navigate, showToast } = useApp();
  const [tab, setTab] = useState<(typeof TABS)[number]>('All');
  const [busy, setBusy] = useState(false);
  const alerts = useAlerts();
  const followed = library.filter((e) => e.kind === 'artist').map((e) => e.id);
  const latest = useQuery(tab === 'Videos' && followed.length > 0 ? `latest:${followed.join(',')}` : null, () => latestFromFollowed(followed));
  const shown = alerts.filter((a) => tab === 'All' || (tab === 'Albums' ? a.type === 'album' : a.kind === 'release' && a.type !== 'album'));
  const unread = shown.filter((a) => !a.read);
  const read = shown.filter((a) => a.read);

  const refresh = async () => {
    setBusy(true);
    const found = await lookForNew(followed, true).catch(() => null);
    setBusy(false);
    if (!found) showToast("Can't look for new music right now", 'problem');
    else showToast(found.length > 0 ? `${found.length} new ${found.length === 1 ? 'release' : 'releases'}` : "You're up to date", 'info');
  };

  return (
    <div className="page">
      <div className="browse-page news-page">
        <div className="news-head">
          <div>
            <h1 className="browse-heading">What&apos;s new</h1>
            <p className="page-intro">New music by artists you follow, and songs picked for you.</p>
          </div>
          {followed.length > 0 && (
            <button className={`follow-outline-btn news-refresh ${busy ? 'busy' : ''}`} disabled={busy} onClick={() => void refresh()}>
              <RefreshIcon size={16} />
              {busy ? 'Looking' : 'Look now'}
            </button>
          )}
        </div>
        {followed.length === 0 && shown.length === 0 ? (
          <Notice title="Follow some artists first" action="Find artists" onAction={() => navigate({ page: 'section', id: 'artists' })}>
            Their new songs will show up here.
          </Notice>
        ) : (
          <>
            <div className="tab-row">
              {TABS.map((name) => (
                <button key={name} className={`pill-chip ${tab === name ? 'active' : ''}`} aria-pressed={tab === name} onClick={() => setTab(name)}>
                  {name}
                </button>
              ))}
            </div>
            {tab === 'Videos' ? (
              latest.failed ? <LoadError onRetry={latest.retry} /> : latest.data ? <TrackList tracks={latest.data} from="whats-new" /> : <RowSkeletons />
            ) : (
              <div className="news-list" key={tab}>
                {unread.length > 0 && (
                  <div className="news-group">
                    <h2>New</h2>
                    <button onClick={() => markRead()}>Mark all as read</button>
                  </div>
                )}
                {unread.map((a) => <AlertRow key={a.id} alert={a} big />)}
                {read.length > 0 && <div className="news-group"><h2>Earlier</h2></div>}
                {read.map((a) => <AlertRow key={a.id} alert={a} big />)}
                {shown.length === 0 && busy && <RowSkeletons count={4} />}
                {shown.length === 0 && !busy && <p className="page-intro news-none">Nothing in the last two months.</p>}
              </div>
            )}
          </>
        )}
      </div>
      <Footer />
    </div>
  );
};
