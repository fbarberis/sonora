import React, { useEffect, useState } from 'react';
import { Bug, CheckCircle2, ExternalLink, Lightbulb, Rocket, Send, Sparkles, ThumbsUp, Wrench } from 'lucide-react';
import { apiGet, apiPatch, apiPost } from '../api';
import { useI18n } from '../i18n/useI18n';

interface RoadmapItem {
  id: string;
  title: string;
  detail: string;
}

interface FeedbackItem {
  id: number;
  kind: 'bug' | 'feature' | 'idea';
  title: string;
  description: string | null;
  status: 'open' | 'planned' | 'working_on' | 'done';
  votes: number;
  client_info: string | null;
  created_at: string;
}

const STATUS_LABEL: Record<FeedbackItem['status'], string> = {
  open: 'Abierto',
  planned: 'Planeado',
  working_on: 'Trabajando',
  done: 'Listo',
};

const STATUS_CLASS: Record<FeedbackItem['status'], string> = {
  open: 'bg-card text-secondary border-border',
  planned: 'bg-enhanced/15 text-enhanced border-enhanced/30',
  working_on: 'bg-accent/15 text-accent border-accent/40',
  done: 'bg-highq/15 text-highq border-highq/30',
};

function detectClientInfo(): string {
  const native = (window as any).SonoraNative;
  if (native?.isAvailable?.()) return 'Android Companion (Bit-Perfect)';
  if (/Android/i.test(navigator.userAgent)) return 'Android Web';
  if (/iPhone|iPad/i.test(navigator.userAgent)) return 'iOS Web';
  if (/Electron/i.test(navigator.userAgent)) return 'Windows Desktop (Electron)';
  return 'Web Browser';
}

