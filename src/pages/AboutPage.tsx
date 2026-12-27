import React from 'react';
import { TuneBoxWordmark } from '../components/Icons';

const Ext: React.FC<{ href: string; children: React.ReactNode }> = ({ href, children }) => (
  <a href={href} target="_blank" rel="noreferrer">
    {children}
  </a>
);

export const AboutPage: React.FC = () => (
  <div className="page">
    <div className="prefs-container about">
      <TuneBoxWordmark height={34} />
      <h1>About TuneBox</h1>
      <p>TuneBox is a free player for music. It isn&apos;t made by or connected to Audius, YouTube, Apple or Deezer.</p>

      <h2>Where the music comes from</h2>
      <p>
        Independent music comes from <Ext href="https://audius.co">Audius</Ext>, where artists publish
        their own music. The songs belong to their artists and are played under the{' '}
        <Ext href="https://audius.org/open-music-license.pdf">Audius Open Music License</Ext>, unless a song&apos;s page
        says otherwise. Each song, artist and playlist has a link to its own page on Audius.
      </p>
      <p>
        Songs marked with the YouTube logo come from <Ext href="https://www.youtube.com">YouTube</Ext> through YouTube API
        Services, and play in YouTube&apos;s own player, which may show ads.
      </p>
      <p>
        Album details and covers come from <Ext href="https://music.apple.com">Apple Music</Ext>, and every album links to its
        page there. Artist photos, more covers, release dates and similar artists come from <Ext href="https://www.deezer.com">Deezer</Ext>. Lyrics come from <Ext href="https://lrclib.net">LRCLIB</Ext>, biographies from{' '}
        <Ext href="https://www.wikipedia.org">Wikipedia</Ext>, stage photos from <Ext href="https://commons.wikimedia.org">Wikimedia Commons</Ext>, credits from <Ext href="https://www.wikidata.org">Wikidata</Ext>, and
        similar artists from <Ext href="https://listenbrainz.org">ListenBrainz</Ext>.
      </p>
      <p>
        If a song shouldn&apos;t be there, please <Ext href="https://audius.co/legal/terms-of-use">tell Audius</Ext> or{' '}
        <Ext href="https://support.google.com/youtube/answer/2807622">YouTube</Ext>. Once they remove it, it&apos;s gone from TuneBox too.
      </p>

      <h2>Privacy</h2>
      <p>
        TuneBox has no accounts, ads or tracking. Your likes, playlists, history, profile picture and settings are saved only on this
        device, and you can delete them in Settings.
      </p>
      <p>
        To find and play music, your browser contacts Audius and the servers that store its songs and pictures. They can
        see your internet address, what you search for and what you play, as described in the{' '}
        <Ext href="https://audius.co/legal/privacy-policy">Audius Privacy Policy</Ext>. When you see or play YouTube songs,
        your browser contacts YouTube in the same way, and the player may store cookies on your device, as described in the{' '}
        <Ext href="https://policies.google.com/privacy">Google Privacy Policy</Ext>. Apple, Deezer,
        LRCLIB, Wikipedia, Wikidata and ListenBrainz are asked for the names of songs and artists you look at. The Windows and
        Android apps ask GitHub whether there is a newer version.
      </p>

      <h2>Terms</h2>
      <p>
        By using TuneBox you also use Audius, so the <Ext href="https://audius.co/legal/terms-of-use">Audius Terms of Use</Ext>{' '}
        and <Ext href="https://audius.co/legal/api-terms">API Terms</Ext> apply. By playing YouTube songs you agree to the{' '}
        <Ext href="https://www.youtube.com/t/terms">YouTube Terms of Service</Ext>. Icons are by{' '}
        <Ext href="https://phosphoricons.com">Phosphor</Ext> (MIT license), and the font is{' '}
        <Ext href="https://github.com/tokotype/PlusJakartaSans">Plus Jakarta Sans</Ext> (Open Font License).
      </p>
    </div>
  </div>
);
