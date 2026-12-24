<p align="center">
  <img src="./assets/icons/velocine-icon-rounded.png" width="96" height="96" alt="VeloCine Logo" />
</p>

<h1 align="center">VeloCine</h1>

<p align="center">
  <a href="./README.md">简体中文</a> | <strong>English</strong>
</p>

<p align="center">
  A web &amp; PWA client for Emby. Useful on in-car screens, tablets, or any device without a native Emby app.
</p>

---

## Features

- **Playback**: Direct-plays local files and `.strm` links first; falls back to audio-only remux or HLS transcoding (`1080P` / `720P`) while keeping progress.
- **Gestures & Back Nav**: Tap for controls, double-tap ±15s, drag to seek / adjust brightness / volume, long-press to boost speed and slide left/right to tune (`0.5x–4x`). Mobile edge-swipe steps back through dialogs, player, and pages.
- **Danmaku & Subtitles**: Works with `danmu_api` / Dandanplay v2 (custom user source, T2S conversion, dedup, block words). Subtitles are converted and cached with size, position, and offset controls.
- **Intro / Credits Skip**: Reads Emby / StrmAssistantPro chapter markers for auto intro skip (with undo) and next-episode countdown.
- **Media Management**: Watched / favorite toggles; permission-gated delete, metadata edit/identify, and image replacement; admin console for full library scan, tasks, sessions, logs, and restart.
- **Multi-Server**: `EMBY_URL` is optional—users can enter or switch Emby servers on the login screen. Preferences and subtitle caches are isolated per server, and passwords are never saved.
- **Codec Check**: Home-screen check for browser codec support and direct-link reachability.
- **PWA**: Installable on mobile or desktop; video streams bypass the Service Worker directly to origin.

---

## Deploy

```bash
cp docker-compose.example.yaml docker-compose.yaml
docker compose up -d
```

`docker-compose.yaml` (`ghcr.io/zacklz/velocine:latest`, `amd64` / `arm64`):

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
      # Optional: leave blank to enter the Emby URL on login
      - EMBY_URL=http://your-emby-server:8096
      # Optional: allow user-entered private LAN IPs
      # - ALLOW_PRIVATE_EMBY_SERVERS=false
      # Optional: STRM 302 service URL (for the home-screen link check)
      # - STRM_BASE_URL=http://your-strm-service:18003
      # Optional: default danmaku API (danmu_api / Dandanplay v2)
      # - DANMU_API_URL=http://your-danmu-api:9321
      # - DANMU_API_TOKEN=
      - PORT=18200
      - HOST=0.0.0.0
      - DATA_DIR=/app/data
```

Open `http://<server-ip>:18200`. To build locally, replace `image:` with `build: .` and run `docker compose up -d --build`.

---

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `EMBY_URL` | Empty | Default Emby server URL (entered on login if empty) |
| `ALLOW_PRIVATE_EMBY_SERVERS` | `false` | Allow private LAN IPs on the login screen |
| `STRM_BASE_URL` | Empty | External STRM / 302 service URL for connectivity test |
| `DANMU_API_URL` | Empty | Default danmaku API URL |
| `DANMU_API_TOKEN` | Empty | Default danmaku API token |
| `PORT` | `18200` | Server port |
| `HOST` | `0.0.0.0` | Listen address |
| `DATA_DIR` | `./data` | Sessions, prefs, and caches |

---

## Development

Requires Node.js >= 20:

```bash
cp .env.example .env
npm install
npm run dev
```

Build and run:

```bash
npm run typecheck
npm run build
npm start
```

---

## Icons

512×512 PNG icons in `assets/icons/`:

| Rounded | Square | Circle |
| :---: | :---: | :---: |
| <img src="./assets/icons/velocine-icon-rounded.png" width="88" alt="Rounded" /> | <img src="./assets/icons/velocine-icon-square.png" width="88" alt="Square" /> | <img src="./assets/icons/velocine-icon-circle.png" width="88" alt="Circle" /> |
| `velocine-icon-rounded.png` | `velocine-icon-square.png` | `velocine-icon-circle.png` |

---

## License

[MIT](./LICENSE)
