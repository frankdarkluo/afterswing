---
title: AfterSwing 开发与验收
aliases: [开发交接, 发布检查, MSRA 同步]
tags: [afterswing/engineering]
---

# 开发与验收

从[仓库根目录](../README.md)运行命令，使用 Node 24 和 npm。先看[架构基准](architecture.md)确定改动范围。开发和验收都使用独立的合成记录，不拿球友笔记测试。

## 开始工作

```sh
git status -sb
git rev-parse HEAD
git fetch origin main
git rev-list --left-right --count HEAD...origin/main
```

计数依次表示本地和远端独有的提交。只有在工作区干净、当前分支为 `main`、仅远端领先时，才用 `git merge --ff-only origin/main`。工作区有改动或分叉时先对照差异，必要时用新的空目录独立检出。不要覆盖动作研究、原始素材或本地配置。

首次检出或锁文件变化后执行 `npm ci`，再用 `npm start` 启动 Expo。普通开发不需要云端账号、邀请码或模型密钥。`npm run coach:local` 是另一条[本机模型](handoff/coach-api.md#一键启动)研发入口，需要本机权重和 Python 环境。

## 按改动选择检查

| 改动 | 检查 |
| --- | --- |
| 通用 | `npm run typecheck`、`npm test`、`git diff --check`；暂存后再查 `git diff --cached --check` |
| 教练与档案 | `node --test tools/coach-*.test.mjs core/memory/*.test.ts`。分别验证不授权、本机授权、当前模型授权、纠错及撤回。[记忆契约](handoff/personal-model.md) |
| 数据和同步 | `node --test tools/migrations.test.mjs tools/sync.test.mjs core/training/*.test.ts`。参考[部署与隔离登录测试](handoff/sync.md#supabase-部署)。旧 `test:supabase` 操作另一套真实项目协议，不能用于日常回归。 |
| 分类与技术卡 | `node tools/taxonomy.mjs`、`node tools/wiki-build.ts`、`node tools/home-assets.mjs --check`。核对生成差异和[教学检查项](handoff/teaching.md)。 |
| 技术卡播放器与单拍回看 | 导出后按[本机视频讲解](handoff/teaching.md#本机视频讲解)跑 `python3 tools/lesson-smoke.py`；按[复盘流程](handoff/visual-review.md)跑 `tools/pose-smoke.py` 和 `tools/visual-cycle-smoke.py`。普通版不应请求讲解，私有回环预览另测 `--local-lessons`。 |
| 动作与媒体 | `node tools/anim3d-check.mjs --all`，再按[动作复核说明](motion/animation-system.md)检查示范侧别、关键帧与真实播放；不能只凭数值通过。 |
| 邀请制服务 | 按[服务说明](../backend/coach/README.md)单独构建回环测试包，验证换码、配额、断线和取消。不得把测试包当作公开版。 |
| 旧单用户版 | [旧版验收](legacy-mvp.md)。根目录的测试不覆盖该系统。 |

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

- `--compare` 用[24 句交流](../tools/fixtures/coach-harness/dialogue.json)和[32 道回顾题](../tools/fixtures/coach-harness/recall.json)，交替先跑基础提示或技能提示，回顾另做一次倒序重编号。把两处 `--compare` 都换成 `--transfer`，用[另一组 16 题](../tools/fixtures/coach-harness/transfer.json)比较「类别加编号」和「只选编号」。每种模型、每组实验用不同的空目录。
- [出题与回放](../tools/coach-harness.mjs)保留问题和日期，不把题号、判据、参考答案或本机回复送入模型。相同请求只跑一次。换适配器时逐项原样转交 `messages`，每项返回一行 `{id, raw, ended, ms}`：请求摘要、原始回答、是否正常结束、推理毫秒数。不能修补输出。保留任务和结果文件，改动技能后不可混用旧结果。
- [CPU 入口](../backend/local/propose.py)一次接收 1–256 个不同任务，每项仅 system、user 两条消息。每条最多 16 KiB，全批最多 8 MiB。输入超过 4,096 token 或生成满 128 token 仍无结束符均不采用，不删前文、不重试。离线计时不含加载；`over45s` 按唯一任务统计，回放不模拟在线超时。
- `valid` 只说明协议通过；`correct` 是口语意图提名正确；`nominated`、`supported` 分别看提名和核验后保留的来源集合是否完全正确。无依据题须明确空选才算，提错后被拦下不算选对。另看 `withEvidence`（确有本人记录）和 `wrongSource`（保留过错来源）。最后仍需对照 `expect`、`avoid` 盲评实际回复 `text`，不能用来源命中替代答对。

### 不加载权重，分层复核

对同一份 `--score` 输出，用[片段工具](../tools/coach-fragments.mjs)按预先固定的题号组统计。第二条命令独立检验核验器：宿主照常检查日期、可见范围和菜单，只用合成题的正确来源模拟编号，不把判据或字段交给它。两条命令都不调用模型。

```sh
node tools/coach-fragments.mjs --groups "$GROUPS_FILE" "$PRIMARY_SCORE" "$TRANSFER_SCORE"
node tools/coach-fragments.mjs --gold "$HELD_OUT_CASES"
```

`GROUPS_FILE` 含 `novel_action`、`cross_day`、`complex_subject` 三个题号数组，允许重叠。新题的 `gold` 用原始记录序号 `note`（从 1 开始）和六项最小原文锚点；没有依据的项填 `null`。`restrict` 列禁止串，`compare` 标注 `same`、`changed`、`unavailable` 或 `na`。见[小样与边界](../tools/coach-fragments.test.mjs)。字段按「原记录 × 字段」计，另查每个片段的 UTF-16 起止位置。45 秒内返回、协议有效、来源正确、答复通过分别统计。

先封存题目和源码，再揭题。已有结果和复原补丁只留本机；改分流、提示或核验后重放只能算回归，不能替换[冻结成绩](handoff/personal-model.md#2026-12-22-的片段核验与基座对照)。

要单独试一轮，可把下面的例子交给 `node --input-type=module`。这里用固定的 `[1]` 模拟提名，打印出的感受与缺口不来自模型。

```js
import { createRehearsal } from './backend/local/harness.mjs'
const state = { sessions: [
  { id: 'demo', date: '2026-12-17', kind: '自练', blocks: [], text: '我在小场试了刹车灯，感觉脚下更舒服。' },
] }
const coach = createRehearsal({
  read: () => state,
  complete: async ({ id }) => ({ id, raw: '[1]', ended: true }),
})
const turn = { source: 'synthetic', mode: 'locate', today: '2026-12-21', question: '「刹车灯」有记命中率吗？' }
console.log((await coach.ask(turn)).text)
```

只需替换 `complete({id, messages}, signal)` 就能换一个已批准的推理适配器。`coach.prompt(turn)` 只组装任务；`coach.ask(turn, {signal})` 至多调用一次，默认等待 45 秒。`read()` 未获准时返回 `undefined`，否则返回本账号同一份不可变快照；换人、改删、撤权、换日都要换快照。一个会话复用同一宿主。摘要用于匹配任务，不验证内容真假，`source: 'synthetic'` 也不能把真实数据变成合成数据。

## 更新公开体验页

在独立工作目录中运行，确保 `python` 可导入 Playwright，`chromium` 在 PATH 中。

```sh
npm run pages:prepare
git status --short
python3 -m http.server 3200 --bind 127.0.0.1 --directory frontend/dist
```

1. `pages:prepare` 排除继承的私有配置，依次进行类型检查、Node 测试、三端导出、Pages 打包和 Chromium 子路径检查。只需本机导出可运行 `npm run export`，它不会更新仓库里的 Pages 文件。
2. 在新浏览器环境打开 `http://127.0.0.1:3200/`，记一笔，再打开同站的 `/docs/design/v3/prototype.html` 核对跳转与记录。普通入口测试保存与刷新，`?welcome=1` 测试临时体验。检查「首页 → 随手记 → 保存 → 右上角日期」和「教练 → 问教练 → 练后感受或纠正 → 再问」。用[日历流程](../tools/review-smoke.py)检查补记、跨日同主题对照、删除和视频标记；用[首页流程](../tools/home-smoke.py)检查重点、约定日期和纠正后的回访。另测深色、长文本和左右手。
3. 仓库根 `index.html` 和 `docs/design/v3/notebook.js` 必须来自同一次构建。`prototype.html` 只做旧书签跳转，不再生成；`frontend/dist/index.html` 仍是 Expo 自己的入口。[子路径检查](../deploy/pages-smoke.py)会核对版本、字节、`/afterswing/`、旧书签和分享地址。遇到合并冲突，先合源码再重新生成这两份文件，不手改压缩脚本。检查变更清单，排除本地密钥、真实笔记、原始录像、审阅件和 `frontend/dist/`。
4. 获准推送后核对远端 SHA，在同一提交下分别检查 `AfterSwing / check`、Pages 部署和 [Supabase Preview](handoff/sync.md#supabase-部署)。后者由 GitHub App 报告，只看 Actions 会漏掉它。Pages 从 `main` 根目录发布，公开素材也要随源码提交；[导出清单](../deploy/public-files.mjs)只约束组装包和本机服务，不会为仓库文件提供访问控制。自行托管 `frontend/dist/` 的机器在拉取后需要重新构建。

> [!WARNING]
> 公开构建默认不开启云端 Qwen。Pages 本身不部署模型服务或迁移数据库，但同一次 `main` 推送可独立触发 Supabase 生产部署。浏览器用模拟上游验证交互，不代表真实模型的回答质量或延迟。Android、iOS 仍需在真机上断网记录三组、强退重开核对，并检查系统深色、大字号和语音键盘。

## 独立 Web 试用版

用 `npm run journal` 启动本机服务，访问 `http://127.0.0.1:3000/journal/`。另开终端执行 `python tools/journal-smoke.py`。如更新离线资源，同步检查 [Service Worker](../frontend/journal/sw.js) 的缓存版本与清单。首次联网缓存后可离线记训练和查卡片文字，完整动作观摩仍需静态服务。

源码及直接托管的入口是 `frontend/journal/`，旧 `/journal/` 地址只在本机服务和组装后的导出包中兼容。这个版本与 Expo 的 IndexedDB 分开，不支持账号同步或 JSON 导入。清理站点数据前先导出。可选的 DeepSeek 分类只在本次填入密钥且无法本地分类时发送提问，可能产生费用。

[文档导航](README.md) · [架构基准](architecture.md) · [CI 检查](../.github/workflows/check.yml)
