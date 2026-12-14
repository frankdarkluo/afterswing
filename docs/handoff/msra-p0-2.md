# 随挥笔记 · MSRA 接续任务

> 2026-12-14 更新：P0-2 已完成。接手请先看 [P0-3A 同步交接](sync.md)，本页仅保留历史验收清单和同步分支的处理方式。

2026-12-13 · 给 MSRA 上的 Claude Code · 仓库 `frankdarkluo/afterswing`

**先安全同步最新 main，补齐 MSRA 上尚未完成的 legacy 回归，然后继续 P0-2 最小 Personal Model。** 已完成的工作沿用验收结果。先读本文件和仓库现有改动，再从尚未通过的第一项开始。若同步后有更新的用户指令或实现，以新指令和当前代码为准。

## 1. 先判定本机进度

在已有仓库根目录执行。核对 origin 指向上述仓库，SSH 和 HTTPS 均可。报告时隐去凭据。

```sh
git remote get-url origin
git status --short --branch
git rev-parse HEAD
git fetch origin main
git rev-parse origin/main
git rev-list --left-right --count HEAD...origin/main
git log -5 --oneline origin/main
```

任一步失败先定位原因，尤其不要把旧的远端引用当作最新版本。`git rev-list` 的计数先是本地独有提交数，再是远端独有提交数。

| 当前状态 | 操作 |
|---|---|
| 干净的 main，计数为 0 和 0 | 已同步，直接查验收记录。 |
| 干净的 main，仅远端领先 | 先看 `git diff --stat HEAD..origin/main`，再运行 `git pull --ff-only origin main`。 |
| 本地领先，已包含 origin/main | 读 `git log --oneline origin/main..HEAD` 和本地差异，保留已做的 P0-2，接着补缺口。 |
| 有未提交改动、分支分叉、其他分支或游离 HEAD | 查看 `git diff`、`git diff --cached` 和未跟踪文件。保留原工作区。如需独立验证远端，用 `git worktree add --detach <新的空目录> origin/main`。先对比两边进展，冲突未明确时只在独立目录验证，不覆盖、自动暂存或强推本机工作。 |

同步后执行 `git merge-base --is-ancestor e253058 HEAD`，成功表示包含这次体验版。若不包含，检查是否有等效合并或历史变化。**不要回退到 e253058**。重新读当前分支的本文件、[产品约定](../product-vision.md) 和 [界面定稿](../design/v3/spec.md)。旧版 [step-1](step-1.md) 的真机、账号与同步计划留作后续。

## 2. 哪些验收已经完成

