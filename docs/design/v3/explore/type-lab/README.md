# 字体试印场 · 设计试样

**已选用（2026-12-11）**：手机原型用 B「发球线」的得意黑短标题、直立 Noto Sans SC 正文；中英字标、比分和档位数字用 M1「底线手记」，0 不加斜杠。实际页面：[问教练](../../prototype.html#coach) / [我的档案](../../prototype.html#memory)。同站发布的字体与许可见 [`frontend/assets/type/`](../../../../../frontend/assets/type/)。

直接打开 [并排比较](index.html)，或打开两张固定图版：[问教练](compare-coach.png) / [我的档案](compare-memory.png)。[字标和数字](compare-marks.png) 单独选。截图内底部导航、对话、运动示意图、训练日历皆取自本仓库 `app.html`；不是借图重做的样机。四列都用了原页的文案、纸色、字号、行距、页面宽度以及正文黑体。浅深色各 8 张。这些图版保留当时的对照。

| 标题方向 | 实际字体 | 最适合比较的位置 | 取舍 |
|---|---|---|---|
| 00 · 基准 | 原页 Noto Serif SC（正文 Noto Sans SC） | 页名、两周正手计划 | 有笔记感；不为运动感而换是有效选项。 |
| A · 底线黑 | Noto Sans SC，800 字重 | 我的档案，密集列表上方 | 稳定，和正文同家族；层级比 B 安静。 |
| B · 发球线 | 得意黑 Smiley Sans Oblique，原生前倾 | 问教练、场上口令 | 短标题方向感最明显；不铺到长句。 |
| C · 计分牌 | 站酷庆科黄油体 Regular | 我的档案和短栏目 | 窄方的轮廓辨识度高；长标题须小心过密。 |

## 定制草案，不是可安装字体

`chalk.svg`（M1）和 `board.svg`（M2）是可编辑矢量稿，均给出十个数字、比分 `15–40`、档位 `4.0`、`AfterSwing` 和 `随挥笔记`。数字与英文是为这次试样绘的骨架；M1 重圆转、M2 重等宽切角。中文不是从零造字：M1 以 Noto Sans SC 粗体、M2 以庆科黄油体为底，轮廓分别调宽、排距、前倾或收窄，并加各自的底线或场角笔画。这里不把基于字库的中文改形声称为独占原创字体。产品里不替换正常阅读用字。

## 来源与复现

候选底字许可均核对为 **SIL Open Font License 1.1**；截图和四字轮廓属于设计试样，本目录不分发原字体、子集字体或安装包。

- Noto Sans SC：[Google Fonts 源文件及 OFL](https://github.com/google/fonts/tree/main/ofl/notosanssc)。基准标题：[Noto Serif SC](https://github.com/google/fonts/tree/main/ofl/notoserifsc)。
- 得意黑：[atelierAnchor 官方 v2.0.1 发布包](https://github.com/atelier-anchor/smiley-sans/releases/tag/v2.0.1)、[该版本许可证，含保留名称](https://github.com/atelier-anchor/smiley-sans/blob/v2.0.1/LICENSE)。
- 站酷庆科黄油体：[官方分发和 OFL](https://github.com/google/fonts/tree/main/ofl/zcoolqingkehuangyou)，版权归 The ZCOOL QingKe HuangYou Project Authors。

如需重现这些历史图版，在 `d8d2c38` 的工作树使用项目的字体环境（Noto Sans SC、Noto Serif SC、Inter）启动 Playwright。`render.cjs` 仅读取原设计页并在截图会话中注册候选字，按「Noto Sans SC 800 静态实例、得意黑、庆科黄油体」顺序提供三个本地 TTF。参数也接受包含本页标题用字的测试子集；这些测试子集不供正式页面使用。需要安装的 Playwright 可由 `PLAYWRIGHT_MODULE` 指定，字体选择沿用 `render.sh` 的 `FONTCONFIG_FILE`。

```sh
node docs/design/v3/explore/type-lab/render.cjs /path/to/noto-800.ttf /path/to/SmileySans-Oblique.ttf /path/to/ZCOOLQingKeHuangYou-Regular.ttf
```
