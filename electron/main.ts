import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, shell } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ALL_AUDIO_EXTENSIONS,
  ALL_MEDIA_EXTENSIONS,
  ClipExportOptions,
  exportClip,
  getMediaServerPort,
  probeMedia,
  startMediaServer,
  stopMediaServer,
} from './mediaServer';
import {
  extractAndCacheMetadata,
  scanDirectoryGrouped,
  sniffContainerFormat,
} from './mediaScanner';
import { SUBTITLE_EXTENSIONS } from '../src/shared/mediaFormats';

let mainWindow: BrowserWindow | null = null;
const pendingOpenPaths: string[] = [];

function extractMediaPathsFromArgv(argv: string[]): string[] {
  return argv.filter((arg) => {
    if (arg.startsWith('-') || arg.endsWith('.js')) return false;
    try {
      if (!fs.existsSync(arg) || !fs.statSync(arg).isFile()) return false;
      const ext = path.extname(arg).slice(1).toLowerCase();
      return ALL_MEDIA_EXTENSIONS.includes(ext);
    } catch {
      return false;
    }
  });
}

function sendOpenFileToRenderer(filePath: string): void {
  if (!fs.existsSync(filePath)) return;
  const info = toMediaFileInfo(filePath);
  if (mainWindow && !mainWindow.webContents.isLoading()) {
    mainWindow.webContents.send('file:open-external', info);
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  } else {
    pendingOpenPaths.push(filePath);
  }
}

// Single-instance lock for Windows / Linux file associations
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const files = extractMediaPathsFromArgv(argv.slice(1));
    files.forEach(sendOpenFileToRenderer);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

// macOS Finder double-click / "Open With OpenPlay"
app.on('open-file', (event, filePath) => {
  event.preventDefault();
  sendOpenFileToRenderer(filePath);
});

function isDev(): boolean {
  return process.argv.includes('--dev');
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 760,
    minWidth: 680,
    minHeight: 420,
    backgroundColor: '#0b0b0f',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: process.platform === 'darwin' ? { x: 14, y: 12 } : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false, // Allows loading local file:// media directly in the desktop player
    },
    show: false,
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    // Flush any files opened via Finder/Explorer/CLI before window finished loading
    const startupFiles = [...pendingOpenPaths, ...extractMediaPathsFromArgv(process.argv.slice(1))];
    pendingOpenPaths.length = 0;
    const seen = new Set<string>();
    for (const f of startupFiles) {
      if (seen.has(f)) continue;
      seen.add(f);
      mainWindow?.webContents.send('file:open-external', toMediaFileInfo(f));
    }
  });

  mainWindow.on('enter-full-screen', () => {
    mainWindow?.webContents.send('window:fullscreen-changed', true);
  });

  mainWindow.on('leave-full-screen', () => {
    mainWindow?.webContents.send('window:fullscreen-changed', false);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
  }

  if (isDev()) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'));
  }
}

