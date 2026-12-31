// Browser-only fallback dataset used strictly when window.pulseAPI is unavailable.
// Inside Electron, live news from electron/news/aggregator.js is always used.

const now = Date.now();
const minsAgo = (m) => new Date(now - m * 60000).toISOString();

const FALLBACK_ITEMS = [
  {
    id: 'mock-01',
    title: '中欧气候与清洁能源部长级对话在北京达成多项绿色电网合作意向',
    summary: '双方围绕跨境绿电交易、储能标准互认与低碳供应链建设签署新一轮联合工作清单，计划在未来三年内共同推动示范项目落地。',
    url: 'https://news.cctv.com/',
    source: '演示数据 · 央视新闻',
    sourceId: 'mock',
    category: 'world',
    categoryLabel: '国际',
    publishedAt: minsAgo(14),
    image: null,
    importance: 95,
    isBreaking: true,
    location: { name: '北京', country: '中国', continent: 'asia', continentLabel: '亚洲', lat: 39.9042, lng: 116.4074, displayLat: 39.9042, displayLng: 116.4074 },
    relatedLocations: [{ name: '布鲁塞尔', country: '比利时', lat: 50.8503, lng: 4.3517 }, { name: '柏林', country: '德国', lat: 52.52, lng: 13.405 }],
    tags: ['外交', '新能源'],
  },
  {
    id: 'mock-02',
    title: '美联储公布最新经济展望，全球主要股指与黄金价格迎来震荡窗口',
    summary: '分析人士指出，通胀回落节奏与就业市场韧性仍将是接下来数个季度货币政策路径的核心观察指标。',
    url: 'https://finance.sina.com.cn/',
    source: '演示数据 · 新浪财经',
    sourceId: 'mock',
    category: 'finance',
    categoryLabel: '财经',
    publishedAt: minsAgo(28),
    image: null,
    importance: 93,
    isBreaking: true,
    location: { name: '纽约', country: '美国', continent: 'americas', continentLabel: '美洲', lat: 40.7128, lng: -74.006, displayLat: 40.7128, displayLng: -74.006 },
    relatedLocations: [{ name: '伦敦', country: '英国', lat: 51.5074, lng: -0.1278 }, { name: '东京', country: '日本', lat: 35.6762, lng: 139.6503 }],
    tags: ['宏观经济', '汇率'],
  },
  {
    id: 'mock-03',
    title: '欧洲航天局新一代对地观测卫星完成轨位调整并传回首批高分影像',
    summary: '卫星搭载多光谱雷达载荷，可全天候监测全球海洋温度变化、极地冰川退缩与极端天气演变趋势。',
    url: 'https://www.chinanews.com.cn/',
    source: '演示数据 · 中新网',
    sourceId: 'mock',
    category: 'science',
    categoryLabel: '科学',
    publishedAt: minsAgo(46),
    image: null,
    importance: 88,
    isBreaking: false,
    location: { name: '巴黎', country: '法国', continent: 'europe', continentLabel: '欧洲', lat: 48.8566, lng: 2.3522, displayLat: 48.8566, displayLng: 2.3522 },
    relatedLocations: [{ name: '法属圭亚那', country: '法国', lat: 5.236, lng: -52.768 }],
    tags: ['航天', '气候'],
  },
  {
    id: 'mock-04',
    title: '东京与首尔联合启动半导体先进封装材料研发联盟，聚焦低能耗算力',
    summary: '多家科研院所与晶圆制造商将共享测试平台，力求在下一代高带宽封装散热领域缩短量产周期。',
    url: 'https://tech.sina.com.cn/',
    source: '演示数据 · 新浪科技',
    sourceId: 'mock',
    category: 'tech',
    categoryLabel: '科技',
    publishedAt: minsAgo(72),
    image: null,
    importance: 86,
    isBreaking: false,
    location: { name: '东京', country: '日本', continent: 'asia', continentLabel: '亚洲', lat: 35.6762, lng: 139.6503, displayLat: 36.1, displayLng: 139.2 },
    relatedLocations: [{ name: '首尔', country: '韩国', lat: 37.5665, lng: 126.978 }],
    tags: ['芯片', '人工智能'],
  },
  {
    id: 'mock-05',
    title: '迪拜发布全球航运数字化走廊建设计划，联结中东与东非主要港口',
    summary: '新平台将整合实时泊位调度、无纸化清关与绿色燃料加注数据，预计可将中转等待时间缩短约25%。',
    url: 'https://www.thepaper.cn/',
    source: '演示数据 · 澎湃新闻',
    sourceId: 'mock',
    category: 'finance',
    categoryLabel: '财经',
    publishedAt: minsAgo(115),
    image: null,
    importance: 82,
    isBreaking: false,
    location: { name: '迪拜', country: '阿联酋', continent: 'middle_east', continentLabel: '中东', lat: 25.2048, lng: 55.2708, displayLat: 25.2048, displayLng: 55.2708 },
    relatedLocations: [{ name: '内罗毕', country: '肯尼亚', lat: -1.2921, lng: 36.8219 }, { name: '上海', country: '中国', lat: 31.2304, lng: 121.4737 }],
    tags: ['航运', '贸易'],
  },
  {
    id: 'mock-06',
    title: '悉尼沿海海洋保护区扩容提案获通过，珊瑚礁生态监测网络同步升级',
    summary: '当地科研团队将在未来半年部署逾百套声学与光学传感器，实时跟踪南太平洋暖流对近海生物多样性的影响。',
    url: 'https://www.chinanews.com.cn/',
    source: '演示数据 · 中新网',
    sourceId: 'mock',
    category: 'society',
    categoryLabel: '社会',
    publishedAt: minsAgo(168),
    image: null,
    importance: 79,
    isBreaking: false,
    location: { name: '悉尼', country: '澳大利亚', continent: 'oceania', continentLabel: '大洋洲', lat: -33.8688, lng: 151.2093, displayLat: -33.8688, displayLng: 151.2093 },
    relatedLocations: [{ name: '奥克兰', country: '新西兰', lat: -36.8485, lng: 174.7633 }],
    tags: ['生态', '海洋'],
  },
  {
    id: 'mock-07',
    title: '巴西与阿根廷升级南美跨境高铁与电网互联可行性研究',
    summary: '两国交通与能源部门表示，该项目旨在提升区域大宗商品运输效率并平衡旱雨季水电供应波动。',
    url: 'https://news.cctv.com/',
    source: '演示数据 · 央视新闻',
    sourceId: 'mock',
    category: 'world',
    categoryLabel: '国际',
    publishedAt: minsAgo(240),
    image: null,
    importance: 76,
    isBreaking: false,
    location: { name: '圣保罗', country: '巴西', continent: 'americas', continentLabel: '美洲', lat: -23.5505, lng: -46.6333, displayLat: -23.5505, displayLng: -46.6333 },
    relatedLocations: [{ name: '布宜诺斯艾利斯', country: '阿根廷', lat: -34.6037, lng: -58.3816 }],
    tags: ['基建', '拉美'],
  },
  {
    id: 'mock-08',
    title: '开罗非洲绿色金融峰会聚焦清洁饮水与离网太阳能微电网融资',
    summary: '与会多边开发机构宣布扩大本币风险担保工具规模，支持撒哈拉以南地区社区级可再生能源改造。',
    url: 'https://news.cctv.com/',
    source: '演示数据 · 央视新闻',
    sourceId: 'mock',
    category: 'society',
    categoryLabel: '社会',
    publishedAt: minsAgo(360),
    image: null,
    importance: 74,
    isBreaking: false,
    location: { name: '开罗', country: '埃及', continent: 'africa', continentLabel: '非洲', lat: 30.0444, lng: 31.2357, displayLat: 30.0444, displayLng: 31.2357 },
    relatedLocations: [{ name: '约翰内斯堡', country: '南非', lat: -26.2041, lng: 28.0473 }],
    tags: ['非洲', '绿色金融'],
  },
  {
    id: 'mock-09',
    title: '国际田联宣布新一赛季全球钻石联赛赛程，亚洲多座城市纳入分站',
    summary: '新版赛历在保持核心项目竞争力的同时优化了洲际旅行节奏，并增设多项青年互动体验活动。',
    url: 'https://sports.sina.com.cn/',
    source: '演示数据 · 新浪体育',
    sourceId: 'mock',
    category: 'sports',
    categoryLabel: '文体',
    publishedAt: minsAgo(480),
    image: null,
    importance: 71,
    isBreaking: false,
    location: { name: '伦敦', country: '英国', continent: 'europe', continentLabel: '欧洲', lat: 51.5074, lng: -0.1278, displayLat: 51.9, displayLng: -0.6 },
    relatedLocations: [{ name: '上海', country: '中国', lat: 31.2304, lng: 121.4737 }],
    tags: ['田径', '赛事'],
  },
  {
    id: 'mock-10',
    title: '新加坡发布新一代主权大模型多语种安全评测框架，覆盖东南亚语言',
    summary: '该框架强调幻觉检测、隐私保护与跨境合规对齐，为区域医疗与公共服务应用提供可复核基准。',
    url: 'https://36kr.com/',
    source: '演示数据 · 科技资讯',
    sourceId: 'mock',
    category: 'tech',
    categoryLabel: '科技',
    publishedAt: minsAgo(690),
    image: null,
    importance: 84,
    isBreaking: false,
    location: { name: '新加坡', country: '新加坡', continent: 'asia', continentLabel: '亚洲', lat: 1.3521, lng: 103.8198, displayLat: 1.3521, displayLng: 103.8198 },
    relatedLocations: [{ name: '旧金山', country: '美国', lat: 37.7749, lng: -122.4194 }],
    tags: ['AI', '开源'],
  },
];

