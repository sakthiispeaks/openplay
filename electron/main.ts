import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, shell } from 'electron';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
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
import { generateAutoSubtitles } from './autoSubtitles';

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

    // Show "What's New" once after installing a new version, and silently check for newer updates
    setTimeout(() => {
      void (async () => {
        const showedWhatsNew = await showWhatsNewIfUpdated();
        if (!showedWhatsNew) {
          await checkForAppUpdates(true);
        }
      })();
    }, 1500);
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

function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

interface GithubReleaseAsset {
  name: string;
  browser_download_url: string;
}

function pickPlatformAsset(assets: GithubReleaseAsset[]): GithubReleaseAsset | undefined {
  const arch = process.arch;
  if (process.platform === 'darwin') {
    if (arch === 'arm64') {
      return assets.find((a) => /arm64.*mac\.zip$/i.test(a.name))
        ?? assets.find((a) => /arm64.*\.zip$/i.test(a.name));
    }
    return assets.find((a) => /-mac\.zip$/i.test(a.name) && !/arm64/i.test(a.name))
      ?? assets.find((a) => /\.zip$/i.test(a.name) && !/arm64/i.test(a.name));
  }
  if (process.platform === 'win32') {
    return assets.find((a) => /\.exe$/i.test(a.name) && !/portable/i.test(a.name))
      ?? assets.find((a) => /\.exe$/i.test(a.name));
  }
  if (process.platform === 'linux') {
    if (arch === 'arm64') {
      return assets.find((a) => /arm64.*\.AppImage$/i.test(a.name));
    }
    return assets.find((a) => /\.AppImage$/i.test(a.name) && !/arm64/i.test(a.name))
      ?? assets.find((a) => /\.AppImage$/i.test(a.name));
  }
  return undefined;
}

