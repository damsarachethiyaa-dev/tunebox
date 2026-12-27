export interface Genre {
  /** As Audius spells it */
  name: string;
  slug: string;
  color: string;
}

const make = (name: string, color: string): Genre => ({
  name,
  color,
  slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
});

export const GENRES: Genre[] = [
  make('Electronic', '#a3182a'),
  make('Hip-Hop/Rap', '#8a4b12'),
  make('Phonk', '#5b1a86'),
  make('Lo-Fi', '#1f5d6b'),
  make('House', '#b0341c'),
  make('Pop', '#a81e63'),
  make('R&B/Soul', '#7a2348'),
  make('Techno', '#3b3f8f'),
  make('Trap', '#6b1f1f'),
  make('Drum & Bass', '#14616b'),
  make('Dubstep', '#4a2a8a'),
  make('Deep House', '#1c4f86'),
  make('Future Bass', '#8a2a7d'),
  make('Ambient', '#2d5a4e'),
  make('Rock', '#7d3222'),
  make('Alternative', '#55602a'),
  make('Metal', '#3a3a3f'),
  make('Latin', '#a8491a'),
  make('Reggae', '#2f6b34'),
  make('Dancehall', '#77631a'),
  make('Jazz', '#6b4a1e'),
  make('Funk', '#93451f'),
  make('Disco', '#86307a'),
  make('Classical', '#5a4636'),
  make('Acoustic', '#6a5230'),
  make('Folk', '#4e5a33'),
  make('World', '#23656a'),
  make('Experimental', '#4b3a66'),
  make('Podcasts', '#374a63'),
  make('Audiobooks', '#4d3f5e'),
];

export const genreBySlug = (slug: string): Genre | undefined => GENRES.find((g) => g.slug === slug);
export const genreByName = (name: string): Genre | undefined => GENRES.find((g) => g.name === name);

/** Shown as chips on the home page */
export const HOME_GENRES = ['Electronic', 'Hip-Hop/Rap', 'Phonk', 'Lo-Fi', 'House', 'Pop'];
/** Spoken word is allowed to be long; songs are not */
export const SPOKEN = new Set(['Podcasts', 'Audiobooks']);
