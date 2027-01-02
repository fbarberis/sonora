import React, { useEffect, useState } from 'react';
import { X, Play, ListPlus, RefreshCw, Save, AlignLeft, Info, Sparkles, Download } from 'lucide-react';
import { apiGet, apiPatch, apiPut } from '../api';
import { downloadTrack } from '../offline/downloadManager';
import { useSonoraStore } from '../store';
import { formatTime } from '../types';
import { Artwork, FormatBadge } from './Artwork';
import { Dialog } from './Dialog';

export const TrackDetailModal: React.FC<{ trackId: number; onClose: () => void }> = ({ trackId, onClose }) => {
  const { playAlbumTracks, zoneControl, navigate, mobileQuality } = useSonoraStore();
  const [downloading, setDownloading] = useState(false);
  const [tab, setTab] = useState<'meta' | 'lyrics' | 'recs'>('meta');
  const [data, setData] = useState<{ track: any; credits: any[]; recommendations: any[] } | null>(null);
  const [lyrics, setLyrics] = useState<{ synced: string; plain: string; source?: string }>({ synced: '', plain: '' });
  const [editingLyrics, setEditingLyrics] = useState(false);
  const [busyLyrics, setBusyLyrics] = useState(false);
  const [metaForm, setMetaForm] = useState({ title: '', artist_name: '', notes_es: '', bpm: '', musical_key: '' });
  const [savedNotice, setSavedNotice] = useState('');

  const load = () => {
    apiGet(`/api/tracks/${trackId}`)
      .then((d) => {
        setData(d);
        setMetaForm({
          title: d.track.title || '',
          artist_name: d.track.artist_name || '',
          notes_es: d.track.notes_es || '',
          bpm: d.track.bpm ? String(d.track.bpm) : '',
          musical_key: d.track.musical_key || '',
        });
        setLyrics({
          synced: d.track.lyrics_lrc || '',
          plain: d.track.lyrics_plain || '',
          source: d.track.lyrics_source || undefined,
        });
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, [trackId]);

  const fetchLyrics = async (refresh = false) => {
    setBusyLyrics(true);
    try {
      const res = await apiGet(`/api/tracks/${trackId}/lyrics${refresh ? '?refresh=1' : ''}`);
      setLyrics({ synced: res.synced || '', plain: res.plain || '', source: res.source || undefined });
    } finally {
      setBusyLyrics(false);
    }
  };

  const saveLyrics = async () => {
    try {
      await apiPut(`/api/tracks/${trackId}/lyrics`, {
        synced: lyrics.synced || null,
        plain: lyrics.plain || null,
        source: 'manual',
      });
      setEditingLyrics(false);
      setSavedNotice('Letra guardada');
      setTimeout(() => setSavedNotice(''), 2000);
    } catch (err: any) {
      setSavedNotice(err?.message || 'No se pudo guardar la letra');
    }
  };

  const saveMeta = async () => {
    try {
      await apiPatch(`/api/tracks/${trackId}`, {
        title: metaForm.title,
        artist_name: metaForm.artist_name,
        notes_es: metaForm.notes_es,
        bpm: metaForm.bpm ? Number(metaForm.bpm) : null,
        musical_key: metaForm.musical_key || null,
      });
      setSavedNotice('Metadata actualizada');
      setTimeout(() => setSavedNotice(''), 2000);
      load();
    } catch (err: any) {
      setSavedNotice(err?.message || 'No se pudo actualizar la metadata');
    }
  };

  if (!data) {
    return (
      <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="bg-panel border border-border rounded-2xl p-8 text-sm text-secondary">Cargando track...</div>
      </div>
    );
  }

  const { track, credits, recommendations } = data;

  return (
    <Dialog
      onClose={onClose}
      ariaLabel={track.title}
      overlayClassName="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      className="bg-panel border border-border rounded-2xl shadow-2xl w-full max-w-3xl min-w-0 max-h-[88dvh] flex flex-col overflow-hidden overflow-x-hidden"
    >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-border">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-14 h-14 shrink-0 rounded-lg overflow-hidden">
              <Artwork src={track.cover_path} alt={track.title} />
            </div>
            <div className="min-w-0">
              <h2 className="font-editorial text-2xl font-semibold truncate leading-tight">{track.title}</h2>
              <div className="text-xs text-secondary truncate">
                {track.artist_name} · {track.album_title} {track.year ? `(${track.year})` : ''}
              </div>
              <div className="flex items-center gap-2 mt-1">
                <FormatBadge label={track.format_summary} isDsd={track.is_dsd} isHires={track.is_hires} />
                <span className="text-[11px] font-mono text-secondary">{formatTime(track.duration_sec)}</span>
                {savedNotice && <span className="text-[11px] text-highq font-medium">{savedNotice}</span>}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={async () => {
                setDownloading(true);
                try {
                  await downloadTrack(track, mobileQuality);
                  setSavedNotice('Descargado offline ✓');
                  setTimeout(() => setSavedNotice(''), 2500);
                } catch {
                  setSavedNotice('Error al descargar');
                } finally {
                  setDownloading(false);
                }
              }}
              disabled={downloading}
              title="Descargar offline en este dispositivo"
              className="p-2 rounded-lg text-secondary hover:text-highq hover:bg-card"
            >
              <Download className={`w-4 h-4 ${downloading ? 'animate-pulse' : ''}`} />
            </button>
            <button onClick={onClose} aria-label="Close" className="text-secondary hover:text-primary p-1.5 rounded-lg hover:bg-card">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-5 px-6 border-b border-border/60 bg-card/30">
          <TabBtn active={tab === 'meta'} onClick={() => setTab('meta')} icon={<Info className="w-3.5 h-3.5" />} label="Metadata y Créditos" />
          <TabBtn
            active={tab === 'lyrics'}
            onClick={() => {
              setTab('lyrics');
              if (!lyrics.synced && !lyrics.plain) fetchLyrics(false);
            }}
            icon={<AlignLeft className="w-3.5 h-3.5" />}
            label="Letras"
          />
          <TabBtn active={tab === 'recs'} onClick={() => setTab('recs')} icon={<Sparkles className="w-3.5 h-3.5" />} label={`Recomendaciones (${recommendations.length})`} />
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {tab === 'meta' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <Spec label="Codec" value={track.codec || '-'} />
                <Spec label="Sample Rate" value={track.sample_rate ? `${track.sample_rate} Hz` : '-'} />
                <Spec label="Bit Depth" value={track.bit_depth ? `${track.bit_depth}-bit` : '-'} />
                <Spec label="Loudness" value={typeof track.lufs === 'number' ? `${track.lufs.toFixed(1)} LUFS` : 'Pendiente'} />
              </div>

              <div className="bg-card/60 border border-border/50 rounded-xl p-4 space-y-3">
                <div className="text-xs uppercase tracking-wider text-accent font-semibold">Editar metadata del tema</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="text-secondary">Título</span>
                    <input
                      value={metaForm.title}
                      onChange={(e) => setMetaForm({ ...metaForm, title: e.target.value })}
                      className="w-full bg-panel border border-border rounded-lg px-2.5 py-1.5"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-secondary">Artista</span>
                    <input
                      value={metaForm.artist_name}
                      onChange={(e) => setMetaForm({ ...metaForm, artist_name: e.target.value })}
                      className="w-full bg-panel border border-border rounded-lg px-2.5 py-1.5"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-secondary">BPM</span>
                    <input
                      value={metaForm.bpm}
                      onChange={(e) => setMetaForm({ ...metaForm, bpm: e.target.value })}
                      placeholder="Ej: 120"
                      className="w-full bg-panel border border-border rounded-lg px-2.5 py-1.5 font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-secondary">Tonalidad</span>
                    <input
                      value={metaForm.musical_key}
                      onChange={(e) => setMetaForm({ ...metaForm, musical_key: e.target.value })}
                      placeholder="Ej: Am / C"
                      className="w-full bg-panel border border-border rounded-lg px-2.5 py-1.5 font-mono"
                    />
                  </label>
                </div>
                <label className="space-y-1 block text-xs">
                  <span className="text-secondary">Notas editoriales</span>
                  <textarea
                    value={metaForm.notes_es}
                    onChange={(e) => setMetaForm({ ...metaForm, notes_es: e.target.value })}
                    rows={2}
                    placeholder="Contexto de grabación, versión, curiosidades..."
                    className="w-full bg-panel border border-border rounded-lg px-2.5 py-1.5"
                  />
                </label>
                <div className="flex justify-end">
                  <button
                    onClick={saveMeta}
                    className="flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-accent text-white text-xs font-semibold hover:bg-accent-hover"
                  >
                    <Save className="w-3.5 h-3.5" /> Guardar cambios
                  </button>
                </div>
              </div>

              {credits.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs uppercase tracking-wider text-secondary font-semibold">Créditos</div>
                  <div className="flex flex-wrap gap-2">
                    {credits.map((c, idx) => (
                      <button
                        key={idx}
                        onClick={() => {
                          navigate({ view: 'credit', name: c.person_name });
                          onClose();
                        }}
                        className="px-3 py-1.5 rounded-full bg-card hover:bg-elevated border border-border/50 text-xs"
                      >
                        <span className="font-medium text-primary">{c.person_name}</span>{' '}
                        <span className="text-secondary">· {c.role_name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="text-[11px] font-mono text-secondary break-all bg-canvas/50 rounded-lg p-2.5 border border-border/40">
                {track.file_path}
              </div>
            </>
          )}

          {tab === 'lyrics' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-secondary">
                  Fuente: <span className="text-primary font-medium">{lyrics.source || 'Sin letra'}</span>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => fetchLyrics(true)}
                    disabled={busyLyrics}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-card border border-border text-xs hover:bg-elevated"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${busyLyrics ? 'animate-spin' : ''}`} />
                    Buscar en LRCLIB
                  </button>
                  <button
                    onClick={() => setEditingLyrics(!editingLyrics)}
                    className="px-3 py-1.5 rounded-lg bg-accent/15 text-accent text-xs font-semibold hover:bg-accent/25"
                  >
                    {editingLyrics ? 'Cancelar' : 'Editar letra'}
                  </button>
                </div>
              </div>

              {editingLyrics ? (
                <div className="space-y-3 text-xs">
                  <label className="block space-y-1">
                    <span className="text-secondary">Letra sincronizada (.lrc)</span>
                    <textarea
                      value={lyrics.synced}
                      onChange={(e) => setLyrics({ ...lyrics, synced: e.target.value })}
                      rows={8}
                      placeholder="[00:12.50] Primera línea..."
                      className="w-full bg-canvas border border-border rounded-lg p-2.5 font-mono"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-secondary">Letra plana (opcional si hay .lrc)</span>
                    <textarea
                      value={lyrics.plain}
                      onChange={(e) => setLyrics({ ...lyrics, plain: e.target.value })}
                      rows={6}
                      className="w-full bg-canvas border border-border rounded-lg p-2.5"
                    />
                  </label>
                  <div className="flex justify-end">
                    <button onClick={saveLyrics} className="px-4 py-1.5 rounded-full bg-accent text-white font-semibold">
                      Guardar letra
                    </button>
                  </div>
                </div>
              ) : lyrics.synced ? (
                <pre className="whitespace-pre-wrap font-mono text-xs leading-6 bg-canvas rounded-xl p-4 border border-border/50">
                  {lyrics.synced}
                </pre>
              ) : lyrics.plain ? (
                <pre className="whitespace-pre-wrap font-sans text-sm leading-7 bg-canvas rounded-xl p-4 border border-border/50">
                  {lyrics.plain}
                </pre>
              ) : (
                <div className="text-center text-xs text-secondary py-12">
                  No se encontró letra. Probá &ldquo;Buscar en LRCLIB&rdquo; o pegala manualmente con &ldquo;Editar letra&rdquo;.
                </div>
              )}
            </div>
          )}

          {tab === 'recs' && (
            <div className="space-y-2">
              {recommendations.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center gap-3 p-2.5 rounded-xl bg-card/60 hover:bg-card border border-border/40"
                >
                  <div className="w-11 h-11 shrink-0">
                    <Artwork src={r.cover_path} alt={r.title} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold truncate">{r.title}</div>
                    <div className="text-[11px] text-secondary truncate">
                      {r.artist_name} · {r.album_title}
                    </div>
                    <div className="text-[10px] text-accent mt-0.5">{r.reason}</div>
                  </div>
                  <button
                    onClick={() => zoneControl('enqueue_next', { trackIds: [r.id] })}
                    title="Poner siguiente"
                    className="p-2 rounded-lg bg-panel border border-border hover:border-accent text-secondary hover:text-primary"
                  >
                    <ListPlus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => playAlbumTracks([r.id], 0)}
                    title="Reproducir"
                    className="p-2 rounded-lg bg-accent text-white hover:bg-accent-hover"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                  </button>
                </div>
              ))}
              {recommendations.length === 0 && (
                <div className="text-xs text-secondary text-center py-8">
                  Enriquecé más álbumes o normalizá géneros para mejorar las recomendaciones.
                </div>
              )}
            </div>
          )}
        </div>
    </Dialog>
  );
};

const TabBtn: React.FC<{ active: boolean; onClick: () => void; icon: React.ReactNode; label: string }> = ({
  active,
  onClick,
  icon,
  label,
}) => (
  <button
    onClick={onClick}
    className={`py-3 text-xs font-semibold border-b-2 transition flex items-center gap-1.5 ${
      active ? 'border-accent text-primary' : 'border-transparent text-secondary hover:text-primary'
    }`}
  >
    {icon} {label}
  </button>
);

const Spec: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="bg-card/60 border border-border/40 rounded-lg p-2.5">
    <div className="text-[10px] uppercase tracking-wide text-secondary">{label}</div>
    <div className="text-xs font-semibold font-mono mt-0.5">{value}</div>
  </div>
);
