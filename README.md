<p align="center">
  <img src="./assets/icons/velocine-icon-rounded.png" width="96" height="96" alt="VeloCine Logo" />
</p>

<h1 align="center">VeloCine</h1>

<p align="center">
  <strong>简体中文</strong> | <a href="./README_EN.md">English</a>
</p>

<p align="center">
  免安装的 Emby Web 与 PWA 影院客户端 — 打开浏览器即看，支持直链 / 兼容双模播放、多服务器切换、弹幕、片头跳过与完整媒体管理控制台。<br />
  尤其适合没有原生 Emby 客户端的车机、平板等设备，免装 App 也能获得流畅观影体验。
</p>

---

## 核心特性

- **直链原画 + 智能兼容播放**：
  - **直链原画（首选）**：支持本地媒体与 `.strm` 网盘直链直连播放，画质无损、起播快，也不占用家中上行带宽。
  - **兼容模式（兜底）**：结合浏览器解码检测，遇到不兼容的视频编码或杜比 / DTS 音轨时自动提醒；支持一键切到「原画 · 仅转音频」或转码播放（`1080P 8M / 4M`、`720P 3.5M`），切换时保留当前进度。
- **完整的 Emby 媒体管理与控制台（按账号权限显示）**：
  - **日常管理**：标记已看 / 未看、收藏 / 取消收藏；
  - **删除媒体**：按账号删除权限开放，删除前展示文件路径并二次确认，支持电影、剧集与单集；
  - **编辑与匹配元数据**：支持编辑标题、原名、排序名、年份、评分、标签、简介及 TMDB / TVDB / IMDb ID，锁定字段、刷新元数据，或按关键词与 ID 远程重新匹配；
  - **更换图片**：管理封面、背景图、Logo 与缩略图，支持在线候选图预览应用、本地上传与删除，无需设备直连外部图床；
  - **Emby 控制台**（管理员可见）：查看服务器概览与插件列表，一键扫描全部媒体库、管理计划任务与活跃会话、查阅日志及重启服务。
- **顺手的触控手势与 PWA 安装**：
  - 播放时支持单击显隐控制栏、双击快退 / 快进 ±15s 或暂停、左右滑动预览进度、左侧上下滑调亮度、右侧上下滑调音量；长按进入倍速后，**左右拖动即可实时调整倍率（`0.5x–4x`）**；
  - 支持添加到手机、平板或桌面主屏幕独立运行，做好移动端安全区适配，视频流直连源站不影响起播与拖动。
- **弹幕、字幕与自动跳过片头片尾**：
  - 兼容 `danmu_api` / 弹弹play v2 接口，支持全局默认源与个人自定义源、繁转简、去重、屏蔽词与流畅渲染；
  - 自动转换并缓存字幕，支持字号、位置、背景底框与时间偏移微调；
  - 自动识别 Emby / StrmAssistantPro 的片头片尾标记，支持自动跳过片头（可一键撤销，回拖重看不会再次触发）和片尾倒计时连播下一集。
- **一键解码自检**：在首页即可检测当前浏览器的视频、音轨与直链连通性，帮助你快速确认播放兼容性，让日常浏览和观影更省心。
- **多服务器自由切换**：支持预设默认 `EMBY_URL`，也允许留空部署并在登录页随时切换任意第三方 Emby 服务器；账号偏好、字幕缓存均按服务器隔离，密码不落盘、仅在容器侧保存受保护的会话 Token。
- **原生级手势返回**：页面跳转、播放器、全局弹窗与管理弹窗全面接入浏览器历史栈，手机边缘侧滑即可逐层返回，并在播放器左右边缘预留防误触区域。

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
      # 可选：默认 Emby 服务器地址；留空时用户需在登录页手动填写自己的 Emby 地址
      - EMBY_URL=http://your-emby-server:8096
      # 可选：若允许用户填写第三方内网 IP（如 192.168.x.x / 10.x.x.x），可设为 true
      # - ALLOW_PRIVATE_EMBY_SERVERS=false
      # 可选：若使用外部 STRM 302 直链服务，可填写其地址用于链路自检；纯本地媒体库可不填
      # - STRM_BASE_URL=http://your-strm-service:18003
      # 可选：全局默认弹幕 API（兼容 danmu_api / 弹弹play v2 协议，用户也可在设置中覆盖）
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

启动后访问 `http://<你的服务器IP>:18200` 即可使用（若通过反向代理对公网开放，建议留意反代的流媒体传输性能）。

---

## 环境变量说明

| 变量名 | 默认值 | 说明 |
|---|---|---|
| `EMBY_URL` | 空 | 可选，预设默认 Emby 服务器地址；留空时访问首页会提示手动填写服务器地址和账号，用户也可随时切换其他 Emby |
| `ALLOW_PRIVATE_EMBY_SERVERS` | `false` | 可选，设为 `true` 时允许用户在登录页填写内网地址（如 `192.168.x.x`） |
| `STRM_BASE_URL` | 空 | 可选，外部 STRM / 302 服务地址，用于「解码自检」中的连通性测试 |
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
