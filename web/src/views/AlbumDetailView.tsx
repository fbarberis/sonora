import React, { useEffect, useMemo, useState } from 'react';
import { Play, Pause, Radio, Heart, Sparkles, ListPlus, ArrowLeft, Users, Info, Edit3, Download, FolderDown, Bookmark, FileText, X, ChevronDown, ChevronRight, Disc3, Layers } from 'lucide-react';
import { apiGet, apiPatch, apiPost } from '../api';
import { downloadAlbum } from '../offline/downloadManager';
import { useSonoraStore } from '../store';
import { Album, Track, formatTime } from '../types';
import { Artwork, FormatBadge } from '../components/Artwork';
import { showToast } from '../components/ToastHost';
import { useI18n } from '../i18n/useI18n';

const CREDIT_CATEGORIES: Array<{ key: string; label: string }> = [
  { key: 'Performer', label: 'Intérpretes (Performer)' },
  { key: 'Composer', label: 'Compositores y Arregladores (Composer)' },
  { key: 'Production', label: 'Producción e Ingeniería (Production)' },
  { key: 'Ensemble', label: 'Ensambles y Orquestas (Ensemble)' },
  { key: 'Conductor', label: 'Dirección (Conductor)' },
];

export const AlbumDetailView: React.FC<{ id: number }> = ({ id }) => {
  const { navigate, goBack, playAlbumTracks, zoneControl, setTrackDetailId, mobileQuality, setFocus, metadataVersion, zones, activeZoneId } = useSonoraStore();
  const { t, lang } = useI18n();
  const activeZone = zones.find((z) => z.id === activeZoneId) || zones[0];
  const [dlProgress, setDlProgress] = useState<string | null>(null);
  const [diskSaveStatus, setDiskSaveStatus] = useState<string | null>(null);
  const [data, setData] = useState<{
    album: Album;
    tracks: Track[];
    creditsByCategory: Record<string, any[]>;
    trackCredits?: Record<number, Array<{ person_name: string; role_name: string; role_category: string }>>;
    similar: any[];
    versions?: Array<{
      id: number;
      title: string;
      year: number | null;
      label: string | null;
      catalog_number: string | null;
      country: string | null;
      cover_path: string | null;
      format_summary: string | null;
      max_sample_rate: number;
      max_bit_depth: number;
      is_lossless: number;
      is_hires: number;
      is_dsd: number;
      track_count: number;
      disc_count: number;
      total_duration_sec: number;
      editionLabel: string;
      avgDr: number | null;
      drTier: 'great' | 'good' | 'compressed' | 'unknown';
      isCurrent: boolean;
      isBestDr: boolean;
      isHighestRes: boolean;
    }>;
  } | null>(null);
  const [tab, setTab] = useState<'tracks' | 'versions' | 'credits'>('tracks');
  const [collapsedDiscs, setCollapsedDiscs] = useState<Record<number, boolean>>({});
  const [playingVersionId, setPlayingVersionId] = useState<number | null>(null);
  const [busyEnrich, setBusyEnrich] = useState(false);
  const [busyReview, setBusyReview] = useState(false);
  const [editingAlbum, setEditingAlbum] = useState(false);
  const [albumForm, setAlbumForm] = useState({ title: '', year: '', label: '', genres: '', review_es: '', recording_studio: '', country: '', cover_path: '' });
  const [creditSearch, setCreditSearch] = useState('');
  const [addingCredit, setAddingCredit] = useState(false);
  const [creditForm, setCreditForm] = useState({ person_name: '', role_name: '', role_category: 'Producer' });
  const [inListenLater, setInListenLater] = useState(false);
  const [booklets, setBooklets] = useState<Array<{ name: string; relPath: string; size: number; url: string }>>([]);
  const [activeBookletUrl, setActiveBookletUrl] = useState<string | null>(null);
  const [personalNotes, setPersonalNotes] = useState('');
  const [personalLinksText, setPersonalLinksText] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = () => {
    setLoadError(null);
    apiGet(`/api/albums/${id}`)
      .then((d) => {
        setData(d);
        setAlbumForm({
          title: d.album.title || '',
          year: d.album.year ? String(d.album.year) : '',
          label: d.album.label || '',
          genres: d.album.genres || '',
          review_es: d.album.review_es || '',
          recording_studio: d.album.recording_studio || '',
          country: d.album.country || '',
          cover_path: d.album.cover_path || '',
        });
        setPersonalNotes(d.album.personal_notes || '');
        try {
          const parsedLinks = JSON.parse(d.album.personal_links_json || '[]');
          setPersonalLinksText(Array.isArray(parsedLinks) ? parsedLinks.join('\n') : '');
        } catch {
          setPersonalLinksText('');
        }
      })
      .catch((err: any) => {
        setLoadError(err?.message || 'No se pudo cargar este álbum.');
      });
    apiGet('/api/listen-later')
      .then((d) => {
        const found = Array.isArray(d?.albums) && d.albums.some((a: any) => a.id === id);
        setInListenLater(found);
      })
      .catch(() => {});
    apiGet(`/api/albums/${id}/booklets`)
      .then((d) => setBooklets(Array.isArray(d?.booklets) ? d.booklets : []))
      .catch(() => setBooklets([]));
  };

  useEffect(() => {
    setTab('tracks');
    setCollapsedDiscs({});
    load();
  }, [id, metadataVersion]);

  const discGroups = useMemo(() => {
    const list = data?.tracks || [];
    const map = new Map<number, { disc: number; items: Array<{ track: Track; globalIndex: number }>; durationSec: number; trackIds: number[] }>();
    list.forEach((tr, globalIndex) => {
      const discNum = tr.disc_number && tr.disc_number > 0 ? tr.disc_number : 1;
      let grp = map.get(discNum);
      if (!grp) {
        grp = { disc: discNum, items: [], durationSec: 0, trackIds: [] };
        map.set(discNum, grp);
      }
      grp.items.push({ track: tr, globalIndex });
      grp.durationSec += tr.duration_sec || 0;
      grp.trackIds.push(tr.id);
    });
    return Array.from(map.values()).sort((a, b) => a.disc - b.disc);
  }, [data?.tracks]);

  if (loadError) {
    return (
      <div className="p-8 max-w-xl mx-auto space-y-3 text-center">
        <div role="alert" className="text-sm text-lowq font-medium">{loadError}</div>
        <button
          onClick={load}
          className="px-4 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold transition"
        >
          {t('common.retry', 'Reintentar')}
        </button>
      </div>
    );
  }
  if (!data) {
    return (
      <div aria-busy="true" role="status" aria-live="polite" className="p-8 text-sm text-secondary">
        {t('album.loading', 'Cargando álbum...')}
      </div>
    );
  }
  const { album, tracks, creditsByCategory, trackCredits = {}, similar, versions = [] } = data;
  const trackIds = tracks.map((t) => t.id);
  const isMultiDisc = discGroups.length > 1;
  const allDiscsCollapsed = isMultiDisc && discGroups.every((g) => Boolean(collapsedDiscs[g.disc]));
  const toggleAllDiscs = () => {
    if (allDiscsCollapsed) {
      setCollapsedDiscs({});
    } else {
      const next: Record<number, boolean> = {};
      for (const g of discGroups) next[g.disc] = true;
      setCollapsedDiscs(next);
    }
  };
  const playVersionAlbum = async (versionId: number) => {
    if (versionId === album.id) {
      playAlbumTracks(trackIds, 0);
      return;
    }
    setPlayingVersionId(versionId);
    try {
      const detail = await apiGet(`/api/albums/${versionId}`);
      const ids = Array.isArray(detail?.tracks) ? detail.tracks.map((tr: Track) => tr.id) : [];
      if (ids.length > 0) {
        playAlbumTracks(ids, 0);
      }
    } catch (err: any) {
      showToast(err?.message || t('common.error', 'Error'), 'error');
    } finally {
      setPlayingVersionId(null);
    }
  };
  const genreList = String(album.genres || '')
    .split(',')
    .map((g) => g.trim())
    .filter(Boolean);
  let moodList: string[] = [];
  try {
    const parsed = JSON.parse(album.moods_json || '[]');
    if (Array.isArray(parsed)) moodList = parsed;
  } catch {
    // ignore
  }

  const handleToggleFav = async () => {
    try {
      await apiPost(`/api/albums/${album.id}/favorite`, {});
      load();
    } catch (err: any) {
      showToast(err?.message || 'No se pudo actualizar favorito', 'error');
    }
  };

  const handleEnrich = async () => {
    setBusyEnrich(true);
    try {
      await apiPost(`/api/enrich/album/${album.id}`, {});
      load();
    } catch (err: any) {
      showToast(err?.message || 'No se pudieron traer créditos del álbum', 'error');
    } finally {
      setBusyEnrich(false);
    }
  };

  const handleGenerateReview = async () => {
    setBusyReview(true);
    try {
      const res = await apiPost(`/api/enrich/album/${album.id}/review`, {});
      if (res?.error) showToast(res.error, 'error');
      load();
    } finally {
      setBusyReview(false);
    }
  };

  const totalCredits = Object.values(creditsByCategory).reduce((acc, arr) => acc + arr.length, 0);

  return (
    <div className="pb-12">
      {/* Editorial Hero */}
      <div className="relative overflow-hidden border-b border-border/50">
        {album.cover_path && (
          <div
            className="absolute inset-0 bg-cover bg-center opacity-10 blur-3xl scale-110 pointer-events-none"
            style={{ backgroundImage: `url(${album.cover_path})` }}
          />
        )}
        <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-8 py-5 sm:py-8">
          <button onClick={goBack} className="flex items-center gap-1.5 min-h-[38px] text-xs text-secondary hover:text-primary mb-3 sm:mb-5">
            <ArrowLeft className="w-4 h-4" /> {t('common.back', 'Volver')}
          </button>

          <div className="flex flex-col md:flex-row gap-5 sm:gap-8 items-start">
            <div className="w-44 h-44 sm:w-56 sm:h-56 shrink-0 shadow-2xl rounded-md overflow-hidden mx-auto md:mx-0">
              <Artwork src={album.cover_path} alt={album.title} rounded="rounded-md" />
            </div>

            <div className="flex-1 min-w-0 w-full space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <FormatBadge label={album.format_summary} isDsd={album.is_dsd} isHires={album.is_hires} />
                {album.dynamic_range != null && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border ${
                      album.dynamic_range >= 10
                        ? 'bg-lossless/15 text-lossless border-lossless/30'
                        : album.dynamic_range >= 7
                        ? 'bg-highq/15 text-highq border-highq/30'
                        : 'bg-lowq/15 text-lowq border-lowq/30'
                    }`}
                    title="Rango Dinámico (DR14 estimado)"
                  >
                    DR{Math.round(album.dynamic_range)}
                  </span>
                )}
                {album.year && <span className="text-xs text-secondary">{album.year}</span>}
                {album.label && (
                  <button
                    onClick={() => navigate({ view: 'label', name: album.label! })}
                    className="text-xs text-accent hover:underline"
                    title={t('album.labelTooltip', 'Ver todos los álbumes y artistas de este sello')}
                  >
                    · {album.label}
                  </button>
                )}
                {album.catalog_number && <span className="text-[11px] font-mono text-secondary">({album.catalog_number})</span>}
                {album.country && <span className="text-xs text-secondary">· {album.country}</span>}
                {album.recording_studio && <span className="text-xs text-secondary">· {t('album.studio', 'Estudio')}: {album.recording_studio}</span>}
                {versions.length > 1 && (
                  <button
                    onClick={() => setTab('versions')}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-accent/15 border border-accent/35 text-[10px] font-semibold text-accent hover:bg-accent/25 transition"
                  >
                    <Layers className="w-3 h-3" /> {versions.length} {t('album.versions', 'Versiones')}
                  </button>
                )}
              </div>
              {(genreList.length > 0 || moodList.length > 0) && (
                <div className="flex flex-wrap gap-1.5">
                  {genreList.map((g) => (
                    <button
                      key={`g-${g}`}
                      onClick={() => {
                        setFocus({ genre: g, sort: 'recent' });
                        navigate({ view: 'albums' });
                      }}
                      className="px-2.5 py-0.5 rounded-full bg-card/80 border border-border/60 hover:border-accent text-[11px] text-primary/90 hover:text-accent transition"
                    >
                      {g}
                    </button>
                  ))}
                  {moodList.map((m) => (
                    <button
                      key={`m-${m}`}
                      onClick={() => {
                        setFocus({ mood: m, sort: 'recent' });
                        navigate({ view: 'albums' });
                      }}
                      className="px-2.5 py-0.5 rounded-full bg-accent/10 border border-accent/25 hover:border-accent text-[11px] text-accent transition"
                    >
                      {m}
                    </button>
                  ))}
                </div>
              )}

              <h1 className="font-editorial text-3xl sm:text-4xl md:text-5xl font-semibold leading-tight break-words">{album.title}</h1>

              <button
                onClick={() => album.artist_id && navigate({ view: 'artist', id: album.artist_id })}
                className="text-lg text-accent hover:underline font-medium"
              >
                {album.album_artist}
              </button>

              <div className="text-xs text-secondary">
                {album.track_count} tracks
                {isMultiDisc ? ` · ${discGroups.length} ${t('album.discs', 'discos')}` : ''} · {Math.round((album.total_duration_sec || 0) / 60)} min
              </div>

              {/* Action buttons (1 primary, ghost secondary) */}
              <div className="flex flex-wrap items-center gap-1.5 pt-2">
                <button
                  onClick={() => playAlbumTracks(trackIds, 0)}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold transition mr-1"
                >
                  <Play className="w-3.5 h-3.5 fill-current" /> {t('common.play', 'Reproducir')}
                </button>
                <button
                  onClick={() => zoneControl('enqueue_end', { trackIds })}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-transparent hover:bg-white/[0.06] text-xs text-secondary hover:text-primary transition"
                >
                  <ListPlus className="w-3.5 h-3.5" /> {t('album.enqueue', 'A la cola')}
                </button>
                <button
                  onClick={() => {
                    zoneControl('radio', { enabled: true });
                    playAlbumTracks([trackIds[0]], 0);
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-transparent hover:bg-white/[0.06] text-xs text-secondary hover:text-primary transition"
                >
                  <Radio className="w-3.5 h-3.5" /> {t('album.radio', 'Radio')}
                </button>
                <button
                  onClick={handleToggleFav}
                  aria-label={t('album.favorite', 'Favorito')}
                  aria-pressed={Boolean(album.is_favorite)}
                  className="p-2 rounded-full bg-transparent hover:bg-white/[0.06] transition"
                  title={t('album.favorite', 'Favorito')}
                >
                  <Heart className={`w-4 h-4 ${album.is_favorite ? 'text-lowq fill-lowq' : 'text-secondary hover:text-primary'}`} />
                </button>
                <button
                  onClick={async () => {
                    try {
                      const res = await apiPost('/api/listen-later/toggle', { albumId: album.id });
                      setInListenLater(Boolean(res?.inListenLater));
                      showToast(res?.inListenLater ? 'Agregado a Escuchar después' : 'Quitado de Escuchar después', 'success');
                    } catch (err: any) {
                      showToast(err?.message || 'No se pudo actualizar Escuchar después', 'error');
                    }
                  }}
                  aria-label="Escuchar después"
                  aria-pressed={inListenLater}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-full text-xs transition ${
                    inListenLater
                      ? 'bg-accent/15 text-accent border border-accent/40'
                      : 'bg-transparent hover:bg-white/[0.06] text-secondary hover:text-primary'
                  }`}
                  title="Escuchar después (disponible en Smart Playlists)"
                >
                  <Bookmark className={`w-3.5 h-3.5 ${inListenLater ? 'fill-current' : ''}`} />
                  {inListenLater ? t('common.saved', 'Guardado') : t('album.listenLater', 'Escuchar después')}
                </button>
                {booklets.length > 0 && (
                  <button
                    onClick={() => setActiveBookletUrl(booklets[0].url)}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-transparent hover:bg-white/[0.06] text-xs text-accent transition"
                    title={t('album.bookletPdf', 'Booklet PDF')}
                  >
                    <FileText className="w-3.5 h-3.5" /> {t('album.bookletPdf', 'Booklet PDF')}
                  </button>
                )}
                <button
                  onClick={handleEnrich}
                  disabled={busyEnrich}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-transparent hover:bg-white/[0.06] text-xs text-secondary hover:text-primary transition"
                >
                  <Sparkles className="w-3.5 h-3.5 text-lossless" />
                  {busyEnrich ? t('album.enriching', 'Enriqueciendo...') : t('album.fetchCredits', 'Traer créditos')}
                </button>
                <button
                  onClick={async () => {
                    if (dlProgress) return;
                    setDlProgress(`0/${tracks.length}`);
                    try {
                      await downloadAlbum(album, tracks, mobileQuality, (done, total) => setDlProgress(`${done}/${total}`));
                      setDlProgress(t('album.downloaded', 'Descargado ✓'));
                      setTimeout(() => setDlProgress(null), 2500);
                    } catch {
                      setDlProgress(t('common.error', 'Error'));
                      setTimeout(() => setDlProgress(null), 2500);
                    }
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-transparent hover:bg-white/[0.06] text-xs text-secondary hover:text-primary transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  {dlProgress || t('album.download', 'Descargar')}
                </button>
                <button
                  onClick={async () => {
                    if (diskSaveStatus) return;
                    setDiskSaveStatus(t('album.saving', 'Guardando...'));
                    try {
                      const res = await apiPost('/api/downloads/save-to-disk', { trackIds, quality: mobileQuality });
                      setDiskSaveStatus(`${t('album.savedToDisk', 'En disco')} (${res.savedCount}) ✓`);
                      setTimeout(() => setDiskSaveStatus(null), 3000);
                    } catch {
                      setDiskSaveStatus(t('common.error', 'Error'));
                      setTimeout(() => setDiskSaveStatus(null), 2500);
                    }
                  }}
                  title={t('album.saveDiskTooltip', 'Guardar copia en la carpeta de descargas configurada en disco')}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-transparent hover:bg-white/[0.06] text-xs text-secondary hover:text-primary transition"
                >
                  <FolderDown className="w-3.5 h-3.5" />
                  {diskSaveStatus || t('album.saveToDisk', 'Guardar en disco')}
                </button>
                <button
                  onClick={() => setEditingAlbum(!editingAlbum)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-transparent hover:bg-white/[0.06] text-xs text-secondary hover:text-primary transition"
                >
                  <Edit3 className="w-3.5 h-3.5" /> {t('album.edit', 'Editar')}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 sm:px-8 pt-5 sm:pt-6 space-y-6 sm:space-y-8 min-w-0">
        {editingAlbum && (
          <div className="bg-card border border-accent/40 rounded-2xl p-5 space-y-3 text-xs">
            <div className="font-semibold text-sm">{t('album.editTitle', 'Editar metadata del álbum')}</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="space-y-1">
                <span className="text-secondary">{t('album.titleField', 'Título')}</span>
                <input value={albumForm.title} onChange={(e) => setAlbumForm({ ...albumForm, title: e.target.value })} className="w-full bg-panel border border-border rounded-lg px-2.5 py-1.5" />
              </label>
              <label className="space-y-1">
                <span className="text-secondary">{t('album.year', 'Año')}</span>
                <input value={albumForm.year} onChange={(e) => setAlbumForm({ ...albumForm, year: e.target.value })} className="w-full bg-panel border border-border rounded-lg px-2.5 py-1.5 font-mono" />
              </label>
              <label className="space-y-1">
                <span className="text-secondary">{t('album.labelField', 'Sello')}</span>
                <input value={albumForm.label} onChange={(e) => setAlbumForm({ ...albumForm, label: e.target.value })} className="w-full bg-panel border border-border rounded-lg px-2.5 py-1.5" />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="space-y-1">
                <span className="text-secondary">Estudio de grabación</span>
                <input value={albumForm.recording_studio} onChange={(e) => setAlbumForm({ ...albumForm, recording_studio: e.target.value })} className="w-full bg-panel border border-border rounded-lg px-2.5 py-1.5" />
              </label>
              <label className="space-y-1">
                <span className="text-secondary">País</span>
                <input value={albumForm.country} onChange={(e) => setAlbumForm({ ...albumForm, country: e.target.value })} className="w-full bg-panel border border-border rounded-lg px-2.5 py-1.5" />
              </label>
              <label className="space-y-1">
                <span className="text-secondary">URL / ruta de carátula</span>
                <input value={albumForm.cover_path} onChange={(e) => setAlbumForm({ ...albumForm, cover_path: e.target.value })} className="w-full bg-panel border border-border rounded-lg px-2.5 py-1.5 font-mono" />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-secondary">{t('album.genresComma', 'Géneros (separados por coma)')}</span>
              <input value={albumForm.genres} onChange={(e) => setAlbumForm({ ...albumForm, genres: e.target.value })} className="w-full bg-panel border border-border rounded-lg px-2.5 py-1.5" />
            </label>
            <label className="block space-y-1">
              <span className="text-secondary">{t('album.editorialReview', 'Reseña editorial')}</span>
              <textarea value={albumForm.review_es} onChange={(e) => setAlbumForm({ ...albumForm, review_es: e.target.value })} rows={4} className="w-full bg-panel border border-border rounded-lg px-2.5 py-1.5" />
            </label>
            <div className="flex justify-end gap-2">
              <button onClick={() => setEditingAlbum(false)} className="px-3 py-1.5 text-secondary">{t('common.cancel', 'Cancelar')}</button>
              <button
                onClick={async () => {
                  await apiPatch(`/api/albums/${album.id}`, {
                    title: albumForm.title,
                    year: albumForm.year ? Number(albumForm.year) : null,
                    label: albumForm.label,
                    genres: albumForm.genres,
                    review_es: albumForm.review_es,
                    recording_studio: albumForm.recording_studio,
                    country: albumForm.country,
                    cover_path: albumForm.cover_path,
                    review_source: 'Manual',
                  });
                  setEditingAlbum(false);
                  load();
                }}
                className="px-4 py-1.5 rounded-full bg-accent text-white font-semibold"
              >
                {t('album.saveAlbum', 'Guardar álbum')}
              </button>
            </div>
          </div>
        )}

        {/* Editorial Review Box */}
        <div className="bg-card/60 border border-border/50 rounded-2xl p-6">
          {(() => {
            let i18nMap: Record<string, string> = {};
            try {
              const p = JSON.parse(album.review_i18n_json || '{}');
              if (p && typeof p === 'object') i18nMap = p;
            } catch {
              // ignore
            }
            const displayReview =
              i18nMap[lang] ||
              (lang === 'en' ? album.review_en || album.review_es : album.review_es || album.review_en) ||
              null;
            return displayReview ? (
            <div className="space-y-2">
              <div className="text-[11px] uppercase tracking-wider text-secondary font-semibold">
                {t('album.editorialReview', 'Reseña editorial')} · {album.review_source || 'Editorial'}
              </div>
              <p className="text-sm leading-7 text-primary/90 whitespace-pre-line">{displayReview}</p>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs font-semibold">{t('album.noReviewTitle', 'Sin reseña editorial todavía')}</div>
                <div className="text-xs text-secondary">
                  {t('album.noReviewDesc', 'Podés buscarla en Wikipedia o generarla en tu idioma con Ollama / FreeLLMAPI local ($0).')}
                </div>
              </div>
              <button
                onClick={handleGenerateReview}
                disabled={busyReview}
                className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-accent/15 hover:bg-accent/25 text-accent text-xs font-semibold"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {busyReview ? t('album.generating', 'Generando reseña...') : t('album.generateAiReview', 'Generar reseña editorial')}
              </button>
            </div>
          );
          })()}
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-6 border-b border-border overflow-x-auto">
          <button
            onClick={() => setTab('tracks')}
            className={`pb-3 text-sm font-semibold border-b-2 transition whitespace-nowrap ${
              tab === 'tracks' ? 'border-accent text-primary' : 'border-transparent text-secondary hover:text-primary'
            }`}
          >
            Tracks ({tracks.length})
          </button>
          {versions.length > 1 && (
            <button
              onClick={() => setTab('versions')}
              className={`pb-3 text-sm font-semibold border-b-2 transition flex items-center gap-1.5 whitespace-nowrap ${
                tab === 'versions' ? 'border-accent text-primary' : 'border-transparent text-secondary hover:text-primary'
              }`}
            >
              <Layers className="w-4 h-4" /> {t('album.versions', 'Versiones')} ({versions.length})
            </button>
          )}
          <button
            onClick={() => setTab('credits')}
            className={`pb-3 text-sm font-semibold border-b-2 transition flex items-center gap-1.5 whitespace-nowrap ${
              tab === 'credits' ? 'border-accent text-primary' : 'border-transparent text-secondary hover:text-primary'
            }`}
          >
            <Users className="w-4 h-4" /> {t('album.credits', 'Créditos')} ({totalCredits})
          </button>
        </div>

        {tab === 'tracks' ? (
          <div className="space-y-4">
            {isMultiDisc && (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-card/50 border border-border/50 rounded-xl px-3.5 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-accent/15 text-accent text-[11px] font-semibold">
                    <Disc3 className="w-3.5 h-3.5" />
                    {discGroups.length >= 3 ? `${t('album.boxSet', 'Box Set')} · ` : ''}
                    {discGroups.length} {t('album.discs', 'discos')}
                  </span>
                  {discGroups.length >= 3 && (
                    <div className="flex flex-wrap items-center gap-1">
                      {discGroups.map((g) => (
                        <button
                          key={`jump-${g.disc}`}
                          onClick={() => {
                            setCollapsedDiscs((prev) => ({ ...prev, [g.disc]: false }));
                            const el = document.getElementById(`album-disc-${g.disc}`);
                            el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                          }}
                          className="px-2 py-0.5 rounded-md bg-panel hover:bg-white/[0.08] border border-border/50 text-[11px] font-mono text-secondary hover:text-primary transition"
                        >
                          {t('album.disc', 'Disco')} {g.disc}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  onClick={toggleAllDiscs}
                  className="text-xs text-secondary hover:text-primary px-2.5 py-1 rounded-lg hover:bg-white/[0.06] transition"
                >
                  {allDiscsCollapsed ? t('album.expandAll', 'Expandir todo') : t('album.collapseAll', 'Colapsar todo')}
                </button>
              </div>
            )}

            {discGroups.map((group) => {
              const isCollapsed = isMultiDisc && Boolean(collapsedDiscs[group.disc]);
              return (
                <div
                  key={`disc-${group.disc}`}
                  id={`album-disc-${group.disc}`}
                  className={isMultiDisc ? 'bg-card/30 border border-border/40 rounded-xl overflow-hidden' : ''}
                >
                  {isMultiDisc && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-card/60 border-b border-border/30">
                      <button
                        type="button"
                        aria-expanded={!isCollapsed}
                        onClick={() =>
                          setCollapsedDiscs((prev) => ({ ...prev, [group.disc]: !prev[group.disc] }))
                        }
                        className="flex items-center gap-2 text-left min-w-0 flex-1 group"
                      >
                        {isCollapsed ? (
                          <ChevronRight className="w-4 h-4 text-secondary group-hover:text-primary shrink-0" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-secondary group-hover:text-primary shrink-0" />
                        )}
                        <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                          {t('album.disc', 'Disco')} {group.disc}
                        </span>
                        <span className="text-xs text-secondary">
                          · {group.items.length} tracks · {Math.round(group.durationSec / 60)} min
                        </span>
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => playAlbumTracks(group.trackIds, 0)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-accent/15 hover:bg-accent text-accent hover:text-white text-[11px] font-semibold transition"
                          title={t('album.playDisc', 'Reproducir disco')}
                        >
                          <Play className="w-3 h-3 fill-current" /> {t('album.playDisc', 'Reproducir disco')}
                        </button>
                        <button
                          onClick={() => zoneControl('enqueue_end', { trackIds: group.trackIds })}
                          className="p-1.5 rounded-full text-secondary hover:text-primary hover:bg-white/[0.06] transition"
                          title={t('album.enqueue', 'A la cola')}
                          aria-label={t('album.enqueue', 'A la cola')}
                        >
                          <ListPlus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {!isCollapsed && (
                    <div className="divide-y divide-border/20">
                      {group.items.map(({ track: tr, globalIndex: idx }) => {
                        const tCreds = (trackCredits[tr.id] || []).slice(0, 4);
                        const isCurrent = activeZone?.currentTrack?.id === tr.id;
                        const isPlaying = isCurrent && Boolean(activeZone?.isPlaying);
                        return (
                          <div
                            key={tr.id}
                            onClick={() => (isCurrent ? zoneControl('toggle') : playAlbumTracks(trackIds, idx))}
                            className={`flex items-center gap-3 px-2.5 sm:px-3 py-2.5 min-h-[54px] cursor-pointer group transition ${
                              isCurrent ? 'bg-accent/10 rounded-lg' : 'hover:bg-white/[0.03]'
                            }`}
                          >
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isCurrent) zoneControl('toggle');
                                else playAlbumTracks(trackIds, idx);
                              }}
                              aria-label={isPlaying ? `Pausar ${tr.title}` : `Reproducir ${tr.title}`}
                              className={`w-8 h-8 rounded-full shrink-0 flex items-center justify-center transition active:scale-95 ${
                                isCurrent
                                  ? 'bg-accent text-white shadow'
                                  : 'bg-white/[0.05] text-secondary hover:bg-accent hover:text-white group-hover:text-primary'
                              }`}
                            >
                              {isPlaying ? (
                                <Pause className="w-3.5 h-3.5 fill-current" />
                              ) : (
                                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                              )}
                            </button>
                            <span className="w-5 text-right text-[11px] font-mono text-secondary/70 shrink-0">
                              {tr.track_number || idx + 1}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className={`text-sm font-medium truncate ${isCurrent ? 'text-accent font-semibold' : ''}`}>
                                {tr.title}
                              </div>
                              {tr.artist_name && tr.artist_name !== album.album_artist && (
                                <div className="text-xs text-secondary truncate">{tr.artist_name}</div>
                              )}
                              {tCreds.length > 0 && (
                                <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-[10px] text-secondary mt-0.5">
                                  {tCreds.map((cr, ci) => (
                                    <button
                                      key={`${cr.person_name}-${ci}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        navigate({ view: 'credit', name: cr.person_name });
                                      }}
                                      className="hover:text-accent hover:underline"
                                    >
                                      {cr.person_name} ({cr.role_name})
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                            {typeof tr.lufs === 'number' && (
                              <span className="hidden sm:inline text-[10px] font-mono text-secondary">{tr.lufs.toFixed(1)} LUFS</span>
                            )}
                            <span className="hidden md:inline text-[10px] font-mono text-secondary">
                              {tr.codec} {tr.sample_rate ? `${(tr.sample_rate / 1000).toFixed(1)}k` : ''}
                            </span>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setTrackDetailId(tr.id);
                              }}
                              title="Ver metadata, letra y recomendaciones"
                              className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-secondary hover:text-primary hover:bg-panel opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition shrink-0"
                            >
                              <Info className="w-4 h-4" />
                            </button>
                            <span className="text-xs font-mono text-secondary w-12 text-right">{formatTime(tr.duration_sec)}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : tab === 'versions' ? (
          <div className="space-y-4">
            <p className="text-xs text-secondary">
              {t('album.versionsHint', 'Compará rango dinámico (DR14), resolución y ediciones alternativas del mismo álbum en tu biblioteca.')}
            </p>
            <div className="space-y-3">
              {versions.map((ver) => (
                <div
                  key={ver.id}
                  className={`flex flex-col sm:flex-row sm:items-center gap-4 p-4 rounded-2xl border transition ${
                    ver.isCurrent
                      ? 'bg-accent/10 border-accent/40'
                      : 'bg-card/50 border-border/50 hover:border-border'
                  }`}
                >
                  <div className="w-16 h-16 shrink-0 rounded-lg overflow-hidden bg-card">
                    <Artwork src={ver.cover_path} alt={ver.title} rounded="rounded-lg" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold truncate">{ver.title}</span>
                      <span className="px-2 py-0.5 rounded-full bg-panel border border-border/60 text-[10px] font-medium text-primary/90">
                        {ver.editionLabel}
                      </span>
                      {ver.isCurrent && (
                        <span className="px-2 py-0.5 rounded-full bg-accent/20 text-accent text-[10px] font-semibold">
                          {t('album.currentEdition', 'Edición actual')}
                        </span>
                      )}
                      {ver.isBestDr && (
                        <span className="px-2 py-0.5 rounded-full bg-lossless/20 border border-lossless/40 text-lossless text-[10px] font-semibold">
                          {t('album.bestDr', 'Mejor DR14')}
                        </span>
                      )}
                      {ver.isHighestRes && (
                        <span className="px-2 py-0.5 rounded-full bg-highq/20 border border-highq/40 text-highq text-[10px] font-semibold">
                          {t('album.highestRes', 'Mayor resolución')}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-secondary">
                      <FormatBadge label={ver.format_summary} isDsd={ver.is_dsd} isHires={ver.is_hires} />
                      {ver.avgDr != null && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border ${
                            ver.drTier === 'great'
                              ? 'bg-lossless/15 text-lossless border-lossless/30'
                              : ver.drTier === 'good'
                              ? 'bg-highq/15 text-highq border-highq/30'
                              : 'bg-lowq/15 text-lowq border-lowq/30'
                          }`}
                        >
                          DR{Math.round(ver.avgDr)}
                        </span>
                      )}
                      {ver.year && <span>{ver.year}</span>}
                      {ver.label && <span>· {ver.label}</span>}
                      {ver.catalog_number && <span className="font-mono text-[11px]">({ver.catalog_number})</span>}
                      <span>
                        · {ver.track_count} tracks
                        {ver.disc_count > 1 ? ` · ${ver.disc_count} ${t('album.discs', 'discos')}` : ''}
                        {' '}· {Math.round((ver.total_duration_sec || 0) / 60)} min
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => playVersionAlbum(ver.id)}
                      disabled={playingVersionId === ver.id}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-accent hover:bg-accent-hover disabled:opacity-60 text-white text-xs font-semibold transition"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" /> {t('common.play', 'Reproducir')}
                    </button>
                    {!ver.isCurrent && (
                      <button
                        onClick={() => navigate({ view: 'album', id: ver.id })}
                        className="px-3 py-1.5 rounded-full bg-panel hover:bg-white/[0.08] border border-border/60 text-xs text-primary transition"
                      >
                        {t('album.openEdition', 'Ver edición')}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input
                value={creditSearch}
                onChange={(e) => setCreditSearch(e.target.value)}
                placeholder={t('album.filterCredits', 'Filtrar créditos por nombre o rol...')}
                className="bg-panel border border-border rounded-lg px-3 py-1.5 text-xs min-w-[240px]"
              />
              <button
                onClick={() => setAddingCredit(!addingCredit)}
                className="px-3.5 py-1.5 rounded-full bg-accent/15 text-accent hover:bg-accent/25 text-xs font-semibold"
              >
                {addingCredit ? t('common.cancel', 'Cancelar') : t('album.addCredit', '+ Agregar crédito')}
              </button>
            </div>

            {addingCredit && (
              <div className="bg-card border border-accent/40 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
                <input
                  value={creditForm.person_name}
                  onChange={(e) => setCreditForm({ ...creditForm, person_name: e.target.value })}
                  placeholder="Nombre (ej: Alan Parsons)"
                  className="bg-panel border border-border rounded-lg px-2.5 py-1.5"
                />
                <input
                  value={creditForm.role_name}
                  onChange={(e) => setCreditForm({ ...creditForm, role_name: e.target.value })}
                  placeholder="Rol (ej: Engineer)"
                  className="bg-panel border border-border rounded-lg px-2.5 py-1.5"
                />
                <select
                  value={creditForm.role_category}
                  onChange={(e) => setCreditForm({ ...creditForm, role_category: e.target.value })}
                  className="bg-panel border border-border rounded-lg px-2.5 py-1.5"
                >
                  <option value="Production">Production</option>
                  <option value="Composer">Composer</option>
                  <option value="Performer">Performer</option>
                  <option value="Conductor">Conductor</option>
                  <option value="Ensemble">Ensemble</option>
                </select>
                <button
                  onClick={async () => {
                    if (!creditForm.person_name.trim() || !creditForm.role_name.trim()) return;
                    await apiPost(`/api/albums/${album.id}/credits`, creditForm);
                    setCreditForm({ person_name: '', role_name: '', role_category: 'Production' });
                    setAddingCredit(false);
                    load();
                  }}
                  className="px-4 py-1.5 rounded-lg bg-accent text-white font-semibold"
                >
                  Guardar
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {CREDIT_CATEGORIES.map(({ key, label }) => {
                const q = creditSearch.trim().toLowerCase();
                const items = (creditsByCategory[key] || []).filter(
                  (cr) =>
                    !q ||
                    String(cr.person_name || '').toLowerCase().includes(q) ||
                    String(cr.role_name || '').toLowerCase().includes(q)
                );
                if (items.length === 0) return null;
                return (
                  <div key={key} className="bg-card/60 border border-border/50 rounded-2xl p-5 space-y-3">
                    <h3 className="text-xs uppercase tracking-wider text-accent font-semibold">{label}</h3>
                    <div className="space-y-2">
                      {items.map((cr, idx) => (
                        <div key={idx} className="flex items-center justify-between gap-2 text-xs">
                          <button
                            onClick={() => navigate({ view: 'credit', name: cr.person_name })}
                            className="font-medium text-primary hover:text-accent hover:underline text-left"
                          >
                            {cr.person_name}
                          </button>
                          <span className="text-secondary text-[11px]">{cr.role_name}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
              {totalCredits === 0 && (
                <div className="text-sm text-secondary col-span-2">
                  No hay créditos cargados aún. Usá &ldquo;Traer créditos &amp; bio&rdquo; para consultar MusicBrainz.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Personal Notes & Links */}
        <section className="bg-card/50 border border-border/50 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs uppercase tracking-wider text-secondary font-semibold">
              {t('album.personalNotesTitle', 'Mis notas y enlaces')}
            </div>
            <button
              disabled={savingNotes}
              onClick={async () => {
                setSavingNotes(true);
                try {
                  const links = personalLinksText
                    .split('\n')
                    .map((l) => l.trim())
                    .filter(Boolean);
                  await apiPatch(`/api/albums/${album.id}`, {
                    personal_notes: personalNotes,
                    personal_links: links,
                  });
                  showToast(t('album.notesSaved', 'Notas guardadas'), 'success');
                  load();
                } catch (err: any) {
                  showToast(err?.message || t('common.error', 'Error'), 'error');
                } finally {
                  setSavingNotes(false);
                }
              }}
              className="px-3.5 py-1.5 rounded-full bg-accent hover:bg-accent-hover disabled:opacity-50 text-white text-xs font-semibold transition"
            >
              {savingNotes ? t('album.saving', 'Guardando...') : t('album.saveNotes', 'Guardar notas')}
            </button>
          </div>
          <textarea
            value={personalNotes}
            onChange={(e) => setPersonalNotes(e.target.value)}
            rows={2}
            placeholder="Escribí tus notas personales, edición del vinilo/CD, sensaciones de escucha..."
            className="w-full bg-panel border border-border rounded-xl px-3 py-2 text-xs text-primary outline-none focus:border-accent"
          />
          <textarea
            value={personalLinksText}
            onChange={(e) => setPersonalLinksText(e.target.value)}
            rows={2}
            placeholder="Enlaces personales (uno por línea, ej: Discogs, Wikipedia, reseña)..."
            className="w-full bg-panel border border-border rounded-xl px-3 py-2 text-xs font-mono text-primary outline-none focus:border-accent"
          />
        </section>

        {/* Similar albums */}
        {similar.length > 0 && (
          <section className="space-y-4 pt-4">
            <h2 className="font-editorial text-2xl font-semibold">Álbumes relacionados</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4">
              {similar.map((a) => (
                <button key={a.id} onClick={() => navigate({ view: 'album', id: a.id })} className="text-left group space-y-1.5">
                  <div className="aspect-square rounded-lg overflow-hidden bg-card">
                    <Artwork src={a.cover_path} alt={a.title} />
                  </div>
                  <div className="text-xs font-semibold truncate group-hover:text-accent">{a.title}</div>
                  <div className="text-[11px] text-secondary truncate">{a.album_artist}</div>
                  {a.reason && <div className="text-[10px] text-accent truncate">{a.reason}</div>}
                </button>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* PDF Booklet Viewer Modal */}
      {activeBookletUrl && (
        <div
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex flex-col p-3 sm:p-6 pb-24"
          onClick={() => setActiveBookletUrl(null)}
        >
          <div
            className="flex-1 bg-panel border border-border rounded-2xl overflow-hidden flex flex-col max-w-6xl w-full mx-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-border/60 bg-card">
              <div className="flex items-center gap-2 text-xs font-semibold truncate">
                <FileText className="w-4 h-4 text-accent shrink-0" />
                <span className="truncate">{album.title} — Booklet</span>
              </div>
              <div className="flex items-center gap-2">
                {booklets.length > 1 && (
                  <select
                    value={activeBookletUrl}
                    onChange={(e) => setActiveBookletUrl(e.target.value)}
                    className="bg-panel border border-border rounded-lg px-2 py-1 text-xs"
                  >
                    {booklets.map((b) => (
                      <option key={b.url} value={b.url}>{b.name}</option>
                    ))}
                  </select>
                )}
                <button
                  onClick={() => setActiveBookletUrl(null)}
                  className="p-1.5 rounded-lg hover:bg-panel text-secondary hover:text-primary"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <iframe src={activeBookletUrl} className="w-full flex-1 bg-white" title="PDF Booklet" />
          </div>
        </div>
      )}
    </div>
  );
};
