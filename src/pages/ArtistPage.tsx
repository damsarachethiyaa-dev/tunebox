import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pic } from '../components/Pic';
import { PlayPauseIcon } from '../components/PlayPause';
import { fit } from '../data/pictures';
import { useApp } from '../context/AppContext';
import { biography } from '../data/about';
import { catalog, isCatalogId, withCovers, type Release, type ReleaseType } from '../data/catalog';
import { catalogIdOf, isAudiusId, music } from '../data/music';
import { artistPhotos } from '../data/photos';
import { formatCount, sourceName, type Artist, type Track } from '../data/types';
import { useQuery } from '../hooks/useQuery';
import { ArtistCard, CollectionCard, TrackCard } from '../components/Cards';
import { Carousel } from '../components/Carousel';
import { useTint } from '../components/Cover';
import { StationCard, ThisIsCard } from '../components/MixCards';
import { CardSkeletons, HeroSkeleton, LoadError, Notice, RowSkeletons } from '../components/Feedback';
import { Footer } from '../components/Footer';
import { ActionBar } from '../components/Hero';
import { OpenLinkIcon, VerifiedBadgeIcon } from '../components/Icons';
import { Shelf } from '../components/Shelf';
import { TrackList } from '../components/TrackList';

const TYPE_NAME: Record<ReleaseType, string> = { album: 'Album', single: 'Single', compilation: 'Compilation' };
const daysUntil = (date: string) => {
  const days = Math.ceil((Date.parse(date) - Date.now()) / 86_400_000);
  return days <= 1 ? 'Out tomorrow' : `Out in ${days} days`;
};
const releaseLine = (r: Release) => [r.released.slice(0, 4), TYPE_NAME[r.type]].filter(Boolean).join(', ');
/** The strip of YouTube's channel art made for computers; the rest of it is often plain black */
const strip = (url: string) => url.replace(/=w\d+$/, '=w2120-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj');

export const ArtistPage: React.FC<{ id: string }> = ({ id }) => {
  const { navigate } = useApp();
  const query = useQuery(`artist:${id}`, () => music.artist(id));
  const artist = query.data;

  if (query.failed) return <LoadError onRetry={query.retry} />;
  if (artist === null) {
    return <Notice title="We can't find that artist" action="Go home" onAction={() => navigate({ page: 'home' })} />;
  }
  if (!artist) {
    return (
      <div className="page">
        <HeroSkeleton />
        <div className="entity-body">
          <RowSkeletons count={5} />
        </div>
      </div>
    );
  }
  return <Artist key={artist.id} artist={artist} />;
};

