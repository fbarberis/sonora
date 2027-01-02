# Sonora Roadmap (v2.1 → v3.0)

Este roadmap surge de cruzar el estado actual de **Sonora v2.2.0** con el análisis de foros y comunidades de **Roon** (`community.roonlabs.com` *Feature Suggestions*, `r/roonlabs`, `r/audiophile`, `r/selfhosted`, **Audio Science Review** y **Head-Fi**), incluyendo el contexto de la etapa Harman 2024–2026 y la auditoría comparativa Sonora vs. Roon.

> **Estado actual y decisiones de alcance:** Sonora ya cuenta con **app nativa Android** (`sonora-mobile.apk`) con motor Bit-Perfect Android 14+, **actualizador in-app Desktop con verificación SHA-256**, **Home estilo Roon** (*Continue listening* + *Smart playlists*) y paridad **i18n ES/EN 100%**. **MQA queda descartado** de forma explícita por ser un formato propietario en retirada (TIDAL migró a Hi-Res FLAC).

---

## 1. Síntesis del estudio de foros de Roon

### Qué aman los usuarios de Roon (el *moat* a igualar)
1. **Metadatos profundos y grafo cruzado ("Wikipedia de la música"):** navegar créditos (músicos de sesión, productores, ingenieros, sellos) y filtrar bibliotecas enormes con **Focus** (formato, década, sello, rango dinámico, créditos).
2. **Unificación Local + Streaming Hi-Res:** mezclar archivos locales con **Qobuz y TIDAL** como una sola biblioteca, agrupando ediciones y versiones del mismo álbum.
3. **Multi-room agnóstico de marca:** agrupar hardware heterogéneo (Raspberry Pi/RoPieee, Chromecast, AirPlay, Sonos, WiiM, DACs USB) sin depender de las apps de cada fabricante.
4. **MUSE DSP + Signal Path transparente:** verificación real de la cadena de audio, PEQ paramétrico, **convolución FIR (REW)** para corrección de sala y perfiles DSP por dispositivo.
5. **Música Clásica, Box Sets y Booklets PDF:** navegación *Compositor → Obra → Interpretación* y lectura de librillos PDF integrados.

### Qué frustra a los usuarios de Roon (la oportunidad de Sonora)
1. **Costo y fatiga de suscripción:** \$14.99/mes o \$829.99 Lifetime por una capa de software que cuesta más que el propio streaming.
2. **Dependencia obligatoria de internet (Roon 2.0+):** problemas para operar 100% offline con archivos propios.
3. **Roon ARC (móvil):** port-forwarding/CGNAT complejo, pausas aleatorias, conflictos entre Tailscale y Wireless CarPlay/Android Auto, búsqueda/ordenamiento pobre en modo offline y falta de soporte para **tarjeta MicroSD**.
4. **Búsqueda lenta y poco tolerante a errores:** falta de *fuzzy search* real y latencia en bibliotecas grandes.
5. **Roon Radio y descubrimiento pasivo:** dependencia excesiva del último tema (*single-seed*), bucles repetitivos o saltos bruscos de género.
6. **Smart Playlists "perezosas" y *Listen Later* incompleto:** reglas temporales que no se actualizan en tiempo real y falta de conexión directa entre *Listen Later* y Smart Playlists.
7. **Inestabilidad tras updates y requisitos crecientes:** actualizaciones que rompen zonas/remotos y drops de soporte para hardware/NAS antiguos.

### Top pedidos históricos sin resolver en Roon Community
- **Notas personales y reseñas propias** en álbumes, artistas, obras y playlists.
- **Modo Fiesta / Seguridad por perfil ("Do No Harm"):** permitir escuchar sin borrar datos, editar tags ni volar parlantes con el volumen.
- **Múltiples cuentas de streaming mapeadas por perfil familiar.**
- **Cliente GUI nativo para Linux** *(ya disponible en Sonora vía Electron `.AppImage`/`.deb` y Web)*.
- **Soporte de almacenamiento externo (MicroSD)** en móvil para descargas offline.
- **AI DJ / playlists en lenguaje natural.**

