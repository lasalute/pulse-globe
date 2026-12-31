import {
  escapeHtml,
  formatDateTimeBJT,
  formatRelativeTime,
  getCategoryMeta,
  getFallbackThumb,
  sanitizeUrl,
} from '../utils/format.js';

export class ReaderDrawer {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.isOpen = false;
    this.currentItem = null;
    this.fontSize = 'md'; // sm | md | lg
    this.requestSeq = 0;
  }

  open(item, { isBookmarked = false, fetchDetail } = {}) {
    if (!item) return;
    this.isOpen = true;
    this.currentItem = item;
    const seq = ++this.requestSeq;

    const meta = getCategoryMeta(item.category);
    const city = item.location?.name || item.location?.continentLabel || '全球';
    const country = item.location?.country || '';
    const fallback = getFallbackThumb(item.category, city);
    const heroSrc = sanitizeUrl(item.image) || fallback;
    const related = Array.isArray(item.relatedLocations) ? item.relatedLocations : [];

    this.container.classList.add('is-open');
    this.container.setAttribute('aria-hidden', 'false');
    this.container.style.setProperty('--cat-color', item.isBreaking ? '#fb7185' : meta.color);

    this.container.innerHTML = `
      <div class="rd-toolbar">
        <div class="rd-tb-left">
          <span class="rd-cat-pill">${escapeHtml(item.categoryLabel || meta.label)}</span>
          ${item.isBreaking ? '<span class="rd-breaking-pill">突发</span>' : ''}
        </div>
        <div class="rd-tb-right">
          <div class="rd-font-switch" role="group" aria-label="正文字号">
            <button type="button" data-font="sm" class="${this.fontSize === 'sm' ? 'is-active' : ''}">小</button>
            <button type="button" data-font="md" class="${this.fontSize === 'md' ? 'is-active' : ''}">中</button>
            <button type="button" data-font="lg" class="${this.fontSize === 'lg' ? 'is-active' : ''}">大</button>
          </div>
          <button type="button" id="rd-btn-bookmark" class="rd-icon-btn${isBookmarked ? ' is-saved' : ''}" title="${isBookmarked ? '取消收藏' : '收藏'}" aria-label="收藏文章">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 2.5h8v11L8 10.7 4 13.5V2.5z" stroke-linejoin="round"/></svg>
          </button>
          <button type="button" id="rd-btn-copy" class="rd-icon-btn" title="复制标题与摘要" aria-label="复制标题与摘要">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="5" y="5" width="8.5" height="8.5" rx="1.4"/><path d="M3 10.5V3.5A1.5 1.5 0 0 1 4.5 2h7" stroke-linecap="round"/></svg>
          </button>
          <button type="button" id="rd-btn-close" class="rd-icon-btn rd-close-btn" title="关闭 (Esc)" aria-label="关闭阅读器">
            <svg viewBox="0 0 16 16" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg>
          </button>
        </div>
      </div>

      <div class="rd-scroll font-${this.fontSize}" id="rd-scroll">
        <div class="rd-hero-wrap">
          <img class="rd-hero" src="${escapeHtml(heroSrc)}" alt="" />
          <div class="rd-hero-grad"></div>
          <div class="rd-hero-loc">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M8 14s5-4.4 5-8a5 5 0 1 0-10 0c0 3.6 5 8 5 8z"/><circle cx="8" cy="6" r="1.7"/></svg>
            <span>${escapeHtml(city)}${country && country !== city ? ` · ${escapeHtml(country)}` : ''}</span>
          </div>
        </div>

        <div class="rd-content">
          <h1 class="rd-title">${escapeHtml(item.title)}</h1>

          <div class="rd-meta-line">
            <span class="rd-source">${escapeHtml(item.source || '全球信源')}</span>
            <span class="rd-dot">•</span>
            <span>${escapeHtml(formatDateTimeBJT(item.publishedAt))} (${escapeHtml(formatRelativeTime(item.publishedAt))})</span>
          </div>
          <div id="rd-stats" class="rd-stats">正在同步正文…</div>

          ${
            related.length
              ? `
                <div class="rd-arcs">
                  <span class="rd-arcs-label">关联地理坐标</span>
                  <div class="rd-arc-chips">
                    ${related
                      .map(
                        (loc, i) =>
                          `<button type="button" class="rd-arc-chip" data-rel-idx="${i}">
                            <span class="rd-arc-dot"></span>
                            <span>${escapeHtml(loc.name)}${loc.country && loc.country !== loc.name ? ` · ${escapeHtml(loc.country)}` : ''}</span>
                          </button>`
                      )
                      .join('')}
                  </div>
                </div>
              `
              : ''
          }

          <div id="rd-article-body" class="rd-article-body">
            ${item.summary ? `<p class="rd-lead">${escapeHtml(item.summary)}</p>` : ''}
            <div class="rd-shimmer" aria-hidden="true">
              <div class="rd-shimmer-line w92"></div>
              <div class="rd-shimmer-line w100"></div>
              <div class="rd-shimmer-line w84"></div>
              <div class="rd-shimmer-line w96"></div>
              <div class="rd-shimmer-line w68"></div>
            </div>
          </div>

          <div class="rd-footer-actions">
            <button type="button" id="rd-open-ext" class="rd-primary-btn">
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M6.8 3.2H3.8a1.6 1.6 0 0 0-1.6 1.6v7.4a1.6 1.6 0 0 0 1.6 1.6h7.4a1.6 1.6 0 0 0 1.6-1.6V9.2"/><path d="M9.4 2.4h4.2v4.2M13.4 2.6L7.6 8.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
              <span>浏览器打开原文</span>
            </button>
          </div>
        </div>
      </div>
    `;

    const heroImg = this.container.querySelector('.rd-hero');
    heroImg.addEventListener('error', () => {
      if (heroImg.dataset.fallbackApplied) return;
      heroImg.dataset.fallbackApplied = '1';
      heroImg.src = fallback;
    });

    this._bindControls(item);

    if (fetchDetail) {
      fetchDetail(item.url, item)
        .then((detail) => {
          if (seq !== this.requestSeq || !this.isOpen) return;
          this._renderDetail(detail, item);
        })
        .catch(() => {
          if (seq !== this.requestSeq || !this.isOpen) return;
          this._renderDetail(null, item);
        });
    }
  }

  _bindControls(item) {
    this.container.querySelector('#rd-btn-close')?.addEventListener('click', () => {
      this.close();
    });

    this.container.querySelector('#rd-btn-bookmark')?.addEventListener('click', () => {
      if (this.callbacks.onToggleBookmark) this.callbacks.onToggleBookmark(item);
    });

    this.container.querySelector('#rd-btn-copy')?.addEventListener('click', () => {
      const text = `${item.title}\n${item.summary || ''}\n${item.url || ''}`.trim();
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).then(
          () => this.callbacks.onToast?.('已复制标题与摘要'),
          () => this.callbacks.onToast?.('复制失败，请手动选择文本')
        );
      } else {
        this.callbacks.onToast?.('已复制内容');
      }
    });

    this.container.querySelector('#rd-open-ext')?.addEventListener('click', () => {
      if (this.callbacks.onOpenExternal && item.url) {
        this.callbacks.onOpenExternal(item.url);
      }
    });

    this.container.querySelectorAll('[data-font]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.fontSize = btn.dataset.font;
        const sc = this.container.querySelector('#rd-scroll');
        if (sc) {
          sc.classList.remove('font-sm', 'font-md', 'font-lg');
          sc.classList.add(`font-${this.fontSize}`);
        }
        this.container.querySelectorAll('[data-font]').forEach((b) => {
          b.classList.toggle('is-active', b.dataset.font === this.fontSize);
        });
      });
    });

    this.container.querySelectorAll('[data-rel-idx]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const idx = Number(chip.dataset.relIdx);
        const loc = item.relatedLocations?.[idx];
        if (loc && this.callbacks.onFlyToLocation) {
          this.callbacks.onFlyToLocation(loc);
        }
      });
    });
  }

  _renderDetail(detail, item) {
    const bodyEl = this.container.querySelector('#rd-article-body');
    const statsEl = this.container.querySelector('#rd-stats');
    if (!bodyEl || !statsEl) return;

    const paragraphs = detail?.paragraphs?.length
      ? detail.paragraphs
      : item.summary
        ? [item.summary]
        : ['暂无更多正文摘要，请点击下方按钮前往原文站点查看。'];

    const images = Array.isArray(detail?.images) ? detail.images : [];
    const wordCount = detail?.wordCount || paragraphs.join('').length;
    const readMinutes = detail?.readMinutes || Math.max(1, Math.round(wordCount / 350));

    statsEl.innerHTML = [
      detail?.author ? `<span>作者：${escapeHtml(detail.author)}</span>` : '',
      `<span>约 ${wordCount} 字</span>`,
      `<span>预计阅读 ${readMinutes} 分钟</span>`,
      detail?.extractedOk ? '<span class="rd-ok-badge">全文已提取</span>' : '<span class="rd-warn-badge">摘要模式</span>',
    ]
      .filter(Boolean)
      .join('<span class="rd-dot">·</span>');

    // Deduplicate hero image if returned again as first article image
    const heroUrl = sanitizeUrl(item.image);
    const extraImages = images.filter((im) => {
      const s = sanitizeUrl(im.src);
      return s && s !== heroUrl;
    });

    const parts = [];
    if (!detail?.extractedOk) {
      parts.push(
        '<div class="rd-fallback-note">当前信源启用了动态渲染或访问限制，已展示实时摘要。可点击底部“浏览器打开原文”查看完整报道。</div>'
      );
    }

    let imgCursor = 0;
    paragraphs.forEach((p, idx) => {
      parts.push(`<p>${escapeHtml(p)}</p>`);
      if (imgCursor < extraImages.length && (idx === 1 || idx === 3 || idx === paragraphs.length - 1)) {
        const im = extraImages[imgCursor++];
        const src = sanitizeUrl(im.src);
        if (src) {
          parts.push(`
            <figure class="rd-figure">
              <img src="${escapeHtml(src)}" loading="lazy" decoding="async" alt="${escapeHtml(im.caption || '')}" />
              ${im.caption ? `<figcaption>${escapeHtml(im.caption)}</figcaption>` : ''}
            </figure>
          `);
        }
      }
    });

    bodyEl.innerHTML = parts.join('');
    bodyEl.querySelectorAll('.rd-figure img').forEach((img) => {
      img.addEventListener('error', () => {
        img.closest('.rd-figure')?.remove();
      });
    });
  }

  setBookmarked(isBookmarked) {
    const btn = this.container.querySelector('#rd-btn-bookmark');
    if (!btn) return;
    btn.classList.toggle('is-saved', !!isBookmarked);
    btn.title = isBookmarked ? '取消收藏' : '收藏';
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.currentItem = null;
    this.requestSeq++;
    this.container.classList.remove('is-open');
    this.container.setAttribute('aria-hidden', 'true');
    if (this.callbacks.onClose) this.callbacks.onClose();
  }
}
