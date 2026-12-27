import React from 'react';
import { faceOf } from '../data/photos';
import { fit } from '../data/pictures';
import type { Artist } from '../data/types';
import { useQuery } from '../hooks/useQuery';
import { useSeen } from '../hooks/useSeen';

type ImgProps = Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src' | 'width'>;

/** Fades a picture in when it arrives late; one that is already here shows at once. Works on the page directly, so nothing is drawn twice. */
export const arrive = {
  ref: (img: HTMLImageElement | null) => {
    if (img && !img.complete) img.classList.add('arriving');
  },
  onLoad: (e: React.SyntheticEvent<HTMLImageElement>) => {
    const { classList } = e.currentTarget;
    if (!classList.contains('arriving')) return;
    classList.remove('arriving');
    classList.add('arrived');
  },
};

/** Any picture. `width` is how wide it is shown, so the sharp size for this screen is fetched. */
export const Pic: React.FC<ImgProps & { src: string; width: number }> = ({ src, width, alt = '', ...rest }) => (
  <img referrerPolicy="no-referrer" decoding="async" loading="lazy" src={fit(src, width)} alt={alt} {...arrive} {...rest} />
);

/**
 * An artist's real, sharp photo, where their channel often has only a logo. '' until that's known.
 */
export function useArtistPhoto(artist: Artist | null | undefined, wanted = true): string {
  const look = artist?.source === 'youtube' && wanted;
  const found = useQuery(look ? `face:${artist.id}` : null, () => faceOf(artist!));
  if (!artist) return '';
  if (artist.source !== 'youtube' || found.failed) return artist.imageUrl;
  return found.data ?? '';
}

export const ArtistPic: React.FC<ImgProps & { artist: Artist; width: number }> = ({ artist, width, className = '', ...rest }) => {
  const [ref, seen] = useSeen<HTMLSpanElement>('300px');
  const src = useArtistPhoto(artist, seen);
  return src ? <Pic src={src} width={width} className={className} {...rest} /> : <span ref={ref} className={`${className} pic-wait`} />;
};
