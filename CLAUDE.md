# CLAUDE.md — Sonora Developer & Agent Guide

**Sonora** is a local-first, zero-subscription, bit-perfect Hi-Fi music library and multi-room player (GNU GPL v3.0).

## Monorepo Architecture

| Directory | Purpose | Tech Stack |
| :--- | :--- | :--- |
| `server/` | Sonora Core HTTP/WebSocket API, SQLite FTS5 DB, `mpv` WASAPI & MUSE DSP engine, library scanner, DR14/LUFS analyzer, metadata enricher, multi-room `ZoneManager` | Node 22+ (`node:sqlite`), Fastify 5, TypeScript, Vitest |
| `web/` | Responsive Web / PWA / Desktop UI | React 18, Tailwind CSS, Zustand, Vite, TypeScript (`tsc --noEmit`) |
| `desktop/` | Windows / macOS / Linux desktop shell with system tray & verified SHA-256 updater | Electron, TypeScript |
| `bridge/` | Lightweight multi-room endpoints (`sonora-bridge.mjs` for Node 22+, `sonora-bridge.py` zero-dependency for 32-bit/ARMv6 RPi Zero) | Node.js / Python 3 |
| `mobile-android/` | Android Companion app with Android 14+ Bit-Perfect USB DAC (`MIXER_BEHAVIOR_BIT_PERFECT`), gapless `AudioTrack`, USB hot-plug & Android Auto | Java 17, Android SDK 35, Gradle 8.10.2 |
| `deploy/nas/` & `appliance/` | Docker Compose templates (Synology, QNAP, TrueNAS, Unraid) & headless appliance installer | Docker, Bash |
| `docs/` | GitHub Pages website, wiki, onboarding & changelog | Static HTML/CSS/JS |

## Common Commands

```powershell
# Development
npm run dev:server
npm run dev:web

# Tests (Vitest — server unit & integration suite)
npm test

# Full build (server + web tsc/vite + desktop)
npm run build
npm run build:server
npm run build:web
npm run build:desktop

# Production start
npm run start:server
npm start

# Android Companion APK (Windows)
$env:JAVA_HOME = "D:\AI\tools\jdk\jdk-17.0.21.1+2"
$env:ANDROID_HOME = "C:\Users\franc\AppData\Local\Android\Sdk"
cd mobile-android
& "$env:USERPROFILE\.gradle\wrapper\dists\gradle-8.10.2-bin\a04bxjujx95o3nb99gddekhwo\gradle-8.10.2\bin\gradle.bat" assembleDebug
```

## Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `SONORA_PORT` | `4747` | HTTP / WebSocket server port |
| `SONORA_HOST` | `0.0.0.0` | Network bind interface |
| `SONORA_DATA_DIR` | `./data` | Data root (`sonora.db`, `artwork/`, `ir/`) |
| `SONORA_DB_PATH` | `<DATA_DIR>/sonora.db` | Override SQLite database path (use `:memory:` in tests) |

## Engineering Conventions & Guardrails

1. **Zero Native C++ Node Addons:** Always use built-in `node:sqlite` (`DatabaseSync`) and `node:crypto`. Do not introduce `better-sqlite3` or native rebuild dependencies.
2. **Idempotent SQLite Migrations:** Add new columns to `COLUMN_MIGRATIONS` in `server/src/db/schema.ts` and defaults to `initDb()` in `server/src/db/index.ts`. Wrap multi-row writes in `db.transaction(...)`.
3. **Security Hardening:**
   - Validate all filesystem paths with `fs.realpathSync.native` + `path.relative` (reject `..`, `\0`, and symlinks outside root).
   - Never expose raw secrets in `GET /api/settings` or `/api/backup/export` (`SECRET_SETTING_KEYS`); protect `party_mode_*` keys so they can only change via `/api/party-mode`.
   - Enforce anti-SSRF origin/host checks on `/api/ma/image`, `/api/plex/art`, and `/api/streaming/yt/audio`.
   - Keep the in-memory sliding-window rate limiter on sensitive mutation routes in `server/src/index.ts`.
4. **Broad Hardware Compatibility:** Respect `hardwareProfile.ts` (`auto` / `low_power` / `balanced` / `high`) for analyzer concurrency, resampler precision (`soxr` vs `swr`), and reduced-motion UI (`data-low-power="true"`).
5. **Truthful Signal Path & Audio:** Never claim Bit-Perfect when FIR convolution, PEQ, resampling, or `< 100%` digital volume is active.
6. **i18n & Accessibility:** Keep ES/EN string parity, use `role="status"` / `role="alert"` + `aria-live` on dynamic updates, and surface visible error states instead of silent `.catch(() => {})`.
7. **Releases:** Update `CHANGELOG.md`, `docs/changelog.html`, and verify `npm test && npm run build` before tagging. Keep `auditoria-*.md` out of version control.
