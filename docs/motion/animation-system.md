# 动作系统与本机复核

## 一份动作，三种检查方式

`content/motion/anim3d/index.json` 决定动作列表；各 ID 的 `phases`、`frames`、`ball_spec` 是动作、阶段与模拟球路的来源。`docs/design/v3/viewer3d/rig.js` 在同一时间轴采样局部四元数，`Figure` 生成手、鞋与球拍。`tools/flat-take.js` 用同一套骨架和手型做正交绘制。`frontend/src/today/homeMedia.ts` 引用成片与对应阶段图，不再手调一套关键帧。

1. **3D** 看空间关系。**2D 正交**用固定机位和无光照填色查看同姿态遮挡，不等于发行版视频。
2. **2D 成片**看实际 MP4。按 30 fps 定位到包含目标时刻的帧；±25 ms 是时间窗，不保证落到两张不同的视频帧。“握拍特写”固定在拍柄坐标，隐藏躯干、头与下肢以检查各指；用“手腕与拍柄”查看正常遮挡和手臂时序。两侧共用时钟，媒体解码可能有延迟，精查时暂停、逐帧。非成片模式可转机位、看手脚。
3. **数值检查**按 200 Hz 重采样，不增加原捕捉的有效时间精度。42 套主动作的 `motion.windows` 按 `reviewAnchors` 输出 58 个 ±500 ms 窗口。发球上网分 `contact`、`landing`、`volley`，切削上网分 `contact` 和 `volley`；步法除 `land` 外，再看跨出、第二次并步、缩步或重新出发。`landing` 是发球落地姿态，不能与步法 `land` 混淆。

## 为什么要分开处理

- `hand_l` 在托喉、握柄和放松间切换，过渡两侧各不超过 75 ms。按切换时的相对姿态确定转向，倒拖不依赖上一帧。`Figure` 先逐节旋转、首尾相接，再插值；松指先于撤掌，回扶反向进行。形变权重不是握力。训练片用 `poseFingers()` 同时驱动校准和播放，不能只写第一项权重。
- 托喉时拇指沿一根拍叉，食指单独伸展。正手上旋和正手挑高从另一侧托拍，双反上手在下手食指旁合拢。握法和 `throat_release` 一起决定手型及离拍方向，都要进缓存键；切换时刷新抛球托点。三套 `sl.*` 的 `taper_release` 在开指后缩短绕行。绕拍的侧移不能把掌根推回前臂。
- 切换动作时先落定预设机位，不在引拍途中自动绕到另一侧。手动拖动和主动选择旋转仍可用。成对特写可变裁窗，但不在击球、延伸两图之间追着球拍换边。3D→2D→3D 保留课程、镜像、预设机位和速度；选定分解图后打开连续动画可定位到片段内的有效起播点。不是全模式逐毫秒续播。
- 负重、摆动、主动滑步分开调整。腿部修正离线写入动作的局部四元数，保留原骨长；运行时没有把鞋底永久锁在地面。原四点探针继续生效，另测倒角网格。正手错误示范 `turn_short` 用自己的腿部轨迹，叠加时共用主球，不建立第二条球路。
- 首页自然播完后隐藏复位，避免把角色倒拉回起点。3D 检查不再忽略最后 250 ms。`loop_cm` 是首尾根坐标水平差，不是滑步量。

## 审阅与生成

在完整 Git 检出中运行，须能读取对照提交 `8d98984b090ec88744e6e786e6d66654ea45bbcd`。服务仅绑定本机回环地址，仅读取名单内的教学资产，未接入普通 App 导航。不要将其作为公网文件服务器。

```sh
node tools/motion-review/serve.mjs
# 在另一终端，使用安装了 Playwright 的 Python、Chromium 与 FFmpeg
python tools/motion-review/smoke.py
python tools/motion-review/capture.py fh.topspin sv.kick fw.recovery
# 从索引读取全部 ID；下列两次分别生成阶段对照和逐事件慢放
ids=$(node -p "require('./content/motion/anim3d/index.json').map(r=>r.id).join(' ')")
python tools/motion-review/capture.py $ids
python tools/motion-review/capture.py --sweep $ids
```

