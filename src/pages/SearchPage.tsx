import React, { useEffect, useState } from 'react';
import { PlayPauseIcon } from '../components/PlayPause';
import { ArtistPic, Pic } from '../components/Pic';
import { useSeen } from '../hooks/useSeen';
import { useApp } from '../context/AppContext';
import { audius } from '../data/audius';
import { catalog } from '../data/catalog';
import { music } from '../data/music';
import { GENRES } from '../data/genres';
import { DailyLimitError, hasYouTube, playlistInLink, videoInLink, youtube } from '../data/youtube';
import { artistStore } from '../data/entities';
import { EMPTY_COVER, formatCount, type Artist } from '../data/types';
import { pressable } from '../hooks/pressable';
import { useQuery } from '../hooks/useQuery';
import { useLast, useSettled } from '../hooks/useSettled';
import { mainArtist, nameKey } from '../data/names';
import { ArtistCard, CollectionCard, OwnPlaylistCard } from '../components/Cards';
import { LoadError, Notice, RowSkeletons } from '../components/Feedback';
import { Footer } from '../components/Footer';
import { CloseIcon, NowPlayingViewIcon, YouTubeIcon } from '../components/Icons';
import { forgetSearch, forgetSearches, rememberSearch, useSearches } from '../data/searches';
import { Shelf } from '../components/Shelf';
import { TrackList } from '../components/TrackList';

const REMEMBER_MS = 2500;
type Tab = 'All' | 'Songs' | 'Artists' | 'Albums' | 'Playlists';

export const SearchPage: React.FC = () => {
  const { searchQuery } = useApp();
  const typed = searchQuery.trim();
  const query = useSettled(typed, 160);
  const linked = videoInLink(typed);
  const playlist = playlistInLink(typed);
  return (
    <div className="page">
      <div className="browse-page">
        {linked && <LinkedVideo videoId={linked} />}
        {playlist && <LinkedPlaylist id={playlist} />}
        {linked || playlist ? null : typed ? <Results query={query || typed} typed={typed} /> : <Browse />}
      </div>
      <Footer />
    </div>
  );
};

/** A pasted YouTube link: that song, ready to play */
const LinkedVideo: React.FC<{ videoId: string }> = ({ videoId }) => {
  const song = useQuery(`yt-link:${videoId}`, () => youtube.tracksByIds([`yt-${videoId}`]));
  if (song.failed) return <Notice title="Can't reach YouTube" action="Try again" onAction={song.retry} />;
  if (!song.data) return <RowSkeletons count={1} />;
  if (song.data.length === 0) return <Notice title="That video can't be played here">It may be private or deleted.</Notice>;
  return (
    <>
      <h1 className="browse-heading">From your link</h1>
      <TrackList tracks={song.data} from={`link:${videoId}`} header={false} />
    </>
  );
};

/** A pasted YouTube playlist: play it, or keep it as one of your own */
const LinkedPlaylist: React.FC<{ id: string }> = ({ id }) => {
  const { savePlaylist, isPlayingFrom, togglePlayFrom } = useApp();
  const list = useQuery(hasYouTube ? `yt-list:${id}` : null, () => youtube.playlist(id));
  const from = `list:${id}`;
  if (!hasYouTube) return <Notice title="Playlists need a YouTube key">Add your own free key in Settings, under Quality. Links to single videos work without one.</Notice>;
  if (list.failed) return <Notice title="Can't open that playlist" action="Try again" onAction={list.retry}>It may be private, or YouTube isn&apos;t answering.</Notice>;
  if (list.data === undefined) return <RowSkeletons count={6} />;
  if (!list.data || list.data.tracks.length === 0) return <Notice title="There is nothing to play in that playlist">It may be private or empty.</Notice>;
  const { title, tracks } = list.data;
  return (
    <section>
      <div className="linked-head">
        <div>
          <h1 className="browse-heading">{title}</h1>
          <p>{tracks.length} {tracks.length === 1 ? 'song' : 'songs'} from YouTube</p>
        </div>
        <button className="big-play-btn small" aria-label={`${isPlayingFrom(from) ? 'Pause' : 'Play'} ${title}`} onClick={() => togglePlayFrom(from, tracks)}>
          <PlayPauseIcon playing={isPlayingFrom(from)} size={20} />
        </button>
        <button className="follow-outline-btn" onClick={() => savePlaylist(title, tracks)}>Save to your library</button>
      </div>
      <TrackList tracks={tracks} from={from} />
    </section>
  );
};

