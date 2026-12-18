# 2D 动作片与环节图

每个动作一套浅色、一套深色：`动作-主题.mp4` 为 30 fps 平涂影片；`动作-环节-主题.png` 是精确环节时刻的透明图。以 `content/motion/anim3d/` 的同一时间线正交投影，不是观摩页截图。浏览器只需播放视频或显示 PNG，不需要 WebGL。

帧号从 0 计。`docs/design/v3/viewer3d/rig.js` 的 `filmFrameAt` 取包含事件的时段，`filmSamples` 决定整帧姿态。遇到 `contact` 或 `volley`，人、手、拍、球都取该次击球的精确时刻，不能只挪球；影片 PTS 仍是帧号除以 30。相邻击球、延伸特写按 `tools/flat-take.js` 的 `detailView` 选固定方向，不追着拍面转。

从仓库根目录运行 `node tools/anim3d-stills.cjs --flat`；后面可加动作 ID。改了共用画法就重新导出全部动作。

`--flat fh.flat` 也会生成正手过网示意图的侧面触球帧。只更新这两张浅、深色图时用 `node tools/anim3d-stills.cjs --window`。

动作改编自 Tennis-MoCap（Pulgarin-Giraldo 等，2017），AfterSwing 增补了手、拍、球和教学动作。[逐条来源与改编说明](../../motion/anim3d/README.md) · [动作及这些派生影片、分解图的许可：CC BY-SA 3.0](../../motion/anim3d/LICENSE)。
