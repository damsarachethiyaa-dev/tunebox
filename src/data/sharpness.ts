/**
 * How sharp a picture is, as a number: about 6 for a blurry one, 20 and up for a good one, 0 for a
 * plain color, and -1 if it can't be read. Some artists' official photos are blurry on purpose,
 * so the number of pixels alone says little.
 */
const SIDE = 320;
const TILE = 16;
const PATIENCE_MS = 9000;
/** Pictures below this aren't used while there is a better one */
export const SHARP = 12;

const known = new Map<string, Promise<number>>();
export function sharpnessOf(url: string): Promise<number> {
  const before = known.get(url);
  if (before) return before;
  const job = new Promise<number>((done) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    // In a quiet moment and one at a time, so scrolling stays smooth
    img.onload = () =>
      whenQuiet(() => {
        try {
          done(measure(img));
        } catch {
          done(-1);
        }
      });
    img.onerror = () => done(-1);
    window.setTimeout(() => done(-1), PATIENCE_MS);
    // Its own address: a copy saved without permission to be read can't be used here
    img.src = /dzcdn/.test(url) ? `${url}?read` : url;
  });
  known.set(url, job);
  return job;
}

const quiet: (() => void)[] = [];
function whenQuiet(work: () => void) {
  quiet.push(work);
  if (quiet.length === 1) nextQuiet();
}
function nextQuiet() {
  const run = () => {
    quiet[0]?.();
    quiet.shift();
    if (quiet.length > 0) nextQuiet();
  };
  if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 400 });
  else setTimeout(run, 16);
}

function measure(img: HTMLImageElement): number {
  const scale = SIDE / Math.min(img.naturalWidth, img.naturalHeight);
  const [w, h] = [Math.round(img.naturalWidth * scale), Math.round(img.naturalHeight * scale)];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const pen = canvas.getContext('2d', { willReadFrequently: true })!;
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(img, 0, 0, w, h);
  const { data } = pen.getImageData(0, 0, w, h);
  const grey = new Float32Array(w * h);
  for (let i = 0; i < grey.length; i++) grey[i] = 0.3 * data[i * 4] + 0.59 * data[i * 4 + 1] + 0.11 * data[i * 4 + 2];

  // How much each pixel differs from its neighbors, tile by tile. Going by the best tiles, a face
  // in front of a soft background still counts as sharp.
  const tiles: number[] = [];
  for (let top = 1; top + TILE < h; top += TILE) {
    for (let left = 1; left + TILE < w; left += TILE) {
      let sum = 0;
      let squares = 0;
      for (let y = top; y < top + TILE; y++) {
        for (let x = left; x < left + TILE; x++) {
          const at = y * w + x;
          const edge = 4 * grey[at] - grey[at - 1] - grey[at + 1] - grey[at - w] - grey[at + w];
          sum += edge;
          squares += edge * edge;
        }
      }
      const n = TILE * TILE;
      tiles.push(Math.sqrt(squares / n - (sum / n) ** 2));
    }
  }
  tiles.sort((a, b) => b - a);
  return tiles[Math.floor(tiles.length * 0.1)] ?? 0;
}
