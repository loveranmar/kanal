<h1 align="center">Kanal</h1>

<p align="center">
  <strong>A clean, fast IPTV player for iPhone. Paste a playlist and start watching.</strong>
</p>

<p align="center">
  <img src="assets/readme/banner.png" alt="Kanal" width="800" />
</p>

---

## What is Kanal?

Kanal turns an M3U playlist or Xtream account into a streaming app that feels native on iPhone: a featured hero, curated rows, a dedicated Live TV guide and Apple's liquid-glass tab bar. It handles the messy parts of real-world IPTV (huge playlists, duplicate channels, formats iOS can't play) so the experience just works.

## Features

- **M3U and Xtream** — Paste any M3U link. Xtream `get.php` links are detected automatically and loaded through the provider's catalogue API, with posters, plots and ratings
- **Live TV guide** — Pinned category chips, one-tap playback and channel zapping from inside the player
- **Movies and series** — Backdrop hero, season and episode browsing, resume where you left off
- **Smart catalogue** — SD/HD duplicates merged into one channel, repeated name prefixes trimmed, local categories ranked first, adult content hidden by default
- **Plays MKV in-app** — Files iOS can't open are rewrapped to MP4 on the fly and played by the system decoder. No second app needed
- **Resilient playback** — Prefers HLS for Xtream live streams, retries busy or single-connection providers, and falls back from HD to SD
- **My library** — Favourites, watch history and multiple playlists, cached on device

<!-- TODO: Add screenshots -->
<!-- ![Home](assets/readme/home.png) -->
<!-- ![Live TV](assets/readme/live.png) -->

## How Playback Works

| Source                         | Played by                              |
|--------------------------------|----------------------------------------|
| HLS (`.m3u8`)                  | AVPlayer, directly                     |
| Xtream live (`.ts`)            | AVPlayer, via the `.m3u8` variant      |
| MP4 / MOV                      | AVPlayer, directly                     |
| MKV (H.264 / HEVC)             | In-app engine, remuxed to fragmented MP4 |
| DTS / TrueHD audio             | In-app engine, converted to AAC        |

The in-app engine runs [Mediabunny](https://github.com/Vanilagy/mediabunny) inside a hidden web view and streams with backpressure, so only about a minute of video is downloaded ahead of the playhead.

## Tech Stack

- **Framework:** [Expo](https://expo.dev) SDK 58 with [Expo Router](https://docs.expo.dev/router/introduction/) and native tabs
- **Video:** [expo-video](https://docs.expo.dev/versions/latest/sdk/video/) (AVPlayer) and [Mediabunny](https://mediabunny.dev) for MKV
- **Images:** [expo-image](https://docs.expo.dev/versions/latest/sdk/image/) with memory and disk caching
- **Storage:** [expo-file-system](https://docs.expo.dev/versions/latest/sdk/filesystem/) for playlists, catalogue and state
- **Typeface:** [Figtree](https://fonts.google.com/specimen/Figtree)

## Getting Started

```bash
# Clone the repo
git clone https://github.com/loveranmar/kanal.git
cd kanal

# Install dependencies
npm install

# Start the dev server
npx expo start
```

Scan the QR code with your iPhone camera to open Kanal in [Expo Go](https://expo.dev/go), then paste your playlist link. No playlist? Pick one of the free public lists on the welcome screen. The liquid-glass tab bar requires iOS 26.

## License

[MIT](LICENSE). You can use, modify and distribute Kanal freely. The bundled Mediabunny build is [MPL-2.0](https://github.com/Vanilagy/mediabunny/blob/main/LICENSE). Kanal does not provide any channels or content.

---

<p align="center">
  Built by <a href="https://github.com/loveranmar">@loveranmar</a>
</p>
