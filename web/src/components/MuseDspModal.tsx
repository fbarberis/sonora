import React, { useEffect, useState } from 'react';
import { SlidersHorizontal, X, Upload, Plus, Trash2 } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { DspConfig, PeqBand, ZoneState } from '../types';

export const MuseDspModal: React.FC<{
  zone: ZoneState;
  onClose: () => void;
  onSaved: (z: ZoneState) => void;
}> = ({ zone, onClose, onSaved }) => {
  const [dsp, setDsp] = useState<DspConfig>(structuredClone(zone.dsp));
  const [presets, setPresets] = useState<any[]>([]);
  const [curve, setCurve] = useState<Array<{ freq: number; db: number }>>([]);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');

  useEffect(() => {
    apiGet('/api/dsp/presets').then((d) => setPresets(d.builtin || [])).catch(() => {});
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
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-panel border border-border rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <div className="flex items-center gap-3">
            <SlidersHorizontal className="w-5 h-5 text-accent" />
            <div>
              <h2 className="font-editorial text-2xl font-semibold leading-none">MUSE DSP Engine</h2>
              <p className="text-xs text-secondary mt-0.5">Zona: {zone.name} · 64-bit Float en tiempo real</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => applyAndSave({ ...dsp, enabled: !dsp.enabled })}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                dsp.enabled ? 'bg-accent text-white' : 'bg-card text-secondary border border-border'
              }`}
            >
              {dsp.enabled ? 'DSP ACTIVO' : 'DSP BYPASS'}
            </button>
            <button onClick={onClose} className="text-secondary hover:text-primary p-1">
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
                min={-12}
                max={0}
                step={0.5}
                value={dsp.headroomDb}
                onChange={(e) => applyAndSave({ ...dsp, headroomDb: Number(e.target.value) })}
                className="w-full accent-accent"
              />
            </div>

            <div className="bg-card rounded-xl p-3.5 border border-border/50">
              <span className="text-xs font-semibold block mb-1.5">Crossfeed (Auriculares)</span>
              <select
                value={dsp.crossfeed}
                onChange={(e) => applyAndSave({ ...dsp, crossfeed: e.target.value as any })}
                className="w-full bg-panel border border-border rounded-lg px-2.5 py-1.5 text-xs text-primary"
              >
                <option value="off">Desactivado</option>
                <option value="default">Bauer Default</option>
                <option value="cmoy">Chu Moy</option>
                <option value="jmeier">Jan Meier</option>
              </select>
            </div>

            <div className="bg-card rounded-xl p-3.5 border border-border/50">
              <span className="text-xs font-semibold block mb-1.5">Volume Leveling (LUFS)</span>
              <select
                value={dsp.volumeLeveling}
                onChange={(e) => applyAndSave({ ...dsp, volumeLeveling: e.target.value as any })}
                className="w-full bg-panel border border-border rounded-lg px-2.5 py-1.5 text-xs text-primary"
              >
                <option value="off">Desactivado</option>
                <option value="track">Por Track (-18 LUFS)</option>
                <option value="album">Por Álbum (-18 LUFS)</option>
              </select>
            </div>
          </div>

          {/* Resampling */}
          <div className="bg-card rounded-xl p-3.5 border border-border/50 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold">Sample Rate Conversion (SoXR)</div>
              <div className="text-[11px] text-secondary">Sobremuestreo de alta precisión antes del DAC</div>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={dsp.resampling}
                onChange={(e) => applyAndSave({ ...dsp, resampling: e.target.value as any })}
                className="bg-panel border border-border rounded-lg px-2.5 py-1.5 text-xs text-primary"
              >
                <option value="native">Nativo (Sin conversión)</option>
                <option value="power_of_2">Múltiplo entero (Power of 2)</option>
                <option value="max_pcm">Fijo (Max PCM)</option>
              </select>
              {dsp.resampling !== 'native' && (
                <select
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
                  value={dsp.peqPresetId || 'flat'}
                  onChange={(e) => applyPreset(e.target.value)}
                  className="bg-panel border border-border rounded-lg px-2.5 py-1 text-xs text-primary"
                >
                  <option value="custom-import">AutoEQ Importado</option>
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
                  <Upload className="w-3.5 h-3.5" /> Importar AutoEQ
                </button>
              </div>
            </div>

            {importOpen && (
              <div className="bg-panel rounded-lg p-3 border border-border space-y-2">
                <textarea
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder="Pegá el contenido de ParametricEQ.txt (Preamp: -5.4 dB / Filter 1: ON PK Fc 105 Hz Gain 5.2 dB Q 0.70)"
                  className="w-full h-24 bg-canvas border border-border rounded p-2 text-xs font-mono text-primary"
                />
                <div className="flex justify-end gap-2">
                  <button onClick={() => setImportOpen(false)} className="px-3 py-1 text-xs text-secondary">
                    Cancelar
                  </button>
                  <button onClick={handleImportAutoEq} className="px-3 py-1 text-xs rounded bg-accent text-white">
                    Aplicar TXT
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
                    checked={band.enabled}
                    onChange={(e) => updateBand(idx, { enabled: e.target.checked })}
                    className="col-span-1 accent-accent"
                  />
                  <select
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
                <Plus className="w-3.5 h-3.5" /> Agregar banda
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
