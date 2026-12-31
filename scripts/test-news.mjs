import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { fetchGlobalNews, getCachedNews } = require('../electron/news/aggregator');
const { fetchArticleDetail } = require('../electron/news/articleReader');
const { initCache, getBookmarks, toggleBookmark, saveFeedCache, loadFeedCache } = require('../electron/news/cache');
const { PLACE_COUNT } = require('../electron/news/geoTagger');

console.log(`[test-news] Gazetteer entries: ${PLACE_COUNT}`);
assert.ok(PLACE_COUNT >= 150, `Expected comprehensive gazetteer, got ${PLACE_COUNT}`);

const tmpCacheDir = path.join(os.tmpdir(), `pulse-globe-test-${Date.now()}`);
initCache(tmpCacheDir);

console.log('[test-news] Fetching live global news (NO VPN)...');
const t0 = Date.now();
const feed = await fetchGlobalNews({ forceRefresh: true });
const elapsed = Date.now() - t0;

console.log(`[test-news] Completed in ${elapsed}ms, total items: ${feed.items.length}, fromCache: ${feed.fromCache}`);
console.log('[test-news] Sources status:');
for (const s of feed.sourcesStatus) {
  console.log(`  - ${s.name} (${s.id}): ok=${s.ok}, count=${s.count}, latency=${s.latencyMs}ms${s.error ? `, error=${s.error}` : ''}`);
}

const okSources = feed.sourcesStatus.filter((s) => s.ok);
assert.ok(okSources.length >= 4, `Expected >= 4 working sources, got ${okSources.length}`);
assert.ok(feed.items.length >= 30, `Expected >= 30 fresh items, got ${feed.items.length}`);

// Validate data shape contract
const validCats = new Set(['world', 'finance', 'tech', 'society', 'science', 'sports']);
const validContinents = new Set(['asia', 'europe', 'americas', 'middle_east', 'africa', 'oceania', 'global']);

for (const item of feed.items) {
  assert.ok(item.id && item.title && item.url && item.source, `Invalid item core fields: ${item.title}`);
  assert.ok(validCats.has(item.category), `Invalid category: ${item.category}`);
  assert.ok(item.importance >= 1 && item.importance <= 100, `Invalid importance: ${item.importance}`);
  assert.ok(typeof item.isBreaking === 'boolean', 'isBreaking must be boolean');
  assert.ok(item.location && validContinents.has(item.location.continent), `Invalid continent: ${item.location?.continent}`);
  assert.ok(Number.isFinite(item.location.displayLat) && Number.isFinite(item.location.displayLng), 'Invalid coords');
  assert.ok(Array.isArray(item.relatedLocations), 'relatedLocations must be array');
}

const withImg = feed.items.filter((x) => typeof x.image === 'string' && x.image.startsWith('https://'));
const imgPct = ((withImg.length / feed.items.length) * 100).toFixed(1);
console.log(`[test-news] HTTPS images: ${withImg.length}/${feed.items.length} (${imgPct}%)`);
assert.ok(withImg.length / feed.items.length >= 0.6, `Expected >= 60% valid https:// images, got ${imgPct}%`);

const continents = {};
for (const x of feed.items) {
  continents[x.location.continentLabel] = (continents[x.location.continentLabel] || 0) + 1;
}
const chinaCount = feed.items.filter((x) => x.location.country === '中国').length;
const asiaCount = feed.items.filter((x) => x.location.continent === 'asia').length;
const nonAsiaCount = feed.items.length - asiaCount;
console.log(`[test-news] Balance: China=${chinaCount} (${((chinaCount/feed.items.length)*100).toFixed(1)}%), Asia=${asiaCount} (${((asiaCount/feed.items.length)*100).toFixed(1)}%), Non-Asia=${nonAsiaCount} (${((nonAsiaCount/feed.items.length)*100).toFixed(1)}%)`);
console.log('[test-news] Continents:', JSON.stringify(continents));
assert.ok(Object.keys(continents).length >= 4, `Expected >= 4 continents, got ${Object.keys(continents).length}`);

