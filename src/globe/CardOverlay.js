import {
  escapeHtml,
  formatRelativeTime,
  getCategoryMeta,
  getFallbackThumb,
  sanitizeUrl,
} from '../utils/format.js';

const CARD_W = 180;
const CARD_H = 66;
const HYSTERESIS_MS = 560;

function rectsOverlap(a, b, pad = 12) {
  return !(
    a.x + a.w + pad <= b.x ||
    b.x + b.w + pad <= a.x ||
    a.y + a.h + pad <= b.y ||
    b.y + b.h + pad <= a.y
  );
}

export class CardOverlay {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.enabled = true;
    this.safeInsets = { left: 332, right: 16, top: 58, bottom: 86 };

    // Persistent card DOM pool keyed by item.id
    this.cardPool = new Map();
    this.activeIds = new Map();
    this.hoveredCardId = null;
    this.hoverSuppressUntil = 0;

    // SVG connector lines layer
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.setAttribute('class', 'card-connectors');
    this.container.appendChild(this.svg);

    this.cardsLayer = document.createElement('div');
    this.cardsLayer.className = 'card-items-layer';
    this.container.appendChild(this.cardsLayer);
  }

  setEnabled(enabled) {
    this.enabled = !!enabled;
    this.container.classList.toggle('is-hidden', !this.enabled);
    if (!this.enabled) {
      this.svg.innerHTML = '';
    }
  }

  setSafeInsets({ left = 16, right = 16, top = 58, bottom = 86 } = {}) {
    this.safeInsets = { left, right, top, bottom };
  }

  clearPool() {
    for (const entry of this.cardPool.values()) {
      entry.el.remove();
    }
    this.cardPool.clear();
    this.activeIds.clear();
    this.hoveredCardId = null;
    this.hoverSuppressUntil = 0;
    this.svg.innerHTML = '';
  }

  _getOrCreateCard(item) {
    if (this.cardPool.has(item.id)) {
      return this.cardPool.get(item.id);
    }

    const meta = getCategoryMeta(item.category);
    const cityName = item.location?.name || item.location?.continentLabel || '全球';
    const fallbackSrc = getFallbackThumb(item.category, cityName);
    const realSrc = sanitizeUrl(item.image);
    const imgSrc = realSrc || fallbackSrc;

    const el = document.createElement('button');
    el.type = 'button';
    el.className = `globe-card${item.isBreaking ? ' is-breaking' : ''}`;
    el.style.setProperty('--cat-color', item.isBreaking ? '#fb7185' : meta.color);
    el.dataset.id = item.id;
    el.innerHTML = `
      <span class="gc-stripe"></span>
      <div class="gc-thumb-wrap">
        <img class="gc-thumb" src="${escapeHtml(imgSrc)}" loading="lazy" decoding="async" alt="" />
        ${item.isBreaking ? '<span class="gc-breaking">突发</span>' : ''}
      </div>
      <div class="gc-body">
        <div class="gc-meta">
          <span class="gc-city">${escapeHtml(cityName)}</span>
          <span class="gc-cluster" hidden></span>
          <span class="gc-time">${escapeHtml(formatRelativeTime(item.publishedAt))}</span>
        </div>
        <div class="gc-headline">${escapeHtml(item.title)}</div>
      </div>
    `;

    const imgEl = el.querySelector('.gc-thumb');
    imgEl.addEventListener('error', () => {
      if (imgEl.dataset.fallbackApplied) return;
      imgEl.dataset.fallbackApplied = '1';
      imgEl.src = fallbackSrc;
    });

    el.addEventListener('mouseenter', () => {
      if (performance.now() < this.hoverSuppressUntil) return;
      this.hoveredCardId = item.id;
      el.classList.add('is-hovered');
      if (this.callbacks.onHover) this.callbacks.onHover(item);
    });
    el.addEventListener('mouseleave', () => {
      if (this.hoveredCardId === item.id) this.hoveredCardId = null;
      el.classList.remove('is-hovered');
      if (this.callbacks.onHover) this.callbacks.onHover(null);
    });
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hoveredCardId = null;
      this.hoverSuppressUntil = performance.now() + 1150;
      el.classList.remove('is-hovered');
      if (this.callbacks.onSelect) this.callbacks.onSelect(item);
    });

    this.cardsLayer.appendChild(el);
    const entry = { el, item, lastShownMs: 0, cx: 0, cy: 0, hasPos: false, lastAngle: -Math.PI * 0.28 };
    this.cardPool.set(item.id, entry);
    return entry;
  }

  update(projection) {
    if (!this.enabled || !projection) return;
    const {
      points,
      globeCenterX,
      globeCenterY,
      globeRadiusPx,
      width,
      height,
      tier = 'global',
      zoomLevel = 0,
    } = projection;
    const now = performance.now();

    const safeMinX = this.safeInsets.left;
    const safeMaxX = width - this.safeInsets.right;
    const safeMinY = this.safeInsets.top;
    const safeMaxY = height - this.safeInsets.bottom;
    const openW = safeMaxX - safeMinX;

    if (openW < CARD_W + 24 || safeMaxY - safeMinY < CARD_H + 24) {
      for (const entry of this.cardPool.values()) entry.el.classList.remove('is-visible');
      this.svg.innerHTML = '';
      return;
    }

    // Tier-driven balanced density limits (sweet spot between sparse & crowded)
    const maxCards =
      tier === 'global' ? (openW >= 1040 ? 10 : 8) : tier === 'regional' ? 10 : 11;
    const maxPerCity = tier === 'global' ? 1 : tier === 'regional' ? 2 : 3;
    const collisionPad = tier === 'global' ? 10 : 9;

    // Keep immediate central core clear while allowing balanced inner-mid slots
    const coreKeepoutR =
      tier === 'global'
        ? Math.max(52, globeRadiusPx * 0.34)
        : Math.max(0, globeRadiusPx * (0.28 * (1 - zoomLevel)));

    // Rank front-hemisphere candidates (do NOT boost isHovered — hovered cards lock in place)
    const candidates = points
      .filter((p) => {
        const margin = 36;
        return (
          p.x >= safeMinX - margin &&
          p.x <= safeMaxX + margin &&
          p.y >= safeMinY - margin &&
          p.y <= safeMaxY + margin
        );
      })
      .map((p) => {
        const keptAt = this.activeIds.get(p.item.id);
        const hysteresisBonus = keptAt && now - keptAt < HYSTERESIS_MS * 3 ? 20 : 0;
        const selectBonus = p.isSelected ? 500 : 0;
        const breakingBonus = p.item.isBreaking ? 16 : 0;
        const centerBonus =
          tier !== 'global' ? Math.max(0, 45 - (p.angDistFromCenter || 0)) * 0.7 : 0;
        const score =
          (p.item.importance || 50) +
          p.facing * 22 +
          breakingBonus +
          centerBonus +
          hysteresisBonus +
          selectBonus;
        return { ...p, score };
      })
      .sort((a, b) => b.score - a.score);

    // Measure live HUD keep-out zones so cards never overlap chrome
    const containerRect = this.container.getBoundingClientRect();
    const toLocalRect = (selector, pad = 10) => {
      const node = document.querySelector(selector);
      if (!node || node.hidden) return null;
      const r = node.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return null;
      return {
        x: r.left - containerRect.left - pad,
        y: r.top - containerRect.top - pad,
        w: r.width + pad * 2,
        h: r.height + pad * 2,
      };
    };

    const keepoutZones = [
      toLocalRect('.globe-controls', 10),
      toLocalRect('#timeline-bar', 10),
      toLocalRect('#autopilot-hud', 10),
      toLocalRect('#zoom-hud', 10),
    ].filter(Boolean);

    const placed = [];
    const usedCities = new Map();
    const nextActive = new Map();
    const lines = [];
    let lockedHoveredId = null;

    // 1. Lock the currently hovered card at its EXACT screen position (0.0px movement)
    if (this.hoveredCardId && now >= this.hoverSuppressUntil) {
      const hEntry = this.cardPool.get(this.hoveredCardId);
      const hCand = candidates.find((c) => c.item.id === this.hoveredCardId);
      if (hEntry && hEntry.hasPos && hEntry.el.classList.contains('is-visible') && hCand) {
        const lockedRect = { x: hEntry.cx, y: hEntry.cy, w: CARD_W, h: CARD_H };
        const insideSafe =
          lockedRect.x >= safeMinX &&
          lockedRect.x + CARD_W <= safeMaxX &&
          lockedRect.y >= safeMinY &&
          lockedRect.y + CARD_H <= safeMaxY;
        const clearHud = !keepoutZones.some((z) => rectsOverlap(lockedRect, z, 2));
        if (insideSafe && clearHud) {
          lockedHoveredId = this.hoveredCardId;
          const cityKey = hCand.item.location?.name || '';
          usedCities.set(cityKey, (usedCities.get(cityKey) || 0) + 1);
          placed.push({ cand: hCand, rect: lockedRect, cx: hEntry.cx, cy: hEntry.cy, locked: true });
          nextActive.set(lockedHoveredId, now);
        }
      }
    }

    const tryPlaceCandidate = (cand, isSelected, ignoreKeepout = false) => {
      const existing = this.cardPool.get(cand.item.id);

      // Spatial slot stickiness: keep an already-visible card at its current slot if still valid
      if (existing && existing.hasPos) {
        const curCx = existing.cx;
        const curCy = existing.cy;
        const maxBeaconDist =
          tier === 'local' ? 165 : Math.max(150, globeRadiusPx * 1.15);
        const curMidX = curCx + CARD_W * 0.5;
        const curMidY = curCy + CARD_H * 0.5;
        const curDistToBeacon = Math.hypot(curMidX - cand.x, curMidY - cand.y);
        const curInside =
          curCx >= safeMinX + 4 &&
          curCx <= safeMaxX - CARD_W - 4 &&
          curCy >= safeMinY + 4 &&
          curCy <= safeMaxY - CARD_H - 4;
        if (curInside && curDistToBeacon <= maxBeaconDist) {
          const curRect = { x: curCx, y: curCy, w: CARD_W, h: CARD_H };
          const hudOk = ignoreKeepout || !keepoutZones.some((z) => rectsOverlap(curRect, z, 2));
          const coreOk =
            isSelected ||
            coreKeepoutR <= 0 ||
            Math.hypot(curMidX - globeCenterX, curMidY - globeCenterY) >= coreKeepoutR;
          const overlapOk = !placed.some((p) => rectsOverlap(curRect, p.rect, collisionPad));
          if (hudOk && coreOk && overlapOk) {
            return { rect: curRect, cx: curCx, cy: curCy };
          }
        }
      }

      let candidateOffsets = [];

      if (tier === 'local') {
        // Place cards cleanly beside their local zoomed pins
        const angles = [
          -0.35, 0.35, -1.05, 1.05, Math.PI - 0.35, Math.PI + 0.35, -Math.PI * 0.5, Math.PI * 0.5,
        ];
        const radii = [56, 92, 128];
        for (const rad of radii) {
          for (const ang of angles) {
            candidateOffsets.push({
              cx: Math.max(safeMinX + 4, Math.min(safeMaxX - CARD_W - 4, cand.x + Math.cos(ang) * rad - CARD_W * 0.5)),
              cy: Math.max(safeMinY + 4, Math.min(safeMaxY - CARD_H - 4, cand.y + Math.sin(ang) * rad - CARD_H * 0.5)),
            });
          }
        }
      } else {
        // Global & Regional: radiate cleanly outward from the globe center along the perimeter
        const dx = cand.x - globeCenterX;
        const dy = cand.y - globeCenterY;
        const radialDist = Math.hypot(dx, dy);
        // Reuse lastAngle when beacon sits near the center to prevent atan2 flips during flyTo
        let baseAngle;
        if (radialDist >= 28) {
          baseAngle = Math.atan2(dy, dx);
          if (existing) existing.lastAngle = baseAngle;
        } else {
          baseAngle = existing ? existing.lastAngle : -Math.PI * 0.28;
        }

        const radiusTarget =
          tier === 'global'
            ? Math.max(radialDist + 64, globeRadiusPx * 0.94)
            : Math.max(radialDist + 52, globeRadiusPx * 0.72);
        const angleOffsets = [0, 0.28, -0.28, 0.56, -0.56, 0.90, -0.90, 1.28, -1.28];
        const radii =
          isSelected && radialDist < globeRadiusPx * 0.45
            ? [Math.max(76, globeRadiusPx * 0.56), globeRadiusPx * 0.76, radiusTarget]
            : tier === 'global'
              ? [radiusTarget, globeRadiusPx * 0.72, globeRadiusPx * 0.56]
              : [radiusTarget, radiusTarget + 28, Math.max(60, radialDist + 44)];

        for (const rad of radii) {
          for (const aOff of angleOffsets) {
            const ang = baseAngle + aOff;
            const anchorX = globeCenterX + Math.cos(ang) * rad;
            const anchorY = globeCenterY + Math.sin(ang) * rad;
            candidateOffsets.push({
              cx: Math.max(safeMinX + 4, Math.min(safeMaxX - CARD_W - 4, anchorX - CARD_W * 0.5)),
              cy: Math.max(safeMinY + 4, Math.min(safeMaxY - CARD_H - 4, anchorY - CARD_H * 0.5)),
            });
          }
        }
      }

      for (const pos of candidateOffsets) {
        const rect = { x: pos.cx, y: pos.cy, w: CARD_W, h: CARD_H };
        if (!ignoreKeepout && keepoutZones.some((z) => rectsOverlap(rect, z, 2))) continue;

        if (!isSelected && coreKeepoutR > 0) {
          const rcx = pos.cx + CARD_W * 0.5;
          const rcy = pos.cy + CARD_H * 0.5;
          if (Math.hypot(rcx - globeCenterX, rcy - globeCenterY) < coreKeepoutR) continue;
        }

        if (placed.some((p) => rectsOverlap(rect, p.rect, collisionPad))) continue;
        return { rect, cx: pos.cx, cy: pos.cy };
      }
      return null;
    };

    for (const cand of candidates) {
      if (cand.item.id === lockedHoveredId) continue;
      const isSelected = !!cand.isSelected;
      if (placed.length >= maxCards && !isSelected) break;

      const cityKey = cand.item.location?.name || '';
      const cityCount = usedCities.get(cityKey) || 0;
      if (!isSelected && cityCount >= maxPerCity) continue;

      let fit = tryPlaceCandidate(cand, isSelected, false);
      if (!fit && isSelected) fit = tryPlaceCandidate(cand, true, true);
      if (!fit) continue;

      usedCities.set(cityKey, cityCount + 1);
      placed.push({ cand, ...fit, locked: false });
      nextActive.set(cand.item.id, now);
    }

    const visibleSet = new Set();
    for (const { cand, cx, cy, locked } of placed) {
      const id = cand.item.id;
      visibleSet.add(id);
      const entry = this._getOrCreateCard(cand.item);
      entry.lastShownMs = now;

      // Update subtle cluster badge (+N) in global view
      const clusterEl = entry.el.querySelector('.gc-cluster');
      if (clusterEl) {
        const extra = (cand.clusterCount || 1) - 1;
        if (tier === 'global' && extra >= 1) {
          clusterEl.textContent = `+${extra}`;
          clusterEl.title = `放大查看该区域另 ${extra} 条新闻`;
          clusterEl.hidden = false;
        } else {
          clusterEl.hidden = true;
        }
      }

      const el = entry.el;
      if (!entry.hasPos) {
        entry.cx = cx;
        entry.cy = cy;
        entry.hasPos = true;
        el.style.transform = `translate3d(${entry.cx.toFixed(1)}px, ${entry.cy.toFixed(1)}px, 0)`;
      } else if (!locked) {
        const d = Math.hypot(cx - entry.cx, cy - entry.cy);
        if (d > 1.0) {
          entry.cx += (cx - entry.cx) * 0.28;
          entry.cy += (cy - entry.cy) * 0.28;
          el.style.transform = `translate3d(${entry.cx.toFixed(1)}px, ${entry.cy.toFixed(1)}px, 0)`;
        }
      }
      el.classList.add('is-visible');
      el.classList.toggle('is-hovered', !!cand.isHovered);
      el.classList.toggle('is-selected', !!cand.isSelected);

      // Delicate leader connector line
      const cardMidX = entry.cx + CARD_W * 0.5;
      const cardMidY = entry.cy + CARD_H * 0.5;
      let endX = Math.max(entry.cx + 8, Math.min(entry.cx + CARD_W - 8, cand.x));
      let endY = Math.max(entry.cy + 8, Math.min(entry.cy + CARD_H - 8, cand.y));
      if (cand.x < entry.cx) { endX = entry.cx; endY = cardMidY; }
      else if (cand.x > entry.cx + CARD_W) { endX = entry.cx + CARD_W; endY = cardMidY; }
      else if (cand.y < entry.cy) { endX = cardMidX; endY = entry.cy; }
      else if (cand.y > entry.cy + CARD_H) { endX = cardMidX; endY = entry.cy + CARD_H; }

      const meta = getCategoryMeta(cand.item.category);
      const stroke = cand.item.isBreaking ? '#fb7185' : meta.color;
      const isFocus = cand.isHovered || cand.isSelected;
      const lineOpacity = isFocus ? 0.90 : 0.38;
      const elbowX = cand.x + (endX - cand.x) * 0.45;
      const elbowY = cand.y + (endY - cand.y) * 0.65;

      lines.push(
        `<path d="M${cand.x.toFixed(1)},${cand.y.toFixed(1)} Q${elbowX.toFixed(1)},${elbowY.toFixed(1)} ${endX.toFixed(1)},${endY.toFixed(1)}" fill="none" stroke="${stroke}" stroke-opacity="${lineOpacity.toFixed(2)}" stroke-width="${isFocus ? 1.5 : 0.9}"/>` +
        `<circle cx="${cand.x.toFixed(1)}" cy="${cand.y.toFixed(1)}" r="${isFocus ? 3.2 : 2.1}" fill="${stroke}" fill-opacity="${Math.min(1, lineOpacity + 0.35).toFixed(2)}"/>`
      );
    }

    for (const [id, entry] of this.cardPool.entries()) {
      if (!visibleSet.has(id)) {
        entry.el.classList.remove('is-visible');
        entry.cx = 0;
        entry.cy = 0;
        entry.hasPos = false;
        if (this.hoveredCardId === id) this.hoveredCardId = null;
        if (now - entry.lastShownMs > 12000 && this.cardPool.size > 32) {
          entry.el.remove();
          this.cardPool.delete(id);
        }
      }
    }

    this.activeIds = nextActive;
    this.svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    this.svg.innerHTML = lines.join('');
  }

  refreshRelativeTimes() {
    for (const entry of this.cardPool.values()) {
      const timeEl = entry.el.querySelector('.gc-time');
      if (timeEl) timeEl.textContent = formatRelativeTime(entry.item.publishedAt);
    }
  }
}
