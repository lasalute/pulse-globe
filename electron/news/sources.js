'use strict';

const iconv = require('iconv-lite');
const { XMLParser } = require('fast-xml-parser');

const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const SOURCE_TIMEOUT_MS = 10000;

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
  parseTagValue: false,
  processEntities: false,
});

function normalizeImageUrl(rawUrl, baseUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let u = rawUrl.trim();
  if (!u || u.startsWith('data:')) return null;
  if (u.startsWith('//')) {
    u = `https:${u}`;
  } else if (!/^https?:\/\//i.test(u) && baseUrl) {
    try {
      u = new URL(u, baseUrl).href;
    } catch {
      return null;
    }
  }
  if (/^http:\/\//i.test(u)) {
    u = u.replace(/^http:\/\//i, 'https://');
  }
  if (!/^https:\/\//i.test(u)) return null;

  // Filter obvious generic placeholders / tiny icons / posters
  const badPatterns = [
    /wx_poster/i,
    /default[-_]?pic/i,
    /nopic/i,
    /placeholder/i,
    /logo\.(png|jpg|gif|svg)/i,
    /1x1|spacer|blank\.gif/i,
    /avatar/i,
    /\.svg(\?|$)/i,
  ];
  if (badPatterns.some((re) => re.test(u))) return null;
  return u;
}

function normalizeArticleUrl(rawUrl, baseUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  let u = rawUrl.trim();
  if (u.startsWith('//')) u = `https:${u}`;
  else if (!/^https?:\/\//i.test(u) && baseUrl) {
    try {
      u = new URL(u, baseUrl).href;
    } catch {
      return '';
    }
  }
  if (!/^https?:\/\//i.test(u)) return '';
  return u;
}

function decodeHtmlEntities(str) {
  if (!str) return '';
  return String(str)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&lsquo;|&rsquo;/gi, "'")
    .replace(/&mdash;/gi, '—')
    .replace(/&hellip;/gi, '…')
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
      const code = parseInt(h, 16);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    });
}

