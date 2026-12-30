import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('sonoraDesktop', {
  isElectron: true,
  platform: process.platform,
  installUpdate: (filePath: string) => ipcRenderer.invoke('sonora:install-update', filePath),
  openExternal: (url: string) => ipcRenderer.invoke('sonora:open-external', url),
  pickFolder: () => ipcRenderer.invoke('sonora:pick-folder'),
});