export const RoadmapView: React.FC = () => {
  const { t } = useI18n();
  const [roadmap, setRoadmap] = useState<{ workingOn: RoadmapItem[]; planned: RoadmapItem[]; shipped: RoadmapItem[] }>({
    workingOn: [],
    planned: [],
    shipped: [],
  });
  const [feedback, setFeedback] = useState<FeedbackItem[]>([]);
  const [githubRepo, setGithubRepo] = useState('https://github.com/fbarberis/sonora');

  const [kind, setKind] = useState<'feature' | 'bug' | 'idea'>('feature');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [lastIssueUrl, setLastIssueUrl] = useState('');
  const [notice, setNotice] = useState('');

  const load = () => {
    apiGet('/api/roadmap')
      .then((d) => {
        if (d?.roadmap) setRoadmap(d.roadmap);
        if (Array.isArray(d?.feedback)) setFeedback(d.feedback);
        if (d?.githubRepo) setGithubRepo(d.githubRepo);
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    setNotice('');
    try {
      const res = await apiPost<{ item: FeedbackItem; githubIssueUrl: string }>('/api/feedback', {
        kind,
        title: title.trim(),
        description: description.trim(),
        clientInfo: detectClientInfo(),
      });
      setTitle('');
      setDescription('');
      setLastIssueUrl(res?.githubIssueUrl || '');
      setNotice('Guardado en Sonora Core. Gracias por tu feedback.');
      load();
    } catch {
      setNotice('No se pudo guardar el feedback.');
    } finally {
      setSubmitting(false);
    }
  };

  const vote = async (id: number) => {
    await apiPost(`/api/feedback/${id}/vote`, {}).catch(() => {});
    load();
  };

  const changeStatus = async (id: number, status: FeedbackItem['status']) => {
    await apiPatch(`/api/feedback/${id}`, { status }).catch(() => {});
    load();
  };

  const buildDirectIssueUrl = () => {
    const label = kind === 'bug' ? 'bug' : kind === 'idea' ? 'enhancement' : 'feature-request';
    const body = `${description.trim() || '(sin descripción adicional)'}\n\n---\nCliente: ${detectClientInfo()}`;
    return `${githubRepo}/issues/new?labels=${encodeURIComponent(label)}&title=${encodeURIComponent(
      title.trim() || 'Feedback Sonora'
    )}&body=${encodeURIComponent(body)}`;
  };

  return (
    <div className="p-4 sm:p-6 md:p-10 space-y-10 max-w-6xl mx-auto pb-24 min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border/30 pb-6">
        <div className="space-y-1.5 min-w-0">
          <div className="text-xs text-accent font-semibold flex items-center gap-1.5">
            <Lightbulb className="w-4 h-4" /> {t('roadmap.communityLabel', 'Comunidad y hoja de ruta')}
          </div>
          <h1 className="font-editorial text-4xl sm:text-5xl font-semibold leading-none">
            {t('roadmap.title', 'Roadmap y Feedback')}
          </h1>
          <p className="text-xs sm:text-sm text-secondary">
            {t('roadmap.subtitle', 'Seguí en qué estamos trabajando, votá pedidos y enviá ideas o reportes directo desde PC o móvil.')}
          </p>
        </div>
        <a
          href={`${githubRepo}/issues`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-full bg-card hover:bg-elevated border border-border text-xs font-semibold"
        >
          {t('roadmap.viewIssuesGithub', 'Ver Issues en GitHub')} <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      {/* Working On / Planned / Shipped */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <RoadmapColumn
          icon={<Wrench className="w-4 h-4 text-accent" />}
          title={t('roadmap.workingOn', 'Trabajando ahora')}
          items={roadmap.workingOn}
          accentClass="border-accent/40"
        />
        <RoadmapColumn
          icon={<Rocket className="w-4 h-4 text-enhanced" />}
          title={t('roadmap.planned', 'Próximamente')}
          items={roadmap.planned}
          accentClass="border-border/50"
        />
        <RoadmapColumn
          icon={<CheckCircle2 className="w-4 h-4 text-highq" />}
          title={t('roadmap.shipped', 'Recién lanzado')}
          items={roadmap.shipped}
          accentClass="border-highq/30"
        />
      </section>

      {/* Feedback & Feature Request form */}
      <section className="bg-panel border border-border/60 rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="font-editorial text-2xl sm:text-3xl font-semibold">{t('roadmap.sendTitle', 'Enviar feedback o pedir una función')}</h2>
          <p className="text-xs text-secondary mt-0.5">
            {t('roadmap.sendSub', 'Se guarda localmente en tu Sonora Core y además podés abrirlo en GitHub Issues en un clic.')}
          </p>
        </div>

        <form onSubmit={submit} className="space-y-3.5">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'feature', label: t('roadmap.kindFeature', 'Pedido de función'), icon: Sparkles },
                { id: 'bug', label: t('roadmap.kindBug', 'Reportar error'), icon: Bug },
                { id: 'idea', label: t('roadmap.kindIdea', 'Idea / mejora'), icon: Lightbulb },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setKind(id)}
                className={`flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-full text-xs font-medium border transition ${
                  kind === id
                    ? 'bg-accent text-white border-accent'
                    : 'bg-card text-secondary border-border hover:text-primary'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {label}
              </button>
            ))}
          </div>

          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('roadmap.titlePlaceholder', 'Título corto (ej: Agregar soporte para Qobuz o ecualizador por dispositivo)')}
            className="w-full bg-canvas border border-border rounded-xl px-3.5 py-2.5 min-h-[44px] text-xs text-primary outline-none focus:border-accent"
          />

          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            placeholder={t('roadmap.descPlaceholder', 'Contanos los detalles o pasos para reproducir...')}
            className="w-full bg-canvas border border-border rounded-xl px-3.5 py-2.5 text-xs text-primary outline-none focus:border-accent"
          />

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="submit"
              disabled={submitting || !title.trim()}
              className="flex items-center gap-2 px-5 py-2.5 min-h-[42px] rounded-full bg-accent hover:bg-accent-hover disabled:opacity-45 text-white text-xs font-semibold transition"
            >
              <Send className="w-3.5 h-3.5" /> {submitting ? t('roadmap.sending', 'Enviando...') : t('roadmap.sendFeedback', 'Enviar feedback')}
            </button>
            <a
              href={buildDirectIssueUrl()}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-full bg-card hover:bg-elevated border border-border text-xs font-medium"
            >
              {t('roadmap.publishGithub', 'Publicar en GitHub')} <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          {notice && (
            <div className="text-xs text-highq flex flex-wrap items-center gap-2">
              <span>{notice}</span>
              {lastIssueUrl && (
                <a href={lastIssueUrl} target="_blank" rel="noreferrer" className="underline text-accent">
                  {t('roadmap.openSameIssue', 'Abrir este mismo pedido en GitHub Issues')}
                </a>
              )}
            </div>
          )}
        </form>
      </section>

      {/* Submitted Feedback List */}
      <section className="space-y-3">
        <h2 className="font-editorial text-2xl sm:text-3xl font-semibold">{t('roadmap.savedListTitle', 'Pedidos y reportes guardados')} ({feedback.length})</h2>
        {feedback.length === 0 ? (
          <div className="bg-panel/50 border border-dashed border-border/60 rounded-xl p-8 text-center text-xs text-secondary">
            {t('roadmap.emptyFeedback', 'Todavía no hay pedidos guardados. Usá el formulario de arriba para sumar el primero.')}
          </div>
        ) : (
          <div className="space-y-2.5">
            {feedback.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap sm:flex-nowrap items-start gap-3 p-4 rounded-xl bg-panel/70 border border-border/50"
              >
                <button
                  onClick={() => vote(item.id)}
                  title="Votar este pedido"
                  className="flex sm:flex-col items-center justify-center gap-1 min-w-[54px] px-2.5 py-2 rounded-xl bg-card hover:bg-elevated border border-border/60 text-xs font-semibold text-accent shrink-0"
                >
                  <ThumbsUp className="w-3.5 h-3.5" />
                  <span className="font-mono">{item.votes}</span>
                </button>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold break-words">{item.title}</span>
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${STATUS_CLASS[item.status]}`}>
                      {STATUS_LABEL[item.status]}
                    </span>
                    <span className="text-[10px] text-secondary uppercase tracking-wide">{item.kind}</span>
                  </div>
                  {item.description && <p className="text-xs text-secondary leading-relaxed break-words">{item.description}</p>}
                  {item.client_info && <div className="text-[10px] text-secondary/70">{item.client_info}</div>}
                </div>
                <select
                  value={item.status}
                  onChange={(e) => changeStatus(item.id, e.target.value as FeedbackItem['status'])}
                  className="bg-card border border-border rounded-lg px-2 py-1.5 text-[11px] text-primary shrink-0"
                  aria-label="Estado del pedido"
                >
                  <option value="open">Abierto</option>
                  <option value="planned">Planeado</option>
                  <option value="working_on">Trabajando</option>
                  <option value="done">Listo</option>
                </select>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

const RoadmapColumn: React.FC<{
  icon: React.ReactNode;
  title: string;
  items: RoadmapItem[];
  accentClass: string;
}> = ({ icon, title, items, accentClass }) => (
  <div className={`bg-panel/70 border ${accentClass} rounded-2xl p-4 sm:p-5 space-y-3`}>
    <div className="flex items-center gap-2 text-sm font-semibold">
      {icon}
      <span>{title}</span>
    </div>
    <div className="space-y-3">
      {items.map((it) => (
        <div key={it.id} className="space-y-0.5 border-t border-border/30 pt-2.5 first:border-t-0 first:pt-0">
          <div className="text-xs font-semibold text-primary leading-snug">{it.title}</div>
          <div className="text-[11px] text-secondary leading-relaxed">{it.detail}</div>
        </div>
      ))}
    </div>
  </div>
);
