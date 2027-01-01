import { contextBridge, ipcRenderer, webUtils } from 'electron';

export interface MediaFileInfo {
  id: string;
  name: string;
  path: string;
  url: string;
  ext: string;
  kind: 'video' | 'audio';
}

export interface SubtitleFileInfo {
  name: string;
  ext: string;
  content: string;
}

export interface MediaProbeInfo {
  duration: number;
  videoCodec: string | null;
  audioCodec: string | null;
  width: number;
  height: number;
  pixFmt: string | null;
  canCopyVideo: boolean;
  isAudioOnly: boolean;
  audioTracks: Array<{ index: number; codec: string; language: string; title: string }>;
  subtitleTracks: Array<{ index: number; codec: string; language: string; title: string }>;
  chapters: Array<{ index: number; title: string; startTime: number; endTime: number }>;
}

const api = {
  openMediaDialog: (): Promise<MediaFileInfo[]> => ipcRenderer.invoke('dialog:open-media'),
  openFolderDialog: (): Promise<MediaFileInfo[]> => ipcRenderer.invoke('dialog:open-folder'),
  openSubtitleDialog: (): Promise<SubtitleFileInfo | null> => ipcRenderer.invoke('dialog:open-subtitle'),
  findNearbySubtitles: (mediaPath: string): Promise<SubtitleFileInfo[]> =>
    ipcRenderer.invoke('file:find-nearby-subtitles', mediaPath),
  listSiblingMedia: (mediaPath: string): Promise<MediaFileInfo[]> =>
    ipcRenderer.invoke('file:list-sibling-media', mediaPath),
  listSystemMedia: (
    category: 'videos' | 'music' | 'downloads' | 'screenshots'
  ): Promise<Array<Omit<MediaFileInfo, 'kind'> & { kind: 'video' | 'audio' | 'image' }>> =>
    ipcRenderer.invoke('file:list-system-media', category),
  getMediaServerPort: (): Promise<number> => ipcRenderer.invoke('media:get-server-port'),
  probeMedia: (filePath: string): Promise<MediaProbeInfo> => ipcRenderer.invoke('media:probe', filePath),
  generateAutoSubtitles: (payload: {
    mediaPath: string;
    language?: string;
  }): Promise<{
    ok: boolean;
    needsInstall?: boolean;
    name?: string;
    ext?: string;
    content?: string;
    subtitlePath?: string;
    language?: string;
    error?: string;
  }> => ipcRenderer.invoke('media:generate-auto-subtitles', payload),
  onAutoSubtitleProgress: (
    callback: (progress: {
      stage: string;
      message: string;
      percent?: number;
    }) => void
  ) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      progress: { stage: string; message: string; percent?: number }
    ) => callback(progress);
    ipcRenderer.on('sub:auto-progress', handler);
    return () => {
      ipcRenderer.removeListener('sub:auto-progress', handler);
    };
  },
  scanDirectory: (rootDir: string) => ipcRenderer.invoke('media:scan-directory', rootDir),
  extractMetadata: (filePath: string) => ipcRenderer.invoke('media:extract-metadata', filePath),
  sniffHeader: (filePath: string): Promise<string | null> => ipcRenderer.invoke('media:sniff-header', filePath),
  saveClipDialog: (defaultName: string): Promise<string | null> =>
    ipcRenderer.invoke('dialog:save-clip', defaultName),
  exportClip: (options: {
    inputPath: string;
    outputPath: string;
    startSeconds: number;
    endSeconds: number;
    mode: 'fast' | 'accurate';
  }): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('media:export-clip', options),
  showItemInFolder: (filePath: string): Promise<void> => ipcRenderer.invoke('shell:show-item', filePath),
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke('shell:open-external', url),
  logMediaError: (message: string): void => ipcRenderer.send('log:media-error', message),
  saveScreenshot: (payload: {
    dataUrl: string;
    filename: string;
  }): Promise<{ ok: boolean; filePath?: string; error?: string }> =>
    ipcRenderer.invoke('file:save-screenshot', payload),
  toggleFullscreen: (): Promise<boolean> => ipcRenderer.invoke('window:toggle-fullscreen'),
  isFullscreen: (): Promise<boolean> => ipcRenderer.invoke('window:is-fullscreen'),
  setTitle: (title: string): Promise<void> => ipcRenderer.invoke('window:set-title', title),
  setAlwaysOnTop: (enabled: boolean): Promise<boolean> =>
    ipcRenderer.invoke('window:set-always-on-top', enabled),
  savePlaylist: (paths: string[]): Promise<{ ok: boolean; filePath?: string }> =>
    ipcRenderer.invoke('dialog:save-playlist', paths),
  parsePlaylist: (playlistPath: string): Promise<MediaFileInfo[]> =>
    ipcRenderer.invoke('file:parse-playlist', playlistPath),
  onFullscreenChanged: (callback: (isFullscreen: boolean) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, value: boolean) => callback(value);
    ipcRenderer.on('window:fullscreen-changed', handler);
    return () => {
      ipcRenderer.removeListener('window:fullscreen-changed', handler);
    };
  },
  onOpenExternalFile: (callback: (item: MediaFileInfo) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, item: MediaFileInfo) => callback(item);
    ipcRenderer.on('file:open-external', handler);
    return () => {
      ipcRenderer.removeListener('file:open-external', handler);
    };
  },
  onMenuAction: (callback: (action: string) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, action: string) => callback(action);
    ipcRenderer.on('menu:action', handler);
    return () => {
      ipcRenderer.removeListener('menu:action', handler);
    };
  },
  getPathForFile: (file: File): string => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return '';
    }
  },
  platform: process.platform,
};

contextBridge.exposeInMainWorld('openplay', api);

export type OpenPlayAPI = typeof api;
