'use strict';

const CONTINENT_LABELS = {
  asia: '亚洲',
  europe: '欧洲',
  americas: '美洲',
  middle_east: '中东',
  africa: '非洲',
  oceania: '大洋洲',
  global: '全球',
};

// [name, country, continent, lat, lng, aliases, priorityBoost?]
const RAW_PLACES = [
  // === China (Asia) ===
  ['北京', '中国', 'asia', 39.9042, 116.4074, ['北京市', '京津冀', '中南海', '人民大会堂', '国务院', '外交部', '商务部', '国防部', '证监会', '央行', '中国央行', '发改委', '工信部', '雄安', '雄安新区', '小米', '理想汽车', '百度', '字节跳动', '美团', '京东', '联想', '总台', '春晚', '元旦假期'], 1],
  ['上海', '中国', 'asia', 31.2304, 121.4737, ['上海市', '浦东', '陆家嘴', '虹桥', '进博会', '沪指', '上证', '上汽', '宝付', 'A股', '科创板']],
  ['广州', '中国', 'asia', 23.1291, 113.2644, ['广州市', '粤港澳', '大湾区', '珠三角', '广交会', '小鹏', '广汽']],
  ['深圳', '中国', 'asia', 22.5431, 114.0579, ['深圳市', '深交所', '南山', '前海', '华为', '比亚迪', '腾讯', '大疆', '深证', '创业板']],
  ['香港', '中国', 'asia', 22.3193, 114.1694, ['香港特区', '港股', '恒生指数', '恒指', '港交所', '维多利亚港']],
  ['澳门', '中国', 'asia', 22.1987, 113.5439, ['澳门特区', '横琴']],
  ['台北', '中国台湾', 'asia', 25.033, 121.5654, ['台湾', '台积电', '台海', '台湾省', '高雄', '新竹']],
  ['杭州', '中国', 'asia', 30.2741, 120.1551, ['杭州市', '阿里巴巴', '蚂蚁集团', '宇树', '西湖', '浙江', '浙江省', '吉利', 'DeepSeek', '网易']],
  ['南京', '中国', 'asia', 32.0603, 118.7969, ['南京市', '江苏', '江苏省', '苏州']],
  ['成都', '中国', 'asia', 30.5728, 104.0668, ['成都市', '四川', '四川省', '川渝']],
  ['重庆', '中国', 'asia', 29.563, 106.5516, ['重庆市', '阿维塔', '长安汽车']],
  ['武汉', '中国', 'asia', 30.5928, 114.3055, ['武汉市', '湖北', '湖北省']],
  ['西安', '中国', 'asia', 34.3416, 108.9398, ['西安市', '陕西', '陕西省']],
  ['天津', '中国', 'asia', 39.3434, 117.3616, ['天津市', '滨海新区']],
  ['沈阳', '中国', 'asia', 41.8057, 123.4315, ['沈阳市', '辽宁', '辽宁省', '大连']],
  ['哈尔滨', '中国', 'asia', 45.8038, 126.534, ['哈尔滨市', '黑龙江', '亚冬会']],
  ['长春', '中国', 'asia', 43.8171, 125.3235, ['长春市', '吉林']],
  ['郑州', '中国', 'asia', 34.7466, 113.6254, ['郑州市', '河南', '河南省']],
  ['长沙', '中国', 'asia', 28.2282, 112.9388, ['长沙市', '湖南', '湖南省']],
  ['青岛', '中国', 'asia', 36.0671, 120.3826, ['青岛市', '济南', '山东', '山东省']],
  ['厦门', '中国', 'asia', 24.4798, 118.0894, ['厦门市', '福州', '福建', '福建省', '宁德时代']],
  ['合肥', '中国', 'asia', 31.8206, 117.2272, ['合肥市', '安徽', '安徽省', '蔚来']],
  ['昆明', '中国', 'asia', 25.0389, 102.7183, ['昆明市', '云南', '云南省']],
  ['海口', '中国', 'asia', 20.044, 110.1999, ['三亚', '海南', '海南自贸港', '博鳌', '文昌']],
  ['拉萨', '中国', 'asia', 29.65, 91.1, ['西藏', '青藏高原', '珠峰', '珠穆朗玛峰']],
  ['乌鲁木齐', '中国', 'asia', 43.8256, 87.6168, ['新疆', '喀什', '霍尔果斯']],
  ['呼和浩特', '中国', 'asia', 40.842, 111.7492, ['内蒙古', '包头', '鄂尔多斯']],
  ['酒泉', '中国', 'asia', 39.7325, 98.4944, ['酒泉卫星', '西昌', '太原卫星', '甘肃', '兰州', '敦煌']],
  ['珠海', '中国', 'asia', 22.271, 113.5767, ['珠海航展', '东莞', '佛山', '广东', '广东省']],
  ['宁波', '中国', 'asia', 29.8683, 121.544, ['宁波港', '温州', '无锡']],
  ['贵阳', '中国', 'asia', 26.647, 106.6302, ['贵州', '南宁', '广西']],
  ['南海', '南海海域', 'asia', 14.5, 114.5, ['南沙', '黄岩岛', '西沙', '仁爱礁', '菲律宾海']],
  ['东海', '东海海域', 'asia', 28.5, 125.0, ['钓鱼岛', '宫古海峡', '台湾海峡']],
  ['中国', '中国', 'asia', 35.8617, 104.1954, ['我国', '中方', '全国', '内地', 'A股', '人民币', '中国航天', '中国经济'], -1],

  // === East Asia ===
  ['东京', '日本', 'asia', 35.6762, 139.6503, ['日本', '日方', '日媒', '日元', '日经', '日本央行', '石破茂', '岸田', '自民党', '东电', '福岛', '丰田', '索尼', '任天堂', '日产', '本田']],
  ['大阪', '日本', 'asia', 34.6937, 135.5023, ['关西', '京都', '名古屋', '横滨']],
  ['札幌', '日本', 'asia', 43.0618, 141.3545, ['北海道', '冲绳', '那霸', '广岛', '长崎', '福冈']],
  ['首尔', '韩国', 'asia', 37.5665, 126.978, ['韩国', '韩方', '韩媒', '韩元', '韩军', '韩国总统', '韩国国会', '三星', 'SK海力士', '现代汽车', 'LG']],
  ['釜山', '韩国', 'asia', 35.1796, 129.0756, ['济州岛', '仁川', '大邱']],
  ['平壤', '朝鲜', 'asia', 39.0392, 125.7625, ['朝鲜', '朝方', '朝中社', '朝鲜半岛', '半岛局势', '金正恩']],
  ['乌兰巴托', '蒙古', 'asia', 47.8864, 106.9057, ['蒙古国', '蒙古']],

  // === Southeast Asia ===
  ['新加坡', '新加坡', 'asia', 1.3521, 103.8198, ['狮城', '马六甲海峡', '马六甲']],
  ['曼谷', '泰国', 'asia', 13.7563, 100.5018, ['泰国', '泰方', '泰铢', '普吉岛', '清迈']],
  ['吉隆坡', '马来西亚', 'asia', 3.139, 101.6869, ['马来西亚', '大马', '槟城', '新山']],
  ['雅加达', '印度尼西亚', 'asia', -6.2088, 106.8456, ['印度尼西亚', '印尼', '巴厘岛', '泗水']],
  ['马尼拉', '菲律宾', 'asia', 14.5995, 120.9842, ['菲律宾', '菲方', '菲军', '小马科斯', '马科斯', '吕宋']],
  ['河内', '越南', 'asia', 21.0278, 105.8342, ['越南', '越方', '胡志明市', '岘港']],
  ['内比都', '缅甸', 'asia', 19.7633, 96.0785, ['缅甸', '仰光', '曼德勒', '妙瓦底']],
  ['金边', '柬埔寨', 'asia', 11.5564, 104.9282, ['柬埔寨', '西哈努克', '暹粒']],
  ['万象', '老挝', 'asia', 17.9757, 102.6331, ['老挝', '中老铁路']],
  ['斯里巴加湾市', '文莱', 'asia', 4.9031, 114.9398, ['文莱']],
  ['帝力', '东帝汶', 'asia', -8.5569, 125.5603, ['东帝汶']],
  ['东南亚', '东盟', 'asia', 10.0, 106.0, ['东盟', '东亚', '亚太'], -1],

  // === South Asia ===
  ['新德里', '印度', 'asia', 28.6139, 77.209, ['印度', '印方', '印军', '印媒', '莫迪', '卢比', '孟买', '班加罗尔', '加尔各答']],
  ['孟买', '印度', 'asia', 19.076, 72.8777, ['印度央行', '印度股市']],
  ['伊斯兰堡', '巴基斯坦', 'asia', 33.6844, 73.0479, ['巴基斯坦', '卡拉奇', '拉合尔', '克什米尔']],
  ['达卡', '孟加拉国', 'asia', 23.8103, 90.4125, ['孟加拉国', '孟加拉']],
  ['科伦坡', '斯里兰卡', 'asia', 6.9271, 79.8612, ['斯里兰卡', '马尔代夫', '马累']],
  ['加德满都', '尼泊尔', 'asia', 27.7172, 85.324, ['尼泊尔', '不丹']],
  ['喀布尔', '阿富汗', 'asia', 34.5553, 69.2075, ['阿富汗', '塔利班']],

  // === Central Asia ===
  ['阿斯塔纳', '哈萨克斯坦', 'asia', 51.1694, 71.4491, ['哈萨克斯坦', '阿拉木图']],
  ['塔什干', '乌兹别克斯坦', 'asia', 41.2995, 69.2401, ['乌兹别克斯坦', '撒马尔罕']],
  ['比什凯克', '吉尔吉斯斯坦', 'asia', 42.8746, 74.5698, ['吉尔吉斯斯坦']],
  ['杜尚别', '塔吉克斯坦', 'asia', 38.5598, 68.787, ['塔吉克斯坦']],
  ['阿什哈巴德', '土库曼斯坦', 'asia', 37.9601, 58.3261, ['土库曼斯坦']],
  ['中亚', '中亚', 'asia', 43.0, 66.0, ['中亚五国'], -1],

  // === Russia & Eastern Europe ===
  ['莫斯科', '俄罗斯', 'europe', 55.7558, 37.6173, ['俄罗斯', '俄方', '俄军', '俄媒', '克里姆林宫', '普京', '卢布', '俄国防部', '俄外交部', '拉夫罗夫', '塔斯社']],
  ['圣彼得堡', '俄罗斯', 'europe', 59.9343, 30.3351, ['列宁格勒', '摩尔曼斯克']],
  ['海参崴', '俄罗斯', 'asia', 43.1155, 131.8855, ['符拉迪沃斯托克', '远东', '萨哈林', '库页岛', '西伯利亚', '堪察加', '新西伯利亚', '喀山', '索契']],
  ['库尔斯克', '俄罗斯', 'europe', 51.7373, 36.1873, ['别尔哥罗德', '罗斯托夫', '布良斯克']],
  ['基辅', '乌克兰', 'europe', 50.4501, 30.5234, ['乌克兰', '乌方', '乌军', '乌媒', '泽连斯基', '扎波罗热', '赫尔松', '利沃夫']],
  ['哈尔科夫', '乌克兰', 'europe', 49.9935, 36.2304, ['敖德萨', '顿巴斯', '顿涅茨克', '卢甘斯克', '巴赫穆特', '马里乌波尔']],
  ['克里米亚', '黑海地区', 'europe', 45.3453, 34.4997, ['塞瓦斯托波尔', '黑海']],
  ['明斯克', '白俄罗斯', 'europe', 53.9006, 27.559, ['白俄罗斯', '白俄', '卢卡申科', '戈梅利']],
  ['巴库', '阿塞拜疆', 'asia', 40.4093, 49.8671, ['阿塞拜疆', '亚美尼亚', '埃里温', '格鲁吉亚', '第比利斯', '高加索']],

  // === Western & Central Europe ===
  ['伦敦', '英国', 'europe', 51.5074, -0.1278, ['英国', '英方', '英媒', '英军', '英镑', '英国央行', '唐宁街', '斯塔默', '苏格兰', '曼彻斯特', '利物浦', '牛津', '剑桥', '英超', '壳牌', '汇丰', '巴克莱', '阿斯利康']],
  ['巴黎', '法国', 'europe', 48.8566, 2.3522, ['法国', '法方', '法媒', '法军', '爱丽舍宫', '马克龙', '马赛', '里昂', '图卢兹', '法甲', '法网', '空客', 'Airbus']],
  ['柏林', '德国', 'europe', 52.52, 13.405, ['德国', '德方', '德媒', '德军', '朔尔茨', '默茨', '德甲', '汉堡', '斯图加特', '大众', '奔驰', '保时捷', '博世']],
  ['慕尼黑', '德国', 'europe', 48.1351, 11.582, ['慕安会', '宝马', '西门子']],
  ['法兰克福', '德国', 'europe', 50.1109, 8.6821, ['欧洲央行', '欧元区', '欧元']],
  ['罗马', '意大利', 'europe', 41.9028, 12.4964, ['意大利', '意方', '梅洛尼', '梵蒂冈', '威尼斯', '都灵', '那不勒斯', '意甲']],
  ['米兰', '意大利', 'europe', 45.4642, 9.19, ['伦巴第', '米兰冬奥']],
  ['马德里', '西班牙', 'europe', 40.4168, -3.7038, ['西班牙', '桑切斯', '皇马', '西甲', '塞维利亚']],
  ['巴塞罗那', '西班牙', 'europe', 41.3874, 2.1686, ['巴萨', '加泰罗尼亚']],
  ['里斯本', '葡萄牙', 'europe', 38.7223, -9.1393, ['葡萄牙', '波尔图']],
  ['阿姆斯特丹', '荷兰', 'europe', 52.3676, 4.9041, ['荷兰', '鹿特丹', '阿斯麦', 'ASML']],
  ['海牙', '荷兰', 'europe', 52.0705, 4.3007, ['国际法院', '国际刑事法院']],
  ['布鲁塞尔', '比利时', 'europe', 50.8503, 4.3517, ['欧盟', '欧委会', '欧盟委员会', '欧洲议会', '欧洲理事会', '北约', '比利时', '安特卫普', '冯德莱恩']],
  ['日内瓦', '瑞士', 'europe', 46.2044, 6.1432, ['世卫组织', '世界卫生组织', 'WHO', 'WTO', '世贸组织', '人权理事会', '红十字', 'CERN']],
  ['苏黎世', '瑞士', 'europe', 47.3769, 8.5417, ['瑞士', '瑞士央行', '瑞郎', '伯尔尼', '巴塞尔']],
  ['达沃斯', '瑞士', 'europe', 46.8027, 9.836, ['世界经济论坛']],
  ['维也纳', '奥地利', 'europe', 48.2082, 16.3738, ['奥地利', '国际原子能机构', 'IAEA', 'OPEC', '欧佩克']],
  ['斯德哥尔摩', '瑞典', 'europe', 59.3293, 18.0686, ['瑞典', '诺贝尔奖', '诺贝尔', '哥德堡']],
  ['奥斯陆', '挪威', 'europe', 59.9139, 10.7522, ['挪威', '挪威主权']],
  ['哥本哈根', '丹麦', 'europe', 55.6761, 12.5683, ['丹麦', '马士基', '诺和诺德']],
  ['赫尔辛基', '芬兰', 'europe', 60.1699, 24.9384, ['芬兰', '诺基亚']],
  ['雷克雅未克', '冰岛', 'europe', 64.1466, -21.9426, ['冰岛']],
  ['都柏林', '爱尔兰', 'europe', 53.3498, -6.2603, ['爱尔兰']],
  ['华沙', '波兰', 'europe', 52.2297, 21.0122, ['波兰', '克拉科夫', '格但斯克']],
  ['布拉格', '捷克', 'europe', 50.0755, 14.4378, ['捷克', '斯洛伐克', '布拉迪斯拉发']],
  ['布达佩斯', '匈牙利', 'europe', 47.4979, 19.0402, ['匈牙利', '欧尔班']],
  ['雅典', '希腊', 'europe', 37.9838, 23.7275, ['希腊', '比雷埃夫斯', '爱琴海']],
  ['布加勒斯特', '罗马尼亚', 'europe', 44.4268, 26.1025, ['罗马尼亚', '保加利亚', '索非亚', '摩尔多瓦']],
  ['贝尔格莱德', '塞尔维亚', 'europe', 44.7866, 20.4489, ['塞尔维亚', '克罗地亚', '斯洛文尼亚', '波黑', '阿尔巴尼亚', '巴尔干']],
  ['欧洲', '欧洲', 'europe', 50.0, 10.0, ['欧方', '欧媒', '欧洲大陆', '北欧', '西欧', '东欧', '南欧'], -1],

  // === Americas ===
  ['华盛顿', '美国', 'americas', 38.9072, -77.0369, ['白宫', '五角大楼', '国会山', '美国国会', '参议院', '众议院', '美国国务院', '美国财政部', '美国商务部', '美国国防部', '美联储', '特朗普', '拜登', '美国政府', '美国总统', '美军', '美方']],
  ['纽约', '美国', 'americas', 40.7128, -74.006, ['华尔街', '曼哈顿', '纳斯达克', '道琼斯', '标普500', '纽交所', '联合国', '联合国安理会', '安理会', '联合国大会', '联大', '联合国秘书长', '古特雷斯', '美股', '纽约联储', '百老汇', '布鲁克林', '摩根大通', '高盛', '摩根士丹利', '贝莱德']],
  ['旧金山', '美国', 'americas', 37.7749, -122.4194, ['硅谷', '湾区', '圣何塞', '帕洛阿尔托', '库比蒂诺', '苹果公司', 'OpenAI', '谷歌', 'Google', 'Meta', '英伟达', 'NVIDIA', 'AMD', '英特尔', 'Intel', '斯坦福', '加州', '美光', 'Micron', '高通', 'Qualcomm', '博通', 'Broadcom', 'Anthropic', 'xAI', '甲骨文', 'Oracle']],
  ['洛杉矶', '美国', 'americas', 34.0522, -118.2437, ['好莱坞', '加州南部', '圣迭戈', '奥斯卡', '湖人', '快船', '洛杉矶奥运', 'Netflix']],
  ['西雅图', '美国', 'americas', 47.6062, -122.3321, ['微软', 'Microsoft', '亚马逊', 'Amazon', '波音', 'Boeing']],
  ['芝加哥', '美国', 'americas', 41.8781, -87.6298, ['芝商所', '伊利诺伊']],
  ['波士顿', '美国', 'americas', 42.3601, -71.0589, ['哈佛', '麻省理工', 'MIT', '波士顿动力']],
  ['休斯敦', '美国', 'americas', 29.7604, -95.3698, ['德克萨斯', '得州', '奥斯汀', '达拉斯', 'SpaceX', '特斯拉', 'Tesla', '星舰']],
  ['卡纳维拉尔角', '美国', 'americas', 28.3922, -80.6077, ['肯尼迪航天中心', 'NASA', '迈阿密', '佛罗里达', '奥兰多']],
  ['拉斯维加斯', '美国', 'americas', 36.1699, -115.1398, ['CES', '内华达']],
  ['费城', '美国', 'americas', 39.9526, -75.1652, ['宾夕法尼亚', '亚特兰大', '底特律', '丹佛', '凤凰城', '亚利桑那']],
  ['檀香山', '美国', 'oceania', 21.3069, -157.8583, ['夏威夷', '珍珠港']],
  ['安克雷奇', '美国', 'americas', 61.2181, -149.9003, ['阿拉斯加']],
  ['美国', '美国', 'americas', 39.8283, -98.5795, ['美媒', '美元', '美债', '关税', '美国经济', '美国股市', 'FBI', 'CIA', 'NCAA', 'NBA'], -1],
  ['渥太华', '加拿大', 'americas', 45.4215, -75.6972, ['加拿大', '加方', '特鲁多', '卡尼']],
  ['多伦多', '加拿大', 'americas', 43.6532, -79.3832, ['安大略', '温哥华', '蒙特利尔', '卡尔加里', '阿尔伯塔']],
  ['墨西哥城', '墨西哥', 'americas', 19.4326, -99.1332, ['墨西哥', '墨方', '蒂华纳', '坎昆', '辛鲍姆']],
  ['哈瓦那', '古巴', 'americas', 23.1136, -82.3666, ['古巴', '加勒比', '牙买加', '海地', '多米尼加', '波多黎各']],
  ['巴拿马城', '巴拿马', 'americas', 8.9824, -79.5199, ['巴拿马', '巴拿马运河', '哥斯达黎加', '危地马拉', '洪都拉斯', '萨尔瓦多', '尼加拉瓜']],
  ['波哥大', '哥伦比亚', 'americas', 4.711, -74.0721, ['哥伦比亚', '麦德林']],
  ['加拉加斯', '委内瑞拉', 'americas', 10.4806, -66.9036, ['委内瑞拉', '马杜罗']],
  ['基多', '厄瓜多尔', 'americas', -0.1807, -78.4678, ['厄瓜多尔', '加拉帕戈斯']],
  ['利马', '秘鲁', 'americas', -12.0464, -77.0428, ['秘鲁', '钱凯港', '玻利维亚', '拉巴斯']],
  ['巴西利亚', '巴西', 'americas', -15.8267, -47.9218, ['巴西', '巴方', '卢拉', '亚马孙', '亚马逊雨林']],
  ['圣保罗', '巴西', 'americas', -23.5505, -46.6333, ['里约热内卢', '里约', '巴西股市']],
  ['圣地亚哥', '智利', 'americas', -33.4489, -70.6693, ['智利', '巴拉圭', '亚松森']],
  ['布宜诺斯艾利斯', '阿根廷', 'americas', -34.6037, -58.3816, ['阿根廷', '米莱', '乌拉圭', '蒙得维的亚']],
  ['努克', '格陵兰', 'americas', 64.1835, -51.7216, ['格陵兰', '格陵兰岛']],
  ['拉美', '拉丁美洲', 'americas', -10.0, -60.0, ['拉丁美洲', '南美', '南美洲', '中美洲'], -1],

  // === Middle East ===
  ['耶路撒冷', '以色列', 'middle_east', 31.7683, 35.2137, ['以色列', '以军', '以方', '内塔尼亚胡', '约旦河西岸', '巴勒斯坦']],
  ['特拉维夫', '以色列', 'middle_east', 32.0853, 34.7818, ['海法', '戈兰高地']],
  ['加沙', '巴勒斯坦', 'middle_east', 31.3547, 34.3088, ['加沙地带', '哈马斯', '拉法', '汗尤尼斯', '巴以']],
  ['贝鲁特', '黎巴嫩', 'middle_east', 33.8938, 35.5018, ['黎巴嫩', '真主党', '联黎部队', '黎南部', '黎以']],
  ['大马士革', '叙利亚', 'middle_east', 33.5138, 36.2765, ['叙利亚', '阿勒颇', '伊德利卜']],
  ['安曼', '约旦', 'middle_east', 31.9454, 35.9284, ['约旦']],
  ['巴格达', '伊拉克', 'middle_east', 33.3152, 44.3661, ['伊拉克', '摩苏尔', '巴士拉', '库尔德']],
  ['德黑兰', '伊朗', 'middle_east', 35.6892, 51.389, ['伊朗', '伊方', '伊媒', '哈梅内伊', '佩泽希齐扬', '伊斯兰革命卫队', '伊斯法罕', '霍尔木兹海峡']],
  ['利雅得', '沙特阿拉伯', 'middle_east', 24.7136, 46.6753, ['沙特', '沙特阿拉伯', '吉达', '麦加', '沙特阿美']],
  ['迪拜', '阿联酋', 'middle_east', 25.2048, 55.2708, ['阿联酋', '阿拉伯联合酋长国', '阿布扎比', '沙迦']],
  ['多哈', '卡塔尔', 'middle_east', 25.2854, 51.531, ['卡塔尔', '半岛电视台']],
  ['科威特城', '科威特', 'middle_east', 29.3759, 47.9774, ['科威特', '巴林', '麦纳麦', '阿曼', '马斯喀特']],
  ['萨那', '也门', 'middle_east', 15.3694, 44.191, ['也门', '胡塞', '胡塞武装', '红海', '亚丁湾', '曼德海峡']],
  ['伊斯坦布尔', '土耳其', 'middle_east', 41.0082, 28.9784, ['土耳其', '安卡拉', '埃尔多安', '博斯普鲁斯']],
  ['尼科西亚', '塞浦路斯', 'middle_east', 35.1856, 33.3823, ['塞浦路斯']],
  ['中东', '中东地区', 'middle_east', 29.0, 44.0, ['波斯湾', '海湾国家', '阿拉伯国家', '阿拉伯联盟', '阿盟'], -1],

  // === Africa ===
  ['开罗', '埃及', 'africa', 30.0444, 31.2357, ['埃及', '苏伊士运河', '苏伊士', '亚历山大', '西奈', '塞西']],
  ['约翰内斯堡', '南非', 'africa', -26.2041, 28.0473, ['南非', '开普敦', '比勒陀利亚', '拉马福萨']],
  ['拉各斯', '尼日利亚', 'africa', 6.5244, 3.3792, ['尼日利亚', '阿布贾']],
  ['内罗毕', '肯尼亚', 'africa', -1.2921, 36.8219, ['肯尼亚', '东非']],
  ['亚的斯亚贝巴', '埃塞俄比亚', 'africa', 9.03, 38.74, ['埃塞俄比亚', '非盟', '非洲联盟']],
  ['多多马', '坦桑尼亚', 'africa', -6.163, 35.7516, ['坦桑尼亚', '达累斯萨拉姆', '桑给巴尔']],
  ['拉巴特', '摩洛哥', 'africa', 34.0209, -6.8416, ['摩洛哥', '卡萨布兰卡', '马拉喀什']],
  ['阿尔及尔', '阿尔及利亚', 'africa', 36.7538, 3.0588, ['阿尔及利亚', '突尼斯', '北非']],
  ['的黎波里', '利比亚', 'africa', 32.8872, 13.1913, ['利比亚', '班加西']],
  ['喀土穆', '苏丹', 'africa', 15.5007, 32.5599, ['苏丹', '南苏丹', '朱巴', '达尔富尔']],
  ['金沙萨', '刚果(金)', 'africa', -4.4419, 15.2663, ['刚果(金)', '刚果（金）', '刚果民主共和国', '刚果(布)', '刚果']],
  ['摩加迪沙', '索马里', 'africa', 2.0469, 45.3182, ['索马里', '吉布提', '厄立特里亚']],
  ['阿克拉', '加纳', 'africa', 5.6037, -0.187, ['加纳', '科特迪瓦', '阿比让', '塞内加尔', '达喀尔', '尼日尔', '马里', '布基纳法索']],
  ['哈拉雷', '津巴布韦', 'africa', -17.8252, 31.0335, ['津巴布韦', '赞比亚', '卢萨卡', '安哥拉', '罗安达', '莫桑比克', '纳米比亚', '博茨瓦纳']],
  ['坎帕拉', '乌干达', 'africa', 0.3476, 32.5825, ['乌干达', '卢旺达', '基加利', '布隆迪', '马达加斯加', '毛里求斯', '塞舌尔']],
  ['非洲', '非洲', 'africa', 1.5, 20.0, ['西非', '撒哈拉', '萨赫勒'], -1],

  // === Oceania ===
  ['悉尼', '澳大利亚', 'oceania', -33.8688, 151.2093, ['澳大利亚', '澳洲', '澳方', '澳元', '澳洲联储', '新南威尔士', '阿尔巴尼斯', '澳航', '力拓']],
  ['墨尔本', '澳大利亚', 'oceania', -37.8136, 144.9631, ['澳网', '维多利亚州', '必和必拓']],
  ['堪培拉', '澳大利亚', 'oceania', -35.2809, 149.13, ['澳洲议会', '澳国防部']],
  ['布里斯班', '澳大利亚', 'oceania', -27.4698, 153.0251, ['珀斯', '阿德莱德', '达尔文', '昆士兰']],
  ['奥克兰', '新西兰', 'oceania', -36.8485, 174.7633, ['新西兰', '惠灵顿', '基督城']],
  ['莫尔兹比港', '巴布亚新几内亚', 'oceania', -9.4438, 147.1803, ['巴布亚新几内亚', '巴新', '所罗门群岛', '瓦努阿图', '斐济', '苏瓦', '萨摩亚', '汤加', '帕劳', '大洋洲', '南太平洋', '太平洋岛国']],

  // === Oceans, Poles & Space ===
  ['北极', '北极地区', 'global', 78.5, 16.0, ['北极圈', '北极航道', '斯瓦尔巴', '北冰洋']],
  ['南极', '南极洲', 'global', -77.85, 166.67, ['南极洲', '南极科考', '中山站', '长城站', '秦岭站', '罗斯海']],
  ['近地轨道', '太空', 'global', 12.0, -40.0, ['国际空间站', '中国空间站', '天宫', '神舟', '嫦娥', '月球', '火星', '太阳风暴', '小行星', '詹姆斯·韦伯', '望远镜', '木星', '土星', '银河系', '太空']],
  ['太平洋', '太平洋', 'global', 8.0, -160.0, ['西太平洋', '东太平洋']],
  ['大西洋', '大西洋', 'global', 24.0, -42.0, ['北大西洋', '南大西洋']],
  ['印度洋', '印度洋', 'global', -14.0, 74.0, ['阿拉伯海', '孟加拉湾']],

  // === Additional Global Cities & Geopolitical/Economic Hubs (225+ total entries) ===
  ['太原', '中国', 'asia', 37.8706, 112.5489, ['山西', '山西省', '大同']],
  ['石家庄', '中国', 'asia', 38.0428, 114.5149, ['河北', '河北省', '唐山', '保定']],
  ['南昌', '中国', 'asia', 28.682, 115.8579, ['江西', '江西省', '景德镇']],
  ['银川', '中国', 'asia', 38.4872, 106.2309, ['宁夏', '中卫']],
  ['西宁', '中国', 'asia', 36.6171, 101.7782, ['青海', '格尔木', '青海湖']],
  ['苏州', '中国', 'asia', 31.2989, 120.5853, ['昆山', '苏南']],
  ['横滨', '日本', 'asia', 35.4437, 139.638, ['神户', '神奈川']],
  ['福冈', '日本', 'asia', 33.5902, 130.4017, ['日本九州', '长崎县']],
  ['光州', '韩国', 'asia', 35.1595, 126.8526, ['大田', '蔚山']],
  ['胡志明市', '越南', 'asia', 10.8231, 106.6297, ['西贡']],
  ['清迈', '泰国', 'asia', 18.7883, 98.9853, ['芭堤雅', '苏梅岛']],
  ['班加罗尔', '印度', 'asia', 12.9716, 77.5946, ['海得拉巴', '钦奈', '印度硅谷']],
  ['加尔各答', '印度', 'asia', 22.5726, 88.3639, ['艾哈迈达巴德', '浦那']],
  ['卡拉奇', '巴基斯坦', 'asia', 24.8607, 67.0011, ['瓜达尔港', '拉合尔']],
  ['阿拉木图', '哈萨克斯坦', 'asia', 43.222, 76.8512, ['奇姆肯特']],
  ['第比利斯', '格鲁吉亚', 'asia', 41.7151, 44.8271, ['巴统']],
  ['埃里温', '亚美尼亚', 'asia', 40.1792, 44.4991, ['纳卡']],
  ['阿布扎比', '阿联酋', 'middle_east', 24.4539, 54.3773, ['阿联酋首都']],
  ['吉达', '沙特阿拉伯', 'middle_east', 21.4858, 39.1925, ['红海沿岸', '沙特吉达']],
  ['马斯喀特', '阿曼', 'middle_east', 23.588, 58.3829, ['阿曼']],
  ['麦纳麦', '巴林', 'middle_east', 26.2285, 50.586, ['巴林']],
  ['安卡拉', '土耳其', 'middle_east', 39.9334, 32.8597, ['土外交部', '土国防部']],
  ['伊斯法罕', '伊朗', 'middle_east', 32.6546, 51.668, ['纳坦兹', '布什尔', '设拉子']],
  ['里昂', '法国', 'europe', 45.764, 4.8357, ['尼斯', '波尔多', '斯特拉斯堡']],
  ['汉堡', '德国', 'europe', 53.5511, 9.9937, ['科隆', '杜塞尔多夫', '莱比锡']],
  ['曼彻斯特', '英国', 'europe', 53.4808, -2.2426, ['伯明翰', '爱丁堡', '贝尔法斯特', '北爱尔兰']],
  ['那不勒斯', '意大利', 'europe', 40.8518, 14.2681, ['佛罗伦萨', '博洛尼亚']],
  ['鹿特丹', '荷兰', 'europe', 51.9244, 4.4777, ['埃因霍温']],
  ['日内瓦湖', '瑞士', 'europe', 46.45, 6.63, ['洛桑', '国际奥委会']],
  ['索非亚', '保加利亚', 'europe', 42.6977, 23.3219, ['保加利亚']],
  ['维尔纽斯', '立陶宛', 'europe', 54.6872, 25.2797, ['立陶宛', '拉脱维亚', '里加', '爱沙尼亚', '塔林', '波罗的海']],
  ['萨格勒布', '克罗地亚', 'europe', 45.815, 15.9819, ['克罗地亚', '卢布尔雅那', '斯洛文尼亚']],
  ['敖德萨', '乌克兰', 'europe', 46.4825, 30.7233, ['尼古拉耶夫', '第聂伯罗']],
  ['喀山', '俄罗斯', 'europe', 55.7963, 49.1088, ['叶卡捷琳堡', '伏尔加格勒']],
  ['温哥华', '加拿大', 'americas', 49.2827, -123.1207, ['不列颠哥伦比亚']],
  ['蒙特利尔', '加拿大', 'americas', 45.5017, -73.5673, ['魁北克']],
  ['达拉斯', '美国', 'americas', 32.7767, -96.797, ['沃思堡', '圣安东尼奥']],
  ['奥斯汀', '美国', 'americas', 30.2672, -97.7431, ['得州首府']],
  ['迈阿密', '美国', 'americas', 25.7617, -80.1918, ['坦帕', '劳德代尔堡']],
  ['亚特兰大', '美国', 'americas', 33.749, -84.388, ['佐治亚州']],
  ['底特律', '美国', 'americas', 42.3314, -83.0458, ['密歇根', '福特', '通用汽车']],
  ['丹佛', '美国', 'americas', 39.7392, -104.9903, ['科罗拉多', '明尼阿波利斯']],
  ['里约热内卢', '巴西', 'americas', -22.9068, -43.1729, ['贝洛奥里藏特', '玛瑙斯']],
  ['蒙得维的亚', '乌拉圭', 'americas', -34.9011, -56.1645, ['乌拉圭']],
  ['拉巴斯', '玻利维亚', 'americas', -16.4897, -68.1193, ['玻利维亚']],
  ['圣何塞', '哥斯达黎加', 'americas', 9.9281, -84.0907, ['哥斯达黎加']],
  ['开普敦', '南非', 'africa', -33.9249, 18.4241, ['德班']],
  ['亚历山大', '埃及', 'africa', 31.2001, 29.9187, ['塞得港']],
  ['达喀尔', '塞内加尔', 'africa', 14.7167, -17.4677, ['塞内加尔']],
  ['卡萨布兰卡', '摩洛哥', 'africa', 33.5731, -7.5898, ['丹吉尔']],
  ['阿布贾', '尼日利亚', 'africa', 9.0765, 7.3986, ['尼日利亚首都']],
  ['惠灵顿', '新西兰', 'oceania', -41.2865, 174.7762, ['新西兰首都']],
  ['珀斯', '澳大利亚', 'oceania', -31.9505, 115.8605, ['西澳']],
  ['苏瓦', '斐济', 'oceania', -18.1416, 178.4419, ['斐济']],
];

