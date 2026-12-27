import { useSyncExternalStore } from 'react';
import { useApp } from '../context/AppContext';

const MAIN_MIN = 416;
export const LIBRARY = { min: 240, max: 480, strip: 84, collapseBelow: 180 };
export const PANEL = { min: 260, max: 520 };

const onResize = (notify: () => void) => {
  window.addEventListener('resize', notify);
  return () => window.removeEventListener('resize', notify);
};
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(Math.max(min, max), value));

/**
 * Side panel widths for this window. The user's sizes are kept as chosen and only
 * squeezed when the window can't fit them, so they come back when it grows again.
 */
export function usePanelSizes() {
  const { libraryWidth, panelWidth, sidebarMode, rightPanelMode } = useApp();
  const win = useSyncExternalStore(onResize, () => window.innerWidth);

  // 392 leaves 356 for the video, the narrowest that's 200 tall (YouTube's minimum) without black bars
  const [defaultPanel, defaultLibrary] = win >= 1280 ? [392, 340] : [300, 280];
  const canResizeLibrary = win >= 1024;
  const canResizePanel = win >= 861;
  const panelOpen = rightPanelMode !== 'hidden';
  const isStrip = !canResizeLibrary || sidebarMode === 'collapsed';

  const gaps = (win >= 1280 ? 14 : 10) * 4;
  const room = win - gaps - MAIN_MIN;
  const panelMax = Math.min(PANEL.max, room - (isStrip ? LIBRARY.strip : LIBRARY.min));
  const panel = clamp(panelWidth ?? defaultPanel, PANEL.min, panelMax);
  const libraryMax = Math.min(LIBRARY.max, room - (panelOpen ? panel : 0));
  const wantedLibrary = sidebarMode === 'expanded' ? 440 : (libraryWidth ?? defaultLibrary);
  const library = clamp(wantedLibrary, LIBRARY.min, libraryMax);

  return {
    panel,
    library,
    isStrip,
    canResizeLibrary,
    canResizePanel: canResizePanel && panelOpen,
    // What each edge can reach right now without squashing the page
    panelLimit: Math.min(PANEL.max, room - (isStrip ? LIBRARY.strip : library)),
    libraryLimit: libraryMax,
  };
}
