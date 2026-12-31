import {
  CONTINENTS,
  escapeHtml,
  formatDateTimeBJT,
  formatRelativeTime,
  getCategoryMeta,
  getFallbackThumb,
  sanitizeUrl,
} from '../utils/format.js';

export class DigestModal {
  constructor(dialogEl, callbacks = {}) {
    this.dialog = dialogEl;
    this.callbacks = callbacks;

    this.dialog.addEventListener('click', (e) => {
      // Close when clicking the native backdrop outside the dialog inner box
      if (e.target === this.dialog) {
        this.close();
      }
    });
  }

  open(items = [], sourcesStatus = [], updatedAt = null) {
    const continentsCovered = new Set(
      items.map((x) => x.location?.continent).filter((c) => c && c !== 'global')
    );
    const breakingCount = items.filter((x) => x.isBreaking).length;
    const activeSources = (sourcesStatus || []).filter((s) => s.ok).length;

    // Group items by continent order
    const groups = [];
    for (const c of CONTINENTS) {
      if (c.id === 'all') continue;
      const list = items.filter((x) => x.location?.continent === c.id);
      if (list.length) {
        groups.push({ id: c.id, label: c.label, items: list.slice(0, 6), total: list.length });
      }
    }
    const globalList = items.filter((x) => !x.location?.continent || x.location?.continent === 'global');
    if (globalList.length) {
      groups.push({ id: 'global', label: '全球 / 综合', items: globalList.slice(0, 4), total: globalList.length });
    }

    this.dialog.innerHTML = `
      <div class="dm-panel">
        <header class="dm-header">
          <div>
            <h2 class="dm-title">近 12 小时全球要闻总览</h2>
            <div class="dm-subtitle">数据同步于 ${escapeHtml(formatDateTimeBJT(updatedAt) || '刚刚')}（严格筛选 12 小时内）· 点击任意卡片即可飞往坐标并展开详尽阅读</div>
          </div>
          <button type="button" class="dm-close-btn" id="dm-close" aria-label="关闭总览">
            <svg viewBox="0 0 16 16" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg>
          </button>
        </header>

        <div class="dm-kpis">
          <div class="dm-kpi">
            <span class="dm-kpi-val">${items.length}</span>
            <span class="dm-kpi-label">总要闻数</span>
          </div>
          <div class="dm-kpi">
            <span class="dm-kpi-val">${continentsCovered.size}</span>
            <span class="dm-kpi-label">覆盖大洲</span>
          </div>
          <div class="dm-kpi is-breaking">
            <span class="dm-kpi-val">${breakingCount}</span>
            <span class="dm-kpi-label">突发快讯</span>
          </div>
          <div class="dm-kpi is-emerald">
            <span class="dm-kpi-val">${activeSources}</span>
            <span class="dm-kpi-label">活跃信源</span>
          </div>
        </div>

        <div class="dm-body">
          ${groups
            .map(
              (g) => `
                <section class="dm-section">
                  <div class="dm-sec-head">
                    <h3>${escapeHtml(g.label)}</h3>
                    <span class="dm-sec-count">${g.total} 条动态</span>
                  </div>
                  <div class="dm-grid">
                    ${g.items
                      .map((item) => {
                        const meta = getCategoryMeta(item.category);
                        const city = item.location?.name || g.label;
                        const fallback = getFallbackThumb(item.category, city);
                        const imgSrc = sanitizeUrl(item.image) || fallback;
                        return `
                          <button type="button" class="dm-card" data-id="${escapeHtml(item.id)}" style="--cat-color:${item.isBreaking ? '#fb7185' : meta.color}">
                            <img class="dm-card-img" src="${escapeHtml(imgSrc)}" data-fallback="${escapeHtml(fallback)}" loading="lazy" alt="" />
                            <div class="dm-card-body">
                              <div class="dm-card-meta">
                                <span class="dm-tag">${escapeHtml(item.categoryLabel || meta.label)}</span>
                                ${item.isBreaking ? '<span class="dm-breaking">突发</span>' : ''}
                                <span class="dm-loc">${escapeHtml(city)}</span>
                                <span class="dm-time">${escapeHtml(formatRelativeTime(item.publishedAt))}</span>
                              </div>
                              <div class="dm-card-title">${escapeHtml(item.title)}</div>
                            </div>
                          </button>
                        `;
                      })
                      .join('')}
                  </div>
                </section>
              `
            )
            .join('')}
        </div>
      </div>
    `;

    this.dialog.querySelector('#dm-close')?.addEventListener('click', () => this.close());

    this.dialog.querySelectorAll('.dm-card-img').forEach((img) => {
      img.addEventListener('error', () => {
        if (img.dataset.fallbackApplied) return;
        img.dataset.fallbackApplied = '1';
        img.src = img.dataset.fallback;
      });
    });

    this.dialog.querySelectorAll('.dm-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = items.find((x) => x.id === btn.dataset.id);
        this.close();
        if (item && this.callbacks.onSelect) this.callbacks.onSelect(item);
      });
    });

    if (!this.dialog.open) {
      this.dialog.showModal();
    }
  }

  close() {
    if (this.dialog.open) this.dialog.close();
  }
}