// Bilateral / geopolitical pair shortcuts -> emit primary + related arc
const BILATERAL_PAIRS = [
  ['中美', '北京', '华盛顿'],
  ['中俄', '北京', '莫斯科'],
  ['中欧', '北京', '布鲁塞尔'],
  ['中日', '北京', '东京'],
  ['中韩', '北京', '首尔'],
  ['中印', '北京', '新德里'],
  ['中菲', '北京', '马尼拉'],
  ['中越', '北京', '河内'],
  ['中法', '北京', '巴黎'],
  ['中德', '北京', '柏林'],
  ['中英', '北京', '伦敦'],
  ['中澳', '北京', '堪培拉'],
  ['中非', '北京', '内罗毕'],
  ['中阿', '北京', '利雅得'],
  ['中拉', '北京', '巴西利亚'],
  ['中巴', '北京', '巴西利亚'],
  ['中朝', '北京', '平壤'],
  ['美俄', '华盛顿', '莫斯科'],
  ['美乌', '华盛顿', '基辅'],
  ['美欧', '华盛顿', '布鲁塞尔'],
  ['美日', '华盛顿', '东京'],
  ['美韩', '华盛顿', '首尔'],
  ['美以', '华盛顿', '耶路撒冷'],
  ['美伊', '华盛顿', '德黑兰'],
  ['美墨', '华盛顿', '墨西哥城'],
  ['美加', '华盛顿', '渥太华'],
  ['美英', '华盛顿', '伦敦'],
  ['俄乌', '莫斯科', '基辅'],
  ['俄白', '莫斯科', '明斯克'],
  ['俄朝', '莫斯科', '平壤'],
  ['俄伊', '莫斯科', '德黑兰'],
  ['巴以', '耶路撒冷', '加沙'],
  ['以伊', '特拉维夫', '德黑兰'],
  ['以黎', '特拉维夫', '贝鲁特'],
  ['黎以', '贝鲁特', '特拉维夫'],
  ['朝韩', '平壤', '首尔'],
  ['韩朝', '首尔', '平壤'],
  ['韩日', '首尔', '东京'],
  ['日韩', '东京', '首尔'],
  ['印巴', '新德里', '伊斯兰堡'],
  ['英欧', '伦敦', '布鲁塞尔'],
  ['法德', '巴黎', '柏林'],
  ['德法', '柏林', '巴黎'],
  ['欧美', '布鲁塞尔', '华盛顿'],
];

