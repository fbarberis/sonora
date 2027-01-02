# Changelog — Sonora

All notable changes for each published release of **Sonora** are documented in this file.
The **GitHub Actions** workflow automatically extracts the section for each tag (`vX.Y.Z`) to build the Release notes.

> **Release Checklist:**
> 1. Add the new `## [vX.Y.Z] — YYYY-MM-DD` section at the top of this file.
> 2. When adding new features, update [`docs/index.html`](./docs/index.html) and [`docs/changelog.html`](./docs/changelog.html).
> 3. Validate the pages with `sloplint.mjs` (`0 FAIL`) before pushing and tagging.

---

## [v2.2.0] — 2027-01-02

### Added
- **Android Direct USB Audio (Layer 3 UAC1/UAC2 via C++/JNI + 16 KB ELF Alignment):** custom userspace isochronous driver (`libsonora_usb_audio.so`) built over Linux `usbdevfs` with raw USB descriptor parsing (`UacDescriptorParser`), lossless 16/24/32-bit packing (`DirectUsbAudioSink`), fractional Bresenham packet scheduling (44.1 / 88.2 / 176.4 / 352.8 kHz), automatic fallback between Android 14+ Layer 1 (`MIXER_BEHAVIOR_BIT_PERFECT`) and Layer 3 Direct USB, and full Android 15/16 **16 KB ELF page-size alignment** (`0x4000`) across `arm64-v8a`, `armeabi-v7a`, and `x86_64`.
- **Android Bit-Perfect Level 1, Gapless & Hot-Plug:** strict lossless bit-depth negotiation (`32-bit > 24-bit packed > Float > 16-bit`), true gapless playback (`setNextUrl` + `gapless_advance`), instant USB DAC hot-plug pause/reconfigure, live Signal Path telemetry (`Direct USB UAC2/UAC1 · AudioFlinger bypassed`), native loading screen with 6 s timeout, and Android 15+ `BackgroundServiceStartNotAllowedException` safeguard.
- **Collapsible Box Sets & "Versions" Tab (DR14 Comparison):** multi-disc albums now group into collapsible discs with per-disc Play/Enqueue, Expand/Collapse All, and quick disc jump bar (3+ discs). New **Versions** tab (`GET /api/albums/:id/versions`) automatically groups alternate editions (Remaster, Deluxe, Vinyl Rip, SACD/DSD, MFSL, Japanese) with **DR14** comparison, **Best DR14** and **Highest Resolution** badges, and 1-click Play/Open.
- **First-Class Classical Music Browser (*Composer → Work → Movements & Performances*):** dedicated **Classical / Works** view (`GET /api/classical/composers`, `GET /api/classical/composers/:name/works`) extracting catalog numbers (`Op.`, `BWV`, `K.`, `KV`, `RV`, `D.`, `Hob.`), grouping multiple recordings/performances of the same work with conductors/ensembles/DR14 and ordered playable movements, plus automatic `work_title` tag extraction in the scanner.
- **Editorial Hi-Fi Home & Incremental Enrichment:** matte-slate editorial Home with **"Continue listening · Last session"** card (Advanced & Simple modes), 1-click **Smart Playlists** strip, hover Play controls in Recent Activity, `albums.deep_enriched_at` tracking so `Enrich batch` and `Deep Enrich` only process new un-enriched albums, and live spinners + progress feedback across all Settings metadata actions.

### Security & Hardening
- **16/16 Security Audit Fixes + USB Driver Hardening:** `fs.realpathSync.native` + `path.relative` booklet & Electron updater path confinement, atomic SQLite `db.transaction` + blocked `party_mode_*` keys on `POST /api/settings`, anti-SSRF origin/host validation on `/api/ma/image`, `/api/plex/art`, and `/api/streaming/yt/audio` (`--` flag guard), watched-folder confinement on `/api/folders/browse`, `SAFE_ZONE_ID_RE` validation on Music Assistant playback routes, upstream credential redaction in stream error logs, 30 s WebSocket ping/pong heartbeat, 60 req/min sliding-window rate limiter on sensitive write/auth endpoints, UTF-8 BOM on CSV exports, HTML escaping on `/api/feedback`, JNI array bounds checks + acquire/release atomics in `usb_uac_driver.cpp`, and `idx_credits_role_person` SQLite index.

