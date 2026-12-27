import React, { useEffect, useRef, useState } from 'react';
import { PlayPauseIcon } from '../components/PlayPause';
import { useApp } from '../context/AppContext';
import { audius, onlySongs } from '../data/audius';
import { catalog } from '../data/catalog';
import { catalogIdOf, isAudiusId, music } from '../data/music';
import { forYou, forYouKey } from '../data/recommend';
import { regionName } from '../data/regions';
import { hasYouTube, youtube } from '../data/youtube';
import { artistStore, collectionStore, trackStore } from '../data/entities';
import { genreByName, HOME_GENRES } from '../data/genres';
import { formatCount, type Artist, type Collection, type Track } from '../data/types';
import { pressable } from '../hooks/pressable';
import { fetchQuery, useQuery, type Query } from '../hooks/useQuery';
import { useSeen } from '../hooks/useSeen';
import { ArtistCard, CollectionCard, OwnPlaylistCard, TrackCard } from '../components/Cards';
import { Carousel } from '../components/Carousel';
import { tintOf } from '../components/Cover';
import { HeartFilledIcon } from '../components/Icons';
import { ArtistPic, Pic } from '../components/Pic';
import { PlaylistCover } from '../components/PlaylistCover';
import { FeatureCard, MixCard, StationCard } from '../components/MixCards';
import { LoadError, ShelfSkeleton, TallSkeletons } from '../components/Feedback';
import { Footer } from '../components/Footer';
import { } from '../components/Icons';
import { Shelf } from '../components/Shelf';
import { SmartPicks } from '../components/SmartPick';
import { UpdateNote } from '../components/UpdateNote';
import { YouTubeKeyCard } from '../components/YouTubeKey';
import { GenreShelves } from './GenrePage';
import { latestFromFollowed } from '../data/latest';

const trackCard = (from: string) => (track: Track, all: Track[]) => (
  <TrackCard key={track.id} track={track} tracks={all} from={from} />
);
const collectionCard = (c: Collection) => <CollectionCard key={c.id} collection={c} />;

export const HomePage: React.FC = () => {
  const { homeFilter, setHomeFilter } = useApp();
  const genre = genreByName(homeFilter);
  const glow = useGlow();

  return (
    <div className="page" onPointerOver={glow.over} onPointerLeave={glow.leave}>
      <div className="home-ambient-bg" ref={glow.ref} />
      <h1 className="sr-only">Home</h1>
      <div className="home-sticky-chips">
        {['All', ...HOME_GENRES].map((chip) => (
          <button
            key={chip}
            className={`pill-chip ${homeFilter === chip ? 'active' : ''}`}
            aria-pressed={homeFilter === chip}
            onClick={() => setHomeFilter(chip)}
          >
            {chip}
          </button>
        ))}
      </div>
      <div className="home-content" key={homeFilter}>
        {genre ? <GenreShelves genre={genre} /> : <><UpdateNote /><Shelves /></>}
      </div>
      <Footer />
    </div>
  );
};

/** The top of the page takes on the color of the card under the pointer, or of the song that's playing */
function useGlow() {
  const { currentTrack } = useApp();
  const ref = useRef<HTMLDivElement>(null);
  const rest = useRef('');
  const wanted = useRef('');
  const show = (src: string, wait: number) => {
    wanted.current = src;
    window.setTimeout(() => {
      // Only if the pointer stayed: sweeping across a row shouldn't flicker
      if (wanted.current !== src) return;
      void (src ? tintOf(src) : Promise.resolve('')).then((tint) => {
        if (wanted.current === src && ref.current) ref.current.style.backgroundColor = tint;
      });
    }, wait);
  };
  const playing = currentTrack?.thumbUrl ?? '';
  useEffect(() => {
    rest.current = playing;
    show(playing, 0);
  }, [playing]);
  return {
    ref,
    over: (e: React.PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const card = (e.target as Element).closest('.media-card, .tall-card');
      const src = card?.querySelector('img')?.src ?? rest.current;
      if (src !== wanted.current) show(src, card ? 140 : 500);
    },
    leave: () => show(rest.current, 400),
  };
}

/** A row that only asks for its music once someone scrolls near it */
function LateShelf<T>({ id, title, eyebrow, load, render }: {
  id: string; title: string; eyebrow?: string; load: () => Promise<T[]>; render: (item: T, all: T[]) => React.ReactNode;
}) {
  const [ref, seen] = useSeen<HTMLDivElement>('300px');
  const query = useQuery(seen ? id : null, load);
  return (
    <div ref={ref}>
      <Shelf title={title} eyebrow={eyebrow} query={query} render={render} />
    </div>
  );
}

