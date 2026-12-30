# StarMus Web

StarMus APP 的 Web 版本，基于 **Vue 3 + Vite + Vue Router + Sass** 构建，UI 为项目内自建组件。

## 功能

- 五大内容源（酷我 `kw`、酷狗 `kg`、QQ `tx`、网易 `wy`、咪咕 `mg`）与「聚合大会」多源并发搜索，支持歌曲 / 歌单双模式、输入联想、热搜与搜索历史。
- 精选歌单（推荐 / 最热 / 最新与标签筛选）、歌单详情内搜索、添加全部 / 播放全部。
- 五大平台排行榜与首选热榜自动定位。
- 我的列表：默认列表、我的收藏、自建歌单（创建 / 删除 / 清空 / 列表内筛选）。
- LX Music 自定义源：自动拉取远程音源列表、链接 / 粘贴导入、启用切换、刷新与删除。**每个脚本运行在独立 Web Worker 沙箱中**（`src/api/lxWorker.js`），脚本内的 `debugger`、死循环或超大混淆脚本不会冻结主页面；单次取流超时（8 秒）直接 `terminate()` 销毁对应 Worker 并连带给力回退，切歌通过取消令牌立即终止旧取流轮次与预取。
- 取流调度（自动优选白名单 + 轮转）：播放出声的脚本自动加入对应平台白名单（每平台最多 6 个，按平台独立持久化到本地）；切歌时白名单按游标轮转首发（前 3 个白名单源并行取流），直接命中熟源不再扫描候选池；白名单在这首歌不可用时自动落到普通候选池兜底。给出坏播放地址立即移出白名单，连续多首取流失败也会移出（偶发单曲版权限制只跳过本首、不踢白名单）。APP 与 Web 设置页均展示各平台当前白名单并提供「清空白名单」。
- 候选池兜底：3 路滚动并发（单轮最多 16 个源、25 秒派发预算，到期后停止派发新源但让在途源跑完参与胜出）+ 短期失败记忆跨轮换源 + 已验证可播源优先排序 + 超大混淆脚本降权；状态栏按已尝试完成数展示进度。
- 请求与降噪：脚本单次 `lx.request` HTTP 请求硬超时上限 8 秒并主动 abort；边缘函数连接/文本读取超时 12 秒（早于平台硬超时返回）；脚本类请求带 `x-starmus-wrap-status: 1`，代理将非 2xx 响应封装为 HTTP 200 + `x-starmus-upstream-status` 头回传，避免浏览器控制台刷满 `Failed to load resource`。
- 脚本清洗：执行前清理字面 `debugger` 语句与 `while(!![]){}` 空死循环，并将传给脚本的 `musicInfo.id` 还原为平台原始 ID（避免 `mg_`/`wy_` 前缀导致第三方接口查不到歌）。补齐 Web 端 MD5、AES、RSA 与 Buffer 工具。
- 失败自动恢复：音频播放失败重试与取流换批重试分开计数；取流失败最多自动换 2 批候选（320K 首次失败自动降 128K 并换源）仍失败才自动顺延下一首（连续自动跳过最多 6 首，正常播放或手动切歌后重置），不弹阻塞式失败弹窗；手动切歌使用 `pause` 代替 `stop`。
- 音乐播放器：循环 / 单曲 / 随机模式，128K / 320K 音质切换，歌词（含翻译）同步高亮与点击跳转，定时关闭，下载，播放队列，酷我热评 / 最新评论，Media Session 系统媒体控制。
- 四套主题（主题绿 / 天空蓝 / 樱粉 / 深色），桌面侧边栏与移动端底部导航自适应布局，快捷键 `Space` 播放/暂停、`Esc` 关闭浮层。

## 开发与构建

```bash
npm install
npm run dev        # 默认 5174 端口
npm run build
npm run preview    # 本地预览同时桥接 /proxy/ 与 /e/ 代理
npm run selfcheck  # 纯 JS 工具与代理自检
npm test           # selfcheck + 多源回退、并发脚本隔离与切歌状态机回归测试
```

## 代理机制

音乐平台接口与 LX 脚本请求通常不带 CORS 头，或要求浏览器无法直接设置的 `User-Agent`、`Referer`、`KG-THash` 等请求头，因此统一经代理转发：

- 浏览器端 `buildProxyUrl()` 将目标地址的 `https://`、`http://` 替换为 `ht-tps://`、`ht-tp://` 后 `encodeURIComponent` 编码；自定义请求头编码在 `x-starmus-headers` 请求头中传给代理。
- 开发 / 本地预览走 `vite.config.js` 中间件 `/proxy/`（同时桥接 `/e/`），调用 `edge-functions/e/[[default]].js` 中的 `handleProxyRequest()`。
- 生产环境默认走 `/e/` 边缘函数（路径 `edge-functions/e/[[default]].js`，适配 EdgeOne Pages catch-all 函数），支持 GET/POST/HEAD、请求体透传以及音频 Range 流式转发。**部署时请同时发布最新 `dist` 与 `edge-functions` 目录**（边缘函数 12 秒超时与 `x-starmus-upstream-status` 状态封装在边缘函数文件中；只发前端也能兼容运行，但控制台网络报错降噪和提前超时需新边缘函数才生效）。
- Worker 沙箱使用 Vite 打包产物的本地 `assets/lxWorker-*.js` 静态文件，部署到子路径时保持默认构建即可被 Vite 自动处理路径。
- 音频播放优先直连原始 HTTPS 地址（减少代理流量），若直连失败或页面为 HTTPS 而音频为 HTTP，会自动切换代理地址播放。封面图片加载失败时也会自动回退到图片代理。

可通过 `.env` 配置 `VITE_PROXY_URL`、`VITE_FUNC_URL`、`VITE_CDN_PROXY_URL`、`DEV_PORT`、`BASE`。

## 目录

```text
src/
├── api/                  # 从 StarMus APP 移植的五音源接口、聚合与 LX 自定义源加载
├── common/               # 歌词、MD5、字节、主题、缓存与下载工具
├── core/player.js        # APP 播放器状态机（通过 uni 适配层驱动 HTMLAudioElement）
├── store/index.js        # 全局响应式状态与 localStorage 持久化
├── lib/uni-shim.js       # 浏览器端 uni 兼容层（存储、代理请求、HTMLAudio、Modal/Toast）
├── layouts/              # 桌面侧栏 + 顶栏 / 移动端底部导航布局
├── components/           # 歌曲列表、歌单卡、歌曲菜单、播放条、队列、导入弹窗等
└── views/                # 搜索、歌单、详情、排行榜、我的列表、播放器、评论、设置、免责声明
```

## 限制

- LX 自定义源脚本使用 `Function(script)` 在页面上下文中执行，部署时请不要配置禁止 `unsafe-eval` 的严格 CSP；第三方脚本请确认来源可信。
- Web 端不自动把完整音频缓存到本地文件（浏览器 `localStorage` 不适合存放大体积二进制）；需要离线文件请使用歌曲菜单或播放器中的「下载」。
- 本项目仅供个人学习与技术交流，不存储音乐内容，请尊重音乐平台与音源作者的版权及服务条款。
