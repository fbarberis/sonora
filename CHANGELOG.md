# Changelog — Sonora

Todos los cambios notables de cada versión publicada de **Sonora** se documentan en este archivo.
El flujo de **GitHub Actions** extrae automáticamente la sección de cada tag (`vX.Y.Z`) para armar las notas del Release.

> **Regla de publicación (Release Checklist):**
> 1. Agregar la nueva sección `## [vX.Y.Z] — AAAA-MM-DD` arriba de este archivo.
> 2. Si hay nuevas funciones, sumarlas a [`docs/index.html`](./docs/index.html) y [`docs/changelog.html`](./docs/changelog.html).
> 3. Validar las páginas con `sloplint.mjs` (`0 FAIL`) antes de hacer push y taggear.

---

## [v2.1.0] — 2026-12-30

### Added
- **Audiophile v2.1–v2.2 Features:** DR14 dynamic range analysis (with automatic backfill for previously analyzed tracks), fuzzy search, Last.fm & ListenBrainz scrobbling, Library/Settings JSON backup & restore, digital booklets, FIR room/headphone convolution (REW `.wav`), Party Mode with salted `scrypt` PIN & HTTP 429 rate limiting, Signal Path card, hardware performance profiles (`auto` / `low_power` / `balanced` / `high`), and native Electron folder picker (`sonora:pick-folder`).

### Audio Engine & Playback Quality
- **Zero-Dropout WASAPI & RAM Pre-Buffering:** switched `mpv` to `--wasapi-exclusive-buffer=default`, added 128 MiB RAM pre-buffering (`--cache=yes`, `--demuxer-max-bytes=128MiB`, `--demuxer-readahead-secs=30`, `--audio-buffer=1.0`), `--audio-stream-silence=yes`, `--audio-wait-open=0.15`, and `PRIORITY_HIGH` on the `mpv` process.
- **Eliminated On-Play Disk Contention:** removed automatic `ffmpeg` analysis spikes triggered during track playback start.
- **Web/Cast Stream & DSP Integrity:** added `-vn -map 0:a:0` to prevent embedded FLAC artwork from corrupting MP3 transcodes, wired real FIR convolution via `-filter_complex` (`afir`) on web/cast streams, defaulted desktop web streaming to lossless (`original`), reloaded streams cleanly on live DSP changes while preserving playback position, and restored `positionSec` on page reload.
- **Truthful Signal Path & Plex Metadata:** added the `FIR Convolution` stage (never reporting Bit-Perfect when FIR is active), reported honest `bypassed` status for Volume Leveling when LUFS is pending, and fixed Plex DSD (`dsd|dsf|dff`) / lossless classification.

### UI, Mobile, i18n & Accessibility
- **Clean Default Now Playing & Mobile Lyrics Fix:** default `NowPlayingOverlay` view is now artwork & controls only (Lyrics and Album info toggle manually). On mobile, opening Lyrics cleanly replaces the artwork with a compact mini-player strip and zero overlap; the mobile header bar hides the redundant format pill on `< sm` to eliminate button collisions.
- **Embedded Lyrics Fix (`[object Object]`):** updated `extractEmbeddedLyrics` for `music-metadata` v10+ (`{ text, syncText }` objects converted to LRC/plain text) with automatic SQLite cleanup of corrupted cached rows.
- **100% ES/EN i18n Parity (`712/712` keys):** completed full localization across MUSE DSP Engine, Quick Guide, Tracks, Playlists (including starter Smart Playlists), History, Offline Downloads, Hardware & Backup, Sleep Timer, and Now Playing.
- **Accessibility & Stability:** added React `ErrorBoundary`, accessible `<Dialog>` focus trap, WCAG AA contrast across Dark/Light themes, automatic case/diacritic genre normalization, and `tsc --noEmit` enforcement in the `web` build.

### Security
- **Secret Masking & Safe Saves:** masked all API keys, tokens, and hashes in `GET /api/settings` and backup exports; `POST /api/settings` ignores empty secret fields unless explicitly listed in `clearSecrets`.
- **Network & Electron Hardening:** restricted CORS to localhost / private LAN / Tailscale origins and registered Electron `setWindowOpenHandler` to open external links safely in the system browser.

---

## [v2.0.1] — 2026-12-30

### Added
- **Automatic Update Check (ON by default):** new **Updates** section in Settings (`check_updates: true` by default) with a lightweight cached GitHub Releases check (no telemetry), non-intrusive top update banner, and dismiss-per-version support.
- **Clean In-App Desktop Updater:** streams the platform installer with live progress, verifies its SHA-256 checksum against `SHA256SUMS.txt`, launches the installer detached, and cleanly quits Sonora Core + Electron so no files remain locked.
- **Matching Android Companion APK Link:** direct download link for the release's matching `sonora-mobile-android.apk` in both Settings and the Update banner/modal.
- **Dynamic Health Version:** `/api/health` now reads and reports the real version from `package.json`.

---

## [v2.0.0] — 2026-12-29