async function downloadAndInstallUpdate(
  asset: GithubReleaseAsset,
  version: string,
  showBox: (opts: Electron.MessageBoxOptions) => Promise<Electron.MessageBoxReturnValue>
): Promise<void> {
  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'openplay-update-'));
  const destFile = path.join(tmpDir, asset.name);

  if (mainWindow) {
    mainWindow.setTitle(`OpenPlay — Downloading v${version}…`);
  }

  const res = await fetch(asset.browser_download_url, {
    headers: { 'User-Agent': `OpenPlay/${app.getVersion()}` },
    redirect: 'follow',
  });
  if (!res.ok || !res.body) {
    throw new Error(`Download failed (HTTP ${res.status})`);
  }

  await pipeline(
    Readable.fromWeb(res.body as unknown as import('node:stream/web').ReadableStream),
    fs.createWriteStream(destFile)
  );

  if (process.platform === 'darwin') {
    const extractDir = path.join(tmpDir, 'extracted');
    await fs.promises.mkdir(extractDir, { recursive: true });
    await new Promise<void>((resolve, reject) => {
      const unzip = spawn('/usr/bin/ditto', ['-xk', destFile, extractDir]);
      unzip.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ditto exited ${code}`))));
      unzip.on('error', reject);
    });

    const newAppPath = path.join(extractDir, 'OpenPlay.app');
    if (!fs.existsSync(newAppPath)) {
      throw new Error('OpenPlay.app not found inside downloaded archive.');
    }

    // Replace the currently running .app bundle safely after quit
    const currentAppPath = app.isPackaged
      ? path.resolve(process.execPath, '..', '..', '..')
      : '/Applications/OpenPlay.app';
    const targetApp = currentAppPath.endsWith('.app') ? currentAppPath : '/Applications/OpenPlay.app';

    const scriptPath = path.join(tmpDir, 'apply-update.sh');
    const script = `#!/bin/sh
PID=$1
while kill -0 "$PID" 2>/dev/null; do sleep 0.2; done
rm -rf "${targetApp}"
cp -R "${newAppPath}" "${targetApp}"
xattr -cr "${targetApp}" 2>/dev/null || true
open "${targetApp}"
rm -rf "${tmpDir}"
`;
    await fs.promises.writeFile(scriptPath, script, { mode: 0o755 });

    const updater = spawn('/bin/sh', [scriptPath, String(process.pid)], {
      detached: true,
      stdio: 'ignore',
    });
    updater.unref();
    app.quit();
    return;
  }

  if (process.platform === 'win32') {
    const installer = spawn(destFile, ['/S'], {
      detached: true,
      stdio: 'ignore',
    });
    installer.unref();
    app.quit();
    return;
  }

  if (process.platform === 'linux') {
    await fs.promises.chmod(destFile, 0o755);
    const appImagePath = process.env.APPIMAGE;
    if (appImagePath && fs.existsSync(appImagePath)) {
      const scriptPath = path.join(tmpDir, 'apply-update.sh');
      const script = `#!/bin/sh
PID=$1
while kill -0 "$PID" 2>/dev/null; do sleep 0.2; done
cp -f "${destFile}" "${appImagePath}"
chmod +x "${appImagePath}"
"${appImagePath}" &
rm -rf "${tmpDir}"
`;
      await fs.promises.writeFile(scriptPath, script, { mode: 0o755 });
      spawn('/bin/sh', [scriptPath, String(process.pid)], {
        detached: true,
        stdio: 'ignore',
      }).unref();
      app.quit();
      return;
    }
    await shell.openPath(destFile);
    await showBox({
      type: 'info',
      title: 'Update Downloaded',
      message: `OpenPlay v${version} downloaded`,
      detail: `Saved to ${destFile}.`,
      buttons: ['OK'],
    });
  }
}

const FALLBACK_WHATS_NEW = [
  '• Open Network Stream (Cmd/Ctrl+N) for direct video, audio & HLS URLs',
  '• Animated Audio Visualizer when playing music tracks',
  '• List / Grid view toggle inside My Videos & Downloads',
  '• Subtitle Color & Font picker + 1-click OpenSubtitles search',
  '• Remembered per-video settings (aspect, zoom, audio track & delays)',
  '• Built-in cross-platform auto-updater & launch update notifications',
].join('\n');

async function showWhatsNewIfUpdated(): Promise<boolean> {
  const currentVersion = app.getVersion();
  const metaPath = path.join(app.getPath('userData'), 'openplay-meta.json');
  let lastSeenVersion: string | null = null;

  try {
    if (fs.existsSync(metaPath)) {
      const parsed = JSON.parse(await fs.promises.readFile(metaPath, 'utf-8')) as {
        lastSeenVersion?: string;
      };
      lastSeenVersion = parsed.lastSeenVersion ?? null;
    }
  } catch {
    lastSeenVersion = null;
  }

  if (lastSeenVersion === currentVersion) return false;

  // Persist immediately so the dialog only shows once per installed version
  try {
    await fs.promises.mkdir(path.dirname(metaPath), { recursive: true });
    await fs.promises.writeFile(
      metaPath,
      JSON.stringify({ lastSeenVersion: currentVersion }, null, 2),
      'utf-8'
    );
  } catch {
    // non-fatal
  }

  let notes = FALLBACK_WHATS_NEW;
  try {
    const res = await fetch(
      `https://api.github.com/repos/sakthiispeaks/openplay/releases/tags/v${currentVersion}`,
      {
        headers: {
          'User-Agent': `OpenPlay/${currentVersion}`,
          Accept: 'application/vnd.github+json',
        },
      }
    );
    if (res.ok) {
      const data = (await res.json()) as { body?: string };
      const cleaned = (data.body ?? '')
        .replace(/Full Changelog:.*$/gim, '')
        .replace(/\r?\n{3,}/g, '\n\n')
        .trim();
      if (cleaned) notes = cleaned;
    }
  } catch {
    // keep built-in fallback notes
  }

  const showBox = (opts: Electron.MessageBoxOptions) =>
    mainWindow ? dialog.showMessageBox(mainWindow, opts) : dialog.showMessageBox(opts);

  await showBox({
    type: 'info',
    title: `What's New in OpenPlay v${currentVersion}`,
    message: `Welcome to OpenPlay v${currentVersion}!`,
    detail: `Here's what's new in this version:\n\n${notes}`,
    buttons: ['Got it'],
    defaultId: 0,
  });
  return true;
}

