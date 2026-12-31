const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pulseAPI', {
  getNews: (options) => ipcRenderer.invoke('pulse:get-news', options || {}),
  getArticleDetail: (url, fallbackItem) =>
    ipcRenderer.invoke('pulse:get-article-detail', { url, fallbackItem }),
  getBookmarks: () => ipcRenderer.invoke('pulse:get-bookmarks'),
  toggleBookmark: (item) => ipcRenderer.invoke('pulse:toggle-bookmark', item),
  openExternal: (url) => ipcRenderer.invoke('pulse:open-external', url),
  windowControl: (action) => ipcRenderer.invoke('pulse:window-control', action),
  getAppInfo: () => ipcRenderer.invoke('pulse:get-app-info'),
});
