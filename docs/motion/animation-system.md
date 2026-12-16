# 动作系统与本机复核

## 一份动作，三种检查方式

`content/anim3d/index.json` 决定动作列表；各 ID 的 `phases`、`frames`、`ball_spec` 是动作、阶段与模拟球路的来源。`viewer3d/rig.js` 在同一时间轴采样局部四元数，`Figure` 生成手、鞋与球拍。`scripts/flat-take.js` 用同一套骨架和手型做正交绘制。`apps/app/src/homeMedia.ts` 引用成片与对应阶段图，不再手调一套关键帧。

1. **3D** 看空间关系。**2D 正交**用固定机位和无光照填色查看同姿态遮挡，不等于发行版视频。
2. **2D 成片**看实际 MP4。按 30 fps 定位到包含目标时刻的帧；±25 ms 是时间窗，不保证落到两张不同的视频帧。“握拍特写”固定在拍柄坐标，隐藏躯干、头与下肢以检查各指；用“手腕与拍柄”查看正常遮挡和手臂时序。两侧共用时钟，媒体解码可能有延迟，精查时暂停、逐帧。非成片模式可转机位、看手脚。
3. **数值检查**按 200 Hz 重采样，不增加原捕捉的有效时间精度。`motion.windows` 按 `reviewAnchors` 输出 64 个 ±500 ms 窗口。发球上网分 `contact`、`landing`、`volley`；步法除 `land` 外，再看跨出、第二次并步、缩步或重新出发。`landing` 是发球落地姿态，不能与步法 `land` 混淆。

## 为什么要分开处理

- 原来 `hand_l` 切换会替换手模。现在采样器在切换两侧最多各 75 ms 生成连续权重，过短间隔自动缩短。转向按切换点的相对姿态固定四元数半球，不依赖上一帧；向后拖动不应翻掌。双反握柄、扶喉与放松仍是不同姿态。
- 常规扶喉点比首版高 1.3 cm。正手上旋、反手切削和落地高压使用 `throat_release: "outward"` 短弧。拇指和四指沿拍叉两侧展开，掌根向外撤，腕部连接跟随实际掌根。展开量与扶拍位置权重不同，不能把权重读成握力。其他扶喉动作使用外侧弧线，双手握柄另用沿柄棱方向的松指路径。
- 负重、摆动、主动滑步分开调整。腿部修正离线写入动作的局部四元数，保留原骨长；运行时没有把鞋底永久锁在地面。原四点探针继续生效，另测倒角网格。正手错误示范 `turn_short` 用自己的腿部轨迹，叠加时共用主球，不建立第二条球路。
- 首页自然播完后隐藏复位，避免把角色倒拉回起点。3D 检查不再忽略最后 250 ms。`loop_cm` 是首尾根坐标水平差，不是滑步量。

## 审阅与生成

在完整 Git 检出中运行，须能读取基线 `bfb375a17fd8861b90267e0a05f61a592eea54ac`。服务仅绑定本机回环地址，仅读取名单内的教学资产，未接入普通 App 导航。不要将其作为公网文件服务器。

```sh
node scripts/motion-review/serve.mjs
# 在另一终端，使用安装了 Playwright 的 Python、Chromium 与 FFmpeg
python scripts/motion-review/smoke.py
python scripts/motion-review/capture.py fh.topspin sv.kick fw.recovery
# 从索引读取全部 ID；下列两次分别生成阶段对照和逐事件慢放
ids=$(node -p "require('./content/anim3d/index.json').map(r=>r.id).join(' ')")
python scripts/motion-review/capture.py $ids
python scripts/motion-review/capture.py --sweep $ids
```

打开 `http://127.0.0.1:8791/`。左为 Git 基线，右为工作区。按需加 `?stroke=sv.kick`。左右键步进，空格播放；先用净画面判断动作，再打开说明与参考编号。选择“转体不足对照”时只看两版错误动作，不显示球，也不冒充发行版成片。导出对照放在忽略目录 `.review/motion-20261214/`，不是公开资产。

修改动作后，从仓库根目录按 ID 重导。共用几何或投影改动需覆盖所有受影响的 ID。球路或触球点改变时先按 `content/anim3d/README.md` 重新计算球，不手改轨迹。

```sh
node scripts/anim3d-stills.cjs --flat fh.topspin sv.kick sv.slice fw.recovery
node scripts/anim3d-stills.cjs fh.topspin sv.kick sv.slice fw.recovery
node scripts/anim3d-stills.cjs --fh-07
node scripts/anim3d-check.mjs --all --json /tmp/afterswing-motion-check.json
```

最终还要重跑 `npm run typecheck`、`npm test`、`npm run pages:prepare`、审阅页回归及两个 Git 差异检查。导出不是发布，浏览器小屏不是设备验收。私人参照、拼图和完整转写不进入仓库。

## 读懂帧号和鞋底数据

