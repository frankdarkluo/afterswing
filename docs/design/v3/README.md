# 随挥笔记 · AfterSwing 设计与交互

## 当前应用

[打开随挥笔记](https://www.frankgqluo.xyz/afterswing/) · [临时体验，刷新清空](https://www.frankgqluo.xyz/afterswing/?welcome=1) · [本机构建和验收](../../development.md#更新公开体验页)

底栏只有首页、教练和我的三个图标，保留读屏名称和选中态。[页头、分组和列表行](../../../frontend/src/ui/Sections.tsx)以「我的」为参照。手机上，首页的练习和教练的开场题用留白分隔，记录和日历保留细线。明暗共用同一套[主题配色](../../../frontend/src/ui/index.tsx)和布局。

- **首页**左上角保留 `m1-en.svg` 和 `m1-zh.svg` 双行字标，和底栏首页共用透明底 `app-mark`。两处网球与桌面图标一致，深色模式提亮外环。手机上最近记录先读一行原话，日期、类型和时长放在下方。点右上角日期进日历，点「下次重点」看练习，点「… → 练习目录」查全部。
- **随手记**合并文字、听写和视频对照，保存和取消固定在顶部。手机上「更多信息」旁显示类型和时长，补记或编辑时也显示日期；放不下就换行。保存后的摘要不重复技术标签。「已保存」或「已同步」随打勾动画短暂显示，约 1.3 秒后消失。待同步、冲突和临时体验的提醒保留。
- **教练**开场题靠近输入框，题前不配图。点选只填草稿，行尾箭头变成勾；可换题，手动改字后收起。提问历史和新对话按需显示在右上角。记忆设置、输入和话筒留在底部，只滚动消息。内置练习先看口令和分解图，慢放、原因和练后感受按需打开。
- **技术卡**有动作时先看口令和观察提示，完整改法放在「练习说明」。点「动作示范」展开影片，点「镜像」直接看另一只手，点「3D」直接进对应特写。
- **我的**从个人空间开始。点头像编辑，使用指南在「关于」里。

[交互动效](../../../frontend/src/ui/Motion.tsx)：切页时底色滑到选中图标下方，按钮留在原位。换练习时新内容轻轻上移，展开「更多信息」时箭头转向。系统开启「减少动态效果」时直接切换。验收时检查连续点按、切换减动、长目标、大字号和键盘弹出后的可见范围，同时覆盖空白和已记录状态、浅深色与窄屏。

## 一个日历，四种用法（2026-12-19）

[日历](../../../frontend/src/calendar/CalendarReview.tsx)不是四个并排标签。进入时按[当前记录](../../../frontend/src/calendar/review.ts)选择 A 或 B；编辑时留在原来的视图，下一次进入再判断。C、D 是按需出现的列表行。下表保留各入口借鉴的场景。

| 入口 | 球友想知道什么 | 参考 |
| --- | --- | --- |
| A 训练月历 | 哪天练了多久？按月份和训练类型查原文。 | [Strava 训练日志](https://support.strava.com/en-us/articles/15402077-training-log) |
| B 一拍的变化 | 上次顺手和这次不顺，有哪些条件不同？选两篇，只把日期和主题带入提问草稿。 | [Day One 标签与日期筛选](https://dayoneapp.com/guides/getting-started-with-day-one/filters/) |
| C 回看这一拍 | 该看哪个瞬间？视频时间点回到笔记，手动对齐过的动作另可慢放教学示范。 | [SwingVision 按拍回放](https://swing.vision/guides/review-your-video-footage) |
| D 练习回访 | 当时约定的练法试过了吗？效果如何？不把空日期当缺练。 | [TrainingPeaks 计划与实际](https://help.trainingpeaks.com/hc/en-us/articles/204861204-Workout-Card-Overview) |

- **A → B**：同一技术至少有两个不同的训练日。正文、训练组或明确关联的练习可以归入主题；同日多篇只算一天，未来记录和视频标记文字不算。优先看近 60 天，没有可比主题时查全部。右上角日历图标随时回 A，周明细仍在月历下方。
- **C**：只统计未删的标记。示范与原片分开，标注明确左右时沿用当时的方向，否则参考持拍手。
- **D**：只在本人点过「记作下次重点」时出现。虚线圈是约定，不是出勤。感受和日期可分别修改，换重点后清空。点击教练建议直接设的重点跟随原建议的纠正与撤销，不把纠正改写成「没帮助」。

用[十篇合成笔记](../../../tools/fixtures/coach-season.json)做对照验收。原四稿只在本机 `.review/rally-20261219/` 留存，不随应用发布。另见[两个月的记忆回放](../../handoff/personal-model.md#两个月的记忆回放)。

## 技术页三种交互稿

在仓库根目录运行 `node docs/design/v3/explore/technique/build.mjs`，用浏览器打开 `.review/technique/index.html`。成品内嵌字体、成片与 3D 动作，不需要启动服务。宽屏并排看，手机顶部切换。点「换动作」选择示范，右上角可切换持拍手和明暗。练习、收藏和反馈不写进正式笔记。

从同一拍「截击放小球」开始比较：

- **动作拆解**：先看触球，拖动或选阶段，切到 3D 转一下，看持拍手怎么缓冲。
- **场边练习**：先看一句口令。搭档喂两球，一深一短，只比较第一跳。点连拍看示范，练过再说效果。
- **从问题找**：先选「落点太深」「过网太高」或「总是下网」，按需展开一条提示和相应示范。球路线条只作示意。

建议用「场边练习」作主入口，保留另两版分别服务动作细看和问题查找。三稿位于 [explore/technique](explore/technique/)，不进入应用发布包。现役技术页仍按分类和搜索进入卡片。

## 先看问教练

[打开对照体验](coach-concept.html) · [场上练](../../../index.html?welcome=1&coach=court) · [随手记](../../../index.html?welcome=1&coach=note) · [模拟断线](../../../index.html?welcome=1&coach=offline)

点发送开始，也可改写问题。手机上切换方案，宽屏可并排试。两个方案共用 [Expo 应用](../../../index.html) 的练习、反馈和技术库，只在临时笔记中演示，刷新即清空，不读取已保存的模型连接。它们不是默认反馈界面。

- **场上练**：先看一句提示和两张定格。点「试一组」进练习，再点「记录感受」。准备上场时不用先回答练得怎么样。
- **随手记**：先读要观察什么。在回答下方展开示范或感受，无需离开对话。两版都把「和我的情况不符」放在「为什么」里面，和练习效果分开。
- **模拟断线**：试问「二发总是出界」，再选落点。这里直接用本地技术库演示故障后的内容，不代表模型回复或测速。

## 历史设计稿

下表及 [spec.md](spec.md) 记录第 0 步的静态设计取舍。`sample.html` 不读取当前笔记，不能用它判断现役问教练的功能或数据边界。

### 看什么

| 内容 | 文件 |
|---|---|
| [P0-3C 交互示例](personal.html) | [我的](personal.html#mine) → [证据详情](personal.html#evidence) → [纠错确认](personal.html#correct)。示例数据仅在当前页面，点「重新体验」恢复。浅色和深色图在 `png/personal-*.png`。 |
| 设计稿总览：18 个页面，浅色和深色各一套 | `png/app-board.png` |
| [手机体验](https://www.frankgqluo.xyz/afterswing/) | Expo Web 实际记录界面，从空白笔记开始，数据只存在当前浏览器。 |
| 历史可点原型：在手机上一页一页点着看，深浅色跟随系统；点状态栏中间的小灰条可以换页面、换深浅色；字按真实大小显示，页面比浏览器可见区域高时往下滚；行尾带"›"的行点开能看到收起来的内容 | `sample.html`，手机浏览器打开 `<站点>/docs/design/v3/sample.html`（现在的站点是 `https://www.frankgqluo.xyz/afterswing`） |
| 按需生成的单页高清图（3 倍） | `png/app-<页面>.png`，深色版文件名加 `-dark` |
| 名字和图标（浅底、深底各一版） | `png/brand-board.png`，图标源文件在 `frontend/assets/icons/` |
| 小人画风：扁平卡通，以及转体对比 | `png/figures-board.png` |
| 视觉语言"残影账本"的两张样板（问教练、我的，12-09 业主定），各页都照它改过（12-09 晚又按"每块一行"减了字，字体回到改版前） | `explore/afterimage-ledger.png`、`explore/afterimage-ledger-2.png`，理念写在 `explore/afterimage-ledger.md` |
| 字体试印场：真实「问教练 / 我的档案」四列对照，保留两组定制中英字标和计分数字的原始对照；手机原型已采用 B 标题＋M1 字标和数字 | [打开比较](explore/type-lab/index.html) |
| 卡通卡片：分解图、对错对比、双反、步法、体能、战术板、心理；12-07 加了单手反拍和平击、侧旋、上旋三种发球的分解图（换掉原来的平台式发球页；发球页下面放大抛球钟面），还有上旋发球切到"动画"的样子（钟面在"镜像"下面）；浅色和深色各 12 页，同一种动作排在一起。"镜像"按钮在分解图、对错对比、步法和动画上，战术板、体能、心理没有 | `png/cards-board.png`，单页重建后在 `png/cards-card-<卡片>.png` |
| 3D 截图：难点卡和教练对话里的 3D 特写、视频分析结果里的同角度对比（12-09），截自 `viewer3d/`，怎么截写在 `spec.md` 的"文件约定" | `content/media/stills/`，浅色、深色各一张 |
| 正手上旋动画（只在本地，不进 git） | 仓库根目录 `.review/` 下的 `fh.topspin-flat-{light,dark}.gif`（正确动作）、`fh.topspin-compare-flat-{light,dark}.gif`（正确 vs 转体不足）、`fh.topspin-phases-flat-{light,dark}.png`（分解图） |

18 个页面是：today 今天、plus "＋"面板、log 随手记、keypad 输入球数、voice 说一句、calendar 日历、tech 技术、wiki 技术难点卡、coach 问教练、memory 我的档案、camera 相机、confirm 确认动作、video 分析结果、settings 设置、memory-detail 档案详情、hand 惯用手（第一次打开时问）、coach-try 教练对话（讲、试、问感受）、plan 计划详情。

技术难点卡往下滑能看到为什么、3D 特写、体感小练习、常见误区、更多练习和相关难点，所以这一张画成长图；设置、档案详情、计划详情放宽行距以后一屏放不下，也画成长图（12-10）；其余都是 390×844。我的档案每块一行，点进去看详情。

## 在手机上审难点卡

难点卡来自 `content/wiki/` 下的分类 Markdown，可以在原型里翻着审：

1. 手机打开原型，点底部"教练"，再点上面的"技术"。
2. 打开任一分类，按名字或症状筛难点。只有「存疑」的卡显示角标，具体问题写在卡片标题下。没有角标不代表已审定。单双打路线、球场热身、药球和分间重置的代表卡可逐步播放、暂停或回看，不借击球动作占位。
3. 打开难点卡，展开「参考资料」即可看到标题和作者。点标题打开原视频或文章，不另列网址。点「下一个」翻到同类下一张，返回时名单停在原来的位置。
4. 也可以直接打开某一页：`sample.html#fh` 是正手名单（`#bh`、`#sv` 同理），`sample.html#sv-06` 是某一张卡（编号见 md 文件）。这样打开的卡，左上返回先回名单，再回技术。
5. 审完把意见告诉我们：哪几张过了、存疑怎么定、哪里要改。我们改 md 文件（过了的"审核"写成"已审 日期"），再跑 `node tools/wiki-build.ts`；推送以后重新打开原型就是新内容，原型本身不用改。

全部技术的 13 栏都有可搜索的名单。已有相应素材的难点卡能播放该难点的 2D 片段、展开同源分解图或进入 3D 特写。缺封面不阻断 2D；没有匹配动作就标待补，不借别的动作占位。左上角「返回」回到原卡或原对话，右上角「完整动作」只切换播放范围。

样卡 `sample.html#fh-07`（左手闲着）在 3D 区例外：从球员左前方并排看引拍和随挥，画面保留腰线，腕上的亮点标出非持拍手。这个版本演示不接拍的收尾，不要求每次都把手收到腰旁。「播放慢动作」在卡内循环，「进入 3D 观摩」才跳转。其余卡保持原样。

[3D 查看器](viewer3d/)优先用 WebGL 2；不可用、丢失上下文或降分辨率后仍过慢时，改用 [CPU 绘制](viewer3d/software.js)同一套人物、球路和镜头，仍能拖动旋转。点「更多」可主动切换到 2D。

`content/media/flat/` 里的 2D 成片和分解图取自 `content/motion/anim3d/index.json` 中的动作，采用同一动作的正交投影、无光照平涂和细描边。打开 `viewer3d/?2d&stroke=sv.pinpoint` 可直接看分解图。历史原型 `sample.html` 通过 `app.html` 加载视频对照图，导出包的 `content/media/stills/phases/` 只保留 `fh.topspin-backswing-{light,dark}.png`。其他 3D 阶段截图仅供本机审阅。

### 手机分解图、球路与档案试样

- `viewer3d/?2d&stroke=bh.two_handed&focus=contact`：点阶段看全身，点同帧局部放大。连续动画支持 1× / 0.5×；`mode=video` 直接打开动画。原始阶段不一定是教学按钮，还原淡出不单列。
- 发球从颠球开始完整播放；3D 按钮和 2D 分解图只列该项发球的技术重点。上步式看后脚并步，发球上网看落地跟进和第一截。颠球、落地弹起、接回和普通准备只负责衔接，不单列。
- 「问教练」的难点入口指向实际技术卡。影片、阶段图与卡片封面的可用性在构建时分别核对；分解图只加载存在的教学帧。用户视频骨架不是标准示范。
- 发球有单独的「前脚承重」同帧侧面特写；发球上网在第一截后还有「短送收稳」。两种侧身正手在击球和随挥之间单列线路延伸，两种切削单列「切穿延伸」。这些教学帧取自成片的实际采样。
- 发球的球线在击球后随已走过的路径出现，保留到重播；「更多 → 看全场发球线路」可切远景。发球上网的回球与发球分别成段，不连过球不可见的间隔。
- 我的档案 → [问题关系图](issue-map/) 是 6 节点的交互讨论稿，技术卡相关项、个人推测和候选根因分开表示。无需登录，不接个人档案数据。

## 历史设计取舍（静态稿）

- **主题**：浅色用 A 球场页边（纸色底、球场绿、衬线数字），深色用原 C 方向的配色。默认跟随手机系统切换。
- **整体**：所有人用同一套简化界面，字号跟随手机系统设置。正文 16、最小 14，点击区域至少 44×44（12-07 整套缩小一档）。
- **导航**：今天 · 日历 · ＋ · 教练 · 我的。"技术"在教练页里。
- **视觉语言"残影账本"**（12-09 业主定）：每屏只有一处"实"的重点，其余用细线和留白，不用方框；数量画成点（一球或一天一个点，空心圈是计划中或没做到的），动作画成残影；只用纸、墨、球场绿和一种柠檬绿，柠檬绿只给今天和击球点的球。共用组件的用法写在 `app.html` 样式开头的注释里。
- **每块一行**（12-09 晚业主定）：每块只留一行标题加一个图，时间、地点、球数说明和第二行补充都点开才看。
- **字体**（12-09 晚业主定）：回到改版前，标题和"问教练 | 技术"栏目名用较粗的 Noto Serif SC，数字用衬线常规粗细（不用细的大数字），正文 Noto Sans SC。
- **行距**（12-10 业主定）：正文行高约 1.7，块与块之间多留空，列表每行至少 56 高；一屏放不下就往下滚。
- **镜像**（12-10 业主定）：小人、钟面和文字一起翻，"左""右"对调，钟点变成 12 − h；原型和 `cards.html` 共用 `mirror.js`。
- **小人**：扁平卡通。转体靠衣服深浅（胸口浅色）和俯视小图来表现，已和 Gemini 4 Carbon 对齐过。

## 重新生成

`png/` 保留总览板和 `personal-*.png`。单页图和对比度报告按需在本机重建，不随应用导出。重建有差异的历史单页图和报告单独保留在 [原稿存档](explore/proof-archive/) 中。`render.sh` 也会重画总览板；核对旧稿请在独立副本运行，新截图不保证与历史稿逐像素相同。

```bash
docs/design/v3/render.sh app.html brand.html figures.html cards.html           # 设计稿 → png/，同时检查对比度
export PATH=${OT_TOOLS:-../tools}/node/bin:$PATH                               # OT_TOOLS 默认是仓库旁边的 tools 目录
node tools/anim3d-check.mjs --all                                            # 检查动作、球拍和球路
node tools/anim3d-stills.cjs                                                 # 公开卡片封面和历史视频对照图；可追加动作 ID
node tools/anim3d-stills.cjs --phases fh.topspin                             # 仅输出到 .review/stills/phases/；省略 ID 则审阅全部动作
node tools/anim3d-stills.cjs --fh-07                                         # 只重建「左手闲着」样卡：同机位两帧、标出手腕的 0.5× 3D 片段
node tools/anim3d-stills.cjs --details                                       # 只生成 2D 同时刻局部图
node tools/anim3d-stills.cjs --flat                                          # 浅深两套 2D MP4 和透明 PNG；需要 ffmpeg，可追加动作 ID
node tools/figure-pose.ts                                                    # 静态小人 → content/media/figure/flat/
node tools/card-poses.ts                                                     # 卡片小人 → content/media/figure/flat/cards/（在 figure-pose 之后跑）
node tools/tactics-board.ts                                                  # 战术板 → content/media/figure/tactics/
node tools/training-films.cjs                                                # 体能卡的独立 3D 影片
node tools/wiki-build.ts                                                     # 素材就绪后重新生成卡片清单
node tools/phase-cards.ts sv.flat                                            # 分解图小人和发球钟面 → content/media/figure/flat/phases/（sv.slice、sv.kick、bh.one_handed 同样跑）
node tools/anim-gif.ts fh.topspin                                            # 动画 → .review/
node tools/anim-gif.ts fh.topspin --variant turn_short
npm test                                                                     # 动作、教学镜头和卡片数据回归
```

`render.sh` 和动画脚本默认从仓库旁边的 `tools` 目录取 Node、Chromium 和字体。放在别处时，用环境变量 `OT_TOOLS` 指定。

## 先记下、暂不处理的

- 设置里没有"长辈版"入口，不符合工信部《移动互联网应用（APP）适老化通用设计规范》，公开上架前再评估。"＋"面板原来没有关闭按钮，12-07 在最下面加了"取消"。
- 第 0 步比较过的 A、B、C 三个方向，留在提交 `9de2103` 里，可以用 `git show 9de2103:docs/design/v3/a.html` 取回。
