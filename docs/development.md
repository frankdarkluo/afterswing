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
| 数据和同步 | `node --test tools/sync.test.mjs core/training/*.test.ts`。参考[隔离登录测试](handoff/sync.md)。旧 `test:supabase` 操作另一套真实项目协议，不能用于日常回归。 |
| 分类与技术卡 | `node tools/taxonomy.mjs`、`node tools/wiki-build.ts`、`node tools/home-assets.mjs --check`。核对生成差异和[教学检查项](handoff/teaching.md)。 |
| 动作与媒体 | `node tools/anim3d-check.mjs --all`，再按[动作复核说明](motion/animation-system.md)检查示范侧别、关键帧与真实播放；不能只凭数值通过。 |
| 邀请制服务 | 按[服务说明](../backend/coach/README.md)单独构建回环测试包，验证换码、配额、断线和取消。不得把测试包当作公开版。 |
| 旧单用户版 | [旧版验收](legacy-mvp.md)。根目录的测试不覆盖该系统。 |

## 更新公开体验页

在独立工作目录中运行，确保 `python` 可导入 Playwright，`chromium` 在 PATH 中。

```sh
npm run pages:prepare
git status --short
python3 -m http.server 3200 --bind 127.0.0.1 --directory frontend/dist
```

1. `pages:prepare` 排除继承的私有配置，依次进行类型检查、Node 测试、三端导出、Pages 打包和 Chromium 子路径检查。只需本机导出可运行 `npm run export`，它不会更新仓库里的 Pages 文件。
2. 在新浏览器环境打开 `http://127.0.0.1:3200/docs/design/v3/prototype.html`。普通入口测试保存与刷新，`?welcome=1` 测试临时体验。检查「首页 → 随手记 → 保存 → 右上角日期」和「教练 → 问教练 → 练后感受或纠正 → 再问」。用[日历流程](../tools/review-smoke.py)检查补记、跨日同主题对照、删除和视频标记；用[首页流程](../tools/home-smoke.py)检查重点、约定日期和纠正后的回访。另测深色、长文本和左右手。
3. `docs/design/v3/prototype.html` 和 `docs/design/v3/notebook.js` 必须来自同一次构建。脚本会核对版本和字节。遇到合并冲突，先合源码再生成这两份文件，不手改压缩脚本。检查变更清单，排除本地密钥、真实笔记、原始录像、审阅件和 `frontend/dist/`。
4. 获准推送后核对远端 SHA、CI 和 Pages 状态。Pages 从 `main` 根目录发布，公开素材也要随源码提交；[导出清单](../deploy/public-files.mjs)只约束组装包和本机服务，不会为仓库文件提供访问控制。自行托管 `frontend/dist/` 的机器在拉取后需要重新构建。

> [!WARNING]
> 公开构建默认不开启云端 Qwen。网页发布不会部署模型服务或迁移数据库。浏览器用模拟上游验证交互，不代表真实模型的回答质量或延迟。Android、iOS 仍需在真机上断网记录三组、强退重开核对，并检查系统深色、大字号和语音键盘。

## 独立 Web 试用版

用 `npm run journal` 启动本机服务，访问 `http://127.0.0.1:3000/journal/`。另开终端执行 `python tools/journal-smoke.py`。如更新离线资源，同步检查 [Service Worker](../frontend/journal/sw.js) 的缓存版本与清单。首次联网缓存后可离线记训练和查卡片文字，完整动作观摩仍需静态服务。

源码及直接托管的入口是 `frontend/journal/`，旧 `/journal/` 地址只在本机服务和组装后的导出包中兼容。这个版本与 Expo 的 IndexedDB 分开，不支持账号同步或 JSON 导入。清理站点数据前先导出。可选的 DeepSeek 分类只在本次填入密钥且无法本地分类时发送提问，可能产生费用。

[文档导航](README.md) · [架构基准](architecture.md) · [CI 检查](../.github/workflows/check.yml)