- 每个动作目录下的 `<事件>-view-<机位>.jpg` 是七个固定角度，`<事件>-quarter.mp4` 是基线与新版本并排的四分之一速片。按原动作每秒 120 次采样、每秒 30 帧编码，第 0、60、120 帧为 −500、0、+500 ms。无真人帧和插帧推断。编码成功后才替换旧慢放。净画面隐藏了正文和地面参考线，导出对照保留顶部标识。检查脚与场地时应在交互页关闭净画面。
- `events.phase_ms` 是阶段键，`timeMs` 是最近的 200 Hz 测量点，`film_frame` 是包含该时刻的 30 fps 帧。`film_range` 是按 `Motion.phaseAt` 给各帧起始时刻分配最近阶段所得的闭区间，从 0 计。不是对真人阶段的分割。例：上旋发球 2990 ms 落在第 89 帧的时段内，但第 90 帧起点更接近该姿态。看指尖或拍面接触时用 3D 精确定位，不以 MP4 一帧定性。
- `foot_l_r` 依次是角色左脚和右脚，镜像不交换原始数据。以后跟（鞋局部 x≤0 cm）和前掌（x≥10 cm）两区网格最低点是否在 0.5 cm 以内标注 `heel`、`forefoot`、`both`、`neither`。0.5 cm 是本模型近地观察带，不是脚底容许穿入量。结合脚尖横移、脚向、膝屈和骨盆高度的前后变化区分蹬离、支点转向、腾空、落地与缓冲；不能用单帧判断压力或受力。
- 原 CLI 的全量检查包含所有手型切换，不给过渡单独放宽阈值。另用 `node --test --test-isolation=none scripts/motion-contact.test.mjs scripts/motion-teaching.test.mjs` 复现亚毫秒重点窗口、两段击球、收步和成片帧区间用例。

## 技术卡

正文编辑 `content/wiki/*.md`，运行 `node scripts/wiki-build.ts`。它同时生成 `content/wiki.json` 和原生端的 `apps/app/src/techniqueFilms.ts` 静态资源清单。Web 由 `techniqueFilms.web.ts` 按主题请求，不把原生资源路径写进 URL。技术卡默认只展示文字；展开才创建播放器。iOS / Android 用与首页相同的本地 2D 播放器；Web 的 3D 链接带入动作、镜像、机位、部位、速度和阶段。`dr-04` 用 16:9 球路片，不能改回普通放小球全身镜头。对照切换后使用第二个动作自己的时间线。

封面取 `anim.phase`，不能再统一取特写开头；`wiki-build` 检查该瞬间在镜头范围内。抛球镜头取景还要包括上升的球。更新机位或封面时运行 `node scripts/anim3d-stills.cjs --cards <卡号...>`；`fh-07` 的专门循环另用 `--fh-07`。

在 `npm run pages:prepare` 后执行 `python scripts/motion-review/cards.py`。它从本地导出目录启动临时回环服务，遍历关联卡和对照，检查深色 320 px Web 播放、左手镜像、链接机位、实际 WebGL 动作与特写时间，再比较 iOS 和 Android 导出文件的 SHA-256。此检查需要 Python Playwright 和 Chromium，不需要登录或提交数据。它不会将审阅工具放到 App 导航。

## 第七轮：可重建的离线审阅页

根目录 `AfterSwing-Review.html` 是本轮已验收的本机副本，不加入 Git、Pages 或 App 导航。用支持 WebGL 2、ES 模块及 import map 的桌面浏览器直接打开。默认是正手上旋；「重点复核」提供 22 个定位点。选一个会同步切换动作、镜头、时刻和 0.25× 速度；点播放才开始。想看原始节奏请切到 1×。「握拍特写」随拍柄转，不能判断掌心相对人体的朝向；改用「肩肘到拍头」。

- 离线左侧为上一版 `6ca9a61`，右侧为生成时的工作区；本次送审代码 `578bf56`。内嵌两版动作、骨架、人物、两主题 MP4、字体与许可。运行以下命令只会重建忽略目录的候选，不会覆盖根目录审阅件。需有完整 Git 对象和已重导媒体。
- 本机服务仍用项目初始 `bfb375a` 作左侧。两种对照回答的是不同问题。两边同事件、同速；成片有自己的固定导出镜头，严格同构图对读用 2D 正交或 3D。

```sh
node scripts/motion-review/offline.mjs
python scripts/motion-review/smoke.py --offline
# 通过后核对 .review/motion-20261214/AfterSwing-Review.html，再备份并替换本机审阅件。
```

### 拍面方向

发球和切削可打开「拍面方向」。以第一颗触球的球心确定拍坐标系的命中侧，整段保持同一侧。绿色箭头表示该侧法线，不表示拍速或出球方向；角度从世界水平面起算，正值向上。选侧面会平视，正面看沿视线的箭头会缩短。握拍特写跟随拍柄转、成片有固定镜头，二者不叠加箭头。发球上网第二次触球不重新换侧，检查截击请关闭引导。数据来自审阅器，不改 App 的画面。

### 衣服与手部检查

`Figure.update()` 按本帧骨盆、脊柱和胸部旋转重新放置衣身各截面。下摆从骨盆出发，上端跟随胸，胸片与衣身共享三角面而非叠两件衣服。指侧、袖口和裤脚的顶点色要在观摩、平涂导出与审阅三个材质路径保留。没有改头、帽和原有手型过渡的时间规则。

`motion.clothing` 逐次将两只手的已变形顶点变换到衣身、短裤腰臀、两袖、两裤腿各自的局部坐标。沿局部 +X 发射射线，最近交点朝外表示从内部穿出。`max_exit_cm` 是该方向到出口的距离，不是法向穿入深度；有命中时同时记录手别、部位和毫秒并触发 `clip`。检查依赖闭合、朝外的三角面，仅覆盖手部顶点对指定服装面，不是所有三角形、腕带、布料自碰或指间的连续碰撞证明。
