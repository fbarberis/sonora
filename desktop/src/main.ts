import { app, BrowserWindow, globalShortcut, Tray, Menu, nativeImage } from 'electron';
import { ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';

const CORE_PORT = Number(process.env.SONORA_PORT || 4747);
const CORE_URL = `http://127.0.0.1:${CORE_PORT}`;

let mainWindow: BrowserWindow | null = null;
let coreProcess: ChildProcess | null = null;
let tray: Tray | null = null;
let isQuitting = false;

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
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 880,
    minWidth: 960,
    minHeight: 620,
    backgroundColor: '#181818',
    title: 'Sonora',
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

  mainWindow.on('close', (e) => {
    if (!isQuitting && tray) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createTray() {
  try {
    // Simple 16x16 indigo dot icon
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="14" fill="#6B6ED9"/><circle cx="16" cy="16" r="5" fill="#181818"/></svg>`;
    const icon = nativeImage.createFromDataURL(`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`);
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
  } catch {
    // ignore tray error
  }
}

app.whenReady().then(async () => {
  await startCoreIfNeeded();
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
