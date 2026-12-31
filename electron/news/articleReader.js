'use strict';

const cheerio = require('cheerio');
const iconv = require('iconv-lite');
const { DEFAULT_UA, normalizeImageUrl, stripHtml } = require('./sources');

const ARTICLE_TIMEOUT_MS = 10000;

function detectCharset(buffer, contentType) {
  if (contentType) {
    const m = contentType.match(/charset=["']?([\w-]+)/i);
    if (m) return m[1].toLowerCase();
  }
  const head = buffer.subarray(0, 2048).toString('latin1');
  const meta1 = head.match(/<meta[^>]+charset=["']?([\w-]+)/i);
  if (meta1) return meta1[1].toLowerCase();
  const meta2 = head.match(/content=["'][^"']*charset=([\w-]+)/i);
  if (meta2) return meta2[1].toLowerCase();
  return 'utf-8';
}

function decodeHtmlBuffer(buffer, contentType) {
  const charset = detectCharset(buffer, contentType);
  if (charset === 'gbk' || charset === 'gb2312' || charset === 'gb18030') {
    return iconv.decode(buffer, 'gb18030');
  }
  const utf8 = buffer.toString('utf8');
  // Heuristic: if replacement char density is unusually high, retry with gb18030
  const badCount = (utf8.match(/\uFFFD/g) || []).length;
  if (badCount > 10) {
    return iconv.decode(buffer, 'gb18030');
  }
  return utf8;
}

function isUsefulParagraph(text) {
  if (!text) return false;
  const s = text.trim();
  if (s.length < 10) return false;
  const boilerplate = [
    /^责任编辑[:：]/,
    /^编辑[:：]/,
    /^监制[:：]/,
    /^来源[:：].{0,20}$/,
    /^原标题[:：]/,
    /^版权声明/,
    /^扫一扫/,
    /^点击加载/,
    /^关注我们/,
    /^免责声明/,
    /^海量资讯、精准解读/,
    /^打开新浪新闻/,
    /^返回搜狐/,
    /^特别声明：以上内容/,
    /^举报\/反馈/,
    /^本文来自/,
    /^广告$/,
    /^（总台记者.*）$/,
    /^Copyright/i,
    /^All Rights Reserved/i,
  ];
  return !boilerplate.some((re) => re.test(s));
}

function isUsableArticleImage(src) {
  if (!src) return false;
  const bad = [
    /logo/i,
    /icon/i,
    /avatar/i,
    /qrcode|qr[-_]?code|ewm/i,
    /share/i,
    /banner/i,
    /1x1|spacer|blank/i,
    /emoji|emotion/i,
    /badge|button|btn/i,
    /ad[-_/]|advert/i,
    /wx_poster/i,
    /\.svg(\?|$)/i,
    /\.gif(\?|$)/i,
    /resize,w_([1-9]\d|1\d\d)\b/i,
  ];
  return !bad.some((re) => re.test(src));
}

function extractFromContainer($, $container, baseUrl, paragraphs, images, seenText, seenImg) {
  if (!$container || !$container.length) return;

  const $clone = $container.clone();
  $clone
    .find(
      'script, style, noscript, iframe, form, button, svg, .ad, .ads, .advertisement, .share, .comment, .comments, .sidebar, .related, .recommend, .ep-source, .article-editor, .statement, .video-player, .live-player, .qr-code, .app-download, footer, header, nav, aside'
    )
    .remove();

  $clone.find('p').each((_, el) => {
    const t = stripHtml($(el).text());
    if (isUsefulParagraph(t) && !seenText.has(t)) {
      seenText.add(t);
      paragraphs.push(t);
    }
  });

  // Fallback for containers using direct <br>-separated text nodes or divs without <p>
  if (paragraphs.length < 2) {
    const rawHtml = $clone.html() || '';
    const chunks = rawHtml.split(/<\/?(?:p|div|br\s*\/?)[^>]*>/i);
    for (const chunk of chunks) {
      const t = stripHtml(chunk);
      if (isUsefulParagraph(t) && !seenText.has(t)) {
        seenText.add(t);
        paragraphs.push(t);
      }
    }
  }

  $clone.find('img').each((_, el) => {
    const $img = $(el);
    const wAttr = Number($img.attr('width') || 0);
    const hAttr = Number($img.attr('height') || 0);
    if ((wAttr > 0 && wAttr < 140) || (hAttr > 0 && hAttr < 90)) return;

    const rawSrc =
      $img.attr('data-original') ||
      $img.attr('data-src') ||
      $img.attr('data-actualsrc') ||
      $img.attr('src') ||
      '';
    const src = normalizeImageUrl(rawSrc, baseUrl);
    if (!src || seenImg.has(src) || !isUsableArticleImage(src)) return;

    seenImg.add(src);
    const caption = stripHtml($img.attr('alt') || $img.attr('title') || '');
    images.push(caption && caption.length >= 2 && caption.length <= 80 ? { src, caption } : { src });
  });
}

function tryExtractNextData(html, baseUrl, paragraphs, images, seenText, seenImg) {
  const m = html.match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!m) return {};
  try {
    const data = JSON.parse(m[1]);
    const detail = data?.props?.pageProps?.detailData?.contentDetail || data?.props?.pageProps?.contDetail || null;
    if (!detail) return {};
    const author = stripHtml(detail.author || detail.originalAuthor || '');
    const contentHtml = String(detail.content || '');
    if (contentHtml) {
      const $sub = cheerio.load(`<div id="__root">${contentHtml}</div>`);
      extractFromContainer($sub, $sub('#__root'), baseUrl, paragraphs, images, seenText, seenImg);
    }
    if (paragraphs.length === 0 && detail.summary) {
      const s = stripHtml(detail.summary);
      if (s.length >= 10) paragraphs.push(s);
    }
    return { author };
  } catch {
    return {};
  }
}

function tryExtractHuanqiuTextarea($, baseUrl, paragraphs, images, seenText, seenImg) {
  const ta = $('textarea.article-content');
  if (!ta.length) return;
  const raw = ta.val() || ta.text() || '';
  if (!raw.trim()) return;
  const $sub = cheerio.load(`<div id="__hq">${raw}</div>`);
  extractFromContainer($sub, $sub('#__hq'), baseUrl, paragraphs, images, seenText, seenImg);
}

function pickBestGenericContainer($) {
  let bestEl = null;
  let bestScore = 0;

  $('article, main, section, div').each((_, el) => {
    const $el = $(el);
    const idCls = `${$el.attr('id') || ''} ${$el.attr('class') || ''}`;
    if (/comment|sidebar|footer|header|nav|menu|recommend|related|share|modal|popup/i.test(idCls)) {
      return;
    }
    const pTexts = $el
      .children('p')
      .map((__, p) => $(p).text().trim())
      .get()
      .filter((t) => t.length >= 18);
    const totalLen = pTexts.reduce((acc, s) => acc + s.length, 0);
    if (pTexts.length >= 2 && totalLen > bestScore) {
      bestScore = totalLen;
      bestEl = $el;
    }
  });

  return bestEl;
}

function getSourceSelectors(hostname) {
  if (/cctv\.com$/i.test(hostname)) {
    return ['#content_area', '.content_area', '#text_area', '.text_area', '.cnt_bd'];
  }
  if (/sina\.com\.cn$/i.test(hostname)) {
    return ['#artibody', '#article', '.article-content', '.article'];
  }
  if (/163\.com$/i.test(hostname)) {
    return ['.post_body', '#endText', '.post_text', 'article'];
  }
  if (/thepaper\.cn$/i.test(hostname)) {
    return ['[class*="index_cententWrap"]', '.news_txt', 'article', 'main'];
  }
  if (/ithome\.com$/i.test(hostname)) {
    return ['#paragraph', '.post_content', 'article'];
  }
  if (/huanqiu\.com$/i.test(hostname)) {
    return ['.article-content', '[data-type="rtext"]', '.l-con', 'article'];
  }
  if (/chinanews\.com(\.cn)?$/i.test(hostname)) {
    return ['.left_zw', '.content_maincontent_content', '#content', 'article'];
  }
  return ['article', 'main', '.article-content', '.post-content', '.content', '#content'];
}

function buildFallbackDetail(url, fallbackItem) {
  const title = stripHtml(fallbackItem?.title || '');
  const summary = stripHtml(fallbackItem?.summary || '');
  const paragraphs = [];
  if (summary && summary.length >= 6) {
    paragraphs.push(summary);
  }
  const images = [];
  if (fallbackItem?.image) {
    const img = normalizeImageUrl(fallbackItem.image, url);
    if (img) images.push({ src: img });
  }
  const wordCount = paragraphs.join('').length;
  return {
    url: url || fallbackItem?.url || '',
    title,
    source: fallbackItem?.source || '全球要闻',
    publishedAt: fallbackItem?.publishedAt || new Date().toISOString(),
    paragraphs,
    images,
    wordCount,
    readMinutes: Math.max(1, Math.round(wordCount / 350)),
    extractedOk: false,
  };
}

async function fetchArticleDetail(url, fallbackItem = {}) {
  const targetUrl = String(url || fallbackItem?.url || '').trim();
  if (!/^https?:\/\//i.test(targetUrl)) {
    return buildFallbackDetail(targetUrl, fallbackItem);
  }

  try {
    const parsedUrl = new URL(targetUrl);
    const res = await fetch(targetUrl, {
      headers: {
        'User-Agent': DEFAULT_UA,
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.6',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        Referer: `${parsedUrl.origin}/`,
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(ARTICLE_TIMEOUT_MS),
    });

    if (!res.ok) {
      return buildFallbackDetail(targetUrl, fallbackItem);
    }

    const buffer = Buffer.from(await res.arrayBuffer());
    const html = decodeHtmlBuffer(buffer, res.headers.get('content-type') || '');
    const $ = cheerio.load(html);

    const paragraphs = [];
    const images = [];
    const seenText = new Set();
    const seenImg = new Set();
    let author = '';

    // 1. Source-specific structured extraction
    if (/thepaper\.cn$/i.test(parsedUrl.hostname)) {
      const meta = tryExtractNextData(html, targetUrl, paragraphs, images, seenText, seenImg);
      if (meta.author) author = meta.author;
    }
    if (/huanqiu\.com$/i.test(parsedUrl.hostname)) {
      tryExtractHuanqiuTextarea($, targetUrl, paragraphs, images, seenText, seenImg);
    }

    // 2. Tuned DOM selectors
    const selectors = getSourceSelectors(parsedUrl.hostname);
    if (paragraphs.length < 2) {
      for (const sel of selectors) {
        const $el = $(sel).first();
        if ($el.length) {
          extractFromContainer($, $el, targetUrl, paragraphs, images, seenText, seenImg);
          if (paragraphs.length >= 2) break;
        }
      }
    }

    // 3. Generic readability fallback
    if (paragraphs.length < 2) {
      const $best = pickBestGenericContainer($);
      if ($best) {
        extractFromContainer($, $best, targetUrl, paragraphs, images, seenText, seenImg);
      }
    }

    // 4. Author meta fallback
    if (!author) {
      author = stripHtml(
        $('meta[name="author"]').attr('content') ||
          $('.author, .post_author, .source, .info_author').first().text() ||
          ''
      ).slice(0, 32);
    }

    // Include cover image at front if article has no images
    if (images.length === 0 && fallbackItem?.image) {
      const cover = normalizeImageUrl(fallbackItem.image, targetUrl);
      if (cover) images.push({ src: cover });
    }

    // Title
    const pageTitle = stripHtml(
      $('h1').first().text() ||
        $('meta[property="og:title"]').attr('content') ||
        fallbackItem?.title ||
        $('title').text()
    )
      .replace(/[_|-].*(央视网|新浪|网易|澎湃|IT之家|环球网|中国新闻网).*$/, '')
      .trim();

    const joined = paragraphs.join('');
    const wordCount = joined.replace(/\s+/g, '').length;
    const extractedOk = (paragraphs.length >= 2 && wordCount >= 80) || (paragraphs.length >= 1 && wordCount >= 90);

    if (!extractedOk) {
      const fb = buildFallbackDetail(targetUrl, fallbackItem);
      if (paragraphs.length > 0 && wordCount > fb.wordCount) {
        return {
          ...fb,
          title: pageTitle || fb.title,
          author: author || undefined,
          paragraphs,
          images: images.length > 0 ? images : fb.images,
          wordCount,
          readMinutes: Math.max(1, Math.round(wordCount / 350)),
          extractedOk: wordCount >= 40,
        };
      }
      return fb;
    }

    return {
      url: targetUrl,
      title: pageTitle || stripHtml(fallbackItem?.title || ''),
      source: fallbackItem?.source || parsedUrl.hostname,
      publishedAt: fallbackItem?.publishedAt || new Date().toISOString(),
      ...(author ? { author } : {}),
      paragraphs: paragraphs.slice(0, 60),
      images: images.slice(0, 12),
      wordCount,
      readMinutes: Math.max(1, Math.round(wordCount / 350)),
      extractedOk: true,
    };
  } catch {
    return buildFallbackDetail(targetUrl, fallbackItem);
  }
}

module.exports = {
  fetchArticleDetail,
};
