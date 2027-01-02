import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export type ToastKind = 'info' | 'success' | 'error';

interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
}

type Listener = (toast: ToastItem) => void;
const listeners = new Set<Listener>();
let nextId = 1;

export function showToast(message: string, kind: ToastKind = 'info'): void {
  const item: ToastItem = { id: nextId++, message, kind };
  for (const fn of listeners) fn(item);
}

export const ToastHost: React.FC = () => {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    const onToast: Listener = (toast) => {
      setItems((prev) => [...prev.slice(-3), toast]);
      window.setTimeout(() => {
        setItems((prev) => prev.filter((it) => it.id !== toast.id));
      }, 4500);
    };
    listeners.add(onToast);
    return () => {
      listeners.delete(onToast);
    };
  }, []);

  if (items.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-relevant="additions text"
      className="fixed bottom-24 right-4 sm:right-6 z-[70] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
    >
      {items.map((toast) => {
        const borderCls =
          toast.kind === 'error'
            ? 'border-lowq/60'
            : toast.kind === 'success'
            ? 'border-highq/60'
            : 'border-border';
        return (
          <div
            key={toast.id}
            role={toast.kind === 'error' ? 'alert' : 'status'}
            aria-live={toast.kind === 'error' ? 'assertive' : 'polite'}
            className={`pointer-events-auto flex items-start gap-2.5 px-4 py-3 rounded-2xl bg-panel/95 backdrop-blur-md border ${borderCls} shadow-2xl text-primary text-xs leading-relaxed`}
          >
            {toast.kind === 'error' ? (
              <AlertCircle className="w-4 h-4 text-lowq shrink-0 mt-0.5" />
            ) : toast.kind === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-highq shrink-0 mt-0.5" />
            ) : (
              <Info className="w-4 h-4 text-accent shrink-0 mt-0.5" />
            )}
            <span className="flex-1 min-w-0 break-words">{toast.message}</span>
            <button
              onClick={() => setItems((prev) => prev.filter((it) => it.id !== toast.id))}
              className="text-secondary hover:text-primary shrink-0 p-0.5 -mr-1"
              aria-label="Dismiss"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