const PLACE_BY_NAME = new Map();
const MATCH_TERMS = [];

for (const entry of RAW_PLACES) {
  const [name, country, continent, lat, lng, aliases = [], priorityBoost = 0] = entry;
  const place = {
    name,
    country,
    continent,
    continentLabel: CONTINENT_LABELS[continent] || '全球',
    lat,
    lng,
    priorityBoost,
  };
  PLACE_BY_NAME.set(name, place);

  const terms = new Set([name, ...aliases]);
  for (const term of terms) {
    if (!term || term.length < 2) continue;
    MATCH_TERMS.push({ term, place, isCanonical: term === name });
  }
}

// Match longer terms before shorter ones
MATCH_TERMS.sort((a, b) => b.term.length - a.term.length);

// Regional fallback pools so unmatched items spread sensibly instead of stacking in Beijing
const CATEGORY_FALLBACKS = {
  world: ['纽约', '日内瓦', '布鲁塞尔', '新加坡', '伦敦', '迪拜'],
  finance: ['纽约', '上海', '伦敦', '香港', '法兰克福', '东京', '新加坡'],
  tech: ['旧金山', '深圳', '杭州', '北京', '东京', '首尔', '慕尼黑'],
  society: ['北京', '上海', '广州', '成都', '武汉', '西安', '杭州'],
  science: ['日内瓦', '卡纳维拉尔角', '北京', '上海', '苏黎世', '波士顿'],
  sports: ['伦敦', '巴黎', '洛杉矶', '马德里', '米兰', '北京', '东京'],
};

