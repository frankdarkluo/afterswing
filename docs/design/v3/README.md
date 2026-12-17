# 随挥笔记 · AfterSwing 设计与交互

## 先看问教练

[打开对照体验](coach-concept.html) · [场上练](prototype.html?welcome=1&coach=court) · [随手记](prototype.html?welcome=1&coach=note) · [模拟断线](prototype.html?welcome=1&coach=offline)

点发送开始，也可改写问题。手机上切换方案，宽屏可并排试。两个方案共用 [Expo 应用](prototype.html) 的练习、反馈和技术库，只在临时笔记中演示，刷新即清空，不读取已保存的模型连接。它们不是默认反馈界面。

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
| [手机体验](prototype.html) | Expo Web 实际记录界面，从空白笔记开始，数据只存在当前浏览器。 |
| 历史可点原型：在手机上一页一页点着看，深浅色跟随系统；点状态栏中间的小灰条可以换页面、换深浅色；字按真实大小显示，页面比浏览器可见区域高时往下滚；行尾带"›"的行点开能看到收起来的内容 | `sample.html`，手机浏览器打开 `<站点>/docs/design/v3/sample.html`（现在的站点是 `https://www.frankgqluo.xyz/afterswing`） |
| 单页高清图（3 倍） | `png/app-<页面>.png`，深色版文件名加 `-dark` |
| 名字和图标（浅底、深底各一版） | `png/brand-board.png`，图标源文件在 `icons/` |
| 小人画风：扁平卡通，以及转体对比 | `png/figures-board.png` |
| 视觉语言"残影账本"的两张样板（问教练、我的，12-09 业主定），各页都照它改过（12-09 晚又按"每块一行"减了字，字体回到改版前） | `explore/afterimage-ledger.png`、`explore/afterimage-ledger-2.png`，理念写在 `explore/afterimage-ledger.md` |
| 字体试印场：真实「问教练 / 我的档案」四列对照，保留两组定制中英字标和计分数字的原始对照；手机原型已采用 B 标题＋M1 字标和数字 | [打开比较](explore/type-lab/index.html) |
| 卡通卡片：分解图、对错对比、双反、步法、体能、战术板、心理；12-07 加了单手反拍和平击、侧旋、上旋三种发球的分解图（换掉原来的平台式发球页；发球页下面放大抛球钟面），还有上旋发球切到"动画"的样子（钟面在"镜像"下面）；浅色和深色各 12 页，同一种动作排在一起。"镜像"按钮在分解图、对错对比、步法和动画上，战术板、体能、心理没有 | `png/cards-board.png`，单页是 `png/cards-card-<卡片>.png` |
| 3D 截图：难点卡和教练对话里的 3D 特写、视频分析结果里的同角度对比（12-09），截自 `viewer3d/`，怎么截写在 `spec.md` 的"文件约定" | `stills/`，浅色、深色各一张 |
| 正手上旋动画（只在本地，不进 git） | 仓库根目录 `.review/` 下的 `fh.topspin-flat-{light,dark}.gif`（正确动作）、`fh.topspin-compare-flat-{light,dark}.gif`（正确 vs 转体不足）、`fh.topspin-phases-flat-{light,dark}.png`（分解图） |

18 个页面是：today 今天、plus "＋"面板、log 随手记、keypad 输入球数、voice 说一句、calendar 日历、tech 技术、wiki 技术难点卡、coach 问教练、memory 我的档案、camera 相机、confirm 确认动作、video 分析结果、settings 设置、memory-detail 档案详情、hand 惯用手（第一次打开时问）、coach-try 教练对话（讲、试、问感受）、plan 计划详情。

技术难点卡往下滑能看到为什么、3D 特写、体感小练习、常见误区、更多练习和相关难点，所以这一张画成长图；设置、档案详情、计划详情放宽行距以后一屏放不下，也画成长图（12-10）；其余都是 390×844。我的档案每块一行，点进去看详情。

## 在手机上审难点卡

难点卡来自 `content/wiki/` 下的分类 Markdown，可以在原型里翻着审：

1. 手机打开原型，点底部"教练"，再点上面的"技术"。
2. 打开任一分类，按名字或症状筛难点，右边标着「待审」或「存疑」。单双打路线、球场热身、药球和分间重置的代表卡可逐步播放、暂停或回看，不借击球动作占位。
3. 点一个难点打开难点卡。存疑的卡在标题下面写着要问你的问题，可以先看这几张（名单顶上写着有几张）。返回时名单停在原来的位置。卡片最底下的"下一个"直接翻到同一类的下一张，返回仍回名单。
4. 也可以直接打开某一页：`sample.html#fh` 是正手名单（`#bh`、`#sv` 同理），`sample.html#sv-06` 是某一张卡（编号见 md 文件）。这样打开的卡，左上返回先回名单，再回技术。
5. 审完把意见告诉我们：哪几张过了、存疑怎么定、哪里要改。我们改 md 文件（过了的"审核"写成"已审 日期"），再跑 `node scripts/wiki-build.ts`；推送以后重新打开原型就是新内容，原型本身不用改。

