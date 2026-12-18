<p align="center">
  <img src="./assets/icons/velocine-icon-rounded.png" width="96" height="96" alt="VeloCine Logo" />
</p>

<h1 align="center">VeloCine</h1>

<p align="center">
  专为车载浏览器打造的 Emby 影视 Web 客户端 — 原生直链 + 硬件兼容双模 + 车机解码自检
</p>

---

## 核心特性

- **车机浏览器能力自检**：一键检测车机浏览器的 Chromium 内核版本、HTTPS 安全上下文、`H.264 / H.265 (8-bit & 10-bit) / VP9 / AV1` 与 `AAC / AC-3 / E-AC-3 / DTS` 解码支持情况，并支持一键实测 Emby 与 STRM 直链连通性及 `206 Range` 响应耗时。
- **直链原画 + 兼容流双模切换**：
  - **直链原画（首选）**：支持本地媒体静态直出（透传 `Range`）以及各类 `.strm` 网盘直链（后端透传客户端真实 `User-Agent` 获取 `302` 重定向并短时缓存，视频流直连 CDN，不占服务端上行带宽）。
  - **硬件兼容模式（兜底）**：结合自检结果，在播放前主动提示车机不支持的编码（如 H.265 或全不兼容的 AC-3/DTS 音轨），支持一键切换「原画 · 仅转音频（画质不变，仅转 AAC）」或 Emby 核显转码 HLS 流（`1080P 8M / 4M`、`720P 3.5M`），切换时自动保持当前播放进度。
- **多版本切换与个人偏好设置**：
  - 同一影片同时存在 STRM 直链与 NAS 本地文件时，支持在详情页与播放器内一键切换版本；
  - 顶部内置 **设置** 面板：按 Emby 账号跨设备同步「默认播放源、默认字幕语言、默认音轨语言与弹幕接口配置」，并在本地设备独立保存弹幕外观偏好。
- **弹幕引擎（默认源 + 个人覆盖 + 后端缓存）**：
  - 兼容 `danmu_api` / 弹弹play v2 协议，支持容器环境变量配置全服默认弹幕源，同时支持每个 Emby 账号在设置中覆盖为自己的私有弹幕 API；
  - 所有弹幕均由后端代理并落盘缓存，彻底规避跨域与 HTTPS 混合内容拦截；播放器内置轻量 Canvas 弹幕渲染，支持自动匹配剧集、手动搜索选集、区域/透明度/密度/速度调节及时间偏移微调。
- **稳定的外挂/内封字幕引擎**：
  - 自动从 Emby 拉取字幕并转换清洗为 WebVTT（支持 UTF-8 / GB18030 自动回退、ASS 特效标签清理），同时在服务端本地落盘缓存，避免 `.strm` 内封字幕重复提取超时；
  - 播放器内置大字号高对比度字幕渲染层，支持字号、黑底背景、底部位置及 `-10s ~ +10s` 时间偏移微调；
  - 对 PGS 等图形字幕明确标识，支持一键切换后端转码烧录。
- **车载大屏交互与 Emby 原生联动**：
  - 复用 Emby 账号密码登录并持久化会话；
  - 全屏影院级首页（Hero 轮播、媒体库真实封面、分库最新片架）、防息屏（Wake Lock）、触控大按钮、15 秒实时同步 Emby 播放进度与剧集自动连播。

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