const Artist: React.FC<{ artist: Artist }> = ({ artist }) => {
  const { navigate, isPlayingFrom, togglePlayFrom, inLibrary, toggleFollowArtist, openContextMenu } = useApp();
  const { id, name } = artist;
  const isFamous = !isAudiusId(id);
  const [showMore, setShowMore] = useState(false);
  const photos = useQuery(isFamous ? `photos:${id}` : null, () => artistPhotos(artist));
  // Decided once the photos have answered, so the picture doesn't change while someone is looking.
  // A big photo first, then a sharp portrait beside the name, then the channel's own banner.
  const isDeciding = isFamous && photos.data === undefined && !photos.failed;
  const wide = photos.data?.wide ?? null;
  const side = wide ? null : (photos.data?.portrait ?? null);
  const banner = isDeciding || wide || side ? '' : isFamous ? strip(artist.bannerUrl) : artist.bannerUrl;
  const shown = wide ?? side;
  const look = isDeciding ? 'waiting' : wide ? 'photo wide' : side ? 'side' : banner ? 'photo banner' : 'no-banner';

  // Famous artists: popularity from YouTube, albums and covers from the catalogue
  const place = useQuery(isFamous ? `catalog-of:${id}` : null, () => catalogIdOf(artist)).data;
  const songs = useQuery(place ? `catalog-songs:${place}` : null, () => catalog.artistSongs(place!));
  const releases = useQuery(place ? `catalog-releases:${place}` : null, () => catalog.artistReleases(place!));
  const appears = useQuery(place ? `catalog-appears:${place}` : null, () => catalog.appearsOn(name, place!));
  const popular = useQuery(`artist-popular:${id}`, () => music.artistTracks(id, 'plays'));
  const latest = useQuery(isCatalogId(id) ? null : `artist-latest:${id}`, () => music.artistTracks(id, 'date', 14));
  const albums = useQuery(isFamous ? null : `artist-albums:${id}`, () => music.artistCollections(id, 'albums'));
  const playlists = useQuery(isFamous ? null : `artist-playlists:${id}`, () => music.artistCollections(id, 'playlists'));
  const related = useQuery(`artist-related:${id}`, () => music.relatedArtists(artist));

  const top = useMemo(() => {
    const own = popular.data && withCovers(popular.data, songs.data ?? []);
    return own && own.length > 0 ? own : (songs.data ?? own);
  }, [popular.data, songs.data]);
  const newest = useMemo(
    () => [...(releases.data ?? [])].filter((r) => r.released <= new Date().toISOString()).sort((a, b) => b.released.localeCompare(a.released))[0],
    [releases.data]
  );

  const tint = useTint(shown?.src || banner || artist.imageUrl);
  const coming = useMemo(() => {
    const now = new Date().toISOString();
    return (releases.data ?? []).filter((r) => r.released > now).sort((a, b) => a.released.localeCompare(b.released))[0];
  }, [releases.data]);
  const from = `artist:${id}`;
  const playing = isPlayingFrom(from);
  const play = () => togglePlayFrom(from, top ?? (() => music.artistTracks(id)));
  const [hero, isPast] = usePast<HTMLElement>();

  return (
    <div className="page artist-page" style={{ '--tint': tint } as React.CSSProperties}>
      <div className={`artist-bar ${isPast ? 'shown' : ''}`} inert={!isPast}>
        <button className="big-play-btn small" aria-label={`${playing ? 'Pause' : 'Play'} ${name}`} onClick={play}>
          <PlayPauseIcon playing={playing} size={20} />
        </button>
        <span>{name}</span>
      </div>

      <section ref={hero} className={`artist-hero ${look}`}>
        {side ? (
          // Shown at its own size at most, fading into the page's color, instead of stretched and blurry
          <img key={side.src} referrerPolicy="no-referrer" decoding="async" src={side.src} alt="" className="artist-side" style={{ maxHeight: side.height, maxWidth: side.width }} />
        ) : (
          <div className="hero-backdrop" aria-hidden="true">
            {!isDeciding && <img key={wide?.src ?? banner} referrerPolicy="no-referrer" decoding="async" src={wide?.src || fit(banner || artist.imageUrl, 1280)} alt="" />}
          </div>
        )}
        {look === 'no-banner' && <img referrerPolicy="no-referrer" src={fit(artist.imageUrl, 240)} alt="" className="artist-photo" />}
        {shown && (
          <a className="photo-credit" href={shown.link} target="_blank" rel="noreferrer">
            Photo: {shown.credit || 'Wikimedia Commons'}
          </a>
        )}
        <div className="artist-hero-content">
          {artist.verified && (
            <div className="verified-row">
              <VerifiedBadgeIcon size={20} />
              <span>Verified on Audius</span>
            </div>
          )}
          <h1 className="entity-h1">{name}</h1>
          <div className="detail-stats-row">
            {artist.followers > 0 && (
              <span>
                {artist.followers > 0 && `${formatCount(artist.followers)} ${artist.source === 'youtube' ? 'subscribers' : 'followers'}`}
              </span>
            )}
            {releases.data && releases.data.length > 0 && <span>{releases.data.length} releases</span>}
            {artist.location && <span>{artist.location}</span>}
          </div>
        </div>
      </section>

      <div className="entity-body">
        <ActionBar label={name} playing={playing} disabled={top?.length === 0} onPlay={play} onMenu={(e) => openContextMenu(e, { kind: 'artist', artist })}>
          <button className="follow-outline-btn" onClick={() => toggleFollowArtist(artist)}>
            {inLibrary('artist', id) ? 'Following' : 'Follow'}
          </button>
          <a className="action-icon-btn" href={artist.link} target="_blank" rel="noreferrer" title={`Open on ${sourceName(artist.source)}`} aria-label={`Open on ${sourceName(artist.source)}`}>
            <OpenLinkIcon size={24} />
          </a>
        </ActionBar>

        <div className="artist-top">
          <section>
            <div className="shelf-header">
              <h2 className="shelf-title">Popular</h2>
              <button className="shelf-show-all" onClick={() => navigate({ page: 'section', id: `songs:${id}` })}>
                All songs
              </button>
            </div>
            {popular.failed && !songs.data ? (
              <LoadError onRetry={popular.retry} />
            ) : top ? (
              <TrackList tracks={showMore ? top.slice(0, 10) : top.slice(0, 5)} from={from} header={false} />
            ) : (
              <RowSkeletons count={5} />
            )}
            {top?.length === 0 && <Notice title="No songs to play yet" />}
            {top && top.length > 5 && (
              <button className="see-more" onClick={() => setShowMore(!showMore)}>
                {showMore ? 'Show less' : 'See more'}
              </button>
            )}
          </section>
          {isFamous && place !== null && !releases.data && !releases.failed && (
            <section className="artist-newest" role="status" aria-label="Loading">
              <h2 className="shelf-title">Latest release</h2>
              <div className="newest-card" aria-hidden="true">
                <div className="bone square" />
                <span>
                  <div className="bone line" />
                  <div className="bone line short" />
                </span>
              </div>
            </section>
          )}
          {(coming ?? newest) && (
            <section className="artist-newest">
              <h2 className="shelf-title">{coming ? 'Coming soon' : 'Latest release'}</h2>
              <button className="newest-card" onClick={() => navigate({ page: 'album', id: (coming ?? newest).id })}>
                <Pic src={(coming ?? newest).coverUrl} width={96} loading="eager" className="pic-wait" />
                <span>
                  <strong>{(coming ?? newest).title}</strong>
                  <small>{coming ? daysUntil(coming.released) : releaseLine(newest)}</small>
                </span>
              </button>
            </section>
          )}
        </div>

        {isFamous && place !== null && <Discography releases={releases.data} songs={songs.data} />}
        {!isCatalogId(id) && <Shelf title={isFamous ? 'Latest videos' : 'Latest'} query={latest} render={(t, all) => <TrackCard key={t.id} track={t} tracks={all} from={`latest:${id}`} />} />}
        {!isFamous && <Shelf title="Albums" query={albums} render={(c) => <CollectionCard key={c.id} collection={c} />} />}
        {!isFamous && <Shelf title="Playlists" query={playlists} render={(c) => <CollectionCard key={c.id} collection={c} />} />}
        <section className="shelf-section">
          <h2 className="shelf-title" style={{ marginBottom: 14 }}>
            Featuring {name}
          </h2>
          <Carousel label={`Featuring ${name}`}>
            <ThisIsCard artist={artist} />
            <StationCard artist={artist} />
          </Carousel>
        </section>
        <About artist={artist} />
        <Shelf title={isFamous ? 'Fans also like' : 'Similar artists'} query={related} render={(a) => <ArtistCard key={a.id} artist={a} />} />
        {place && (
          <Shelf title="Appears on" query={appears} render={(r) => <CollectionCard key={r.id} collection={r} subtitle={`${r.released.slice(0, 4)}, ${r.creator}`} />} />
        )}
      </div>
      <Footer />
    </div>
  );
};

