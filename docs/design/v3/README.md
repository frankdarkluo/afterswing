---
title: AfterSwing 界面与设计稿索引
aliases: [随挥笔记 · AfterSwing 设计与交互]
tags: [afterswing/design]
---

# 现役界面与历史稿

[正式入口与临时试用](../../../README.md) · 当前改动按[界面十条](../ui-checklist.md)逐页验收。球友流程看[产品说明](../../product-guide.md)，开发、内测和公开版的区别看[构建与验收](../../development.md)。以下试样不代表线上功能。

## 当前应用

- [首页、教练、我的](../../../frontend/app/index.tsx)共用[页头与列表](../../../frontend/src/ui/Sections.tsx)、[主题与控件](../../../frontend/src/ui/index.tsx)和[动效](../../../frontend/src/ui/Motion.tsx)。深浅色布局一致；底栏保留读屏名称和选中态，开启减少动态效果后直接切换。
- **安排训练**：「教练 → 安排训练」或技术卡「练这一项」进入[初稿](../../../frontend/src/coach/PlanHandoff.tsx)。初稿主按钮是「开始练习」，下一页才是「保存计划」。保存自动进入「我的计划」，不写实绩。练完点「记录训练」，已有实绩则点「再练一次」。[分享和回填](../../handoff/plan-exchange.md)另走「分享给 AI → 预览」。
- **我的**：[常规页面](../../../frontend/src/profile/PersonalCenter.tsx)直达「教练设置」和「存储」。允许邀请且未连接云端 Qwen 时才显示「输入邀请码」。常规 HTTPS 网页可「复制球友体验链接」，临时体验和本机教练启动器不显示。外部训练记录数量在「存储」。
- **录像回看**：示范和本机录像不是同一种证据。切镜像、机位、查看示范和返回后，仍能定位到原拍。授权、保留和删除按[复盘规则](../../handoff/visual-review.md)分别处理。

## 日历为什么按条件显示

[日历](../../../frontend/src/calendar/CalendarReview.tsx)不是四个并排标签。进入时按[当前记录](../../../frontend/src/calendar/review.ts)选择 A 或 B；编辑时留在原来的视图，下一次进入再判断。C、D 是按需出现的列表行。下表保留各入口借鉴的场景。

