import React, { useEffect, useRef } from 'react';
import { PlayPauseIcon } from './PlayPause';
import { useApp } from '../context/AppContext';
import { addPick, closePopup, lookForNew, markRead, popUp, useAlerts, usePopups, wantsPick } from '../data/alerts';
import { catalog, type Release } from '../data/catalog';
import { artistStore, collectionStore, trackStore } from '../data/entities';
import { timeAgo } from '../data/moment';
import { catalogIdOf, music } from '../data/music';
import { mainArtist, nameKey, plainTitle } from '../data/names';
import { fit } from '../data/pictures';
import { forYou, forYouKey } from '../data/recommend';
import { EMPTY_COVER, type Track } from '../data/types';
import { pressable } from '../hooks/pressable';
import { fetchQuery } from '../hooks/useQuery';
import type { Alert } from '../storage';
import { ArtistPic, Pic } from './Pic';
import { CloseIcon, PlayIcon, SettingsGearIcon, SparkleIcon } from './Icons';

/** What an alert is about: its album in the catalogue, or else the song itself */
async function findRelease(alert: Alert): Promise<{ album: Release | null; song: Track | null }> {
  const title = nameKey(plainTitle(alert.title));
  const by = nameKey(mainArtist(alert.artist));
  const isIt = (r: Release) => nameKey(plainTitle(r.title)) === title && nameKey(r.creator).includes(by);
  const query = `${alert.artist} ${plainTitle(alert.title)}`;
  const found = await catalog.search(query);
  const album = found.albums.find(isIt);
  if (album) return { album, song: null };
  const [artist] = await artistStore.load([alert.artistId]);
  const place = artist && (await catalogIdOf(artist));
  const theirs = place && (await catalog.artistReleases(place)).find(isIt);
  if (theirs) return { album: theirs, song: null };
  // Film songs are often filed under the film or its composer, with the singers after
  const isSong = (t: Track) => nameKey(plainTitle(t.title)) === title && nameKey(t.artist).includes(by);
  const song = found.tracks.find(isSong) ?? (await catalog.find(query, 'home', isSong)) ?? (await catalog.find(plainTitle(alert.title), 'home', isSong)) ?? null;
  return { album: null, song };
}

/** What an alert says and does. Songs from Audius are saved as an ID only, so they are filled in here. */
function useAlert(alert: Alert) {
  const { navigate, playTrack, isPlayingFrom, togglePlay, setSearchQuery, showToast } = useApp();
  const [song] = trackStore.useMany(alert.trackId ? [alert.trackId] : []).items;
  const title = alert.title || song?.title || '';
  const artist = alert.artist || song?.artist || '';
  const from = `alert:${alert.id}`;
  const playing = isPlayingFrom(from);
  const release = () => fetchQuery(`alert-release:${alert.id}`, () => findRelease(alert)).catch(() => ({ album: null, song: null }));
  const kind = alert.kind === 'pick' ? 'Picked for you' : alert.type === 'album' ? 'New album' : alert.type === 'single' ? 'New single' : 'New song';

  const open = async () => {
    markRead(alert.id);
    closePopup(alert.id);
    if (alert.trackId) return navigate({ page: 'track', id: alert.trackId });
    const { album, song: single } = await release();
    if (album) {
      collectionStore.add([album]);
      return navigate({ page: 'album', id: album.id });
    }
    if (single) {
      trackStore.add([single]);
      return navigate({ page: 'track', id: single.id });
    }
    setSearchQuery(`${artist} ${title}`);
    navigate({ page: 'search' });
  };
  const play = async () => {
    markRead(alert.id);
    if (playing) return togglePlay();
    let songs: Track[] = song ? [song] : [];
    if (!alert.trackId) {
      const { album, song: single } = await release();
      songs = album ? await music.collectionTracks(album.id).catch(() => []) : single ? [single] : [];
    }
    if (songs[0]) playTrack(songs[0], songs, from);
    else {
      // Not in the catalogue yet: look for it instead of giving up
      showToast(`Looking for "${title}"`, 'info');
      setSearchQuery(`${artist} ${title}`);
      navigate({ page: 'search' });
    }
  };
  return { title, artist, kind, picture: alert.picture || song?.coverUrl || EMPTY_COVER, open: () => void open(), play: () => void play(), playing, when: timeAgo(alert.released) };
}

export const AlertRow: React.FC<{ alert: Alert; big?: boolean }> = ({ alert, big }) => {
  const { title, artist, kind, picture, open, play, playing, when } = useAlert(alert);
  if (!title) return null;
  return (
    <div className={`alert-row ${big ? 'big' : ''} ${alert.read ? '' : 'unread'}`} {...pressable(open, `${kind}: ${title} by ${artist}`)}>
      <span className="alert-cover">
        <Pic src={picture} width={big ? 96 : 56} />
      </span>
      <span className="alert-words">
        <span className="alert-kind">
          {alert.kind === 'pick' && <SparkleIcon size={12} />}
          {kind}
          <span className="alert-when">{when}</span>
        </span>
        <span className="alert-title">{title}</span>
        <span className="alert-artist">{alert.kind === 'pick' && alert.text ? `${artist}. ${alert.text}.` : artist}</span>
      </span>
      <button
        className="alert-play"
        aria-label={`${playing ? 'Pause' : 'Play'} ${title}`}
        onClick={(e) => {
          e.stopPropagation();
          play();
        }}
      >
        <PlayPauseIcon playing={playing} size={16} />
      </button>
    </div>
  );
};

