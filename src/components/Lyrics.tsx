import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { PanelSkeleton } from './Feedback';
import { useApp } from '../context/AppContext';
import { player } from '../audio/playback';
import { bestLyrics, hasLyrics, lyricsEntries, toBlocks, type LyricBlock, type LyricLine, type Lyrics } from '../data/lyrics';
import { usePictures } from '../data/covers';
import type { Track } from '../data/types';
import { useQuery } from '../hooks/useQuery';
import { useSongTime, useStage } from '../hooks/useSongTime';
import { useSettled } from '../hooks/useSettled';
import { hasShift, loadLyricSize, loadLyricView, loadShift, onShift, saveLyricSize, saveLyricView, saveShift } from '../storage';
import { useTint } from './Cover';
import { Notice } from './Feedback';
import { ExpandArrowsIcon } from './Icons';
import { Footer } from './Footer';
import { LyricsMotion } from './LyricsMotion';

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function useLyrics(track: Track | null) {
  // Not for songs that are only being skipped past
  const settled = useSettled(track?.id ?? '', 450);
  const query = useQuery(hasLyrics && track && settled === track.id ? `lyrics:${track.id}` : null, () => lyricsEntries(track!));
  // Chosen again once the player knows how long the video really is
  const length = track?.durationSec ?? 0;
  const lyrics = useMemo(() => (query.data ? bestLyrics(query.data, length) : undefined), [query.data, length]);
  return { lyrics, loading: query.data === undefined && !query.failed && hasLyrics && !!track, failed: query.failed, retry: query.retry };
}

/** A video this much longer than the song has a story or an intro in it, so the times can't be right */
const TOO_FAR = 6;
function useShift(id: string, lyrics: Lyrics | null | undefined) {
  const shift = useSyncExternalStore(onShift, () => loadShift(id));
  const isSet = useSyncExternalStore(onShift, () => hasShift(id));
  return { shift, needsHelp: !!lyrics?.synced && lyrics.off > TOO_FAR && !isSet };
}
/** Times are set by clicking the line that is heard; people click a moment after they hear it */
const heardNow = (line: LyricLine) => Math.round((line.at + 0.2 - player.now()) * 100) / 100;

/* ------------------------------------------------------------------ Following the song */
/** The next text takes its place in the breath before it, and has stopped moving when the voice starts */
const lead = (lines: LyricLine[], i: number) => Math.min(0.9, Math.max(0.25, lines[i].at - (lines[i - 1]?.end ?? -9)));

interface LineProps {
  line: LyricLine;
  /** Where it is: still to come, being sung, or done */
  place: 'later' | 'now' | 'past';
  shift: number;
  /** How many lines away from the one being sung, up to 9: beyond that they needn't be redrawn */
  away?: number;
  onPick?: React.RefObject<((line: LyricLine) => void) | undefined>;
}

const near = (away: number) => Math.max(-9, Math.min(9, away));

const Line: React.FC<LineProps> = memo(({ line, place, shift, away = 0, onPick }) => {
  const box = useRef<HTMLDivElement>(null);
  const rows = 'rows' in line ? (line as LyricBlock).rows : [0];
  return (
    <div ref={box} className={`lyric ${place}`} data-far={Math.abs(away) > 3 || undefined} data-away={Math.abs(away)} onClick={onPick && (() => onPick.current?.(line))}>
      {place === 'now' && <Painter box={box} line={line} shift={shift} />}
      {rows.map((start, r) => (
        <span className="lyric-row" key={start}>
          {line.words.slice(start, rows[r + 1]).map((word, i) => (
            <React.Fragment key={i}>
              <span className={`word ${word.echo ? 'echo' : ''}`}>{word.text}</span>{' '}
            </React.Fragment>
          ))}
        </span>
      ))}
    </div>
  );
});
Line.displayName = 'Line';

/** Lights the words of the line being sung. Works on the page directly: React would be too slow at this rate. */
const Painter: React.FC<{ box: React.RefObject<HTMLDivElement | null>; line: LyricLine; shift: number }> = ({ box, line, shift }) => {
  const states = useRef<string[]>([]);
  useEffect(() => {
    const element = box.current;
    return () => {
      states.current = [];
      element?.querySelectorAll<HTMLElement>('.word').forEach((el) => {
        el.classList.remove('on', 'done');
      });
    };
  }, [box, line]);

  useSongTime((time) => {
    const words = box.current?.getElementsByClassName('word') as HTMLCollectionOf<HTMLElement> | undefined;
    if (!words) return;
    line.words.forEach((word, i) => {
      const el = words[i];
      if (!el) return;
      const state = time < word.at ? '' : time < word.end ? 'on' : 'done';
      if (state === (states.current[i] ?? '')) return;
      states.current[i] = state;
      el.classList.toggle('on', state === 'on');
      el.classList.toggle('done', state === 'done');
    });
  }, shift);
  return null;
};

