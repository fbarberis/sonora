import { contextBridge } from 'electron';

contextBridge.exposeInMainWorld('sonoraDesktop', {
  isElectron: true,
  platform: process.platform,
});
