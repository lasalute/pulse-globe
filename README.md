# PulseGlobe（球览 · 全球要闻 3D 地球仪）

一款面向日常阅读、无需 VPN 即可直连实时全球要闻的 Windows 桌面客户端。基于 **Electron + Three.js + Vite** 构建，以写实的 **4K 卫星昼夜 3D 地球仪**作为主视觉入口，结合缩放驱动三级语义 LOD、跨国关联光弧、12 小时时空脉冲轴与纯净全文阅读抽屉。

> **零外部 CDN / 零在线瓦片依赖**：地球昼夜 4K 卫星贴图、2K 云层与地形高程图、50m 精度国界与海岸线矢量数据均本地打包，开箱即用。

---

## 界面预览

### 全球视野（实时天文晨昏线 + 均衡热点）
![PulseGlobe 全球实时晨昏线视野](docs/preview-global.png)

### 放大区域详览（50m 精度国界 + 地方细粒度要闻 + 侧栏联动）
![PulseGlobe 放大区域详览](docs/preview-zoomed.png)

---

## 核心特性

- **实时天文 UTC 晨昏线 4K 卫星地球**
  - 内置 **NASA Blue Marble 4K** 白天卫星贴图、**NASA Black Marble 4K** 夜间城市灯光图、**2K 卫星云层**与 **2K 地形高度图**（本地 `src/assets/earth/` 随 Vite 打包）。
  - 基于真实 UTC 时间与均时差（Equation of Time）计算太阳直射点，实时渲染昼夜晨昏线、暮光散射带、海面高光反射与缓慢东移的 3D 云层；放大时自动渐显 **50m 精度国界与海岸线**（`world-atlas`）。
  - 默认启动视角对准亚欧/非洲附近的实时晨昏线，打开即可同时看到写实的阳光区与夜间金色灯火区。

- **缩放驱动三级语义 LOD & 悬停防抖**
  - **全球视野**：精选 **26–28 处**跨大洲去重热点（控制单洲占比），呈现 `8–10` 张不重叠浮空图文卡并带 `+N` 聚合角标。
  - **地区视野 / 区域详览**：滚轮或右下角 `+` / `-` 放大后自动按镜头中心锥角展开地方细粒度新闻并淡出无关信标；左侧新闻列表支持实时视野联动（可一键切换「查看全部 / 仅看视野」）。
  - 浮空卡片支持**悬停绝对锁定**、角度记忆、槽位粘性与微抖死区，彻底避免鼠标悬停或点击飞行时卡片抽搐；动态避让侧栏、控制按钮、时间轴与巡航栏。

- **免 VPN 多源全球聚合 & 严格 12 小时时效**
  - 并行直连 **9 个国内可达全球信源**：央视新闻（含国际第 2 页）、华尔街见闻全球资讯、环球网国际、网易新闻、澎湃新闻（含「全球速报」频道）、新浪新闻、中国新闻网、IT之家、联合国新闻中文 RSS。
  - 严格筛选 **12 小时以内**要闻，基于标题二元词 Dice 相似度去重，并按大洲/中国占比执行均衡重排（避免单一区域刷屏），内置 `230+` 全球城市/政经实体地理标注与双边关系检测，自动生成 **3D 跨国关联光弧**。
  - 聚合池默认 `150` 条，自动处理 GBK/UTF-8 编码、HTTPS 图片归一化及 Electron 主进程防盗链 `Referer` 重写。

- **实用日常阅读体验**
  - **环球巡航模式（Orbital Tour）**：一键开启卫星视角自动巡航，依次飞往当日重点要闻并配播报式底栏速览。
  - **12 小时时空脉冲轴**：按发布时间散点分布，支持 `1h` / `3h` / `6h` / `12h` 筛选、拖动游标与时间顺序回放。
  - **纯净全文阅读抽屉**：实时抓取正文与配图（去除广告杂项），支持字号切换（小/中/大）、本地收藏、复制摘要、关联城市一键飞越与浏览器打开原文。
  - **近 12 小时要闻总览弹窗**：汇总总要闻数、覆盖大洲、突发快讯与活跃信源 KPI，按大洲分组浏览。
  - **离线缓存兜底**：断网时自动展示最近一次缓存内容，保持应用可用。

---

## 快速开始

### 环境要求
- Node.js >= 18（已在 Node v26.15.0 验证）
- Windows 10/11（打包安装脚本面向 Windows x64）