打开 `http://127.0.0.1:8791/`。左为 Git 基线，右为工作区。按需加 `?stroke=sv.kick`。左右键步进，空格播放；先用净画面判断动作，再打开说明与参考编号。选择“转体不足对照”时只看两版错误动作，不显示球，也不冒充发行版成片。对照图、慢放和离线审阅页输出到忽略目录 `.review/motion-current/`，与原有按日期归档的研究结果分开，不作公开资产。

修改动作后，从仓库根目录重导。以下命令覆盖全部动作；局部重导可在前两行追加动作 ID。球路或触球点改变时先按 `content/motion/anim3d/README.md` 重新计算球，不手改轨迹。技术卡映射有改动时需先刷新 `content/wiki/wiki.json`，成片齐后再生成一次。

```sh
node tools/anim3d-stills.cjs --flat
node tools/anim3d-stills.cjs
node tools/anim3d-stills.cjs --fh-07
node tools/training-films.cjs
node tools/wiki-build.ts
node tools/home-assets.mjs
node tools/home-assets.mjs --check
node tools/anim3d-check.mjs --all --json /tmp/afterswing-motion-check.json
```

`anim3d-stills.cjs` 默认重建卡片封面及历史原型 `app.html` 使用的两张正手上旋引拍对照图。要检查各阶段的 3D 画面，另跑 `node tools/anim3d-stills.cjs --phases fh.topspin`，省略动作 ID 可检查全部。审阅图写入 `.review/stills/phases/`，不改公开封面或 `content/media/flat/` 下的 2D 分解图，也不进入导出包。

最终还要重跑 `npm run typecheck`、`npm test`、`npm run pages:prepare`、审阅页回归及两个 Git 差异检查。导出不是发布，浏览器小屏不是设备验收。私人参照、拼图和完整转写不进入仓库。

## 读懂帧号和鞋底数据

- 每个动作目录下的 `<事件>-view-<机位>.jpg` 是七个固定角度，`<事件>-quarter.mp4` 是基线与新版本并排的四分之一速片。反手与发球上网的对照慢放默认用后视 −90°，其余用 −45°；不影响正式成片。按原动作每秒 120 次采样、每秒 30 帧编码，第 0、60、120 帧为 −500、0、+500 ms。无真人帧和插帧推断。编码成功后才替换旧慢放。净画面隐藏了正文和地面参考线，导出对照保留顶部标识。检查脚与场地时应在交互页关闭净画面。
- `events.phase_ms` 是阶段键时刻的显示值，`timeMs` 是最近的 200 Hz 测量点。`film_frame` 按原始阶段时刻 `p.t × duration_ms` 取包含它的 30 fps 帧（从 0 计），**不用 `timeMs`**。两种算法在 308 个阶段中有 20 处会给出不同帧号。`film_sample_ms` 是这帧实际取姿时刻。`film_range` 是按 `Motion.phaseAt` 对实际取姿时刻分配最近阶段所得的闭区间。不是对真人阶段的分割。
- `filmSamples` 让含 `contact` 或 `volley` 的帧精准取整套姿态，前后 3 帧等间隔，偏移量各用 20 帧平滑退出。解码 PTS、时长、帧数不变。反切 1310.022 ms 用第 39 帧，上旋发球 2990.002 ms 用第 89 帧，切削接发 1299.960 ms 仍在第 38 帧。发上正截 4580.012 ms 用第 137 帧，切上反截 3200 ms 用第 96 帧。**同一帧号不保证同一曝光时刻**，严格同刻比较选正交或 3D。双视频对照以源动作时间而非视频末帧补齐后的片长换算阶段。
- `foot_l_r` 依次是角色左脚和右脚，镜像不交换原始数据。以后跟（鞋局部 x≤0 cm）和前掌（x≥10 cm）两区网格最低点是否在 0.5 cm 以内标注 `heel`、`forefoot`、`both`、`neither`。0.5 cm 是本模型近地观察带，不是脚底容许穿入量。结合脚尖横移、脚向、膝屈和骨盆高度的前后变化区分蹬离、支点转向、腾空、落地与缓冲；不能用单帧判断压力或受力。
- 全量检查不放宽手型切换阈值。用 `node --test --test-isolation=none tools/motion-*.test.mjs tools/study-review.test.mjs` 复现指节、握柄、前臂、两段击球、收步、尾迹与成片帧区间用例。

