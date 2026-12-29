# Sonora

**Biblioteca Hi-Fi editorial y reproductor bit-perfect local-first — gratis, sin suscripción y sostenido por donaciones.**

> *La experiencia editorial y bit-perfect de los grandes gestores audiófilos. Tu música, tu hardware, sin suscripciones ni licencias de $830.*

[Página de presentación (GitHub Pages)](https://fbarberis.github.io/sonora/) · [Wiki y FAQs paso a paso](https://fbarberis.github.io/sonora/wiki.html) · [Changelog](./CHANGELOG.md) · [Guía Visual + Videos](https://fbarberis.github.io/sonora/onboarding.html) · [Apoyar con una donación](#donaciones) · [Contacto](mailto:sonoraaudio.app@gmail.com)

---

## ¿Qué hace a Sonora diferente?

- **Grafo de metadatos cruzados:** navegá por compositores, productores, ingenieros, músicos, sellos discográficos, estudios de grabación y obras (`work`) vinculadas en toda tu biblioteca. Enriquecimiento automático y gratuito ($0) con MusicBrainz, Wikipedia ES/EN, Deezer y LRCLIB.
- **Signal Path 100% veraz:** lee en vivo `audio-params` y `audio-out-params` de `mpv` / WASAPI para avisarte exactamente si hay conversión DSD→PCM, resampling por límite del DAC o volumen digital por software.
- **Audio Bit-Perfect real:**
  - **Windows:** WASAPI Exclusivo sin underruns (buffer de hardware de 75 ms y negociación automática de bit-depth nativo).
  - **Android 14+:** `Sonora Companion` con `MIXER_BEHAVIOR_BIT_PERFECT`, decodificación directa `MediaExtractor`/`MediaCodec` hacia `AudioTrack` en primer plano (`MediaSession`).
  - **Raspberry Pi / Linux / macOS:** `Sonora Bridge` ligero con `systemd` (0 dependencias externas en Node 22+).
- **Letras reactivas a 60 FPS:** barrido karaoke sincronizado con el waveform real del tema.
- **Multi-room sincronizado y Gapless real:** agrupación 1-clic entre WASAPI, Sonora Bridge y parlantes de red con ajuste fino en milisegundos (`-500` a `+500 ms`), más pre-encolado nativo en `mpv` sin silencios entre pistas.
- **Streaming e IA opcional:** YouTube Music directo ($0), Spotify OAuth PKCE, Music Assistant opcional y reseñas editoriales con Ollama local ($0) o tu propia API key (Gemini, OpenAI, Grok, Claude).
- **Sincronización centralizada:** todos los enriquecimientos se guardan en `data/sonora.db`, se respaldan automáticamente en `data/enrichment_snapshot.json` y se reflejan en vivo en todos tus clientes vía WebSocket.

---

## Comparativa honesta

| Reproductor | Costo | Créditos y sellos | Signal Path real | Android USB DAC |
| :--- | :--- | :--- | :--- | :--- |
| **Sonora** | **Gratis (donaciones)** | **Sí, navegable** | **Sí, telemetría DAC** | **Sí, Android 14+ nativo** |
| Roon | $14.99/mes o $829.99 Lifetime | Sí | Sí | Parcial (ARC) |
| Audirvana Origin | $149.99 pago único | Básico | Sí | No |
| Plexamp | $4.99/mes o $119.99+ | Limitado | Básico | No |
| Navidrome | Gratis open-source | Básico | No | No |

---

## ¿Por qué Sonora es gratis?

- **Sin servidores centrales pagos:** no dependemos de infraestructura en la nube ni licencias cerradas; todo corre en tu propio equipo.
- **Metadatos auto-proveídos:** Sonora lee los tags de tus archivos y consulta directamente fuentes públicas abiertas (MusicBrainz, Wikipedia, Cover Art Archive y LRCLIB), guardando todo en tu base SQLite local.
- **La experiencia editorial depende del modelo que asignes:** para reseñas de álbumes, biografías extendidas y traducción por única vez de la interfaz a nuevos idiomas, vos elegís el motor — **Ollama local ($0)**, **FreeLLMAPI ($0)** o **tu propia API key** (Gemini, OpenAI GPT, xAI Grok, Claude o endpoint OpenAI-compatible). Cuanto más capaz sea el modelo que elijas, más rica será la capa editorial, siempre bajo tu control y presupuesto.
- **Sostenido por donaciones:** si Sonora te ahorra suscripciones, podés apoyar su desarrollo de forma voluntaria.

---

## Onboarding en 3 minutos

Al abrir Sonora por primera vez se inicia el **Wizard de 5 pasos**:
1. **Bienvenida y tema** (Dark / Creamsicle Light) + Garantía de Continuidad Perpetua.
2. **Tu música:** auto-detección de carpetas con conteo rápido + escaneo y enriquecimiento automático ($0).
3. **Tu sonido:** elección de salida WASAPI + botón **Probar sonido** (tono suave 440 Hz).
4. **Tu celular y otros cuartos:** URLs LAN/Tailscale, descarga directa del APK Android (`/api/companion/download`) y comando para **Sonora Bridge**.
5. **Streaming e IA opcional:** YouTube Music ($0) listo desde el minuto cero.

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
MUSIC_DIR=/ruta/a/tu/musica docker compose up -d --build
```

### Android Companion (`sonora-mobile.apk`)
Con Sonora Core corriendo, abrí desde el celular:
```text
http://<ip-de-tu-pc>:4747/api/companion/download
```

### Sonora Bridge (Raspberry Pi / Linux)
```bash
bash bridge/install-rpi.sh ws://<ip-de-tu-pc>:4747/ws/bridge "Living RPi DAC" auto
```

### Paquete portable Windows
```powershell
.\scripts\build-portable-win.ps1
```

---

## Donaciones

Sonora no cobra suscripción ni bloquea funciones. Si te gusta y querés sostener su desarrollo, soporte de nuevos DACs y mejoras continuas:

<!-- DONATIONS:START -->
- **Ko-fi (Internacional):** https://ko-fi.com/fbarberis
- **Cafecito (Argentina):** https://cafecito.app/sonoraaudio
- **Mercado Pago (ARS):** Transferencia directa (Alias: `franco.caminantes` · CVU: `0000003100008389811776`)
- **Crypto (Directo):**
  - USDT (TRC20): `THyzwAyxY6ZPCZ7VdzCiqTa4Rv2TQG1LVM`
  - BTC: `bc1qk4l4f6mcdcknds5gzamjp824zx80xf0nxus0z8`
<!-- DONATIONS:END -->

---

## Descargas (Todas las plataformas)

Descargá el ejecutable listo para tu sistema desde [GitHub Releases](https://github.com/fbarberis/sonora/releases/latest) (incluye `SHA256SUMS.txt`):

| Plataforma | Paquete | Notas |
| :--- | :--- | :--- |
| **Windows 10/11** | `Sonora Setup .exe` / `.zip` portable | **0-dependencias:** incluye `mpv.exe` y `ffmpeg.exe` |
| **macOS** | `.dmg` (`arm64` Apple Silicon / `x64` Intel) | Instalador nativo |
| **Linux** | `.AppImage` y `.deb` | Escritorio Linux |
| **Android 14+** | `sonora-mobile-android.apk` | USB DAC Bit-Perfect |
| **Docker / Raspberry Pi** | `ghcr.io/fbarberis/sonora:latest` | Multi-arch `amd64` + `arm64` |

> **Nota (binarios sin firma paga):** Para mantener Sonora 100% gratuito ($0 de costos fijos), los ejecutables se compilan sin certificados comerciales en GitHub Actions. En **Windows SmartScreen** hacé clic en *Más información → Ejecutar de todas formas*. En **macOS Gatekeeper**, clic derecho → *Abrir* la primera vez (o `xattr -cr /Applications/Sonora.app`).

---

## Licencia

Distribuido bajo licencia **[GNU GPL v3.0](./LICENSE)** — libre para siempre para uso, estudio, modificación y redistribución.

---

## Garantía de Continuidad Perpetua

Tu biblioteca, tus reseñas, créditos, letras y snapshots (`data/sonora.db` y `data/enrichment_snapshot.json`) viven siempre en tu propio disco, **sin DRM ni servidores obligatorios**.

> **Compromiso:** si el proyecto alguna vez se queda sin soporte oficial, será publicado en código abierto con licencia gratuita para uso particular.

---

## Publicar la página en GitHub Pages

1. Subí el repositorio a GitHub.
2. En **Settings → Pages**, elegí **Source: Deploy from a branch**, **Branch: `main`**, **Folder: `/docs`**.
3. Tu página quedará publicada gratis en `https://fbarberis.github.io/sonora/`.
