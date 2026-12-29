import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useI18n } from '../i18n/useI18n';

export interface PromptOptions {
  title: string;
  subtitle?: string;
  placeholder?: string;
  defaultValue?: string;
  confirmLabel?: string;
}

type PromptRequest = {
  opts: PromptOptions;
  resolve: (value: string | null) => void;
};

let activeListener: ((req: PromptRequest | null) => void) | null = null;

export function requestPrompt(opts: PromptOptions): Promise<string | null> {
  if (!activeListener) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    activeListener?.({ opts, resolve });
  });
}

export const PromptModalHost: React.FC = () => {
  const { t } = useI18n();
  const [req, setReq] = useState<PromptRequest | null>(null);
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    activeListener = (next) => {
      setReq(next);
      setValue(next?.opts.defaultValue || '');
    };
    return () => {
      activeListener = null;
    };
  }, []);

  useEffect(() => {
    if (!req) return;
    const t = setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 20);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        req.resolve(null);
        setReq(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [req]);

  if (!req) return null;

  const cancel = () => {
    req.resolve(null);
    setReq(null);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) return;
    req.resolve(trimmed);
    setReq(null);
  };

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={cancel}
    >
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-panel border border-border rounded-2xl shadow-2xl p-5 space-y-4"
      >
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
            aria-label="Cerrar"
            className="p-1.5 rounded-lg text-secondary hover:text-primary hover:bg-card"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <input
          ref={inputRef}
          type="text"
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
    </div>
  );
};