const categories = {};
for (const x of feed.items) {
  categories[x.categoryLabel] = (categories[x.categoryLabel] || 0) + 1;
}
console.log('[test-news] Categories:', JSON.stringify(categories));

const withArcs = feed.items.filter((x) => x.relatedLocations.length > 0);
console.log(`[test-news] Items with cross-border arcs (relatedLocations): ${withArcs.length}`);
assert.ok(withArcs.length >= 10, `Expected >= 10 items with relatedLocations, got ${withArcs.length}`);
console.log('[test-news] Sample arcs:');
for (const a of withArcs.slice(0, 6)) {
  console.log(`  - ${a.location.name} -> ${a.relatedLocations.map((r) => r.name).join(', ')} | ${a.title.slice(0, 40)}`);
}

// Check 12-hour strict freshness
const nowMs = Date.now();
const agesH = feed.items.map((x) => Math.max(0, (nowMs - Date.parse(x.publishedAt)) / 3600000));
const minAgeH = Math.min(...agesH);
const maxAgeH = Math.max(...agesH);
console.log(`[test-news] Freshness window: newest=${(minAgeH * 60).toFixed(0)}m, oldest=${maxAgeH.toFixed(2)}h`);
assert.ok(maxAgeH <= 12.1, `Expected all items <= 12h old, got max ${maxAgeH.toFixed(2)}h`);

// Check top 12 global diversity
const top12Cities = new Set(feed.items.slice(0, 12).map((x) => x.location.name));
const top12Conts = new Set(feed.items.slice(0, 12).map((x) => x.location.continent));
console.log(`[test-news] Top 12 diversity: ${top12Cities.size} unique cities across ${top12Conts.size} continents (${[...top12Cities].join(', ')})`);

// Check breaking & sample top headlines
const breaking = feed.items.filter((x) => x.isBreaking);
console.log(`[test-news] Breaking items: ${breaking.length}`);

// Check cache hit & disk roundtrip
const cachedMem = await fetchGlobalNews({ forceRefresh: false });
assert.equal(cachedMem.fromCache, true, 'Expected second call within TTL to return fromCache: true');
assert.ok(getCachedNews()?.items?.length === feed.items.length, 'getCachedNews mismatch');
saveFeedCache(feed);
const reloaded = loadFeedCache();
assert.ok(reloaded && reloaded.items.length === feed.items.length, 'Cache disk roundtrip failed');

// Check bookmarks toggle
const sampleItem = feed.items[0];
const b1 = toggleBookmark(sampleItem);
assert.equal(b1.bookmarked, true, 'Expected bookmarked=true on add');
assert.equal(getBookmarks().length, 1, 'Expected 1 bookmark');
const b2 = toggleBookmark(sampleItem);
assert.equal(b2.bookmarked, false, 'Expected bookmarked=false on remove');
assert.equal(getBookmarks().length, 0, 'Expected 0 bookmarks');
console.log('[test-news] Cache & bookmarks roundtrip: OK');

// Test live full-article extractions across diverse sources
const pickBySource = new Map();
for (const item of feed.items) {
  if (!pickBySource.has(item.sourceId)) {
    pickBySource.set(item.sourceId, item);
  }
}
const samples = [...pickBySource.values()].slice(0, 6);
console.log(`[test-news] Extracting full articles from ${samples.length} sources...`);
const extractions = await Promise.all(samples.map((it) => fetchArticleDetail(it.url, it)));
let extractedOkCount = 0;
for (let i = 0; i < samples.length; i++) {
  const s = samples[i];
  const d = extractions[i];
  if (d.extractedOk && d.paragraphs.length >= 2) extractedOkCount += 1;
  console.log(
    `  - [${s.sourceId}] ok=${d.extractedOk}, paras=${d.paragraphs.length}, imgs=${d.images.length}, words=${d.wordCount}, readMin=${d.readMinutes} | ${d.title.slice(0, 38)}`
  );
}
assert.ok(extractedOkCount >= 3, `Expected >= 3 full-article extractions, got ${extractedOkCount}`);

// Clean up temp test cache dir
fs.rmSync(tmpCacheDir, { recursive: true, force: true });
console.log('[test-news] ALL CHECKS PASSED!');
