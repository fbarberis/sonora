import { getDb, getSetting, setSetting } from '../db/index.js';
import { callLlm } from '../metadata/aiEditorial.js';
import { emitMetadataUpdated } from '../metadata/metadataEvents.js';

export type NativeLang = 'es' | 'en';

export interface LanguageCatalogEntry {
  code: string;
  label: string;
  kind: 'native' | 'cached' | 'available';
  source?: string;
  updatedAt?: string;
}

export interface LanguageBundle {
  lang: string;
  label: string;
  source: string;
  cached: boolean;
  wasAlreadyCached?: boolean;
  strings: Record<string, string>;
}

export const NATIVE_BUNDLES: Record<NativeLang, Record<string, string>> = {
  es: {
    // Navigation
    'nav.explore': 'Explorar',
    'nav.home': 'Home',
    'nav.queue': 'Cola / Now Playing',
    'nav.streaming': 'Streaming',
    'nav.library': 'Mi Biblioteca',
    'nav.albums': 'Álbumes',
    'nav.folders': 'Carpetas',
    'nav.artists': 'Artistas',
    'nav.creditsLabels': 'Créditos y Sellos',
    'nav.tracks': 'Tracks',
    'nav.genres': 'Géneros',
    'nav.playlists': 'Playlists',
    'nav.system': 'Sistema',
    'nav.downloads': 'Descargas',
    'nav.history': 'Historial',
    'nav.guide': 'Guía rápida',
    'nav.roadmap': 'Roadmap y Feedback',
    'nav.settings': 'Settings',
    'nav.searchPlaceholder': 'Buscar...',
    'nav.searchHint': 'Ctrl+K',
    'nav.mobileStream': 'Stream',
    'nav.mobileQueue': 'Cola',
    'nav.mobileOffline': 'Offline',

    // Common
    'common.play': 'Reproducir',
    'common.pause': 'Pausar',
    'common.save': 'Guardar',
    'common.cancel': 'Cancelar',
    'common.close': 'Cerrar',
    'common.loading': 'Cargando...',
    'common.error': 'Error',
    'common.back': 'Volver',
    'common.all': 'Todos',
    'common.filters': 'Filtros',
    'common.sort': 'Ordenar',
    'common.apply': 'Aplicar',
    'common.reset': 'Limpiar',
    'common.votes': 'votos',
    'common.submit': 'Enviar',
    'common.delete': 'Eliminar',
    'common.refresh': 'Actualizar',
    'common.native': 'Nativo',
    'common.aiCached': 'Caché IA',
    'common.translateOnce': 'Traducir con IA (1 sola vez)',
    'common.translating': 'Traduciendo...',
    'common.use': 'Usar',
    'common.active': 'Activo',

    // Home
    'home.greeting': 'Tu biblioteca',
    'home.subtitle': 'Colección local Hi-Fi enriquecida con metadatos editoriales.',
    'home.albums': 'Álbumes',
    'home.tracks': 'Tracks',
    'home.artists': 'Artistas',
    'home.hires': 'Hi-Res',
    'home.recentlyAdded': 'Agregados recientemente',
    'home.recentlyPlayed': 'Escuchados recientemente',
    'home.discover': 'Descubrir',
    'home.openGuide': 'Guía rápida',

    // Albums
    'albums.title': 'Álbumes',
    'albums.subtitle': 'Explorá tu biblioteca por formato, década, género y sello.',
    'albums.focus': 'Filtros',
    'albums.format': 'Formato',
    'albums.decade': 'Década',
    'albums.genre': 'Género',
    'albums.sortRecent': 'Recientes',
    'albums.sortTitle': 'Título',
    'albums.sortYear': 'Año',
    'albums.sortArtist': 'Artista',
    'albums.empty': 'No se encontraron álbumes con esos filtros.',
    'folders.title': 'Carpetas',
    'folders.subtitle': 'Explorá los archivos reales de tu disco por estructura de carpetas.',
    'folders.playFolder': 'Reproducir carpeta',
    'folders.empty': 'No hay subcarpetas ni pistas indexadas acá.',

    // Transport
    'transport.noTrack': 'Sin reproducción',
    'transport.selectZone': 'Elegir zona de audio',
    'transport.signalPath': 'Signal Path',
    'transport.lyrics': 'Letras',
    'transport.queue': 'Cola',
    'transport.dsp': 'DSP / EQ',
    'transport.thisDevice': 'Este dispositivo (Android)',

    // Settings
    'settings.title': 'Settings',
    'settings.languageTitle': 'Idioma / Language',
    'settings.languageDesc':
      'Español e Inglés son nativos (0 ms, $0). Cualquier otro idioma se traduce una sola vez con tu proveedor LLM configurado y queda cacheado permanentemente en el Core para Desktop, Web y Android Companion.',
    'settings.languageActive': 'Idioma activo',
    'settings.languageCustomPlaceholder': 'Nombre (ej. Català)',
    'settings.languageCustomCodePlaceholder': 'Código (ej. ca)',
    'settings.languageTranslateBtn': 'Traducir y activar',
    'settings.languageRetranslate': 'Re-traducir',
    'settings.languageDelete': 'Eliminar',
    'settings.languageCachedBadge': 'Caché IA · $0',
    'settings.languageNativeBadge': 'Nativo',
    'settings.languageLlmHint': 'Usa el LLM configurado más abajo (Ollama local, FreeLLMAPI, Gemini, GPT, Grok o Claude).',
    'settings.languageNeedsLlm': 'Activá un proveedor LLM en la sección IA Editorial para traducir idiomas nuevos.',
    'settings.downloadsDir': 'Directorio de descargas',
    'settings.aiSection': 'IA Editorial y Traducción',
    'settings.foldersSection': 'Carpetas de música',
    'settings.themeSection': 'Apariencia',

    // Onboarding
    'onboarding.welcomeTitle': 'Bienvenido a Sonora',
    'onboarding.welcomeSubtitle': 'Tu biblioteca Hi-Fi local, bit-perfect y gratuita.',
    'onboarding.chooseLanguage': 'Elegí tu idioma',
    'onboarding.stepFolders': 'Carpetas',
    'onboarding.stepDac': 'Audio y DAC',
    'onboarding.stepCompanion': 'Android',
    'onboarding.stepBridge': 'RPi Bridge',
    'onboarding.stepFinish': 'Listo',
    'onboarding.skip': 'Omitir',
    'onboarding.next': 'Siguiente',
    'onboarding.finish': 'Empezar a escuchar',
    'onboarding.continuityTitle': 'Garantía de Continuidad',
    'onboarding.continuityText':
      'Si Sonora alguna vez queda sin soporte oficial, será publicado en código abierto con licencia gratuita para uso particular.',

    // Guide
    'guide.title': 'Guía rápida',
    'guide.subtitle': 'Todo lo que necesitás para aprovechar Sonora en Desktop, Web, Android y Raspberry Pi.',
    'guide.quickStart': 'Primeros pasos',
    'guide.signalPathTitle': 'Cómo leer el Signal Path',
    'guide.androidTitle': 'Android 14+ Bit-Perfect',
    'guide.bridgeTitle': 'Sonora Bridge para Raspberry Pi',
    'guide.donationsTitle': 'Apoyar el proyecto',

    // Roadmap
    'roadmap.title': 'Roadmap y Feedback',
    'roadmap.subtitle': 'Proponé funciones, reportá errores y votá qué construimos primero.',
    'roadmap.workingOn': 'Trabajando ahora',
    'roadmap.planned': 'Planificado',
    'roadmap.done': 'Completado',
    'roadmap.newIdea': 'Idea',
    'roadmap.bugReport': 'Error',
    'roadmap.featureRequest': 'Función',
    'roadmap.sendFeedback': 'Enviar feedback',
    'roadmap.vote': 'Votar',
    'roadmap.voted': 'Votado',
    'roadmap.communityLabel': 'Comunidad y hoja de ruta',
    'roadmap.viewIssuesGithub': 'Ver Issues en GitHub',
    'roadmap.sendTitle': 'Enviar feedback o pedir una función',
    'roadmap.sendSub': 'Se guarda localmente en tu Sonora Core y además podés abrirlo en GitHub Issues en un clic.',
    'roadmap.kindFeature': 'Pedido de función',
    'roadmap.kindBug': 'Reportar error',
    'roadmap.kindIdea': 'Idea / mejora',
    'roadmap.titlePlaceholder': 'Título corto (ej: Agregar soporte para Qobuz o ecualizador por dispositivo)',
    'roadmap.descPlaceholder': 'Contanos los detalles o pasos para reproducir...',
    'roadmap.sending': 'Enviando...',
    'roadmap.publishGithub': 'Publicar en GitHub',
    'roadmap.savedListTitle': 'Pedidos y reportes guardados',
    'roadmap.emptyFeedback': 'Todavía no hay pedidos guardados. Usá el formulario de arriba para sumar el primero.',
    'roadmap.savedNotice': 'Guardado en Sonora Core. Gracias por tu feedback.',
    'roadmap.errorNotice': 'No se pudo guardar el feedback.',
    'roadmap.openSameIssue': 'Abrir este mismo pedido en GitHub Issues',
    'roadmap.statusOpen': 'Abierto',
    'roadmap.statusPlanned': 'Planeado',
    'roadmap.statusWorking': 'Trabajando',
    'roadmap.statusDone': 'Listo',
    'roadmap.shipped': 'Recién lanzado',

    // Common extra
    'common.yes': 'Sí',
    'common.no': 'No',
    'common.edit': 'Editar',
    'common.add': 'Agregar',
    'common.remove': 'Quitar',
    'common.search': 'Buscar',
    'common.clear': 'Limpiar',
    'common.copied': 'Copiado',
    'common.copy': 'Copiar',
    'common.open': 'Abrir',
    'common.new': 'Nuevo',
    'common.unknown': 'Desconocido',
    'common.empty': 'Sin resultados',
    'common.tracks': 'tracks',
    'common.albums': 'álbumes',
    'common.artists': 'artistas',
    'common.accept': 'Aceptar',

    // Profiles
    'profile.newProfile': '+ Nuevo perfil',
    'profile.newProfileTitle': 'Nuevo perfil familiar',
    'profile.newProfilePlaceholder': 'Ej: María, Living, Invitado',
    'profile.createProfile': 'Crear perfil',
    'profile.switchProfile': 'Cambiar perfil',

    // Albums extra
    'albums.sortArtistAZ': 'Artista (A–Z)',
    'albums.sortTitleAZ': 'Título (A–Z)',
    'albums.sortYearDesc': 'Año (Nuevo)',
    'albums.sortYearAsc': 'Año (Antiguo)',
    'albums.sortPlays': 'Más escuchados',
    'albums.quality': 'Calidad',
    'albums.hires24': 'Hi-Res 24-bit+',
    'albums.dsd': 'DSD',
    'albums.lossless': 'Lossless',
    'albums.favorites': 'Favoritos',
    'albums.unplayed': 'Sin escuchar',
    'albums.label': 'Sello',
    'albums.style': 'Estilo',
    'albums.focusFilters': 'Filtros Focus',
    'albums.activeCount': 'activos',
    'albums.bookmark': 'Bookmark',
    'albums.addSmartPlaylist': '+ Smart Playlist',
    'albums.noMoodsYet': 'Sin moods detectados aún — ¿Cómo completarlos?',
    'albums.missingTagsTitle': '¿Faltan Sellos, Estilos (Moods) o géneros?',
    'albums.missingTagsDesc': 'Algunos discos locales tienen tags incompletos. Sonora los completa gratis ($0) desde MusicBrainz y Wikipedia.',
    'albums.enrichLibraryBtn': 'Ir a enriquecer biblioteca ($0)',
    'albums.saveBookmarkTitle': 'Guardar Bookmark de Focus',
    'albums.saveBookmarkPlaceholder': 'Ej: Jazz Hi-Res 70s',
    'albums.saveSmartTitle': 'Guardar Smart Playlist dinámica',
    'albums.saveSmartPlaceholder': 'Ej: Mi Jazz en Hi-Res',

    // Playlists
    'playlists.title': 'Playlists',
    'playlists.newPlaylist': 'Nueva playlist',
    'playlists.newSmartPlaylist': '+ Nueva Smart Playlist',
    'playlists.newPlaylistPlaceholder': 'Ej: Favoritos de la noche',
    'playlists.createPlaylistBtn': 'Crear playlist',
    'playlists.smartSectionTitle': 'Smart Playlists (Dinámicas)',
    'playlists.smartSectionSub': 'Se recalculan automáticamente al agregar discos nuevos.',
    'playlists.createSmartTitle': 'Crear Smart Playlist dinámica',
    'playlists.createSmartSub': 'Se actualiza sola cada vez que sumás música nueva que cumpla estas reglas. 100% local ($0).',
    'playlists.smartNamePlaceholder': 'Nombre (ej: Jazz en Hi-Res, Clásicos de los 70)',
    'playlists.anyGenre': 'Cualquier género',
    'playlists.anyDecade': 'Cualquier década',
    'playlists.anyLabel': 'Cualquier sello',
    'playlists.anyMood': 'Cualquier estilo / mood',
    'playlists.saveSmartBtn': 'Guardar Smart Playlist',
    'playlists.liveTracks': 'tracks en vivo',
    'playlists.emptySmartList': 'Todavía no hay Smart Playlists. Tocá + Nueva Smart Playlist arriba para crear una.',
    'playlists.emptySmartTracks': 'Todavía no hay temas que coincidan con esta lista. Si filtrás por Sello o Mood, es posible que tus archivos tengan tags incompletos.',
    'playlists.completeTagsBtn': 'Completar tags gratis ($0) en Settings',
    'playlists.selectPlaylistHint': 'Seleccioná una playlist para ver sus temas.',
    'playlists.duplicateNotice': 'No se pudo crear (¿ya existe una playlist con ese nombre?).',
    'playlists.missingTagsTitle': '¿Por qué faltan Sellos, Moods o géneros?',
    'playlists.missingTagsDesc': 'Muchos archivos locales no traen tags de sello, año o estilo (mood). Podés completarlos gratis ($0) en 1 clic desde Settings → Centro de Metadata (MusicBrainz, Wikipedia y reseñas IA locales).',
    'playlists.goCompleteTags': 'Ir a completar tags ($0)',
    'playlists.tagTipBanner': 'Los filtros de Hi-Res, Lossless, Favoritos y Sin escuchar funcionan siempre. Para filtrar por Sello o Mood en archivos con tags incompletos, corré el enriquecimiento gratuito ($0) desde Settings.',
    'playlists.deleteSmartTitle': 'Eliminar Smart Playlist',

    // Tracks / Genres / History / Artists
    'tracks.title': 'Tracks',
    'tracks.searchPlaceholder': 'Buscar track o artista...',
    'tracks.allFormats': 'Todos los formatos',
    'tracks.hasLyrics': 'Con letra',
    'tracks.sortPlays': 'Más escuchados',
    'tracks.sortTitle': 'Título',
    'tracks.sortArtist': 'Artista',
    'tracks.sortRecent': 'Recientes',
    'tracks.noTracks': 'No se encontraron tracks con esos filtros.',
    'genres.title': 'Géneros',
    'genres.subtitle': 'Explorá tu biblioteca por estilo musical.',
    'genres.empty': 'Sin géneros detectados.',
    'history.title': 'Historial',
    'history.subtitle': 'Últimos temas reproducidos en tus zonas.',
    'history.empty': 'Todavía no hay historial de reproducción.',
    'artists.title': 'Artistas',
    'artists.subtitle': 'Explorá tu colección por intérprete, compositor o banda.',
    'artists.searchPlaceholder': 'Buscar artista...',
    'artists.bio': 'Biografía',
    'artists.discography': 'Discografía',
    'artists.credits': 'Créditos',
    'artists.empty': 'No se encontraron artistas.',

    // Queue
    'queue.title': 'Cola / Now Playing',
    'queue.nowPlaying': 'Reproduciendo ahora',
    'queue.upNext': 'A continuación',
    'queue.empty': 'La cola está vacía.',
    'queue.saveAsPlaylist': 'Guardar como Playlist',
    'queue.saveQueueTitle': 'Guardar cola como Playlist',
    'queue.saveQueuePlaceholder': 'Ej: Sesión de hoy',
    'queue.clearQueue': 'Limpiar cola',
    'queue.radioEnabled': 'Radio activa',
    'queue.radioDisabled': 'Radio inactiva',
    'queue.noLyrics': 'Sin letras disponibles para este tema.',

    // Streaming / Downloads / Explore
    'streaming.title': 'Streaming',
    'streaming.subtitle': 'YouTube Music directo ($0), Spotify y Music Assistant.',
    'streaming.youtubeDirect': 'YouTube Music ($0 Directo)',
    'downloads.title': 'Descargas offline',
    'downloads.subtitle': 'Álbumes guardados en este dispositivo para escuchar sin conexión.',
    'downloads.empty': 'Todavía no hay álbumes descargados para uso offline.',
    'explore.title': 'Créditos y Sellos',
    'explore.subtitle': 'Navegá por compositores, productores, músicos, estudios y sellos discográficos.',

    // Zones & Multi-Room
    'zones.title': 'Zonas de Audio',
    'zones.devicesAvailable': 'dispositivos disponibles',
    'zones.thisDeviceAndroid': 'Este dispositivo (Android)',
    'zones.thisDeviceBrowser': 'Este dispositivo / Navegador',
    'zones.localDevices': 'Dispositivos Locales (PC / DAC)',
    'zones.networkDevices': 'Streaming y Red (Sonora Bridge / Cast / DLNA)',
    'zones.virtualDevices': 'Virtuales y Navegador',
    'zones.playing': 'Reproduciendo',
    'zones.transferHere': 'Transferir reproducción aquí',
    'zones.groupWithActive': 'Agrupar con zona activa (Multi-Room)',
    'zones.removeFromGroup': 'Quitar del grupo',
    'zones.multiRoomGroup': 'Grupo Multi-Room',
    'zones.zonesCount': 'zonas',
    'zones.ungroupAll': 'Desagrupar todo',
    'zones.leader': 'Líder',
    'zones.syncDelay': 'Sincronía',
    'zones.bitPerfectUsb': 'Modo Bit-Perfect (USB DAC)',
    'zones.authorizeUsb': 'Autorizar DAC USB',
    'zones.wasapiExclusive': 'WASAPI Exclusivo (Bit-Perfect)',
    'zones.autoBitPerfect': 'Auto (Bit-Perfect)',
    'zones.refreshDevices': 'Refrescar dispositivos de audio',

    // Search modal
    'search.placeholder': 'Buscar álbumes, artistas, tracks, créditos o sellos...',
    'search.noResults': 'Sin resultados para esta búsqueda.',
    'search.escToClose': 'ESC para cerrar',

    // Donations
    'donate.title': 'Apoyar a Sonora',
    'donate.subtitle': '100% gratuito y sin suscripciones. Tu aporte sostiene el desarrollo, soporte de nuevos DACs y mejoras continuas.',
    'donate.supportBtn': 'Apoyar con una donación',
    'donate.continuityNote': 'Garantía de Continuidad: si el proyecto alguna vez se queda sin soporte oficial, será publicado en código abierto con licencia gratuita para uso particular.',

    // Transport extra
    'transport.prev': 'Anterior',
    'transport.next': 'Siguiente',
    'transport.expandNowPlaying': 'Expandir reproducción',
    'transport.repeat': 'Repetir',
    'transport.radio': 'Radio',

    // Settings extra
    'settings.subtitle': 'Configuración general, carpetas de música, audio bit-perfect, IA editorial e idioma.',
    'settings.dark': 'Oscuro',
    'settings.light': 'Claro',
    'settings.scanNow': 'Escanear ahora',
    'settings.scanning': 'Escaneando...',
    'settings.metadataCenter': 'Centro de Metadata, Letras y Recomendaciones ($0)',
    'settings.saveConfig': 'Guardar configuración',
    'settings.saved': 'Guardado',
    'settings.supportProject': 'Apoyar a Sonora',
    'settings.networkAccess': 'Acceso en red y Android Companion',

    // Album Detail
    'album.loading': 'Cargando álbum...',
    'album.enqueue': 'A la cola',
    'album.radio': 'Radio',
    'album.favorite': 'Favorito',
    'album.fetchCredits': 'Traer créditos',
    'album.enriching': 'Enriqueciendo...',
    'album.download': 'Descargar',
    'album.downloaded': 'Descargado ✓',
    'album.saveToDisk': 'Guardar en disco',
    'album.saving': 'Guardando...',
    'album.savedToDisk': 'En disco',
    'album.edit': 'Editar',
    'album.editTitle': 'Editar metadata del álbum',
    'album.studio': 'Estudio',
    'album.editorialReview': 'Reseña editorial',
    'album.credits': 'Créditos',
    'album.noReviewTitle': 'Sin reseña editorial todavía',
    'album.noReviewDesc': 'Podés buscarla en Wikipedia o generarla en tu idioma con Ollama / FreeLLMAPI local ($0).',
    'album.generateAiReview': 'Generar reseña editorial',
    'album.generating': 'Generando reseña...',
    'album.saveAlbum': 'Guardar álbum',
    'album.genresComma': 'Géneros (separados por coma)',
    'album.labelTooltip': 'Ver todos los álbumes y artistas de este sello',
    'album.saveDiskTooltip': 'Guardar copia en la carpeta de descargas configurada en disco',
    'album.year': 'Año',
    'album.titleField': 'Título',
    'album.labelField': 'Sello',
    'transport.readyToPlay': 'Listo para reproducir',
    'transport.nowPlayingView': 'Vista Now Playing',

    // Exhaustive i18n sweep
    'credit.inLibrary': 'Créditos en biblioteca',
    'credit.appearancesFound': 'participaciones encontradas',
    'credit.viewArtistPage': 'Ver ficha de artista',
    'credit.frequentCollaborators': 'Colaboradores frecuentes',
    'credit.loading': 'Cargando créditos...',

    'artist.loading': 'Cargando artista...',
    'artist.country': 'País',
    'artist.labels': 'Sellos',
    'artist.noBioYet': 'Sin biografía todavía.',
    'artist.fetchBioBtn': 'Traer biografía, foto y relaciones',
    'artist.fetchingBio': 'Consultando Wikipedia y MusicBrainz...',
    'artist.similarArtists': 'Artistas similares',

    'explore.metadataGraph': 'Grafo de Metadatos',
    'explore.tabComposers': 'Compositores y Autores',
    'explore.tabProduction': 'Productores e Ingeniería',
    'explore.tabPerformers': 'Músicos e Intérpretes',
    'explore.tabConductors': 'Dirección',
    'explore.tabEnsembles': 'Ensambles',
    'explore.tabLabels': 'Sellos Discográficos',
    'explore.filterLabels': 'Filtrar sellos...',
    'explore.searchPersonOrRole': 'Buscar persona o rol...',
    'explore.allRoles': 'Todos los roles',

    'album.catPerformer': 'Intérpretes (Performer)',
    'album.catComposer': 'Compositores y Arregladores (Composer)',
    'album.catProduction': 'Producción e Ingeniería (Production)',
    'album.catEnsemble': 'Ensambles y Orquestas (Ensemble)',
    'album.catConductor': 'Dirección (Conductor)',
    'album.filterCredits': 'Filtrar créditos por nombre o rol...',
    'album.addCredit': '+ Agregar crédito',

    'home.credits': 'créditos',
    'home.noAlbumsYet': 'Aún no hay álbumes indexados',
    'home.configureFoldersHint': 'Configurá tus carpetas de música en Settings.',
    'home.creditConnections': 'Conexiones por créditos',

    'queue.headerEyebrow': 'Now Playing y Cola',
    'queue.activeListTitle': 'Lista de reproducción activa',
    'queue.zoneLabel': 'Zona',
    'queue.tracksInQueue': 'tracks en cola',
    'queue.drawerTitle': 'Cola de reproducción',
    'queue.openFullQueue': 'Ver Cola / Now Playing completa',
    'queue.radioAutoHint': 'Selección automática similar al terminar',
    'queue.emptyDrawer': 'Tu cola está vacía.',
    'queue.radioMore': 'Radio ajustada: más temas como este',
    'queue.radioLess': 'Radio ajustada: menos temas como este',
    'queue.saveFailed': 'No se pudo guardar (¿ya existe una playlist con ese nombre?)',

    'tracks.sortDuration': 'Mayor duración',
    'tracks.sortTitleAZ': 'Título (A–Z)',

    'nowPlaying.editLyrics': 'Editar letra',
    'nowPlaying.albumTab': 'Álbum',
    'nowPlaying.pasteLyricsHint': 'Pegá letra plana o sincronizada (.lrc con [mm:ss.xx])',

    'trackModal.loading': 'Cargando track...',
    'trackModal.metaTab': 'Metadata',
    'trackModal.editMetaTitle': 'Editar metadata del tema',
    'trackModal.notesPlaceholder': 'Contexto de grabación, versión, curiosidades...',

    'search.ftsHint': 'Búsqueda instantánea SQLite FTS5 en tu biblioteca y créditos.',
    'search.labelsSection': 'Sellos Discográficos',

    'donate.loadingChannels': 'Cargando canales de donación...',
    'donate.comingSoonTitle': 'Próximamente canales directos',
    'donate.comingSoonDesc': 'Estamos terminando de habilitar las cuentas oficiales de donación. Mientras tanto, dejar una estrella en GitHub ayuda muchísimo.',
    'donate.continuityHeading': 'Garantía de Continuidad Perpetua (GPL-3.0)',

    'folders.viewEnrichedAlbum': 'Ver álbum enriquecido',
    'folders.viewAlbum': 'Ver álbum',

    'transport.trackMetaTooltip': 'Metadata, créditos y recomendaciones del tema',
    'transport.lyricsTooltip': 'Letras sincronizadas / Now Playing',
    'transport.queueTooltip': 'Cola de reproducción',
    'transport.zonesTooltip': 'Zonas y dispositivos de audio',
    'transport.seekTooltip': 'Buscar posición en la pista',

    'zones.bufferTooltip': 'Tamaño de buffer de audio',

    'settings.quickWizard': 'Asistente de inicio rápido',
    'settings.appearanceSub': 'Paletas Dark y Creamsicle Light diseñadas para lectura editorial.',
    'settings.closeBehaviorTitle': 'Al cerrar la ventana (Desktop)',
    'settings.closeBehaviorDesc': 'Elegí si minimizar a la bandeja del sistema o salir por completo.',
    'settings.closeMinimizeTray': 'Minimizar a la bandeja del sistema',
    'settings.closeQuit': 'Cerrar Sonora por completo',
    'sources.all': 'Todos',
    'sources.local': 'Local',
    'sources.streaming': 'Streaming',
    'plex.title': 'Plex Music Library',
    'plex.subtitle': 'Importa tus álbumes, artistas, tracks y playlists de Plex a la biblioteca unificada de Sonora con reproducción bit-perfect directa.',
    'plex.localFound': 'Plex detectado en 127.0.0.1:32400',
    'plex.notConnected': 'Sin conectar',
    'plex.connectedTo': 'Conectado a',
    'plex.connectFailed': 'No se pudo conectar con Plex',
    'plex.serverUrl': 'URL del servidor Plex',
    'plex.tokenSaved': 'guardado',
    'plex.tokenPlaceholder': 'Pegá tu X-Plex-Token o usá Plex.tv',
    'plex.testSave': 'Guardar y probar',
    'plex.signInBtn': 'Iniciar sesión con Plex.tv',
    'plex.pinLinked': 'Cuenta de Plex vinculada correctamente.',
    'plex.pinError': 'Error iniciando login con Plex.tv',
    'plex.pinWaiting': 'Esperando autorización en Plex.tv...',
    'plex.pinCode': 'Código',
    'plex.openAuth': 'Abrir ventana de Plex',
    'plex.syncTitle': 'Sincronización unificada',
    'plex.syncBtn': 'Sincronizar ahora',
    'plex.syncing': 'Sincronizando...',
    'plex.synced': 'Sincronizado',
    'plex.syncFailed': 'Error sincronizando biblioteca de Plex',
    'plex.removeBtn': 'Quitar de biblioteca',
    'plex.removed': 'Biblioteca Plex eliminada',
    'plex.syncSection': 'Sincronizar',
    'common.saving': 'Guardando...',
    'viewMode.simple': 'Simple',
    'viewMode.advanced': 'Avanzada',
    'nav.nowPlaying': 'Now Playing',
    'home.hi': 'Hola',
    'home.recentActivity': 'Actividad reciente',
    'home.played': 'Escuchados',
    'home.added': 'Agregados',
    'home.more': 'Ver más',
    'home.recentArtists': 'Artistas en tu colección',
    'display.title': 'Enviar a Pantalla / TV',
    'display.subtitle': 'Mostrá Now Playing a pantalla completa con foto del artista, waveform y letras.',
    'display.openAnywhere': 'Abrir en Smart TV, tablet o monitor',
    'display.copyUrl': 'Copiar URL',
    'display.copied': 'Copiado',
    'display.openBtn': 'Abrir Display',
    'display.castDevices': 'Dispositivos Chromecast / TV detectados',
    'display.noDevices': 'No se detectaron dispositivos Chromecast en la red.',
    'display.castBtn': 'Enviar Display',
    'display.castSent': 'Display enviado a',
    'display.castFallback': 'Este dispositivo no soporta DashCast web receiver. Abrí la URL en el navegador de tu TV o tablet:',
    'profile.defaultName': 'Principal',
    'nowPlaying.lyrics': 'Letras',
    'nowPlaying.refreshLyrics': 'Re-buscar letra en LRCLIB',
    'settings.supportSonora': 'Apoyar a Sonora',
    'settings.cleanSpamCredits': 'Limpiar créditos spam',
    'settings.missingCovers': 'Carátulas faltantes',
    'settings.artistImages': 'Fotos de artistas',
    'settings.enrichBatch': 'Enriquecer lote',
    'settings.deepEnrich': 'Enriquecimiento profundo',
    'settings.covBios': 'Bios artistas',
    'settings.covPhotos': 'Fotos artistas',
    'settings.covReviews': 'Reseñas álbumes',
    'settings.covCredits': 'Créditos',
    'settings.covLyrics': 'Letras',
    'settings.maKicker': 'Avanzado / Homelab (Opcional)',
    'settings.maTitle': 'Puente Music Assistant (Tidal · Spotify · Multi-room)',
    'settings.maConnectedTo': 'Conectado a',
    'settings.maDetected': 'Detectado',
    'settings.maNeedsToken': 'falta Long-Lived Access Token',
    'settings.maOptionalHint': 'No requerido para usuarios nuevos (podés usar YouTube Music y Spotify directo desde Streaming)',
    'settings.maConnectedBadge': 'Conectado',
    'settings.maTokenSaved': 'Token guardado (pegar para cambiar)',
    'settings.maTokenPlaceholder': 'Pegar token de Music Assistant...',
    'settings.maAuthFailed': 'No se pudo autenticar',
    'settings.aiTitle': 'Inteligencia Musical (IA Editorial)',
    'settings.aiDefaultNote': 'Elegí un modelo local gratuito o tu API key de Gemini, OpenAI, Grok o Claude.',
    'settings.aiGetKey': 'Obtener API Key',
    'settings.aiDownloadInfo': 'Descargar / Info',
    'settings.aiProvider': 'Proveedor',
    'settings.aiModel': 'Modelo',
    'settings.aiKeySaved': '(ya guardada — pegá para reemplazar)',
    'settings.aiKeyPlaceholder': 'Pegá tu API key acá...',
    'settings.aiTesting': 'Probando...',
    'settings.aiTestBtn': 'Probar conexión',
    'settings.remoteAccessTitle': 'Acceso Remoto Web / Móvil (LAN & Tailscale)',
    'settings.remoteAccessDesc': 'Abrí cualquiera de estas direcciones desde tu celular o tablet para controlar Sonora o escuchar como zona web:',
    'settings.metaHubTitle': 'Centro de Metadata, Letras y Recomendaciones ($0)',
    'settings.metaHubDesc': 'Wikipedia ES/EN · Deezer (fotos HD) · MusicBrainz (créditos) · Cover Art Archive · LRCLIB (letras sincronizadas)',
    'settings.normalizeGenres': 'Normalizar géneros',
    'settings.genresNormalized': 'Géneros normalizados',
    'settings.linksCleaned': 'vínculos limpiados',
    'settings.spamDeleted': 'Créditos spam eliminados',
    'settings.coversResult': 'Carátulas',
    'settings.watchedFolders': 'Carpetas de música vigiladas',
    'settings.lastScan': 'Último escaneo',
    'settings.pending': 'Pendiente',

    'guide.saveSnapshot': 'Guardar snapshot',
    'guide.howItWorks': 'Cómo funciona Sonora',

    // Updates
    'updates.title': 'Actualizaciones',
    'updates.desc': 'Comprobá nuevas versiones desde GitHub Releases, instalá de forma limpia en Desktop y descargá la APK correspondiente para Android.',
    'updates.autoCheckLabel': 'Buscar actualizaciones automáticamente',
    'updates.autoCheckDesc': 'Activado por defecto. Solo consulta GitHub Releases de forma ligera (sin telemetría) y muestra un aviso si hay una versión nueva.',
    'updates.currentVersion': 'Versión actual',
    'updates.latestVersion': 'Última versión',
    'updates.checkNow': 'Buscar ahora',
    'updates.checking': 'Buscando...',
    'updates.upToDate': 'Tenés la última versión instalada.',
    'updates.availableBanner': 'Nueva versión disponible',
    'updates.updateNow': 'Actualizar',
    'updates.downloading': 'Descargando instalador...',
    'updates.verifying': 'Verificando firma SHA-256...',
    'updates.readyToInstall': 'Instalador listo para ejecutar',
    'updates.installAndRestart': 'Instalar y reiniciar',
    'updates.downloadDesktop': 'Descargar instalador',
    'updates.downloadApk': 'Descargar APK Android',
    'updates.apkMatchingHint': 'Descargá la APK correspondiente a esta misma versión para mantener Android Companion sincronizado.',
    'updates.releaseNotes': 'Novedades',
    'updates.viewOnGithub': 'Ver en GitHub',
    'updates.shaVerified': 'SHA-256 verificado',
    'updates.dismiss': 'Ocultar aviso',
    'updates.error': 'Error al comprobar o descargar la actualización',
    'updates.dockerHint': 'En Docker/NAS actualizá con:',
  },
  en: {
    // Navigation
    'nav.explore': 'Explore',
    'nav.home': 'Home',
    'nav.queue': 'Queue / Now Playing',
    'nav.streaming': 'Streaming',
    'nav.library': 'My Library',
    'nav.albums': 'Albums',
    'nav.folders': 'Folders',
    'nav.artists': 'Artists',
    'nav.creditsLabels': 'Credits & Labels',
    'nav.tracks': 'Tracks',
    'nav.genres': 'Genres',
    'nav.playlists': 'Playlists',
    'nav.system': 'System',
    'nav.downloads': 'Downloads',
    'nav.history': 'History',
    'nav.guide': 'Quick Guide',
    'nav.roadmap': 'Roadmap & Feedback',
    'nav.settings': 'Settings',
    'nav.searchPlaceholder': 'Search...',
    'nav.searchHint': 'Ctrl+K',
    'nav.mobileStream': 'Stream',
    'nav.mobileQueue': 'Queue',
    'nav.mobileOffline': 'Offline',

    // Common
    'common.play': 'Play',
    'common.pause': 'Pause',
    'common.save': 'Save',
    'common.cancel': 'Cancel',
    'common.close': 'Close',
    'common.loading': 'Loading...',
    'common.error': 'Error',
    'common.back': 'Back',
    'common.all': 'All',
    'common.filters': 'Filters',
    'common.sort': 'Sort',
    'common.apply': 'Apply',
    'common.reset': 'Clear',
    'common.votes': 'votes',
    'common.submit': 'Submit',
    'common.delete': 'Delete',
    'common.refresh': 'Refresh',
    'common.native': 'Native',
    'common.aiCached': 'AI Cached',
    'common.translateOnce': 'Translate with AI (once)',
    'common.translating': 'Translating...',
    'common.use': 'Use',
    'common.active': 'Active',

    // Home
    'home.greeting': 'Your library',
    'home.subtitle': 'Local Hi-Fi collection enriched with editorial metadata.',
    'home.albums': 'Albums',
    'home.tracks': 'Tracks',
    'home.artists': 'Artists',
    'home.hires': 'Hi-Res',
    'home.recentlyAdded': 'Recently added',
    'home.recentlyPlayed': 'Recently played',
    'home.discover': 'Discover',
    'home.openGuide': 'Quick Guide',

    // Albums
    'albums.title': 'Albums',
    'albums.subtitle': 'Browse your library by format, decade, genre, and label.',
    'albums.focus': 'Filters',
    'albums.format': 'Format',
    'albums.decade': 'Decade',
    'albums.genre': 'Genre',
    'albums.sortRecent': 'Recent',
    'albums.sortTitle': 'Title',
    'albums.sortYear': 'Year',
    'albums.sortArtist': 'Artist',
    'albums.empty': 'No albums matched those filters.',
    'folders.title': 'Folders',
    'folders.subtitle': 'Browse your actual disk folders and files directly.',
    'folders.playFolder': 'Play folder',
    'folders.empty': 'No indexed subfolders or tracks here.',

    // Transport
    'transport.noTrack': 'Nothing playing',
    'transport.selectZone': 'Select audio zone',
    'transport.signalPath': 'Signal Path',
    'transport.lyrics': 'Lyrics',
    'transport.queue': 'Queue',
    'transport.dsp': 'DSP / EQ',
    'transport.thisDevice': 'This device (Android)',

    // Settings
    'settings.title': 'Settings',
    'settings.languageTitle': 'Language / Idioma',
    'settings.languageDesc':
      'Spanish and English are built in (0 ms, $0). Any other language is translated once using your configured LLM provider and permanently cached in the Core for Desktop, Web, and Android Companion.',
    'settings.languageActive': 'Active language',
    'settings.languageCustomPlaceholder': 'Name (e.g. Català)',
    'settings.languageCustomCodePlaceholder': 'Code (e.g. ca)',
    'settings.languageTranslateBtn': 'Translate & activate',
    'settings.languageRetranslate': 'Re-translate',
    'settings.languageDelete': 'Delete',
    'settings.languageCachedBadge': 'AI Cached · $0',
    'settings.languageNativeBadge': 'Native',
    'settings.languageLlmHint': 'Uses the LLM configured below (local Ollama, FreeLLMAPI, Gemini, GPT, Grok, or Claude).',
    'settings.languageNeedsLlm': 'Enable an LLM provider in the Editorial AI section to translate new languages.',
    'settings.downloadsDir': 'Downloads directory',
    'settings.aiSection': 'Editorial AI & Translation',
    'settings.foldersSection': 'Music folders',
    'settings.themeSection': 'Appearance',

    // Onboarding
    'onboarding.welcomeTitle': 'Welcome to Sonora',
    'onboarding.welcomeSubtitle': 'Your local, bit-perfect, donation-funded Hi-Fi library.',
    'onboarding.chooseLanguage': 'Choose your language',
    'onboarding.stepFolders': 'Folders',
    'onboarding.stepDac': 'Audio & DAC',
    'onboarding.stepCompanion': 'Android',
    'onboarding.stepBridge': 'RPi Bridge',
    'onboarding.stepFinish': 'Done',
    'onboarding.skip': 'Skip',
    'onboarding.next': 'Next',
    'onboarding.finish': 'Start listening',
    'onboarding.continuityTitle': 'Continuity Guarantee',
    'onboarding.continuityText':
      'If Sonora ever stops receiving official support, it will be released open source under a free license for personal use.',

    // Guide
    'guide.title': 'Quick Guide',
    'guide.subtitle': 'Everything you need to get the most out of Sonora across Desktop, Web, Android, and Raspberry Pi.',
    'guide.quickStart': 'First steps',
    'guide.signalPathTitle': 'Reading the Signal Path',
    'guide.androidTitle': 'Android 14+ Bit-Perfect',
    'guide.bridgeTitle': 'Sonora Bridge for Raspberry Pi',
    'guide.donationsTitle': 'Support the project',

    // Roadmap
    'roadmap.title': 'Roadmap & Feedback',
    'roadmap.subtitle': 'Suggest features, report bugs, and vote on what we build next.',
    'roadmap.workingOn': 'Working on',
    'roadmap.planned': 'Planned',
    'roadmap.done': 'Done',
    'roadmap.newIdea': 'Idea',
    'roadmap.bugReport': 'Bug',
    'roadmap.featureRequest': 'Feature',
    'roadmap.sendFeedback': 'Submit feedback',
    'roadmap.vote': 'Vote',
    'roadmap.voted': 'Voted',
    'roadmap.communityLabel': 'Community & roadmap',
    'roadmap.viewIssuesGithub': 'View Issues on GitHub',
    'roadmap.sendTitle': 'Send feedback or request a feature',
    'roadmap.sendSub': 'Saved locally in your Sonora Core, and you can also open it as a GitHub Issue in one click.',
    'roadmap.kindFeature': 'Feature request',
    'roadmap.kindBug': 'Report bug',
    'roadmap.kindIdea': 'Idea / improvement',
    'roadmap.titlePlaceholder': 'Short title (e.g. Add Qobuz support or per-device EQ)',
    'roadmap.descPlaceholder': 'Share details or steps to reproduce...',
    'roadmap.sending': 'Sending...',
    'roadmap.publishGithub': 'Post on GitHub',
    'roadmap.savedListTitle': 'Saved requests & reports',
    'roadmap.emptyFeedback': 'No saved requests yet. Use the form above to add the first one.',
    'roadmap.savedNotice': 'Saved in Sonora Core. Thanks for your feedback.',
    'roadmap.errorNotice': 'Could not save feedback.',
    'roadmap.openSameIssue': 'Open this same request on GitHub Issues',
    'roadmap.statusOpen': 'Open',
    'roadmap.statusPlanned': 'Planned',
    'roadmap.statusWorking': 'Working on',
    'roadmap.statusDone': 'Done',
    'roadmap.shipped': 'Recently shipped',

    // Common extra
    'common.yes': 'Yes',
    'common.no': 'No',
    'common.edit': 'Edit',
    'common.add': 'Add',
    'common.remove': 'Remove',
    'common.search': 'Search',
    'common.clear': 'Clear',
    'common.copied': 'Copied',
    'common.copy': 'Copy',
    'common.open': 'Open',
    'common.new': 'New',
    'common.unknown': 'Unknown',
    'common.empty': 'No results',
    'common.tracks': 'tracks',
    'common.albums': 'albums',
    'common.artists': 'artists',
    'common.accept': 'OK',

    // Profiles
    'profile.newProfile': '+ New profile',
    'profile.newProfileTitle': 'New family profile',
    'profile.newProfilePlaceholder': 'e.g. Maria, Living Room, Guest',
    'profile.createProfile': 'Create profile',
    'profile.switchProfile': 'Switch profile',

    // Albums extra
    'albums.sortArtistAZ': 'Artist (A–Z)',
    'albums.sortTitleAZ': 'Title (A–Z)',
    'albums.sortYearDesc': 'Year (Newest)',
    'albums.sortYearAsc': 'Year (Oldest)',
    'albums.sortPlays': 'Most played',
    'albums.quality': 'Quality',
    'albums.hires24': 'Hi-Res 24-bit+',
    'albums.dsd': 'DSD',
    'albums.lossless': 'Lossless',
    'albums.favorites': 'Favorites',
    'albums.unplayed': 'Unplayed',
    'albums.label': 'Label',
    'albums.style': 'Style',
    'albums.focusFilters': 'Focus Filters',
    'albums.activeCount': 'active',
    'albums.bookmark': 'Bookmark',
    'albums.addSmartPlaylist': '+ Smart Playlist',
    'albums.noMoodsYet': 'No moods detected yet — How to fill them?',
    'albums.missingTagsTitle': 'Missing Labels, Styles (Moods), or genres?',
    'albums.missingTagsDesc': 'Some local albums have incomplete tags. Sonora fills them for free ($0) using MusicBrainz and Wikipedia.',
    'albums.enrichLibraryBtn': 'Enrich library ($0)',
    'albums.saveBookmarkTitle': 'Save Focus Bookmark',
    'albums.saveBookmarkPlaceholder': 'e.g. 70s Hi-Res Jazz',
    'albums.saveSmartTitle': 'Save dynamic Smart Playlist',
    'albums.saveSmartPlaceholder': 'e.g. My Hi-Res Jazz',

    // Playlists
    'playlists.title': 'Playlists',
    'playlists.newPlaylist': 'New playlist',
    'playlists.newSmartPlaylist': '+ New Smart Playlist',
    'playlists.newPlaylistPlaceholder': 'e.g. Late night favorites',
    'playlists.createPlaylistBtn': 'Create playlist',
    'playlists.smartSectionTitle': 'Smart Playlists (Dynamic)',
    'playlists.smartSectionSub': 'Automatically recalculated whenever you add new music.',
    'playlists.createSmartTitle': 'Create dynamic Smart Playlist',
    'playlists.createSmartSub': 'Updates automatically whenever new music matches these rules. 100% local ($0).',
    'playlists.smartNamePlaceholder': 'Name (e.g. Hi-Res Jazz, 70s Classics)',
    'playlists.anyGenre': 'Any genre',
    'playlists.anyDecade': 'Any decade',
    'playlists.anyLabel': 'Any label',
    'playlists.anyMood': 'Any style / mood',
    'playlists.saveSmartBtn': 'Save Smart Playlist',
    'playlists.liveTracks': 'live tracks',
    'playlists.emptySmartList': 'No Smart Playlists yet. Click + New Smart Playlist above to create one.',
    'playlists.emptySmartTracks': 'No tracks match this list yet. If you filter by Label or Mood, your local files may have incomplete tags.',
    'playlists.completeTagsBtn': 'Complete tags for free ($0) in Settings',
    'playlists.selectPlaylistHint': 'Select a playlist to view its tracks.',
    'playlists.duplicateNotice': 'Could not create (does a playlist with that name already exist?).',
    'playlists.missingTagsTitle': 'Why are Labels, Moods, or genres missing?',
    'playlists.missingTagsDesc': 'Many local files lack label, year, or mood tags. You can fill them for free ($0) in 1 click from Settings → Metadata Center (MusicBrainz, Wikipedia, and local AI reviews).',
    'playlists.goCompleteTags': 'Complete tags ($0)',
    'playlists.tagTipBanner': 'Hi-Res, Lossless, Favorites, and Unplayed always work. To filter by Label or Mood on files with incomplete tags, run free enrichment ($0) in Settings.',
    'playlists.deleteSmartTitle': 'Delete Smart Playlist',

    // Tracks / Genres / History / Artists
    'tracks.title': 'Tracks',
    'tracks.searchPlaceholder': 'Search track or artist...',
    'tracks.allFormats': 'All formats',
    'tracks.hasLyrics': 'With lyrics',
    'tracks.sortPlays': 'Most played',
    'tracks.sortTitle': 'Title',
    'tracks.sortArtist': 'Artist',
    'tracks.sortRecent': 'Recent',
    'tracks.noTracks': 'No tracks matched those filters.',
    'genres.title': 'Genres',
    'genres.subtitle': 'Browse your library by musical style.',
    'genres.empty': 'No genres detected.',
    'history.title': 'History',
    'history.subtitle': 'Recently played tracks across your zones.',
    'history.empty': 'No playback history yet.',
    'artists.title': 'Artists',
    'artists.subtitle': 'Browse your collection by performer, composer, or band.',
    'artists.searchPlaceholder': 'Search artist...',
    'artists.bio': 'Biography',
    'artists.discography': 'Discography',
    'artists.credits': 'Credits',
    'artists.empty': 'No artists found.',

    // Queue
    'queue.title': 'Queue / Now Playing',
    'queue.nowPlaying': 'Now playing',
    'queue.upNext': 'Up next',
    'queue.empty': 'The queue is empty.',
    'queue.saveAsPlaylist': 'Save as Playlist',
    'queue.saveQueueTitle': 'Save queue as Playlist',
    'queue.saveQueuePlaceholder': 'e.g. Today session',
    'queue.clearQueue': 'Clear queue',
    'queue.radioEnabled': 'Radio on',
    'queue.radioDisabled': 'Radio off',
    'queue.noLyrics': 'No lyrics available for this track.',

    // Streaming / Downloads / Explore
    'streaming.title': 'Streaming',
    'streaming.subtitle': 'Direct YouTube Music ($0), Spotify, and Music Assistant.',
    'streaming.youtubeDirect': 'YouTube Music ($0 Direct)',
    'downloads.title': 'Offline downloads',
    'downloads.subtitle': 'Albums saved on this device for offline listening.',
    'downloads.empty': 'No albums downloaded for offline playback yet.',
    'explore.title': 'Credits & Labels',
    'explore.subtitle': 'Browse composers, producers, musicians, studios, and record labels.',

    // Zones & Multi-Room
    'zones.title': 'Audio Zones',
    'zones.devicesAvailable': 'devices available',
    'zones.thisDeviceAndroid': 'This device (Android)',
    'zones.thisDeviceBrowser': 'This device / Browser',
    'zones.localDevices': 'Local Devices (PC / DAC)',
    'zones.networkDevices': 'Streaming & Network (Sonora Bridge / Cast / DLNA)',
    'zones.virtualDevices': 'Virtual & Browser',
    'zones.playing': 'Playing',
    'zones.transferHere': 'Transfer playback here',
    'zones.groupWithActive': 'Group with active zone (Multi-Room)',
    'zones.removeFromGroup': 'Remove from group',
    'zones.multiRoomGroup': 'Multi-Room Group',
    'zones.zonesCount': 'zones',
    'zones.ungroupAll': 'Ungroup all',
    'zones.leader': 'Leader',
    'zones.syncDelay': 'Sync',
    'zones.bitPerfectUsb': 'Bit-Perfect Mode (USB DAC)',
    'zones.authorizeUsb': 'Authorize USB DAC',
    'zones.wasapiExclusive': 'WASAPI Exclusive (Bit-Perfect)',
    'zones.autoBitPerfect': 'Auto (Bit-Perfect)',
    'zones.refreshDevices': 'Refresh audio devices',

    // Search modal
    'search.placeholder': 'Search albums, artists, tracks, credits, or labels...',
    'search.noResults': 'No results for this search.',
    'search.escToClose': 'ESC to close',

    // Donations
    'donate.title': 'Support Sonora',
    'donate.subtitle': '100% free with no subscriptions. Your contribution supports development, new DAC testing, and ongoing improvements.',
    'donate.supportBtn': 'Support with a donation',
    'donate.continuityNote': 'Continuity Guarantee: if the project ever stops receiving official support, it will be released open source under a free license for personal use.',

    // Transport extra
    'transport.prev': 'Previous',
    'transport.next': 'Next',
    'transport.expandNowPlaying': 'Expand Now Playing',
    'transport.repeat': 'Repeat',
    'transport.radio': 'Radio',

    // Settings extra
    'settings.subtitle': 'General configuration, music folders, bit-perfect audio, editorial AI, and language.',
    'settings.dark': 'Dark',
    'settings.light': 'Light',
    'settings.scanNow': 'Scan now',
    'settings.scanning': 'Scanning...',
    'settings.metadataCenter': 'Metadata, Lyrics & Recommendations Center ($0)',
    'settings.saveConfig': 'Save settings',
    'settings.saved': 'Saved',
    'settings.supportProject': 'Support Sonora',
    'settings.networkAccess': 'Network access & Android Companion',

    // Album Detail
    'album.loading': 'Loading album...',
    'album.enqueue': 'Enqueue',
    'album.radio': 'Radio',
    'album.favorite': 'Favorite',
    'album.fetchCredits': 'Fetch credits',
    'album.enriching': 'Enriching...',
    'album.download': 'Download',
    'album.downloaded': 'Downloaded ✓',
    'album.saveToDisk': 'Save to disk',
    'album.saving': 'Saving...',
    'album.savedToDisk': 'Saved',
    'album.edit': 'Edit',
    'album.editTitle': 'Edit album metadata',
    'album.studio': 'Studio',
    'album.editorialReview': 'Editorial review',
    'album.credits': 'Credits',
    'album.noReviewTitle': 'No editorial review yet',
    'album.noReviewDesc': 'You can fetch it from Wikipedia or generate it in your language with local Ollama / FreeLLMAPI ($0).',
    'album.generateAiReview': 'Generate editorial review',
    'album.generating': 'Generating review...',
    'album.saveAlbum': 'Save album',
    'album.genresComma': 'Genres (comma-separated)',
    'album.labelTooltip': 'View all albums and artists on this label',
    'album.saveDiskTooltip': 'Save a copy to the configured download folder on disk',
    'album.year': 'Year',
    'album.titleField': 'Title',
    'album.labelField': 'Label',
    'transport.readyToPlay': 'Ready to play',
    'transport.nowPlayingView': 'Now Playing view',

    // Exhaustive i18n sweep
    'credit.inLibrary': 'Credits in library',
    'credit.appearancesFound': 'appearances found',
    'credit.viewArtistPage': 'View artist page',
    'credit.frequentCollaborators': 'Frequent collaborators',
    'credit.loading': 'Loading credits...',

    'artist.loading': 'Loading artist...',
    'artist.country': 'Country',
    'artist.labels': 'Labels',
    'artist.noBioYet': 'No biography yet.',
    'artist.fetchBioBtn': 'Fetch biography, photo & links',
    'artist.fetchingBio': 'Querying Wikipedia & MusicBrainz...',
    'artist.similarArtists': 'Similar artists',

    'explore.metadataGraph': 'Metadata Graph',
    'explore.tabComposers': 'Composers & Writers',
    'explore.tabProduction': 'Producers & Engineering',
    'explore.tabPerformers': 'Musicians & Performers',
    'explore.tabConductors': 'Conductors',
    'explore.tabEnsembles': 'Ensembles',
    'explore.tabLabels': 'Record Labels',
    'explore.filterLabels': 'Filter labels...',
    'explore.searchPersonOrRole': 'Search person or role...',
    'explore.allRoles': 'All roles',

    'album.catPerformer': 'Performers',
    'album.catComposer': 'Composers & Arrangers',
    'album.catProduction': 'Production & Engineering',
    'album.catEnsemble': 'Ensembles & Orchestras',
    'album.catConductor': 'Conductors',
    'album.filterCredits': 'Filter credits by name or role...',
    'album.addCredit': '+ Add credit',

    'home.credits': 'credits',
    'home.noAlbumsYet': 'No albums indexed yet',
    'home.configureFoldersHint': 'Configure your music folders in Settings.',
    'home.creditConnections': 'Credit connections',

    'queue.headerEyebrow': 'Now Playing & Queue',
    'queue.activeListTitle': 'Active playback queue',
    'queue.zoneLabel': 'Zone',
    'queue.tracksInQueue': 'tracks in queue',
    'queue.drawerTitle': 'Playback queue',
    'queue.openFullQueue': 'Open full Queue / Now Playing',
    'queue.radioAutoHint': 'Automatic similar picks when queue ends',
    'queue.emptyDrawer': 'Your queue is empty.',
    'queue.radioMore': 'Radio tuned: more tracks like this',
    'queue.radioLess': 'Radio tuned: fewer tracks like this',
    'queue.saveFailed': 'Could not save (does a playlist with that name already exist?)',

    'tracks.sortDuration': 'Longest duration',
    'tracks.sortTitleAZ': 'Title (A–Z)',

    'nowPlaying.editLyrics': 'Edit lyrics',
    'nowPlaying.albumTab': 'Album',
    'nowPlaying.pasteLyricsHint': 'Paste plain or synced lyrics (.lrc with [mm:ss.xx])',

    'trackModal.loading': 'Loading track...',
    'trackModal.metaTab': 'Metadata',
    'trackModal.editMetaTitle': 'Edit track metadata',
    'trackModal.notesPlaceholder': 'Recording context, edition, notes...',

    'search.ftsHint': 'Instant SQLite FTS5 search across your library and credits.',
    'search.labelsSection': 'Record Labels',

    'donate.loadingChannels': 'Loading donation channels...',
    'donate.comingSoonTitle': 'Direct channels coming soon',
    'donate.comingSoonDesc': 'We are finalizing official donation accounts. Meanwhile, starring the repo on GitHub helps a lot.',
    'donate.continuityHeading': 'Perpetual Continuity Guarantee (GPL-3.0)',

    'folders.viewEnrichedAlbum': 'View enriched album',
    'folders.viewAlbum': 'View album',

    'transport.trackMetaTooltip': 'Track metadata, credits & recommendations',
    'transport.lyricsTooltip': 'Synced lyrics / Now Playing',
    'transport.queueTooltip': 'Playback queue',
    'transport.zonesTooltip': 'Audio zones & devices',
    'transport.seekTooltip': 'Seek position in track',

    'zones.bufferTooltip': 'Audio buffer size',

    'settings.quickWizard': 'Quick start wizard',
    'settings.appearanceSub': 'Dark and Creamsicle Light palettes crafted for editorial reading.',
    'settings.closeBehaviorTitle': 'When closing the window (Desktop)',
    'settings.closeBehaviorDesc': 'Choose whether to minimize to the system tray or quit completely.',
    'settings.closeMinimizeTray': 'Minimize to system tray',
    'settings.closeQuit': 'Quit Sonora completely',
    'sources.all': 'All',
    'sources.local': 'Local',
    'sources.streaming': 'Streaming',
    'plex.title': 'Plex Music Library',
    'plex.subtitle': 'Import your Plex albums, artists, tracks, and playlists into Sonora’s unified library with bit-perfect direct playback.',
    'plex.localFound': 'Plex detected at 127.0.0.1:32400',
    'plex.notConnected': 'Not connected',
    'plex.connectedTo': 'Connected to',
    'plex.connectFailed': 'Could not connect to Plex',
    'plex.serverUrl': 'Plex server URL',
    'plex.tokenSaved': 'saved',
    'plex.tokenPlaceholder': 'Paste your X-Plex-Token or use Plex.tv',
    'plex.testSave': 'Save & test',
    'plex.signInBtn': 'Sign in with Plex.tv',
    'plex.pinLinked': 'Plex account linked successfully.',
    'plex.pinError': 'Failed to start Plex.tv sign-in',
    'plex.pinWaiting': 'Waiting for Plex.tv authorization...',
    'plex.pinCode': 'Code',
    'plex.openAuth': 'Open Plex window',
    'plex.syncTitle': 'Unified sync',
    'plex.syncBtn': 'Sync now',
    'plex.syncing': 'Syncing...',
    'plex.synced': 'Synced',
    'plex.syncFailed': 'Failed to sync Plex library',
    'plex.removeBtn': 'Remove from library',
    'plex.removed': 'Plex library removed',
    'plex.syncSection': 'Sync',
    'common.saving': 'Saving...',
    'viewMode.simple': 'Simple',
    'viewMode.advanced': 'Advanced',
    'nav.nowPlaying': 'Now Playing',
    'home.hi': 'Hi',
    'home.recentActivity': 'Recent activity',
    'home.played': 'Played',
    'home.added': 'Added',
    'home.more': 'More',
    'home.recentArtists': 'Artists in your library',
    'display.title': 'Cast to Screen / TV',
    'display.subtitle': 'Show fullscreen Now Playing with artist photography, live waveform, and lyrics.',
    'display.openAnywhere': 'Open on any Smart TV, tablet, or monitor',
    'display.copyUrl': 'Copy URL',
    'display.copied': 'Copied',
    'display.openBtn': 'Open Display',
    'display.castDevices': 'Detected Chromecast / TV devices',
    'display.noDevices': 'No Chromecast devices detected on your LAN.',
    'display.castBtn': 'Cast Display',
    'display.castSent': 'Display sent to',
    'display.castFallback': 'This device does not support the DashCast web receiver. Open the URL in your TV or tablet browser:',
    'profile.defaultName': 'Main',
    'nowPlaying.lyrics': 'Lyrics',
    'nowPlaying.refreshLyrics': 'Re-fetch lyrics from LRCLIB',
    'settings.supportSonora': 'Support Sonora',
    'settings.cleanSpamCredits': 'Clean spam credits',
    'settings.missingCovers': 'Missing covers',
    'settings.artistImages': 'Artist photos',
    'settings.enrichBatch': 'Enrich batch',
    'settings.deepEnrich': 'Deep enrichment',
    'settings.covBios': 'Artist bios',
    'settings.covPhotos': 'Artist photos',
    'settings.covReviews': 'Album reviews',
    'settings.covCredits': 'Credits',
    'settings.covLyrics': 'Lyrics',
    'settings.maKicker': 'Advanced / Homelab (Optional)',
    'settings.maTitle': 'Music Assistant Bridge (Tidal · Spotify · Multi-room)',
    'settings.maConnectedTo': 'Connected to',
    'settings.maDetected': 'Detected',
    'settings.maNeedsToken': 'missing Long-Lived Access Token',
    'settings.maOptionalHint': 'Not required for new users (you can use YouTube Music and Spotify directly in Streaming)',
    'settings.maConnectedBadge': 'Connected',
    'settings.maTokenSaved': 'Token saved (paste to replace)',
    'settings.maTokenPlaceholder': 'Paste Music Assistant token...',
    'settings.maAuthFailed': 'Could not authenticate',
    'settings.aiTitle': 'Musical Intelligence (Editorial AI)',
    'settings.aiDefaultNote': 'Pick a free local model or your own Gemini, OpenAI, Grok, or Claude API key.',
    'settings.aiGetKey': 'Get API Key',
    'settings.aiDownloadInfo': 'Download / Info',
    'settings.aiProvider': 'Provider',
    'settings.aiModel': 'Model',
    'settings.aiKeySaved': '(saved — paste to replace)',
    'settings.aiKeyPlaceholder': 'Paste your API key here...',
    'settings.aiTesting': 'Testing...',
    'settings.aiTestBtn': 'Test connection',
    'settings.remoteAccessTitle': 'Remote Web / Mobile Access (LAN & Tailscale)',
    'settings.remoteAccessDesc': 'Open any of these URLs from your phone or tablet to control Sonora or listen as a web zone:',
    'settings.metaHubTitle': 'Metadata, Lyrics & Recommendations Hub ($0)',
    'settings.metaHubDesc': 'Wikipedia ES/EN · Deezer (HD photos) · MusicBrainz (credits) · Cover Art Archive · LRCLIB (synced lyrics)',
    'settings.normalizeGenres': 'Normalize genres',
    'settings.genresNormalized': 'Genres normalized',
    'settings.linksCleaned': 'links cleaned',
    'settings.spamDeleted': 'Spam credits deleted',
    'settings.coversResult': 'Covers',
    'settings.watchedFolders': 'Watched music folders',
    'settings.lastScan': 'Last scan',
    'settings.pending': 'Pending',

    'guide.saveSnapshot': 'Save snapshot',
    'guide.howItWorks': 'How Sonora works',

    // Updates
    'updates.title': 'Updates',
    'updates.desc': 'Check for new releases from GitHub Releases, perform a clean in-app Desktop update, and download the matching Android APK.',
    'updates.autoCheckLabel': 'Check for updates automatically',
    'updates.autoCheckDesc': 'Enabled by default. Performs a lightweight GitHub Releases check (no telemetry) and shows a banner when a newer version is out.',
    'updates.currentVersion': 'Current version',
    'updates.latestVersion': 'Latest version',
    'updates.checkNow': 'Check now',
    'updates.checking': 'Checking...',
    'updates.upToDate': 'You are on the latest version.',
    'updates.availableBanner': 'New version available',
    'updates.updateNow': 'Update',
    'updates.downloading': 'Downloading installer...',
    'updates.verifying': 'Verifying SHA-256 checksum...',
    'updates.readyToInstall': 'Installer ready to launch',
    'updates.installAndRestart': 'Install & Restart',
    'updates.downloadDesktop': 'Download installer',
    'updates.downloadApk': 'Download Android APK',
    'updates.apkMatchingHint': 'Download the matching APK for this release to keep Android Companion in sync.',
    'updates.releaseNotes': 'Release notes',
    'updates.viewOnGithub': 'View on GitHub',
    'updates.shaVerified': 'SHA-256 verified',
    'updates.dismiss': 'Dismiss',
    'updates.error': 'Could not check or download the update',
    'updates.dockerHint': 'On Docker/NAS update with:',
  },
};

