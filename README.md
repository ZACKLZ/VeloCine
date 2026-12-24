<p align="center">
  <img src="./assets/icons/velocine-icon-rounded.png" width="96" height="96" alt="VeloCine Logo" />
</p>

<h1 align="center">VeloCine</h1>

<p align="center">
  <strong>简体中文</strong> | <a href="./README_EN.md">English</a>
</p>

<p align="center">
  免安装的 Emby Web 客户端，支持 PWA。车机、平板等没有原生客户端的设备，打开浏览器就能看。
</p>

---

## 功能

- **播放**：优先直链原画（本地 & `.strm`）；编码或音轨不支持时，可切「仅转音频」或转码 HLS（`1080P` / `720P`），保留进度。
- **触控与返回**：单击显隐控制栏，双击 ±15s，滑屏调进度 / 亮度 / 音量，长按倍速并左右拖调倍率（`0.5x–4x`）；支持边缘侧滑逐层返回。
- **弹幕与字幕**：兼容 `danmu_api` / 弹弹play v2，支持个人弹幕源、繁转简、去重、屏蔽词；字幕自动转缓存，可调字号、位置和偏移。
- **跳过片头片尾**：读取 Emby / StrmAssistantPro 章节标记，自动跳片头（可撤销），片尾倒计时连播。
- **媒体管理**：已看 / 收藏；按权限删除媒体、编辑与匹配元数据、更换图片；管理员可用控制台扫库、管任务和会话、看日志、重启 Emby。
- **多服务器**：`EMBY_URL` 可选填，登录页可随时切换其他 Emby；偏好和字幕缓存按服务器隔离，密码不落盘。
- **解码自检**：首页一键测当前浏览器编码支持和直链连通性。
- **PWA**：可添加到手机或桌面主屏幕，视频流直连源站不走缓存。

---

## 部署

```bash
cp docker-compose.example.yaml docker-compose.yaml
docker compose up -d
```

`docker-compose.yaml`（镜像 `ghcr.io/zacklz/velocine:latest`，支持 `amd64` / `arm64`）：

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
      # 可选：留空则由用户在登录页手动填写 Emby 地址
      - EMBY_URL=http://your-emby-server:8096
      # 可选：是否允许登录页填写内网 IP
      # - ALLOW_PRIVATE_EMBY_SERVERS=false
      # 可选：STRM 302 服务地址（仅用于首页链路测试）
      # - STRM_BASE_URL=http://your-strm-service:18003
      # 可选：默认弹幕 API（兼容 danmu_api / 弹弹play v2）
      # - DANMU_API_URL=http://your-danmu-api:9321
      # - DANMU_API_TOKEN=
      - PORT=18200
      - HOST=0.0.0.0
      - DATA_DIR=/app/data
```

启动后访问 `http://<服务器IP>:18200`。如需自己构建，把 `image:` 换成 `build: .` 后执行 `docker compose up -d --build`。

---

## 环境变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `EMBY_URL` | 空 | 默认 Emby 地址；留空则在登录页手动填 |
| `ALLOW_PRIVATE_EMBY_SERVERS` | `false` | 设为 `true` 后允许登录页填内网 IP |
| `STRM_BASE_URL` | 空 | 外部 STRM / 302 服务地址，用于连通性测试 |
| `DANMU_API_URL` | 空 | 默认弹幕 API 地址 |
| `DANMU_API_TOKEN` | 空 | 默认弹幕 API Token |
| `PORT` | `18200` | 监听端口 |
| `HOST` | `0.0.0.0` | 监听地址 |
| `DATA_DIR` | `./data` | 会话、偏好与缓存目录 |

---

## 开发

需要 Node.js >= 20：

```bash
cp .env.example .env
npm install
npm run dev
```

构建与启动：

```bash
npm run typecheck
npm run build
npm start
```

---

## 图标

`assets/icons/` 提供圆角、方形、圆形三版 512×512 PNG：

| 圆角 | 方形 | 圆形 |
| :---: | :---: | :---: |
| <img src="./assets/icons/velocine-icon-rounded.png" width="88" alt="Rounded" /> | <img src="./assets/icons/velocine-icon-square.png" width="88" alt="Square" /> | <img src="./assets/icons/velocine-icon-circle.png" width="88" alt="Circle" /> |
| `velocine-icon-rounded.png` | `velocine-icon-square.png` | `velocine-icon-circle.png` |

---

## License

[MIT](./LICENSE)
