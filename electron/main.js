const path = require('path');
const fs = require('fs');
const { app, BrowserWindow, ipcMain, shell, session } = require('electron');

const CHROME_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const DEV_SERVER_URL = 'http://localhost:5173';
const isDevMode = process.argv.includes('--dev') || process.env.PULSE_DEV === '1';

let mainWindow = null;
let cacheInitialized = false;

let aggregatorMod = null;
let articleReaderMod = null;
let cacheMod = null;

function safeRequire(label, relPath) {
  try {
    return require(relPath);
  } catch (err) {
    console.error(`[main] Failed to load ${label} (${relPath}):`, err && err.message ? err.message : err);
    return null;
  }
}

function getAggregator() {
  if (!aggregatorMod) {
    aggregatorMod = safeRequire('news/aggregator', './news/aggregator');
  }
  return aggregatorMod;
}

function getArticleReader() {
  if (!articleReaderMod) {
    articleReaderMod = safeRequire('news/articleReader', './news/articleReader');
  }
  return articleReaderMod;
}

function getCacheModule() {
  if (!cacheMod) {
    cacheMod = safeRequire('news/cache', './news/cache');
  }
  return cacheMod;
}

function ensureCacheInitialized() {
  if (cacheInitialized) return true;
  const cache = getCacheModule();
  if (!cache || typeof cache.initCache !== 'function') {
    return false;
  }
  try {
    cache.initCache(app.getPath('userData'));
    cacheInitialized = true;
    return true;
  } catch (err) {
    console.error('[main] Failed to initialize cache:', err && err.message ? err.message : err);
    return false;
  }
}

function isSafeExternalUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function setHeaderCaseInsensitive(headers, targetKey, value) {
  const lower = targetKey.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) {
      delete headers[key];
    }
  }
  headers[targetKey] = value;
}

function configureImageRequestHeaders() {
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['http://*/*', 'https://*/*'] },
    (details, callback) => {
      if (details.resourceType === 'image') {
        const headers = { ...details.requestHeaders };
        try {
          const parsed = new URL(details.url);
          if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            setHeaderCaseInsensitive(headers, 'Referer', `${parsed.origin}/`);
            setHeaderCaseInsensitive(headers, 'User-Agent', CHROME_USER_AGENT);
          }
        } catch {
          // Leave headers untouched if URL cannot be parsed
        }
        callback({ requestHeaders: headers });
        return;
      }
      callback({ requestHeaders: details.requestHeaders });
    }
  );
}