export const LANGUAGE_CATALOG: Array<{ code: string; label: string; native?: boolean }> = [
  { code: 'es', label: 'Español', native: true },
  { code: 'en', label: 'English', native: true },
  { code: 'pt', label: 'Português' },
  { code: 'fr', label: 'Français' },
  { code: 'de', label: 'Deutsch' },
  { code: 'it', label: 'Italiano' },
  { code: 'ja', label: '日本語' },
  { code: 'ko', label: '한국어' },
  { code: 'zh', label: '中文 (简体)' },
  { code: 'nl', label: 'Nederlands' },
  { code: 'pl', label: 'Polski' },
  { code: 'ru', label: 'Русский' },
];

function normalizeLangCode(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 12);
}

function extractJsonObject(text: string): Record<string, string> {
  const cleaned = text.trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : cleaned;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('El LLM no devolvió un objeto JSON válido.');
  }
  const slice = candidate.slice(firstBrace, lastBrace + 1);
  const parsed = JSON.parse(slice);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('El resultado JSON no es un diccionario clave/valor.');
  }
  return parsed as Record<string, string>;
}

export function listLanguages(): { activeLang: string; languages: LanguageCatalogEntry[] } {
  const db = getDb();
  const activeLang = normalizeLangCode(getSetting('ui_language', 'es')) || 'es';
  const rows = db
    .prepare('SELECT lang, label, source, updated_at FROM i18n_bundles ORDER BY lang ASC')
    .all() as Array<{ lang: string; label: string; source: string; updated_at: string }>;
  const cachedMap = new Map(rows.map((r) => [r.lang, r]));
  const seen = new Set<string>();
  const languages: LanguageCatalogEntry[] = [];

  for (const item of LANGUAGE_CATALOG) {
    seen.add(item.code);
    if (item.native) {
      languages.push({ code: item.code, label: item.label, kind: 'native', source: 'built-in' });
      continue;
    }
    const cached = cachedMap.get(item.code);
    if (cached) {
      languages.push({
        code: item.code,
        label: cached.label || item.label,
        kind: 'cached',
        source: cached.source,
        updatedAt: cached.updated_at,
      });
    } else {
      languages.push({ code: item.code, label: item.label, kind: 'available' });
    }
  }

  for (const r of rows) {
    if (seen.has(r.lang)) continue;
    languages.push({
      code: r.lang,
      label: r.label,
      kind: 'cached',
      source: r.source,
      updatedAt: r.updated_at,
    });
  }

  return { activeLang, languages };
}