/* ------------------------------------------------------------------ Flowing lines */
/** Three dots that fill up through a part with no singing */
const Break: React.FC<{ from: number; to: number; shift: number }> = ({ from, to, shift }) => {
  const box = useRef<HTMLDivElement>(null);
  useSongTime((time) => {
    const p = Math.max(0, Math.min(1, (time - from) / Math.max(0.1, to - from)));
    box.current?.style.setProperty('--p', p.toFixed(3));
  }, shift);
  return (
    <div className="lyric-break" ref={box} aria-hidden="true">
      <i />
      <i />
      <i />
    </div>
  );
};

/**
 * Made for reading. The text being sung is bright as a whole and stands still; words only change
 * color as they are sung. What comes next waits below it, and moves up once, before its turn.
 */
export const LyricsFlow: React.FC<{ lyrics: Lyrics; shift: number; tint: string; small?: boolean; size?: number; onLine?: (line: LyricLine) => void }> = ({
  lyrics, shift, tint, small, size = 1, onLine,
}) => {
  const lines = useMemo(() => toBlocks(lyrics.lines), [lyrics]);
  const { index, resting } = useStage(lines, shift, lead);
  const column = useRef<HTMLDivElement>(null);
  const pick = useRef(onLine);
  pick.current = onLine;
  const [top, setTop] = useState(0);
  // During a break the next line is already waiting in its place
  const focus = Math.max(0, resting ? index + 1 : index);

  useLayoutEffect(() => {
    const box = column.current!;
    const measure = () => {
      const line = box.querySelectorAll<HTMLElement>('.lyric')[focus];
      if (line) setTop(line.offsetTop);
    };
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(box);
    return () => watcher.disconnect();
  }, [focus, size]);

  return (
    <div className={`lyrics-flow ${small ? 'small' : ''}`} style={{ '--tint': tint, '--size': size } as React.CSSProperties}>
      <div className="lyrics-column" ref={column} style={{ '--y': `${-top}px` } as React.CSSProperties}>
        {lines.map((line, i) => (
          <Line
            key={i}
            line={line}
            place={i === index && !resting ? 'now' : i < focus ? 'past' : 'later'}
            away={near(i - focus)}
            shift={shift}
            onPick={onLine && pick}
          />
        ))}
      </div>
      {(resting || index < 0) && lines[index + 1] && <Break key={index} from={lines[index]?.end ?? 0} to={lines[index + 1].at} shift={shift} />}
    </div>
  );
};

/* ------------------------------------------------------------------ All lines */
const LyricsList: React.FC<{ lyrics: Lyrics; shift: number; follow: boolean; onLine: (line: LyricLine) => void }> = ({ lyrics, shift, follow, onLine }) => {
  const lines = useMemo(() => lyrics.lines.filter((l) => l.words.length > 0), [lyrics]);
  const { index } = useStage(lines, shift, lead);
  const box = useRef<HTMLDivElement>(null);
  const readingUntil = useRef(0);
  // Follow the song, unless someone is reading ahead
  useEffect(() => {
    if (index < 0 || !follow || Date.now() < readingUntil.current) return;
    box.current?.children[index]?.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
  }, [index, follow]);
  const reading = () => {
    readingUntil.current = Date.now() + 4000;
  };
  const pick = useRef<((line: LyricLine) => void) | undefined>(undefined);
  pick.current = (line) => {
    readingUntil.current = 0;
    onLine(line);
  };
  return (
    <div className="lyrics-list" ref={box} onWheel={reading} onTouchMove={reading}>
      {lines.map((line, i) => (
        <Line
          key={i}
          line={line}
          place={i === index ? 'now' : i < index ? 'past' : 'later'}
          away={near(i - index)}
          shift={shift}
          onPick={pick}
        />
      ))}
    </div>
  );
};

/* ------------------------------------------------------------------ Side panel card */
/** Adds a note where nobody sings for a while, so the card doesn't look stuck */
function withBreaks(lines: LyricBlock[]): LyricBlock[] {
  return lines.flatMap((line, i) => {
    const next = lines[i + 1];
    if (!next || next.at - line.end < 5) return [line];
    const at = line.end + 0.6;
    return [line, { at, end: next.at - 0.4, text: '♪', words: [{ text: '♪', at, end: next.at - 0.4, echo: false }], rows: [0] }];
  });
}