let memoryBookmarks = [];

export function getMockFeed() {
  return {
    updatedAt: new Date().toISOString(),
    fromCache: true,
    sourcesStatus: [
      { id: 'mock', name: '浏览器预览示例源', ok: true, count: FALLBACK_ITEMS.length, latencyMs: 12 },
    ],
    items: FALLBACK_ITEMS,
  };
}

export function getMockArticleDetail(url, fallbackItem) {
  return {
    url: url || fallbackItem?.url || '',
    title: fallbackItem?.title || '要闻详情',
    source: fallbackItem?.source || '球览预览',
    publishedAt: fallbackItem?.publishedAt || new Date().toISOString(),
    author: 'PulseGlobe 演示模式',
    paragraphs: [
      fallbackItem?.summary || '当前处于纯浏览器预览模式。在 Electron 桌面客户端中，系统将自动直连国内权威新闻信源并实时解析全文。',
      '点击顶部“刷新”按钮可重新拉取全球动态；点击正文上方城市芯片可将 3D 地球仪平滑飞往关联地区并高亮跨国关系光弧。',
    ],
    images: [],
    wordCount: 118,
    readMinutes: 1,
    extractedOk: false,
  };
}

export function getMockBookmarks() {
  return memoryBookmarks;
}

export function toggleMockBookmark(item) {
  const exists = memoryBookmarks.some((b) => b.id === item.id);
  memoryBookmarks = exists
    ? memoryBookmarks.filter((b) => b.id !== item.id)
    : [item, ...memoryBookmarks];
  return { bookmarked: !exists, bookmarks: memoryBookmarks };
}