### 安装与运行
```bash
git clone https://github.com/lasalute/pulse-globe.git
cd pulse-globe
npm install

# 构建前端并启动 Electron 桌面客户端
npm run build
npm start
```

> **国内网络提示**：如果下载 Electron 二进制较慢，可先设置镜像环境变量：
> ```powershell
> $env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
> npm install --registry=https://registry.npmmirror.com
> ```

### 常用脚本
| 命令 | 说明 |
| :--- | :--- |
| `npm run dev` | 启动 Vite 开发服务器（无 Electron 时自动启用本地示例数据预览） |
| `npm run build` | 使用 Vite 构建生产资源到 `dist/` |
| `npm start` | 启动本地 Electron 桌面应用 |
| `npm run icon` | 重新生成多尺寸应用图标（`build/icon.png` / `build/icon.ico`） |
| `npm run package` | 打包 Windows x64 可执行程序（`D:\PulseGlobe\PulseGlobe.exe`）并创建桌面快捷方式 |
| `node scripts/test-news.mjs` | 实测免 VPN 实时抓源、12h 时效、各大洲分布、光弧与全文提取 |

---

## 快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `/` | 聚焦搜索框 |
| `R` | 立即刷新全球要闻 |
| `P` / `Space` | 开启 / 暂停环球巡航模式 |
| `+` / `-` | 放大 / 缩小地球仪（也可使用鼠标滚轮） |
| `Esc` | 关闭阅读抽屉 / 总览弹窗 / 退出巡航 |
| 双击地球空白处 | 重置默认晨昏线视角 |

---

## 项目结构

```text
pulse-globe/
├── build/                      # 多尺寸应用图标 (icon.png / icon.ico)
├── docs/                       # README 预览截图
├── electron/
│   ├── main.js                 # Electron 主进程、IPC、防盗链图片请求头重写
│   ├── preload.js              # 安全暴露 window.pulseAPI
│   └── news/
│       ├── sources.js          # 9 个免 VPN 全球新闻源抓取与解析
│       ├── geoTagger.js        # 230+ 地理实体标注与跨国双边关系识别
│       ├── articleReader.js    # 多站点编码识别与纯净全文提取
│       ├── cache.js            # 原子化本地缓存与收藏持久化
│       └── aggregator.js       # 12h 时效过滤、去重、重要度评分与大洲均衡重排
├── scripts/
│   ├── fetch-earth-assets.mjs  # 可选：重新拉取并优化卫星贴图资源
│   ├── generate-icon.mjs       # 纯 Node 程序化生成多尺寸 ICO/PNG 图标
│   ├── package-and-install.mjs # Vite 构建 + @electron/packager 打包部署 + 桌面快捷方式
│   └── test-news.mjs           # 新闻引擎实时连通性与质量自检
├── src/
│   ├── assets/earth/           # 本地打包的 4K 昼夜卫星图 / 2K 云层 / 2K 地形高程图
│   ├── data/mockFallback.js    # 纯浏览器预览模式示例数据
│   ├── globe/
│   │   ├── earthTextures.js    # 加载卫星纹理并从 world-atlas 50m 生成海面/国界贴图
│   │   ├── GlobeScene.js       # Three.js 球体着色器、动态云层、三级 LOD 与跨国光弧
│   │   └── CardOverlay.js      # 防重叠浮空图文卡、悬停锁定与引导线
│   ├── ui/                     # 侧栏、阅读抽屉、12h 时间轴、巡航 HUD、总览弹窗
│   ├── utils/format.js         # 时间/分类/安全转义工具
│   ├── main.js                 # 前端模块编排
│   └── styles.css              # 深空曜石毛玻璃主题样式
├── index.html
├── vite.config.mjs
└── package.json
```

---

## 致谢与声明

- 渲染与打包：[Three.js](https://threejs.org/)、[Electron](https://www.electronjs.org/)、[Vite](https://vite.dev/)
- 地理矢量：[world-atlas](https://github.com/topojson/world-atlas) / Natural Earth、[topojson-client](https://github.com/topojson/topojson-client)
- 卫星底图：NASA Blue Marble / Black Marble（经 [three-globe](https://github.com/vasturiano/three-globe) 开源示例资源本地化优化）与 Three.js 云层示例贴图
- 新闻内容版权归各原始媒体与机构所有，本软件仅作聚合检索与个人阅读辅助用途。

## License

[MIT](LICENSE)