### Improved & Fixed
- **UI/UX, Accessibility, Dependencies & 100% ES/EN i18n Parity:** added `aria-live`, `role="status"`, `role="alert"`, and `aria-describedby` across key views/modals, replaced silent `.catch(() => {})` calls with visible error banners + Retry, fixed narrow `< 375px` modal layouts, upgraded `@fastify/static@11` and `music-metadata@13`, added `CLAUDE.md`, and enforced 100% ES/EN translation parity via automated test `server/tests/i18nParity.test.ts` (`35/35` passing tests across 5 suites).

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

### Added
- **Synchronized Multi-Room (Zone Grouping):** 1-click grouping across WASAPI, Sonora Bridge, and network speakers from `ZonePickerPopover`, with independent volume and fine sync adjustment (`-500` to `+500 ms`), automatic control forwarding to the leader, and synchronized clock (`startAtMs` / `serverNowMs`) in `bridge/sonora-bridge.mjs`.
- **True Gapless playback in `mpv`:** native pre-queuing (`playlist-clear` + `loadfile append` + `path` observation) with zero silence between tracks for live records, classical music, and concept albums.
- **Built-in in-app donations:** `DonateModal` and `GET /api/donations` endpoint bundled in cross-platform installers (Ko-fi, Cafecito, Mercado Pago Alias/CVU, and Crypto USDT/BTC).
- **Unit tests:** coverage for Multi-Room grouping, delay adjustment, leader forwarding, and clean disbanding (`8/8` passing tests).

### Improved and Fixed
- Removed literal `\$0` strings across 5 UI views (`DirectStreamingPanel`, `OnboardingModal`, `AlbumDetailView`, `SettingsView`, `StreamingView`).
- Updated the official in-app Roadmap (`GET /api/roadmap`): delivered features moved to *Recently shipped* (`shipped`: 10 items).

---

## [v1.2.0] — 2026-12-29

### Added
- **Zero-dependency Windows build:** `.exe` installer and portable `.zip` with bundled `mpv.exe` and `ffmpeg.exe`, plus a 75 ms WASAPI Exclusive hardware buffer with zero underruns.
- **Navigation and organization:** real folder view (`Folder Browsing`), UDP `:4748` auto-discovery (`SONORA_CORE=auto`), Smart Playlists, and independent Family Profiles.
- **Portability and deployment:** offline `.lrc` lyrics, Android Auto, **Sonora Appliance** (`install-appliance.sh`), and Docker templates for NAS (Synology, QNAP, TrueNAS, Unraid).
- **Visual guide and videos:** visual onboarding page and two 1080p tutorial videos with subtitles in 5 languages (`ES`, `EN`, `PT`, `FR`, `DE`).

---

## [v1.1.0] — 2026-12-29

### Added
- Cross-platform **GitHub Actions** pipeline: Windows (`.exe`/`.zip`), macOS (`arm64`/`x64` `.dmg`), Linux (`.AppImage`/`.deb`), Android APK, and multi-arch Docker (`ghcr.io/fbarberis/sonora:latest`, `amd64`/`arm64`) with `SHA256SUMS.txt`.

---

## [v1.0.0] — 2026-12-29

### Added
- **Initial release:** local-first SQLite FTS5 core, cross-referenced metadata graph (composers, producers, musicians, labels, studios, and works), **truthful Signal Path** with live telemetry from `mpv`/WASAPI, **Android 14+ Bit-Perfect USB DAC**, 60 FPS reactive lyrics, and multilingual support with one-time LLM translation.
