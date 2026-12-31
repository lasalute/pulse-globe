'use strict';

const crypto = require('node:crypto');
const { NEWS_SOURCES, normalizeImageUrl, stripHtml } = require('./sources');
const { geoTagItems } = require('./geoTagger');
const { saveFeedCache, loadFeedCache } = require('./cache');

const CACHE_TTL_MS = 3 * 60 * 1000;
const HOURS_12_MS = 12 * 60 * 60 * 1000;
const HOURS_18_MS = 18 * 60 * 60 * 1000;
const MAX_ITEMS = 150;
const MAX_CHINA_DOMESTIC = 38;
const MAX_ASIA_TOTAL = 58;

const CATEGORY_LABELS = {
  world: '国际',
  finance: '财经',
  tech: '科技',
  society: '社会',
  science: '科学',
  sports: '文体',
};

const BREAKING_RE = /突发|重磅|快讯|刚刚|紧急|官宣|爆发|升级|签署|发射|地震|空袭|停火|撤离|降息|创历史|突破|坠毁|击落|宣布|制裁/;
const SCIENCE_RE = /航天|火箭|卫星|飞船|空间站|嫦娥|神舟|天宫|月球|火星|太阳风暴|望远镜|小行星|量子|核聚变|超导|基因|科研|科学家|科考|南极|北极|深海|天文|探测|诺贝尔|太空|NASA|SpaceX|星舰/i;
const INTL_SIGNIFICANCE_RE = /联合国|安理会|欧盟|北约|G7|G20|APEC|美联储|央行|峰会|总统|总理|外交|协议|关税|战争|冲突|停火|制裁|芯片|人工智能|AI|大模型|新能源/;

let memoryCache = null;

function canonicalizeUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    u.hash = '';
    for (const p of ['utm_source', 'utm_medium', 'utm_campaign', 'from', 'refer', 'spm', 's']) {
      u.searchParams.delete(p);
    }
    return u.href.replace(/\/$/, '').toLowerCase();
  } catch {
    return String(rawUrl || '').trim().toLowerCase();
  }
}

function makeItemId(url, title) {
  return crypto
    .createHash('sha1')
    .update(`${canonicalizeUrl(url)}|${title}`)
    .digest('hex')
    .slice(0, 14);
}

function normalizeForSim(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '');
}

function bigrams(str) {
  const set = new Set();
  if (str.length < 2) {
    if (str) set.add(str);
    return set;
  }
  for (let i = 0; i < str.length - 1; i++) {
    set.add(str.slice(i, i + 2));
  }
  return set;
}

function diceSimilarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const setA = bigrams(a);
  const setB = bigrams(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let inter = 0;
  for (const bg of setA) {
    if (setB.has(bg)) inter += 1;
  }
  return (2 * inter) / (setA.size + setB.size);
}

function refineCategory(item) {
  let cat = CATEGORY_LABELS[item.category] ? item.category : 'world';
  const text = `${item.title} ${item.summary}`;
  if (SCIENCE_RE.test(item.title) || (cat !== 'sports' && SCIENCE_RE.test(text))) {
    cat = 'science';
  }
  return cat;
}

function scoreImportance(item, nowMs, corroborationCount) {
  let score = 42;

  const pubMs = new Date(item.publishedAt).getTime();
  const ageHours = Math.max(0, (nowMs - pubMs) / 3600000);
  if (ageHours <= 0.5) score += 26;
  else if (ageHours <= 2) score += 22;
  else if (ageHours <= 4) score += 18;
  else if (ageHours <= 8) score += 13;
  else if (ageHours <= 12) score += 8;
  else score -= 6;

  if (BREAKING_RE.test(item.title)) score += 16;
  if (INTL_SIGNIFICANCE_RE.test(item.title)) score += 10;
  if (item.category === 'world') score += 6;
  else if (item.category === 'finance' || item.category === 'science') score += 4;
  if (item.image) score += 8;
  if (item.relatedLocations && item.relatedLocations.length > 0) score += 6;
  if (corroborationCount > 1) score += Math.min(12, (corroborationCount - 1) * 6);
  if (item.summary && item.summary.length >= 45 && item.summary !== item.title) score += 3;

  return Math.max(1, Math.min(100, Math.round(score)));
}

