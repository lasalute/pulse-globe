import './styles.css';
import { GlobeScene } from './globe/GlobeScene.js';
import { CardOverlay } from './globe/CardOverlay.js';
import { Sidebar } from './ui/Sidebar.js';
import { ReaderDrawer } from './ui/ReaderDrawer.js';
import { TimelineBar } from './ui/TimelineBar.js';
import { AutopilotHUD } from './ui/AutopilotHUD.js';
import { DigestModal } from './ui/DigestModal.js';
import { escapeHtml, formatClock, formatRelativeTime } from './utils/format.js';
import {
  getMockArticleDetail,
  getMockBookmarks,
  getMockFeed,
  toggleMockBookmark,
} from './data/mockFallback.js';

// Unified bridge: always prefer Electron preload IPC when present
const api = window.pulseAPI
  ? window.pulseAPI
  : {
      getNews: async () => getMockFeed(),
      getArticleDetail: async (url, fallback) => getMockArticleDetail(url, fallback),
      getBookmarks: async () => getMockBookmarks(),
      toggleBookmark: async (item) => toggleMockBookmark(item),
      openExternal: async (url) => {
        if (url && /^https?:\/\//i.test(url)) window.open(url, '_blank', 'noopener,noreferrer');
      },
      windowControl: async () => {},
      getAppInfo: async () => ({ version: 'preview', platform: 'web', isPackaged: false }),
    };

const appRoot = document.getElementById('app');
const globeLayer = document.getElementById('globe-layer');
const cardLayer = document.getElementById('card-overlay');
const sidebarEl = document.getElementById('sidebar');
const sidebarToggle = document.getElementById('sidebar-toggle');
const readerEl = document.getElementById('reader-drawer');
const timelineEl = document.getElementById('timeline-bar');
const autopilotEl = document.getElementById('autopilot-hud');
const digestEl = document.getElementById('digest-modal');
const toastContainer = document.getElementById('toast-container');
const splashEl = document.getElementById('splash');
const splashStatus = document.getElementById('splash-status');
const zoomHudEl = document.getElementById('zoom-hud');
const zoomHudText = document.getElementById('zoom-hud-text');
const zoomHudHint = document.getElementById('zoom-hud-hint');
const zoomHudReset = document.getElementById('zoom-hud-reset');

const state = {
  allItems: [],
  filteredItems: [],
  sourcesStatus: [],
  updatedAt: null,
  fromCache: false,
  bookmarks: [],
  bookmarkIds: new Set(),
  sidebarOpen: true,
  readerOpen: false,
  selectedId: null,
  viewportSync: true,
  lastViewState: {
    tier: 'global',
    visibleCount: 0,
    totalCount: 0,
    regionItems: [],
    focusRegionLabel: '全球',
  },
  filters: {
    search: '',
    category: 'all',
    continent: 'all',
    onlyBookmarks: false,
    windowHours: 12,
    cutoffMs: null,
  },
  showLabels: true,
  showArcs: true,
  showClouds: true,
  showTerminator: true,
  isRefreshing: false,
};

function showToast(msg, duration = 2600) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  toastContainer.appendChild(el);
  setTimeout(() => {
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 240);
  }, duration);
}

function getSafeInsets() {
  const sidebarW = state.sidebarOpen ? sidebarEl.getBoundingClientRect().width || 316 : 0;
  const readerW = state.readerOpen ? readerEl.getBoundingClientRect().width || 452 : 0;
  return {
    left: sidebarW,
    right: readerW,
    top: 48,
    bottom: 72,
  };
}

function syncLayoutInsets() {
  const insets = getSafeInsets();
  appRoot.style.setProperty('--safe-left', `${Math.round(insets.left)}px`);
  appRoot.style.setProperty('--safe-right', `${Math.round(insets.right)}px`);
  globe.setViewportInsets(insets);
  overlay.setSafeInsets({
    left: insets.left + 14,
    right: insets.right + 14,
    top: 58,
    bottom: autopilot.active ? 150 : 78,
  });
}

