# 手记 · My AI Diary

> 一个零服务器、完全私有、可装进手机的 **AI 协作记忆手记 PWA + 原生安卓壳（APK）**。  
> 把你每天和 Gemini / Claude / ChatGPT / Codex 的对话沉淀成可翻阅的每日手记、月度书架、成长技能树、作品项目集与全量记忆 AI 搭档。

---

## 核心特性

- **双仓隐私隔离架构（零服务器费用）**
  - **公开前端壳（本仓库）**：纯静态 HTML / CSS / JS + 极简安卓 WebView 外壳，不含任何个人数据，托管在 GitHub Pages，免费全球访问。
  - **私有数据仓库（你自己建）**：保存每日 `data/YYYY-MM-DD.json`、手写补记 `data/notes.json` 与索引 `data/index.json`。
  - **独立私有照片库（可选）**：生活随笔与补记配图自动压缩为 ~100KB 高清 WebP 存入独立私库，不影响手记秒开速度。
- **高饱和杂志撞色极简双主题**
  - 浅色模式：纯白画布 × 克莱因蓝 `#002CB0` × 蒂芙尼蓝 `#66D4C8` × 冰川盈白
  - 深色模式：极夜黑曜石 `#0A0C0F` × 薄荷绿 `#5BE4AC` × 奶油黄 `#FFCC43` × 天空蓝 `#61BFF3`
- **四大核心视图**
  1. **手记**：7 日连续文件夹日历条、左右横滑切日、可搓盘交互活跃曲线、折叠事项卡片、空白天「生活随笔」与配图上传。
  2. **日历**：月视图日历（星标 & 补记角标）、收藏与补记抽屉弹窗、瑞士平面风月份手记书架。
  3. **搭档（BYOK）**：直接接入你自己的 DeepSeek / Gemini / OpenAI / 自定义模型 API Key，自动检索全量记忆回答往事，一键生成「月度来信」「职场复盘」「成长洞察」。
  4. **回顾**：完成率圆环、数据统计（专注领域钻取、每日投入折线、AI 搭档出勤）、16 枚 3D 琉璃果冻成长技能树、按起始时间排序的「项目集」时间线。
- **原生 Edge-to-Edge 安卓 APK 壳**
  - 内置 `android/` 极简 Kotlin 工程与 GitHub Actions 自动打包流水线：透明沉浸式状态栏、深浅色状态栏图标实时同步、原生边缘返回手势、系统相册多图上传，且**支持在线热更新**（装一次 APK，后续改前端自动生效）。

---

## 5 分钟零服务器快速部署

### 第 1 步：Fork 前端外壳并开启 GitHub Pages
1. 点击本仓库右上角 **Fork** 到你的 GitHub 账号下。
2. 进入你 Fork 后的仓库 **Settings → Pages**，Source 选择 `Deploy from a branch`，Branch 选 `main` / `/ (root)`，保存即可获得你的专属网址 `https://<你的用户名>.github.io/<仓库名>/`。
3. *(可选)* 如需把默认占位提示改成你的仓库名，全局搜索替换 `index.html`、`app.js`、`android/.../MainActivity.kt` 中的 `yexiuy` 为你的 GitHub 用户名。

### 第 2 步：创建你的私有数据仓库
1. 在 GitHub 新建一个 **Private（私有）** 仓库，例如 `my-ai-diary`。
2. 把本仓库 `template/` 目录下的文件复制到你的私有仓库中：
   - `template/scripts/build_index.mjs` → 放到私有库的 `scripts/build_index.mjs`
   - `template/data/2026-01-01.example.json` → 改成当天日期 `data/2026-01-01.json`（先用来测试）
3. 在你的私有仓库根目录运行一次索引构建并推送：
   ```bash
   node scripts/build_index.mjs
   git add data/ diary/ scripts/
   git commit -m "init: first diary entry"
   git push origin main
   ```
4. *(可选)* 如果想在手记里传生活照，再新建一个 **Private** 仓库（例如 `my-ai-photo`）专门存图片。

### 第 3 步：生成一把 GitHub Token 并连接
1. 打开 [GitHub Fine-grained Token 新建页](https://github.com/settings/personal-access-tokens/new)。
2. **Repository access** 选择 `Only select repositories`，勾选你的私有日记库（和照片库）。
3. **Repository permissions → Contents** 设为 **Read and write**，点击生成并复制 Token。
4. 手机浏览器打开你的 Pages 网址（或安装下方 APK），点右上角 **设置** 填入：
   - **GitHub 私有仓库**：`<你的用户名>/my-ai-diary` + Token
   - **独立照片仓库**（可选）：`<你的用户名>/my-ai-photo`（Token 留空自动复用）
   - **AI 搭档配置**（可选）：填入你的 DeepSeek / Gemini / OpenAI API Key

> **懒人零部署体验**：甚至不 Fork 也能直接用——打开 `https://yexiuy.github.io/my-ai-app/` 或安装本仓库 Releases 中的 `shouji-app.apk`，在设置里直接填**你自己的私有仓库和 Token** 即可（所有配置与数据只存在于你的设备与你自己的私库，与原作者完全隔离）。

---

## 如何每天用 AI 自动写手记？

每天结束工作或聊完天后，把 [`template/DAILY_PROMPT.md`](./template/DAILY_PROMPT.md) 里的提示词发给你常用的 AI 编程助手（Antigravity / Claude Code / Codex / Cursor / Gemini），它会自动把当天对话整理成标准 `data/YYYY-MM-DD.json`。

然后运行一行命令刷新索引（自动更新月度统计、技能树经验值与项目集时间线）：

```bash
node scripts/build_index.mjs
```

推送到你的私有库后，手机端下拉或点右上角刷新即可同步！

---

## 打包属于你自己的安卓原生 APK（无需安装 Android Studio）

1. 在你 Fork 的仓库里，把 `android/app/src/main/java/com/yexiuy/shouji/MainActivity.kt` 中的 `APP_URL` 改成你自己的 GitHub Pages 地址。
2. 在仓库 **Actions** 页面启用 Workflows，手动运行 **Build Android APK**（或修改 `android/` 推送自动触发）。
3. 等待约 2 分钟，即可在仓库 **Releases** 或 **Actions Artifacts** 里直接下载 `shouji-app.apk` 安装到安卓手机。

---

## 目录结构

```text
├── index.html / styles.css / app.js   # 主应用单页 PWA（双主题 + 4 视图 + 微交互）
├── ai.js                              # BYOK 大模型流式对话 & 两层记忆检索引擎
├── storage.js                         # 独立 GitHub 照片库压缩上传 & IndexedDB 缓存
├── sw.js / manifest.json              # Service Worker 离线缓存 & PWA 清单
├── assets/                            # 搭档头像 & 16 枚 3D 琉璃果冻技能树图标
├── android/                           # 极简原生 Edge-to-Edge 安卓 WebView 壳工程
├── .github/workflows/build-apk.yml    # GitHub Actions 云端自动编译签名 APK
└── template/                          # 开箱即用脱敏模板（示例 JSON / 索引脚本 / 每日提示词）
```

---

## 隐私与安全声明

- 本公开仓库**不包含任何个人日记、手写补记、照片或密钥**。
- 你在 App「设置」中填写的 GitHub Token 与大模型 API Key **仅存储在你本机浏览器 / WebView 的 `localStorage` 中**，请求直连 GitHub 官方 API 与你所选大模型厂商接口，不经过任何第三方中转服务器。

---

## License

[MIT License](./LICENSE) — 欢迎 Fork、二开和二次创作，如果对你有启发，欢迎点个 Star！