全部技术的 13 栏都有可搜索的名单。已有相应素材的难点卡能播放该难点的 2D 片段、展开同源分解图或进入 3D 特写。缺封面不阻断 2D；没有匹配动作就标待补，不借别的动作占位。左上角「返回」回到原卡或原对话，底部「结束特写，看完整动作」只切换播放范围。

样卡 `sample.html#fh-07`（左手闲着）在 3D 区例外：从球员左前方并排看引拍和随挥，画面保留腰线，腕上的亮点标出非持拍手。这个版本演示不接拍的收尾，不要求每次都把手收到腰旁。「播放慢动作」在卡内循环，「进入 3D 观摩」才跳转。其余卡保持原样。

`flat/` 里的 2D 成片和分解图取自 `content/anim3d/index.json` 中的动作，采用同一动作的正交投影、无光照平涂和细描边。打开 `viewer3d/?2d&stroke=sv.pinpoint` 可在没有 WebGL 的设备上看。`stills/phases/` 是 3D 阶段截图，不是 2D 成片。

### 手机分解图、球路与档案试样

- `viewer3d/?2d&stroke=bh.two_handed&focus=contact`：点阶段看全身，点同帧局部放大。连续动画支持 1× / 0.5×；`mode=video` 直接打开动画。原始阶段不一定是教学按钮，还原淡出不单列。
- 发球从颠球开始完整播放；3D 按钮和 2D 分解图只列该项发球的技术重点。上步式看后脚并步，发球上网看落地跟进和第一截。颠球、落地弹起、接回和普通准备只负责衔接，不单列。
- 「问教练」的难点入口指向实际技术卡。影片、阶段图与卡片封面的可用性在构建时分别核对；分解图只加载存在的教学帧。用户视频骨架不是标准示范。
- 发球有单独的「前脚承重」同帧侧面特写；发球上网在第一截后还有「短送收稳」。两种侧身正手在击球和随挥之间单列线路延伸，两种切削单列「切穿延伸」。这些教学帧取自成片的实际采样。
- 发球的球线在击球后随已走过的路径出现，保留到重播；「更多 → 看全场发球线路」可切远景。发球上网的回球与发球分别成段，不连过球不可见的间隔。
- 我的档案 → [问题关系图](issue-map/) 是 6 节点的交互讨论稿，技术卡相关项、个人推测和候选根因分开表示。无需登录，不接个人档案数据。

## 定下来的方向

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

```bash
docs/design/v3/render.sh app.html brand.html figures.html cards.html           # 设计稿 → png/，同时检查对比度
export PATH=${OT_TOOLS:-../tools}/node/bin:$PATH                               # OT_TOOLS 默认是仓库旁边的 tools 目录
node scripts/anim3d-check.mjs --all                                            # 检查动作、球拍和球路
node scripts/anim3d-stills.cjs                                                 # 3D 阶段图和已绑定的卡片特写；可追加动作 ID
node scripts/anim3d-stills.cjs --fh-07                                         # 只重建「左手闲着」样卡：同机位两帧、标出手腕的 0.5× 3D 片段
node scripts/anim3d-stills.cjs --details                                       # 只生成 2D 同时刻局部图
node scripts/anim3d-stills.cjs --flat                                          # 浅深两套 2D MP4 和透明 PNG；需要 ffmpeg，可追加动作 ID
node scripts/figure-pose.ts                                                    # 静态小人 → content/figure/flat/
node scripts/card-poses.ts                                                     # 卡片小人 → content/figure/flat/cards/（在 figure-pose 之后跑）
node scripts/tactics-board.ts                                                  # 战术板 → content/figure/tactics/
node scripts/training-films.cjs                                                # 体能卡的独立 3D 影片
node scripts/wiki-build.ts                                                     # 素材就绪后重新生成卡片清单
node scripts/phase-cards.ts sv.flat                                            # 分解图小人和发球钟面 → content/figure/flat/phases/（sv.slice、sv.kick、bh.one_handed 同样跑）
node scripts/anim-gif.ts fh.topspin                                            # 动画 → .review/
node scripts/anim-gif.ts fh.topspin --variant turn_short
node --test --test-isolation=none scripts/*.test.mjs packages/core/src/anim/*.test.ts  # 动作、教学镜头和卡片数据回归
```

`render.sh` 和动画脚本默认从仓库旁边的 `tools` 目录取 Node、Chromium 和字体。放在别处时，用环境变量 `OT_TOOLS` 指定。

## 先记下、暂不处理的

- 设置里没有"长辈版"入口，不符合工信部《移动互联网应用（APP）适老化通用设计规范》，公开上架前再评估。"＋"面板原来没有关闭按钮，12-07 在最下面加了"取消"。
- 第 0 步比较过的 A、B、C 三个方向，留在提交 `9de2103` 里，可以用 `git show 9de2103:docs/design/v3/a.html` 取回。