function renderSidebarForCurrentView() {
  const vs = state.lastViewState;
  const isZoomed = vs.tier !== 'global';
  const regionList = Array.isArray(vs.regionItems) ? vs.regionItems : [];

  sidebar.setViewportBanner({
    visible: isZoomed && !state.filters.onlyBookmarks,
    label: vs.focusRegionLabel || '当前区域',
    count: regionList.length,
    synced: state.viewportSync,
  });

  const displayList =
    isZoomed && state.viewportSync && !state.filters.onlyBookmarks
      ? regionList
      : state.filteredItems;

  sidebar.render(displayList, {
    totalCount: state.allItems.length,
    updatedAt: state.updatedAt,
  });
}

function updateZoomHud(vs) {
  if (!zoomHudEl || !vs) return;
  const tier = vs.tier || 'global';
  zoomHudEl.classList.toggle('is-zoomed', tier !== 'global');

  if (tier === 'global') {
    zoomHudText.textContent = `全球视野 · 精选 ${vs.visibleCount} 处热点`;
    zoomHudHint.textContent = '滚轮放大查看区域详讯';
    zoomHudHint.hidden = false;
    zoomHudReset.hidden = true;
  } else {
    const tierLabel = tier === 'local' ? '区域详览' : '地区视野';
    const regCount = Array.isArray(vs.regionItems) ? vs.regionItems.length : vs.visibleCount;
    zoomHudText.textContent = `${tierLabel} · ${vs.focusRegionLabel || '当前区域'} ${regCount} 条`;
    zoomHudHint.hidden = true;
    zoomHudReset.hidden = false;
  }
}

