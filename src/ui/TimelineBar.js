import { escapeHtml, formatRelativeTime, getCategoryMeta } from '../utils/format.js';

const HOURS_12_MS = 12 * 3600 * 1000;

export class TimelineBar {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.windowHours = 12; // 1 | 3 | 6 | 12
    this.cutoffRatio = 1.0; // 0..1 across last 12h when scrubbing
    this.isPlaying = false;
    this.playTimer = null;
    this.items = [];

    this._renderShell();
    this._bindEvents();
  }

  _renderShell() {
    this.container.innerHTML = `
      <div class="tl-left">
        <button id="tl-play" class="tl-play-btn" type="button" title="按时间顺序回放近12小时全球脉搏" aria-label="播放时间轴">
          <svg class="icon-play" viewBox="0 0 16 16" fill="currentColor"><polygon points="5,3.2 12.5,8 5,12.8"/></svg>
          <svg class="icon-pause" viewBox="0 0 16 16" fill="currentColor" style="display:none"><rect x="4" y="3.2" width="2.8" height="9.6" rx="0.8"/><rect x="9.2" y="3.2" width="2.8" height="9.6" rx="0.8"/></svg>
        </button>
        <div class="tl-windows" role="group" aria-label="时间范围">
          <button type="button" class="tl-win-btn" data-hours="1">1h</button>
          <button type="button" class="tl-win-btn" data-hours="3">3h</button>
          <button type="button" class="tl-win-btn" data-hours="6">6h</button>
          <button type="button" class="tl-win-btn is-active" data-hours="12">12h</button>
        </div>
      </div>

      <div class="tl-track-wrap" id="tl-track-wrap" aria-label="12小时新闻分布轴">
        <svg id="tl-svg" class="tl-svg" preserveAspectRatio="none"></svg>
        <div id="tl-active-fill" class="tl-active-fill"></div>
        <div id="tl-playhead" class="tl-playhead" style="left:100%">
          <span class="tl-head-knob"></span>
          <span id="tl-head-label" class="tl-head-label">此刻</span>
        </div>
        <div id="tl-tooltip" class="tl-tooltip" hidden></div>
        <div class="tl-ticks" aria-hidden="true">
          <span>-12h</span>
          <span>-9h</span>
          <span>-6h</span>
          <span>-3h</span>
          <span>现在</span>
        </div>
      </div>
    `;

    this.playBtn = this.container.querySelector('#tl-play');
    this.trackWrap = this.container.querySelector('#tl-track-wrap');
    this.svgEl = this.container.querySelector('#tl-svg');
    this.activeFill = this.container.querySelector('#tl-active-fill');
    this.playheadEl = this.container.querySelector('#tl-playhead');
    this.headLabel = this.container.querySelector('#tl-head-label');
    this.tooltipEl = this.container.querySelector('#tl-tooltip');
  }

  _bindEvents() {
    this.container.querySelectorAll('.tl-win-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.stopPlay();
        this.windowHours = Number(btn.dataset.hours) || 12;
        this.cutoffRatio = 1.0;
        this._syncWindowButtons();
        this._updatePlayheadUI();
        this._emitChange();
      });
    });

    this.playBtn.addEventListener('click', () => {
      if (this.isPlaying) this.stopPlay();
      else this.startPlay();
    });

    let dragging = false;
    const setFromClientX = (clientX) => {
      const rect = this.trackWrap.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0.04, Math.min(1, (clientX - rect.left) / rect.width));
      this.cutoffRatio = ratio;
      this.windowHours = 12;
      this._syncWindowButtons();
      this._updatePlayheadUI();
      this._emitChange();
    };

    this.trackWrap.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.tl-dot-hit')) return;
      this.stopPlay();
      dragging = true;
      this.trackWrap.setPointerCapture(e.pointerId);
      setFromClientX(e.clientX);
    });
    this.trackWrap.addEventListener('pointermove', (e) => {
      if (dragging) setFromClientX(e.clientX);
    });
    this.trackWrap.addEventListener('pointerup', (e) => {
      if (!dragging) return;
      dragging = false;
      if (this.trackWrap.hasPointerCapture(e.pointerId)) {
        this.trackWrap.releasePointerCapture(e.pointerId);
      }
    });

    this.svgEl.addEventListener('pointermove', (e) => {
      const dot = e.target.closest('.tl-dot-hit');
      if (!dot) {
        this.tooltipEl.hidden = true;
        return;
      }
      const item = this.items.find((x) => x.id === dot.dataset.id);
      if (!item) return;
      const rect = this.trackWrap.getBoundingClientRect();
      const px = Math.max(90, Math.min(rect.width - 90, e.clientX - rect.left));
      this.tooltipEl.style.left = `${px}px`;
      this.tooltipEl.innerHTML = `
        <span class="tl-tt-time">${escapeHtml(formatRelativeTime(item.publishedAt))} · ${escapeHtml(item.location?.name || '全球')}</span>
        <span class="tl-tt-title">${escapeHtml(item.title)}</span>
      `;
      this.tooltipEl.hidden = false;
    });
    this.svgEl.addEventListener('mouseleave', () => {
      this.tooltipEl.hidden = true;
    });
    this.svgEl.addEventListener('click', (e) => {
      const dot = e.target.closest('.tl-dot-hit');
      if (!dot) return;
      const item = this.items.find((x) => x.id === dot.dataset.id);
      if (item && this.callbacks.onSelect) this.callbacks.onSelect(item);
    });
  }

  _syncWindowButtons() {
    this.container.querySelectorAll('.tl-win-btn').forEach((btn) => {
      const match =
        Number(btn.dataset.hours) === this.windowHours &&
        (this.windowHours !== 12 || this.cutoffRatio >= 0.99);
      btn.classList.toggle('is-active', match);
    });
  }

  _updatePlayheadUI() {
    const pct = this.cutoffRatio * 100;
    this.playheadEl.style.left = `${pct.toFixed(1)}%`;
    this.activeFill.style.width = `${pct.toFixed(1)}%`;
    if (this.cutoffRatio >= 0.99) {
      this.headLabel.textContent = this.windowHours === 12 ? '此刻' : `近${this.windowHours}h`;
    } else {
      const hoursAgo = ((1 - this.cutoffRatio) * 12).toFixed(1);
      this.headLabel.textContent = `-${hoursAgo}h`;
    }
  }

  _emitChange() {
    if (!this.callbacks.onFilterChange) return;
    let cutoffMs = null;
    if (this.cutoffRatio < 0.99) {
      cutoffMs = Date.now() - (1 - this.cutoffRatio) * HOURS_12_MS;
    }
    this.callbacks.onFilterChange({
      windowHours: this.windowHours,
      cutoffMs,
    });
  }

  startPlay() {
    this.stopPlay();
    this.isPlaying = true;
    this.windowHours = 12;
    if (this.cutoffRatio >= 0.97) this.cutoffRatio = 0.08;
    this._syncPlayIcon();
    this._syncWindowButtons();

    this.playTimer = setInterval(() => {
      this.cutoffRatio = Math.min(1, this.cutoffRatio + 0.03);
      this._updatePlayheadUI();
      this._emitChange();
      if (this.cutoffRatio >= 1) {
        this.stopPlay();
      }
    }, 180);
  }

  stopPlay() {
    this.isPlaying = false;
    if (this.playTimer) {
      clearInterval(this.playTimer);
      this.playTimer = null;
    }
    this._syncPlayIcon();
  }

  _syncPlayIcon() {
    const playIcon = this.playBtn.querySelector('.icon-play');
    const pauseIcon = this.playBtn.querySelector('.icon-pause');
    if (playIcon && pauseIcon) {
      playIcon.style.display = this.isPlaying ? 'none' : '';
      pauseIcon.style.display = this.isPlaying ? '' : 'none';
    }
    this.playBtn.classList.toggle('is-playing', this.isPlaying);
  }

  setItems(items) {
    this.items = items || [];
    const now = Date.now();
    const minTs = now - HOURS_12_MS;
    const w = 640;
    const h = 34;

    const nodes = [`<line x1="0" y1="17" x2="${w}" y2="17" stroke="rgba(255,255,255,0.12)" stroke-width="1"/>`];
    for (let i = 1; i < 4; i++) {
      const gx = (i / 4) * w;
      nodes.push(`<line x1="${gx}" y1="9" x2="${gx}" y2="25" stroke="rgba(255,255,255,0.09)" stroke-width="1" stroke-dasharray="2 2"/>`);
    }

    this.items.forEach((item, idx) => {
      const ts = Date.parse(item.publishedAt);
      if (Number.isNaN(ts) || ts < minTs) return;
      const ratio = Math.max(0.01, Math.min(0.99, (ts - minTs) / HOURS_12_MS));
      const x = ratio * w;
      const y = 8 + ((idx * 17 + (item.importance || 50)) % 18);
      const meta = getCategoryMeta(item.category);
      const col = item.isBreaking ? '#fb7185' : meta.color;
      const r = item.isBreaking ? 3.8 : 2.1 + ((item.importance || 50) / 100) * 1.25;

      nodes.push(
        `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${col}" fill-opacity="0.86"/>` +
        `<circle class="tl-dot-hit" data-id="${escapeHtml(item.id)}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="9" fill="transparent" style="cursor:pointer"/>`
      );
    });

    this.svgEl.setAttribute('viewBox', `0 0 ${w} ${h}`);
    this.svgEl.innerHTML = nodes.join('');
    this._updatePlayheadUI();
  }
}