/** Whether an element has scrolled away upwards */
function usePast<T extends Element>() {
  const ref = useRef<T>(null);
  const [past, setPast] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const watcher = new IntersectionObserver(([entry]) => setPast(!entry.isIntersecting && entry.boundingClientRect.top < 0), { rootMargin: '-120px 0px 0px' });
    watcher.observe(ref.current);
    return () => watcher.disconnect();
  }, []);
  return [ref, past] as const;
}

type Tab = 'Popular releases' | 'Albums' | 'Singles and EPs' | 'Compilations';
const TAB_TYPE: Record<Exclude<Tab, 'Popular releases'>, ReleaseType> = { Albums: 'album', 'Singles and EPs': 'single', Compilations: 'compilation' };

const Discography: React.FC<{ releases?: Release[]; songs?: Track[] }> = ({ releases, songs }) => {
  const [tab, setTab] = useState<Tab>('Popular releases');
  const [all, setAll] = useState(false);
  const lists = useMemo(() => {
    const newestFirst = [...(releases ?? [])].sort((a, b) => b.released.localeCompare(a.released));
    // The albums their best-known songs are on
    const order = new Map([...new Set((songs ?? []).map((s) => s.albumId))].map((id, i) => [id, i]));
    const popular = (releases ?? []).filter((r) => order.has(r.id)).sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    const byType = Object.entries(TAB_TYPE).map(([name, type]) => [name, newestFirst.filter((r) => r.type === type)] as const);
    return new Map<string, Release[]>([['Popular releases', popular.length > 3 ? popular : newestFirst], ...byType]);
  }, [releases, songs]);

  if (releases?.length === 0) return null;
  const shown = lists.get(tab) ?? [];
  const cards = (all ? shown : shown.slice(0, 16)).map((r) => <CollectionCard key={r.id} collection={r} subtitle={releaseLine(r)} />);
  return (
    <section className="shelf-section">
      <div className="shelf-header">
        <h2 className="shelf-title">Discography</h2>
        {shown.length > 6 && (
          <button className="shelf-show-all" onClick={() => setAll(!all)}>
            {all ? 'Show less' : 'Show all'}
          </button>
        )}
      </div>
      <div className="tab-row">
        {[...lists].filter(([name, list]) => list.length > 0 || name === tab).map(([name]) => (
          <button key={name} className={`pill-chip ${tab === name ? 'active' : ''}`} aria-pressed={tab === name} onClick={() => setTab(name as Tab)}>
            {name}
          </button>
        ))}
      </div>
      {!releases ? (
        <Carousel label="Discography">
          <CardSkeletons />
        </Carousel>
      ) : all ? (
        <div className="media-grid" key={tab}>{cards}</div>
      ) : (
        <Carousel label="Discography" key={tab}>{cards}</Carousel>
      )}
    </section>
  );
};

