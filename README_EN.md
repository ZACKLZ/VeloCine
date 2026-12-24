<p align="center">
  <img src="./assets/icons/velocine-icon-rounded.png" width="96" height="96" alt="VeloCine Logo" />
</p>

<h1 align="center">VeloCine</h1>

<p align="center">
  <a href="./README.md">简体中文</a> | <strong>English</strong>
</p>

<p align="center">
  An install-free Emby Web &amp; PWA cinema client — open your browser and press play, featuring direct-link &amp; compatibility playback, multi-server switching, danmaku, auto intro/credits skip, and a built-in media management console.<br />
  Especially handy on devices without a native Emby app, such as in-car browsers and tablets.
</p>

---

## Key Features

- **Direct Play + Smart Compatibility Mode**:
  - **Direct Play (default)**: Streams local files and `.strm` cloud direct links straight to the player for lossless quality, fast startup, and zero upload bandwidth usage on your home server.
  - **Compatibility Mode (fallback)**: Pairs with browser codec detection to warn about unsupported video codecs or Dolby / DTS audio tracks, with one-tap switching to **Audio-Only Remux** or transcoded HLS (`1080P 8M / 4M`, `720P 3.5M`) while preserving playback progress.
- **Complete Emby Media Management & Admin Console (permission-aware)**:
  - **Quick actions**: Mark watched / unwatched, toggle favorites;
  - **Delete media**: Available based on account permissions, showing file paths with a confirmation dialog for movies, series, and episodes;
  - **Metadata editor & identify**: Edit titles, original/sort titles, year, rating, tags, overview, and TMDB / TVDB / IMDb IDs, lock fields, refresh metadata, or re-identify remotely by keyword or ID;
  - **Image manager**: Browse, preview, apply online candidate posters/backdrops/logos/thumbs, upload local images, or delete existing artwork without needing direct client access to external image hosts;
  - **Emby Admin Console** (admins only): View server overview and installed plugins, trigger a one-tap full library scan, manage scheduled tasks and active sessions, inspect logs, and restart the Emby server.
- **Smooth Touch Gestures & PWA Installation**:
  - Tap to toggle controls, double-tap to seek ±15s or play/pause, swipe horizontally to preview seek, swipe vertically on the left for brightness and right for volume, and long-press for speed boost — **drag left or right while holding to adjust playback speed live (`0.5x–4x`)**;
  - Installable as a standalone PWA on mobile, tablet, and desktop with safe-area support, while video streams bypass the Service Worker directly to the origin.
- **Danmaku, Subtitles & Auto Intro/Credits Skip**:
  - Compatible with `danmu_api` / Dandanplay v2 APIs, supporting a global default server plus per-user custom sources, Traditional-to-Simplified Chinese conversion, deduplication, keyword filtering, and smooth rendering;
  - Automatically converts and caches subtitles with adjustable font size, position, background box, and timing offset;
  - Detects Emby / StrmAssistantPro intro and credits markers for automatic intro skipping (with one-tap undo and no re-trigger when scrubbing back) plus credits countdown autoplay.
- **One-Tap Codec Check**: Quickly check your browser's video/audio decoding support and direct-link connectivity right from the home screen to ensure smooth playback.
- **Multi-Server Switching**: Optionally set a default `EMBY_URL`, or leave it blank and let users enter and switch between any Emby servers right from the login page. User preferences and subtitle caches are isolated per server; passwords are never stored, and session tokens stay server-side in a protected store.
- **Edge-Swipe Back Navigation**: Syncs pages, player overlay, global modals, and management dialogs with the browser History API so mobile edge-swipe back navigates layer by layer cleanly, with edge dead-zones in the player to prevent accidental scrubbing.

---

## Quick Start (Docker Compose)

1. Copy the example compose file and adjust `EMBY_URL` for your setup (or leave it empty if users will enter servers manually):

```bash
cp docker-compose.example.yaml docker-compose.yaml
```

2. Edit `docker-compose.yaml` (uses the official multi-arch image `ghcr.io/zacklz/velocine:latest` for `amd64` / `arm64`):

```yaml
services:
  velocine:
    image: ghcr.io/zacklz/velocine:latest
    container_name: VeloCine
    restart: unless-stopped
    ports:
      - "18200:18200"
    volumes:
      - ./data:/app/data
    environment:
      - TZ=Asia/Shanghai
      # Optional: default Emby server URL; leave empty to require manual entry on login
      - EMBY_URL=http://your-emby-server:8096
      # Optional: allow user-supplied private LAN IPs (e.g., 192.168.x.x / 10.x.x.x)
      # - ALLOW_PRIVATE_EMBY_SERVERS=false
      # Optional: external STRM 302 redirect service URL for connectivity checks
      # - STRM_BASE_URL=http://your-strm-service:18003
      # Optional: global default danmaku API (danmu_api / Dandanplay v2 compatible)
      # - DANMU_API_URL=http://your-danmu-api:9321
      # - DANMU_API_TOKEN=
      - PORT=18200
      - HOST=0.0.0.0
      - DATA_DIR=/app/data
```

3. Pull and start the container (to build from source instead, replace `image:` with `build: .` and run `docker compose up -d --build`):

```bash
docker compose up -d
```

Open `http://<your-server-ip>:18200` in your browser. If exposing publicly behind a reverse proxy, make sure the proxy handles streaming throughput smoothly.

---

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `EMBY_URL` | Empty | Optional default Emby server URL. When empty, users enter their server URL and credentials on the login page. Users can also switch servers anytime. |
| `ALLOW_PRIVATE_EMBY_SERVERS` | `false` | Optional. Set to `true` to allow user-entered private LAN addresses (e.g., `192.168.x.x`). |
| `STRM_BASE_URL` | Empty | Optional external STRM / 302 service URL used by the home-screen connectivity check. |
| `DANMU_API_URL` | Empty | Optional global default danmaku API URL (`danmu_api` / Dandanplay v2 compatible). |
| `DANMU_API_TOKEN` | Empty | Optional access token for the global default danmaku API. |
| `PORT` | `18200` | HTTP server port. |
| `HOST` | `0.0.0.0` | Listen address. |
| `DATA_DIR` | `./data` | Directory for sessions, user preferences, and subtitle/danmaku caches. |

---

## Local Development

Requirements: Node.js >= 20

```bash
cp .env.example .env
# Edit .env and optionally set EMBY_URL

npm install
npm run dev
```

Production build and start:

```bash
npm run typecheck
npm run build
npm start
```

---

## Brand Assets

Standard icon assets are included under `assets/icons/` for dashboards, launchers, and bookmarks:

| Rounded (512×512) | Square (512×512) | Circle (512×512) |
| :---: | :---: | :---: |
| <img src="./assets/icons/velocine-icon-rounded.png" width="88" alt="Rounded" /> | <img src="./assets/icons/velocine-icon-square.png" width="88" alt="Square" /> | <img src="./assets/icons/velocine-icon-circle.png" width="88" alt="Circle" /> |
| `assets/icons/velocine-icon-rounded.png` | `assets/icons/velocine-icon-square.png` | `assets/icons/velocine-icon-circle.png` |

---

## License

[MIT](./LICENSE)
