import React, { useEffect, useRef, useState } from 'react';
import { useApp, type EqBands } from '../context/AppContext';
import { clearSaved, makeBackup, restoreBackup } from '../storage';
import { forgetAlerts } from '../data/alerts';
import { forgetAnswers } from '../data/disk';
import { regionName, REGIONS } from '../data/regions';
import { desktop } from '../desktop';
import { DOWNLOADS, useUpdate, VERSION } from '../data/update';
import { SleepButton } from '../components/SleepButton';
import { showShortcuts } from '../components/Shortcuts';
import { forgetSearches } from '../data/searches';
import { useSleep } from '../audio/sleep';
import { hasOwnKey, hasYouTube } from '../data/youtube';
import { YouTubeKey } from '../components/YouTubeKey';
import { Avatar } from '../components/Avatar';
import { Footer } from '../components/Footer';
import { BellFilledIcon, DataIcon, InfoIcon, PictureIcon, ScreenIcon, SearchIcon, SlidersIcon, SparkleIcon } from '../components/Icons';

const EQ_LABELS = ['60Hz', '150Hz', '400Hz', '1KHz', '2.4KHz', '15KHz'];
const EQ_PRESETS: { name: string; gains: EqBands }[] = [
  { name: 'Flat', gains: [0, 0, 0, 0, 0, 0] },
  { name: 'Bass Boost', gains: [7, 5, 1, 0, 1, 2] },
  { name: 'Pop', gains: [-1, 2, 4, 4, 2, -1] },
  { name: 'Electronic', gains: [6, 4, 0, 2, 5, 6] },
  { name: 'Vocal', gains: [-2, -1, 3, 5, 4, 1] },
  { name: 'Late Night', gains: [4, 2, 0, -1, -2, -3] },
];

const Switch: React.FC<{ label: string; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }> = ({ label, on, onChange, disabled }) => (
  <button role="switch" aria-checked={on} aria-label={label} disabled={disabled} className={`pref-switch ${on ? 'on' : ''}`} onClick={() => onChange(!on)}>
    <span className="pref-switch-thumb" />
  </button>
);

/** A few choices side by side; the white tile slides to the chosen one */
function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (value: T) => void }) {
  const at = options.findIndex(([id]) => id === value);
  return (
    <div className="choice" role="radiogroup" aria-label={label} style={{ '--n': options.length, '--at': at } as React.CSSProperties}>
      <span className="choice-tile" />
      {options.map(([id, name]) => (
        <button key={id} role="radio" aria-checked={id === value} onClick={() => onChange(id)}>
          {name}
        </button>
      ))}
    </div>
  );
}