const JumpBackIn: React.FC = () => {
  const { visits, ownPlaylists } = useApp();
  // Taken when the page opens, so pressing play doesn't shuffle the row
  const [keys] = useState(() => visits.map((v) => v.key).slice(0, 14));
  const idsOf = (...kinds: string[]) => keys.filter((k) => kinds.includes(k.split(':')[0])).map((k) => k.slice(k.indexOf(':') + 1));
  const artists = artistStore.useMany(idsOf('artist')).items;
  const collections = collectionStore.useMany(idsOf('album', 'playlist').filter((id) => !id.startsWith('my-'))).items;
  const cards = keys.flatMap((key) => {
    const id = key.slice(key.indexOf(':') + 1);
    const own = ownPlaylists.find((pl) => pl.id === id);
    if (own) return [<OwnPlaylistCard key={key} playlist={own} />];
    const artist = key.startsWith('artist:') && artists.find((a) => a.id === id);
    if (artist) return [<ArtistCard key={key} artist={artist} />];
    const collection = collections.find((c) => c.id === id);
    return collection ? [<CollectionCard key={key} collection={collection} />] : [];
  });
  if (cards.length < 2) return null;
  return (
    <section className="shelf-section">
      <div className="shelf-header">
        <h2 className="shelf-title">Jump back in</h2>
      </div>
      <Carousel label="Jump back in">{cards}</Carousel>
    </section>
  );
};

const RecentlyPlayed: React.FC = () => {
  const { history } = useApp();
  const [ids] = useState(() => history.slice(0, 16).map((h) => h.id));
  const { items: songs, loading } = trackStore.useMany(ids);
  if (loading && songs.length === 0 && ids.length > 2) return <ShelfSkeleton title="Recently played" />;
  if (songs.length < 3) return null;
  return (
    <section className="shelf-section">
      <div className="shelf-header">
        <h2 className="shelf-title">Recently played</h2>
      </div>
      <Carousel label="Recently played">{songs.map((t) => <TrackCard key={t.id} track={t} tracks={songs} from="recent" />)}</Carousel>
    </section>
  );
};

/** The newest albums by the artists followed last */
async function albumsByFollowed(ids: string[]): Promise<Collection[]> {
  const artists = await artistStore.load(ids.filter((id) => !isAudiusId(id)).slice(0, 5));
  const lists = await Promise.all(
    artists.map(async (artist: Artist) => {
      const place = await catalogIdOf(artist).catch(() => null);
      if (!place) return [];
      const releases = await fetchQuery(`catalog-releases:${place}`, () => catalog.artistReleases(place)).catch(() => []);
      return releases.filter((r) => r.type === 'album').sort((a, b) => b.released.localeCompare(a.released)).slice(0, 4);
    })
  );
  return lists.flat().sort((a, b) => b.released.localeCompare(a.released));
}