// Avoid double-counting overlapping substrings like "香港" inside "香港特区"
function scoreText(text, weight, scores, hitCounts) {
  if (!text) return;
  const lower = text.toLowerCase();
  const occupied = new Uint8Array(lower.length);

  for (const item of MATCH_TERMS) {
    const termLower = item.term.toLowerCase();
    // Require ASCII word boundaries for pure Latin acronyms like MIT, CES, WHO, WTO, NBA, AMD
    const isAscii = /^[a-z0-9]+$/.test(termLower);
    let idx = lower.indexOf(termLower);
    while (idx !== -1) {
      let ok = true;
      if (isAscii) {
        const before = idx > 0 ? lower[idx - 1] : ' ';
        const after = idx + termLower.length < lower.length ? lower[idx + termLower.length] : ' ';
        if (/[a-z0-9]/.test(before) || /[a-z0-9]/.test(after)) ok = false;
      }
      if (ok) {
        let overlap = false;
        for (let k = idx; k < idx + termLower.length; k++) {
          if (occupied[k]) {
            overlap = true;
            break;
          }
        }
        if (!overlap) {
          for (let k = idx; k < idx + termLower.length; k++) occupied[k] = 1;
          const specificity = Math.min(2.5, 0.8 + item.term.length * 0.25);
          const boost = item.place.priorityBoost || 0;
          const delta = weight * specificity + boost * 1.2;
          const key = item.place.name;
          scores.set(key, (scores.get(key) || 0) + delta);
          hitCounts.set(key, (hitCounts.get(key) || 0) + 1);
        }
      }
      idx = lower.indexOf(termLower, idx + termLower.length);
    }
  }
}

