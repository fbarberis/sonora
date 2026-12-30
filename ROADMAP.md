# Sonora Roadmap (v2.1 → v3.0)

Este roadmap surge de cruzar el estado actual de **Sonora v2.0.1** con el análisis de foros y comunidades de **Roon** (`community.roonlabs.com` *Feature Suggestions*, `r/roonlabs`, `r/audiophile`, `r/selfhosted`, **Audio Science Review** y **Head-Fi**), incluyendo el contexto de la etapa Harman 2024–2026.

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

### Fase 1 — v2.1 *"Confianza, Curaduría y Dolores Diarios"*
Ataca los pedidos más votados en Roon Community sobre el Core SQLite actual:
- **Backup y Restore 1-clic (`rm-22`):** exportación/importación portable en JSON (settings, carpetas, perfiles, playlists, smart playlists, bookmarks, listen later, presets DSP y notas personales) + descarga directa de `sonora.db`.
- **Editor integrado de metadatos, carátulas y exportación `.m3u8` / `.csv` (`rm-12`):** corregir metadatos locales desde la app y exportar playlists y smart playlists.
- **Análisis de Rango Dinámico DR14 (`rm-20`):** cálculo automático Crest Factor / DR14 en segundo plano por track y álbum, con filtro `minDr` en Álbumes y Smart Playlists.
- **Notas personales, enlaces propios y *Listen Later* reactivo:** notas/links por álbum, artista y tema; cola *Escuchar después* integrada en tiempo real como regla `listenLater` de Smart Playlists.
- **Visor nativo de Booklets PDF y Liner Notes:** detección automática de PDFs en la carpeta del álbum (y subcarpetas `scans`/`booklet`/`artwork`) con lectura integrada sin interrumpir la reproducción.
- **Búsqueda instantánea Fuzzy (tolerante a typos):** fallback fuzzy offline (<20 ms) sobre FTS5 para no perder resultados ante acentos o errores tipográficos.
- **Sleep Timer, Scrobbling (ListenBrainz / Last.fm) y Estadísticas de escucha:** temporizador de apagado por zona, scrobbling no bloqueante y métricas de escucha desde `play_history`.

### Fase 2 — v2.2 *"Audiophile DSP & Hardware Freedom"*
- **Perfiles DSP por Zona / Dispositivo:** PEQ, headroom, crossfeed y resampling independientes por DAC, auricular o sala.
- **Motor de Convolución FIR (REW `.wav`) + Catálogo OPRA / AutoEQ:** filtros de corrección de sala (`.wav` vía `afir`) y buscador 1-clic de curvas de auriculares con headroom automático.
- **Modo Fiesta / Seguridad por Perfil ("Do No Harm") + Límite de Volumen:** perfiles restringidos, bloqueo con PIN y tope máximo de volumen por zona.
- **Endpoints abiertos (UPnP/DLNA, AirPlay y Squeezelite/LMS):** reproducción directa en streamers populares (WiiM, Eversolo, Sonos, KEF, RoPieee/LMS).
- **Capa 3 Android USB Audio directo (`rm-11`)** y **Modo Android TV / Apple TV + Tarjeta compartible de Signal Path (`rm-13`)**.

### Fase 3 — v2.3 *"Coleccionistas, Clásica & Streaming Hi-Res"*
- **Box Sets y pestaña "Versiones" (Ediciones alternativas):** agrupación de remasters, ediciones Deluxe, vinilos y DSD con comparativa de formato + DR14, y vista colapsable por disco.
- **Navegación de Música Clásica de primer nivel:** vista dedicada *Compositor → Obra (`work`) → Movimientos e Interpretaciones*.
- **Integración nativa con Qobuz y TIDAL:** login directo con tu propia cuenta, búsqueda unificada, mezcla en `Albums`/`Artists` y Signal Path real.
- **Multi-cuenta de streaming por Perfil familiar:** cada perfil vincula sus propias cuentas de Spotify, YouTube Music, Qobuz o TIDAL.

### Fase 4 — v3.0 *"ARC Killer & AI Discovery"*
- **Sonora Mobile Offline-First (ARC Killer):** descarga de álbumes/playlists/smart playlists con transcodificación opcional (`FLAC → Opus`), soporte **MicroSD** en Android, búsqueda/filtros 100% offline y switch automático **LAN ↔ Tailscale**.
- **Sonora Radio Multi-Seed + AI DJ Local:** recomendaciones basadas en toda la cola/playlist (diversidad de artistas, créditos, LUFS/BPM) y creación de Smart Playlists en lenguaje natural vía **Ollama local (\$0)** o **FreeLLMAPI (\$0)**.

---

## 3. Matriz de ataque directo a Roon

| Dolor #1 en foros de Roon | Cómo lo resuelve Sonora | Fase |
| :--- | :--- | :---: |
| *"Sin internet Roon 2.0 no sirve"* | Core 100% local-first + Fuzzy Search offline | Ya + **v2.1** |
| *"Smart Playlists no se actualizan y Listen Later está desconectado"* | Listen Later + Smart Playlists reactivas en SQLite | **v2.1** |
| *"Quiero agregar mis propias notas y ver booklets PDF"* | Notas personales + visor PDF integrado | **v2.1** |
| *"Mis invitados/hijos pueden arruinar la biblioteca o el volumen"* | Modo Fiesta ("Do No Harm") + Volume Limit | **v2.2** |
| *"Solo me quedo en Roon por REW Convolution y DSP por DAC"* | Convolución FIR `.wav` + DSP por Zona + OPRA | **v2.2** |
| *"Tengo WiiM / Sonos / RoPieee y quiero que funcione directo"* | Endpoints UPnP/DLNA, AirPlay y Squeezelite | **v2.2** |
| *"No puedo dejar Roon sin Qobuz/TIDAL, Box Sets y Clásica"* | Qobuz/TIDAL nativos + Versiones/Box Sets + Obras | **v2.3** |
| *"Roon ARC se cae, no usa SD y Roon Radio repite siempre lo mismo"* | Offline-first + MicroSD + Radio Multi-Seed/AI DJ | **v3.0** |