function stripHtml(str) {
  if (!str) return '';
  return decodeHtmlEntities(
    String(str)
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/p>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

function unwrapJsonp(text) {
  const s = String(text || '').trim();
  const start = s.indexOf('(');
  const end = s.lastIndexOf(')');
  if (start >= 0 && end > start) {
    return s.slice(start + 1, end);
  }
  return s;
}

function parseChineseDate(value) {
  if (!value) return null;
  if (typeof value === 'number') {
    const ms = value < 1e12 ? value * 1000 : value;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const s = String(value).trim();
  if (!s) return null;
  if (/^\d{10}$/.test(s)) {
    return new Date(Number(s) * 1000).toISOString();
  }
  if (/^\d{13}$/.test(s)) {
    return new Date(Number(s)).toISOString();
  }

  // "YYYY-MM-DD HH:mm:ss" interpreted as Beijing Time (+08:00)
  const ymd = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (ymd) {
    const [, y, m, d, hh = '00', mm = '00', ss = '00'] = ymd;
    const iso = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T${hh.padStart(2, '0')}:${mm.padStart(2, '0')}:${ss.padStart(2, '0')}+08:00`;
    const dt = new Date(iso);
    return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
  }

  // NetEase "MM/DD/YYYY HH:mm:ss" interpreted as Beijing Time (+08:00)
  const mdy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/);
  if (mdy) {
    const [, m, d, y, hh, mm, ss = '00'] = mdy;
    const iso = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T${hh.padStart(2, '0')}:${mm.padStart(2, '0')}:${ss.padStart(2, '0')}+08:00`;
    const dt = new Date(iso);
    return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
  }

  // Replace CST (China Standard Time) ambiguous label safely for JS Date
  const normalized = s.replace(/\bCST\b/, '+0800');
  const dt = new Date(normalized);
  return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
}

async function fetchBuffer(url, referer, timeoutMs = SOURCE_TIMEOUT_MS) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': DEFAULT_UA,
      Referer: referer || url,
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.6',
      Accept: '*/*',
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const arrayBuf = await res.arrayBuffer();
  return {
    buffer: Buffer.from(arrayBuf),
    contentType: res.headers.get('content-type') || '',
  };
}

function decodeBuffer(buffer, contentType, hintEncoding) {
  let enc = (hintEncoding || '').toLowerCase();
  if (!enc && contentType) {
    const m = contentType.match(/charset=([\w-]+)/i);
    if (m) enc = m[1].toLowerCase();
  }
  if (!enc) {
    enc = 'utf8';
  }
  if (enc === 'gb2312' || enc === 'gbk' || enc === 'gb18030') {
    return iconv.decode(buffer, 'gb18030');
  }
  return buffer.toString('utf8');
}

function parseKeywords(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .map((x) => (typeof x === 'string' ? x : x?.keyname || x?.tag || ''))
      .map((s) => stripHtml(s))
      .filter((s) => s.length >= 2 && s.length <= 14 && !/版权所有|资料图|本文|新浪|网易/.test(s))
      .slice(0, 6);
  }
  return String(raw)
    .split(/[\s,，、;|]+/)
    .map((s) => stripHtml(s))
    .filter((s) => s.length >= 2 && s.length <= 14 && !/版权所有|资料图|本文/.test(s))
    .slice(0, 6);
}

// === Individual Source Fetchers ===

async function fetchCctvChannel(channel, category, limit = 30) {
  const url = `https://news.cctv.com/2019/07/gaiban/cmsdatainterface/page/${channel}_1.jsonp`;
  const { buffer, contentType } = await fetchBuffer(url, 'https://news.cctv.com/');
  const text = decodeBuffer(buffer, contentType, 'utf8');
  const json = JSON.parse(unwrapJsonp(text));
  const list = Array.isArray(json?.data?.list) ? json.data.list : [];
  return list.slice(0, limit).map((row) => ({
    title: stripHtml(row.title),
    summary: stripHtml(row.brief || row.title),
    url: normalizeArticleUrl(row.url, 'https://news.cctv.com/'),
    source: '央视新闻',
    sourceId: 'cctv',
    category,
    publishedAt: parseChineseDate(row.focus_date),
    image: normalizeImageUrl(row.image || row.image2, 'https://news.cctv.com/'),
    tags: parseKeywords(row.keywords),
  }));
}

async function fetchSinaChannel(lid, category, sourceName = '新浪新闻', limit = 22) {
  const url = `https://feed.mix.sina.com.cn/api/roll/get?pageid=153&lid=${lid}&k=&num=${limit}&page=1`;
  const { buffer, contentType } = await fetchBuffer(url, 'https://news.sina.com.cn/');
  const text = decodeBuffer(buffer, contentType, 'utf8');
  const json = JSON.parse(text);
  const list = Array.isArray(json?.result?.data) ? json.result.data : [];
  return list
    .filter((row) => {
      const t = stripHtml(row.title);
      return t && !/\[小炮APP\]|篮彩情报|足彩|竞彩|彩票|赔率|盘口/.test(t);
    })
    .map((row) => {
      const rawImg = row.img?.u || (Array.isArray(row.images) && row.images[0]?.u) || row.wapurl_img || '';
      const mediaName = stripHtml(row.media_name || '');
      return {
        title: stripHtml(row.title),
        summary: stripHtml(row.intro || row.title),
        url: normalizeArticleUrl(row.url, 'https://news.sina.com.cn/'),
        source: mediaName ? `新浪·${mediaName.slice(0, 8)}` : sourceName,
        sourceId: 'sina',
        category,
        publishedAt: parseChineseDate(Number(row.ctime || row.intime)),
        image: normalizeImageUrl(rawImg, 'https://news.sina.com.cn/'),
        tags: parseKeywords(row.keywords),
      };
    });
}

async function fetchNetEaseChannel(fileKey, category, limit = 24) {
  const url = `https://temp.163.com/special/00804KVA/${fileKey}.js`;
  const { buffer, contentType } = await fetchBuffer(url, 'https://news.163.com/', 6500);
  const text = decodeBuffer(buffer, contentType, 'gbk');
  const list = JSON.parse(unwrapJsonp(text));
  if (!Array.isArray(list)) return [];
  return list
    .filter((row) => row && row.title && row.docurl && !/wp\.m\.163\.com\/163\/page\/f2e/.test(row.docurl))
    .slice(0, limit)
    .map((row) => {
      const origin = stripHtml(row.source || '');
      const cleanDigest = stripHtml(row.digest || '');
      const kw = parseKeywords(row.keywords);
      return {
        title: stripHtml(row.title),
        summary: cleanDigest || `${origin || '网易新闻'}报道：${stripHtml(row.title)}`,
        url: normalizeArticleUrl(row.docurl, 'https://news.163.com/'),
        source: origin ? `网易·${origin.slice(0, 8)}` : '网易新闻',
        sourceId: 'netease',
        category,
        publishedAt: parseChineseDate(row.time),
        image: normalizeImageUrl(row.imgurl || row.imgurl1 || row.tlastpic, 'https://news.163.com/'),
        tags: kw,
      };
    });
}

async function fetchThePaperSidebar() {
  const url = 'https://cache.thepaper.cn/contentapi/wwwIndex/rightSidebar';
  const { buffer, contentType } = await fetchBuffer(url, 'https://www.thepaper.cn/');
  const text = decodeBuffer(buffer, contentType, 'utf8');
  const json = JSON.parse(text);
  const d = json?.data || {};
  const buckets = [
    ...(Array.isArray(d.hotNews) ? d.hotNews : []),
    ...(Array.isArray(d.editorHandpicked) ? d.editorHandpicked : []),
    ...(Array.isArray(d.morningEveningNews) ? d.morningEveningNews : []),
    ...(Array.isArray(d.financialInformationNews) ? d.financialInformationNews : []),
  ];

  const items = [];
  const seen = new Set();
  for (const row of buckets) {
    if (!row || !row.contId || !row.name) continue;
    const id = String(row.contId);
    if (seen.has(id)) continue;
    seen.add(id);

    const nodeName = stripHtml(row.nodeInfo?.name || '');
    const title = stripHtml(row.name);
    let category = 'society';
    if (/国际|全球|防务|外交|世界|澎湃明查/.test(nodeName + title)) category = 'world';
    else if (/财|金|股|商|市|经济|牛市|公司/.test(nodeName + title)) category = 'finance';
    else if (/科技|数码|AI|芯片|互联网|科学/.test(nodeName + title)) category = 'tech';
    else if (/体育|体坛|文体|电影|音乐/.test(nodeName + title)) category = 'sports';

    const rawPic = row.isDefaultPic ? '' : row.pic || row.sharePic || row.smallPic || '';
    items.push({
      title,
      summary: stripHtml(row.summary || `${nodeName ? nodeName + '｜' : ''}${title}`),
      url: `https://www.thepaper.cn/newsDetail_forward_${id}`,
      source: '澎湃新闻',
      sourceId: 'thepaper',
      category,
      publishedAt: parseChineseDate(row.pubTimeLong || row.trackPublishTime || row.publishTime),
      image: normalizeImageUrl(rawPic, 'https://www.thepaper.cn/'),
      tags: parseKeywords(row.tagList),
    });
  }
  return items;
}

async function fetchHuanqiuWorld() {
  const url = 'https://world.huanqiu.com/api/list?node=%22/e3pmh22ph/e3pmh2398%22&offset=0&limit=50';
  const { buffer, contentType } = await fetchBuffer(url, 'https://world.huanqiu.com/');
  const text = decodeBuffer(buffer, contentType, 'utf8');
  const json = JSON.parse(text);
  const list = Array.isArray(json?.list) ? json.list : [];
  return list
    .filter((row) => row && row.aid && row.title)
    .map((row) => ({
      title: stripHtml(row.title),
      summary: stripHtml(row.summary || row.title),
      url: `https://world.huanqiu.com/article/${row.aid}`,
      source: stripHtml(row.source?.name || '') || '环球网',
      sourceId: 'huanqiu',
      category: 'world',
      publishedAt: parseChineseDate(row.ctime || row.xtime || row.ext_displaytime),
      image: normalizeImageUrl(row.cover || (Array.isArray(row.pics) && row.pics[0]), 'https://world.huanqiu.com/'),
      tags: [],
    }));
}

async function fetchThePaperWorldChannel(nodeId = '25429', pageSize = 35) {
  const res = await fetch('https://api.thepaper.cn/contentapi/nodeCont/getByNodeIdPortal', {
    method: 'POST',
    headers: {
      'User-Agent': DEFAULT_UA,
      Referer: 'https://www.thepaper.cn/',
      'Content-Type': 'application/json',
      'Accept-Language': 'zh-CN,zh;q=0.9',
    },
    body: JSON.stringify({ nodeId: String(nodeId), pageSize, pageNum: 1 }),
    signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  const list = Array.isArray(json?.data?.list) ? json.data.list : [];
  return list
    .filter((row) => row && row.contId && row.name)
    .map((row) => {
      const title = stripHtml(row.name);
      const rawPic = row.isDefaultPic ? '' : row.pic || row.sharePic || row.smallPic || '';
      return {
        title,
        summary: stripHtml(row.summary || title),
        url: `https://www.thepaper.cn/newsDetail_forward_${row.contId}`,
        source: '澎湃国际',
        sourceId: 'thepaper',
        category: 'world',
        publishedAt: parseChineseDate(row.pubTimeLong || row.trackPublishTime || row.publishTime),
        image: normalizeImageUrl(rawPic, 'https://www.thepaper.cn/'),
        tags: parseKeywords(row.tagList),
      };
    });
}

async function fetchWallstreetCnGlobal(limit = 45) {
  const url = `https://api-one-wscn.awtmt.com/apiv1/content/information-flow?channel=global&accept=article&limit=${limit}`;
  const { buffer, contentType } = await fetchBuffer(url, 'https://wallstreetcn.com/');
  const text = decodeBuffer(buffer, contentType, 'utf8');
  const json = JSON.parse(text);
  const items = Array.isArray(json?.data?.items) ? json.data.items : [];
  const out = [];
  for (const row of items) {
    const res = row?.resource;
    if (!res || !res.title || !res.uri) continue;
    const title = stripHtml(res.title);
    const summary = stripHtml(res.content_short || res.summary || title);
    const rawImg = res.image?.uri || res.image_uri || '';
    const isWorld = /特朗普|伊朗|美国|欧洲|欧盟|德国|法国|英国|日本|韩国|俄|乌|以色列|中东|沙特|巴西|古巴|印度|关税|联合国|北约/.test(title);
    const isTech = /英伟达|AI|芯片|光刻机|三星|苹果|谷歌|微软|Meta|OpenAI|特斯拉|半导体|大模型|机器人/i.test(title);
    const category = isTech ? 'tech' : isWorld && !/股价|涨|跌|美股|A股|油价|铜|金价|收益率|财报|市值/.test(title) ? 'world' : 'finance';
    out.push({
      title,
      summary,
      url: normalizeArticleUrl(res.uri, 'https://wallstreetcn.com/'),
      source: '华尔街见闻',
      sourceId: 'wscn',
      category,
      publishedAt: parseChineseDate(res.display_time),
      image: normalizeImageUrl(rawImg, 'https://wallstreetcn.com/'),
      tags: [],
    });
  }
  return out;
}

async function fetchUnNewsRss() {
  const url = 'https://news.un.org/feed/subscribe/zh/news/all/rss.xml';
  const { buffer, contentType } = await fetchBuffer(url, 'https://news.un.org/', 8000);
  const text = decodeBuffer(buffer, contentType, 'utf8');
  const parsed = xmlParser.parse(text);
  const rawItems = parsed?.rss?.channel?.item;
  const list = Array.isArray(rawItems) ? rawItems : rawItems ? [rawItems] : [];
  return list.slice(0, 20).map((item) => ({
    title: stripHtml(item.title),
    summary: stripHtml(item.description || item.title),
    url: normalizeArticleUrl(item.link, 'https://news.un.org/'),
    source: '联合国新闻',
    sourceId: 'unnews',
    category: 'world',
    publishedAt: parseChineseDate(item.pubDate),
    image: normalizeImageUrl(item.enclosure?.['@_url'] || null, 'https://news.un.org/'),
    tags: [],
  }));
}

async function fetchItHomeRss() {
  const url = 'https://www.ithome.com/rss/';
  const { buffer, contentType } = await fetchBuffer(url, 'https://www.ithome.com/');
  const text = decodeBuffer(buffer, contentType, 'utf8');
  const parsed = xmlParser.parse(text);
  const rawItems = parsed?.rss?.channel?.item;
  const list = Array.isArray(rawItems) ? rawItems : rawItems ? [rawItems] : [];

  return list.slice(0, 10).map((item) => {
    const descHtml = decodeHtmlEntities(String(item.description || ''));
    const imgMatch = descHtml.match(/<img[^>]+src=["']([^"']+)["']/i);
    const plainDesc = stripHtml(descHtml);
    return {
      title: stripHtml(item.title),
      summary: plainDesc.slice(0, 180) || stripHtml(item.title),
      url: normalizeArticleUrl(item.link, 'https://www.ithome.com/'),
      source: 'IT之家',
      sourceId: 'ithome',
      category: 'tech',
      publishedAt: parseChineseDate(item.pubDate),
      image: normalizeImageUrl(imgMatch ? imgMatch[1] : null, 'https://www.ithome.com/'),
      tags: [],
    };
  });
}

async function fetchChinaNewsRss(channel, category, limit = 16) {
  const url = `https://www.chinanews.com.cn/rss/${channel}.xml`;
  const { buffer, contentType } = await fetchBuffer(url, 'https://www.chinanews.com.cn/', 7500);
  const text = decodeBuffer(buffer, contentType, 'utf8');
  const parsed = xmlParser.parse(text);
  const rawItems = parsed?.rss?.channel?.item;
  const list = Array.isArray(rawItems) ? rawItems : rawItems ? [rawItems] : [];

  return list.slice(0, limit).map((item) => ({
    title: stripHtml(item.title),
    summary: stripHtml(item.description || item.title),
    url: normalizeArticleUrl(item.link, 'https://www.chinanews.com.cn/'),
    source: '中国新闻网',
    sourceId: 'chinanews',
    category,
    publishedAt: parseChineseDate(item.pubDate),
    image: null,
    tags: [],
  }));
}

async function runBatch(tasks) {
  const settled = await Promise.allSettled(tasks.map((fn) => fn()));
  const items = [];
  let succeeded = 0;
  let lastError = '';
  for (const r of settled) {
    if (r.status === 'fulfilled' && Array.isArray(r.value)) {
      succeeded += 1;
      items.push(...r.value);
    } else if (r.status === 'rejected') {
      lastError = r.reason?.message || String(r.reason);
    }
  }
  if (succeeded === 0 && lastError) {
    throw new Error(lastError);
  }
  return items;
}

// High-reliability Mainland-China-direct live sources weighted for global balance (no VPN needed)
const NEWS_SOURCES = [
  {
    id: 'cctv',
    name: '央视新闻',
    enabled: true,
    fetch: () =>
      runBatch([
        () => fetchCctvChannel('world', 'world', 40),
        () => fetchBuffer('https://news.cctv.com/2019/07/gaiban/cmsdatainterface/page/world_2.jsonp', 'https://news.cctv.com/')
          .then(({ buffer, contentType }) => {
            const json = JSON.parse(unwrapJsonp(decodeBuffer(buffer, contentType, 'utf8')));
            const list = Array.isArray(json?.data?.list) ? json.data.list : [];
            return list.slice(0, 30).map((row) => ({
              title: stripHtml(row.title),
              summary: stripHtml(row.brief || row.title),
              url: normalizeArticleUrl(row.url, 'https://news.cctv.com/'),
              source: '央视新闻',
              sourceId: 'cctv',
              category: 'world',
              publishedAt: parseChineseDate(row.focus_date),
              image: normalizeImageUrl(row.image || row.image2, 'https://news.cctv.com/'),
              tags: parseKeywords(row.keywords),
            }));
          }),
        () => fetchCctvChannel('economy', 'finance', 14),
        () => fetchCctvChannel('tech', 'tech', 10),
        () => fetchCctvChannel('society', 'society', 6),
        () => fetchCctvChannel('ent', 'sports', 6),
      ]),
  },
  {
    id: 'wscn',
    name: '华尔街见闻',
    enabled: true,
    fetch: () => fetchWallstreetCnGlobal(45),
  },
  {
    id: 'huanqiu',
    name: '环球网国际',
    enabled: true,
    fetch: fetchHuanqiuWorld,
  },
  {
    id: 'netease',
    name: '网易新闻',
    enabled: true,
    fetch: () => fetchNetEaseChannel('cm_guoji', 'world', 40),
  },
  {
    id: 'thepaper',
    name: '澎湃新闻',
    enabled: true,
    fetch: () =>
      runBatch([
        () => fetchThePaperWorldChannel('25429', 35),
        fetchThePaperSidebar,
      ]),
  },
  {
    id: 'sina',
    name: '新浪新闻',
    enabled: true,
    fetch: () =>
      runBatch([
        () => fetchSinaChannel(2516, 'finance', '新浪财经', 16),
        () => fetchSinaChannel(2515, 'tech', '新浪科技', 12),
        () => fetchSinaChannel(2512, 'sports', '新浪体育', 8),
      ]),
  },
  {
    id: 'chinanews',
    name: '中国新闻网',
    enabled: true,
    fetch: () =>
      runBatch([
        () => fetchChinaNewsRss('world', 'world', 30),
        () => fetchChinaNewsRss('finance', 'finance', 8),
      ]),
  },
  {
    id: 'ithome',
    name: 'IT之家',
    enabled: true,
    fetch: fetchItHomeRss,
  },
  {
    id: 'unnews',
    name: '联合国新闻',
    enabled: true,
    fetch: fetchUnNewsRss,
  },
];

module.exports = {
  NEWS_SOURCES,
  DEFAULT_UA,
  SOURCE_TIMEOUT_MS,
  normalizeImageUrl,
  normalizeArticleUrl,
  stripHtml,
  decodeHtmlEntities,
  parseChineseDate,
  fetchBuffer,
  decodeBuffer,
};