| 入口 | 球友想知道什么 | 参考 |
| --- | --- | --- |
| A 训练月历 | 哪天练了多久？按月份和训练类型查原文。 | [Strava 训练日志](https://support.strava.com/en-us/articles/15402077-training-log) |
| B 一拍的变化 | 上次顺手和这次不顺，有哪些条件不同？选两篇，只把日期和主题带入提问草稿。 | [Day One 标签与日期筛选](https://dayoneapp.com/guides/getting-started-with-day-one/filters/) |
| C 回看这一拍 | 该看哪个瞬间？视频时间点回到笔记，手动对齐过的动作另可慢放教学示范。 | [SwingVision 按拍回放](https://swing.vision/guides/review-your-video-footage) |
| D 练习回访 | 当时约定的练法试过了吗？效果如何？不把空日期当缺练。 | [TrainingPeaks 计划与实际](https://help.trainingpeaks.com/hc/en-us/articles/204861204-Workout-Card-Overview) |

- **A → B**：同一技术至少有两个不同的训练日。正文、训练组或明确关联的练习可以归入主题；同日多篇只算一天，未来记录和视频标记文字不算。优先看近 60 天，没有可比主题时查全部。右上角日历图标随时回 A，月历和前后对照都可直达「每周练习」。
- **C**：只统计未删的标记。示范与原片分开，标注明确左右时沿用当时的方向，否则参考持拍手。
- **D**：只在本人点过「记作下次重点」时出现。虚线圈是约定，不是出勤。感受和日期可分别修改，换重点后清空。点击教练建议直接设的重点跟随原建议的纠正与撤销，不把纠正改写成「没帮助」。

用[十篇合成笔记](../../../tools/fixtures/coach-season.json)做对照验收。原四稿只在本机 `.review/rally-20261219/` 留存，不随应用发布。另见[两个月的记忆回放](../../handoff/personal-model.md#两个月的记忆回放)。

## 运行资源与依赖

| 文件 | 用途 |
| --- | --- |
| `notebook.js`、`prototype.html` | 前者与根 `index.html` 同次生成；后者兼容旧书签。历史原型另在 [sample.html](sample.html)。 |
| [viewer3d](viewer3d/)、[flat-player.js](flat-player.js) | 正式示范播放器。WebGL 不可用或持续过慢时[改用 CPU](viewer3d/software.js)，仍可拖动；「更多」可切 2D。保留 [Three.js 许可](viewer3d/vendor/LICENSE)。 |
| [app.html](app.html)、[cards.html](cards.html)、[mirror.js](mirror.js) | 旧稿和卡片工具仍使用；[首页资源生成器](../../../tools/home-assets.mjs)读取 `app.html`。 |
| [字体试印](explore/type-lab/README.md) | `chalk.svg` 是现用字标的[来源](../../../frontend/assets/type/README.md)，保留原稿和字体许可。 |

改路径先查[公开文件清单](../../../deploy/public-files.mjs)、[独立内测包](../../../deploy/prepare-beta.mjs)和[子路径检查](../../../deploy/pages-smoke.py)。`png/`、`explore/` 不进组装包，不代表仓库根发布时不可访问。

## 对照体验与历史试样

- [问教练](coach-concept.html)：[场上练](../../../index.html?welcome=1&coach=court)、[随手记](../../../index.html?welcome=1&coach=note)、[模拟断线](../../../index.html?welcome=1&coach=offline)只用临时笔记，刷新清空，不加载已保存的连接。
- [技术页三稿](explore/technique/)：从仓库根运行 `node docs/design/v3/explore/technique/build.mjs`，本机打开 `.review/technique/index.html`，对比「动作拆解」「场边练习」「从问题找」。不写真实笔记。
- [档案与纠错](personal.html)和[问题关系图](issue-map/README.md)用示例数据。实线不是因果，主动标记的候选也不是诊断。
- [第 0 步设计摘要](spec.md)包括残影、字号与对比度、截图、发球钟面和配色。当时的五项底栏、示例数据与逐页文案不作当前验收依据。

### 复核旧卡片

可从 [正手名单](sample.html#fh)、[发球样卡](sample.html#sv-06)进入，看分类、筛选、来源和返回位置。「存疑」才显示角标，没角标不代表已审定。缺封面不阻断 2D，无匹配动作不借别的示范。意见回填到[卡片 Markdown](../../../content/wiki/README.md)，获得审核确认后再改审核状态并运行 `node tools/wiki-build.ts`。

样卡 `sample.html#fh-07`（左手闲着）在 3D 区例外：从球员左前方并排看引拍和随挥，画面保留腰线，腕上的亮点标出非持拍手。这个版本演示不接拍的收尾，不要求每次都把手收到腰旁。「播放慢动作」在卡内循环，「进入 3D 观摩」才跳转。其余卡保持原样。

`content/media/flat/` 里的 2D 成片和分解图取自 `content/motion/anim3d/index.json` 中的动作，采用同一动作的正交投影、无光照平涂和细描边。打开 `viewer3d/?2d&stroke=sv.pinpoint` 可直接看分解图。历史原型 `sample.html` 通过 `app.html` 加载视频对照图，导出包的 `content/media/stills/phases/` 只保留 `fh.topspin-backswing-{light,dark}.png`。其他 3D 阶段截图仅供本机审阅。

## 重建设计稿

只在独立副本运行 `docs/design/v3/render.sh app.html brand.html figures.html cards.html`。默认从仓库旁的 `tools` 取 Node、Chromium 和字体，可用 `OT_TOOLS` 指定位置。命令会重画 `png/` 总览板。该目录还保留 `personal-*.png`；[差异原稿](explore/proof-archive/)不能用新截图直接替换。

动作生成与回归见[动作系统](../../motion/animation-system.md#审阅与生成)，教学卡和私人讲解另见[制作说明](../../handoff/teaching.md)。完整旧试样说明和当时各脚本参数可查 `git show e850652:docs/design/v3/README.md`；A、B、C 方向存于 `9de2103`。
