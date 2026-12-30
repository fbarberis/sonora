import React, { useEffect, useRef, useState } from 'react';
import { X, AlertTriangle } from 'lucide-react';
import { useI18n } from '../i18n/useI18n';
import { Dialog } from './Dialog';

export interface PromptOptions {
  title: string;
  subtitle?: string;
  placeholder?: string;
  defaultValue?: string;
  confirmLabel?: string;
  inputType?: 'text' | 'password';
  inputMode?: 'text' | 'numeric';
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

type ModalRequest =
  | { kind: 'prompt'; opts: PromptOptions; resolve: (value: string | null) => void }
  | { kind: 'confirm'; opts: ConfirmOptions; resolve: (value: boolean) => void };

let activeListener: ((req: ModalRequest | null) => void) | null = null;

export function requestPrompt(opts: PromptOptions): Promise<string | null> {
  if (!activeListener) return Promise.resolve(null);
  return new Promise((resolve) => {
    activeListener?.({ kind: 'prompt', opts, resolve });
  });
}

export function requestConfirm(opts: ConfirmOptions): Promise<boolean> {
  if (!activeListener) return Promise.resolve(false);
  return new Promise((resolve) => {
    activeListener?.({ kind: 'confirm', opts, resolve });
  });
}

export const PromptModalHost: React.FC = () => {
  const { t } = useI18n();
  const [req, setReq] = useState<ModalRequest | null>(null);
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    activeListener = (next) => {
      setReq(next);
      setValue(next?.kind === 'prompt' ? next.opts.defaultValue || '' : '');
    };
    return () => {
      activeListener = null;
    };
  }, []);

  useEffect(() => {
    if (!req || req.kind !== 'prompt') return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 25);
    return () => window.clearTimeout(timer);
  }, [req]);

  if (!req) return null;

  const cancel = () => {
    if (req.kind === 'prompt') req.resolve(null);
    else req.resolve(false);
    setReq(null);
  };

  if (req.kind === 'confirm') {
    const confirmAction = () => {
      req.resolve(true);
      setReq(null);
    };
    return (
      <Dialog
        onClose={cancel}
        ariaLabel={req.opts.title}
        overlayClassName="fixed inset-0 z-[120] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
        className="w-full max-w-md bg-panel border border-border rounded-2xl shadow-2xl p-5 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            {req.opts.danger && (
              <div className="w-9 h-9 rounded-xl bg-red-500/15 text-red-400 flex items-center justify-center shrink-0 mt-0.5">
                <AlertTriangle className="w-4 h-4" />
              </div>
            )}
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-primary">{req.opts.title}</h2>
              <p className="text-xs text-secondary mt-1 leading-relaxed">{req.opts.message}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={cancel}
            aria-label={t('common.close', 'Cerrar')}
            className="p-1.5 rounded-lg text-secondary hover:text-primary hover:bg-card shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={cancel}
            className="px-4 py-2 min-h-[40px] rounded-full border border-border text-xs font-medium text-secondary hover:text-primary"
          >
            {req.opts.cancelLabel || t('common.cancel', 'Cancelar')}
          </button>
          <button
            type="button"
            onClick={confirmAction}
            className={`px-5 py-2 min-h-[40px] rounded-full text-white text-xs font-semibold transition ${
              req.opts.danger
                ? 'bg-red-600 hover:bg-red-500'
                : 'bg-accent hover:bg-accent-hover'
            }`}
          >
            {req.opts.confirmLabel || t('common.accept', 'Aceptar')}
          </button>
        </div>
      </Dialog>
    );
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) return;
    req.resolve(trimmed);
    setReq(null);
  };

  return (
    <Dialog
      onClose={cancel}
      ariaLabel={req.opts.title}
      overlayClassName="fixed inset-0 z-[120] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      className="w-full max-w-md bg-panel border border-border rounded-2xl shadow-2xl p-5"
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-primary">{req.opts.title}</h2>
            {req.opts.subtitle && (
              <p className="text-xs text-secondary mt-0.5">{req.opts.subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={cancel}
            aria-label={t('common.close', 'Cerrar')}
            className="p-1.5 rounded-lg text-secondary hover:text-primary hover:bg-card"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <input
          ref={inputRef}
          type={req.opts.inputType || 'text'}
          inputMode={req.opts.inputMode}
          autoComplete={req.opts.inputType === 'password' ? 'off' : undefined}
          aria-label={req.opts.title}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={req.opts.placeholder || ''}
          className="w-full bg-canvas border border-border rounded-xl px-3.5 py-2.5 min-h-[44px] text-sm text-primary outline-none focus:border-accent"
        />

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={cancel}
            className="px-4 py-2 min-h-[40px] rounded-full border border-border text-xs font-medium text-secondary hover:text-primary"
          >
            {t('common.cancel', 'Cancelar')}
          </button>
          <button
            type="submit"
            disabled={!value.trim()}
            className="px-5 py-2 min-h-[40px] rounded-full bg-accent hover:bg-accent-hover disabled:opacity-45 text-white text-xs font-semibold transition"
          >
            {req.opts.confirmLabel || t('common.accept', 'Aceptar')}
          </button>
        </div>
      </form>
    </Dialog>
  );
};
