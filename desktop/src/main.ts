import { app, BrowserWindow, globalShortcut, Tray, Menu, nativeImage, ipcMain, shell, dialog } from 'electron';
import { ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const CORE_PORT = Number(process.env.SONORA_PORT || 4747);
const CORE_URL = `http://127.0.0.1:${CORE_PORT}`;

let mainWindow: BrowserWindow | null = null;
let coreProcess: ChildProcess | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let closeBehavior: 'minimize_tray' | 'quit' = 'minimize_tray';

function getAssetPath(fileName: string): string {
  const candidates = [
    app.isPackaged ? path.join(process.resourcesPath, 'assets', fileName) : '',
    path.resolve(__dirname, '../assets', fileName),
    path.resolve(__dirname, '../../desktop/assets', fileName),
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return path.resolve(__dirname, '../assets', fileName);
}

function loadAppIcon(forTray = false): Electron.NativeImage {
  const preferred = process.platform === 'win32' ? 'icon.ico' : 'icon.png';
  const fallback = preferred === 'icon.ico' ? 'icon.png' : 'icon.ico';
  let img = nativeImage.createFromPath(getAssetPath(preferred));
  if (img.isEmpty()) {
    img = nativeImage.createFromPath(getAssetPath(fallback));
  }
  if (!img.isEmpty() && forTray && process.platform !== 'win32') {
    img = img.resize({ width: 32, height: 32 });
  }
  return img;
}

function refreshCloseBehavior(): Promise<void> {
  return new Promise((resolve) => {
    const req = http.get(`${CORE_URL}/api/settings`, { timeout: 1500 }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          const val = parsed?.settings?.desktop_close_behavior;
          if (val === 'quit' || val === 'minimize_tray') {
            closeBehavior = val;
          }
        } catch {
          // keep current
        }
        resolve();
      });
    });
    req.on('error', () => resolve());
    req.on('timeout', () => {
      req.destroy();
      resolve();
    });
  });
}