export function getLanguageBundle(rawLang: string): LanguageBundle {
  const lang = normalizeLangCode(rawLang) || 'es';
  if (lang === 'es' || lang === 'en') {
    const label = lang === 'es' ? 'Español' : 'English';
    return {
      lang,
      label,
      source: 'built-in',
      cached: true,
      strings: { ...NATIVE_BUNDLES[lang] },
    };
  }

  const db = getDb();
  const row = db
    .prepare('SELECT lang, label, strings_json, source FROM i18n_bundles WHERE lang = ?')
    .get(lang) as { lang: string; label: string; strings_json: string; source: string } | undefined;

  if (!row) {
    const cat = LANGUAGE_CATALOG.find((c) => c.code === lang);
    return {
      lang,
      label: cat?.label || lang,
      source: 'fallback:en',
      cached: false,
      strings: { ...NATIVE_BUNDLES.en },
    };
  }

  let parsed: Record<string, string> = {};
  try {
    parsed = JSON.parse(row.strings_json);
  } catch {
    parsed = {};
  }

  return {
    lang: row.lang,
    label: row.label,
    source: row.source,
    cached: true,
    strings: { ...NATIVE_BUNDLES.en, ...parsed },
  };
}

export async function translateLanguageOnce(
  rawLang: string,
  customLabel?: string,
  force = false
): Promise<LanguageBundle> {
  const lang = normalizeLangCode(rawLang);
  if (!lang) {
    throw new Error('Código de idioma inválido.');
  }

  if (lang === 'es' || lang === 'en') {
    return { ...getLanguageBundle(lang), wasAlreadyCached: true };
  }

  const cat = LANGUAGE_CATALOG.find((c) => c.code === lang);
  const label = (customLabel || cat?.label || lang).trim().slice(0, 48);

  if (!force) {
    const existing = getLanguageBundle(lang);
    if (existing.cached && existing.source !== 'fallback:en') {
      return { ...existing, wasAlreadyCached: true };
    }
  }

  const sourceDict = NATIVE_BUNDLES.en;
  const prompt = [
    `Translate every value in the following JSON object from English to ${label} (language code: "${lang}").`,
    `Rules:`,
    `- Keep EVERY key identical to the input.`,
    `- Keep product/brand names unchanged: Sonora, Signal Path, WASAPI, DAC, DSD, PCM, Hi-Res, FLAC, DSP, EQ, Ollama, FreeLLMAPI, Gemini, GPT, Grok, Claude, Raspberry Pi, Android, Desktop, Web, Ctrl+K.`,
    `- Keep UI labels concise so they fit cleanly in sidebars, buttons, and mobile tabs.`,
    `- Return ONLY a valid raw JSON object with no markdown fences, no explanations, and no extra text.`,
    ``,
    JSON.stringify(sourceDict, null, 2),
  ].join('\n');

  const res = await callLlm(prompt, {
    maxTokens: 3500,
    temperature: 0.2,
    timeoutMs: 120000,
  });

  const translated = extractJsonObject(res.text);
  const merged: Record<string, string> = {};
  for (const [k, fallbackVal] of Object.entries(sourceDict)) {
    const v = translated[k];
    merged[k] = typeof v === 'string' && v.trim().length > 0 ? v.trim() : fallbackVal;
  }

  const db = getDb();
  db.prepare(
    `INSERT INTO i18n_bundles (lang, label, strings_json, source, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(lang) DO UPDATE SET
       label = excluded.label,
       strings_json = excluded.strings_json,
       source = excluded.source,
       updated_at = datetime('now')`
  ).run(lang, label, JSON.stringify(merged), res.source);

  emitMetadataUpdated({ kind: 'i18n' });

  return {
    lang,
    label,
    source: res.source,
    cached: true,
    wasAlreadyCached: false,
    strings: merged,
  };
}

export function selectActiveLanguage(rawLang: string): LanguageBundle {
  const lang = normalizeLangCode(rawLang);
  if (!lang) throw new Error('Código de idioma inválido.');
  const bundle = getLanguageBundle(lang);
  if (!bundle.cached) {
    throw new Error(`El idioma "${lang}" aún no está traducido. Usá Traducir con IA primero.`);
  }
  setSetting('ui_language', bundle.lang);
  emitMetadataUpdated({ kind: 'i18n' });
  return bundle;
}

export function deleteCachedLanguage(rawLang: string): { ok: boolean; activeLang: string } {
  const lang = normalizeLangCode(rawLang);
  if (lang === 'es' || lang === 'en') {
    throw new Error('No se pueden eliminar los idiomas nativos (es, en).');
  }
  const db = getDb();
  db.prepare('DELETE FROM i18n_bundles WHERE lang = ?').run(lang);
  let activeLang = normalizeLangCode(getSetting('ui_language', 'es')) || 'es';
  if (activeLang === lang) {
    activeLang = 'es';
    setSetting('ui_language', 'es');
  }
  emitMetadataUpdated({ kind: 'i18n' });
  return { ok: true, activeLang };
}
