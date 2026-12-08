<h1 align="center">
  随挥笔记 · AfterSwing
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/design/v3/icons/app-mark-dark.svg">
    <img src="docs/design/v3/icons/app-mark-light.svg" height="36" alt="AfterSwing icon">
  </picture>
</h1>

<p align="center"><b>中文</b> | <a href="README.en.md">English</a></p>

<p align="center">给业余球友的网球训练笔记和 AI 教练</p>

---

## 🎾 项目愿景

**随挥笔记**是一款手机优先的网球训练 App，先面向中国大陆的业余球友，界面用中文。它把三样东西放在一起：像训记那样好记的训练日记、由作者维护和审核的技术库，以及一位 AI 教练。教练的回答和训练计划都以这套技术库为准（检索增强生成，RAG），再结合你自己的训练日记和一份会不断更新的个人档案。

模型用你自己的账号或 API key，App 不转卖模型额度。不接模型，也能记日记、看技术库、看统计。

> **当前进度**：第 0 步的设计稿已完成，技术分类表已有草案；App 和服务端的代码还没开始写，目前只有第 0 步为卡通小人写的动画引擎和出图脚本。仓库里的 `backend/`、`frontend/` 和 `deploy/` 属于旧版单人网页 MVP（说明见 [docs/legacy-mvp.md](docs/legacy-mvp.md)），第 1 步删掉前两个、重写 `deploy/`。

<p align="center">
  <img src="docs/design/v3/png/app-today.png" width="240" alt="今天">
  <img src="docs/design/v3/png/cards-card-phases.png" width="240" alt="正手分解图">
  <img src="docs/design/v3/png/app-memory.png" width="240" alt="我的档案">
</p>
<p align="center">设计稿（第 0 步），不是成品截图：今天 · 正手分解图 · 我的档案</p>

## ✨ 核心功能

*   **训练日记**（第 1 步）：像训记一样记训练，第 2 步起还能记比赛的比分和对手。练习组默认只填大类、球数和进球数，日历上一眼看出哪天练过。没有网络也能完整记录，联网后自动同步。AI 只能往日记里添加，不能修改；你自己可以改、可以删。从第 3 步起，还可以说一句话，由 AI 拆成训练和练习组，你确认后再保存。
*   **技术库**（第 2、5 步）：13 个大类（正手、反手、切削、截击、发球、高压、接发球、挑高球、放小球、步法、战术、体能、心理），每类 15–30 个技术难点。每个难点讲清楚怎么回事、怎么改、自己怎么查，配上可以慢放、可以看分解图的卡通小人动画；战术用俯视战术板，心理用插画卡片。内容由 AI 起草、作者逐条审核，随 App 版本发布，用户和 AI 都只能读、不能改。第 2 步先做正手、反手、发球，第 5 步补齐其余 10 类。
*   **个人档案**（第 3 步）：AI 根据你的日记、对话和视频分析，自动整理"目前对你的了解"：球员信息、各项技术现状、目标、身体状况、训练条件和偏好、比赛与对手。每一条都能点回它依据的记录；每次更新都记进"最近更新"，可以撤销；你确认过的条目，AI 不能改，只能提建议。
*   **AI 教练和训练计划**（第 3 步）：结合档案和技术库回答你的问题，生成 1–4 周的训练计划。计划可以自己改（你改过的地方 AI 不会再覆盖），可以排进日历，到了那天一键开始记录，漏练的自动顺延到下一个没排训练的日子。档案里记了伤病的，计划会自动避开相关动作或减量；教练不做诊断，一直疼就建议去医院。
*   **视频分析**（第 4 步）：由你主动选一段视频或现拍一段，从侧面拍单个动作。手机上识别姿态、切出每一拍，模型从技术库里挑出 1–3 个主要问题，给出口令和练习，并和标准小人并排对比。原视频只存在手机上，只上传几张关键帧和骨架数据；要不要存进日记，由你决定。
*   **自带模型**（第 3 步）：九家并列：OpenAI、Claude、Grok、DeepSeek、MiniMax、混元、Gemini、通义千问、豆包，另加任何兼容 OpenAI 格式的自定义接口；OpenAI 还可以用 ChatGPT 账号登录。App 直接调用模型，key 只存在你的设备上，不经过我们的服务器。
*   **MCP 接口**（第 5 步）：你自己的 Claude、ChatGPT、Codex、Gemini 等授权后，可以读取日记、档案、技术库和计划，新建训练记录（标明来自哪个 AI），按和 App 相同的规则更新档案、生成计划；不能修改或删除日记里已有的记录，随时可以在设置里断开。

## 🏗️ 架构

第一版是手机优先的分层架构，全部用 TypeScript 写在同一个仓库里。AI 教练的程序在你的手机或浏览器里运行，由它直接调用你选的模型；服务器不调用模型，也拿不到你的 key。