function checkHealth(): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(`${CORE_URL}/api/health`, { timeout: 1000 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForCore(timeoutMs = 30000): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await checkHealth()) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

function startCoreIfNeeded(): Promise<boolean> {
  return checkHealth().then((alive) => {
    if (alive) return true;
    if (app.isPackaged) {
      const serverEntry = path.join(process.resourcesPath, 'server', 'dist', 'index.js');
      const webDir = path.join(process.resourcesPath, 'web');
      const dataDir = path.join(app.getPath('userData'), 'data');
      const binDir = path.join(process.resourcesPath, 'bin');
      fs.mkdirSync(dataDir, { recursive: true });
      const mpvExe = path.join(binDir, process.platform === 'win32' ? 'mpv.exe' : 'mpv');
      const pathSep = process.platform === 'win32' ? ';' : ':';
      const env: NodeJS.ProcessEnv = {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1',
        SONORA_PORT: String(CORE_PORT),
        SONORA_DATA_DIR: dataDir,
        SONORA_WEB_DIR: webDir,
        PATH: fs.existsSync(binDir) ? `${binDir}${pathSep}${process.env.PATH || ''}` : process.env.PATH,
        ...(fs.existsSync(mpvExe) ? { MPV_PATH: mpvExe } : {}),
      };
      coreProcess = spawn(process.execPath, [serverEntry], {
        cwd: dataDir,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } else {
      const serverEntry = path.resolve(__dirname, '../../server/dist/index.js');
      const serverCwd = path.resolve(__dirname, '../..');
      // Spawn with system Node so node:sqlite works cleanly with zero Electron ABI friction
      coreProcess = spawn('node', [serverEntry], {
        cwd: serverCwd,
        env: { ...process.env, SONORA_PORT: String(CORE_PORT) },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
    }
    coreProcess.stderr?.on('data', (chunk) => {
      console.error('[Sonora Core]', chunk.toString().trim());
    });
    coreProcess.on('exit', () => {
      coreProcess = null;
    });
    return waitForCore();
  });
}

function sendZoneAction(action: string) {
  const data = JSON.stringify({ action });
  const req = http.request(`${CORE_URL}/api/zones/wasapi-default/control`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) },
  });
  req.on('error', () => {});
  req.write(data);
  req.end();
}

function createWindow() {
  const winIcon = loadAppIcon(false);
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 880,
    minWidth: 960,
    minHeight: 620,
    backgroundColor: '#181818',
    title: 'Sonora',
    icon: winIcon.isEmpty() ? undefined : winIcon,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  let loadRetries = 0;
  mainWindow.webContents.on('did-fail-load', (_event, errorCode) => {
    if (errorCode === -102 && loadRetries < 15) {
      loadRetries++;
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.loadURL(CORE_URL);
        }
      }, 1000);
    }
  });

  mainWindow.loadURL(CORE_URL);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url) && !url.startsWith(CORE_URL)) {
      shell.openExternal(url).catch(() => {});
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  mainWindow.on('blur', () => {
    refreshCloseBehavior().catch(() => {});
  });

  mainWindow.on('focus', () => {
    refreshCloseBehavior().catch(() => {});
  });

  mainWindow.on('close', (e) => {
    if (!isQuitting && tray && closeBehavior === 'minimize_tray') {
      e.preventDefault();
      mainWindow?.hide();
      return;
    }
    isQuitting = true;
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createTray() {
  try {
    const icon = loadAppIcon(true);
    if (icon.isEmpty()) {
      console.warn('[Sonora Desktop] Tray icon image is empty; check desktop/assets/icon.ico and icon.png');
      return;
    }
    tray = new Tray(icon);
    tray.setToolTip('Sonora Core');
    const menu = Menu.buildFromTemplate([
      { label: 'Abrir Sonora', click: () => { mainWindow?.show(); mainWindow?.focus(); } },
      { label: 'Play / Pause', click: () => sendZoneAction('toggle') },
      { label: 'Siguiente', click: () => sendZoneAction('next') },
      { type: 'separator' },
      { label: 'Salir', click: () => { isQuitting = true; app.quit(); } },
    ]);
    tray.setContextMenu(menu);
    tray.on('double-click', () => {
      mainWindow?.show();
      mainWindow?.focus();
    });
  } catch (err) {
    console.warn('[Sonora Desktop] Failed to create tray icon:', err);
  }
}

app.whenReady().then(async () => {
  ipcMain.handle('sonora:open-external', async (_e, url: string) => {
    if (typeof url !== 'string' || !/^https:\/\//i.test(url)) {
      return { ok: false, error: 'Only https:// URLs are allowed' };
    }
    await shell.openExternal(url);
    return { ok: true };
  });

  ipcMain.handle('sonora:pick-folder', async () => {
    const res = mainWindow
      ? await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory'] })
      : await dialog.showOpenDialog({ properties: ['openDirectory'] });
    if (res.canceled || !res.filePaths[0]) return null;
    return res.filePaths[0];
  });

  ipcMain.handle('sonora:install-update', async (_e, filePath: string) => {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      return { ok: false, error: 'Invalid installer path' };
    }
    const updatesRoot = path.resolve(os.tmpdir(), 'sonora-updates');
    const resolvedPath = path.resolve(filePath);
    if (!fs.existsSync(updatesRoot) || !fs.existsSync(resolvedPath)) {
      return { ok: false, error: 'Installer file not found' };
    }
    let realRoot: string;
    let realTarget: string;
    try {
      realRoot = fs.realpathSync.native(updatesRoot);
      realTarget = fs.realpathSync.native(resolvedPath);
    } catch {
      return { ok: false, error: 'Installer path outside updates directory' };
    }
    const relCheck = path.relative(realRoot, realTarget);
    if (!relCheck || relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
      return { ok: false, error: 'Installer path outside updates directory' };
    }

    if (process.platform === 'win32') {
      const child = spawn(resolvedPath, [], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
      isQuitting = true;
      if (coreProcess) {
        coreProcess.kill('SIGTERM');
        coreProcess = null;
      }
      setTimeout(() => app.quit(), 400);
      return { ok: true };
    }

    const openErr = await shell.openPath(resolvedPath);
    if (openErr) {
      return { ok: false, error: openErr };
    }
    return { ok: true };
  });

  await startCoreIfNeeded();
  await refreshCloseBehavior();
  setInterval(() => {
    refreshCloseBehavior().catch(() => {});
  }, 15000);
  createTray();
  createWindow();

  globalShortcut.register('MediaPlayPause', () => sendZoneAction('toggle'));
  globalShortcut.register('MediaNextTrack', () => sendZoneAction('next'));
  globalShortcut.register('MediaPreviousTrack', () => sendZoneAction('prev'));
});

app.on('before-quit', () => {
  isQuitting = true;
  globalShortcut.unregisterAll();
  if (coreProcess) {
    coreProcess.kill('SIGTERM');
    coreProcess = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && isQuitting) {
    app.quit();
  }
});