function applyFilters() {
  const { search, category, continent, onlyBookmarks, windowHours, cutoffMs } = state.filters;
  const q = search.toLowerCase();
  const baseList = onlyBookmarks ? state.bookmarks : state.allItems;
  const nowMs = Date.now();
  const minTs = windowHours ? nowMs - windowHours * 3600 * 1000 : null;

  state.filteredItems = baseList.filter((item) => {
    if (!onlyBookmarks && category !== 'all' && item.category !== category) return false;
    if (continent !== 'all' && item.location?.continent !== continent) return false;
    if (minTs || cutoffMs) {
      const ts = Date.parse(item.publishedAt);
      if (!Number.isNaN(ts)) {
        if (minTs && ts < minTs) return false;
        if (cutoffMs && ts > cutoffMs) return false;
      }
    }
    if (q) {
      const hay = `${item.title || ''} ${item.summary || ''} ${item.source || ''} ${item.location?.name || ''} ${item.location?.country || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  globe.setNewsItems(state.filteredItems);
  overlay.clearPool();
  // Sync view state right after globe recomputes LOD
  const vs = globe.getViewState();
  state.lastViewState = vs;
  updateZoomHud(vs);
  renderSidebarForCurrentView();
}

function selectNewsItem(item, { openReader = true } = {}) {
  if (!item) return;
  state.selectedId = item.id;
  globe.setSelected(item.id);
  sidebar.setSelected(item.id);

  const loc = item.location || {};
  const lat = Number.isFinite(loc.displayLat) ? loc.displayLat : loc.lat;
  const lng = Number.isFinite(loc.displayLng) ? loc.displayLng : loc.lng;
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    globe.flyTo(lat, lng, { dist: 205, duration: 920 });
  }

  if (openReader) {
    state.readerOpen = true;
    globe.setPausedByUI(true);
    reader.open(item, {
      isBookmarked: state.bookmarkIds.has(item.id),
      fetchDetail: (url, fallback) => api.getArticleDetail(url, fallback),
    });
    syncLayoutInsets();
  }
}

async function handleToggleBookmark(item) {
  try {
    const res = await api.toggleBookmark(item);
    state.bookmarks = res.bookmarks || [];
    state.bookmarkIds = new Set(state.bookmarks.map((b) => b.id));
    sidebar.setBookmarks(state.bookmarkIds);
    if (reader.currentItem?.id === item.id) {
      reader.setBookmarked(res.bookmarked);
    }
    if (state.filters.onlyBookmarks) {
      applyFilters();
    }
    showToast(res.bookmarked ? '已加入收藏' : '已取消收藏');
  } catch {
    showToast('收藏状态同步失败');
  }
}

function updateSourceHealthUI() {
  const dot = document.getElementById('source-health-dot');
  const txt = document.getElementById('source-health-text');
  const pop = document.getElementById('sources-popover');

  const statuses = state.sourcesStatus || [];
  const okCount = statuses.filter((s) => s.ok).length;
  const total = statuses.length;

  dot.classList.remove('is-pending', 'is-warn', 'is-err');
  if (!total) {
    dot.classList.add('is-pending');
    txt.textContent = '连接中';
  } else if (okCount === total) {
    txt.textContent = `${okCount}/${total} 信源在线`;
  } else if (okCount > 0) {
    dot.classList.add('is-warn');
    txt.textContent = `${okCount}/${total} 信源在线`;
  } else {
    dot.classList.add('is-err');
    txt.textContent = state.allItems.length > 0 ? '离线缓存' : '连接失败';
  }

  const rows = statuses.length
    ? statuses
        .map(
          (s) => `
            <div class="sp-row">
              <span class="sp-name">
                <span class="sp-dot ${s.ok ? 'ok' : 'fail'}"></span>
                <span>${escapeHtml(s.name)}</span>
              </span>
              <span class="sp-meta">${s.ok ? `${s.count}条 · ${s.latencyMs}ms` : '连接超时'}</span>
            </div>
          `
        )
        .join('')
    : '<div class="sp-row"><span class="sp-meta">暂无信源诊断信息</span></div>';

  pop.innerHTML = `
    <div class="sp-title">
      <span>全球信源状态（12h 时效）</span>
      <span>${state.updatedAt ? escapeHtml(formatRelativeTime(state.updatedAt)) : ''}</span>
    </div>
    ${rows}
  `;

  const banner = document.getElementById('cache-banner');
  const bannerText = document.getElementById('cache-banner-text');
  if (state.fromCache && !window.pulseAPI) {
    bannerText.textContent = '当前为浏览器独立预览模式（使用本地示例数据）';
    banner.hidden = false;
  } else if (state.fromCache && total > 0 && okCount === 0) {
    bannerText.textContent = `当前离线，展示本地缓存数据${state.updatedAt ? `（${formatRelativeTime(state.updatedAt)}同步）` : ''}`;
    banner.hidden = false;
  } else {
    banner.hidden = true;
  }
}

// ── Initialize Modules ──────────────────────────────────────────
let globe;
let autopilot;

const overlay = new CardOverlay(cardLayer, {
  onHover: (item) => {
    globe?.setHovered(item ? item.id : null);
    globe?.setPausedByUI(!!item || state.readerOpen || !!autopilot?.active);
  },
  onSelect: (item) => selectNewsItem(item),
});

const sidebar = new Sidebar(sidebarEl, {
  onFilterChange: (patch) => {
    Object.assign(state.filters, patch);
    applyFilters();
  },
  onToggleViewportSync: () => {
    state.viewportSync = !state.viewportSync;
    renderSidebarForCurrentView();
  },
  onSelect: (item) => selectNewsItem(item),
  onHover: (item) => {
    globe?.setHovered(item ? item.id : null);
    globe?.setPausedByUI(!!item || state.readerOpen || !!autopilot?.active);
  },
  onToggleBookmark: handleToggleBookmark,
});

const reader = new ReaderDrawer(readerEl, {
  onClose: () => {
    state.readerOpen = false;
    state.selectedId = null;
    globe?.setSelected(null);
    sidebar.setSelected(null);
    globe?.setPausedByUI(!!autopilot?.active);
    syncLayoutInsets();
  },
  onToggleBookmark: handleToggleBookmark,
  onOpenExternal: (url) => api.openExternal(url),
  onToast: showToast,
  onFlyToLocation: (loc) => {
    if (Number.isFinite(loc.lat) && Number.isFinite(loc.lng)) {
      globe?.flyTo(loc.lat, loc.lng, { dist: 195, duration: 900 });
      showToast(`已定位至 ${loc.name}`);
    }
  },
});

const timeline = new TimelineBar(timelineEl, {
  onFilterChange: ({ windowHours, cutoffMs }) => {
    state.filters.windowHours = windowHours;
    state.filters.cutoffMs = cutoffMs;
    applyFilters();
  },
  onSelect: (item) => selectNewsItem(item),
});

const autopilotBtn = document.getElementById('btn-autopilot');
autopilot = new AutopilotHUD(autopilotEl, {
  onStateChange: (active) => {
    appRoot.classList.toggle('autopilot-active', active);
    autopilotBtn.classList.toggle('is-active', active);
    globe?.setPausedByUI(active || state.readerOpen);
    syncLayoutInsets();
  },
  onFocusItem: (item) => {
    state.selectedId = item.id;
    globe?.setSelected(item.id);
    sidebar.setSelected(item.id);
    const loc = item.location || {};
    const lat = Number.isFinite(loc.displayLat) ? loc.displayLat : loc.lat;
    const lng = Number.isFinite(loc.displayLng) ? loc.displayLng : loc.lng;
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      globe?.flyTo(lat, lng, { dist: 215, duration: 1180 });
    }
  },
  onOpenReader: (item) => selectNewsItem(item),
});

const digestModal = new DigestModal(digestEl, {
  onSelect: (item) => selectNewsItem(item),
});

globe = new GlobeScene(globeLayer, {
  onHover: (item) => {
    globe.setPausedByUI(!!item || state.readerOpen || autopilot.active);
  },
  onSelect: (item) => selectNewsItem(item),
  onFrame: (projection) => {
    overlay.update(projection);
  },
  onViewChange: (vs) => {
    state.lastViewState = vs;
    updateZoomHud(vs);
    renderSidebarForCurrentView();
  },
  onError: (msg) => showToast(msg),
});

// ── Live News Loading ───────────────────────────────────────────
async function loadNews(forceRefresh = false) {
  if (state.isRefreshing) return;
  state.isRefreshing = true;
  const refreshBtn = document.getElementById('btn-refresh');
  refreshBtn.classList.add('is-loading');

  try {
    const feed = await api.getNews({ forceRefresh });
    state.allItems = Array.isArray(feed?.items) ? feed.items : [];
    state.sourcesStatus = Array.isArray(feed?.sourcesStatus) ? feed.sourcesStatus : [];
    state.updatedAt = feed?.updatedAt || new Date().toISOString();
    state.fromCache = !!feed?.fromCache;

    timeline.setItems(state.allItems);
    applyFilters();
    updateSourceHealthUI();

    if (forceRefresh) {
      showToast(`已刷新 ${state.allItems.length} 条近12小时要闻`);
    }
  } catch (err) {
    console.error('[PulseGlobe] loadNews failed:', err);
    showToast('新闻同步失败，请稍后重试');
  } finally {
    state.isRefreshing = false;
    refreshBtn.classList.remove('is-loading');
  }
}

// ── UI Wiring & Controls ────────────────────────────────────────
sidebarToggle.addEventListener('click', () => {
  state.sidebarOpen = !state.sidebarOpen;
  sidebarEl.classList.toggle('is-collapsed', !state.sidebarOpen);
  appRoot.classList.toggle('sidebar-collapsed', !state.sidebarOpen);
  setTimeout(syncLayoutInsets, 30);
  setTimeout(syncLayoutInsets, 340);
});

autopilotBtn.addEventListener('click', () => {
  const pool = state.filteredItems.length ? state.filteredItems : state.allItems;
  if (!pool.length) return;
  if (state.readerOpen) reader.close();
  autopilot.toggle(pool);
});

document.getElementById('btn-digest').addEventListener('click', () => {
  digestModal.open(state.allItems, state.sourcesStatus, state.updatedAt);
});

document.getElementById('btn-refresh').addEventListener('click', () => loadNews(true));
document.getElementById('cache-retry-btn').addEventListener('click', () => loadNews(true));
zoomHudReset.addEventListener('click', () => globe.resetView());

// Source health popover toggle
const sourcesBtn = document.getElementById('btn-sources');
const sourcesPop = document.getElementById('sources-popover');
sourcesBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const next = sourcesPop.hidden;
  sourcesPop.hidden = !next;
  sourcesBtn.setAttribute('aria-expanded', String(next));
});
document.addEventListener('click', (e) => {
  if (!sourcesPop.hidden && !e.target.closest('.source-health-wrap')) {
    sourcesPop.hidden = true;
    sourcesBtn.setAttribute('aria-expanded', 'false');
  }
});

// Window controls
document.getElementById('win-min').addEventListener('click', () => api.windowControl('minimize'));
document.getElementById('win-max').addEventListener('click', () => api.windowControl('maximize'));
document.getElementById('win-close').addEventListener('click', () => api.windowControl('close'));

// Globe display toggle & zoom cluster
const ctrlZoomIn = document.getElementById('ctrl-zoom-in');
const ctrlZoomOut = document.getElementById('ctrl-zoom-out');
const ctrlLabels = document.getElementById('ctrl-labels');
const ctrlArcs = document.getElementById('ctrl-arcs');
const ctrlClouds = document.getElementById('ctrl-clouds');
const ctrlTerminator = document.getElementById('ctrl-terminator');
const ctrlReset = document.getElementById('ctrl-reset');

ctrlZoomIn.addEventListener('click', () => globe.zoomIn());
ctrlZoomOut.addEventListener('click', () => globe.zoomOut());
ctrlLabels.addEventListener('click', () => {
  state.showLabels = !state.showLabels;
  ctrlLabels.classList.toggle('is-active', state.showLabels);
  overlay.setEnabled(state.showLabels);
});
ctrlArcs.addEventListener('click', () => {
  state.showArcs = !state.showArcs;
  ctrlArcs.classList.toggle('is-active', state.showArcs);
  globe.setShowArcs(state.showArcs);
});
ctrlClouds.addEventListener('click', () => {
  state.showClouds = !state.showClouds;
  ctrlClouds.classList.toggle('is-active', state.showClouds);
  globe.setShowClouds(state.showClouds);
});
ctrlTerminator.addEventListener('click', () => {
  state.showTerminator = !state.showTerminator;
  ctrlTerminator.classList.toggle('is-active', state.showTerminator);
  globe.setShowTerminator(state.showTerminator);
});
ctrlReset.addEventListener('click', () => globe.resetView());

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
  const inInput = ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName);

  if (e.key === 'Escape') {
    if (digestEl.open) {
      digestModal.close();
    } else if (!sourcesPop.hidden) {
      sourcesPop.hidden = true;
      sourcesBtn.setAttribute('aria-expanded', 'false');
    } else if (state.readerOpen) {
      reader.close();
    } else if (autopilot.active) {
      autopilot.stop();
    }
    return;
  }

  if (inInput) return;

  if (e.key === '/') {
    e.preventDefault();
    if (!state.sidebarOpen) sidebarToggle.click();
    sidebar.focusSearch();
  } else if (e.key === 'r' || e.key === 'R') {
    loadNews(true);
  } else if (e.key === 'p' || e.key === 'P') {
    autopilotBtn.click();
  } else if (e.key === '+' || e.key === '=') {
    globe.zoomIn();
  } else if (e.key === '-') {
    globe.zoomOut();
  } else if (e.code === 'Space') {
    e.preventDefault();
    if (autopilot.active) autopilot.togglePause();
    else autopilotBtn.click();
  }
});

// Live BJT & UTC clocks
const clockBjt = document.getElementById('clock-bjt');
const clockUtc = document.getElementById('clock-utc');
function updateClocks() {
  const now = new Date();
  clockBjt.textContent = formatClock(now, 8);
  clockUtc.textContent = formatClock(now, 0);
}
updateClocks();
setInterval(updateClocks, 1000);

// Refresh relative timestamps once per minute
setInterval(() => {
  sidebar.refreshRelativeTimes();
  overlay.refreshRelativeTimes();
}, 60000);

// Auto-refresh live news every 8 minutes
setInterval(() => loadNews(false), 8 * 60 * 1000);

window.addEventListener('resize', () => syncLayoutInsets());

// ── Boot Sequence ───────────────────────────────────────────────
async function boot() {
  syncLayoutInsets();
  try {
    const saved = await api.getBookmarks();
    state.bookmarks = Array.isArray(saved) ? saved : [];
    state.bookmarkIds = new Set(state.bookmarks.map((b) => b.id));
    sidebar.setBookmarks(state.bookmarkIds);
  } catch {
    // Non-fatal
  }

  if (splashStatus) splashStatus.textContent = '正在加载4K卫星地球与近12小时全球要闻…';
  await loadNews(false);

  requestAnimationFrame(() => {
    setTimeout(() => {
      splashEl.classList.add('is-done');
    }, 280);
  });
}

boot();
