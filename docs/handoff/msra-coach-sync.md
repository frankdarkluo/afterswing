# AfterSwing · 给 MSRA 服务器智能体的同步交接

> 历史交接：下列提交、测试数和脚本版本属于当时的同步点。当前模型接入与回退见[教练设置](coach-api.md)，交互预览见[问教练对照体验](../design/v3/README.md)，现役动作见[质量报告](../motion/motion-quality-report.md)。构建版本以生成的 `prototype.html` 和 `notebook.js` 为准。

先同步 GitHub `frankdarkluo/afterswing` 的最新 `main`，再接着做服务器已有的动作研究。此次应用提交为 `2acdbbcc6b48107a44fe84d19307f26bed2d01ca`。本文单独提交。执行时记录实际远端 SHA，新提交也要保留。

## 1. 安全同步

在已有 AfterSwing 检出目录内运行。先检查分支、未提交内容和提交差异，仅在干净且能快进时更新。脚本在子 shell 内运行。

```bash
(
  set -eu
  cd "$(git rev-parse --show-toplevel)"
  git status --short --branch
  git log -1 --oneline
  git fetch origin main
  git log -1 --oneline origin/main
  git rev-list --left-right --count HEAD...origin/main
  git diff --stat HEAD...origin/main
  git merge-base --is-ancestor 2acdbbc origin/main
  test "$(git branch --show-current)" = main
  test -z "$(git status --porcelain)"
  git merge-base --is-ancestor HEAD origin/main
  git merge --ff-only origin/main
  git rev-parse HEAD
)
```

若已有本地动作修改、分叉或正在其他分支，保留现场。用 `git diff --name-only`、`git diff --cached --name-only` 和 `git log --left-right --oneline HEAD...origin/main` 盘点差异。可在仓库外新建临时目录，执行 `git worktree add --detach <新目录> origin/main` 单独验收远端，再按文件合并服务器研究成果。不要用 reset、clean 或强推覆盖工作。特别留意 `PracticeMedia.tsx`、`app/index.tsx`、动作素材及生成文件。

## 2. 最近六次应用提交

| 提交 | 主要变化 | 接手时留意 |
| --- | --- | --- |
| `bfb375a` | 首页轮换、2D 拆解、两种字体 | 首页使用既有角色，延续 [动作复核交接](home-motion-20261214.md) |
| `ab085df` | 24 个问题、自适应图标、双反类比 | `homeLessons.ts` 连接练习和技术卡 |
| `0eeec70` | 48 个练习、插图、日历对比、个人录像与示范同步回看 | 保留左右手、半速、镜像、阶段对齐和本地视频边界 |
| `87b0fd5` | 本机保存模型连接，可切换 Gemini 和兼容接口 | 见 [模型设置及隐私边界](coach-api.md)，密钥不进入笔记、同步或构建产物 |
| `84bdf98` | Gemini 网页流式输出、三个个性化起始问题、技术库联动 | 候选由本机选取，模型仅能选择候选中的卡号 |
| `2acdbbc` | 本地和在线共享对话组件、字号、语音、选项、技术卡，改进检索、渲染、超时和 Pages 一致性检查 | 后续聊天样式只改 `apps/app/src/coach/Conversation.tsx` 及共用组件，保留两种模式的数据边界 |

## 3. 实现及验收要点

- `apps/app/src/app/index.tsx` 接入本地 `journal/coach.mjs` 与既有 Turn、反馈、纠正和个人模型。本地无需模型密钥。选项和自由输入均能回答追问。新对话保留历史。在线对话留在当前会话，不把本地提问历史发往服务商。语音识别取决于浏览器和权限。
- `coach/library.ts` 最多发送三张候选卡摘要。「二发出界」先澄清落点。「往上刷但刷不转」优先匹配 `sv-18`。技术卡和动作图解由本地渲染。练习有帮助不能直接作为技术原因的证明。
- `coach/api.ts` 网页 Gemini 首段等待 45 秒，之后每段新文字刷新 20 秒空闲时限。非流式生成整次 45 秒。无自动重试。实际首段耗时按 [计时方法](coach-api.md) 测，模拟测试不代表线上推理速度。
- 原始录像、逐帧分析材料、服务配置、私钥及测试账号留在服务器私有目录。保持现有 P0-3A/B/C 存储与同步语义。示范动作不能当成用户本人视频观察。后续证据接入见 [Personal Model](personal-model.md)。

## 4. 构建与网页同步

使用 Node 24、Python Playwright 和 Chromium。新工作区或锁文件变化后先执行 `npm ci`。在独立验收目录运行以下命令，避免覆盖工作中的导出文件。

```bash
npm run pages:prepare
git diff --check
git status --short
```

[公开问教练](https://www.frankgqluo.xyz/afterswing/docs/design/v3/prototype.html?coach=1) 使用 `docs/design/v3/prototype.html` 和 `notebook.js`。本次脚本版本为 `33cb93cb0b3989517e7b8fdfc0cd3348`。新版构建可能生成新版本。不要手改压缩包。先合并源码再重新构建，两份生成文件一起检查。服务器若服务 `apps/app/dist`，拉取 Git 不会刷新这个忽略目录，须重新导出并确认静态服务目录。旧 `journal/` 网页和 `sample.html` 仍是独立入口。

本轮云端已完成类型检查、154 项 Node 测试、三平台 Expo 导出及打包页浏览器验收。构建先输出至临时目录以保持预览可用。新增检查会比较 Expo 和 Pages 的脚本版本及文件内容。浏览器验证使用模拟模型，未调用真实付费 API，未使用服务器 Supabase 账号。

验收时在空白浏览器打开问教练，确认三个建议问题、同一输入框与语音按钮。输入「正手老下网怎么办？」后核对 A/B/C 选项和键盘补充。再检查技术卡、反馈、提问历史与切换模型。最后向用户报告同步前后 SHA、保留的本地改动、测试结果、网页版本和待处理冲突。无需为本次同步重新发布服务器研究素材。