function stableHash(str) {
  let h = 2166136261;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function buildLocationObj(place) {
  return {
    name: place.name,
    country: place.country,
    continent: place.continent,
    continentLabel: place.continentLabel,
    lat: place.lat,
    lng: place.lng,
    displayLat: place.lat,
    displayLng: place.lng,
  };
}

function buildRelatedObj(place) {
  return {
    name: place.name,
    country: place.country,
    lat: place.lat,
    lng: place.lng,
  };
}

function haversineApproxDeg(a, b) {
  const dLat = a.lat - b.lat;
  const dLng = ((a.lng - b.lng + 540) % 360) - 180;
  return Math.hypot(dLat, dLng * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180)));
}

function tagArticle(item) {
  const title = String(item.title || '');
  const summary = String(item.summary || '');
  const tagsText = Array.isArray(item.tags) ? item.tags.join(' ') : '';
  const scores = new Map();
  const hitCounts = new Map();

  // Check bilateral pairs first (strong signal for cross-border arcs!)
  // Require diplomatic/geopolitical context when matched in summary to avoid substring false-positives like "其中阿努诺比" -> "中阿"
  const pairHits = [];
  const BILATERAL_CONTEXT_RE = /关系|合作|贸易|峰会|冲突|外交|会谈|协议|战争|谈判|双边|问题|局势|关税|建交|携手|元首|互访|摩擦|博弈|对话|外长|军演|联合|声明|对抗|停火|换俘|制裁|战略|访问|经贸|投资|磋商|边境|战事|军事|援助|盟友|危机/;
  for (const [token, fromName, toName] of BILATERAL_PAIRS) {
    const tIdx = title.indexOf(token);
    if (tIdx >= 0) {
      const ctx = title.slice(Math.max(0, tIdx - 2), tIdx + token.length + 6);
      const isAmbiguousShort = token === '中阿' || token === '中巴' || token === '中拉' || token === '美加' || token === '中非';
      if (!isAmbiguousShort || BILATERAL_CONTEXT_RE.test(ctx) || BILATERAL_CONTEXT_RE.test(title)) {
        pairHits.push({ fromName, toName, weight: 9 });
        scores.set(fromName, (scores.get(fromName) || 0) + 9);
        scores.set(toName, (scores.get(toName) || 0) + 8.5);
      }
    } else {
      const sIdx = summary.indexOf(token);
      if (sIdx >= 0) {
        const ctx = summary.slice(Math.max(0, sIdx - 4), sIdx + token.length + 8);
        if (BILATERAL_CONTEXT_RE.test(ctx)) {
          pairHits.push({ fromName, toName, weight: 4 });
          scores.set(fromName, (scores.get(fromName) || 0) + 4);
          scores.set(toName, (scores.get(toName) || 0) + 3.6);
        }
      }
    }
  }

  scoreText(title, 3.5, scores, hitCounts);
  scoreText(summary, 1.2, scores, hitCounts);
  scoreText(tagsText, 2.0, scores, hitCounts);

  // De-prioritize generic country-centroid "中国" if a specific Chinese city or foreign country also hit
  if (scores.size > 1 && scores.has('中国')) {
    const hasSpecificCity = [...scores.keys()].some((k) => k !== '中国' && PLACE_BY_NAME.get(k)?.country === '中国');
    if (hasSpecificCity) {
      scores.set('中国', scores.get('中国') * 0.25);
    } else {
      scores.set('中国', scores.get('中国') * 0.55);
    }
  }

  // Similarly de-prioritize generic "美国"/"欧洲"/"东南亚"/"拉美"/"非洲"/"中东" when a specific city hit
  const genericRegions = ['美国', '欧洲', '东南亚', '拉美', '非洲', '中东', '中亚'];
  for (const gr of genericRegions) {
    if (scores.size > 1 && scores.has(gr)) {
      const grPlace = PLACE_BY_NAME.get(gr);
      const hasSpecificInSame = [...scores.keys()].some((k) => {
        if (k === gr) return false;
        const p = PLACE_BY_NAME.get(k);
        if (!p) return false;
        if (gr === '美国') return p.country === '美国';
        return p.continent === grPlace?.continent;
      });
      if (hasSpecificInSame) {
        scores.set(gr, scores.get(gr) * 0.35);
      }
    }
  }

  const ranked = [...scores.entries()]
    .map(([name, score]) => ({ place: PLACE_BY_NAME.get(name), score }))
    .filter((x) => x.place && x.score > 0)
    .sort((a, b) => b.score - a.score);

  let primaryPlace;
  if (ranked.length > 0) {
    primaryPlace = ranked[0].place;
    // Remap generic country centroid "中国" -> 北京 for cleaner visual marker if it won
    if (primaryPlace.name === '中国') {
      primaryPlace = PLACE_BY_NAME.get('北京');
    } else if (primaryPlace.name === '美国') {
      primaryPlace = PLACE_BY_NAME.get('华盛顿');
    } else if (primaryPlace.name === '欧洲') {
      primaryPlace = PLACE_BY_NAME.get('布鲁塞尔');
    }
  } else {
    const pool = CATEGORY_FALLBACKS[item.category] || CATEGORY_FALLBACKS.world;
    const idx = stableHash(item.id || item.url || title) % pool.length;
    primaryPlace = PLACE_BY_NAME.get(pool[idx]) || PLACE_BY_NAME.get('北京');
  }

  // Build up to 2 distinct relatedLocations for 3D cross-border relationship arcs
  const relatedPlaces = [];
  const usedNames = new Set([primaryPlace.name]);

  const tryAddRelated = (candidate) => {
    if (!candidate || usedNames.has(candidate.name)) return;
    if (candidate.name === '中国') candidate = PLACE_BY_NAME.get('北京');
    if (candidate.name === '美国') candidate = PLACE_BY_NAME.get('华盛顿');
    if (candidate.name === '欧洲') candidate = PLACE_BY_NAME.get('布鲁塞尔');
    if (!candidate || usedNames.has(candidate.name)) return;
    // Skip points too close to primary or already selected related place (ugly tiny arc)
    if (haversineApproxDeg(primaryPlace, candidate) < 2.2) return;
    if (relatedPlaces.some((r) => haversineApproxDeg(r, candidate) < 2.2)) return;
    usedNames.add(candidate.name);
    relatedPlaces.push(candidate);
  };

  for (const ph of pairHits) {
    if (relatedPlaces.length >= 2) break;
    tryAddRelated(PLACE_BY_NAME.get(ph.fromName));
    if (relatedPlaces.length < 2) {
      tryAddRelated(PLACE_BY_NAME.get(ph.toName));
    }
  }

  for (const r of ranked) {
    if (relatedPlaces.length >= 2) break;
    // Avoid adding generic region if we already have specific city, and require meaningful score
    if (r.score < 2.2) continue;
    tryAddRelated(r.place);
  }

  return {
    location: buildLocationObj(primaryPlace),
    relatedLocations: relatedPlaces.slice(0, 2).map(buildRelatedObj),
  };
}

