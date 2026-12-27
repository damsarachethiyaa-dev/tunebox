import React, { memo, useEffect, useMemo, useRef } from 'react';
import { toBlocks, type LyricBlock, type Lyrics } from '../data/lyrics';
import { useSongTime, useStage } from '../hooks/useSongTime';
import { LyricsScene } from './LyricsScene';

/**
 * Lyrics as motion graphics that can still be read. There are three places on screen, sung from top
 * to bottom and around again. When a text has been sung, the one after the next two flies into its
 * place and then stands still there for two whole turns. So the big moves are over seconds before
 * anyone has to read.
 */
const PLACES = ['high', 'middle', 'low'] as const;
const MOVES = ['reveal', 'zoom', 'hinge', 'sides', 'pop', 'turn', 'drop'] as const;

/** The next text is on screen anyway, so the change waits for the voice */
const lead = (lines: { at: number; end: number }[], i: number) => Math.min(0.3, Math.max(0.04, lines[i].at - (lines[i - 1]?.end ?? -9)));

/** Texts of more than three rows get smaller letters, so every place fits */
function fit(block: LyricBlock): number {
  const rows = block.rows.reduce((sum, start, r) => {
    const letters = block.words.slice(start, block.rows[r + 1]).reduce((n, w) => n + w.text.length + 1, 0);
    return sum + Math.ceil(letters / 34);
  }, 0);
  return rows <= 2 ? 1 : rows === 3 ? 0.84 : Math.max(0.55, 2.5 / rows);
}

interface BlockProps {
  block: LyricBlock;
  index: number;
  state: 'later' | 'next' | 'now' | 'out';
  shift: number;
  onWord: (el: HTMLElement, sec: number) => void;
  onPick?: React.RefObject<((line: LyricBlock) => void) | undefined>;
}

const Block: React.FC<BlockProps> = memo(({ block, index, state, shift, onWord, onPick }) => {
  const box = useRef<HTMLDivElement>(null);
  let count = 0;
  return (
    <div className={`motion-slot ${PLACES[index % PLACES.length]}`}>
      <div
        ref={box}
        className={`motion-text ${state}`}
        data-move={MOVES[(index * 3) % MOVES.length]}
        style={{ '--fit': fit(block), '--words': block.words.length } as React.CSSProperties}
        onClick={onPick && (() => onPick.current?.(block))}
      >
        <span className="motion-marker" aria-hidden="true" />
        {state === 'now' && <Follow box={box} block={block} shift={shift} onWord={onWord} />}
        {block.rows.map((start, r) => (
          <span className="motion-row" key={start} data-side={r % 2 ? 'right' : 'left'}>
            {block.words.slice(start, block.rows[r + 1]).map((word, i) => (
              <React.Fragment key={i}>
                <span className={`mw ${word.echo ? 'echo' : ''}`} style={{ '--i': Math.min(10, count++) } as React.CSSProperties}>
                  <span className="mw-move">
                    <span className="mw-sing">{word.text}</span>
                  </span>
                </span>{' '}
              </React.Fragment>
            ))}
          </span>
        ))}
      </div>
    </div>
  );
});
Block.displayName = 'Block';

/** Moves the marker from word to word and colors the ones that are done */
const Follow: React.FC<{ box: React.RefObject<HTMLDivElement | null>; block: LyricBlock; shift: number; onWord: BlockProps['onWord'] }> = ({
  box, block, shift, onWord,
}) => {
  const at = useRef(-2);
  useEffect(() => {
    at.current = -2;
  }, [block]);
  useSongTime((time) => {
    const text = box.current;
    if (!text) return;
    let i = -1;
    while (i + 1 < block.words.length && time >= block.words[i + 1].at) i++;
    // Stays on a word through small pauses, and leaves with the last one
    const isOver = i === block.words.length - 1 && time > block.words[i].end + 0.35;
    const key = isOver ? block.words.length : i;
    if (key === at.current) return;
    at.current = key;
    const words = text.getElementsByClassName('mw') as HTMLCollectionOf<HTMLElement>;
    for (let n = 0; n < words.length; n++) {
      words[n].classList.toggle('on', n === key);
      words[n].classList.toggle('done', n < key);
    }
    const marker = text.querySelector<HTMLElement>('.motion-marker')!;
    const word = words[key];
    marker.classList.toggle('shown', !!word);
    if (!word) return;
    const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = word;
    Object.assign(marker.style, { width: `${offsetWidth}px`, height: `${offsetHeight}px`, transform: `translate(${offsetLeft}px, ${offsetTop}px)` });
    if (time - block.words[key].at < 0.25) onWord(word, block.words[key].end - block.words[key].at);
  }, shift);
  return null;
};

/** Fills up through a part with no singing */
const Countdown: React.FC<{ from: number; to: number; shift: number }> = ({ from, to, shift }) => {
  const bar = useRef<HTMLSpanElement>(null);
  useSongTime((time) => {
    const p = Math.max(0, Math.min(1, (time - from) / Math.max(0.1, to - from)));
    if (bar.current) bar.current.style.transform = `scaleX(${p.toFixed(4)})`;
  }, shift);
  return (
    <div className="motion-countdown" aria-hidden="true">
      <span ref={bar} />
    </div>
  );
};

export const LyricsMotion: React.FC<{ lyrics: Lyrics; shift: number; tint: string; small?: boolean; size?: number; onLine?: (line: LyricBlock) => void }> = ({
  lyrics, shift, tint, small, size = 1, onLine,
}) => {
  const blocks = useMemo(() => toBlocks(lyrics.lines, 2, 84), [lyrics]);
  const { index, resting } = useStage(blocks, shift, lead);
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<LyricsScene | null>(null);
  const pick = useRef(onLine);
  pick.current = onLine;

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const drawing = new LyricsScene(canvas.current!);
    scene.current = drawing;
    return () => {
      drawing.stop();
      scene.current = null;
    };
  }, []);
  useEffect(() => {
    // The canvas can't read CSS colors like "oklch(from …)", so take the worked out one
    if (scene.current) scene.current.color = getComputedStyle(canvas.current!).color;
  }, [tint]);
  useEffect(() => {
    if (index >= 0) scene.current?.surge();
  }, [index]);

  const onWord = useRef((el: HTMLElement, sec: number) => {
    const { left, top, width, height } = el.getBoundingClientRect();
    scene.current?.word(left + width / 2, top + height / 2, Math.min(1, sec / 1.1));
  });

  const shown = [index - 1, index, index + 1, index + 2].filter((i) => i >= 0 && i < blocks.length);
  return (
    <div ref={root} className={`lyrics-motion ${small ? 'small' : ''}`} style={{ '--tint': tint, '--size': size } as React.CSSProperties}>
      <div className="motion-sky" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <canvas ref={canvas} aria-hidden="true" />
      <div className="motion-stage">
        {shown.map((i) => (
          <Block key={i} block={blocks[i]} index={i} state={i < index ? 'out' : i === index ? 'now' : i === index + 1 ? 'next' : 'later'} shift={shift} onWord={onWord.current} onPick={onLine && pick} />
        ))}
      </div>
      {(resting || index < 0) && blocks[index + 1] && <Countdown key={index} from={blocks[index]?.end ?? 0} to={blocks[index + 1].at} shift={shift} />}
    </div>
  );
};
