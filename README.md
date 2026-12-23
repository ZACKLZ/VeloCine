<p align="center">
  <img src="./assets/icons/velocine-icon-rounded.png" width="96" height="96" alt="VeloCine Logo" />
</p>

<h1 align="center">VeloCine</h1>

<p align="center">
  免安装的 Emby Web 与 PWA 影院客户端 — 打开浏览器即看，支持直链 / 兼容双模播放、弹幕、片头跳过与完整媒体管理控制台。<br />
  尤其适合没有原生 Emby 客户端的车机、平板等设备，免装 App 也能获得流畅观影体验。
</p>

---

## 核心特性

- **直链原画 + 兼容流双模播放**：
  - **直链原画（首选）**：支持本地媒体静态直出（透传 `Range`）以及各类 `.strm` 网盘直链（后端透传客户端真实 `User-Agent` 获取 `302` 重定向，视频流直连 CDN，不占服务端上行带宽）。
  - **硬件兼容模式（兜底）**：结合浏览器解码自检结果，主动提示不兼容编码（如 H.265 或 AC-3/E-AC-3/DTS 音轨），支持一键切换「原画 · 仅转音频」或 Emby 核显转码 HLS 流（`1080P 8M / 4M`、`720P 3.5M`），切换时保持播放进度。
- **完整 Emby 媒体管理与控制台（按账号权限显示）**：
  - **媒体操作**：标记已看/未看、收藏/取消收藏；
  - **删除媒体**（`Policy.EnableContentDeletion`）：带路径展示与二次确认弹窗，支持电影 / 剧集 / 单集；
  - **编辑与匹配元数据**（管理员）：标题/原名/排序名/年份/评分/标签/简介/TMDB·TVDB·IMDb ID 编辑、锁定字段、补全/重刷元数据，以及按关键词或 ID 远程匹配应用；
  - **更换图片**（管理员）：支持封面/背景/Logo/缩略图在线候选预览下载（经后端代理规避前端直连失败）、本地上传与删除；
  - **Emby 控制台**（管理员）：服务器概览、插件与媒体库列表、全库扫描、计划任务启停与进度、活跃会话管理与停止、系统日志查看及服务重启。
- **触控手势 + PWA 独立安装**：
  - 支持单击显隐控制栏、双击左右 ±15s / 中间播放暂停、左右滑动预览进度、左滑亮度、右滑音量、长按倍速且**按住左右滑动实时调倍率（`0.5x–4x`）**；
  - 内置标准 + maskable PWA 图标、iOS/Android 安全区适配与不拦截视频流的 Service Worker（`/api/` 与 `Range` 请求直通源站）。
- **弹幕、字幕与片头片尾跳过**：
  - 兼容 `danmu_api` / 弹弹play v2 协议，支持全服默认源 + 账号自定义源 + 繁转简 + 去重 + 屏蔽词 + Canvas 渲染；
  - 自动从 Emby 拉取转换并缓存 WebVTT 字幕，支持字号/位置/黑底/时间偏移调节；
  - 自动读取 Emby / StrmAssistantPro `Chapters` 标记，支持剧集片头自动跳过（含撤销与防死循环）与片尾倒计时连播。
- **首页内置浏览器解码自检**：仅在首页提供一键检测（H.264 / H.265 / VP9 / AV1、音轨解码与 STRM 链路 `206 Range` 实测），保持播放与浏览界面清爽。

---

## 快速部署（Docker Compose）

1. 复制示例配置文件并根据你的环境修改 `EMBY_URL`：

```bash
cp docker-compose.example.yaml docker-compose.yaml
```

2. 编辑 `docker-compose.yaml`（默认使用 GitHub Container Registry 官方镜像 `ghcr.io/zacklz/velocine:latest`，支持 `amd64` / `arm64`）：

```yaml
services:
  velocine:
    image: ghcr.io/zacklz/velocine:latest
    container_name: VeloCine
    restart: unless-stopped
    ports:
      - "18200:18200"
    volumes:
      - ./data:/app/data
    environment:
      - TZ=Asia/Shanghai
      - EMBY_URL=http://your-emby-server:8096
      # 可选：若使用外部 STRM 302 直链服务，可填写其地址用于链路自检；纯本地媒体库可不填
      # - STRM_BASE_URL=http://your-strm-service:18003
      # 可选：全局默认弹幕 API（兼容 danmu_api / 弹弹play v2 协议，用户也可在前端设置中自定义覆盖）
      # - DANMU_API_URL=http://your-danmu-api:9321
      # - DANMU_API_TOKEN=
      - PORT=18200
      - HOST=0.0.0.0
      - DATA_DIR=/app/data
```

3. 拉取镜像并启动（如需从源码自行构建，可改为 `build: .` 后执行 `docker compose up -d --build`）：

```bash
docker compose up -d
```

启动后访问 `http://<你的服务器IP>:18200` 即可使用（若通过反向代理对公网开放，播放大流量视频流时建议留意反代 TLS 吞吐性能）。

---

## 环境变量说明

| 变量名 | 默认值 | 说明 |
|---|---|---|
| `EMBY_URL` | `http://127.0.0.1:8096` | Emby 服务端地址（建议填写内网地址以降低延迟） |
| `STRM_BASE_URL` | 空 | 可选，外部 STRM / 302 服务地址，仅用于「车机自检」中的端口可达性测试 |
| `DANMU_API_URL` | 空 | 可选，全服默认弹幕 API 地址（兼容 `danmu_api` / 弹弹play v2） |
| `DANMU_API_TOKEN` | 空 | 可选，默认弹幕 API 的访问 Token |
| `PORT` | `18200` | Web 服务监听端口 |
| `HOST` | `0.0.0.0` | 监听地址 |
| `DATA_DIR` | `./data` | 会话持久化、账号偏好、字幕与弹幕缓存目录 |

---

## 本地开发

环境要求：Node.js >= 20

```bash
cp .env.example .env
# 编辑 .env 填入你的 EMBY_URL

npm install
npm run dev
```

生产构建与启动：

```bash
npm run typecheck
npm run build
npm start
```

---

## 图标资源

项目提供统一折光光翼风格的标准品牌图标（均保存在 `assets/icons/` 目录），方便在导航面板、Docker 仪表盘或书签中直接引用：

| 圆角透明底（512×512） | 方形满铺（512×512） | 圆形透明底（512×512） |
| :---: | :---: | :---: |
| <img src="./assets/icons/velocine-icon-rounded.png" width="88" alt="Rounded" /> | <img src="./assets/icons/velocine-icon-square.png" width="88" alt="Square" /> | <img src="./assets/icons/velocine-icon-circle.png" width="88" alt="Circle" /> |
| `assets/icons/velocine-icon-rounded.png` | `assets/icons/velocine-icon-square.png` | `assets/icons/velocine-icon-circle.png` |

---

## License

[MIT](./LICENSE)
