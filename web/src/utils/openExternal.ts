export function openExternal(url: string): void {
  if (!url) return;
  const desktop = (window as any).sonoraDesktop;
  if (desktop?.openExternal) {
    desktop.openExternal(url).catch(() => {
      window.open(url, '_blank', 'noopener,noreferrer');
    });
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