| 环境 | 结果与边界 |
|---|---|
| MSRA，用户提供的验收记录 | Expo P0-1 已通过。新建、三类练习组累计、非法数量拦截、复制、重开恢复、今天摘要、基于记录提问、负反馈后延续上下文、删除和统计更新均正常。Chromium 未见 JS 运行时错误。类型检查、74/74 测试、三端导出通过。当时在 main，验收未改文件。未提供当时的 SHA。 |
| 云端，核心提交 [e253058](https://github.com/frankdarkluo/afterswing/commit/e253058) | 两套 Chromium smoke、类型检查和 74/74 测试通过。[CI](https://github.com/frankdarkluo/afterswing/actions/runs/49105336110) 与 [Pages 发布](https://github.com/frankdarkluo/afterswing/actions/runs/49105335024) 成功。iOS、Android 已导出，尚无真机安装验收。语音测试使用模拟识别结果。 |
| MSRA，legacy journal | 上次交接时待测。先查看本机最近执行记录。相同代码已经通过就继续 P0-2，否则按下方复测。 |

在仓库根目录使用 Node 24、Python Playwright 和可执行的 `chromium`。依赖缺失或锁文件变更时运行 `npm ci`。先确认端口对应当前检出目录，不能复用旧构建判定通过。

- **旧入口**　在终端 A 运行 `npm run journal`，终端 B 运行 `python scripts/journal-smoke.py`。默认访问 `127.0.0.1:3000/journal/`。覆盖离线保存与刷新、搜索纠正、动作观摩、教练反馈及复测、安静记录、视频备注、档案、导出和清空。脚本使用隔离浏览器，勿在本人数据上手动清空。
- **Expo 增量回归**　拉取后若 Expo、共享教练逻辑、依赖或测试发生变化，用 `npm run export` 重新构建。终端 A 运行 `python -m http.server 3100 --bind 127.0.0.1 --directory apps/app/dist`，终端 B 运行 `python scripts/expo-smoke.py`。旧测试找不到首页按钮时先核对版本，当前空白首页是“写第一篇网球笔记”。端口不同时可给 Expo 脚本传完整本地 URL。
- 记录实际 SHA、环境、命令和结果。环境缺依赖时区分“未跑”和“失败”，继续独立可做的模型测试。新发现的 legacy 问题单列，不撤销已有的 Expo 验收。

## 3. P0-2 只做一个能验证的闭环

**下次用户问同一问题时，能说清上次试了什么、结果怎样，以及这次为什么保留或更换一个主建议。** 用户只想记一笔时安静保存。

| 现有入口 | 下一步 |
|---|---|
| `apps/app/src/data/types.ts`、`packages/core/src/training.ts` | 沿用 Training、Profile、Turn 和旧数据。补齐有来源的个人事实、当前目标、训练条件、是否有真人教练及其当前要求。未知可留空，用户可以纠正。 |
| `journal/coach.mjs` 的 `capture`、`quiet`、`advise`、`applyFeedback`、`compare` | 两端共用。已有主题接续、换练习、否定猜想和部分复测。优先复用。把候选问题、最近建议、实际执行和结果连起来。建议保留当时的练习、口令、条件、检查标准和依据记录 ID。 |
| `apps/app/src/app/index.tsx`、`Editor.tsx` | 让用户能从上次建议记下是否练过、完成情况和主观反馈，有次数再填。关联具体建议 ID。可查看依据、纠正和撤销。保留首页、底部导航、视频标记和“问教练 / 技术”。 |
| `apps/app/src/data/store.web.ts`、`store.ts`、`packages/core/src/local.ts` | 先从本地历史推导可重建的个人状态，继续使用现有存储。旧记录缺字段也能读。原生写入保持记录与待发变更在同一事务。 |

**先写一个会失败的跨次测试，再补模型和界面。** 推荐先贯通“正手老下网”一条路径。

1. 用户记下“快速对拉时正手下网”，目标是减少下网。若用户说“教练要求先练提前转肩”，保存原话及来源，后续建议尊重这条要求。未确认的技术原因保留为可否定的猜想。
2. 用户提问，只给一项能执行、有检查标准的练习。保存建议后重启，仍能找到上次给出的口令。未练、练过但不确定、没帮助、猜想不对分别处理。不能把看过建议计作完成。
3. 用户反馈“练过，没帮助”，次日再问时换一个符合条件的练习，说明依据。若反馈“有帮助”，相同条件下可优先复试。不同主题不串用结论；无合适选项时停止硬推。没有同条件实测就不报告提升幅度。
4. 更正真人教练要求、撤销反馈或删除来源后，重新计算受影响的判断。验证重启和重复提交不重复计数。确认“只想记比赛”不会引发指导。

**实现时注意**　现有 `compare` 以 `e.id < event.id` 寻找更早记录。Expo 用随机 UUID，不能据此判定先后。Web 按更新时间读取，SQLite 写回也可能改变顺序。区分建议发生时间、实际练习时间和编辑时间，测试旧建议晚补反馈。同样要核对 `advise` 返回的 `evidence`、`feedback` 等字段与 Expo `Turn` 类型的差异。参考旧端的 `hits` 和 `measured`，不要把主观“有帮助”直接当作技术原因已证实。

暂缓全面画像、云端账号与同步、图数据库、模型训练、自动视频诊断和首页重做。保留 V3 纸色、球场绿、M1、得意黑、残影与点阵。首次使用不强制填档案，不预填示例成绩。

## 4. 完成标准与发布边界

- 运行 `npm run typecheck`、`npm test`、`npm run export` 和两套 smoke。74 项是旧基线，新增测试单独列出。交回改动清单、测试 SHA、前后两次建议及其依据、未验证项和下一步。
- Expo Web 用 `afterswing-expo`，旧 journal 用 `afterswing-journal`，原生用 SQLite。三者独立。正式持久化测试用普通地址。`?welcome=1` 只在内存里体验，刷新清空。
- [朋友体验地址](https://www.frankgqluo.xyz/afterswing/docs/design/v3/prototype.html) 由 main 根目录的 GitHub Pages 提供。旧演示保存在 `docs/design/v3/sample.html`。仅在需要更新公开体验时，导出成功后运行 `node scripts/package-pages.mjs`，核对生成的 `prototype.html` 与 `notebook.js`，两者一起发布。只改源码或运行 export 不会刷新这份公开页面。不要手改压缩脚本。
