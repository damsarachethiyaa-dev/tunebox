import React, { useEffect, useState } from 'react';
import { usePictures } from '../data/covers';
import { fit } from '../data/pictures';
import type { Track } from '../data/types';
import { useSeen } from '../hooks/useSeen';
import { arrive } from './Pic';

/** The part of a 16:9 picture that isn't bars, as shares of its width and height */
interface Crop {
  width: number;
  height: number;
}
const WHOLE: Crop = { width: 1, height: 1 };
const W = 64;
const H = 36;
/** Room for the small logo some labels put in the bottom bar */
const LOGO = 14;

/** Looks for black bars baked into the picture, or plain sides around a square cover */
function findBars(data: Uint8ClampedArray): Crop {
  /** `odd` is how many pixels may differ */
  const isPlain = (at: (i: number) => [number, number], length: number, mustBeBlack: boolean, odd = 0) => {
    let differ = 0;
    const pixel = (i: number) => {
      const [x, y] = at(i);
      const p = (y * W + x) * 4;
      return [data[p], data[p + 1], data[p + 2]];
    };
    const start = pixel(0);
    for (let i = 0; i < length; i++) {
      const color = pixel(i);
      if (color.some((c, n) => (mustBeBlack ? c > 22 : Math.abs(c - start[n]) > 14)) && ++differ > odd) return false;
    }
    return true;
  };
  const bar = (max: number, line: (n: number) => boolean) => {
    let n = 0;
    while (n < max && line(n)) n++;
    return n;
  };
  const top = bar(9, (n) => isPlain((x) => [x, n], W, true));
  const bottom = bar(9, (n) => isPlain((x) => [x, H - 1 - n], W, true, LOGO));
  const left = bar(16, (n) => isPlain((y) => [n, y], H, false));
  const right = bar(16, (n) => isPlain((y) => [W - 1 - n, y], H, false));
  // Real bars come in equal pairs; a dark photo doesn't
  const rows = top > 0 && Math.abs(top - bottom) <= 1 ? Math.max(top, bottom) : 0;
  const columns = left > 3 && Math.abs(left - right) <= 1 ? Math.max(left, right) : 0;
  return { width: 1 - (2 * columns) / W, height: 1 - (2 * rows) / H };
}

/** How a wide picture is shown: which part of it, and the colors around it */
interface Look {
  crop: Crop;
  back: string;
}
const looks = new Map<string, Look>();
const pens = new Map<string, CanvasRenderingContext2D>();
function pen(width: number, height: number): CanvasRenderingContext2D {
  const key = `${width}x${height}`;
  let context = pens.get(key);
  if (!context) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    context = canvas.getContext('2d', { willReadFrequently: true })!;
    pens.set(key, context);
  }
  return context;
}

function lookAt(img: HTMLImageElement): Look {
  // 4:3 versions have their own bars around the 16:9 picture
  const tall = Math.min(img.naturalHeight, (img.naturalWidth * 9) / 16);
  const from = (img.naturalHeight - tall) / 2;
  const big = pen(W, H);
  big.drawImage(img, 0, from, img.naturalWidth, tall, 0, 0, W, H);
  const crop = findBars(big.getImageData(0, 0, W, H).data);
  // The colors along its top and bottom edge, as one smooth blend: tiny copies look blocky when stretched
  const small = pen(1, 2);
  const [sw, sh] = [W * crop.width, H * crop.height];
  const [left, top] = [(W - sw) / 2, (H - sh) / 2];
  small.drawImage(big.canvas, left, top, sw, sh * 0.25, 0, 0, 1, 1);
  small.drawImage(big.canvas, left, top + sh * 0.75, sw, sh * 0.25, 0, 1, 1, 1);
  const { data } = small.getImageData(0, 0, 1, 2);
  const shade = (at: number) => `rgb(${[0, 1, 2].map((n) => Math.round(data[at + n] * 0.62 + 10)).join(' ')})`;
  return { crop, back: `linear-gradient(180deg, ${shade(0)} 15%, ${shade(4)} 85%)` };
}