async function checkForAppUpdates(silent = false): Promise<void> {
  const currentVersion = app.getVersion();
  const releasesUrl = 'https://github.com/sakthiispeaks/openplay/releases';
  const showBox = (opts: Electron.MessageBoxOptions) =>
    mainWindow ? dialog.showMessageBox(mainWindow, opts) : dialog.showMessageBox(opts);

  try {
    const res = await fetch('https://api.github.com/repos/sakthiispeaks/openplay/releases/latest', {
      headers: {
        'User-Agent': `OpenPlay/${currentVersion}`,
        Accept: 'application/vnd.github+json',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      tag_name?: string;
      html_url?: string;
      body?: string;
      assets?: GithubReleaseAsset[];
    };
    const latestTag = data.tag_name ?? '';
    const latestClean = latestTag.replace(/^v/i, '');
    const targetUrl = data.html_url || releasesUrl;

    if (latestClean && compareVersions(latestClean, currentVersion) > 0) {
      const asset = pickPlatformAsset(data.assets ?? []);
      const releaseNotes = (data.body ?? '')
        .replace(/Full Changelog:.*$/gim, '')
        .trim();
      const notesPreview = releaseNotes ? `\n\nWhat's new:\n${releaseNotes}` : '';
      const choice = await showBox({
        type: 'info',
        title: 'Update Available',
        message: `OpenPlay v${latestClean} is available!`,
        detail: asset
          ? `You are using v${currentVersion}. Click "Download & Install" to automatically download, install, and restart OpenPlay.${notesPreview}`
          : `You are using v${currentVersion}. Download the latest release from GitHub to update.${notesPreview}`,
        buttons: [asset ? 'Download & Install' : 'Open Download Page', 'Later'],
        defaultId: 0,
        cancelId: 1,
      });

      if (choice.response === 0) {
        if (asset) {
          try {
            await downloadAndInstallUpdate(asset, latestClean, showBox);
          } catch (err) {
            if (mainWindow) mainWindow.setTitle('OpenPlay');
            const fallback = await showBox({
              type: 'error',
              title: 'Auto-Update Failed',
              message: 'Could not install the update automatically.',
              detail: `${String(err)}\n\nYou can download it manually from GitHub Releases.`,
              buttons: ['Open Releases Page', 'Close'],
              defaultId: 0,
              cancelId: 1,
            });
            if (fallback.response === 0) {
              await shell.openExternal(targetUrl);
            }
          }
        } else {
          await shell.openExternal(targetUrl);
        }
      }
    } else if (!silent) {
      await showBox({
        type: 'info',
        title: 'No Updates Available',
        message: `You're up to date!`,
        detail: `OpenPlay v${currentVersion} is the latest version.`,
        buttons: ['OK'],
      });
    }
  } catch {
    if (silent) return;
    const choice = await showBox({
      type: 'warning',
      title: 'Update Check Failed',
      message: 'Could not check for updates right now.',
      detail: 'Please check your internet connection or visit the OpenPlay Releases page on GitHub.',
      buttons: ['Open Releases Page', 'Close'],
      defaultId: 0,
      cancelId: 1,
    });
    if (choice.response === 0) {
      await shell.openExternal(releasesUrl);
    }
  }
}

function buildMacApplicationMenu(): void {
  const send = (action: string) => {
    mainWindow?.webContents.send('menu:action', action);
  };

  app.setAboutPanelOptions({
    applicationName: 'OpenPlay',
    applicationVersion: app.getVersion(),
    version: app.getVersion(),
    copyright: '© 2026 sakthiispeaks • MIT License',
    credits: 'Open-source, ad-free, offline-first desktop media player.',
    website: 'https://github.com/sakthiispeaks/openplay',
  });

  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: app.name || 'OpenPlay',
      submenu: [
        { role: 'about', label: 'About OpenPlay' },
        {
          label: 'Check for Updates…',
          click: () => {
            void checkForAppUpdates();
          },
        },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide', label: 'Hide OpenPlay' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit', label: 'Quit OpenPlay' },
      ],
    },
    {
      label: 'File',
      submenu: [
        { label: 'Open Media…', accelerator: 'CmdOrCtrl+O', click: () => send('file:open-media') },
        { label: 'Open Folder…', accelerator: 'CmdOrCtrl+Shift+O', click: () => send('file:open-folder') },
        { label: 'Open Network Stream…', accelerator: 'CmdOrCtrl+N', click: () => send('file:open-url') },
        { type: 'separator' },
        { label: 'Save Playlist (.m3u8)…', click: () => send('file:save-playlist') },
        { type: 'separator' },
        { role: 'close', label: 'Close Window' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { label: 'Playlist', accelerator: 'Q', click: () => send('view:playlist') },
        { label: 'Studio EQ & Video', accelerator: 'E', click: () => send('view:studio') },
        { label: 'Clip Cutter', accelerator: 'X', click: () => send('view:clip') },
        { label: 'Media Info Inspector', accelerator: 'I', click: () => send('view:media-info') },
        { type: 'separator' },
        { label: 'Picture-in-Picture', accelerator: 'Alt+P', click: () => send('view:pip') },
        { role: 'togglefullscreen', label: 'Toggle Full Screen' },
      ],
    },
    {
      label: 'Playback',
      submenu: [
        { label: 'Play / Pause', click: () => send('playback:toggle-play') },
        { label: 'Stop & Return Home', click: () => send('playback:stop') },
        { type: 'separator' },
        { label: 'Previous', click: () => send('playback:prev') },
        { label: 'Next', click: () => send('playback:next') },
        { type: 'separator' },
        { label: 'Jump Forward (+10s)', click: () => send('playback:seek-forward') },
        { label: 'Jump Backward (−10s)', click: () => send('playback:seek-backward') },
        { type: 'separator' },
        { label: 'Normal Speed (1×)', click: () => send('playback:speed-reset') },
        { label: 'Toggle Loop', click: () => send('playback:toggle-loop') },
      ],
    },
    {
      label: 'Audio',
      submenu: [
        { label: 'Increase Volume (+10%)', click: () => send('audio:vol-up') },
        { label: 'Decrease Volume (−10%)', click: () => send('audio:vol-down') },
        { label: 'Mute', click: () => send('audio:mute') },
        { type: 'separator' },
        { label: 'Audio Delay +50ms', click: () => send('audio:delay-up') },
        { label: 'Audio Delay −50ms', click: () => send('audio:delay-down') },
        { label: 'Reset Audio Delay', click: () => send('audio:delay-reset') },
      ],
    },
    {
      label: 'Video',
      submenu: [
        { label: 'Cycle Aspect Ratio', click: () => send('video:aspect') },
        { label: 'Cycle Crop / Zoom', click: () => send('video:zoom') },
        { label: 'Rotate 90°', click: () => send('video:rotate') },
        { label: 'Flip Horizontal', click: () => send('video:mirror') },
        { type: 'separator' },
        { label: 'Take Screenshot', click: () => send('video:screenshot') },
      ],
    },
    {
      label: 'Subtitles',
      submenu: [
        { label: 'Toggle Subtitles', click: () => send('sub:toggle') },
        { label: 'Add Subtitle File…', click: () => send('sub:load') },
        { label: 'Generate Auto-Subtitles (tinyasr AI)…', click: () => send('sub:auto-generate') },
        { label: 'Search Online Subtitles…', click: () => send('sub:search-online') },
        { type: 'separator' },
        { label: 'Subtitle Delay +50ms', click: () => send('sub:delay-up') },
        { label: 'Subtitle Delay −50ms', click: () => send('sub:delay-down') },
        { label: 'Reset Subtitle Delay', click: () => send('sub:delay-reset') },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { type: 'separator' },
        { role: 'front' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        { label: 'Keyboard Shortcuts', click: () => send('help:shortcuts') },
        {
          label: 'Check for Updates…',
          click: () => {
            void checkForAppUpdates();
          },
        },
        { type: 'separator' },
        {
          label: 'OpenPlay on GitHub',
          click: () => {
            void shell.openExternal('https://github.com/sakthiispeaks/openplay');
          },
        },
        {
          label: 'Donate (Buy Me a Coffee)…',
          click: () => {
            void shell.openExternal('https://buymeacoffee.com/sakthiispeaks');
          },
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

if (process.platform === 'darwin') {
    buildMacApplicationMenu();
  } else {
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

ipcMain.handle(
  'file:list-system-media',
  async (_event, category: 'videos' | 'music' | 'downloads' | 'screenshots') => {
    try {
      let targetDir = '';
      if (category === 'videos') targetDir = app.getPath('videos');
      else if (category === 'music') targetDir = app.getPath('music');
      else if (category === 'downloads') targetDir = app.getPath('downloads');
      else if (category === 'screenshots') targetDir = path.join(app.getPath('pictures'), 'OpenPlay');

      if (!targetDir || !fs.existsSync(targetDir)) return [];

      if (category === 'screenshots') {
        const entries = await fs.promises.readdir(targetDir, { withFileTypes: true });
        return entries
          .filter((e) => e.isFile() && !e.name.startsWith('.'))
          .map((e) => e.name)
          .filter((name) => /\.(png|jpe?g|webp|gif)$/i.test(name))
          .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
          .slice(0, 120)
          .map((name) => {
            const full = path.join(targetDir, name);
            return {
              id: `shot-${full}`,
              name,
              path: full,
              url: pathToFileURL(full).toString(),
              ext: path.extname(name).slice(1).toLowerCase(),
              kind: 'image' as const,
            };
          });
      }

      const entries = await fs.promises.readdir(targetDir, { withFileTypes: true });
      const results: string[] = [];
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue;
        const full = path.join(targetDir, entry.name);
        if (entry.isFile()) {
          const ext = path.extname(entry.name).slice(1).toLowerCase();
          if (category === 'music') {
            if (ALL_AUDIO_EXTENSIONS.includes(ext)) results.push(full);
          } else if (ALL_MEDIA_EXTENSIONS.includes(ext)) {
            results.push(full);
          }
        } else if (entry.isDirectory()) {
          // One-level scan for responsiveness inside large system folders
          try {
            const subEntries = await fs.promises.readdir(full, { withFileTypes: true });
            for (const sub of subEntries) {
              if (!sub.isFile() || sub.name.startsWith('.')) continue;
              const ext = path.extname(sub.name).slice(1).toLowerCase();
              const subFull = path.join(full, sub.name);
              if (category === 'music') {
                if (ALL_AUDIO_EXTENSIONS.includes(ext)) results.push(subFull);
              } else if (ALL_MEDIA_EXTENSIONS.includes(ext)) {
                results.push(subFull);
              }
            }
          } catch {
            // ignore unreadable subfolder
          }
        }
        if (results.length >= 200) break;
      }

      results.sort((a, b) =>
        path.basename(a).localeCompare(path.basename(b), undefined, {
          numeric: true,
          sensitivity: 'base',
        })
      );
      return results.slice(0, 200).map(toMediaFileInfo);
    } catch {
      return [];
    }
  }
);

ipcMain.handle('media:get-server-port', () => getMediaServerPort());

ipcMain.handle('media:probe', async (_event, filePath: string) => {
  return probeMedia(filePath);
});

ipcMain.handle(
  'media:generate-auto-subtitles',
  async (event, payload: { mediaPath: string; language?: string }) => {
    return generateAutoSubtitles({
      mediaPath: payload.mediaPath,
      language: payload.language,
      userDataDir: app.getPath('userData'),
      onProgress: (progress) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('sub:auto-progress', progress);
        }
      },
    });
  }
);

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