/**
 * Famous music for a search. Songs, albums and covers come from the catalogue, which is quick and
 * free. The artist is looked up by name. YouTube itself is only searched when someone asks, or when
 * the catalogue has nothing, because everyone shares 100 of those searches a day.
 */
function useFamous(typed: string) {
  const now = useSettled(typed, 160).toLowerCase();
  // Artist lookups count towards a daily limit too, so not on every half-typed word
  const query = useSettled(typed, 420).toLowerCase();
  const [asked, setAsked] = useState('');

  const songs = useQuery(now.length > 1 ? `catalog-search:${now}` : null, () => catalog.search(now));
  const singer = songs.data?.tracks[0] && mainArtist(songs.data.tracks[0].artist).toLowerCase();
  const named = useQuery(hasYouTube && query.length > 1 ? `yt-artist:${query}` : null, () => youtube.findArtist(query));
  // Not an artist's name, so probably a song: show who sings it
  const isSong = named.data === null && !!singer && query === now;
  const sung = useQuery(hasYouTube && isSong ? `yt-artist:${singer}` : null, () => youtube.findArtist(singer!));

  const nothing = songs.failed || (songs.data?.tracks.length === 0 && query === now);
  const wanted = hasYouTube && query.length > 1 && (asked === query || (nothing && named.data !== undefined && !named.data));
  const videos = useQuery(wanted ? `yt-search:${query}` : null, async () => {
    try {
      return { tracks: await youtube.search(query), limited: false };
    } catch (error) {
      if (error instanceof DailyLimitError) return { tracks: [], limited: true };
      throw error;
    }
  });
  return {
    query,
    artist: named.data ?? sung.data ?? null,
    songs,
    // While the next results load, the ones on screen stay
    shown: useLast(songs.data),
    videos,
    wanted,
    search: () => setAsked(query),
  };
}
type Famous = ReturnType<typeof useFamous>;

/** What this browser already knows about, shown before anything has been fetched */
function useKnownArtist(query: string): Artist | undefined {
  const { library, history } = useApp();
  const ids = [...new Set([...library.filter((e) => e.kind === 'artist').map((e) => e.id), ...history.slice(0, 60).map((h) => h.artistId)])];
  const key = nameKey(query);
  return key.length < 2 ? undefined : ids.map((id) => artistStore.get(id)).find((a) => a && nameKey(a.name).startsWith(key));
}

const FamousResults: React.FC<{ famous: Famous; artist?: Artist | null }> = ({ famous, artist }) => {
  const [more, setMore] = useState(false);
  const { songs, shown, videos, wanted, query } = famous;
  const from = `find:${query}`;
  return (
    <section className={`yt-results ${songs.data ? '' : 'is-loading'}`}>
      {artist && <ArtistStrip artist={artist} />}
      {!shown && !songs.failed && <RowSkeletons count={6} />}
      {shown && shown.tracks.length > 0 && (
        <>
          <TrackList tracks={shown.tracks.slice(0, more ? 40 : 7)} from={from} header={false} />
          {shown.tracks.length > 7 && (
            <button className="see-more" onClick={() => setMore(!more)}>
              {more ? 'Show less' : 'See more songs'}
            </button>
          )}
        </>
      )}
      {hasYouTube && query.length > 1 && !wanted && shown && (
        <button className="yt-ask" onClick={famous.search}>
          <YouTubeIcon size={24} />
          <span>Search YouTube for “{query}”</span>
        </button>
      )}
      {wanted &&
        (videos.failed ? (
          <Notice title="Can't reach YouTube" action="Try again" onAction={videos.retry} />
        ) : !videos.data ? (
          <RowSkeletons count={4} />
        ) : videos.data.limited ? (
          <Notice title="YouTube search is used up for today">
            The songs and artists above still work, and so does pasting a YouTube link here.
          </Notice>
        ) : (
          videos.data.tracks.length > 0 && (
            <>
              <h2 className="shelf-title">
                <YouTubeIcon size={22} /> From YouTube
              </h2>
              <TrackList tracks={videos.data.tracks} from={`yt-search:${query}`} header={false} />
            </>
          )
        ))}
    </section>
  );
};