export const LyricsCard: React.FC<{ track: Track }> = ({ track }) => {
  const { navigate, seek } = useApp();
  const { lyrics, loading, failed, retry } = useLyrics(track);
  const { shift, needsHelp } = useShift(track.id, lyrics);
  const tint = useTint(usePictures(track).thumbUrl);
  const [open, setOpen] = useState(false);
  if (loading) return <PanelSkeleton kind="lyrics" />;
  if (failed) {
    return (
      <section className="lyrics-card lyrics-card-failed" style={{ '--tint': tint } as React.CSSProperties} aria-label="Lyrics">
        <div className="lyrics-card-head">Lyrics</div>
        <p className="lyrics-card-note">The lyrics didn&apos;t load.</p>
        <button className="follow-outline-btn" onClick={retry}>
          Try again
        </button>
      </section>
    );
  }
  if (!lyrics) return null;
  return (
    <section className={`lyrics-card ${open ? 'open' : ''}`} style={{ '--tint': tint } as React.CSSProperties} aria-label="Lyrics">
      <div className="lyrics-card-head">
        Lyrics
        <button className="lyrics-card-expand" aria-label="Open the lyrics page" title="Open the lyrics page" onClick={() => navigate({ page: 'lyrics' })}>
          <ExpandArrowsIcon size={15} />
        </button>
      </div>
      {!lyrics.synced && open && <p className="lyrics-card-note">These lyrics aren&apos;t timed to the song yet.</p>}
      {needsHelp && <p className="lyrics-card-note">This video is longer than the song. Click the line you hear, and the lyrics will follow.</p>}
      {needsHelp ? (
        <div className="lyrics-window plain pick-line">
          {lyrics.lines.filter((l) => l.text).map((line, i) => (
            <button key={i} className="lyric plain" onClick={() => saveShift(track.id, heardNow(line))}>
              {line.text}
            </button>
          ))}
        </div>
      ) : lyrics.synced ? (
        <CardLines lyrics={lyrics} shift={shift} open={open} onLine={(line) => seek(Math.max(0, line.at - shift - 0.1))} />
      ) : (
        <div className="lyrics-window plain">
          {lyrics.lines.filter((l) => l.text).map((line, i) => (
            <span key={i} className="lyric plain">
              {line.text}
            </span>
          ))}
        </div>
      )}
      <button className="lyrics-more" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Show less' : 'Show more'}
      </button>
    </section>
  );
};

