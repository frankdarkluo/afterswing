# 手机原型字体

`type.css` 由原型、设计页和问题关系图共同加载；字体随站点分发，不请求外部字体服务。

主 App 的 Web 版只用两套界面字体。页面头部（今天、记今天、日历、问教练、技术、我的）用得意黑，组件用 `<Label pageTitle>` 标记。其他文字，包括小标题、训练口令、数字、按钮和底部导航，统一用 Noto Sans SC，通过字号和字重区分层级。品牌字标保留矢量图。旧设计页仍可使用归档数字字体。

| 用途 | 文件 / 来源 |
|---|---|
| 页面标题 | `smiley-oblique.woff2`：得意黑 [v2.0.1 官方发布包](https://github.com/atelier-anchor/smiley-sans/releases/tag/v2.0.1)中的原始 `SmileySans-Oblique.ttf.woff2`。字形本身前倾，使用常规样式，不再叠加 italic 或 CSS 变形。见 `LICENSE-Smiley.txt`。 |
| 正文及数字 | `noto-sc-reading.woff2`：[Noto Sans SC](https://github.com/google/fonts/tree/main/ofl/notosanssc) 可变字体的直立子集（含 @fontsource-variable/noto-sans-sc 5.3.2 同版本补字），覆盖当前页面、技术库及动作说明；其余输入文字回退到本机中文字体。见 `LICENSE-Noto.txt`。 |
| 中英字标 | `m1-zh.svg`、`m1-en.svg`：从[选中的 M1 矢量稿](../../../docs/design/v3/explore/type-lab/chalk.svg)裁出，不替换正文中的普通文字。中文轮廓源自 Noto Sans SC，保留其许可。 |
| 归档设计页数字 | `m1-digits.woff2`：将同一矢量稿中的 0–9 描边和小数点、短横线做成文本字形。数字等宽，0 的中间留白，无斜线；中文单位不在数字字体里。 |