const AllShelves: React.FC = () => {
  const { library, region, signals, displayName } = useApp();
  // Taken when the page opens, so the rows don't move around while someone is looking at them
  const [taste] = useState(signals);
  const mine = useQuery(forYouKey(taste, region), () => forYou(taste, region));
  const made = mine.data;
  // Nothing is made for someone new, so there is nothing to wait for
  const isMaking = !made && made !== null && !mine.failed && taste.history.length + taste.likedIds.length + taste.followedIds.length > 0;
  const settled = { failed: false, retry: mine.retry };
  const followed = library.filter((e) => e.kind === 'artist').map((e) => e.id);

  const trending = useQuery('trending', async () => onlySongs(await audius.trending(undefined, 60)));
  const playlists = useQuery('trending-playlists', () => audius.trendingCollections('playlist', 30));
  const albums = useQuery('trending-albums', () => audius.trendingCollections('album', 30));
  const rising = useQuery('rising', async () => onlySongs(await audius.rising(40)));
  const here = useQuery(hasYouTube ? `yt-trending:${region}` : null, () => youtube.trending(region));
  const inUs = useQuery(hasYouTube && region !== 'US' ? 'yt-trending:US' : null, () => youtube.trending('US'));
  const latest = useQuery(followed.length > 0 ? `latest:${followed.join(',')}` : null, () => latestFromFollowed(followed));

  if (trending.failed && playlists.failed && !here.data) {
    return (
      <>
        <LoadError onRetry={() => [trending, playlists, albums, rising].forEach((q) => q.retry())} />
        {!hasYouTube && <YouTubeKeyCard />}
        <LateShelf id={`top-albums:${region}`} title="Popular albums and singles" load={() => catalog.topAlbums(region)} render={collectionCard} />
      </>
    );
  }

  return (
    <>
      <QuickAccess playlists={playlists.data} />
      {made && made.picks.length > 0 && <SmartPicks picks={made.picks} />}
      {isMaking && (
        <>
          <ShelfSkeleton />
          <ShelfSkeleton title={`Made for ${displayName}`} count={5} />
        </>
      )}
      {made && made.mixes.length > 0 && (
        <Shelf title={`Made for ${displayName}`} eyebrow={made.reason} query={{ data: made.mixes, ...settled }} render={(m) => <MixCard key={m.key} mix={m} />} />
      )}
      <JumpBackIn />
      <RecentlyPlayed />
      {isMaking && <ShelfSkeleton title="Made for you" />}
      {made && (
        <>
          {made.moment && <Shelf title={made.moment.title} eyebrow="What you like at this time of day" query={{ data: made.moment.songs, ...settled }} render={trackCard('moment')} />}
          <Shelf title="Made for you" query={{ data: made.songs, ...settled }} limit={30} render={trackCard('made-for-you')} />
          {made.because.slice(0, 1).map(({ name, songs }) => (
            <Shelf key={name} title={`Because you like ${name}`} query={{ data: songs, ...settled }} render={trackCard(`because:${name}`)} />
          ))}
        </>
      )}
      {hasYouTube ? (
        <>
          <Shelf title={`Trending in ${regionName(region)}`} sectionId={`youtube-${region}`} query={here} render={trackCard(`section:youtube-${region}`)} />
          {region !== 'US' && (
            <Shelf title={`Trending in ${regionName('US')}`} sectionId="youtube-US" query={inUs} render={trackCard('section:youtube-US')} />
          )}
        </>
      ) : (
        <YouTubeKeyCard />
      )}
      <LateShelf id={`top-albums:${region}`} title="Popular albums and singles" load={() => catalog.topAlbums(region)} render={collectionCard} />
      {followed.length > 0 && (
        <LateShelf id={`followed-albums:${followed.join()}`} title="Albums by artists you follow" load={() => albumsByFollowed(followed)} render={collectionCard} />
      )}
      {made && (
        <>
          {made.favorites.length > 2 && (
            <Shelf title="Your favorite artists" query={{ data: made.favorites, ...settled }} render={(a) => <ArtistCard key={a.id} artist={a} />} />
          )}
          {made.because.slice(1).map(({ name, songs }) => (
            <Shelf key={name} title={`Because you like ${name}`} query={{ data: songs, ...settled }} render={trackCard(`because:${name}`)} />
          ))}
          <Shelf
            title="Radio for you"
            eyebrow="Music that keeps going"
            query={{ data: [...made.favorites.slice(0, 5), ...made.artists.slice(0, 5)], ...settled }}
            render={(a) => <StationCard key={a.id} artist={a} />}
          />
          <Shelf title="Artists you may like" query={{ data: made.artists, ...settled }} render={(a) => <ArtistCard key={a.id} artist={a} />} />
        </>
      )}
      <Features playlists={playlists} region={region} />
      <Shelf title="Trending independent songs" sectionId="trending" query={trending} render={trackCard('section:trending')} />
      {followed.length > 0 && (
        <Shelf title="New from artists you follow" query={latest} render={trackCard('whats-new')} />
      )}
      <Shelf title="Trending playlists" sectionId="playlists" query={playlists} render={collectionCard} />
      <Shelf title="Rising artists' songs" eyebrow="Hear them first" sectionId="rising" query={rising} render={trackCard('section:rising')} />
      <Shelf title="Trending albums" sectionId="albums" query={albums} render={collectionCard} />
    </>
  );
};

/** The page around it changes color with every song; the rows don't have to be drawn again for that */
const Shelves = React.memo(AllShelves);

/** Big pictures to stop at while scrolling */
const Features: React.FC<{ playlists: Query<Collection[]>; region: string }> = ({ playlists, region }) => {
  const [ref, seen] = useSeen<HTMLDivElement>('300px');
  const top = useQuery(seen ? `top-albums:${region}` : null, () => catalog.topAlbums(region));
  const albums = top.data ?? [];
  const isLoading = (!top.data && !top.failed) || (!playlists.data && !playlists.failed);
  const picks = [0, 1, 2, 3].flatMap((n) => [
    ...(albums[n + 6] ? [{ collection: albums[n + 6] as Collection, reason: `Popular in ${regionName(region)}` }] : []),
    ...(playlists.data?.[n + 4] ? [{ collection: playlists.data[n + 4], reason: 'Playlist from the community' }] : []),
  ]);
  return (
    <div ref={ref} className="shelf-section">
      {isLoading ? (
        <TallSkeletons />
      ) : picks.length > 0 && (
        <div className="tall-cards-grid">{picks.map(({ collection, reason }) => <FeatureCard key={collection.id} collection={collection} reason={reason} />)}</div>
      )}
    </div>
  );
};

interface Tile {
  key: string;
  title: string;
  /** Above the card: why it is here */
  reason: string;
  about: string;
  count: number;
  imageUrl: string;
  artist?: Artist;
  trackIds?: string[];
  open: () => void;
  load: () => Promise<Track[]>;
}