function diversifyTopItems(items) {
  // Strongly balance the Top 30 global hero items across ALL continents and avoid
  // over-concentrating domestic China news or repeating the same city.
  const remaining = [...items].sort((a, b) => b.importance - a.importance);
  const selected = [];
  const targetTop = Math.min(30, remaining.length);
  const contCount = new Map();
  const catCount = new Map();
  const cityCount = new Map();
  let chinaCount = 0;

  while (selected.length < targetTop && remaining.length > 0) {
    let bestIdx = 0;
    let bestAdj = -Infinity;
    const scan = Math.min(remaining.length, 90);
    for (let i = 0; i < scan; i++) {
      const it = remaining[i];
      const cont = it.location.continent || 'global';
      const cc = contCount.get(cont) || 0;
      const kc = catCount.get(it.category) || 0;
      const cityKey = it.location.name || '';
      const cityRepeat = cityCount.get(cityKey) || 0;
      const isChina = it.location.country === '中国';

      // Encourage Americas, Europe, Middle East, Africa, Oceania alongside Asia
      let contBonus = 0;
      if (cc === 0) contBonus = 24;
      else if (cc === 1) contBonus = 15;
      else if (cc === 2) contBonus = 8;
      else if (cont === 'asia' && cc >= 6) contBonus = -14 * (cc - 5);
      else if (cc >= 8) contBonus = -8 * (cc - 7);

      const chinaPenalty = isChina ? -10 - Math.max(0, chinaCount - 3) * 8 : 0;
      const cityPenalty = -12 * cityRepeat;
      const catBonus = kc === 0 ? 6 : kc >= 8 ? -4 : 0;
      const imgBonus = it.image ? 4 : -3;
      const adj = it.importance + contBonus + chinaPenalty + cityPenalty + catBonus + imgBonus;
      if (adj > bestAdj) {
        bestAdj = adj;
        bestIdx = i;
      }
    }
    const [picked] = remaining.splice(bestIdx, 1);
    const pCont = picked.location.continent || 'global';
    contCount.set(pCont, (contCount.get(pCont) || 0) + 1);
    catCount.set(picked.category, (catCount.get(picked.category) || 0) + 1);
    const pCity = picked.location.name || '';
    cityCount.set(pCity, (cityCount.get(pCity) || 0) + 1);
    if (picked.location.country === '中国') chinaCount += 1;
    selected.push(picked);
  }

  return [...selected, ...remaining];
}

function rebalanceGlobalPool(items) {
  const diversified = diversifyTopItems(items);
  const picked = [];
  const overflow = [];
  let chinaCount = 0;
  let asiaCount = 0;

  // First pass: prefer image-bearing items while respecting China/Asia balance caps
  const nonHero = diversified.slice(30);
  const orderedRest = [
    ...nonHero.filter((x) => x.image),
    ...nonHero.filter((x) => !x.image),
  ];
  const ordered = [...diversified.slice(0, 30), ...orderedRest];

  for (const it of ordered) {
    if (picked.length >= MAX_ITEMS) break;
    const isChina = it.location?.country === '中国';
    const isAsia = it.location?.continent === 'asia';

    if ((isChina && chinaCount >= MAX_CHINA_DOMESTIC) || (isAsia && asiaCount >= MAX_ASIA_TOTAL)) {
      overflow.push(it);
      continue;
    }
    picked.push(it);
    if (isChina) chinaCount += 1;
    if (isAsia) asiaCount += 1;
  }

  // Only backfill from overflow if we still have room below MAX_ITEMS
  for (const it of overflow) {
    if (picked.length >= MAX_ITEMS) break;
    picked.push(it);
  }

  return picked;
}

function getCachedNews() {
  if (memoryCache && Array.isArray(memoryCache.items) && memoryCache.items.length > 0) {
    return memoryCache;
  }
  const disk = loadFeedCache();
  if (disk) {
    memoryCache = disk;
    return disk;
  }
  return null;
}