/** The artist a search was for, with Follow and play right there */
const ArtistStrip: React.FC<{ artist: Artist }> = ({ artist }) => {
  const { navigate, isPlayingFrom, togglePlayFrom, inLibrary, toggleFollowArtist } = useApp();
  const from = `artist:${artist.id}`;
  const playing = isPlayingFrom(from);
  // Known here first, so following one of an artist's channels counts for the other
  useEffect(() => artistStore.add([artist]), [artist]);
  const following = inLibrary('artist', artist.id);
  const open = () => {
    artistStore.add([artist]);
    navigate({ page: 'artist', id: artist.id });
  };
  return (
    <div className="search-hero-strip" {...pressable(open, artist.name)}>
      <div className="search-hero-main">
        <ArtistPic artist={artist} width={96} />
        <div>
          <div className="search-hero-name">{artist.name}</div>
          <div className="search-hero-sub">
            Artist{artist.followers > 0 && `, ${formatCount(artist.followers)} ${artist.source === 'youtube' ? 'subscribers on YouTube' : 'followers'}`}
          </div>
        </div>
      </div>
      <div className="search-hero-actions">
        <button
          className="follow-outline-btn"
          aria-pressed={following}
          onClick={(e) => {
            e.stopPropagation();
            toggleFollowArtist(artist);
          }}
        >
          {following ? 'Following' : 'Follow'}
        </button>
        <button
          className="big-play-btn small"
          aria-label={`${playing ? 'Pause' : 'Play'} ${artist.name}`}
          onClick={(e) => {
            e.stopPropagation();
            togglePlayFrom(from, () => music.artistTracks(artist.id));
          }}
        >
          <PlayPauseIcon playing={playing} size={20} />
        </button>
      </div>
    </div>
  );
};

/** The cover of what is biggest in a genre right now */
const GenreArt: React.FC<{ name: string }> = ({ name }) => {
  const [ref, seen] = useSeen<HTMLSpanElement>('200px');
  const top = useQuery(seen ? `genre-cover:${name}` : null, () => audius.trending(name, 4, 'month')).data?.find((t) => t.coverUrl !== EMPTY_COVER);
  return (
    <span ref={ref} className="category-card-art">
      {top ? <Pic src={top.coverUrl} width={112} /> : <NowPlayingViewIcon size={56} />}
    </span>
  );
};

const RecentSearches: React.FC = () => {
  const { setSearchQuery } = useApp();
  const searches = useSearches();
  if (searches.length === 0) return null;
  return (
    <section className="recent" aria-label="Recent searches">
      <div className="recent-head">
        <h2>Recent searches</h2>
        <button onClick={forgetSearches}>Clear</button>
      </div>
      <div className="recent-list">
        {searches.map((text) => (
          <span key={text}>
            <button onClick={() => setSearchQuery(text)}>{text}</button>
            <button className="recent-x" aria-label={`Remove ${text}`} title="Remove" onClick={() => forgetSearch(text)}>
              <CloseIcon size={12} />
            </button>
          </span>
        ))}
      </div>
    </section>
  );
};

const Browse: React.FC = () => {
  const { navigate } = useApp();
  return (
    <>
      <RecentSearches />
      <h1 className="browse-heading">Browse genres</h1>
      <div className="browse-grid">
        {GENRES.map((genre) => (
          <div
            key={genre.slug}
            className="category-card"
            style={{ backgroundColor: genre.color }}
            {...pressable(() => navigate({ page: 'genre', id: genre.slug }), genre.name)}
          >
            <span className="category-card-title">{genre.name}</span>
            <GenreArt name={genre.name} />
          </div>
        ))}
      </div>
    </>
  );
};

const NOTHING_YET: Awaited<ReturnType<typeof audius.search>> = { tracks: [], artists: [], albums: [], playlists: [] };