*   **客户端层**：Expo（React Native + expo-router），一套代码出 iOS、安卓和网页。手机上用 SQLite 存一份本地数据，离线也能完整记录（AI 功能要联网）；网页端（第 5 步）只在线使用。
*   **服务端层**：Node + Hono，负责邀请码注册和登录、数据同步、关键帧等媒体文件，以及 MCP 接口和授权。部署在香港服务器上（Docker Compose + Caddy）。
*   **智能层（教练的大脑）**：
    *   **三种接口适配器**：OpenAI 兼容的 Chat Completions、Anthropic Messages、OpenAI Responses，只用 fetch，不用各家的 SDK，覆盖全部九家模型和自定义接口。
    *   **上下文按固定规则拼好**：档案（身体状况每次都带）、相关大类的技术现状、检索到的技术难点、近 14 天的训练摘要、最近几轮对话。不用 LangChain，也不用向量库。
    *   **结构化输出**：用 zod 定义输出格式，让模型通过工具调用返回结果，校验不通过就重试；最后由代码检查引用的难点和记录是否真实存在。伤病检查这样的安全规则写在代码里，不只靠提示词。
*   **数据层**：
    *   **PostgreSQL**：账号、邀请码和登录信息用普通表；所有要同步的用户内容放在一张 `records` 表里（类型 + JSON），被覆盖的旧版本存进 `record_history`，同一条修改重发也只算一次。
    *   **手机上的 SQLite**：本地数据和待发送的修改，联网后按顺序推送，再拉取别的设备上的修改。
    *   **技术库**：用 Markdown 编写，构建时检查格式和引用，再打包成 JSON 随 App 发布。

## 🛠️ 技术栈

| 部分 | 技术 |
| :--- | :--- |
| **语言** | TypeScript（客户端、服务端和共享包在同一个仓库，npm workspaces） |
| **客户端** | Expo、expo-router、react-native-svg |
| **本地存储** | expo-sqlite（离线数据）、expo-secure-store（存 key） |
| **服务端** | Node、Hono |
| **数据库** | PostgreSQL，手写 SQL 迁移，不用 ORM |
| **数据校验** | zod（三端共用，也用来生成工具调用的参数） |
| **模型接口** | Chat Completions、Anthropic Messages、Responses 三种适配器，只用 fetch |
| **模型** | 用户自带：OpenAI、Claude、Grok、DeepSeek、MiniMax、混元、Gemini、通义千问、豆包，以及自定义接口 |
| **外部 AI 接入** | MCP（官方 SDK）+ OAuth 2.1 |
| **视频分析** | MediaPipe 姿态识别，iOS 和安卓原生模块，在手机上运行 |
| **技术库内容** | Markdown 编写，放在 `content/`；构建脚本检查格式和引用，再打包成 JSON 随 App 发布 |
| **动画** | 自己写的关键帧引擎（`packages/core`），卡通小人用 SVG 画 |
| **测试** | vitest；动画引擎用 Node 自带的 node:test |
| **部署** | Docker Compose（PostgreSQL + API + Caddy），香港服务器 |

## 🚀 路线图

0.  **第 0 步 · 设计稿和技术分类表**：设计稿已完成（16 个页面、12 页卡通卡片、名字和图标，浅色和深色两套，见 [docs/design/v3](docs/design/v3/README.md)）；13 个大类的[技术分类表](content/taxonomy.md)已有草案；[可点击的原型](https://www.frankgqluo.xyz/afterswing/docs/design/v3/prototype.html)可以在手机浏览器里打开。正在做第一批动画样板：三种发球和单手反拍。
1.  **第 1 步 · 能装到手机上**：项目骨架、邀请码注册、训练日记、离线同步、日历；出安卓安装包，苹果开发者账号办好后再出 TestFlight 测试版。从这一步起，大约每两周出一次能装的测试包。
2.  **第 2 步 · 技术库和动画**：正手、反手、发球三类技术库，卡通小人和第一批动画，统计页和比赛记录。
3.  **第 3 步 · 接入模型**：九家模型和自定义接口、用 ChatGPT 登录、一句话记录、教练对话、训练计划、个人档案，以及一套离线测试题。
4.  **第 4 步 · 视频分析**。
5.  **第 5 步 · 补齐**：MCP 接口、网页端、其余 10 个大类的技术库和图示。

做完第 5 步，再邀请 10–30 位球友小范围内测。

## 📄 许可

| 路径 | 许可 |
| :--- | :--- |
| `content/`：技术库文字、卡通和插画素材、动画数据（`content/anim3d/` 除外） | [CC BY-NC 4.0](content/LICENSE) |
| `content/anim3d/`：3D 动作数据，改编自 Tennis-MoCap（[出处](content/anim3d/README.md)） | [CC BY-SA 3.0](content/anim3d/LICENSE) |
| `docs/design/`：设计稿图片和 App 图标 | [CC BY-NC 4.0](content/LICENSE) |
| 其余代码和文档 | [Apache-2.0](LICENSE) |