/** What the bell opens */
export const AlertsPanel: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { navigate, library } = useApp();
  const alerts = useAlerts();
  const popups = usePopups();
  // The same news is in this list
  useEffect(() => popups.forEach((a) => closePopup(a.id)), [popups]);
  const unread = alerts.filter((a) => !a.read);
  const read = alerts.filter((a) => a.read);
  const go = (page: 'whats-new' | 'preferences') => {
    onClose();
    navigate({ page });
  };
  const follows = library.some((e) => e.kind === 'artist');
  return (
    <div className="alerts-panel" role="dialog" aria-label="Alerts" onClick={(e) => (e.target as Element).closest('.alert-row') && !(e.target as Element).closest('.alert-play') && onClose()}>
      <div className="alerts-head">
        <h2>Alerts</h2>
        {unread.length > 0 && <button onClick={() => markRead()}>Mark all as read</button>}
        <button className="lib-icon-btn" aria-label="Alert settings" title="Alert settings" onClick={() => go('preferences')}>
          <SettingsGearIcon size={18} />
        </button>
      </div>
      <div className="alerts-list">
        {alerts.length === 0 && (
          <div className="alerts-empty">
            <strong>{follows ? 'Nothing new right now' : 'Follow artists you like'}</strong>
            {follows ? 'New music by artists you follow shows up here.' : 'TuneBox tells you here when they put out new music.'}
          </div>
        )}
        {unread.length > 0 && <h3>New</h3>}
        {unread.slice(0, 12).map((a) => <AlertRow key={a.id} alert={a} />)}
        {read.length > 0 && <h3>Earlier</h3>}
        {read.slice(0, 12).map((a) => <AlertRow key={a.id} alert={a} />)}
      </div>
      <button className="alerts-all" onClick={() => go('whats-new')}>
        See all new music
      </button>
    </div>
  );
};

const POPUP_MS = 9000;
const Popup: React.FC<{ alert: Alert }> = ({ alert }) => {
  const { title, artist, kind, picture, open, play, playing } = useAlert(alert);
  const [artistInfo] = artistStore.useMany([alert.artistId]).items;
  if (!title) return null;
  return (
    <div className="alert-popup" {...pressable(open, `${kind}: ${title}`)}>
      <span className="alert-cover">
        <Pic src={picture} width={64} loading="eager" />
        {artistInfo && alert.kind === 'release' && <ArtistPic artist={artistInfo} width={26} className="alert-face" />}
      </span>
      <span className="alert-words">
        <span className="alert-kind">
          {alert.kind === 'pick' && <SparkleIcon size={12} />}
          {kind}
        </span>
        <span className="alert-title">{title}</span>
        <span className="alert-artist">{alert.kind === 'pick' && alert.text ? alert.text : artist}</span>
      </span>
      <button
        className="alert-play"
        aria-label={`${playing ? 'Pause' : 'Play'} ${title}`}
        onClick={(e) => {
          e.stopPropagation();
          play();
          closePopup(alert.id);
        }}
      >
        <PlayIcon size={16} />
      </button>
      <button
        className="alert-close"
        aria-label="Close"
        onClick={(e) => {
          e.stopPropagation();
          closePopup(alert.id);
        }}
      >
        <CloseIcon size={12} />
      </button>
      {/* Runs out while nobody points at it, then closes the card */}
      <span className="alert-timer" style={{ animationDuration: `${POPUP_MS}ms` }} onAnimationEnd={() => closePopup(alert.id)} />
    </div>
  );
};

const LOOK_MS = 10 * 60 * 1000;
/** Looks for new music and a song for today, and shows what it finds */
export const AlertWatch: React.FC<{ /** No cards on screen right now, as they would cover the video */ quiet: boolean }> = ({ quiet }) => {
  const { library, settings, signals, region } = useApp();
  const popups = usePopups();
  const followed = library.filter((e) => e.kind === 'artist').map((e) => e.id).join(',');
  const { alertReleases, alertPicks, alertPopups, alertSystem } = settings;
  const latest = useRef({ signals, region, alertPopups, alertSystem });
  latest.current = { signals, region, alertPopups, alertSystem };

  useEffect(() => {
    const tell = (alerts: Alert[]) => {
      if (alerts.length === 0) return;
      if (latest.current.alertPopups) popUp(alerts.slice(0, 2));
      if (latest.current.alertSystem && document.hidden && 'Notification' in window && Notification.permission === 'granted') {
        alerts.slice(0, 2).forEach((a) => {
          if (!a.title) return;
          const note = new Notification(a.kind === 'pick' ? `Try "${a.title}"` : `New from ${a.artist}`, { body: a.kind === 'pick' ? a.text : a.title, icon: a.picture ? fit(a.picture, 128) : EMPTY_COVER, tag: a.id });
          note.onclick = () => window.focus();
        });
      }
    };
    const look = async () => {
      if (alertReleases) tell(await lookForNew(followed ? followed.split(',') : []).catch(() => []));
      if (alertPicks && wantsPick()) {
        const { signals: read, region: place } = latest.current;
        const taste = read();
        const made = await fetchQuery(forYouKey(taste, place), () => forYou(taste, place)).catch(() => null);
        const pick = made?.picks[0];
        if (pick && wantsPick()) {
          const { track, why } = pick;
          trackStore.add([track]);
          tell([addPick({ trackId: track.id, title: track.title, artist: track.artist, artistId: track.artistId, picture: track.wide ? track.thumbUrl : track.coverUrl, why })]);
        }
      }
    };
    // After the page itself has loaded
    const first = window.setTimeout(() => void look(), 5000);
    const again = window.setInterval(() => void look(), LOOK_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(again);
    };
  }, [followed, alertReleases, alertPicks]);

  return popups.length > 0 && !quiet ? <div className="alert-popups" role="status">{popups.map((a) => <Popup key={a.id} alert={a} />)}</div> : null;
};