---

## 2. Fases de ejecución

### Fase 1 — v2.1 *"Confianza, Curaduría y Dolores Diarios"* ✅ *(Completada)*
Ataca los pedidos más votados en Roon Community sobre el Core SQLite actual:
- **Backup y Restore 1-clic (`rm-22`):** exportación/importación portable en JSON (settings, carpetas, perfiles, playlists, smart playlists, bookmarks, listen later, presets DSP y notas personales) + descarga directa de `sonora.db`.
- **Editor integrado de metadatos, carátulas y exportación `.m3u8` / `.csv` (`rm-12`):** corregir metadatos locales desde la app y exportar playlists y smart playlists.
- **Análisis de Rango Dinámico DR14 (`rm-20`):** cálculo automático Crest Factor / DR14 en segundo plano por track y álbum, con filtro `minDr` en Álbumes y Smart Playlists.
- **Notas personales, enlaces propios y *Listen Later* reactivo (`rm-23`):** notas/links por álbum, artista y tema; cola *Escuchar después* integrada en tiempo real como regla `listenLater` de Smart Playlists.
- **Visor nativo de Booklets PDF y Liner Notes (`rm-23`):** detección automática de PDFs en la carpeta del álbum (y subcarpetas `scans`/`booklet`/`artwork`) con lectura integrada sin interrumpir la reproducción.
- **Búsqueda instantánea Fuzzy, Sleep Timer, Scrobbling y Estadísticas (`rm-32`):** fallback fuzzy offline (<20 ms) sobre FTS5, temporizador de apagado por zona, scrobbling (ListenBrainz / Last.fm) y métricas de escucha desde `play_history`.

### Fase 2 — v2.2 *"Bit-Perfect, Curaduría & Seguridad"* ✅ *(Completada en v2.2.0)*
- **Capa 3 Android Direct USB Audio (UAC1/UAC2 vía C++/JNI + 16 KB ELF aligned) (`rm-11`):** bypass completo de AudioFlinger para Android 8–15+ vía Linux `usbdevfs`, parser de descriptores UAC1/UAC2, empaquetado lossless 16/24/32-bit, fallback automático Capa 1 ↔ Capa 3 y verificación en hardware real.
- **Box Sets colapsables y pestaña "Versiones" (`rm-27`):** agrupación de remasters, ediciones Deluxe, vinilos, CD, Hi-Res y DSD con comparativa directa de **DR14**, formato y sample rate, más vista colapsable por disco.
- **Navegación de Música Clásica de primer nivel (`rm-28`):** vista dedicada *Compositor → Obra (`work`) → Movimientos e Interpretaciones* aprovechando tags `work_title`, compositores y directores.
- **Android 14+ Bit-Perfect USB DAC (Nivel 1), Gapless y Hot-Plug (`rm-36`):** negociación lossless en `sonora-mobile.apk`, reproducción gapless real, manejo de conexión/desconexión USB DAC y telemetría en vivo en Signal Path.
- **Home estilo Roon, Enrich incremental, Seguridad (16/16) e i18n ES/EN 100% (`rm-37`):** Home matte-slate con *Continue listening* y *Smart playlists* en 1 clic, *Enrich / Deep Enrich* solo sobre archivos nuevos, 16/16 hallazgos de auditoría corregidos, accesibilidad y paridad 100% ES/EN.
- **Convolución FIR (REW `.wav`) + Perfiles DSP + Catálogo OPRA / AutoEQ (`rm-24`):** filtros de corrección de sala (`.wav` vía `afir`), perfiles DSP independientes por zona/dispositivo y buscador 1-clic de curvas de auriculares con headroom automático.
- **Modo Fiesta ("Do No Harm") + Límite de Volumen por Zona (`rm-25`):** bloqueo de ediciones destructivas con PIN opcional (`scrypt`) y tope máximo de volumen global y por zona.
- **Registro manual de endpoints UPnP/DLNA (`rm-26`)** y **Modo TV (D-Pad) + Tarjeta compartible de Signal Path `.png` (`rm-13`)**.