function toMediaFileInfo(filePath: string) {
  const name = path.basename(filePath);
  const ext = path.extname(filePath).slice(1).toLowerCase();
  const isAudio = ALL_AUDIO_EXTENSIONS.includes(ext);
  return {
    id: `${filePath}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    path: filePath,
    url: pathToFileURL(filePath).toString(),
    ext,
    kind: isAudio ? 'audio' : 'video',
  };
}

function collectMediaFromDir(dirPath: string): string[] {
  const results: string[] = [];
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return results;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectMediaFromDir(full));
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).slice(1).toLowerCase();
      if (ALL_MEDIA_EXTENSIONS.includes(ext)) {
        results.push(full);
      }
    }
  }
  return results;
}

ipcMain.handle('dialog:open-media', async () => {
  if (!mainWindow) return [];
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Open Media Files (All Formats)',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'All Media Formats', extensions: [...ALL_MEDIA_EXTENSIONS] },
      { name: 'All Files', extensions: ['*'] },
    ],
  });
  if (res.canceled) return [];
  return res.filePaths.map(toMediaFileInfo);
});

ipcMain.handle('dialog:open-folder', async () => {
  if (!mainWindow) return [];
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Open Media Folder',
    properties: ['openDirectory'],
  });
  if (res.canceled || res.filePaths.length === 0) return [];
  const files = collectMediaFromDir(res.filePaths[0]);
  return files.map(toMediaFileInfo);
});

ipcMain.handle('dialog:open-subtitle', async () => {
  if (!mainWindow) return null;
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Load Subtitle File',
    properties: ['openFile'],
    filters: [
      { name: 'Subtitles', extensions: [...SUBTITLE_EXTENSIONS] },
      { name: 'All Files', extensions: ['*'] },
    ],
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  const filePath = res.filePaths[0];
  const content = await fs.promises.readFile(filePath, 'utf-8');
  return {
    name: path.basename(filePath),
    ext: path.extname(filePath).slice(1).toLowerCase(),
    content,
  };
});

ipcMain.handle('file:find-nearby-subtitles', async (_event, mediaPath: string) => {
  if (!mediaPath) return [];
  try {
    const dir = path.dirname(mediaPath);
    const base = path.basename(mediaPath, path.extname(mediaPath)).toLowerCase();
    const entries = await fs.promises.readdir(dir);
    const matches: Array<{ name: string; ext: string; content: string }> = [];
    for (const entry of entries) {
      const ext = path.extname(entry).slice(1).toLowerCase();
      if (!SUBTITLE_EXTENSIONS.includes(ext)) continue;
      const entryBase = path.basename(entry, path.extname(entry)).toLowerCase();
      if (entryBase === base || entryBase.startsWith(`${base}.`)) {
        const full = path.join(dir, entry);
        const content = await fs.promises.readFile(full, 'utf-8');
        matches.push({ name: entry, ext, content });
      }
    }
    return matches;
  } catch {
    return [];
  }
});

// Natural-sorted sibling media files in the same directory for Folder Auto-Queue
ipcMain.handle('file:list-sibling-media', async (_event, mediaPath: string) => {
  if (!mediaPath) return [];
  try {
    const dir = path.dirname(mediaPath);
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    const files = entries
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .filter((name) => ALL_MEDIA_EXTENSIONS.includes(path.extname(name).slice(1).toLowerCase()))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
    return files.map((name) => toMediaFileInfo(path.join(dir, name)));
  } catch {
    return [];
  }
});

ipcMain.handle('media:get-server-port', () => getMediaServerPort());

ipcMain.handle('media:probe', async (_event, filePath: string) => {
  return probeMedia(filePath);
});

ipcMain.handle('media:scan-directory', async (_event, rootDir: string) => {
  return scanDirectoryGrouped(rootDir);
});

ipcMain.handle('media:extract-metadata', async (_event, filePath: string) => {
  return extractAndCacheMetadata(filePath);
});

ipcMain.handle('media:sniff-header', async (_event, filePath: string) => {
  return sniffContainerFormat(filePath);
});

ipcMain.handle('dialog:save-clip', async (_event, defaultName: string) => {
  if (!mainWindow) return null;
  const res = await dialog.showSaveDialog(mainWindow, {
    title: 'Export Trimmed Clip',
    defaultPath: defaultName,
    filters: [
      { name: 'MP4 Video', extensions: ['mp4'] },
      { name: 'MKV Video', extensions: ['mkv'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  });
  if (res.canceled || !res.filePath) return null;
  return res.filePath;
});

ipcMain.handle('media:export-clip', async (_event, options: ClipExportOptions) => {
  return exportClip(options);
});

ipcMain.handle('shell:show-item', (_event, filePath: string) => {
  if (filePath && fs.existsSync(filePath)) {
    shell.showItemInFolder(filePath);
  }
});

ipcMain.on('log:media-error', (_event, message: string) => {
  console.error(`[OpenPlay MediaError] ${message}`);
});

ipcMain.handle(
  'file:save-screenshot',
  async (_event, payload: { dataUrl: string; filename: string }) => {
    try {
      const picturesDir = path.join(app.getPath('pictures'), 'OpenPlay');
      await fs.promises.mkdir(picturesDir, { recursive: true });
      const base64 = payload.dataUrl.replace(/^data:image\/png;base64,/, '');
      const filePath = path.join(picturesDir, payload.filename);
      await fs.promises.writeFile(filePath, Buffer.from(base64, 'base64'));
      return { ok: true, filePath };
    } catch (err) {
      return { ok: false, error: String(err) };
    }
  }
);

ipcMain.handle('window:toggle-fullscreen', () => {
  if (!mainWindow) return false;
  const next = !mainWindow.isFullScreen();
  mainWindow.setFullScreen(next);
  return next;
});

ipcMain.handle('window:is-fullscreen', () => {
  return mainWindow?.isFullScreen() ?? false;
});

ipcMain.handle('window:set-title', (_event, title: string) => {
  mainWindow?.setTitle(title);
});

ipcMain.handle('window:set-always-on-top', (_event, enabled: boolean) => {
  mainWindow?.setAlwaysOnTop(enabled);
  return mainWindow?.isAlwaysOnTop() ?? false;
});

ipcMain.handle('dialog:save-playlist', async (_event, paths: string[]) => {
  if (!mainWindow || paths.length === 0) return { ok: false };
  const res = await dialog.showSaveDialog(mainWindow, {
    title: 'Save Playlist (.m3u8)',
    defaultPath: 'OpenPlay_Queue.m3u8',
    filters: [{ name: 'M3U8 Playlist', extensions: ['m3u8', 'm3u'] }],
  });
  if (res.canceled || !res.filePath) return { ok: false };
  const lines = ['#EXTM3U', ...paths.filter(Boolean)];
  await fs.promises.writeFile(res.filePath, `${lines.join('\n')}\n`, 'utf-8');
  return { ok: true, filePath: res.filePath };
});

ipcMain.handle('file:parse-playlist', async (_event, playlistPath: string) => {
  try {
    const content = await fs.promises.readFile(playlistPath, 'utf-8');
    const dir = path.dirname(playlistPath);
    const ext = path.extname(playlistPath).slice(1).toLowerCase();
    const rawEntries: string[] = [];

    if (ext === 'xspf') {
      const regex = /<location>([^<]+)<\/location>/gi;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(content)) !== null) {
        let loc = match[1].trim();
        if (loc.startsWith('file://')) {
          try {
            loc = decodeURIComponent(new URL(loc).pathname);
          } catch {
            // keep raw
          }
        }
        rawEntries.push(loc);
      }
    } else {
      for (const line of content.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const resolved = path.isAbsolute(trimmed) ? trimmed : path.resolve(dir, trimmed);
        rawEntries.push(resolved);
      }
    }

    const valid = rawEntries.filter((p) => {
      try {
        return fs.existsSync(p) && fs.statSync(p).isFile();
      } catch {
        return false;
      }
    });
    return valid.map(toMediaFileInfo);
  } catch {
    return [];
  }
});

ipcMain.handle('shell:open-external', (_event, url: string) => {
  if (url.startsWith('https://') || url.startsWith('http://')) {
    return shell.openExternal(url);
  }
  return undefined;
});

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'media',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
]);

// Suppress harmless Chromium ffmpeg_common.cc(970) probe noise in console
app.commandLine.appendSwitch('log-level', '3');

app.whenReady().then(async () => {
  try {
    await startMediaServer();
  } catch (err) {
    console.error('[OpenPlay] Failed to start media server:', err);
  }
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', () => {
  stopMediaServer();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