const Results: React.FC<{ query: string; typed: string }> = ({ query, typed }) => {
  const { ownPlaylists, settings } = useApp();
  // Once someone has stayed with it for a moment
  useEffect(() => {
    if (!settings.learn) return;
    const timer = window.setTimeout(() => rememberSearch(typed), REMEMBER_MS);
    return () => window.clearTimeout(timer);
  }, [typed, settings.learn]);
  const famous = useFamous(typed);
  const known = useKnownArtist(typed);
  const singer = famous.artist ?? known ?? null;
  const [chosen, setChosen] = useState<Tab>('All');
  const search = useQuery(`search:${query.toLowerCase()}`, () => audius.search(query, 40));
  const independent = useLast(search.data);

  const { tracks, playlists, artists: others, albums: otherAlbums } = independent ?? NOTHING_YET;
  const famousAlbums = famous.shown?.albums ?? [];
  const albums = [...famousAlbums, ...otherAlbums];
  // The famous artist first, then the independent ones
  const artists = singer ? [singer, ...others] : others;
  const mine = ownPlaylists.filter((pl) => pl.title.toLowerCase().includes(query.toLowerCase()));
  const songs = [...(famous.shown?.tracks ?? []), ...(famous.videos.data?.tracks ?? []), ...tracks];
  const counts: Record<Tab, number> = {
    All: 1,
    Songs: songs.length,
    Artists: artists.length,
    Albums: albums.length,
    Playlists: playlists.length + mine.length,
  };
  const tabs = (Object.keys(counts) as Tab[]).filter((tab) => counts[tab] > 0);
  const isEmpty = songs.length + artists.length + albums.length + counts.Playlists === 0;
  // The chosen tab may be empty for a new search
  const tab = tabs.includes(chosen) ? chosen : 'All';

  const from = `search:${query.toLowerCase()}`;
  const fixed = <T,>(data: T[]) => ({ data, failed: false, retry: search.retry });

  return (
    <>
      <h1 className="sr-only">Search results for {query}</h1>
      <div className="tab-row" hidden={tabs.length < 2}>
        {tabs.map((name) => (
          <button key={name} className={`pill-chip ${tab === name ? 'active' : ''}`} aria-pressed={tab === name} onClick={() => setChosen(name)}>
            {name}
          </button>
        ))}
      </div>

      {/* In the same place from the first letter on, so it doesn't start over when the rest arrives */}
      {tab === 'All' && <FamousResults famous={famous} artist={singer} />}
      {!independent && search.failed && <LoadError onRetry={search.retry} />}
      {isEmpty && independent && famous.songs.data && !famous.videos.data?.tracks.length && (
        <Notice title={`Nothing found for “${query}”`}>Check the spelling, or try a genre like phonk or lo-fi.</Notice>
      )}
      {tab === 'All' && (
        <>
          <Shelf title="Albums" query={fixed(famousAlbums)} render={(c) => <CollectionCard key={c.id} collection={c} />} />
          {tracks.length > 0 && (
            <section style={{ marginBottom: 32 }}>
              <h2 className="shelf-title search-group-title">Independent songs and remixes</h2>
              <TrackList tracks={tracks.slice(0, 8)} from={from} header={false} />
            </section>
          )}
          <Shelf title="Independent artists" query={fixed(others)} render={(a) => <ArtistCard key={a.id} artist={a} />} />
          <Shelf title="Independent albums" query={fixed(otherAlbums)} render={(c) => <CollectionCard key={c.id} collection={c} />} />
          <Shelf title="Playlists" query={fixed(playlists)} render={(c) => <CollectionCard key={c.id} collection={c} />} />
        </>
      )}
      {tab === 'Songs' && <TrackList tracks={songs} from={from} />}
      {tab !== 'All' && tab !== 'Songs' && (
        <div className="media-grid">
          {tab === 'Artists' && artists.map((a) => <ArtistCard key={a.id} artist={a} />)}
          {tab === 'Albums' && albums.map((c) => <CollectionCard key={c.id} collection={c} />)}
          {tab === 'Playlists' && mine.map((pl) => <OwnPlaylistCard key={pl.id} playlist={pl} />)}
          {tab === 'Playlists' && playlists.map((c) => <CollectionCard key={c.id} collection={c} />)}
        </div>
      )}
    </>
  );
};