function registerIpcHandlers() {
  ipcMain.handle('pulse:get-news', async (_event, options) => {
    ensureCacheInitialized();
    const aggregator = getAggregator();
    if (!aggregator || typeof aggregator.fetchGlobalNews !== 'function') {
      return {
        items: [],
        sourcesStatus: [],
        updatedAt: new Date().toISOString(),
        fromCache: false,
        error: '新闻聚合模块尚未就绪',
      };
    }
    try {
      return await aggregator.fetchGlobalNews(options || {});
    } catch (err) {
      console.error('[main] fetchGlobalNews error:', err && err.message ? err.message : err);
      if (typeof aggregator.getCachedNews === 'function') {
        try {
          const cached = await aggregator.getCachedNews();
          if (cached) {
            return {
              ...cached,
              fromCache: true,
              error: err && err.message ? err.message : '拉取新闻失败，已返回缓存',
            };
          }
        } catch {
          // ignore cache fallback error
        }
      }
      return {
        items: [],
        sourcesStatus: [],
        updatedAt: new Date().toISOString(),
        fromCache: false,
        error: err && err.message ? err.message : '拉取新闻失败',
      };
    }
  });

  ipcMain.handle('pulse:get-article-detail', async (_event, payload) => {
    ensureCacheInitialized();
    const url = payload && typeof payload === 'object' ? payload.url : undefined;
    const fallbackItem = payload && typeof payload === 'object' ? payload.fallbackItem : undefined;
    const reader = getArticleReader();
    const makeFallbackDetail = (errorMsg) => {
      const summaryText = (fallbackItem && fallbackItem.summary) || '';
      const paragraphs = summaryText ? [summaryText] : [];
      const wordCount = paragraphs.reduce((acc, p) => acc + p.length, 0);
      return {
        url: url || (fallbackItem && fallbackItem.url) || '',
        title: (fallbackItem && fallbackItem.title) || '',
        source: (fallbackItem && fallbackItem.source) || '',
        publishedAt: (fallbackItem && fallbackItem.publishedAt) || new Date().toISOString(),
        paragraphs,
        images: fallbackItem && fallbackItem.image ? [{ src: fallbackItem.image }] : [],
        wordCount,
        readMinutes: Math.max(1, Math.round(wordCount / 350)),
        extractedOk: false,
        error: errorMsg,
      };
    };
    if (!reader || typeof reader.fetchArticleDetail !== 'function') {
      return makeFallbackDetail('正文解析模块尚未就绪');
    }
    try {
      return await reader.fetchArticleDetail(url, fallbackItem);
    } catch (err) {
      console.error('[main] fetchArticleDetail error:', err && err.message ? err.message : err);
      return makeFallbackDetail(err && err.message ? err.message : '正文抓取失败');
    }
  });

  ipcMain.handle('pulse:get-bookmarks', async () => {
    ensureCacheInitialized();
    const cache = getCacheModule();
    if (!cache || typeof cache.getBookmarks !== 'function') {
      return [];
    }
    try {
      const result = await cache.getBookmarks();
      return Array.isArray(result) ? result : [];
    } catch (err) {
      console.error('[main] getBookmarks error:', err && err.message ? err.message : err);
      return [];
    }
  });

  ipcMain.handle('pulse:toggle-bookmark', async (_event, item) => {
    ensureCacheInitialized();
    const cache = getCacheModule();
    if (!cache || typeof cache.toggleBookmark !== 'function') {
      return { bookmarked: false, bookmarks: [] };
    }
    try {
      return await cache.toggleBookmark(item);
    } catch (err) {
      console.error('[main] toggleBookmark error:', err && err.message ? err.message : err);
      return { bookmarked: false, bookmarks: [] };
    }
  });

  ipcMain.handle('pulse:open-external', async (_event, rawUrl) => {
    const safeUrl = isSafeExternalUrl(rawUrl);
    if (!safeUrl) {
      console.warn('[main] Blocked unsafe external URL:', rawUrl);
      return;
    }
    await shell.openExternal(safeUrl);
  });

  ipcMain.handle('pulse:window-control', async (event, action) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    if (!win || win.isDestroyed()) return;
    switch (action) {
      case 'minimize':
        win.minimize();
        break;
      case 'maximize':
        if (win.isMaximized()) {
          win.unmaximize();
        } else {
          win.maximize();
        }
        break;
      case 'close':
        win.close();
        break;
      default:
        break;
    }
  });

  ipcMain.handle('pulse:get-app-info', async () => ({
    version: app.getVersion(),
    platform: process.platform,
    isPackaged: app.isPackaged,
  }));
}

function createMainWindow() {
  const iconPath = path.join(__dirname, '../build/icon.ico');
  const winOptions = {
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 700,
    frame: false,
    backgroundColor: '#050914',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  };

  if (fs.existsSync(iconPath)) {
    winOptions.icon = iconPath;
  }

  mainWindow = new BrowserWindow(winOptions);

  let shown = false;
  const showWindow = () => {
    if (shown || !mainWindow || mainWindow.isDestroyed()) return;
    shown = true;
    mainWindow.show();
  };

  mainWindow.once('ready-to-show', showWindow);
  setTimeout(showWindow, 1500);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const safeUrl = isSafeExternalUrl(url);
    if (safeUrl) {
      shell.openExternal(safeUrl).catch(() => {});
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    const isFileUrl = targetUrl.startsWith('file://');
    const isDevUrl = isDevMode && targetUrl.startsWith(DEV_SERVER_URL);
    if (!isFileUrl && !isDevUrl) {
      event.preventDefault();
      const safeUrl = isSafeExternalUrl(targetUrl);
      if (safeUrl) {
        shell.openExternal(safeUrl).catch(() => {});
      }
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  if (isDevMode) {
    mainWindow.loadURL(DEV_SERVER_URL);
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    const indexPath = path.join(__dirname, '../dist/index.html');
    mainWindow.loadFile(indexPath);
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  if (process.platform === 'win32') {
    app.setAppUserModelId('com.pulseglobe.app');
  }

  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    ensureCacheInitialized();
    configureImageRequestHeaders();
    registerIpcHandlers();
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
