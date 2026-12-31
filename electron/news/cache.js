'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let cacheDir = path.join(os.tmpdir(), 'pulse-globe-cache');

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function initCache(dir) {
  if (dir && typeof dir === 'string') {
    cacheDir = path.resolve(dir);
  }
  ensureDir(cacheDir);
  return cacheDir;
}

function getCacheDir() {
  ensureDir(cacheDir);
  return cacheDir;
}

function getFeedCachePath() {
  return path.join(getCacheDir(), 'feed-cache.json');
}

function getBookmarksPath() {
  return path.join(getCacheDir(), 'bookmarks.json');
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  ensureDir(path.dirname(filePath));
  const payload = JSON.stringify(data, null, 2);
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, payload, 'utf8');
  try {
    fs.renameSync(tmpPath, filePath);
  } catch {
    try {
      fs.writeFileSync(filePath, payload, 'utf8');
    } finally {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // ignore cleanup error
      }
    }
  }
}

function saveFeedCache(feedResult) {
  if (!feedResult || !Array.isArray(feedResult.items)) return false;
  try {
    writeJsonAtomic(getFeedCachePath(), feedResult);
    return true;
  } catch {
    return false;
  }
}

function loadFeedCache() {
  const data = readJsonSafe(getFeedCachePath(), null);
  if (!data || !Array.isArray(data.items) || data.items.length === 0) {
    return null;
  }
  return data;
}

function getBookmarks() {
  const list = readJsonSafe(getBookmarksPath(), []);
  return Array.isArray(list) ? list : [];
}

function itemKey(item) {
  if (!item) return '';
  return String(item.url || item.id || '').trim();
}

function toggleBookmark(item) {
  const key = itemKey(item);
  const bookmarks = getBookmarks();
  if (!key) {
    return { bookmarked: false, bookmarks };
  }

  const idx = bookmarks.findIndex((b) => itemKey(b) === key);
  let bookmarked = false;
  let next;
  if (idx >= 0) {
    next = bookmarks.filter((_, i) => i !== idx);
    bookmarked = false;
  } else {
    const cleanItem = {
      id: item.id,
      title: item.title,
      summary: item.summary,
      url: item.url,
      source: item.source,
      sourceId: item.sourceId,
      category: item.category,
      categoryLabel: item.categoryLabel,
      publishedAt: item.publishedAt,
      image: item.image || null,
      importance: item.importance || 50,
      isBreaking: Boolean(item.isBreaking),
      location: item.location,
      relatedLocations: Array.isArray(item.relatedLocations) ? item.relatedLocations : [],
      tags: Array.isArray(item.tags) ? item.tags : [],
      bookmarkedAt: new Date().toISOString(),
    };
    next = [cleanItem, ...bookmarks].slice(0, 200);
    bookmarked = true;
  }

  writeJsonAtomic(getBookmarksPath(), next);
  return { bookmarked, bookmarks: next };
}

module.exports = {
  initCache,
  getBookmarks,
  toggleBookmark,
  saveFeedCache,
  loadFeedCache,
};
