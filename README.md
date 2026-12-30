# Sonora

**Local-first editorial Hi-Fi music library and bit-perfect player — free, no subscriptions, sustained by donations.**

> *The editorial depth and bit-perfect playback of flagship audiophile managers. Your music, your hardware, with no subscriptions or $830 lifetime licenses.*

[Website (GitHub Pages)](https://fbarberis.github.io/sonora/) · [Wiki & Step-by-Step FAQs](https://fbarberis.github.io/sonora/wiki.html) · [Changelog](./CHANGELOG.md) · [Visual Guide + Videos](https://fbarberis.github.io/sonora/onboarding.html) · [Support with a Donation](#donations) · [Contact](mailto:sonoraaudio.app@gmail.com)

## Screenshots (v2.0)

| Editorial Dark Home | Editorial Light Home |
| :---: | :---: |
| ![Sonora v2.0 Dark Home](./docs/assets/screenshots/sonora-v2-home-dark.png) | ![Sonora v2.0 Light Home](./docs/assets/screenshots/sonora-v2-home-light.png) |

| Ultra-Minimal Simple Mode | TV / Screen Display (`/display`) |
| :---: | :---: |
| ![Sonora v2.0 Simple Mode](./docs/assets/screenshots/sonora-v2-simple-mode.png) | ![Sonora v2.0 TV Display](./docs/assets/screenshots/sonora-v2-tv-display.png) |

---

## What Makes Sonora Different?

- **Cross-linked metadata graph:** browse composers, producers, engineers, session musicians, record labels, recording studios, and works (`work`) connected across your entire library. Automatic, zero-cost ($0) enrichment via MusicBrainz, Wikipedia (ES/EN), Deezer, and LRCLIB.
- **100% honest Signal Path:** reads live `audio-params` and `audio-out-params` telemetry from `mpv` / WASAPI so you always know if there is DSD→PCM conversion, sample-rate resampling, channel downmix, or digital software volume.
- **True Bit-Perfect Audio:**
  - **Windows:** Exclusive WASAPI without underruns (75 ms hardware buffer and automatic native bit-depth negotiation).
  - **Android 14+:** `Sonora Companion` with `MIXER_BEHAVIOR_BIT_PERFECT`, direct `MediaExtractor`/`MediaCodec` decoding to `AudioTrack` in a foreground service (`MediaSession`).
  - **Raspberry Pi / Linux / macOS:** Lightweight `Sonora Bridge` with `systemd` (0 external dependencies on Node 22+).
- **60 FPS reactive lyrics:** karaoke sweep synchronized to each track's real waveform.
- **Synchronized multi-room & true gapless:** 1-click zone grouping across WASAPI, Sonora Bridge, and network speakers with fine millisecond sync adjustment (`-500` to `+500 ms`), plus native `mpv` pre-queuing with zero silence between tracks.
- **Optional streaming & AI:** direct YouTube Music ($0), Spotify OAuth PKCE, optional Music Assistant, and editorial album reviews powered by local Ollama ($0) or your own API key (Gemini, OpenAI, Grok, Claude).
- **Centralized sync:** all enrichments live in `data/sonora.db`, auto-backup to `data/enrichment_snapshot.json`, and propagate live to every connected client over WebSocket.

---

## Honest Comparison

| Player | Cost | Credits & Labels | Live Signal Path | Android USB DAC |
| :--- | :--- | :--- | :--- | :--- |
| **Sonora** | **Free (donations)** | **Yes, browsable** | **Yes, DAC telemetry** | **Yes, native Android 14+** |
| Roon | $14.99/mo or $829.99 Lifetime | Yes | Yes | Partial (ARC) |
| Audirvana Origin | $149.99 one-time | Basic | Yes | No |
| Plexamp | $4.99/mo or $119.99+ | Limited | Basic | No |
| Navidrome | Free open-source | Basic | No | No |

---

## Why Is Sonora Free?

- **No paid central servers:** there is no required cloud infrastructure or locked licensing; everything runs on your own hardware.
- **Self-provided metadata:** Sonora reads your local file tags and queries open public sources directly (MusicBrainz, Wikipedia, Cover Art Archive, and LRCLIB), saving everything in your local SQLite database.
- **You choose the editorial AI engine:** for extended album reviews, artist biographies, and one-time UI translations into new languages, pick whichever engine you prefer — **local Ollama ($0)**, **FreeLLMAPI ($0)**, or **your own API key** (Gemini, OpenAI GPT, xAI Grok, Claude, or any OpenAI-compatible endpoint). Everything stays under your control and budget.
- **Sustained by donations:** if Sonora saves you recurring subscriptions, you can voluntarily support its development.

---

## 3-Minute Onboarding

On first launch, Sonora opens the **5-step Setup Wizard**:
1. **Welcome & Theme** (Dark / Creamsicle Light) + Perpetual Continuity Guarantee.
2. **Your Music:** auto-detects folders with fast file counts + automatic scanning and zero-cost ($0) enrichment.
3. **Your Sound:** choose your WASAPI output + **Test Sound** button (gentle 440 Hz tone).
4. **Your Phone & Other Rooms:** LAN/Tailscale URLs, direct Android APK download (`/api/companion/download`), and the **Sonora Bridge** setup command.
5. **Optional Streaming & AI:** YouTube Music ($0) ready from minute one.

### Windows (Desktop + Core)
```powershell
git clone https://github.com/fbarberis/sonora.git
cd sonora
npm install
npm run build
.\start_sonora.bat
```

### Docker (Linux / NAS / Raspberry Pi 5)
```bash
MUSIC_DIR=/path/to/your/music docker compose up -d --build
```

### Android Companion (`sonora-mobile.apk`)
With Sonora Core running, open from your phone:
```text
http://<your-pc-ip>:4747/api/companion/download
```

### Sonora Bridge (Raspberry Pi / Linux)
```bash
bash bridge/install-rpi.sh ws://<your-pc-ip>:4747/ws/bridge "Living Room RPi DAC" auto
```
For 32-bit / ARMv6 hardware (e.g. Raspberry Pi Zero W v1, no Node 22+), use the zero-dependency Python 3 bridge: `bash bridge/install-rpi-python.sh ws://<your-pc-ip>:4747/ws/bridge "Kitchen RPi Zero" auto`.

### Windows Portable Bundle
```powershell
.\scripts\build-portable-win.ps1
```

---

## Roadmap

See the full research-backed roadmap (built from Roon Community, `r/roonlabs`, `r/audiophile`, `r/selfhosted`, ASR, and Head-Fi) in **[ROADMAP.md](./ROADMAP.md)**:

- **Phase 1 — v2.1 (Trust, Curation & Daily Pain Points):** 1-click Backup/Restore, inline tag/cover editor & `.m3u8`/`.csv` export, DR14 dynamic range analysis, personal notes & links, reactive *Listen Later* + Smart Playlists, native PDF Booklet viewer, offline Fuzzy Search, Sleep Timer, Last.fm/ListenBrainz scrobbling, and listening stats.
- **Phase 2 — v2.2 (Audiophile DSP & Hardware Freedom):** per-zone DSP profiles, REW FIR convolution (`.wav`) + OPRA/AutoEQ catalog, Party Mode ("Do No Harm") & volume limits, open endpoints (UPnP/DLNA, AirPlay, Squeezelite), direct Android USB Audio, and TV mode + shareable Signal Path card.
- **Phase 3 — v2.3 (Collectors, Classical & Hi-Res Streaming):** Box Sets & *Versions* tab, Composer → Work → Movements classical browser, native Qobuz/TIDAL library unification, and per-profile streaming accounts.
- **Phase 4 — v3.0 (ARC Killer & AI Discovery):** offline-first mobile downloads with Opus transcoding & MicroSD support, automatic LAN ↔ Tailscale switching, multi-seed Sonora Radio, and local AI DJ (Ollama / FreeLLMAPI).

---

## Donations

Sonora never charges subscriptions or locks features. If you enjoy it and want to support ongoing development, new DAC support, and improvements:

<!-- DONATIONS:START -->
- **Ko-fi (International):** https://ko-fi.com/fbarberis
- **Cafecito (Argentina):** https://cafecito.app/sonoraaudio
- **Mercado Pago (ARS):** Direct transfer (Alias: `franco.caminantes` · CVU: `0000003100008389811776`)
- **Crypto (Direct):**
  - USDT (TRC20): `THyzwAyxY6ZPCZ7VdzCiqTa4Rv2TQG1LVM`
  - BTC: `bc1qk4l4f6mcdcknds5gzamjp824zx80xf0nxus0z8`
<!-- DONATIONS:END -->

---

## Downloads (All Platforms)

Download ready-to-run builds from [GitHub Releases](https://github.com/fbarberis/sonora/releases/latest) (includes `SHA256SUMS.txt`):

| Platform | Package | Notes |
| :--- | :--- | :--- |
| **Windows 10/11** | `Sonora Setup .exe` / portable `.zip` | **0-dependency:** bundles `mpv.exe` and `ffmpeg.exe` |
| **macOS** | `.dmg` (`arm64` Apple Silicon / `x64` Intel) | Native installer |
| **Linux** | `.AppImage` and `.deb` | Linux desktop |
| **Android 14+** | `sonora-mobile-android.apk` | Bit-perfect USB DAC |
| **Docker / Raspberry Pi** | `ghcr.io/fbarberis/sonora:latest` | Multi-arch `amd64` + `arm64` |

> **Note (unsigned binaries):** To keep Sonora 100% free ($0 fixed cost), installers are built in GitHub Actions without commercial code-signing certificates. On **Windows SmartScreen**, click *More info → Run anyway*. On **macOS Gatekeeper**, right-click → *Open* the first time (or run `xattr -cr /Applications/Sonora.app`).

---

## License

Distributed under the **[GNU GPL v3.0](./LICENSE)** license — free forever to use, study, modify, and redistribute.

---

## Perpetual Continuity Guarantee

Your library, reviews, credits, lyrics, and snapshots (`data/sonora.db` and `data/enrichment_snapshot.json`) always live on your own disk, **with no DRM and no mandatory servers**.

> **Commitment:** if the project ever loses official maintenance, it remains openly licensed and free for personal use forever.

---

## Publishing the Website on GitHub Pages

1. Push the repository to GitHub.
2. In **Settings → Pages**, set **Source: Deploy from a branch**, **Branch: `main`**, **Folder: `/docs`**.
3. Your site will be published for free at `https://fbarberis.github.io/sonora/`.