## 技术卡

正文编辑 `content/wiki/*.md`，运行 `node tools/wiki-build.ts`。它同时生成 `content/wiki/wiki.json` 和原生端的 `frontend/src/technique/techniqueFilms.ts` 静态资源清单。Web 由 `frontend/src/technique/techniqueFilms.web.ts` 按主题请求，不把原生资源路径写进 URL。技术卡默认只展示文字；展开才创建播放器。iOS / Android 用与首页相同的本地 2D 播放器；Web 的 3D 链接带入动作、镜像、机位、部位、速度和阶段。`dr-04` 与 `lb-04` 用 16:9 球路片，不能改回普通全身镜头。`dr-01/02` 切换正反手后使用另一侧自己的时间线。

封面取 `anim.phase`，不能再统一取特写开头；`wiki-build` 检查该瞬间在镜头范围内。抛球镜头取景还要包括上升的球。更新机位或封面时运行 `node tools/anim3d-stills.cjs --cards <卡号...>`；`fh-07` 的专门循环另用 `--fh-07`。

在 `npm run pages:prepare` 后执行 `python tools/motion-review/cards.py`。它从本地导出目录启动临时回环服务，遍历关联卡和对照，检查深色 320 px Web 播放、左手镜像、链接机位、实际 WebGL 动作与特写时间，再比较 iOS 和 Android 导出文件的 SHA-256。此检查需要 Python Playwright 和 Chromium，不需要登录或提交数据。它不会将审阅工具放到 App 导航。

## 可重建的离线审阅页

`AfterSwing-Review.html` 是本机审阅副本，不加入 Git、Pages 或 App 导航。用支持 WebGL 2、ES 模块及 import map 的桌面浏览器直接打开。默认是正手上旋。「重点复核」有 46 个书签；可先选「启动转髋 · 背面裤缝」（`fw.first_step` 631.332 ms）、「背面 · 短裤与腿根」和「低位截击 · 屈髋与裤口」。书签会同步切换动作、镜头、时刻和 0.25× 速度；点播放才开始。想看原始节奏请切到 1×。「握拍特写」随拍柄转，不能判断掌心相对人体的朝向；改用「肩肘到拍头」或「手腕与拍柄」。

- 离线与回环服务都从 `tools/motion-review/compare.mjs` 读取同一基线 `8d98984`。左侧正、反挑高分别比较旧 `lb.topspin_fh` 和 `lb.defensive_bh`，右侧是生成时的现役动作。内嵌两版动作、骨架、人物、两主题 MP4、字体与许可。需有完整 Git 对象和已重导媒体。
- 对齐同名事件后只平移时间，不拉速。上一版没有这个事件（例如切上第二拍）或超出其片长时，左侧留空，不拿末帧代替。成片各有固定镜头，严格同构图对读用 2D 正交或 3D。开启「净画面」会隐藏书签与标记，再点一次退出。
- 「修订」与[逐项清单](motion-review-status.json)中的 `issues_before`、`changes` 描述本轮，不混入历史累计说明。前八轮原表保留在 Git 对照提交中。现役阶段与球心观测看 `evidence.events`、`evidence.impact_local`。

```sh
node tools/motion-review/offline.mjs
python tools/motion-review/smoke.py --offline
# 打开生成命令打印的本地路径。已有根目录审阅件可能是历史版本。
```

### 拍面方向

`strikingSide(id)` 在生成球路前固定拍面。右手原片：拍局部 +X 是 A（青圆），−X 是 B（紫菱）；握柄与线床各有一对标记。画面镜像不重命名。`trackedFace` 开放五发、三切、两种切削接发、两种放短、两种挑高和两条正手截击的「拍面方向」。箭头固定在框边，垂直于跟踪面；角度从世界水平面起算，正值向上。跟拍柄时只看标记，不画箭头。成片和净画面无引导。不要拿“镜头 B 侧”替代“球心 B 侧”。