/** Eight shortcuts: your library first, topped up with what's popular */
const QuickAccess: React.FC<{ playlists?: Collection[] }> = ({ playlists }) => {
  const { library, ownPlaylists, likedIds, displayName, navigate, isPlayingFrom, togglePlayFrom } = useApp();
  const ids = (kind: string) => library.filter((e) => e.kind === kind).map((e) => e.id);
  const artists = artistStore.useMany(ids('artist').slice(0, 4)).items;
  const saved = collectionStore.useMany([...ids('playlist'), ...ids('album')].slice(0, 4)).items;

  const fromCollection = (c: Collection): Tile => ({
    key: `${c.kind}:${c.id}`,
    title: c.title,
    reason: library.some((e) => e.id === c.id) ? 'In your library' : 'Popular right now',
    about: `${c.kind === 'album' ? 'Album' : 'Playlist'} by ${c.creator}`,
    count: c.trackCount,
    imageUrl: c.coverUrl,
    open: () => navigate({ page: c.kind, id: c.id }),
    load: () => music.collectionTracks(c.id),
  });
  const tiles: Tile[] = [
    ...(likedIds.length > 0
      ? [{ key: 'liked', title: 'Liked Songs', reason: 'Yours', about: 'Everything you liked', count: likedIds.length, imageUrl: '', open: () => navigate({ page: 'liked' }), load: () => trackStore.load(likedIds) }]
      : []),
    ...ownPlaylists.slice(0, 3).map((pl) => ({
      key: `playlist:${pl.id}`,
      title: pl.title,
      reason: 'Your playlist',
      about: `Playlist by ${displayName}`,
      count: pl.trackIds.length,
      imageUrl: '',
      trackIds: pl.trackIds,
      open: () => navigate({ page: 'playlist', id: pl.id }),
      load: () => trackStore.load(pl.trackIds),
    })),
    ...artists.map((a) => ({
      key: `artist:${a.id}`,
      title: a.name,
      reason: 'Artist you follow',
      about: a.followers > 0 ? `${formatCount(a.followers)} ${a.source === 'youtube' ? 'subscribers' : 'followers'}` : 'Artist',
      count: 0,
      imageUrl: a.imageUrl,
      artist: a,
      open: () => navigate({ page: 'artist', id: a.id }),
      load: () => music.artistTracks(a.id),
    })),
    ...saved.map(fromCollection),
    ...(playlists ?? []).slice(0, 8).map(fromCollection),
  ];
  const shown = [...new Map(tiles.map((t) => [t.key, t])).values()].slice(0, 8);

  if (shown.length === 0) {
    return (
      <div className="shortcuts" aria-hidden="true">
        <div className="shelf-carousel">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="tall-card-wrap">
              <span className="tall-card-eyebrow">&nbsp;</span>
              <div className="tall-card bone" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <section className="shortcuts" aria-label="Shortcuts">
      <Carousel label="Shortcuts">
        {shown.map((tile) => {
          const playing = isPlayingFrom(tile.key);
          const picture = (width: number, className: string) =>
            tile.trackIds ? (
              <PlaylistCover trackIds={tile.trackIds} width={width} className={className} />
            ) : tile.artist ? (
              <ArtistPic artist={tile.artist} width={width} className={className} />
            ) : tile.imageUrl ? (
              <Pic src={tile.imageUrl} width={width} className={className} />
            ) : (
              <span className={`${className} liked-songs-tile`}>
                <HeartFilledIcon size={width > 100 ? 132 : 26} />
              </span>
            );
          return (
            <div key={tile.key} className="tall-card-wrap">
              <span className="tall-card-eyebrow">{tile.reason}</span>
              <div className="tall-card" {...pressable(tile.open, tile.title)}>
                {picture(420, 'tall-card-bg')}
                <div className="tall-card-tint" />
                <div className="tall-card-top">
                  {picture(64, 'tall-card-mini')}
                  <div>
                    <h3 className="tall-card-title">{tile.title}</h3>
                    <div className="tall-card-meta">{tile.about}</div>
                  </div>
                </div>
                <div className="tall-card-bottom">
                  <span className="tall-card-caption">
                    {playing ? (
                      <span className="eq-bars" aria-hidden="true">
                        <span />
                        <span />
                        <span />
                      </span>
                    ) : (
                      tile.count > 0 && `${tile.count} ${tile.count === 1 ? 'song' : 'songs'}`
                    )}
                  </span>
                  <button
                    className="tall-card-play"
                    aria-label={`${playing ? 'Pause' : 'Play'} ${tile.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      togglePlayFrom(tile.key, tile.load);
                    }}
                  >
                    <PlayPauseIcon playing={playing} size={24} />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </Carousel>
    </section>
  );
};
