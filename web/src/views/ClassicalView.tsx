import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Disc3,
  ListPlus,
  Play,
  ScrollText,
  Search,
  Settings,
  Users,
} from 'lucide-react';
import { apiGet } from '../api';
import { useSonoraStore } from '../store';
import { formatTime } from '../types';
import { Artwork, FormatBadge } from '../components/Artwork';
import { useI18n } from '../i18n/useI18n';

interface ComposerSummary {
  name: string;
  workCount: number;
  recordingCount: number;
  trackCount: number;
  imagePath: string | null;
  sampleCovers: string[];
}

interface MovementItem {
  id: number;
  title: string;
  movementTitle: string;
  movementOrder: number;
  disc_number: number;
  track_number: number;
  duration_sec: number;
  codec: string | null;
  sample_rate: number;
  bit_depth: number;
}

interface PerformanceItem {
  albumId: number;
  albumTitle: string;
  albumArtist: string | null;
  year: number | null;
  label: string | null;
  coverPath: string | null;
  formatSummary: string | null;
  isHires: number;
  isDsd: number;
  dynamicRange: number | null;
  conductors: string[];
  ensembles: string[];
  performers: string[];
  totalDurationSec: number;
  movements: MovementItem[];
}

interface WorkItem {
  workKey: string;
  workTitle: string;
  catalogNumber: string | null;
  performanceCount: number;
  movementCount: number;
  performances: PerformanceItem[];
}

interface ComposerWorksPayload {
  composer: {
    name: string;
    imagePath: string | null;
    bio: string | null;
    totalWorks: number;
    totalPerformances: number;
    totalTracks: number;
  };
  works: WorkItem[];
}

