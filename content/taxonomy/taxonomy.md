# 技术分类表（草案，待业主逐行确认）

日记、wiki、memory、视频分析共用这一张表。

## 格式

- **大类**：一级标题 `## <代码> <名称>`。
  - 代码是两个小写字母，难点编号以它开头，例如 `fh-07`。
  - 下一行可以写 `别名：A、B`，这里只放大类级的同义词。
  - 再下一行写 `图示：`，取值为"小人动画""战术板"或"插画卡片"之一。
- **子标签**：列表项 `- <编号> <名称>`。
  - 编号形如 `fh.topspin`。
  - 名称只要求在同一大类内不重复。
  - 后面可以跟 `｜别名：A、B` 和 `｜关联：<大类代码>`。
- **废弃编号**：写成 `- <旧编号> 已废弃 → <新编号>`，而且永远不要删掉这一行。
  - 发布过的编号都记在 `content/taxonomy/ids.lock`，构建脚本会检查编号有没有丢失或被挪用。

## fh 正手
别名：正拍、正手拍
图示：小人动画
- fh.topspin 上旋
- fh.flat 平击
- fh.run_around 侧身正手 ｜别名：侧身拉、反手位正手
- fh.passing 穿越 ｜关联：tc
- fh.defensive 防守

## bh 反手
别名：反拍、反手拍
图示：小人动画
- bh.one_handed 单反 ｜别名：单手反拍
- bh.two_handed 双反 ｜别名：双手反拍
- bh.topspin 上旋
- bh.passing 穿越 ｜关联：tc
- bh.defensive 防守

## sl 切削
别名：削球、切球、下旋
图示：小人动画
- sl.backhand 反手切削 ｜关联：bh
- sl.forehand 正手切削 ｜关联：fh
- sl.approach 切削上网 ｜关联：vo

## vo 截击
别名：截击球
图示：小人动画
- vo.forehand 正手截击
- vo.backhand 反手截击
- vo.half_volley 半截击 ｜别名：半截击球
- vo.approach 随球上网 ｜别名：上网球 ｜关联：tc
- vo.drop_volley 截击放小球 ｜关联：dr

## sv 发球
图示：小人动画
- sv.flat 平击 ｜别名：平击发球
- sv.slice 侧旋 ｜别名：侧旋发球
- sv.kick 上旋 ｜别名：上旋发球、Kick
- sv.first_second 一发和二发
- sv.toss 抛球
- sv.platform 平台式 ｜别名：平台式发球
- sv.pinpoint 上步式 ｜别名：上步式发球
- sv.serve_volley 发球上网 ｜关联：vo

## oh 高压
别名：扣杀、高压扣杀、扣球
图示：小人动画
- oh.standing 原地高压
- oh.retreat 后退高压
- oh.bounce 落地高压

## rt 接发球
别名：接发、回发球
图示：小人动画
- rt.first 接一发
- rt.second 接二发
- rt.chip_block 切削挡回 ｜关联：sl
- rt.attack 接发抢攻
- rt.chip_charge 接发上网 ｜关联：vo

## lb 挑高球
别名：高吊球、挑高
图示：小人动画
- lb.forehand 正手挑高 ｜关联：fh
- lb.backhand 反手挑高 ｜别名：单反挑高 ｜关联：bh
- lb.defensive 已废弃 → lb.forehand、lb.backhand ｜新练习按击球侧选择，旧记录保留原标签
- lb.topspin 已废弃 → lb.forehand、lb.backhand ｜新练习按击球侧选择，旧记录保留原标签

## dr 放小球
别名：放短球、吊小球、网前吊小球
图示：小人动画
- dr.forehand 正手放小球 ｜关联：fh
- dr.backhand 反手放小球 ｜关联：bh

## fw 步法
别名：脚步、移动
图示：小人动画
- fw.split_step 分腿垫步 ｜别名：垫步、分腿跳
- fw.first_step 启动
- fw.side_shuffle 侧滑步
- fw.crossover 交叉步
- fw.recovery 还原

## tc 战术
图示：战术板
- tc.serve_games 发球局战术
- tc.return_games 接发球局战术
- tc.baseline 底线相持
- tc.net_approach 上网与随球 ｜关联：vo
- tc.vs_net 应对上网 ｜别名：穿越、挑高应对 ｜关联：lb
- tc.doubles 双打站位与轮转
- tc.match_plan 比赛计划与临场调整

## ft 体能
别名：身体素质
图示：小人动画
- ft.warmup 热身与激活
- ft.speed_agility 移动速度与灵敏
- ft.endurance 耐力
- ft.strength_power 力量与爆发
- ft.mobility 柔韧与关节活动度
- ft.injury_prevention 伤病预防 ｜别名：肩、肘、腕、膝、腰的预防
- ft.recovery 恢复与放松

## mt 心理
别名：心态
图示：插画卡片
- mt.between_points 分与分之间的固定流程
- mt.focus 专注
- mt.pressure 压力与紧张
- mt.after_errors 失误后的情绪调节
- mt.confidence 自信与自我对话
- mt.match_mindset 比赛心态与目标

## 身体部位 → 大类（伤病限制的默认对照，草案）

memory 里记了某个部位"当前不适"或"旧伤"时，agent 按这张表默认给相关大类加上"减量"限制。你可以改，agent 只能收紧、不能放宽。

| 部位 | 默认涉及的大类 |
|---|---|
| 肩 | 发球、高压 |
| 肘 | 正手、反手、发球 |
| 腕 | 正手、反手、发球、截击 |
| 腰（下背） | 发球、高压 |
| 髋 | 步法、体能 |
| 膝 | 步法、高压、体能 |
| 踝 | 步法、体能 |
