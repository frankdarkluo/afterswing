---
title: AfterSwing 开发与验收
aliases: [开发交接, 发布检查, MSRA 同步]
tags: [afterswing/engineering]
---

# 开发与验收

仓库根目录使用 Node 24 和 npm。改动范围见[架构基准](architecture.md)。用合成记录和独立浏览器配置，勿使用真实球记、私人录像或生产账号。

## 开始工作

先看 `git status -sb` 和 `git rev-parse HEAD`。需同步时运行 `git fetch origin main`、`git rev-list --left-right --count HEAD...origin/main`，数字依次为本地、远端独有提交。仅在工作区干净、当前为 `main` 且只有远端领先时，才用 `git merge --ff-only origin/main`。有改动或分叉先核对，必要时单独检出，勿覆盖研究、素材或配置。

首次检出或锁文件变化后运行 `npm ci`，日常开发用 `npm start`，无需云端账号或密钥。[本机 Qwen](handoff/coach-api.md#一键启动)另需权重和 Python 环境。

## 本机导出

在不含私有配置的独立副本与干净终端执行。导出会重建 `frontend/dist`，不更新仓库根的 Pages 入口。构建优先复用已校验的姿态模型，缺失时下载[固定版本](handoff/visual-review.md#发布和未验证项)。

```sh
EXPO_NO_DOTENV=1 EXPO_NO_TELEMETRY=1 CI=1 npm run export
python3 -m http.server 3200 --bind 127.0.0.1 --directory frontend/dist
```

新浏览器配置打开 `http://127.0.0.1:3200/`。只托管本次导出目录，不双击入口或托管仓库。浏览器脚本另开终端，需 Python Playwright 与 Chromium。用普通入口验证重开持久化；`?welcome=1` 刷新清空，不能验留图、发送和持久化。

## 按改动选择检查

通用检查：`npm run typecheck`、`npm test`、`git diff --check`。有暂存内容再查 `git diff --cached --check`。另按范围补测：

| 改动 | 最少补测 |
| --- | --- |
| 界面和文案 | [逐页验收](design/ui-checklist.md#逐页验收)，含窄屏、弹窗、子页、深浅色、键盘和读屏。 |
| 教练与档案 | `node --test tools/coach-*.test.mjs core/memory/*.test.ts`；分别验证无授权、本机和当前模型授权、纠正与撤回。[记忆规则](handoff/personal-model.md) |
| 实发进界率、混合练习 | `node --test tools/coach-activity.test.mjs tools/training-backup.test.mjs core/coaching/planPack.test.ts core/training/training.test.ts`，再跑[本机训练回归](#本机训练回归)。 |
| 安排训练与分享 | [训练包回归](handoff/plan-exchange.md#复现)：保存不算练过，训练与关联不重复，核对逐项授权、撤权、无编号草稿、逐条采纳和选图。 |
| 数据与同步 | `node --test tools/migrations.test.mjs tools/sync.test.mjs core/training/*.test.ts`；[部署与隔离登录](handoff/sync.md#supabase-部署)。 |
| 分类与技术卡 | `node tools/taxonomy.mjs`、`node tools/wiki-build.ts`、`node tools/home-assets.mjs --check`。核对生成差异和[教学检查项](handoff/teaching.md)。 |
| 播放器与复盘 | 按[视频讲解](handoff/teaching.md#本机视频讲解)独立测普通版和私有回环预览，再测[同片多拍、停用、删除与跨日引用](handoff/visual-review.md#自动复现跨日和多拍演示)。普通版不请求私人讲解。 |
| 动作与媒体 | `node tools/anim3d-check.mjs --all`，再按[动作复核方法](motion/animation-system.md)验侧别、关键帧和真实播放。 |
| 旧单用户版 | 按[旧版维护](../tools/legacy/README.md)单独检查，根测试不覆盖。 |

## 本机训练回归

保留[本机导出](#本机导出)的服务，另开终端。最后一项需 FFmpeg（含 libx264）和[固定公开样图](handoff/visual-review.md#自动复现跨日和多拍演示)。不调用真实模型。

```sh
url=http://127.0.0.1:3200/
python3 -B tools/serve-rates-smoke.py "$url"    # 实发分母、混合情境、解除关联与多重点选材
python3 -B tools/coach-settings-smoke.py "$url" # 本机查数不发送，下一问也不带查数内容
python3 -B tools/lesson-plan-smoke.py "$url"    # 技术卡选情境、看初稿、返回原卡
python3 -B tools/plan-log-smoke.py "$url"       # 多项录入、原样重存、看依据和换练法
```

二发 7/10，同周同情境另记 0/5，周合计 7/15。混合练习 85 球，比赛 30 球、对拉 55 球。解除关联、备份恢复后核对：比赛包只有一次 7/10，自练包没有这组样本。

## 独立内测

单独验证这份包，不用公开页或 `frontend/dist` 代替。把示例域名换成获准的 HTTPS 来源，不带路径。默认不加 `--coach` 或 `--sync`，只生成文件，不发布、不调用模型。

首轮只用内置教练。先验两种手机断网重开，再请 5 位成年球友各试两次：第一次能否在 30 秒内记完，第二次能否找回上次的球记、说清这组为什么这样练。只收耗时和卡住的步骤，不索取原片、球记或密钥。

```sh
# 终端一：只在回环地址托管本次输出
(
  set -eu
  umask 077
  mkdir -p .review
  run=$(mktemp -d "$PWD/.review/tryout-XXXXXXXX")
  node --test tools/prepare-beta.test.mjs
  node deploy/prepare-beta.mjs --site https://test.example.com --out "$run/www/afterswing"
  python3 -m http.server 3201 --bind 127.0.0.1 --directory "$run/www"
)
```

```sh
# 终端二：从仓库根检查同一个子路径
base=http://127.0.0.1:3201/afterswing/
skill=core/coaching/skills/afterswing-plan/SKILL.md
curl -fsS "$base$skill" | cmp - "$skill"
python3 -B tools/plan-exchange-smoke.py "$base"
```

- [独立包清单](../deploy/prepare-beta.mjs)在 `core/` 中只带[公开 Skill](../core/coaching/skills/afterswing-plan/SKILL.md)。[打包测试](../tools/prepare-beta.test.mjs)检查内容及文件数；`cmp` 检查实际下载未被首页替代。
- **手工核对**：同一地址点「教练 → 安排训练 → 分享给 AI → 预览 → 查看原文 → 单独下载 Skill」，核对文件名和内容。此操作不能创建或替换待回填凭据。点「修改」，再返回初稿，试「开始练习 → 保存计划」；应自动到「我的计划」，没有实绩或输入框。点「记录训练」才打开表单。再核对 3D 返回和许可。
- 获准后只托管这份 `www`，不公开仓库或 `.review`。在独立 HTTPS 来源核对「我的 → 关于」版本，再测[手机安装、断网重开](handoff/mobile-acceptance.md)与「我的 → 复制球友体验链接」。真实邮箱同步须用隔离项目；[邀请制服务](../backend/coach/README.md#无费用联调与实测)另验换码、配额、断线和取消。模拟上游包不发布，真实调用另核授权和预算。

## 更新公开体验页

在独立工作目录运行 `npm run pages:prepare`，再看 `git status --short`。需 `python` 可导入 Playwright，`chromium` 在 PATH。脚本排除继承的私有配置，依次跑类型、Node 测试、三端导出、Pages 打包和 Chromium [子路径检查](../deploy/pages-smoke.py)，**不发布**。

1. `index.html` 与 `docs/design/v3/notebook.js` 必须同次生成，核对 `manifest.webmanifest`、`sw.js`、图标和[七项姿态资源](handoff/visual-review.md#发布和未验证项)。`prototype.html` 只跳转。冲突先合源码再生成，不手改压缩脚本。排除密钥、真实笔记、原片、审阅件和 `frontend/dist/`。
2. 按[本机导出](#本机导出)的回环命令启动服务，不重复导出。测普通保存、刷新、旧书签和临时入口；走[首页与重点](../tools/home-smoke.py)、[日历与对照](../tools/review-smoke.py)、问教练、反馈或纠正后再问，再测深色、长文和左右手。
3. Pages 从 `main` 根目录发布至 `/afterswing/`。[公开清单](../deploy/public-files.mjs)只约束组装包与本机服务，不能给仓库文件保密。自行托管 `frontend/dist/` 须拉取后重新构建。

> [!WARNING]
> 默认公开构建不开云端 Qwen。推送 `main` 可能同时触发独立的 Supabase 生产部署。先确认范围；获准推送后，对同一远端 SHA 分别核对 `AfterSwing / check`、Pages 和 [Supabase Preview](handoff/sync.md#supabase-部署)，不能只看 Actions。模拟响应不代表实测延迟或质量；Android、iOS 仍需断网记三组、强退重开，并验深色、大字号和语音键盘。

## 独立 Web 试用版

`npm run journal` 后打开 `http://127.0.0.1:3000/journal/`，另跑 `python tools/journal-smoke.py`。源码与直接托管入口是 `frontend/journal/`；`/journal/` 只在本机服务和组装包兼容。与 Expo 存储分开，不支持同步或 JSON 导入，清理前先导出。

改离线资源同时检查[缓存版本与清单](../frontend/journal/sw.js)。首次缓存后可离线记球和查卡片文字，完整观摩仍需静态服务。只有本次填密钥且本地无法分类时，才可能发送提问给 DeepSeek 并计费。

## 离线检验语义候选

这是[单模型实验](handoff/personal-model.md#模型提名与程序核验)，不是 App 的连接选项。只用仓库里的合成题。常规回归 `node --test tools/coach-harness*.test.mjs tools/coach-propose.test.mjs` 不加载权重。实测需本机已有的 Qwen 权重目录 `MODEL_DIR` 和装有 PyTorch、Transformers、safetensors 的 Python 环境，不需要连接密钥或 HTTP 服务。

```sh
umask 077
RUN=$(mktemp -d)
node tools/coach-harness.mjs --compare > "$RUN/tasks.json"
python3 -IBu backend/local/propose.py "$MODEL_DIR" --threads 12 --pack-fp16 \
  < "$RUN/tasks.json" > "$RUN/results.jsonl"
node tools/coach-harness.mjs --compare --score "$RUN/results.jsonl" > "$RUN/score.json"
```

- `--compare` 交替验证基础与技能提示，含[24 句交流](../tools/fixtures/coach-harness/dialogue.json)和[32 道回顾](../tools/fixtures/coach-harness/recall.json)（另测倒序重编号）。两处均改 `--transfer` 可用[16 道迁移题](../tools/fixtures/coach-harness/transfer.json)比较「类别加编号」与「只选编号」。每轮用独立空目录。
- [出题器](../tools/coach-harness.mjs)不发送题号、判据、参考答案或本机回复。每个唯一请求只跑一次，不修补、不重试。[CPU 入口](../backend/local/propose.py)只接收 system 和 user，批次 1–256 项，每条 16 KiB、总计 8 MiB 以内。超过 4,096 输入 token 或生成 128 token 无结束符即拒绝。计时不含加载，`over45s` 按唯一任务计。
- `valid` 是协议通过，`correct` 是意图正确；`nominated` 和 `supported` 分别核对提名与验证后的来源。无依据须空选，提错被拦不算选对。另看 `withEvidence` 和 `wrongSource`；按 `expect`、`avoid` 盲评回复，命中来源不能代替答对。

### 不加载权重，分层复核

对同一份 `--score` 输出，用[片段工具](../tools/coach-fragments.mjs)按预定题号组统计。第二条用正确来源模拟编号，宿主仍检查日期、可见范围和菜单，不接收判据。两条均不调用模型。

```sh
node tools/coach-fragments.mjs --groups "$GROUPS_FILE" "$PRIMARY_SCORE" "$TRANSFER_SCORE"
node tools/coach-fragments.mjs --gold "$HELD_OUT_CASES"
```

`GROUPS_FILE` 含 `novel_action`、`cross_day`、`complex_subject` 三个题号数组，允许重叠。新题的 `gold` 用原始记录序号 `note`（从 1 开始）和六项最小原文锚点；没有依据的项填 `null`。`restrict` 列禁止串，`compare` 标注 `same`、`changed`、`unavailable` 或 `na`。见[小样与边界](../tools/coach-fragments.test.mjs)。字段按「原记录 × 字段」计，另查每个片段的 UTF-16 起止位置。45 秒内返回、协议有效、来源正确、答复通过分别统计。

先封存题目和源码，再揭题。已有结果和复原补丁只留本机；改分流、提示或核验后重放只能算回归，不能替换[冻结成绩](handoff/personal-model.md#2026-12-22-的片段核验与基座对照)。

[单轮合成示例](../tools/coach-harness.test.mjs)使用[本机宿主](../backend/local/harness.mjs)。只用获准适配器，原样传 `messages`，逐项回 `{id, raw, ended, ms}`。每轮至多一次，默认 45 秒。未授权不读；换人、改删、撤权或换日要换快照。`source: 'synthetic'` 不能改变真实数据的性质。旧版完整适配示例见 `git show e850652:docs/development.md`。

[文档导航](README.md) · [架构基准](architecture.md) · [CI 检查](../.github/workflows/check.yml)