- 先用「反切转肩 · 跟踪 B 面」550 ms，看至 1310 ms；再用「正切转体 · 跟踪 A 面」510 ms，看至 1120 ms 和 1390 ms。对照握柄、拇指和前臂的转向。「平发蓄力 · 跟踪 A 面」在固定后斜镜头约 2805 ms 过拍边，镜头换侧，球心仍在 A 侧。「发球上网 · 第二拍」以截击为零，不以发球为零。
- `motion.striking_face` 分列准备起点、迎球窗口、接触和检查终点。`min_ball_dot` 为固定面法向与拍心至球心单位方向的最小点积；`min_net_dot` 为该法向的世界 X 分量最小值。发球从掉拍起查二者，没有掉拍键时取触前 120 ms；另列奖杯起的球侧。三切从开头、切削接发、放短、挑高及独立正截从 `unit_turn` 查。`motion.volley_face` 从发球上网的 `step` 或切削上网的 `volley_step` 另起。**球侧与朝网查至击球；握持和腕部另查到击球后 200 ms**。无球时没有球侧读数。
- `mount_drift_deg` 量手骨与拍柄之间的装配变化；`pre_hit_roll_range_deg` 为扣除拍杆摆动后的累计自转极差，不是净转角。`wrist_step_deg` 和 `wrist_100ms_deg` 量实绘前臂与球拍相对转动，`bridge_deg` 量前臂末端到掌根连接的折角，不是人体解剖角。CLI 另比较间隔 ≤1 ms 的相邻原键，防止互相抵消的肩肘腕变化躲过 5 ms 采样。
- 3D 尾迹在原 241 点基础上，把每一击前后 100 ms 按 5 ms 加密，接触点两侧共用同一时刻。去除拍头起首的静止重复点，每个采样对应一个管截面，UV 写实际时钟而非路程或序号。发球和切削上网分别在 3760、2460 ms 从对手触球位置接回程，不跨无球段连线；发球上网进入截击后隐藏抛球钟。`dr-04`、`lb-04` 的全场镜头保留已飞过的出球轨迹，按最小可见尺寸显示球和线，退出恢复常规显示，不改球心或落点。

### 衣服与手部检查

`Figure.update()` 按本帧骨盆、脊柱和胸部旋转重新放置衣身各截面。下摆从骨盆出发，上端跟随胸，胸片与衣身共享三角面而非叠两件衣服。短裤是同一个闭合网格，腰口跟随骨盆，裤管随两条大腿的方向摆动，不跟随轴向扭转。指侧、袖口和裤脚的顶点色要在观摩、平涂导出与审阅三个材质路径保留。肘膝和腕部不再用整圈深线分件。

`motion.clothing` 逐次将两只手的已变形顶点变换到衣身、两袖、一体短裤各自的局部坐标。沿局部 +X 发射射线，最近交点朝外表示从内部穿出。`max_exit_cm` 是该方向到出口的距离，不是法向穿入深度；有命中时同时记录手别、部位和毫秒并触发 `clip`。检查依赖闭合、朝外的三角面，仅覆盖手部顶点对指定服装面，不是所有三角形、腕带、布料自碰或指间的连续碰撞证明。

腕部软垫每次从静止顶点重算，倒拖不累积。两只腕桥各对握柄、尾盖、领圈与两根拍叉检查。橙标与实绘前臂相对方向固定，不根据拍面重算；白色腕带、尾盖与双反左前臂另做局部三角面复核。`cards.py` 还在同一 WebGL 页面切换发球、反切、上网切、正切再返回，对比直接打开反切与复用角色在松手时的掌部顶点。

`motion-support.test.mjs` 取变形后的四个指根中心，检查「肘 → 掌根」和「掌根 → 指根均值」是否折返。不能只看 `hand_l` 骨点：握拍时画出来的掌根在球拍坐标系。握柄棱可能穿过指面而不包住任何顶点，重点时段另查双向边与三角面的相交。相邻近节的指蹼、掌根与腕部正常相接，不按分离件处理。