/**
 * Tags all items and applies deterministic small spherical jitter to items sharing the same primary city.
 */
function geoTagItems(items) {
  const counts = new Map();
  const tagged = items.map((item) => {
    const geo = tagArticle(item);
    return { ...item, ...geo };
  });

  for (const item of tagged) {
    const cityKey = item.location.name;
    const slot = counts.get(cityKey) || 0;
    counts.set(cityKey, slot + 1);

    if (slot === 0) {
      item.location.displayLat = Number(item.location.lat.toFixed(4));
      item.location.displayLng = Number(item.location.lng.toFixed(4));
    } else {
      // Golden-angle spiral jitter around the city centroid so beacons spread cleanly
      const h = stableHash(item.id || item.url || item.title);
      const angle = slot * 2.399963229728653 + (h % 360) * (Math.PI / 180) * 0.15;
      const radiusDeg = Math.min(2.2, 0.42 + Math.sqrt(slot) * 0.42);
      const latRad = (item.location.lat * Math.PI) / 180;
      const cosLat = Math.max(0.35, Math.cos(latRad));
      const dLat = Math.sin(angle) * radiusDeg * 0.72;
      const dLng = (Math.cos(angle) * radiusDeg) / cosLat;

      const displayLat = Math.max(-80, Math.min(80, item.location.lat + dLat));
      let displayLng = item.location.lng + dLng;
      if (displayLng > 180) displayLng -= 360;
      if (displayLng < -180) displayLng += 360;

      item.location.displayLat = Number(displayLat.toFixed(4));
      item.location.displayLng = Number(displayLng.toFixed(4));
    }
  }

  return tagged;
}

module.exports = {
  CONTINENT_LABELS,
  PLACE_COUNT: RAW_PLACES.length,
  tagArticle,
  geoTagItems,
};
