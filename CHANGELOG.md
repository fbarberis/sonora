# Changelog — Sonora

Todos los cambios notables de cada versión publicada de **Sonora** se documentan en este archivo.
El flujo de **GitHub Actions** extrae automáticamente la sección de cada tag (`vX.Y.Z`) para armar las notas del Release.

> **Regla de publicación (Release Checklist):**
> 1. Agregar la nueva sección `## [vX.Y.Z] — AAAA-MM-DD` arriba de este archivo.
> 2. Si hay nuevas funciones, sumarlas a [`docs/index.html`](./docs/index.html) y [`docs/changelog.html`](./docs/changelog.html).
> 3. Validar las páginas con `sloplint.mjs` (`0 FAIL`) antes de hacer push y taggear.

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
