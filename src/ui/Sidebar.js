import {
  CATEGORIES,
  CONTINENTS,
  escapeHtml,
  formatRelativeTime,
  getCategoryMeta,
  getFallbackThumb,
  sanitizeUrl,
} from '../utils/format.js';

export class Sidebar {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.state = {
      search: '',
      category: 'all',
      continent: 'all',
      onlyBookmarks: false,
      selectedId: null,
      items: [],
      bookmarks: new Set(),
      totalCount: 0,
      updatedAt: null,
    };

    this._renderShell();
    this._bindEvents();
  }

  _renderShell() {
    this.container.innerHTML = `
      <div class="sb-header">
        <div class="sb-search-wrap">
          <svg class="sb-search-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
            <circle cx="7.2" cy="7.2" r="4.6" />
            <path d="M10.8 10.8L13.8 13.8" stroke-linecap="round" />
          </svg>
          <input id="sb-search" class="sb-search" type="search" placeholder="搜索全球要闻、城市或关键词…  ( / )" autocomplete="off" aria-label="搜索新闻" />
        </div>

        <div class="sb-tabs" role="tablist" aria-label="新闻分类">
          ${CATEGORIES.map(
            (c) =>
              `<button class="sb-tab${c.id === 'all' ? ' is-active' : ''}" type="button" role="tab" aria-selected="${c.id === 'all'}" data-category="${c.id}" style="--tab-accent:${c.color}">${escapeHtml(c.label)}</button>`
          ).join('')}
          <button class="sb-tab sb-tab-bookmark" type="button" role="tab" aria-selected="false" data-bookmark-tab="1" title="已收藏文章">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M4 2.5h8v11L8 10.7 4 13.5V2.5z" stroke-linejoin="round"/></svg>
            <span>收藏</span>
          </button>
        </div>

        <div class="sb-continents" aria-label="大洲筛选">
          ${CONTINENTS.map(
            (c) =>
              `<button class="sb-pill${c.id === 'all' ? ' is-active' : ''}" type="button" data-continent="${c.id}">${escapeHtml(c.label)}</button>`
          ).join('')}
        </div>

        <div class="sb-summary-row">
          <span class="sb-count">当前呈现 <strong id="sb-count-num">0</strong> 条</span>
          <span id="sb-updated" class="sb-updated">等待同步</span>
        </div>
      </div>

      <div id="sb-viewport-strip" class="sb-viewport-strip" hidden>
        <span class="sb-vp-dot"></span>
        <span id="sb-vp-label" class="sb-vp-label">当前视野</span>
        <button id="sb-vp-toggle" class="sb-vp-toggle" type="button">查看全部</button>
      </div>

      <div id="sb-list" class="sb-list" role="list"></div>
    `;

    this.searchEl = this.container.querySelector('#sb-search');
    this.listEl = this.container.querySelector('#sb-list');
    this.countEl = this.container.querySelector('#sb-count-num');
    this.updatedEl = this.container.querySelector('#sb-updated');
    this.vpStrip = this.container.querySelector('#sb-viewport-strip');
    this.vpLabel = this.container.querySelector('#sb-vp-label');
    this.vpToggle = this.container.querySelector('#sb-vp-toggle');
  }

  _bindEvents() {
    let searchTimer = null;
    this.searchEl.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        this.state.search = this.searchEl.value.trim();
        this._emitFilterChange();
      }, 120);
    });

    this.container.addEventListener('click', (e) => {
      if (e.target.closest('#sb-vp-toggle')) {
        if (this.callbacks.onToggleViewportSync) this.callbacks.onToggleViewportSync();
        return;
      }

      const catBtn = e.target.closest('[data-category]');
      if (catBtn) {
        this.state.onlyBookmarks = false;
        this.state.category = catBtn.dataset.category;
        this._syncTabUI();
        this._emitFilterChange();
        return;
      }

      const bmTab = e.target.closest('[data-bookmark-tab]');
      if (bmTab) {
        this.state.onlyBookmarks = !this.state.onlyBookmarks;
        this._syncTabUI();
        this._emitFilterChange();
        return;
      }

      const contBtn = e.target.closest('[data-continent]');
      if (contBtn) {
        this.state.continent = contBtn.dataset.continent;
        this.container.querySelectorAll('[data-continent]').forEach((el) => {
          el.classList.toggle('is-active', el.dataset.continent === this.state.continent);
        });
        this._emitFilterChange();
        return;
      }

      const bmBtn = e.target.closest('[data-action="bookmark"]');
      if (bmBtn) {
        e.stopPropagation();
        const id = bmBtn.dataset.id;
        const item = this.state.items.find((x) => x.id === id);
        if (item && this.callbacks.onToggleBookmark) {
          this.callbacks.onToggleBookmark(item);
        }
        return;
      }

      const card = e.target.closest('.news-card');
      if (card) {
        const id = card.dataset.id;
        const item = this.state.items.find((x) => x.id === id);
        if (item && this.callbacks.onSelect) {
          this.callbacks.onSelect(item);
        }
      }
    });

    this.listEl.addEventListener('mouseover', (e) => {
      const card = e.target.closest('.news-card');
      if (!card) return;
      const item = this.state.items.find((x) => x.id === card.dataset.id);
      if (item && this.callbacks.onHover) this.callbacks.onHover(item);
    });
    this.listEl.addEventListener('mouseleave', () => {
      if (this.callbacks.onHover) this.callbacks.onHover(null);
    });
  }

  _syncTabUI() {
    this.container.querySelectorAll('[data-category]').forEach((el) => {
      const active = !this.state.onlyBookmarks && el.dataset.category === this.state.category;
      el.classList.toggle('is-active', active);
      el.setAttribute('aria-selected', String(active));
    });
    const bmTab = this.container.querySelector('[data-bookmark-tab]');
    if (bmTab) {
      bmTab.classList.toggle('is-active', this.state.onlyBookmarks);
      bmTab.setAttribute('aria-selected', String(this.state.onlyBookmarks));
    }
  }

  _emitFilterChange() {
    if (this.callbacks.onFilterChange) {
      this.callbacks.onFilterChange({
        search: this.state.search,
        category: this.state.category,
        continent: this.state.continent,
        onlyBookmarks: this.state.onlyBookmarks,
      });
    }
  }

  focusSearch() {
    if (this.searchEl) {
      this.searchEl.focus();
      this.searchEl.select();
    }
  }

  setBookmarks(bookmarkIds) {
    this.state.bookmarks = bookmarkIds instanceof Set ? bookmarkIds : new Set(bookmarkIds);
    this.listEl.querySelectorAll('[data-action="bookmark"]').forEach((btn) => {
      const on = this.state.bookmarks.has(btn.dataset.id);
      btn.classList.toggle('is-saved', on);
      btn.setAttribute('aria-label', on ? '取消收藏' : '收藏文章');
      btn.title = on ? '取消收藏' : '收藏文章';
    });
  }

  setSelected(itemId) {
    this.state.selectedId = itemId || null;
    this.listEl.querySelectorAll('.news-card').forEach((el) => {
      el.classList.toggle('is-selected', el.dataset.id === this.state.selectedId);
    });
  }

  setViewportBanner({ visible = false, label = '', count = 0, synced = true } = {}) {
    if (!this.vpStrip) return;
    if (!visible) {
      this.vpStrip.hidden = true;
      return;
    }
    this.vpStrip.hidden = false;
    this.vpStrip.classList.toggle('is-synced', synced);
    this.vpLabel.textContent = synced
      ? `当前视野：${label} · ${count} 条`
      : `已展示全部 · 视野含 ${count} 条`;
    this.vpToggle.textContent = synced ? '查看全部' : '仅看视野';
  }

  setUpdatedAt(isoString) {
    this.state.updatedAt = isoString;
    if (this.updatedEl) {
      this.updatedEl.textContent = isoString ? `更新于 ${formatRelativeTime(isoString)}` : '等待同步';
    }
  }

  render(items, { totalCount, updatedAt } = {}) {
    this.state.items = items;
    if (totalCount != null) this.state.totalCount = totalCount;
    if (updatedAt !== undefined) this.setUpdatedAt(updatedAt);

    this.countEl.textContent = String(items.length);

    if (!items.length) {
      this.listEl.innerHTML = `
        <div class="sb-empty">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M16.5 16.5L21 21" stroke-linecap="round" />
          </svg>
          <div>${this.state.onlyBookmarks ? '还没有收藏的新闻' : '当前筛选条件下暂无要闻'}</div>
          <span>${this.state.onlyBookmarks ? '点击文章卡片或阅读器中的书签图标即可收藏' : '尝试切换分类、时间范围或清空搜索关键词'}</span>
        </div>
      `;
      return;
    }

    const html = items
      .map((item) => {
        const meta = getCategoryMeta(item.category);
        const city = item.location?.name || item.location?.continentLabel || '全球';
        const fallback = getFallbackThumb(item.category, city);
        const imgSrc = sanitizeUrl(item.image) || fallback;
        const isSaved = this.state.bookmarks.has(item.id);
        const isSelected = item.id === this.state.selectedId;
        const accent = item.isBreaking ? '#fb7185' : meta.color;
        const importanceLevel = item.importance >= 85 ? 'high' : item.importance >= 65 ? 'mid' : 'low';

        return `
          <article class="news-card${isSelected ? ' is-selected' : ''}${item.isBreaking ? ' is-breaking' : ''}" data-id="${escapeHtml(item.id)}" role="listitem" tabindex="0" style="--cat-color:${accent}">
            <div class="nc-thumb-box">
              <img class="nc-thumb" src="${escapeHtml(imgSrc)}" data-fallback="${escapeHtml(fallback)}" loading="lazy" decoding="async" alt="" />
              ${item.isBreaking ? '<span class="nc-badge-breaking">突发</span>' : ''}
            </div>
            <div class="nc-body">
              <div class="nc-top-meta">
                <span class="nc-cat-dot nc-imp-${importanceLevel}" title="热度指数 ${item.importance || 50}"></span>
                <span class="nc-city">${escapeHtml(city)}</span>
                <span class="nc-sep">·</span>
                <span class="nc-source">${escapeHtml(item.source || '')}</span>
                <button class="nc-bm-btn${isSaved ? ' is-saved' : ''}" type="button" data-action="bookmark" data-id="${escapeHtml(item.id)}" title="${isSaved ? '取消收藏' : '收藏文章'}" aria-label="${isSaved ? '取消收藏' : '收藏文章'}">
                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 2.5h8v11L8 10.7 4 13.5V2.5z" stroke-linejoin="round"/></svg>
                </button>
              </div>
              <h3 class="nc-title">${escapeHtml(item.title)}</h3>
              <div class="nc-foot">
                <span class="nc-cat-tag">${escapeHtml(item.categoryLabel || meta.label)}</span>
                ${item.relatedLocations?.length ? `<span class="nc-arc-tag" title="含跨国关联光弧">⇌ ${escapeHtml(item.relatedLocations[0].name)}</span>` : ''}
                <span class="nc-time">${escapeHtml(formatRelativeTime(item.publishedAt))}</span>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    this.listEl.innerHTML = html;

    // Bind graceful image fallbacks
    this.listEl.querySelectorAll('.nc-thumb').forEach((img) => {
      img.addEventListener('error', () => {
        if (img.dataset.fallbackApplied) return;
        img.dataset.fallbackApplied = '1';
        img.src = img.dataset.fallback;
      });
    });

    // Keyboard activation for news cards
    this.listEl.querySelectorAll('.news-card').forEach((el) => {
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          if (e.target.closest('button')) return;
          e.preventDefault();
          const item = this.state.items.find((x) => x.id === el.dataset.id);
          if (item && this.callbacks.onSelect) this.callbacks.onSelect(item);
        }
      });
    });
  }

  refreshRelativeTimes() {
    this.setUpdatedAt(this.state.updatedAt);
    this.listEl.querySelectorAll('.news-card').forEach((el) => {
      const item = this.state.items.find((x) => x.id === el.dataset.id);
      if (!item) return;
      const t = el.querySelector('.nc-time');
      if (t) t.textContent = formatRelativeTime(item.publishedAt);
    });
  }
}
