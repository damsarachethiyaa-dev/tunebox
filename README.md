<div align="center">

  <a href="https://damsarachethiyaa-dev.github.io/tunebox/">
    <img src="docs/icon.svg" width="112" alt="TuneBox app icon" />
  </a>

  # TuneBox

  ### Free music player for Web, Windows and Android

  **Open the box, play the music.**  
  *No account, no ads, no tracking. All the code is open.*

  <br />

  <p>
    <a href="https://damsarachethiyaa-dev.github.io/tunebox/app/"><img src="https://img.shields.io/badge/LIVE_DEMO-PLAY_IN_BROWSER-ff2436?style=for-the-badge&logo=googlechrome&logoColor=white&labelColor=000000" alt="Play in your browser" /></a>
    &nbsp;
    <a href="https://github.com/damsarachethiyaa-dev/tunebox/releases/latest/download/TuneBox-Setup.exe"><img src="https://img.shields.io/badge/WINDOWS-DOWNLOAD_.EXE-ffffff?style=for-the-badge&labelColor=000000" alt="Download for Windows" /></a>
    &nbsp;
    <a href="https://github.com/damsarachethiyaa-dev/tunebox/releases/latest/download/TuneBox.apk"><img src="https://img.shields.io/badge/ANDROID-DOWNLOAD_.APK-ffffff?style=for-the-badge&logo=android&logoColor=white&labelColor=000000" alt="Download for Android" /></a>
  </p>

  <p>
    <a href="https://github.com/damsarachethiyaa-dev/tunebox/releases"><img src="https://img.shields.io/github/v/release/damsarachethiyaa-dev/tunebox?style=for-the-badge&label=VERSION&color=ff2436&labelColor=000000" alt="Newest version" /></a>
    &nbsp;
    <a href="LICENSE"><img src="https://img.shields.io/badge/LICENSE-GPL--3.0-ffffff?style=for-the-badge&labelColor=000000" alt="GPL-3.0" /></a>
  </p>

  <br />

  <a href="https://damsarachethiyaa-dev.github.io/tunebox/app/">
    <img src="docs/img/app.webp" width="92%" alt="TuneBox on a computer" />
  </a>

</div>

<br />

## Three ways to use it

| | |
|---|---|
| **Web** | [Open the live demo](https://damsarachethiyaa-dev.github.io/tunebox/app/). Nothing to install. |
| **Windows 10 and 11** | [TuneBox-Setup.exe](https://github.com/damsarachethiyaa-dev/tunebox/releases/latest/download/TuneBox-Setup.exe), or [TuneBox-Portable.exe](https://github.com/damsarachethiyaa-dev/tunebox/releases/latest/download/TuneBox-Portable.exe) without installing |
| **Android 8 and newer** | [TuneBox.apk](https://github.com/damsarachethiyaa-dev/tunebox/releases/latest/download/TuneBox.apk) |

> [!NOTE]
> The Windows app isn't signed, so Windows may show a warning the first time: choose **More info**, then **Run anyway**.

## What it does

- **Plays independent music at once.** Songs, playlists and albums from [Audius](https://audius.co), with nothing to set up.
- **Plays famous songs** through YouTube's own player, once you add your own free key ([how](YOUTUBE-SETUP.md)). Pasting a YouTube link in the search box works without one.
- **Moves the lyrics with the song**, small beside the player or on a full page.
- **Keeps playing when you leave.** Android: with the screen off, with buttons on the lock screen, and videos in a floating window. Windows: from the icon near the clock, and videos in a small window in the corner.
- **Learns what you like.** Mixes, stations and suggestions come from what you play. That stays on your device, and you can turn it off.
- **Tells you about new music** by the artists you follow.
- **Takes your YouTube playlists along.** Paste the link of a public playlist and save all of it to your library.
- **Falls asleep with you.** The sleep timer gets quieter and stops, after some minutes or after this song.
- **Waits for the internet.** When the connection drops, the same song goes on by itself as soon as it is back.
- **Feels right on a phone.** Swipe the player left or right to change songs, up to open it and down to close it.
- **Works by keyboard.** Space plays and pauses, Ctrl K searches, ? shows every key.
- **Takes links from other apps.** On Android, share a YouTube video or playlist to TuneBox.
- **Equalizer, sharp pictures, calm mode, keyboard and headphone buttons.**
- **Moves with you.** Likes, playlists and history fit in one backup file.

<div align="center">
  <img src="docs/img/phone.webp" width="30%" alt="TuneBox on an Android phone" />
  &nbsp;
  <img src="docs/img/settings.webp" width="62%" alt="TuneBox settings, with the box for your own YouTube key" />
</div>

## Your YouTube key

There is no key in this repository or in the downloads. Google asks everyone to use their own, and it is free. TuneBox checks it, keeps it on your device and sends it only to Google. The steps are in [YOUTUBE-SETUP.md](YOUTUBE-SETUP.md), and TuneBox shows them too.

## Build it yourself

You need [Node.js](https://nodejs.org) 20 or newer.

```powershell
git clone https://github.com/damsarachethiyaa-dev/tunebox
cd tunebox
npm install
npm run dev
```

TuneBox is then at http://localhost:5173.

**Windows app** (in `desktop/out`):

```powershell
cd desktop
npm install
npm run exe:public
```

**Android app** (in `android/build/outputs/apk/release`), with JDK 17 and the Android SDK:

```powershell
npm run build:public
cd android
./gradlew assembleRelease
```

**Everything at once,** checked for keys, with the versions kept equal:

```powershell
node scripts/public.mjs
```

## What is where

```text
src/        The player: React 19 and TypeScript, plain CSS
  audio/    Playing songs: Audius and YouTube's own player behind one set of buttons
  data/     Where songs, pictures, lyrics and suggestions come from
desktop/    The Windows app (Electron)
android/    The Android app (Java, one WebView, a playback service)
docs/       The website, and in docs/app the live demo
scripts/    Makes and publishes a new version
```

## Good to know

- YouTube videos stay visible while they play, as YouTube asks. TuneBox can't download songs.
- Music, covers and lyrics come from Audius, YouTube, Apple Music, Deezer, LRCLIB, Wikipedia, Wikidata and ListenBrainz and belong to their owners. TuneBox isn't made or endorsed by any of them. Some of these services are free only for personal, non-commercial use.
- The font is [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans) (OFL), the icons are [Phosphor](https://phosphoricons.com) (MIT).

## License

[GPL-3.0](LICENSE). Made by [Chethiya Rathnasekara](https://damsarachethiyaa-dev.github.io/github-portfolio/).