const Equalizer: React.FC = () => {
  const { settings, setEqBand, applyEqPreset } = useApp();
  const points = settings.eqBands.map((gain, i) => [50 + i * 100, 68 - gain * 5] as const);
  const line = points.reduce((d, [x, y], i) => {
    if (i === 0) return `M0 ${y} L${x} ${y}`;
    const [px, py] = points[i - 1];
    return `${d} C${px + 45} ${py} ${x - 45} ${y} ${x} ${y}`;
  }, '') + ` L600 ${points[5][1]}`;
  return (
    <div className="eq-box">
      <div className="eq-presets">
        {EQ_PRESETS.map((p) => (
          <button key={p.name} className={`pill-chip ${p.gains.every((g, i) => g === settings.eqBands[i]) ? 'active' : ''}`} onClick={() => applyEqPreset(p.gains, p.name)}>
            {p.name}
          </button>
        ))}
      </div>
      <div className="eq-graph">
        <svg viewBox="0 0 600 136" preserveAspectRatio="none" aria-hidden="true">
          <path className="eq-zero" d="M0 68H600" />
          <path className="eq-fill" d={`${line} V136 H0 Z`} />
          <path className="eq-line" d={line} />
        </svg>
        {EQ_LABELS.map((label, i) => (
          <div key={label} className="eq-col">
            <input
              type="range" min={-12} max={12} step={1} value={settings.eqBands[i]} className="eq-slide"
              aria-label={`${label} equalizer band`}
              onChange={(e) => setEqBand(i, Number(e.target.value))}
              onDoubleClick={() => setEqBand(i, 0)}
            />
            <span className="eq-gain">{settings.eqBands[i] > 0 ? '+' : ''}{settings.eqBands[i]}</span>
            <span className="eq-name">{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

interface Row {
  label: string;
  hint?: string;
  /** Other words someone may search for */
  words?: string;
  control?: React.ReactNode;
  /** Goes under the label, full width */
  below?: React.ReactNode;
}
interface Group {
  id: string;
  title: string;
  icon: React.FC<{ size?: number }>;
  rows: Row[];
}

export const PreferencesPage: React.FC = () => {
  const { settings, updateSettings, libraryView, setLibraryView, region, setRegion, displayName, navigate, hiddenCount, showHidden, history, forgetHistory, showToast } = useApp();
  const [confirming, setConfirming] = useState<'history' | 'all' | null>(null);
  const [search, setSearch] = useState('');
  const update = useUpdate();
  const { at: sleepsAt, afterSong, minutesLeft } = useSleep();
  const [active, setActive] = useState('quality');
  const [permission, setPermission] = useState(() => ('Notification' in window ? Notification.permission : 'denied'));
  const page = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);

  const flip = (key: 'evenVolume' | 'keepPlaying' | 'playInBackground' | 'showNowPlayingOnPlay' | 'showCanvas' | 'enableContextShortcuts' | 'calm' | 'learn' | 'alertReleases' | 'alertPicks' | 'alertPopups', label: string, off?: boolean) => (
    <Switch label={label} on={off ? !settings[key] : settings[key]} onChange={(on) => updateSettings({ [key]: off ? !on : on })} />
  );
  /** Asks a second time, in place */
  const sure = (what: 'history' | 'all', ask: string, yes: string, run: () => void) =>
    confirming === what ? (
      <div className="confirm-row">
        <button className="follow-outline-btn" onClick={() => setConfirming(null)}>Keep it</button>
        <button className="danger-btn" onClick={() => { setConfirming(null); run(); }}>{yes}</button>
      </div>
    ) : (
      <button className="follow-outline-btn" onClick={() => setConfirming(what)}>{ask}</button>
    );

  const download = () => {
    const name = `tunebox-backup-${new Date().toISOString().slice(0, 10)}.json`;
    if (desktop?.save) return desktop.save(name, makeBackup());
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([makeBackup()], { type: 'application/json' }));
    link.download = name;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    showToast('Backup saved to your downloads');
  };
  const restore = async (chosen: File | undefined) => {
    if (!chosen) return;
    const text = await chosen.text().catch(() => '');
    // Checked now, but written after the app's own save on the way out, which would undo it
    let isBackup = false;
    try {
      isBackup = (JSON.parse(text) as { type?: string }).type === 'TuneBox backup';
    } catch {
      // Not even JSON
    }
    if (!isBackup) return showToast("That file isn't a TuneBox backup", 'problem');
    window.addEventListener('pagehide', () => restoreBackup(text));
    window.location.reload();
  };

  const groups: Group[] = [
    {
      id: 'quality', title: 'Quality', icon: PictureIcon,
      rows: [
        {
          label: 'Pictures', hint: 'Best always loads photos and covers at full sharpness. Data saver uses much less internet, for videos too.', words: 'image photo cover resolution hd data',
          control: <Choice label="Pictures" value={settings.pictures} options={[['best', 'Best'], ['auto', 'Automatic'], ['saver', 'Data saver']]} onChange={(pictures) => updateSettings({ pictures })} />,
        },
        {
          label: 'Famous songs play as', hint: 'Album sound is the clean studio recording. Music video can have extra scenes and talking.', words: 'music sound audio quality video version',
          control: <Choice label="Famous songs play as" value={settings.songVersion} options={[['album', 'Album sound'], ['video', 'Music video']]} onChange={(songVersion) => updateSettings({ songVersion })} />,
        },
        ...(hasYouTube && !hasOwnKey ? [] : [{ label: 'Your YouTube key', hint: 'Turns on charts, search and albums by famous artists. Free, saved only on this device, and not part of a backup.', words: 'api google trending famous', below: <YouTubeKey /> }]),
        { label: 'Sound quality', hint: 'Independent songs always play at the highest quality Audius has. Videos play in up to 1080p when your internet can carry it.', words: 'audio streaming kbps bitrate', control: <span className="prefs-value">Always highest</span> },
      ],
    },
    {
      id: 'sound', title: 'Sound', icon: SlidersIcon,
      rows: [
        { label: 'Equalizer', hint: 'For independent songs. YouTube doesn’t let other apps change its sound.', words: 'bass treble eq preset', below: <Equalizer /> },
        { label: 'Same volume for every song', hint: 'Brings quiet and loud songs closer together. For independent songs.', words: 'normalize even loud', control: flip('evenVolume', 'Same volume for every song') },
        { label: 'Sleep timer', hint: afterSong ? 'Stops after this song.' : sleepsAt ? `Stops in ${minutesLeft} ${minutesLeft === 1 ? 'minute' : 'minutes'}, getting quieter at the end.` : 'Stops the music by itself, for falling asleep to. Also the moon next to the player.', words: 'night stop moon', control: <SleepButton size={20} /> },
        { label: 'Never-ending music', hint: 'When your songs run out, play similar ones picked for you.', words: 'autoplay keep playing', control: flip('keepPlaying', 'Never-ending music') },
        ...(desktop ? [{ label: desktop.phone ? 'Keep playing when I leave TuneBox' : 'Keep playing when I close the window', hint: desktop.phone ? 'Songs play on with the screen off. Videos move to a small floating window.' : 'Songs play on from the TuneBox icon near the clock. Videos move to a small window in the corner.', words: 'background tray minimize', control: flip('playInBackground', 'Keep playing when I close the window') }] : []),
      ],
    },
    {
      id: 'alerts', title: 'Alerts', icon: BellFilledIcon,
      rows: [
        { label: 'New music by artists you follow', hint: 'TuneBox looks when you open it and every two hours while it’s open.', words: 'notification release update', control: flip('alertReleases', 'New music by artists you follow') },
        { label: 'A song for you every day', hint: 'One suggestion a day, with the reason.', words: 'notification suggestion daily', control: flip('alertPicks', 'A song for you every day') },
        { label: 'Show cards on screen', hint: 'Slides in at the top. When off, alerts only wait behind the bell.', words: 'notification popup', control: flip('alertPopups', 'Show cards on screen') },
        ...('Notification' in window ? [{
          label: 'Notify me outside TuneBox',
          hint: permission === 'denied' ? 'Your browser is blocking notifications for this site. Allow them in the browser’s site settings first.' : 'Through your computer or phone, while TuneBox is open in another tab.', words: 'notification system desktop phone',
          control: (
            <Switch
              label="Notify me outside TuneBox" disabled={permission === 'denied'} on={settings.alertSystem && permission === 'granted'}
              onChange={(on) => {
                if (!on || permission === 'granted') return updateSettings({ alertSystem: on });
                void Notification.requestPermission().then((answer) => {
                  setPermission(answer);
                  updateSettings({ alertSystem: answer === 'granted' });
                });
              }}
            />
          ),
        }] : []),
      ],
    },
    {
      id: 'picks', title: 'Suggestions', icon: SparkleIcon,
      rows: [
        { label: 'Learn from what I play', hint: 'Turn off to listen privately: nothing you play is remembered.', words: 'private history taste recommendations', control: flip('learn', 'Learn from what I play') },
        ...(hasYouTube ? [{
          label: 'Country', hint: 'For trending songs, popular albums and finding local music.', words: 'region location trending language',
          control: (
            <select className="prefs-select" aria-label="Country" value={region} onChange={(e) => setRegion(e.target.value)}>
              {REGIONS.map((code) => <option key={code} value={code}>{regionName(code)}</option>)}
            </select>
          ),
        }] : []),
        {
          label: 'Songs and artists you said no to', hint: hiddenCount > 0 ? `${hiddenCount} hidden from suggestions.` : 'None yet. Choose “Not for me” on a song to hide it.', words: 'hidden blocked not for me',
          control: hiddenCount > 0 && <button className="follow-outline-btn" onClick={showHidden}>Allow all again</button>,
        },
        { label: 'Your taste', hint: 'See what TuneBox has learned about you.', words: 'profile genres', control: <button className="follow-outline-btn" onClick={() => navigate({ page: 'profile' })}>Open profile</button> },
      ],
    },
    {
      id: 'display', title: 'Display', icon: ScreenIcon,
      rows: [
        { label: 'Animations', hint: 'Calm turns off nearly all movement.', words: 'motion reduce smooth', control: <Choice label="Animations" value={settings.calm ? 'calm' : 'full'} options={[['full', 'Full'], ['calm', 'Calm']]} onChange={(v) => updateSettings({ calm: v === 'calm' })} /> },
        { label: 'Moving cover', hint: 'The big cover slowly moves while a song plays.', words: 'canvas', control: flip('showCanvas', 'Moving cover') },
        { label: 'Open the side panel when a song starts', words: 'now playing', control: flip('showNowPlayingOnPlay', 'Open the side panel when a song starts') },
        { label: 'Compact library', hint: 'Show Your Library as a short text list.', control: <Switch label="Compact library" on={libraryView === 'compact-list'} onChange={(on) => setLibraryView(on ? 'compact-list' : 'default-list')} /> },
        ...(desktop?.phone ? [] : [{ label: 'Keyboard shortcuts', hint: 'Space plays and pauses, Ctrl and K searches. Press ? any time for the whole list.', words: 'keys hotkeys', control: <button className="follow-outline-btn" onClick={() => showShortcuts(true)}>Show all</button> }]),
        { label: 'Keyboard shortcuts in menus', hint: 'Press the letter next to an item while its menu is open.', control: flip('enableContextShortcuts', 'Keyboard shortcuts in menus') },
      ],
    },
    {
      id: 'data', title: 'Your data', icon: DataIcon,
      rows: [
        {
          label: 'Version', hint: update ? `You have ${VERSION}. TuneBox ${update.version} is ready.` : desktop ? `TuneBox ${VERSION}. New versions show up on the home page.` : `TuneBox ${VERSION}. Also for Windows and Android.`, words: 'update new download app',
          control: (update || !desktop) && <a className="follow-outline-btn" href={update?.url ?? DOWNLOADS} target="_blank" rel="noreferrer">{update ? 'Download' : 'Get the app'}</a>,
        },
        { label: 'Save a backup', hint: 'Likes, playlists, library, history and settings in one file, to keep or move to another device.', words: 'export download', control: <button className="follow-outline-btn" onClick={download}>Save file</button> },
        {
          label: 'Bring back a backup', hint: 'Replaces what is on this device now.', words: 'import restore upload',
          control: (
            <>
              <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => void restore(e.target.files?.[0])} />
              <button className="follow-outline-btn" onClick={() => file.current?.click()}>Choose file</button>
            </>
          ),
        },
        ...(history.length > 0 ? [{ label: 'Clear listening history', hint: 'Suggestions start over. Likes, follows and playlists stay.', words: 'delete forget', control: sure('history', 'Clear history', 'Clear it', () => { forgetHistory(); forgetSearches(); showToast('Listening history cleared'); }) }] : []),
        {
          label: 'Delete everything', hint: 'All that TuneBox saved on this device. This can’t be undone.', words: 'reset remove data',
          control: sure('all', 'Delete my data', 'Delete it all', () => {
            forgetAlerts();
            forgetAnswers();
            // Runs after the app's own save on the way out, so nothing is written back
            window.addEventListener('pagehide', clearSaved);
            window.location.reload();
          }),
        },
      ],
    },
  ];

  const wanted = search.trim().toLowerCase();
  const shown = groups
    .map((g) => ({ ...g, rows: wanted ? g.rows.filter((r) => `${g.title} ${r.label} ${r.hint ?? ''} ${r.words ?? ''}`.toLowerCase().includes(wanted)) : g.rows }))
    .filter((g) => g.rows.length > 0);

  // The menu follows what is on screen
  useEffect(() => {
    const panel = page.current?.closest('.main-panel');
    if (!panel) return;
    const onScroll = () => {
      const cards = [...page.current!.querySelectorAll<HTMLElement>('.set-card')];
      const top = panel.getBoundingClientRect().top + 160;
      const atEnd = panel.scrollTop + panel.clientHeight >= panel.scrollHeight - 4;
      const now = atEnd && panel.scrollTop > 0 ? cards[cards.length - 1] : [...cards].reverse().find((c) => c.getBoundingClientRect().top <= top);
      setActive((now ?? cards[0])?.dataset.group ?? '');
    };
    panel.addEventListener('scroll', onScroll, { passive: true });
    return () => panel.removeEventListener('scroll', onScroll);
  }, []);
  const jump = (id: string) => page.current?.querySelector(`[data-group="${id}"]`)?.scrollIntoView({ behavior: settings.calm ? 'auto' : 'smooth', block: 'start' });

  return (
    <div className="page" ref={page}>
      <div className="set-page">
        <aside className="set-side">
          <h1>Settings</h1>
          <label className="set-search">
            <SearchIcon size={16} />
            <input type="text" placeholder="Find a setting" aria-label="Find a setting" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <nav className="set-nav" aria-label="Settings sections">
            {shown.map(({ id, title, icon: Glyph }) => (
              <button key={id} className={active === id && !wanted ? 'active' : ''} aria-current={active === id || undefined} onClick={() => jump(id)}>
                <Glyph size={18} />
                {title}
              </button>
            ))}
          </nav>
          <button className="set-me" onClick={() => navigate({ page: 'profile' })}>
            <Avatar />
            <span>
              <strong>{displayName}</strong>
              View profile
            </span>
          </button>
        </aside>

        <div className="set-main">
          {shown.length === 0 && (
            <div className="set-none">
              <InfoIcon size={22} />
              No setting matches “{search.trim()}”.
              <button className="follow-outline-btn" onClick={() => setSearch('')}>Show all</button>
            </div>
          )}
          {shown.map(({ id, title, icon: Glyph, rows }) => (
            <section key={id} className="set-card" data-group={id} aria-label={title}>
              <h2>
                <span className="set-icon"><Glyph size={18} /></span>
                {title}
              </h2>
              {rows.map((row) => (
                <div key={row.label} className={`set-row ${row.below ? 'tall' : ''}`}>
                  <div className="set-words">
                    <div className="set-label">{row.label}</div>
                    {row.hint && <div className="set-hint">{row.hint}</div>}
                  </div>
                  {row.control && <div className="set-control">{row.control}</div>}
                  {row.below}
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
      <Footer />
    </div>
  );
};
