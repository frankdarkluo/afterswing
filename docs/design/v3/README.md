# v3 设计稿（第 0 步）

这里放的是第 0 步的设计稿、名字和图标、小人画风。三个方向画的是同一个 App、同一组示例数据（见 `spec.md`）。

## 先看这些

| 看什么 | 文件 |
|---|---|
| 三个方向的总览 | `png/a-board.png`（A 球场页边）、`png/b-board.png`（B 训记式极简）、`png/c-board.png`（C 运动感深色） |
| 单页高清图（3 倍） | `png/<方向>-<页面>.png`。页面依次为 log 记录训练、calendar 日历与统计、wiki 难点卡、memory 我的档案、coach 教练对话、video 视频分析 |
| 中文名和图标 | `png/names-board.png`，图标源文件在 `icons/` |
| 小人画风（2 选 1） | `png/figures-board.png` |
| 正手上旋动画 | 仓库根目录 `.review/` 下，不进 git：`fh.topspin-{line,flat}.gif` 是正确动作，`fh.topspin-compare-{line,flat}.gif` 是"正确 vs 转体不足"对比，`fh.topspin-phases-{line,flat}.png` 是分解图 |

## 需要你定的

1. 视觉方向：A、B、C 选一个，也可以说"用 A 的版式加 C 的数字"这类组合。
2. 小人画风：线条风或扁平卡通。线条风配 A、B，扁平卡通配 C。
3. 中文名：推荐"随挥"，备选"网记"。
   - 本机打不开商标局网站，第 9、41、42 类的商标近似查询要在大陆网络下手动做。
4. 图标：三稿分别对应三个方向。
5. 分类表：逐行确认 `content/taxonomy.md`（13 个大类、59 个子标签、别名、身体部位对照表）。

选定方向后，我再做能点击的原型（`prototype.html`）。

## 重新生成

```bash
docs/design/v3/render.sh a.html b.html c.html figures.html names.html          # 设计稿 → png/，同时检查对比度
export PATH=${OT_TOOLS:-../tools}/node/bin:$PATH                               # OT_TOOLS 默认是仓库旁边的 tools 目录
node scripts/figure-pose.ts                                                    # 静态小人 → content/figure/
node scripts/anim-gif.ts fh.topspin --style line                               # 动画 → .review/
node scripts/anim-gif.ts fh.topspin --variant turn_short --style line
node --test packages/core/src/anim/                                            # 动画引擎测试
```

`render.sh` 和动画脚本默认从仓库旁边的 `tools` 目录取 Node、Chromium 和字体；放在别处时用环境变量 `OT_TOOLS` 指定。

## 和 spec 的差异

- **日期**：2026-12-06 是周日，`spec.md` 已更正；三个方向的"今天"都不写星期。
- **fh-11**：统一叫"击球点偏后"。
- **计划卡**：写"4 次训练"，但只列出两次，其余用"全部 / 查看全部 4 次"代替。
- **C 的数字字体**：Barlow Condensed 只装了 SemiBold，所以数字用 600 字重。
