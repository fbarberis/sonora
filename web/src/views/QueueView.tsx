import React, { useState } from 'react';
import {
  Play,
  Pause,
  Radio,
  Trash2,
  ArrowUp,
  ArrowDown,
  X,
  Info,
  AlignLeft,
  Save,
  ThumbsUp,
  ThumbsDown,
  ChevronDown,
  ChevronRight,
  Sparkles,
  ListMusic,
} from 'lucide-react';
import { useSonoraStore } from '../store';
import { apiPost } from '../api';
import { formatTime } from '../types';
import { Artwork, FormatBadge } from '../components/Artwork';
import { requestPrompt } from '../components/PromptModal';
import { useI18n } from '../i18n/useI18n';
import { requestConfirm } from '../components/PromptModal';

export const QueueView: React.FC = () => {
  const { t } = useI18n();
  const {
    zones,
    activeZoneId,
    zoneControl,
    navigate,
    setTrackDetailId,
    setNowPlayingOpen,
  } = useSonoraStore();

  const zone = zones.find((z) => z.id === activeZoneId) || zones[0];
  const [showPlayed, setShowPlayed] = useState(true);
  const [toast, setToast] = useState('');

  if (!zone) {
    return <div className="p-8 text-sm text-secondary">No hay ninguna zona de audio activa.</div>;
  }

  const played = zone.queueIndex > 0 ? zone.queue.slice(0, zone.queueIndex) : [];
  const current = zone.queueIndex >= 0 ? zone.queue[zone.queueIndex] : zone.currentTrack;
  const upcoming = zone.queueIndex >= 0 ? zone.queue.slice(zone.queueIndex + 1) : [];

  const remainingSec = upcoming.reduce((acc, t) => acc + (t.duration_sec || 0), 0);
  const remainingMin = Math.round(remainingSec / 60);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  };

  const handleSavePlaylist = async () => {
    if (zone.queue.length === 0) return;
    const name = await requestPrompt({
      title: t('queue.saveQueueTitle', 'Guardar cola como Playlist'),
      placeholder: t('queue.saveQueuePlaceholder', 'Ej: Sesión de hoy'),
      confirmLabel: t('common.save', 'Guardar'),
    });
    if (!name) return;
    try {
      await apiPost('/api/playlists', {
        name,
        description: `Guardada desde Cola / Now Playing (${zone.queue.length} temas)`,
        trackIds: zone.queue.map((t) => t.id),
      });
      flash(`Playlist "${name}" guardada (${zone.queue.length} tracks)`);
    } catch {
      flash(t('queue.saveFailed', 'No se pudo guardar (¿ya existe una playlist con ese nombre?)'));
    }
  };

  const feedback = (trackId: number, liked: boolean) => {
    apiPost('/api/radio/feedback', { trackId, liked }).catch(() => {});
    flash(liked ? t('queue.radioMore', 'Radio ajustada: más temas como este') : t('queue.radioLess', 'Radio ajustada: menos temas como este'));
  };

  return (
    <div className="p-8 space-y-8 max-w-6xl mx-auto pb-16">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs uppercase tracking-[0.2em] text-accent font-semibold">{t('queue.headerEyebrow', 'Now Playing y Cola')}</div>
          <h1 className="font-editorial text-4xl font-semibold mt-0.5">{t('queue.activeListTitle', 'Lista de reproducción activa')}</h1>
          <div className="text-xs text-secondary mt-1">
            {t('queue.zoneLabel', 'Zona')}: <span className="text-primary font-medium">{zone.name}</span> · {zone.queue.length} {t('queue.tracksInQueue', 'tracks en cola')}
            {upcoming.length > 0 ? ` · ${upcoming.length} ${t('queue.queuedCount', 'encolados')} (~${remainingMin} ${t('queue.minLeft', 'min restantes')})` : ''}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => zoneControl('radio', { enabled: !zone.radioEnabled })}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold border transition ${
              zone.radioEnabled
                ? 'bg-accent/15 text-accent border-accent/40'
                : 'bg-card text-secondary border-border hover:text-primary'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            Sonora Radio: {zone.radioEnabled ? 'ON' : 'OFF'}
          </button>

          {zone.queue.length > 0 && (
            <>
              <button
                onClick={handleSavePlaylist}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-card hover:bg-elevated border border-border text-xs font-medium"
              >
                <Save className="w-3.5 h-3.5" /> {t('queue.saveAsPlaylist', 'Guardar como Playlist')}
              </button>
              <button
                onClick={async () => {
                  const ok = await requestConfirm({
                    title: t('queue.clearQueue', 'Limpiar cola'),
                    message: t('queue.clearConfirm', 'Se quitarán todas las pistas de la cola actual.'),
                    confirmLabel: t('queue.clearQueue', 'Limpiar cola'),
                    danger: true,
                  });
                  if (ok) zoneControl('clear_queue');
                }}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-card hover:bg-elevated border border-border text-xs text-secondary hover:text-lowq"
              >
                <Trash2 className="w-3.5 h-3.5" /> {t('queue.clearQueue', 'Limpiar cola')}
              </button>
            </>
          )}
        </div>
      </div>

      {toast && (
        <div className="bg-accent/15 border border-accent/40 text-accent text-xs font-medium px-4 py-2 rounded-xl">
          {toast}
        </div>
      )}

      {zone.queue.length === 0 && !current && (
        <div className="bg-card/50 border border-dashed border-border rounded-2xl p-12 text-center space-y-2">
          <ListMusic className="w-10 h-10 text-secondary mx-auto opacity-40" />
          <div className="text-sm font-medium">No hay temas en la cola</div>
          <div className="text-xs text-secondary">
            Iniciá un álbum, playlist o Daily Mix desde Home para ver la lista completa acá.
          </div>
        </div>
      )}

      {/* Section 1: Already Played */}
      {played.length > 0 && (
        <section className="space-y-2">
          <button
            onClick={() => setShowPlayed(!showPlayed)}
            className="flex items-center gap-2 text-xs uppercase tracking-wider text-secondary hover:text-primary font-semibold"
          >
            {showPlayed ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            Ya escuchadas ({played.length})
          </button>

          {showPlayed && (
            <div className="bg-card/40 border border-border/40 rounded-2xl divide-y divide-border/30 overflow-hidden">
              {played.map((t, idx) => (
                <div
                  key={`played-${t.id}-${idx}`}
                  className="flex items-center gap-3 px-4 py-2.5 opacity-65 hover:opacity-100 hover:bg-card transition group"
                >
                  <button
                    onClick={() => zoneControl('jump', { index: idx })}
                    className="w-6 text-xs font-mono text-secondary group-hover:hidden text-right"
                  >
                    {idx + 1}
                  </button>
                  <button
                    onClick={() => zoneControl('jump', { index: idx })}
                    className="hidden group-hover:flex w-6 justify-end text-accent"
                    title="Volver a reproducir"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                  </button>
                  <div className="w-10 h-10 shrink-0">
                    <Artwork src={t.cover_path} alt={t.title} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold truncate">{t.title}</div>
                    <div className="text-[11px] text-secondary truncate">
                      {t.artist_name} {t.album_title ? `· ${t.album_title}` : ''}
                    </div>
                  </div>
                  <FormatBadge label={t.format_summary} isDsd={t.is_dsd} isHires={t.is_hires} />
                  <button
                    onClick={() => setTrackDetailId(t.id)}
                    title="Metadata, letra y recomendaciones"
                    className="p-1.5 text-secondary hover:text-primary"
                  >
                    <Info className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[11px] font-mono text-secondary w-11 text-right">
                    {formatTime(t.duration_sec)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Section 2: Now Playing */}
      {current && (
        <section className="space-y-2">
          <div className="text-xs uppercase tracking-wider text-accent font-semibold">{t('queue.nowPlayingLabel', 'Sonando ahora')}</div>
          <div className="bg-card border border-accent/50 rounded-2xl p-5 flex flex-col sm:flex-row items-start sm:items-center gap-5 shadow-lg">
            <button
              onClick={() => setNowPlayingOpen(true)}
              className="w-24 h-24 shrink-0 rounded-xl overflow-hidden shadow-md hover:opacity-90 transition"
              title="Abrir letras / vista pantalla completa"
            >
              <Artwork src={current.cover_path} alt={current.title} rounded="rounded-xl" />
            </button>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <FormatBadge label={current.format_summary} isDsd={current.is_dsd} isHires={current.is_hires} />
                {zone.signalPath && (
                  <span
                    className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border border-border/60"
                    style={{ color: zone.signalPath.color }}
                  >
                    <Sparkles className="w-3 h-3" /> {zone.signalPath.label}
                  </span>
                )}
              </div>
              <h2 className="font-editorial text-3xl font-semibold leading-tight truncate">{current.title}</h2>
              <div className="text-sm text-secondary truncate">
                {current.artist_name}
                {current.album_id ? (
                  <>
                    {' · '}
                    <button
                      onClick={() => navigate({ view: 'album', id: current.album_id })}
                      className="text-accent hover:underline"
                    >
                      {current.album_title}
                    </button>
                  </>
                ) : null}
              </div>
              <div className="text-[11px] font-mono text-secondary">
                {formatTime(zone.positionSec)} / {formatTime(zone.durationSec || current.duration_sec)}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => feedback(current.id, true)}
                title="Me gusta para Radio"
                className="p-2 rounded-full bg-panel border border-border hover:border-highq text-secondary hover:text-highq"
              >
                <ThumbsUp className="w-4 h-4" />
              </button>
              <button
                onClick={() => feedback(current.id, false)}
                title="Menos como esto"
                className="p-2 rounded-full bg-panel border border-border hover:border-lowq text-secondary hover:text-lowq"
              >
                <ThumbsDown className="w-4 h-4" />
              </button>
              <button
                onClick={() => setNowPlayingOpen(true)}
                title="Letras sincronizadas"
                className="p-2 rounded-full bg-panel border border-border hover:border-accent text-secondary hover:text-primary"
              >
                <AlignLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setTrackDetailId(current.id)}
                title="Info del tema"
                className="p-2 rounded-full bg-panel border border-border hover:border-accent text-secondary hover:text-primary"
              >
                <Info className="w-4 h-4" />
              </button>
              <button
                onClick={() => zoneControl('toggle')}
                aria-label={zone.isPlaying ? t('common.pause', 'Pausar') : t('common.play', 'Reproducir')}
                className="w-11 h-11 rounded-full bg-accent hover:bg-accent-hover text-white flex items-center justify-center shadow"
              >
                {zone.isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Section 3: Upcoming / Enqueued */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="text-xs uppercase tracking-wider text-secondary font-semibold">
            {t('queue.upNext', 'A continuación')} ({upcoming.length})
          </div>
          {upcoming.length > 0 && (
            <div className="text-[11px] text-secondary font-mono">~{remainingMin} {t('queue.minLeft', 'min restantes')}</div>
          )}
        </div>

        {upcoming.length === 0 ? (
          <div className="bg-card/40 border border-dashed border-border rounded-2xl p-6 text-center text-xs text-secondary">
            {zone.radioEnabled
              ? 'No hay temas encolados manualmente. Cuando termine la canción actual, Sonora Radio elegirá la siguiente.'
              : 'No hay más temas en la cola.'}
          </div>
        ) : (
          <div className="bg-card/60 border border-border/50 rounded-2xl divide-y divide-border/30 overflow-hidden">
            {upcoming.map((t, offset) => {
              const realIdx = zone.queueIndex + 1 + offset;
              return (
                <div
                  key={`next-${t.id}-${realIdx}`}
                  className="flex items-center gap-3 px-4 py-2.5 hover:bg-card transition group"
                >
                  <span className="w-6 text-xs font-mono text-secondary group-hover:hidden text-right">
                    {offset + 1}
                  </span>
                  <button
                    onClick={() => zoneControl('jump', { index: realIdx })}
                    aria-label={`Play ${t.title}`}
                    className="hidden group-hover:flex w-6 h-6 items-center justify-end text-accent"
                    title="Reproducir ahora"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                  </button>
                  <button onClick={() => zoneControl('jump', { index: realIdx })} className="w-10 h-10 shrink-0">
                    <Artwork src={t.cover_path} alt={t.title} />
                  </button>
                  <button
                    onClick={() => zoneControl('jump', { index: realIdx })}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="text-xs font-semibold truncate group-hover:text-accent transition">{t.title}</div>
                    <div className="text-[11px] text-secondary truncate">
                      {t.artist_name} {t.album_title ? `· ${t.album_title}` : ''}
                    </div>
                  </button>
                  <FormatBadge label={t.format_summary} isDsd={t.is_dsd} isHires={t.is_hires} />

                  <div className="flex items-center gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 [@media(hover:none)]:opacity-100 transition">
                    <button
                      onClick={() => offset > 0 && zoneControl('move_queue_item', { fromIndex: realIdx, toIndex: realIdx - 1 })}
                      disabled={offset === 0}
                      aria-label="Move up"
                      title="Subir en la cola"
                      className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-secondary hover:text-primary hover:bg-panel disabled:opacity-30"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => offset < upcoming.length - 1 && zoneControl('move_queue_item', { fromIndex: realIdx, toIndex: realIdx + 1 })}
                      disabled={offset === upcoming.length - 1}
                      aria-label="Move down"
                      title="Bajar en la cola"
                      className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-secondary hover:text-primary hover:bg-panel disabled:opacity-30"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setTrackDetailId(t.id)}
                      aria-label="Track info"
                      title="Info del tema"
                      className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-secondary hover:text-primary hover:bg-panel"
                    >
                      <Info className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => zoneControl('remove_queue_item', { index: realIdx })}
                      aria-label="Remove from queue"
                      title="Quitar de la cola"
                      className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-secondary hover:text-lowq hover:bg-panel"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <span className="text-[11px] font-mono text-secondary w-11 text-right">
                    {formatTime(t.duration_sec)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