### Fase 3 — v2.3 *"Streaming Hi-Res Nativo & Ecosistema Abierto"*
- **Integración nativa con Qobuz y TIDAL + Multi-cuenta por Perfil familiar (`rm-29`):** login directo con tu propia cuenta, búsqueda unificada, mezcla en `Albums`/`Artists` con Signal Path real y cuentas independientes por perfil familiar (manteniendo Music Assistant como opción complementaria).
- **Asistente guiado de Room Correction (REW → FIR) (`rm-33`):** flujo paso a paso para importar mediciones de REW y generar/aplicar filtros FIR por zona sobre el motor `afir` existente.
- **Endpoints abiertos (AirPlay y Squeezelite/LMS) + Programa comunitario *"Sonora Verified"* (`rm-34`):** soporte nativo para AirPlay y Squeezelite/LMS, mejoras de autodiscovery y reconexión en `sonora-bridge`, y catálogo abierto comunitario (`$0`, JSON/GitHub) de DACs y streamers verificados como alternativa abierta a *Roon Tested*.

### Fase 4 — v3.0 *"ARC Killer, iOS & AI Discovery Local"*
- **Sonora Mobile Offline-First (*ARC Killer*) + MicroSD + mejoras iOS (`rm-30`):** descarga de álbumes/playlists/smart playlists con transcodificación on-the-fly (`FLAC → Opus`), soporte nativo de **MicroSD** en Android, búsqueda/filtros 100% offline, switch automático **LAN ↔ Tailscale** y mejoras dedicadas para **iOS** (PWA optimizada y evaluación de companion nativo).
- **Sonora Radio Multi-Seed + AI DJ Local (`rm-31`):** recomendaciones basadas en toda la cola/playlist (diversidad de artistas, créditos, LUFS/BPM) y creación de Smart Playlists en lenguaje natural vía **Ollama local (\$0)** o **FreeLLMAPI (\$0)** sin telemetría ni suscripción.
- **Suite E2E (Playwright) y GitHub Actions CI (`rm-35`):** pruebas automatizadas end-to-end sobre las vistas críticas y pipeline continuo en cada PR/release.

---

## 3. Matriz de ataque directo a Roon

| Dolor #1 en foros de Roon | Cómo lo resuelve Sonora | Fase |
| :--- | :--- | :---: |
| *"Sin internet Roon 2.0 no sirve"* | Core 100% local-first + Fuzzy Search offline | **v2.1** ✅ |
| *"Smart Playlists no se actualizan y Listen Later está desconectado"* | Listen Later + Smart Playlists reactivas en SQLite | **v2.1** ✅ |
| *"Quiero agregar mis propias notas y ver booklets PDF"* | Notas personales + visor PDF integrado | **v2.1** ✅ |
| *"Mis invitados/hijos pueden arruinar la biblioteca o el volumen"* | Modo Fiesta ("Do No Harm") + Volume Limit por zona | **v2.2** ✅ |
| *"Solo me quedo en Roon por REW Convolution y DSP por DAC"* | Convolución FIR `.wav` + DSP por Zona + OPRA + Android Direct USB Audio | **v2.2** ✅ |
| *"No puedo dejar Roon sin Box Sets, Versiones y Música Clásica"* | Box Sets colapsables + pestaña Versiones (DR14) + Obras Clásicas | **v2.2** ✅ |
| *"Necesito Qobuz/TIDAL nativo, AirPlay/Squeezelite y Room Correction fácil"* | Qobuz/TIDAL unificados + Asistente REW → FIR + AirPlay/LMS + *Sonora Verified* | **v2.3** |
| *"Roon ARC se cae, no usa SD y Roon Radio repite siempre lo mismo"* | Offline-first (Opus + MicroSD + LAN↔Tailscale + iOS) + Radio Multi-Seed/AI DJ | **v3.0** |
