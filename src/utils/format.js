// Shared formatting, metadata, escaping, and offline SVG placeholder helpers

export const CATEGORIES = [
  { id: 'all', label: '全部', color: '#38bdf8' },
  { id: 'world', label: '国际', color: '#38bdf8', tint: '#0c4a6e' },
  { id: 'finance', label: '财经', color: '#f59e0b', tint: '#451a03' },
  { id: 'tech', label: '科技', color: '#a78bfa', tint: '#2e1065' },
  { id: 'society', label: '社会', color: '#34d399', tint: '#064e3b' },
  { id: 'science', label: '科学', color: '#22d3ee', tint: '#083344' },
  { id: 'sports', label: '文体', color: '#fb7185', tint: '#4c0519' },
];

export const CONTINENTS = [
  { id: 'all', label: '全球' },
  { id: 'asia', label: '亚洲' },
  { id: 'europe', label: '欧洲' },
  { id: 'americas', label: '美洲' },
  { id: 'middle_east', label: '中东' },
  { id: 'africa', label: '非洲' },
  { id: 'oceania', label: '大洋洲' },
];

export const CATEGORY_MAP = Object.fromEntries(
  CATEGORIES.filter((c) => c.id !== 'all').map((c) => [c.id, c])
);

export const CONTINENT_MAP = Object.fromEntries(
  CONTINENTS.map((c) => [c.id, c.label])
);
CONTINENT_MAP.global = '全球';

export function getCategoryMeta(category) {
  return CATEGORY_MAP[category] || CATEGORY_MAP.world;
}

export function getContinentLabel(continent) {
  return CONTINENT_MAP[continent] || '全球';
}

export function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('data:image/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    return '';
  }
  return '';
}

export function formatRelativeTime(isoString, nowMs = Date.now()) {
  if (!isoString) return '刚刚';
  const ts = Date.parse(isoString);
  if (Number.isNaN(ts)) return '近期';
  const diffSec = Math.floor((nowMs - ts) / 1000);
  if (diffSec < 45) return '刚刚';
  if (diffSec < 3600) return `${Math.max(1, Math.floor(diffSec / 60))}分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}小时前`;
  const days = Math.floor(diffSec / 86400);
  if (days < 7) return `${days}天前`;
  const d = new Date(ts);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

export function formatClock(date, offsetHours = 8) {
  const utcMs = date.getTime() + date.getTimezoneOffset() * 60000;
  const target = new Date(utcMs + offsetHours * 3600000);
  const hh = String(target.getHours()).padStart(2, '0');
  const mm = String(target.getMinutes()).padStart(2, '0');
  const ss = String(target.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function formatDateTimeBJT(isoString) {
  if (!isoString) return '';
  const ts = Date.parse(isoString);
  if (Number.isNaN(ts)) return '';
  const bjt = new Date(ts + (new Date(ts).getTimezoneOffset() + 480) * 60000);
  const mo = String(bjt.getMonth() + 1).padStart(2, '0');
  const da = String(bjt.getDate()).padStart(2, '0');
  const hh = String(bjt.getHours()).padStart(2, '0');
  const mm = String(bjt.getMinutes()).padStart(2, '0');
  return `${mo}-${da} ${hh}:${mm}`;
}

const placeholderCache = new Map();

function getCategoryGlyphPath(category) {
  switch (category) {
    case 'finance':
      return '<path d="M12 36l9-10 8 7 13-16M33 17h9v9" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>';
    case 'tech':
      return '<rect x="16" y="16" width="16" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="2.3"/><path d="M20 11v5M28 11v5M20 32v5M28 32v5M11 20h5M11 28h5M32 20h5M32 28h5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>';
    case 'science':
      return '<circle cx="24" cy="24" r="3.4" fill="currentColor"/><ellipse cx="24" cy="24" rx="14" ry="5.5" transform="rotate(30 24 24)" fill="none" stroke="currentColor" stroke-width="2"/><ellipse cx="24" cy="24" rx="14" ry="5.5" transform="rotate(-30 24 24)" fill="none" stroke="currentColor" stroke-width="2"/>';
    case 'society':
      return '<path d="M24 37s-11-6.8-11-15.2a6.4 6.4 0 0 1 11-4.3 6.4 6.4 0 0 1 11 4.3C35 30.2 24 37 24 37Z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>';
    case 'sports':
      return '<circle cx="24" cy="24" r="12" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12.5 24h23M24 12c4 4 4 20 0 24M24 12c-4 4-4 20 0 24" fill="none" stroke="currentColor" stroke-width="1.6"/>';
    default:
      return '<circle cx="24" cy="24" r="12.5" fill="none" stroke="currentColor" stroke-width="2.1"/><ellipse cx="24" cy="24" rx="5.8" ry="12.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 24h24" stroke="currentColor" stroke-width="1.7"/>';
  }
}

export function getFallbackThumb(category, cityLabel = '') {
  const meta = getCategoryMeta(category);
  const key = `${meta.id}:${cityLabel}`;
  if (placeholderCache.has(key)) return placeholderCache.get(key);
  const label = escapeHtml((cityLabel || meta.label).slice(0, 6));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#071120"/>
        <stop offset="55%" stop-color="${meta.tint}"/>
        <stop offset="100%" stop-color="#040814"/>
      </linearGradient>
      <radialGradient id="gl" cx="72%" cy="28%" r="55%">
        <stop offset="0%" stop-color="${meta.color}" stop-opacity="0.34"/>
        <stop offset="100%" stop-color="${meta.color}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="320" height="200" fill="url(#bg)"/>
    <rect width="320" height="200" fill="url(#gl)"/>
    <path d="M0 148 Q90 120 175 152 T320 132" fill="none" stroke="${meta.color}" stroke-opacity="0.22" stroke-width="1.4"/>
    <path d="M0 168 Q120 142 220 170 T320 156" fill="none" stroke="${meta.color}" stroke-opacity="0.14" stroke-width="1"/>
    <g transform="translate(136,58)" color="${meta.color}" opacity="0.88">${getCategoryGlyphPath(meta.id)}</g>
    <text x="160" y="138" text-anchor="middle" fill="#e2e8f0" fill-opacity="0.78" font-family="PingFang SC, Microsoft YaHei UI, sans-serif" font-size="16" font-weight="600" letter-spacing="2">${label}</text>
  </svg>`;
  const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  if (placeholderCache.size > 160) placeholderCache.clear();
  placeholderCache.set(key, uri);
  return uri;
}
