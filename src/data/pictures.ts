import { audiusSize } from './audius';

/** How sharp pictures should be; set in Settings */
export type PictureQuality = 'best' | 'auto' | 'saver';
let quality: PictureQuality = 'best';
export const setPictureQuality = (wanted: PictureQuality) => {
  quality = wanted;
};

const APPLE = [200, 400, 600, 800, 1000, 1200, 1500, 3000];
const DEEZER = [250, 500, 1000, 1200];
const CHANNEL = [176, 240, 480, 800, 1200, 1600];
const BANNER = [1280, 1920, 2560];
const atLeast = (sizes: number[], wanted: number) => sizes.find((size) => size >= wanted) ?? sizes[sizes.length - 1];

/**
 * The same picture in the size it needs to look sharp when shown `width` pixels wide on this
 * screen. Each source keeps several sizes under one address, and none is asked for more than it has.
 */
export function fit(url: string, width: number): string {
  const screen = window.devicePixelRatio || 1;
  const wanted = width * (quality === 'best' ? Math.max(2, screen) : quality === 'auto' ? screen : 0.7);
  if (/mzstatic\.com/.test(url)) {
    const size = atLeast(APPLE, wanted);
    return url.replace(/\/\d+x\d+bb(?=[.-])/, `/${size}x${size}bb`);
  }
  if (/dzcdn\.net/.test(url)) {
    const size = atLeast(DEEZER, wanted);
    return url.replace(/\/\d+x\d+-/, `/${size}x${size}-`);
  }
  if (/(ggpht|googleusercontent)\.com/.test(url)) {
    return url.replace(/=s\d+/, `=s${atLeast(CHANNEL, wanted)}`).replace(/=w\d+$/, `=w${atLeast(BANNER, wanted)}`);
  }
  return audiusSize(url, wanted);
}
