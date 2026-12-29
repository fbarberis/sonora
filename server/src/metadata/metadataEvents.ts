export interface MetadataUpdateEvent {
  kind: 'album' | 'artist' | 'track' | 'batch' | 'i18n';
  id?: number;
}

type Listener = (evt: MetadataUpdateEvent) => void;
const listeners = new Set<Listener>();

export function onMetadataUpdated(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function emitMetadataUpdated(evt: MetadataUpdateEvent): void {
  for (const fn of listeners) {
    try {
      fn(evt);
    } catch {
      // ignore listener errors
    }
  }
}
