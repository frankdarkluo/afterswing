# 手机原型字体

`type.css` 由原型、设计页和问题关系图共同加载；字体随站点分发，不请求外部字体服务。

| 用途 | 文件 / 来源 |
|---|---|
| 短标题、场上口令 | `smiley-oblique.woff2`：得意黑 [v2.0.1 官方发布包](https://github.com/atelier-anchor/smiley-sans/releases/tag/v2.0.1)中的原始 `SmileySans-Oblique.ttf.woff2`。字形本身前倾，使用常规样式，不再叠加 italic 或 CSS 变形。见 `LICENSE-Smiley.txt`。 |
| 长句、资料、表单 | `noto-sc-reading.woff2`：[Noto Sans SC](https://github.com/google/fonts/tree/main/ofl/notosanssc) 可变字体的直立子集，覆盖当前页面、技术库及动作说明；其余输入文字回退到本机中文字体。见 `LICENSE-Noto.txt`。 |
| 中英字标 | `m1-zh.svg`、`m1-en.svg`：从[选中的 M1 矢量稿](../explore/type-lab/chalk.svg)裁出，不替换正文中的普通文字。中文轮廓源自 Noto Sans SC，保留其许可。 |
| 比分、档位等数字 | `m1-digits.woff2`：将同一矢量稿中的 0–9 描边和小数点、短横线做成文本字形。数字等宽，0 的中间留白，无斜线；中文单位不在数字字体里。 |