const CardLines: React.FC<{ lyrics: Lyrics; shift: number; open: boolean; onLine: (line: LyricLine) => void }> = ({ lyrics, shift, open, onLine }) => {
  const lines = useMemo(() => withBreaks(toBlocks(lyrics.lines)), [lyrics]);
  const { index } = useStage(lines, shift, lead);
  const list = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const pick = useRef(onLine);
  pick.current = onLine;
  useEffect(() => {
    const line = list.current?.children[Math.max(0, index)] as HTMLElement | undefined;
    // Opened, the line being sung sits a little down, so the ones before it can be seen too
    if (line) setTop(Math.max(0, line.offsetTop - (open ? 92 : 0)));
  }, [index, open]);
  return (
    <div className="lyrics-window">
      <div ref={list} style={{ transform: `translateY(${-top}px)` }}>
        {lines.map((line, i) => (
          <Line key={i} line={line} place={i === index ? 'now' : i < index ? 'past' : 'later'} away={near(i - index)} shift={shift} onPick={pick} />
        ))}
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ Full screen */
export const FullscreenLyrics: React.FC<{ track: Track }> = ({ track }) => {
  const { lyrics } = useLyrics(track);
  const tint = useTint(usePictures(track).thumbUrl);
  return lyrics?.synced ? (
    <div className="fs-lyrics">
      <LyricsMotion lyrics={lyrics} shift={loadShift(track.id)} tint={tint} small />
    </div>
  ) : null;
};

/* ------------------------------------------------------------------ The page */
type View = 'motion' | 'calm' | 'list' | 'timing';

export const LyricsPage: React.FC = () => {
  const { currentTrack, navigate } = useApp();
  if (!currentTrack) {
    return <Notice title="Play a song to see its lyrics" action="Find music" onAction={() => navigate({ page: 'home' })} />;
  }
  return <SongLyrics key={currentTrack.id} track={currentTrack} />;
};

const SongLyrics: React.FC<{ track: Track }> = ({ track }) => {
  const { seek, isPlaying } = useApp();
  const { lyrics, failed, retry } = useLyrics(track);
  const tint = useTint(usePictures(track).thumbUrl);
  const [view, setView] = useState<View>(() => (loadLyricView() === 'calm' ? 'calm' : 'motion'));
  const [size, setSize] = useState(loadLyricSize);
  const resize = (by: number) => {
    const next = Math.round(Math.max(0.6, Math.min(1.6, size + by)) * 10) / 10;
    setSize(next);
    saveLyricSize(next);
  };
  const { shift, needsHelp } = useShift(track.id, lyrics);
  const move = (to: number) => saveShift(track.id, Math.round(to * 100) / 100);
  // Nothing to follow yet: start by asking for the line that is heard
  const wasHelped = useRef(false);
  useEffect(() => {
    if (needsHelp) {
      wasHelped.current = true;
      setView('timing');
    } else if (wasHelped.current) {
      wasHelped.current = false;
      setView(loadLyricView() === 'calm' ? 'calm' : 'motion');
    }
  }, [needsHelp]);
  const isShow = lyrics?.synced === true && (view === 'motion' || view === 'calm');
  const jump = (line: LyricLine) => seek(Math.max(0, line.at - shift - 0.1));
  const choose = (next: View) => {
    setView(next);
    if (next === 'motion' || next === 'calm') saveLyricView(next);
  };

  return (
    <div className={`page lyrics-page ${isShow ? 'is-show' : ''}`} style={{ '--tint': tint } as React.CSSProperties}>
      <header className="lyrics-head">
        <div>
          <h1>{track.title}</h1>
          <p>{track.artist}</p>
        </div>
        {lyrics?.synced && (
          <div className="lyrics-tools">
            {isShow && (
              <>
                <button className="pill-chip" aria-label="Smaller text" title="Smaller text" disabled={size <= 0.6} onClick={() => resize(-0.1)}>
                  A−
                </button>
                <button className="pill-chip" aria-label="Bigger text" title="Bigger text" disabled={size >= 1.6} onClick={() => resize(0.1)}>
                  A+
                </button>
              </>
            )}
            {(['motion', 'calm', 'list', 'timing'] as const).map((name) => (
              <button key={name} className={`pill-chip ${view === name ? 'active' : ''}`} aria-pressed={view === name} onClick={() => choose(name)}>
                {{ motion: 'Motion', calm: 'Calm', list: 'All lines', timing: 'Fix timing' }[name]}
              </button>
            ))}
          </div>
        )}
      </header>

      {view === 'timing' && lyrics?.synced && (
        <div className="lyrics-timing">
          <p>
            {lyrics.off > 3 && `This video is ${Math.round(lyrics.off)} seconds longer or shorter than the timed song. `}
            Click the line you hear right now, then use the buttons for small changes.
          </p>
          <div>
            <button className="pill-chip" onClick={() => move(shift - 0.1)}>
              Later
            </button>
            <span>{shift === 0 ? '0s' : `${shift > 0 ? '+' : ''}${shift}s`}</span>
            <button className="pill-chip" onClick={() => move(shift + 0.1)}>
              Sooner
            </button>
            <button className="pill-chip" onClick={() => move(0)} disabled={shift === 0}>
              Reset
            </button>
          </div>
        </div>
      )}

      {failed ? (
        <Notice title="Can't load the lyrics" action="Try again" onAction={retry} />
      ) : lyrics === null ? (
        <Notice title="No lyrics for this song yet">It may have no words, or nobody has added them.</Notice>
      ) : !lyrics ? (
        <div className="lyrics-list skeleton" aria-hidden="true">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="bone line" style={{ width: `${45 + ((i * 37) % 45)}%`, height: 28, margin: '14px 0' }} />
          ))}
        </div>
      ) : isShow && view === 'motion' ? (
        <LyricsMotion lyrics={lyrics} shift={shift} tint={tint} size={size} onLine={jump} />
      ) : isShow ? (
        <LyricsFlow lyrics={lyrics} shift={shift} tint={tint} size={size} onLine={jump} />
      ) : lyrics.synced ? (
        <LyricsList
          lyrics={lyrics}
          shift={shift}
          follow={isPlaying && view === 'list'}
          // People click a moment after they hear it
          onLine={(line) => (view === 'timing' ? move(heardNow(line)) : jump(line))}
        />
      ) : (
        <div className="lyrics-list">
          {lyrics.lines.map((line, i) => (
            <p key={i} className="lyric plain">
              {line.text || '\u00a0'}
            </p>
          ))}
        </div>
      )}

      {lyrics && !isShow && (
        <>
          <p className="lyrics-source">
            Lyrics from{' '}
            <a href="https://lrclib.net" target="_blank" rel="noreferrer">
              LRCLIB
            </a>
            , added by its community.{lyrics.synced && !lyrics.exact && ' Only the lines are timed for this song, so the words are worked out.'}
          </p>
          <Footer />
        </>
      )}
    </div>
  );
};