### Added
- **Editorial UI Redesign (Light & Dark):** refreshed Hi-Fi magazine aesthetic with greeting header, 4-card stats strip (`Artists`, `Albums`, `Tracks`, `Credits`), accent-colored **Recent Activity** hero band (`Played | Added`), circular **Artists in your library** strip, and subtle card elevation.
- **Ultra-Minimal Simple Mode:** 1-click **`Simple | Advanced`** toggle in the top bar/sidebar. Simple Mode hides the sidebar completely and shows only **Home · Albums · Artists · Now Playing**.
- **TV / Screen Display Casting (`/display` + DashCast):** fullscreen `Now Playing` display with head-safe full-bleed artist photography, dominant-color frosted bottom bar, overlapping album art, live waveform, optional synced lyrics, QR code, and direct **DashCast (`84912283`)** casting to Chromecast TVs.
- **Unified Local + Plex Music Library + Streaming:** idempotent SQLite source columns (`local`, `plex`, `ytmusic`, `spotify`, `music_assistant`), full **Plex Music Library** integration (auto-detection, Plex.tv PIN OAuth, music/playlist sync, artwork & bit-perfect stream proxy), `+ Library` button on YouTube Music results, and `All | Local | Plex | Streaming` filter pills in Albums and Artists.
- **Dynamic Album-Color Now Playing & Enhanced Android Auto:** offline Canvas dominant-color tint in `NowPlayingOverlay` synced to Android system bars, `Lossless`/`Hi-Res`/`DSD` badge, and Android Auto **Playlists** browsing + queue `Next`/`Previous` controls.

### Fixed
- **Windows Electron Tray Icon:** replaced SVG data-URL with real `icon.ico` / `icon.png` (`32×32`), bundled `assets/**/*` in packaged builds, and added configurable **Window close behavior** (`Minimize to system tray` / `Quit Sonora completely`).
- **DisplayView Head-Safety:** switched background artist framing from `object-center` to `object-top` so band/artist heads are never clipped on widescreen TVs.
- **i18n & Multi-Language Enrichment Polish:** exhaustive EN/ES parity with synchronous `localStorage` caching, multi-language enrichment preservation (`albums.review_i18n_json`, `artists.bio_i18n_json`), and language-aware batch enrichment.
- **UI & Mobile Companion Polish:** themed in-app toast notifications (`ToastHost`), sticky **A–Z** quick-jump rail in Artists (up to 2,000+ artists), mobile auto-follow of active server playback, `NowPlayingOverlay` Back/Close header, and right-edge volume slider layout fix.
- **Streaming & Casting Fixes:** YouTube Music direct `yt-dlp` audio proxy + `✓ In Library` badge, Spotify playlist tracklists & counts, Music Assistant search error handling & artists results, and DashCast `castv2-client` ES5 controller fix.
- **Audio Playback Stability:** restored clean `mpv` playback flags (`--cache=no`, `--ad-lavc-threads=2`, `--ytdl=no`).

---

## [v1.3.0] — 2026-12-29

### Agregado
- **Multi-Room sincronizado (Agrupación de zonas):** agrupación 1-clic entre WASAPI, Sonora Bridge y parlantes de red desde `ZonePickerPopover`, con volumen individual y ajuste fino de sincronía (`-500` a `+500 ms`), redirección automática de controles al líder y reloj sincronizado (`startAtMs` / `serverNowMs`) en `bridge/sonora-bridge.mjs`.
- **Reproducción Gapless real en `mpv`:** pre-encolado nativo (`playlist-clear` + `loadfile append` + observación de `path`) sin silencios entre temas para discos en vivo, música clásica y álbumes conceptuales.
- **Donaciones integradas en la app:** `DonateModal` y endpoint `GET /api/donations` incluidos en los instaladores multiplataforma (Ko-fi, Cafecito, Mercado Pago Alias/CVU y Crypto USDT/BTC).
- **Tests unitarios:** cobertura de agrupación Multi-Room, ajuste de delay, redirección al líder y disolución limpia (`8/8` tests en verde).

### Mejorado y corregido
- Limpieza de textos `\$0` literales en 5 vistas de la interfaz (`DirectStreamingPanel`, `OnboardingModal`, `AlbumDetailView`, `SettingsView`, `StreamingView`).
- Actualización del Roadmap oficial dentro de la app (`GET /api/roadmap`): funciones entregadas movidas a *Recién lanzado* (`shipped`: 10 ítems).

---

## [v1.2.0] — 2026-12-29

### Agregado
- **Windows 0-dependencias:** instalador `.exe` y `.zip` portable con `mpv.exe` y `ffmpeg.exe` integrados, más buffer de hardware WASAPI Exclusivo de 75 ms sin underruns.
- **Navegación y organización:** vista de carpetas reales (`Folder Browsing`), auto-descubrimiento UDP `:4748` (`SONORA_CORE=auto`), Playlists Inteligentes (Smart Playlists) y Perfiles familiares independientes.
- **Portabilidad y despliegue:** letras offline `.lrc`, Android Auto, **Sonora Appliance** (`install-appliance.sh`) y plantillas Docker para NAS (Synology, QNAP, TrueNAS, Unraid).
- **Guía visual y videos:** página de onboarding visual y 2 videos 1080p con subtítulos en 5 idiomas (`ES`, `EN`, `PT`, `FR`, `DE`).

---

## [v1.1.0] — 2026-12-29

### Agregado
- Pipeline de **GitHub Actions** multiplataforma: Windows (`.exe`/`.zip`), macOS (`arm64`/`x64` `.dmg`), Linux (`.AppImage`/`.deb`), Android APK y Docker multi-arch (`ghcr.io/fbarberis/sonora:latest`, `amd64`/`arm64`) con `SHA256SUMS.txt`.

---

## [v1.0.0] — 2026-12-29

### Agregado
- **Lanzamiento inicial:** Core local-first SQLite FTS5, grafo cruzado de metadatos (compositores, productores, músicos, sellos, estudios y obras), **Signal Path veraz** con telemetría en vivo desde `mpv`/WASAPI, **Android 14+ Bit-Perfect USB DAC**, letras reactivas a 60 FPS y soporte multilenguaje con traducción única vía LLM.