/**
 * A square cover made from a wide YouTube picture: all of it, nothing cut off, on its own
 * colors.
 */
export const WideCover: React.FC<{ src: string }> = ({ src }) => {
  const [, redraw] = useState(0);
  const look = looks.get(src);
  const { width, height } = look?.crop ?? WHOLE;
  return (
    <span className="wide-cover" style={{ background: look?.back }}>
      <span className="wide-cover-frame" style={{ aspectRatio: `${16 * width} / ${9 * height}` }}>
        <img
          referrerPolicy="no-referrer"
          crossOrigin="anonymous"
          decoding="async"
          src={src}
          alt=""
          loading="lazy"
          onLoad={(e) => {
            if (looks.has(src) || !e.currentTarget.src.startsWith('https://i.ytimg.com/')) return;
            try {
              looks.set(src, lookAt(e.currentTarget));
              redraw((n) => n + 1);
            } catch {
              // The picture can't be read: show it as it is
            }
          }}
        />
      </span>
    </span>
  );
};

/** A song's cover for cards and headers. Fills the box it's in. */
export const SongCover: React.FC<{ track: Track; big?: boolean }> = ({ track, big }) => {
  const [ref, seen] = useSeen<HTMLSpanElement>();
  const pictures = usePictures(track, seen);
  const src = fit(big ? pictures.artUrl : pictures.coverUrl, big ? 480 : 240);
  return (
    <span className="song-cover" ref={ref}>
      {pictures.wide ? (
        <WideCover src={src} />
      ) : (
        <img key={src} referrerPolicy="no-referrer" decoding="async" src={src} alt="" className="media-cover-img" loading="lazy" {...arrive} />
      )}
    </span>
  );
};

/** The small one in rows and the player */
export const SongThumb: React.FC<{ track: Track; className: string; alt?: string } & React.HTMLAttributes<HTMLImageElement>> = ({
  track, className, alt = '', ...rest
}) => {
  const [ref, seen] = useSeen<HTMLImageElement>();
  const { thumbUrl } = usePictures(track, seen);
  return <img ref={ref} referrerPolicy="no-referrer" decoding="async" src={fit(thumbUrl, 64)} alt={alt} className={className} loading="lazy" {...rest} />;
};

const tints = new Map<string, Promise<string>>();
const readyTints = new Map<string, string>();
/** A dark shade of a picture's main color, or '' when the picture can't be read */
export function tintOf(src: string): Promise<string> {
  const known = tints.get(src);
  if (known) return known;
  const job = new Promise<string>((done) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onerror = () => done('');
    img.onload = () => {
      try {
        const small = pen(8, 8);
        small.drawImage(img, 0, 0, 8, 8);
        const { data } = small.getImageData(0, 0, 8, 8);
        let [r, g, b, total] = [0, 0, 0, 0];
        for (let i = 0; i < data.length; i += 4) {
          // Colorful pixels count for more than grey ones
          const weight = 8 + Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
          r += data[i] * weight;
          g += data[i + 1] * weight;
          b += data[i + 2] * weight;
          total += weight;
        }
        const color = [r, g, b].map((v) => v / total);
        const dim = Math.min(1, 92 / Math.max(...color, 1));
        done(`rgb(${color.map((v) => Math.round(v * dim + 6)).join(' ')})`);
      } catch {
        done('');
      }
    };
    // Its own address: a copy saved without permission to be read can't be used here
    img.src = /dzcdn/.test(src) ? `${src}?read` : src;
  });
  tints.set(src, job);
  void job.then((tint) => readyTints.set(src, tint));
  return job;
}

export function useTint(src: string): string {
  const [, redraw] = useState(0);
  useEffect(() => {
    if (!src || readyTints.has(src)) return;
    let current = true;
    void tintOf(src).then(() => current && redraw((n) => n + 1));
    return () => {
      current = false;
    };
  }, [src]);
  return readyTints.get(src) || '#3a1016';
}