const About: React.FC<{ artist: Artist }> = ({ artist }) => {
  const [open, setOpen] = useState(false);
  const life = useQuery(isAudiusId(artist.id) ? null : `bio:${artist.name.toLowerCase()}`, () => biography(artist.name));
  const bio = life.data;
  const photos = useQuery(isAudiusId(artist.id) ? null : `photos:${artist.id}`, () => artistPhotos(artist)).data;
  const text = bio?.text || artist.bio;
  if (!text && life.data === undefined && !life.failed && !isAudiusId(artist.id)) {
    return (
      <section className="shelf-section" role="status" aria-label="Loading">
        <h2 className="shelf-title" style={{ marginBottom: 14 }}>
          About
        </h2>
        <div className="about-card bone" style={{ minHeight: 260 }} />
      </section>
    );
  }
  if (!text) return null;
  return (
    <section className="shelf-section">
      <h2 className="shelf-title" style={{ marginBottom: 14 }}>
        About
      </h2>
      <div className={`about-card ${open ? 'open' : ''}`}>
        <img referrerPolicy="no-referrer" src={fit((photos?.portrait ?? photos?.wide)?.src || artist.imageUrl, 640)} alt="" decoding="async" loading="lazy" />
        <button className="about-text" onClick={() => setOpen(!open)} aria-expanded={open}>
          {artist.followers > 0 && (
            <strong>
              {artist.followers > 0 && `${formatCount(artist.followers)} ${artist.source === 'youtube' ? 'subscribers' : 'followers'}`}
            </strong>
          )}
          <span>{text}</span>
        </button>
        {bio?.link && (
          <a href={bio.link} target="_blank" rel="noreferrer">
            From Wikipedia
          </a>
        )}
      </div>
    </section>
  );
};