export const ClassicalView: React.FC<{ initialComposer?: string }> = ({ initialComposer }) => {
  const { navigate, playAlbumTracks, zoneControl, metadataVersion } = useSonoraStore();
  const { t } = useI18n();

  const [selectedComposer, setSelectedComposer] = useState<string | null>(initialComposer || null);
  const [composers, setComposers] = useState<ComposerSummary[]>([]);
  const [composerQuery, setComposerQuery] = useState('');
  const [loadingComposers, setLoadingComposers] = useState(true);
  const [composerDetail, setComposerDetail] = useState<ComposerWorksPayload | null>(null);
  const [loadingWorks, setLoadingWorks] = useState(false);
  const [workQuery, setWorkQuery] = useState('');
  const [expandedWorks, setExpandedWorks] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedComposer(initialComposer || null);
  }, [initialComposer]);

  useEffect(() => {
    if (selectedComposer) return;
    setLoadingComposers(true);
    setError(null);
    const qs = composerQuery.trim() ? `?q=${encodeURIComponent(composerQuery.trim())}` : '';
    apiGet<{ composers: ComposerSummary[] }>(`/api/classical/composers${qs}`)
      .then((d) => setComposers(Array.isArray(d?.composers) ? d.composers : []))
      .catch((err: any) => setError(err?.message || t('common.error', 'Error')))
      .finally(() => setLoadingComposers(false));
  }, [selectedComposer, composerQuery, metadataVersion]);

  useEffect(() => {
    if (!selectedComposer) {
      setComposerDetail(null);
      return;
    }
    setLoadingWorks(true);
    setError(null);
    setWorkQuery('');
    apiGet<ComposerWorksPayload>(`/api/classical/composers/${encodeURIComponent(selectedComposer)}/works`)
      .then((d) => {
        setComposerDetail(d);
        // Auto-expand the first 2 works so the user immediately sees performances & movements
        const initExpanded: Record<string, boolean> = {};
        (d?.works || []).slice(0, 2).forEach((w) => {
          initExpanded[w.workKey] = true;
        });
        setExpandedWorks(initExpanded);
      })
      .catch((err: any) => setError(err?.message || t('common.error', 'Error')))
      .finally(() => setLoadingWorks(false));
  }, [selectedComposer, metadataVersion]);

  const filteredWorks = useMemo(() => {
    const list = composerDetail?.works || [];
    const q = workQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (w) =>
        w.workTitle.toLowerCase().includes(q) ||
        (w.catalogNumber && w.catalogNumber.toLowerCase().includes(q)) ||
        w.performances.some(
          (p) =>
            p.albumTitle.toLowerCase().includes(q) ||
            p.conductors.some((c) => c.toLowerCase().includes(q)) ||
            p.ensembles.some((e) => e.toLowerCase().includes(q))
        )
    );
  }, [composerDetail?.works, workQuery]);

  // Level 2: Composer -> Works -> Performances & Movements
  if (selectedComposer) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 pb-14 space-y-6">
        <button
          onClick={() => {
            setSelectedComposer(null);
            navigate({ view: 'classical' });
          }}
          className="inline-flex items-center gap-1.5 text-xs text-secondary hover:text-primary transition"
        >
          <ArrowLeft className="w-4 h-4" /> {t('classical.composers', 'Compositores')}
        </button>

        {error && (
          <div role="alert" className="p-4 rounded-xl bg-lowq/10 border border-lowq/30 text-xs text-lowq">
            {error}
          </div>
        )}

        {loadingWorks || !composerDetail ? (
          <div role="status" aria-live="polite" className="text-sm text-secondary py-10">
            {t('common.loading', 'Cargando...')}
          </div>
        ) : (
          <>
            {/* Composer Hero */}
            <div className="flex flex-col sm:flex-row gap-5 items-start sm:items-center bg-card/50 border border-border/50 rounded-2xl p-5 sm:p-6">
              <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden bg-panel border border-border/60 shrink-0 flex items-center justify-center">
                {composerDetail.composer.imagePath ? (
                  <Artwork src={composerDetail.composer.imagePath} alt={composerDetail.composer.name} rounded="rounded-full" />
                ) : (
                  <ScrollText className="w-9 h-9 text-accent/80" />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <div className="text-[11px] uppercase tracking-wider text-accent font-semibold">
                  {t('classical.title', 'Música Clásica · Obras')}
                </div>
                <h1 className="font-editorial text-3xl sm:text-4xl font-semibold leading-tight break-words">
                  {composerDetail.composer.name}
                </h1>
                <div className="flex flex-wrap items-center gap-3 text-xs text-secondary">
                  <span>
                    <strong className="text-primary">{composerDetail.composer.totalWorks}</strong>{' '}
                    {t('classical.works', 'obras')}
                  </span>
                  <span>·</span>
                  <span>
                    <strong className="text-primary">{composerDetail.composer.totalPerformances}</strong>{' '}
                    {t('classical.recordings', 'grabaciones')}
                  </span>
                  <span>·</span>
                  <span>
                    <strong className="text-primary">{composerDetail.composer.totalTracks}</strong> tracks
                  </span>
                </div>
                {composerDetail.composer.bio && (
                  <p className="text-xs text-secondary leading-relaxed line-clamp-3 max-w-3xl">
                    {composerDetail.composer.bio}
                  </p>
                )}
              </div>
            </div>

            {/* Work search bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-4 h-4 text-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={workQuery}
                  onChange={(e) => setWorkQuery(e.target.value)}
                  placeholder={t('classical.searchWork', 'Filtrar por obra, catálogo (Op., BWV, K.) o director...')}
                  className="w-full bg-panel border border-border rounded-xl pl-9 pr-3 py-2 text-xs text-primary outline-none focus:border-accent"
                />
              </div>
              <div className="text-xs text-secondary">
                {filteredWorks.length} {t('classical.works', 'obras')}
              </div>
            </div>

            {/* Works Accordion List */}
            <div className="space-y-3">
              {filteredWorks.map((work) => {
                const isExpanded = Boolean(expandedWorks[work.workKey]);
                const firstPerfTrackIds = work.performances[0]?.movements.map((m) => m.id) || [];
                return (
                  <div
                    key={work.workKey}
                    className="bg-card/40 border border-border/50 rounded-2xl overflow-hidden"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 bg-card/60">
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() =>
                          setExpandedWorks((prev) => ({ ...prev, [work.workKey]: !prev[work.workKey] }))
                        }
                        className="flex items-center gap-2.5 text-left min-w-0 flex-1 group"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4 text-secondary group-hover:text-primary shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-secondary group-hover:text-primary shrink-0" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-editorial text-lg font-semibold text-primary group-hover:text-accent transition">
                              {work.workTitle}
                            </span>
                            {work.catalogNumber && (
                              <span className="px-2 py-0.5 rounded-full bg-accent/15 border border-accent/30 text-[10px] font-mono font-semibold text-accent">
                                {work.catalogNumber}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-secondary mt-0.5">
                            {work.performanceCount} {t('classical.performances', 'interpretaciones')} ·{' '}
                            {work.movementCount} {t('classical.movements', 'movimientos')}
                          </div>
                        </div>
                      </button>

                      {firstPerfTrackIds.length > 0 && (
                        <button
                          onClick={() => playAlbumTracks(firstPerfTrackIds, 0)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold transition shrink-0"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" /> {t('classical.playWork', 'Reproducir obra')}
                        </button>
                      )}
                    </div>

                    {isExpanded && (
                      <div className="divide-y divide-border/40">
                        {work.performances.map((perf) => {
                          const perfTrackIds = perf.movements.map((m) => m.id);
                          const creditsLine = [
                            perf.conductors.length > 0
                              ? `${t('classical.conductor', 'Dir.')}: ${perf.conductors.join(', ')}`
                              : null,
                            perf.ensembles.length > 0 ? perf.ensembles.join(', ') : null,
                            perf.performers.length > 0 ? perf.performers.slice(0, 3).join(', ') : null,
                          ]
                            .filter(Boolean)
                            .join(' · ');

                          return (
                            <div key={`${work.workKey}-${perf.albumId}`} className="p-4 space-y-3">
                              <div className="flex flex-col sm:flex-row sm:items-center gap-3.5">
                                <button
                                  onClick={() => navigate({ view: 'album', id: perf.albumId })}
                                  className="w-14 h-14 rounded-lg overflow-hidden bg-panel shrink-0"
                                >
                                  <Artwork src={perf.coverPath} alt={perf.albumTitle} rounded="rounded-lg" />
                                </button>
                                <div className="min-w-0 flex-1 space-y-1">
                                  <button
                                    onClick={() => navigate({ view: 'album', id: perf.albumId })}
                                    className="text-sm font-semibold text-primary hover:text-accent hover:underline text-left block truncate max-w-full"
                                  >
                                    {perf.albumTitle}
                                  </button>
                                  <div className="text-xs text-secondary truncate">
                                    {creditsLine || perf.albumArtist || ''}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-secondary">
                                    <FormatBadge
                                      label={perf.formatSummary}
                                      isDsd={perf.isDsd}
                                      isHires={perf.isHires}
                                    />
                                    {perf.dynamicRange != null && (
                                      <span
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border ${
                                          perf.dynamicRange >= 10
                                            ? 'bg-lossless/15 text-lossless border-lossless/30'
                                            : perf.dynamicRange >= 7
                                            ? 'bg-highq/15 text-highq border-highq/30'
                                            : 'bg-lowq/15 text-lowq border-lowq/30'
                                        }`}
                                      >
                                        DR{Math.round(perf.dynamicRange)}
                                      </span>
                                    )}
                                    {perf.year && <span>{perf.year}</span>}
                                    {perf.label && <span>· {perf.label}</span>}
                                    <span>· {formatTime(perf.totalDurationSec)}</span>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    onClick={() => playAlbumTracks(perfTrackIds, 0)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-accent/15 hover:bg-accent text-accent hover:text-white text-xs font-semibold transition"
                                  >
                                    <Play className="w-3 h-3 fill-current" />{' '}
                                    {t('classical.playPerformance', 'Reproducir')}
                                  </button>
                                  <button
                                    onClick={() => zoneControl('enqueue_end', { trackIds: perfTrackIds })}
                                    className="p-1.5 rounded-full text-secondary hover:text-primary hover:bg-white/[0.06] transition"
                                    title={t('album.enqueue', 'A la cola')}
                                    aria-label={t('album.enqueue', 'A la cola')}
                                  >
                                    <ListPlus className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>

                              {/* Movements list */}
                              <div className="pl-0 sm:pl-[4.35rem] divide-y divide-border/20">
                                {perf.movements.map((mov, mIdx) => (
                                  <button
                                    key={mov.id}
                                    onClick={() => playAlbumTracks(perfTrackIds, mIdx)}
                                    className="w-full flex items-center gap-3 py-2 px-2.5 rounded-lg hover:bg-white/[0.04] text-left group transition"
                                  >
                                    <span className="w-5 text-right text-[11px] font-mono text-secondary/70 shrink-0">
                                      {mIdx + 1}
                                    </span>
                                    <Play className="w-3 h-3 text-secondary group-hover:text-accent shrink-0" />
                                    <span className="text-xs sm:text-sm text-primary/90 group-hover:text-primary truncate flex-1">
                                      {mov.movementTitle}
                                    </span>
                                    <span className="text-[11px] font-mono text-secondary shrink-0">
                                      {formatTime(mov.duration_sec)}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    );
  }

  // Level 1: Composers Directory
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 pb-14 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-accent font-semibold">
            {t('classical.title', 'Música Clásica · Obras')}
          </div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold mt-1">
            {t('classical.composers', 'Compositores')}
          </h1>
          <p className="text-xs text-secondary mt-1">
            {t(
              'classical.subtitle',
              'Explorá tu biblioteca por Compositor → Obra → Movimientos e Interpretaciones.'
            )}
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={composerQuery}
            onChange={(e) => setComposerQuery(e.target.value)}
            placeholder={t('classical.searchComposer', 'Buscar compositor...')}
            className="w-full bg-panel border border-border rounded-xl pl-9 pr-3 py-2 text-xs text-primary outline-none focus:border-accent"
          />
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-xl bg-lowq/10 border border-lowq/30 text-xs text-lowq">
          {error}
        </div>
      )}

      {loadingComposers ? (
        <div role="status" aria-live="polite" className="text-sm text-secondary py-10">
          {t('common.loading', 'Cargando...')}
        </div>
      ) : composers.length === 0 ? (
        <div className="bg-card/50 border border-border/50 rounded-2xl p-8 text-center max-w-xl mx-auto space-y-3">
          <ScrollText className="w-10 h-10 text-accent/70 mx-auto" />
          <div className="text-base font-semibold">
            {t('classical.emptyTitle', 'No se encontraron compositores todavía')}
          </div>
          <p className="text-xs text-secondary leading-relaxed">
            {t(
              'classical.emptyDesc',
              'Agregá música clásica con tags de Composer/Work o corré Enrich batch / Deep enrich en Settings para importar compositores y créditos desde MusicBrainz.'
            )}
          </p>
          <button
            onClick={() => navigate({ view: 'settings' })}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold transition"
          >
            <Settings className="w-3.5 h-3.5" /> {t('classical.openSettings', 'Ir a Settings')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {composers.map((c) => (
            <button
              key={c.name}
              onClick={() => {
                setSelectedComposer(c.name);
                navigate({ view: 'classical', composer: c.name });
              }}
              className="flex items-center gap-4 p-4 rounded-2xl bg-card/50 hover:bg-card border border-border/50 hover:border-accent/40 text-left group transition"
            >
              <div className="w-16 h-16 rounded-full overflow-hidden bg-panel border border-border/60 shrink-0 flex items-center justify-center">
                {c.imagePath || c.sampleCovers[0] ? (
                  <Artwork
                    src={c.imagePath || c.sampleCovers[0]}
                    alt={c.name}
                    rounded="rounded-full"
                  />
                ) : (
                  <Users className="w-6 h-6 text-secondary" />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-sm font-semibold text-primary group-hover:text-accent truncate transition">
                  {c.name}
                </div>
                <div className="text-xs text-secondary flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>
                    {c.workCount} {t('classical.works', 'obras')}
                  </span>
                  <span>·</span>
                  <span>
                    {c.recordingCount} {t('classical.recordings', 'grabaciones')}
                  </span>
                </div>
                <div className="text-[11px] text-secondary/80 flex items-center gap-1">
                  <Disc3 className="w-3 h-3" /> {c.trackCount} tracks
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