async function fetchGlobalNews(options = {}) {
  const forceRefresh = Boolean(options && options.forceRefresh);
  const nowMs = Date.now();

  if (!forceRefresh) {
    const cached = getCachedNews();
    if (cached && cached.updatedAt) {
      const age = nowMs - new Date(cached.updatedAt).getTime();
      if (age >= 0 && age < CACHE_TTL_MS) {
        return { ...cached, fromCache: true };
      }
    }
  }

  const enabledSources = NEWS_SOURCES.filter((s) => s.enabled);
  const sourceTasks = enabledSources.map(async (src) => {
    const t0 = Date.now();
    try {
      const rawItems = await src.fetch();
      const valid = Array.isArray(rawItems)
        ? rawItems.filter((it) => it && it.title && it.url && /^https?:\/\//i.test(it.url))
        : [];
      return {
        status: {
          id: src.id,
          name: src.name,
          ok: valid.length > 0,
          count: valid.length,
          latencyMs: Date.now() - t0,
          ...(valid.length === 0 ? { error: 'Empty feed' } : {}),
        },
        items: valid,
      };
    } catch (err) {
      return {
        status: {
          id: src.id,
          name: src.name,
          ok: false,
          count: 0,
          latencyMs: Date.now() - t0,
          error: err?.message || String(err),
        },
        items: [],
      };
    }
  });

  const settled = await Promise.allSettled(sourceTasks);
  const sourcesStatus = [];
  const rawCollected = [];

  for (const r of settled) {
    if (r.status === 'fulfilled') {
      sourcesStatus.push(r.value.status);
      rawCollected.push(...r.value.items);
    }
  }

  if (rawCollected.length === 0) {
    const fallback = getCachedNews();
    if (fallback) {
      return {
        ...fallback,
        fromCache: true,
        sourcesStatus,
      };
    }
    return {
      updatedAt: new Date(nowMs).toISOString(),
      fromCache: false,
      sourcesStatus,
      items: [],
    };
  }

  // Normalize & sanitize fields
  const normalized = rawCollected
    .map((it) => {
      const title = stripHtml(it.title).slice(0, 120);
      let summary = stripHtml(it.summary || '');
      if (!summary || summary.length < 6) summary = title;
      summary = summary.slice(0, 220);

      let pubMs = it.publishedAt ? new Date(it.publishedAt).getTime() : NaN;
      if (Number.isNaN(pubMs) || pubMs > nowMs + 60 * 60 * 1000) {
        // Clamp invalid/future dates cleanly
        pubMs = Number.isNaN(pubMs) ? nowMs : nowMs;
      }

      const category = refineCategory({ ...it, title, summary });
      return {
        id: makeItemId(it.url, title),
        title,
        summary,
        url: it.url,
        canonUrl: canonicalizeUrl(it.url),
        normTitle: normalizeForSim(title),
        source: stripHtml(it.source || '全球要闻').slice(0, 20),
        sourceId: it.sourceId || 'unknown',
        category,
        categoryLabel: CATEGORY_LABELS[category],
        publishedAt: new Date(pubMs).toISOString(),
        pubMs,
        image: normalizeImageUrl(it.image, it.url),
        tags: Array.isArray(it.tags) ? it.tags.filter(Boolean).slice(0, 5) : [],
      };
    })
    .filter((it) => it.title.length >= 6);

  // Strict 12-hour freshness filtering; emergency 18h fallback ONLY if < 12 items exist
  let fresh = normalized.filter((it) => nowMs - it.pubMs <= HOURS_12_MS);
  if (fresh.length < 12) {
    fresh = normalized.filter((it) => nowMs - it.pubMs <= HOURS_18_MS);
  }

  // Sort image-bearing & newest first so dedup prefers richer entries
  fresh.sort((a, b) => {
    const imgDiff = (b.image ? 1 : 0) - (a.image ? 1 : 0);
    if (imgDiff !== 0) return imgDiff;
    const sumDiff = (b.summary.length > 30 ? 1 : 0) - (a.summary.length > 30 ? 1 : 0);
    if (sumDiff !== 0) return sumDiff;
    return b.pubMs - a.pubMs;
  });

  // Deduplicate by canonical URL & bigram Dice similarity >= 0.72
  const seenUrls = new Set();
  const deduped = [];
  for (const item of fresh) {
    if (seenUrls.has(item.canonUrl)) continue;
    let dupTarget = null;
    for (const existing of deduped) {
      if (diceSimilarity(item.normTitle, existing.normTitle) >= 0.72) {
        dupTarget = existing;
        break;
      }
    }
    if (dupTarget) {
      dupTarget.corroboration.add(item.sourceId);
      if (!dupTarget.image && item.image) dupTarget.image = item.image;
      if (item.summary.length > dupTarget.summary.length && dupTarget.summary.length < 40) {
        dupTarget.summary = item.summary;
      }
      if (item.pubMs > dupTarget.pubMs) {
        dupTarget.pubMs = item.pubMs;
        dupTarget.publishedAt = item.publishedAt;
      }
      continue;
    }
    seenUrls.add(item.canonUrl);
    deduped.push({ ...item, corroboration: new Set([item.sourceId]) });
  }

  // Geo-tag + deterministic spherical jitter
  const geoTagged = geoTagItems(deduped);

  // Score importance & breaking status
  const scored = geoTagged.map((it) => {
    const importance = scoreImportance(it, nowMs, it.corroboration.size);
    const ageHours = Math.max(0, (nowMs - it.pubMs) / 3600000);
    const isBreaking =
      (BREAKING_RE.test(it.title) && ageHours <= 6) || (importance >= 85 && ageHours <= 4);

    return {
      id: it.id,
      title: it.title,
      summary: it.summary,
      url: it.url,
      source: it.source,
      sourceId: it.sourceId,
      category: it.category,
      categoryLabel: it.categoryLabel,
      publishedAt: it.publishedAt,
      image: it.image || null,
      importance,
      isBreaking,
      location: it.location,
      relatedLocations: it.relatedLocations,
      tags: it.tags,
    };
  });

  // Balance global pool so non-Asia continents make up ~60%+ when available
  const finalItems = rebalanceGlobalPool(scored);

  // Guarantee at least top 3 breaking markers if very few keyword-triggered breaking items
  const breakingCount = finalItems.filter((x) => x.isBreaking).length;
  if (breakingCount < 4) {
    for (let i = 0; i < Math.min(4, finalItems.length); i++) {
      finalItems[i].isBreaking = true;
    }
  }

  const result = {
    updatedAt: new Date(nowMs).toISOString(),
    fromCache: false,
    sourcesStatus,
    items: finalItems,
  };

  memoryCache = result;
  saveFeedCache(result);
  return result;
}

module.exports = {
  fetchGlobalNews,
  getCachedNews,
};
