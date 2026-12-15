# 动作系统与本机复核

## 一份动作，三种检查方式

`content/anim3d/index.json` 决定动作列表；各 ID 的 `phases`、`frames`、`ball_spec` 是动作、阶段与模拟球路的来源。`viewer3d/rig.js` 在同一时间轴采样局部四元数，`Figure` 生成手、鞋与球拍。`scripts/flat-take.js` 用同一套骨架和手型做正交绘制。`apps/app/src/homeMedia.ts` 引用成片与对应阶段图，不再手调一套关键帧。

1. **3D** 看空间关系。**2D 正交**用固定机位和无光照填色查看同姿态遮挡，不等于发行版视频。
2. **2D 成片**看实际 MP4。按 30 fps 定位到包含目标时刻的帧；±25 ms 是时间窗，不保证落到两张不同的视频帧。“握拍特写”固定在拍柄坐标，隐藏躯干、头与下肢以检查各指；用“手腕与拍柄”查看正常遮挡和手臂时序。两侧共用时钟，媒体解码可能有延迟，精查时暂停、逐帧。非成片模式可转机位、看手脚。
3. **数值检查**按 200 Hz 重采样，不增加原捕捉的有效时间精度。`motion.windows` 按每次击球、截击和 `land` 事件输出 ±500 ms 窗口；发球上网两次触球分开算。`landing` 是发球前脚承重标签，审阅页可选，不能与步法 `land` 混淆。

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

## 技术卡

正文编辑 `content/wiki/*.md`，运行 `node scripts/wiki-build.ts`。它同时生成 `content/wiki.json` 和原生端的 `apps/app/src/techniqueFilms.ts` 静态资源清单。Web 由 `techniqueFilms.web.ts` 按主题请求，不把原生资源路径写进 URL。技术卡默认只展示文字；展开才创建播放器。iOS / Android 用与首页相同的本地 2D 播放器；Web 的 3D 链接带入动作、镜像、机位、部位、速度和阶段。`dr-04` 用 16:9 球路片，不能改回普通放小球全身镜头。对照切换后使用第二个动作自己的时间线。

封面取 `anim.phase`，不能再统一取特写开头；`wiki-build` 检查该瞬间在镜头范围内。抛球镜头取景还要包括上升的球。更新机位或封面时运行 `node scripts/anim3d-stills.cjs --cards <卡号...>`；`fh-07` 的专门循环另用 `--fh-07`。

在 `npm run pages:prepare` 后执行 `python scripts/motion-review/cards.py`。它从本地导出目录启动临时回环服务，遍历关联卡和对照，检查深色 320 px Web 播放、左手镜像、链接机位、实际 WebGL 动作与特写时间，再比较 iOS 和 Android 导出文件的 SHA-256。此检查需要 Python Playwright 和 Chromium，不需要登录或提交数据。它不会将审阅工具放到 App 导航。
