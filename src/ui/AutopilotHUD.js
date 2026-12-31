import {
  escapeHtml,
  formatRelativeTime,
  getCategoryMeta,
  getFallbackThumb,
  sanitizeUrl,
} from '../utils/format.js';

const STEP_DURATION_MS = 7000;

export class AutopilotHUD {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.active = false;
    this.paused = false;
    this.playlist = [];
    this.index = 0;
    this.elapsedMs = 0;
    this.rafId = null;
    this.lastTickMs = 0;
  }

  start(items) {
    if (!items || !items.length) return;
    this.playlist = items.slice(0, 15);
    this.index = 0;
    this.active = true;
    this.paused = false;
    this.elapsedMs = 0;
    this.container.hidden = false;
    this.container.classList.add('is-active');
    this._showCurrent();
    this._startTimer();
    this.callbacks.onStateChange?.(true);
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.paused = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.container.classList.remove('is-active');
    this.container.hidden = true;
    this.callbacks.onStateChange?.(false);
  }

  toggle(items) {
    if (this.active) this.stop();
    else this.start(items);
  }

  togglePause() {
    if (!this.active) return;
    this.paused = !this.paused;
    this.lastTickMs = performance.now();
    this._syncPauseBtn();
  }

  step(delta) {
    if (!this.active || !this.playlist.length) return;
    this.index = (this.index + delta + this.playlist.length) % this.playlist.length;
    this.elapsedMs = 0;
    this._showCurrent();
  }

  _showCurrent() {
    const item = this.playlist[this.index];
    if (!item) return;

    const meta = getCategoryMeta(item.category);
    const city = item.location?.name || item.location?.continentLabel || '全球';
    const country = item.location?.country || '';
    const fallback = getFallbackThumb(item.category, city);
    const imgSrc = sanitizeUrl(item.image) || fallback;
    const accent = item.isBreaking ? '#fb7185' : meta.color;
    const numStr = String(this.index + 1).padStart(2, '0');
    const totalStr = String(this.playlist.length).padStart(2, '0');

    this.container.style.setProperty('--cat-color', accent);
    this.container.innerHTML = `
      <div class="ap-card">
        <div class="ap-progress"><div id="ap-progress-fill" class="ap-progress-fill"></div></div>
        <div class="ap-thumb-wrap">
          <img class="ap-thumb" src="${escapeHtml(imgSrc)}" alt="" />
          <span class="ap-index">${numStr} / ${totalStr}</span>
        </div>
        <div class="ap-body">
          <div class="ap-meta">
            <span class="ap-badge">环球巡航</span>
            <span class="ap-cat">${escapeHtml(item.categoryLabel || meta.label)}</span>
            ${item.isBreaking ? '<span class="ap-breaking">突发</span>' : ''}
            <span class="ap-loc">${escapeHtml(city)}${country && country !== city ? ` · ${escapeHtml(country)}` : ''}</span>
            <span class="ap-time">${escapeHtml(formatRelativeTime(item.publishedAt))}</span>
          </div>
          <div class="ap-title">${escapeHtml(item.title)}</div>
          <div class="ap-summary">${escapeHtml(item.summary || '正在全球范围内实时追踪最新动态。')}</div>
        </div>
        <div class="ap-actions">
          <div class="ap-nav">
            <button type="button" class="ap-icon-btn" data-ap="prev" title="上一条" aria-label="上一条">
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M10 3.5L5.5 8l4.5 4.5"/></svg>
            </button>
            <button type="button" id="ap-btn-pause" class="ap-icon-btn" data-ap="pause" title="暂停/继续" aria-label="暂停或继续">
              <svg viewBox="0 0 16 16" fill="currentColor"></svg>
            </button>
            <button type="button" class="ap-icon-btn" data-ap="next" title="下一条" aria-label="下一条">
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M6 3.5L10.5 8 6 12.5"/></svg>
            </button>
          </div>
          <div class="ap-cta">
            <button type="button" class="ap-read-btn" data-ap="read">详尽阅读</button>
            <button type="button" class="ap-exit-btn" data-ap="exit">退出</button>
          </div>
        </div>
      </div>
    `;

    const imgEl = this.container.querySelector('.ap-thumb');
    imgEl.addEventListener('error', () => {
      if (imgEl.dataset.fallbackApplied) return;
      imgEl.dataset.fallbackApplied = '1';
      imgEl.src = fallback;
    });

    this.container.querySelector('[data-ap="prev"]')?.addEventListener('click', () => this.step(-1));
    this.container.querySelector('[data-ap="next"]')?.addEventListener('click', () => this.step(1));
    this.container.querySelector('[data-ap="pause"]')?.addEventListener('click', () => this.togglePause());
    this.container.querySelector('[data-ap="read"]')?.addEventListener('click', () => {
      const target = this.playlist[this.index];
      this.stop();
      if (target) this.callbacks.onOpenReader?.(target);
    });
    this.container.querySelector('[data-ap="exit"]')?.addEventListener('click', () => this.stop());

    this._syncPauseBtn();
    this.callbacks.onFocusItem?.(item);
  }

  _syncPauseBtn() {
    const svg = this.container.querySelector('#ap-btn-pause svg');
    if (!svg) return;
    svg.innerHTML = this.paused
      ? '<polygon points="5,3.2 12.5,8 5,12.8"/>'
      : '<rect x="4" y="3.2" width="2.8" height="9.6" rx="0.8"/><rect x="9.2" y="3.2" width="2.8" height="9.6" rx="0.8"/>';
  }

  _startTimer() {
    this.lastTickMs = performance.now();
    const tick = (now) => {
      if (!this.active) return;
      const dt = Math.min(200, now - this.lastTickMs);
      this.lastTickMs = now;
      if (!this.paused) {
        this.elapsedMs += dt;
        const pct = Math.min(100, (this.elapsedMs / STEP_DURATION_MS) * 100);
        const fill = this.container.querySelector('#ap-progress-fill');
        if (fill) fill.style.width = `${pct.toFixed(1)}%`;
        if (this.elapsedMs >= STEP_DURATION_MS) {
          this.step(1);
        }
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }
}
