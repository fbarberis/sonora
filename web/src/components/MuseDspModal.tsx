import React, { useEffect, useState } from 'react';
import { SlidersHorizontal, X, Upload, Plus, Trash2, Save, Waves } from 'lucide-react';
import { apiDelete, apiGet, apiPost } from '../api';
import { DspConfig, PeqBand, ZoneState } from '../types';
import { showToast } from './ToastHost';
import { Dialog } from './Dialog';
import { useI18n } from '../i18n/useI18n';

export const MuseDspModal: React.FC<{
  zone: ZoneState;
  onClose: () => void;
  onSaved: (z: ZoneState) => void;
}> = ({ zone, onClose, onSaved }) => {
  const { t } = useI18n();
  const [dsp, setDsp] = useState<DspConfig>(structuredClone(zone.dsp));
  const [presets, setPresets] = useState<any[]>([]);
  const [presetSearch, setPresetSearch] = useState('');
  const [profiles, setProfiles] = useState<Array<{ id: number; name: string; config: DspConfig }>>([]);
  const [profileName, setProfileName] = useState('');
  const [irList, setIrList] = useState<Array<{ name: string; path: string; size: number }>>([]);
  const [curve, setCurve] = useState<Array<{ freq: number; db: number }>>([]);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');

  const loadProfilesAndIrs = () => {
    apiGet('/api/dsp/profiles').then((d) => setProfiles(Array.isArray(d?.items) ? d.items : [])).catch(() => {});
    apiGet('/api/dsp/convolution').then((d) => setIrList(Array.isArray(d?.items) ? d.items : [])).catch(() => {});
  };

  useEffect(() => {
    apiGet('/api/dsp/presets').then((d) => setPresets(d.builtin || [])).catch(() => {});
    loadProfilesAndIrs();
  }, []);

  useEffect(() => {
    apiPost('/api/dsp/curve', { bands: dsp.peqBands, sampleRate: 48000 })
      .then((d) => setCurve(d.points || []))
      .catch(() => {});
  }, [dsp.peqBands]);

  const applyAndSave = async (next: DspConfig) => {
    setDsp(next);
    const updated = await apiPost<ZoneState>(`/api/zones/${encodeURIComponent(zone.id)}/dsp`, next);
    if (updated?.id) onSaved(updated);
  };

  const applyPreset = (presetId: string) => {
    const p = presets.find((x) => x.id === presetId);
    if (!p) return;
    applyAndSave({
      ...dsp,
      enabled: true,
      peqEnabled: true,
      peqPresetId: p.id,
      headroomDb: p.preampDb ?? -3,
      peqBands: structuredClone(p.bands),
    });
  };

  const handleImportAutoEq = async () => {
    const parsed = await apiPost('/api/dsp/parse-autoeq', { text: importText });
    if (parsed?.bands?.length > 0) {
      await applyAndSave({
        ...dsp,
        enabled: true,
        peqEnabled: true,
        peqPresetId: 'custom-import',
        headroomDb: parsed.preampDb ?? dsp.headroomDb,
        peqBands: parsed.bands,
      });
      setImportOpen(false);
      setImportText('');
    }
  };

  const updateBand = (idx: number, patch: Partial<PeqBand>) => {
    const bands = dsp.peqBands.map((b, i) => (i === idx ? { ...b, ...patch } : b));
    applyAndSave({ ...dsp, peqBands: bands });
  };

  const addBand = () => {
    if (dsp.peqBands.length >= 10) return;
    const bands = [
      ...dsp.peqBands,
      { id: `band-${Date.now()}`, enabled: true, type: 'peaking' as const, freq: 1000, gain: 0, q: 1.4 },
    ];
    applyAndSave({ ...dsp, peqBands: bands });
  };

  const removeBand = (idx: number) => {
    const bands = dsp.peqBands.filter((_, i) => i !== idx);
    applyAndSave({ ...dsp, peqBands: bands });
  };

  // Build SVG path for frequency response curve
  const width = 640;
  const height = 140;
  const dbToY = (db: number) => height / 2 - (Math.max(-18, Math.min(18, db)) / 18) * (height / 2 - 10);
  const pathD =
    curve.length > 0
      ? curve
          .map((pt, i) => {
            const x = (i / (curve.length - 1)) * width;
            const y = dbToY(dsp.peqEnabled && dsp.enabled ? pt.db : 0);
            return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
          })
          .join(' ')
      : '';

  return (
    <Dialog
      onClose={onClose}
      ariaLabel="MUSE DSP Engine"
      overlayClassName="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      className="bg-panel border border-border rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
    >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <div className="flex items-center gap-3">
            <SlidersHorizontal className="w-5 h-5 text-accent" />
            <div>
              <h2 className="font-editorial text-2xl font-semibold leading-none">MUSE DSP Engine</h2>
              <p className="text-xs text-secondary mt-0.5">{t('dsp.zoneSubtitle', 'Zona')}: {zone.name} · {t('dsp.realtimeFloat', '64-bit Float en tiempo real')}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => applyAndSave({ ...dsp, enabled: !dsp.enabled })}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                dsp.enabled ? 'bg-accent text-white' : 'bg-card text-secondary border border-border'
              }`}
            >
              {dsp.enabled ? t('dsp.active', 'DSP ACTIVO') : t('dsp.bypass', 'DSP BYPASS')}
            </button>
            <button onClick={onClose} aria-label="Close MUSE DSP" className="text-secondary hover:text-primary p-1.5 rounded-lg hover:bg-card">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {/* Quick switches row */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="bg-card rounded-xl p-3.5 border border-border/50">
              <div className="flex justify-between items-center mb-1.5">
                <span className="text-xs font-semibold">Headroom</span>
                <span className="text-xs text-accent font-mono">{dsp.headroomDb.toFixed(1)} dB</span>
              </div>
              <input
                type="range"
                aria-label="Headroom dB"
                min={-12}
                max={0}
                step={0.5}
                value={dsp.headroomDb}
                onChange={(e) => applyAndSave({ ...dsp, headroomDb: Number(e.target.value) })}
                className="w-full accent-accent"
              />
            </div>

            <div className="bg-card rounded-xl p-3.5 border border-border/50">
              <span className="text-xs font-semibold block mb-1.5">{t('dsp.crossfeedTitle', 'Crossfeed (Auriculares)')}</span>
              <select
                aria-label="Crossfeed"
                value={dsp.crossfeed}
                onChange={(e) => applyAndSave({ ...dsp, crossfeed: e.target.value as any })}
                className="w-full bg-panel border border-border rounded-lg px-2.5 py-1.5 text-xs text-primary"
              >
                <option value="off">{t('dsp.off', 'Desactivado')}</option>
                <option value="default">Bauer Default</option>
                <option value="cmoy">Chu Moy</option>
                <option value="jmeier">Jan Meier</option>
              </select>
            </div>

            <div className="bg-card rounded-xl p-3.5 border border-border/50">
              <span className="text-xs font-semibold block mb-1.5">Volume Leveling (LUFS)</span>
              <select
                aria-label="Volume Leveling"
                value={dsp.volumeLeveling}
                onChange={(e) => applyAndSave({ ...dsp, volumeLeveling: e.target.value as any })}
                className="w-full bg-panel border border-border rounded-lg px-2.5 py-1.5 text-xs text-primary"
              >
                <option value="off">{t('dsp.off', 'Desactivado')}</option>
                <option value="track">{t('dsp.levelingTrack', 'Por Track (-18 LUFS)')}</option>
                <option value="album">{t('dsp.levelingAlbum', 'Por Álbum (-18 LUFS)')}</option>
              </select>
            </div>
          </div>

          {/* Resampling */}
          <div className="bg-card rounded-xl p-3.5 border border-border/50 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold">Sample Rate Conversion (SoXR)</div>
              <div className="text-[11px] text-secondary">{t('dsp.srcDesc', 'Sobremuestreo de alta precisión antes del DAC')}</div>
            </div>
            <div className="flex items-center gap-2">
              <select
                aria-label="Sample rate conversion mode"
                value={dsp.resampling}
                onChange={(e) => applyAndSave({ ...dsp, resampling: e.target.value as any })}
                className="bg-panel border border-border rounded-lg px-2.5 py-1.5 text-xs text-primary"
              >
                <option value="native">{t('dsp.srcNative', 'Nativo (Sin conversión)')}</option>
                <option value="power_of_2">{t('dsp.srcPow2', 'Múltiplo entero (Power of 2)')}</option>
                <option value="max_pcm">{t('dsp.srcMaxPcm', 'Fijo (Max PCM)')}</option>
              </select>
              {dsp.resampling !== 'native' && (
                <>
                  <select
                    aria-label="Target sample rate"
                    value={dsp.targetSampleRate}
                    onChange={(e) => applyAndSave({ ...dsp, targetSampleRate: Number(e.target.value) })}
                    className="bg-panel border border-border rounded-lg px-2.5 py-1.5 text-xs text-primary"
                  >
                    <option value={88200}>88.2 kHz</option>
                    <option value={96000}>96 kHz</option>
                    <option value={176400}>176.4 kHz</option>
                    <option value={192000}>192 kHz</option>
                    <option value={384000}>384 kHz</option>
                  </select>
                  <select
                    aria-label="Resampler quality"
                    value={dsp.resamplerQuality || 'auto'}
                    onChange={(e) => applyAndSave({ ...dsp, resamplerQuality: e.target.value as any })}
                    className="bg-panel border border-border rounded-lg px-2.5 py-1.5 text-xs text-primary"
                  >
                    <option value="auto">{t('dsp.qualityAuto', 'Calidad Auto (según hardware)')}</option>
                    <option value="soxr_high">{t('dsp.qualitySoxrHigh', 'SoXR Máxima (precision 28)')}</option>
                    <option value="soxr_balanced">{t('dsp.qualitySoxrBalanced', 'SoXR Equilibrado (precision 20 · -50% CPU)')}</option>
                    <option value="swr">{t('dsp.qualitySwr', 'SWResample Ligero (ARM / NAS)')}</option>
                  </select>
                </>
              )}
            </div>
          </div>

          {/* Parametric EQ + Curve */}
          <div className="bg-card rounded-xl p-4 border border-border/50 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-2 cursor-pointer text-sm font-semibold">
                  <input
                    type="checkbox"
                    checked={dsp.peqEnabled}
                    onChange={(e) => applyAndSave({ ...dsp, peqEnabled: e.target.checked })}
                    className="accent-accent"
                  />
                  Parametric EQ
                </label>
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Parametric EQ preset"
                  value={dsp.peqPresetId || 'flat'}
                  onChange={(e) => applyPreset(e.target.value)}
                  className="bg-panel border border-border rounded-lg px-2.5 py-1 text-xs text-primary"
                >
                  <option value="custom-import">{t('dsp.autoEqImported', 'AutoEQ Importado')}</option>
                  {presets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => setImportOpen(!importOpen)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-panel border border-border text-xs hover:bg-elevated"
                >
                  <Upload className="w-3.5 h-3.5" /> {t('dsp.importAutoEq', 'Importar AutoEQ')}
                </button>
              </div>
            </div>

            {importOpen && (
              <div className="bg-panel rounded-lg p-3 border border-border space-y-2">
                <textarea
                  aria-label="AutoEQ ParametricEQ.txt"
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder={t('dsp.importPlaceholder', 'Pegá el contenido de ParametricEQ.txt (Preamp: -5.4 dB / Filter 1: ON PK Fc 105 Hz Gain 5.2 dB Q 0.70)')}
                  className="w-full h-24 bg-canvas border border-border rounded p-2 text-xs font-mono text-primary"
                />
                <div className="flex justify-end gap-2">
                  <button onClick={() => setImportOpen(false)} className="px-3 py-1 text-xs text-secondary">
                    {t('common.cancel', 'Cancelar')}
                  </button>
                  <button onClick={handleImportAutoEq} className="px-3 py-1 text-xs rounded bg-accent text-white">
                    {t('dsp.applyTxt', 'Aplicar TXT')}
                  </button>
                </div>
              </div>
            )}

            {/* Live Frequency Response SVG */}
            <div className="bg-canvas rounded-lg border border-border/60 p-2 overflow-hidden">
              <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-36">
                <line x1="0" y1={height / 2} x2={width} y2={height / 2} stroke="var(--border)" strokeDasharray="4 4" />
                <line x1="0" y1={dbToY(12)} x2={width} y2={dbToY(12)} stroke="var(--border)" opacity="0.3" />
                <line x1="0" y1={dbToY(-12)} x2={width} y2={dbToY(-12)} stroke="var(--border)" opacity="0.3" />
                <path d={pathD} fill="none" stroke="#6B6ED9" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
              <div className="flex justify-between text-[10px] text-secondary font-mono px-1">
                <span>20 Hz</span>
                <span>100 Hz</span>
                <span>500 Hz</span>
                <span>1 kHz</span>
                <span>5 kHz</span>
                <span>20 kHz</span>
              </div>
            </div>

            {/* Band rows */}
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {dsp.peqBands.map((band, idx) => (
                <div
                  key={band.id}
                  className="grid grid-cols-12 gap-2 items-center bg-panel rounded-lg px-2.5 py-1.5 text-xs border border-border/40"
                >
                  <input
                    type="checkbox"
                    aria-label={`Enable band ${idx + 1}`}
                    checked={band.enabled}
                    onChange={(e) => updateBand(idx, { enabled: e.target.checked })}
                    className="col-span-1 accent-accent"
                  />
                  <select
                    aria-label={`Band ${idx + 1} filter type`}
                    value={band.type}
                    onChange={(e) => updateBand(idx, { type: e.target.value as any })}
                    className="col-span-3 bg-canvas border border-border rounded px-1.5 py-0.5 text-[11px]"
                  >
                    <option value="peaking">Peaking</option>
                    <option value="lowshelf">Low Shelf</option>
                    <option value="highshelf">High Shelf</option>
                    <option value="lowpass">Low Pass</option>
                    <option value="highpass">High Pass</option>
                  </select>
                  <div className="col-span-2 flex items-center gap-1">
                    <input
                      type="number"
                      aria-label={`Band ${idx + 1} frequency Hz`}
                      min={20}
                      max={20000}
                      value={band.freq}
                      onChange={(e) => updateBand(idx, { freq: Number(e.target.value) })}
                      className="w-full bg-canvas border border-border rounded px-1.5 py-0.5 text-[11px] font-mono"
                    />
                    <span className="text-[10px] text-secondary">Hz</span>
                  </div>
                  <div className="col-span-3 flex items-center gap-1.5">
                    <input
                      type="range"
                      aria-label={`Band ${idx + 1} gain dB`}
                      min={-15}
                      max={15}
                      step={0.1}
                      value={band.gain}
                      onChange={(e) => updateBand(idx, { gain: Number(e.target.value) })}
                      className="flex-1 accent-accent"
                    />
                    <span className="w-11 text-right font-mono text-[11px]">{band.gain.toFixed(1)}dB</span>
                  </div>
                  <div className="col-span-2 flex items-center gap-1">
                    <span className="text-[10px] text-secondary">Q</span>
                    <input
                      type="number"
                      aria-label={`Band ${idx + 1} Q factor`}
                      min={0.1}
                      max={18}
                      step={0.1}
                      value={band.q}
                      onChange={(e) => updateBand(idx, { q: Number(e.target.value) })}
                      className="w-full bg-canvas border border-border rounded px-1.5 py-0.5 text-[11px] font-mono"
                    />
                  </div>
                  <button
                    onClick={() => removeBand(idx)}
                    aria-label={`Remove band ${idx + 1}`}
                    className="col-span-1 flex justify-end text-secondary hover:text-lowq"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {dsp.peqBands.length < 10 && (
              <button
                onClick={addBand}
                className="flex items-center gap-1 text-xs text-accent hover:text-accent-hover font-medium"
              >
                <Plus className="w-3.5 h-3.5" /> {t('dsp.addBand', 'Agregar banda')}
              </button>
            )}
          </div>

          {/* v2.2: OPRA / AutoEQ Quick Search */}
          <div className="bg-card rounded-xl p-4 border border-border/50 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold">{t('dsp.opraCatalog', 'Catálogo OPRA / AutoEQ')} ({presets.length} {t('dsp.models', 'modelos')})</div>
              <input
                value={presetSearch}
                onChange={(e) => setPresetSearch(e.target.value)}
                placeholder={t('dsp.searchHeadphone', 'Buscar auricular (ej: HD 600, Sundara, LCD-X)...')}
                className="bg-panel border border-border rounded-lg px-2.5 py-1 text-xs w-60 outline-none focus:border-accent"
              />
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
              {presets
                .filter((p) => {
                  const q = presetSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    String(p.name || '').toLowerCase().includes(q) ||
                    String(p.brand || '').toLowerCase().includes(q)
                  );
                })
                .map((p) => (
                  <button
                    key={p.id}
                    onClick={() => applyPreset(p.id)}
                    className={`px-2.5 py-1 rounded-full border transition ${
                      dsp.peqPresetId === p.id
                        ? 'bg-accent text-white border-accent'
                        : 'bg-panel text-secondary border-border hover:text-primary'
                    }`}
                  >
                    {p.name}
                  </button>
                ))}
            </div>
          </div>

          {/* v2.2: Saved DSP Profiles */}
          <div className="bg-card rounded-xl p-4 border border-border/50 space-y-2.5 text-xs">
            <div className="font-semibold flex items-center gap-1.5">
              <Save className="w-3.5 h-3.5 text-accent" /> {t('dsp.savedProfiles', 'Perfiles DSP guardados')}
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                placeholder={t('dsp.profilePlaceholder', 'Nombre (ej: Living DAC, Auriculares noche)')}
                className="flex-1 min-w-[180px] bg-panel border border-border rounded-lg px-2.5 py-1.5 outline-none focus:border-accent"
              />
              <button
                disabled={!profileName.trim()}
                onClick={async () => {
                  await apiPost('/api/dsp/profiles', { name: profileName.trim(), config: dsp });
                  setProfileName('');
                  loadProfilesAndIrs();
                  showToast(t('dsp.profileSaved', 'Perfil DSP guardado'), 'success');
                }}
                className="px-3.5 py-1.5 rounded-full bg-accent disabled:opacity-45 text-white font-semibold"
              >
                {t('dsp.saveProfile', 'Guardar perfil')}
              </button>
            </div>
            {profiles.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {profiles.map((pf) => (
                  <div
                    key={pf.id}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-panel border border-border"
                  >
                    <button
                      onClick={() => applyAndSave({ ...dsp, ...pf.config })}
                      className="hover:text-accent font-medium"
                    >
                      {pf.name}
                    </button>
                    <button
                      onClick={async () => {
                        await apiDelete(`/api/dsp/profiles/${pf.id}`);
                        loadProfilesAndIrs();
                      }}
                      aria-label={`Delete DSP profile ${pf.name}`}
                      className="text-secondary hover:text-lowq"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* v2.2: FIR Convolution (REW .wav) */}
          <div className="bg-card rounded-xl p-4 border border-border/50 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold flex items-center gap-1.5">
                <Waves className="w-3.5 h-3.5 text-accent" /> {t('dsp.convolutionTitle', 'Convolución FIR (REW .wav)')}
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(dsp.convolutionEnabled)}
                  onChange={(e) => applyAndSave({ ...dsp, convolutionEnabled: e.target.checked })}
                  className="accent-accent"
                />
                <span>{dsp.convolutionEnabled ? t('dsp.convActive', 'Activa') : 'Bypass'}</span>
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="FIR convolution impulse response file"
                value={dsp.convolutionIrPath || ''}
                onChange={(e) => applyAndSave({ ...dsp, convolutionIrPath: e.target.value || null })}
                className="flex-1 min-w-[180px] bg-panel border border-border rounded-lg px-2.5 py-1.5"
              >
                <option value="">{t('dsp.convSelectWav', 'Seleccionar filtro .wav...')}</option>
                {irList.map((ir) => (
                  <option key={ir.name} value={ir.path}>
                    {ir.name} ({Math.round(ir.size / 1024)} KB)
                  </option>
                ))}
              </select>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-panel border border-border hover:border-accent cursor-pointer font-medium">
                <Upload className="w-3.5 h-3.5" /> {t('dsp.convUploadWav', 'Subir .wav')}
                <input
                  type="file"
                  accept=".wav,audio/wav"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = async () => {
                      try {
                        const res = await apiPost('/api/dsp/convolution/upload', {
                          filename: file.name,
                          base64: String(reader.result || ''),
                        });
                        if (res?.path) {
                          loadProfilesAndIrs();
                          await applyAndSave({
                            ...dsp,
                            enabled: true,
                            convolutionEnabled: true,
                            convolutionIrPath: res.path,
                          });
                          showToast(`${t('dsp.convLoaded', 'Filtro IR cargado')}: ${res.name}`, 'success');
                        }
                      } catch {
                        showToast(t('dsp.convUploadError', 'Error al subir filtro .wav (máx. 15 MB, RIFF/WAVE)'), 'error');
                      }
                    };
                    reader.readAsDataURL(file);
                    e.target.value = '';
                  }}
                />
              </label>
              {dsp.convolutionIrPath && (
                <button
                  onClick={async () => {
                    const item = irList.find((x) => x.path === dsp.convolutionIrPath);
                    if (item) {
                      await apiDelete(`/api/dsp/convolution/${encodeURIComponent(item.name)}`);
                      loadProfilesAndIrs();
                    }
                    await applyAndSave({ ...dsp, convolutionEnabled: false, convolutionIrPath: null });
                  }}
                  className="p-1.5 text-secondary hover:text-lowq"
                  title={t('dsp.convDeleteTitle', 'Eliminar IR')}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-secondary w-20">Dry / Wet</span>
              <input
                type="range"
                aria-label="Convolution dry/wet mix"
                min={0}
                max={100}
                step={5}
                value={dsp.convolutionDryWet ?? 100}
                onChange={(e) => applyAndSave({ ...dsp, convolutionDryWet: Number(e.target.value) })}
                className="flex-1 accent-accent"
              />
              <span className="font-mono w-10 text-right">{dsp.convolutionDryWet ?? 100}%</span>
            </div>
          </div>
        </div>
    </Dialog>
  );
};
