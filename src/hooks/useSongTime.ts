import { useEffect, useRef, useState } from 'react';
import { player } from '../audio/playback';
import type { LyricLine } from '../data/lyrics';

/** Runs on every frame with the exact song time */
export function useSongTime(run: (now: number) => void, shift: number) {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    let frame = 0;
    const loop = () => {
      // What is drawn now is seen a frame or two later
      latest.current(player.now() + shift + 0.012);
      frame = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(frame);
  }, [shift]);
}

/** The line being sung, or -1 before the first, and whether the singer is taking a break */
export function useStage(lines: LyricLine[], shift: number, lead: (lines: LyricLine[], i: number) => number) {
  const [stage, setStage] = useState({ index: -1, resting: false });
  const now = useRef(stage);
  useSongTime((time) => {
    let { index } = now.current;
    if (index >= lines.length || (index >= 0 && time < lines[index].at - lead(lines, index))) index = -1;
    while (index + 1 < lines.length && time >= lines[index + 1].at - lead(lines, index + 1)) index++;
    const from = lines[index]?.end ?? 0;
    const next = lines[index + 1]?.at ?? Infinity;
    const resting = next - from > 4.5 && time > from + 0.9 && next - time > 1.1;
    if (index === now.current.index && resting === now.current.resting) return;
    now.current = { index, resting };
    setStage(now.current);
  }, shift);
  return stage;
}
