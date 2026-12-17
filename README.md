<h1 align="center">
  随挥笔记 · AfterSwing
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/design/v3/icons/app-mark-dark.svg">
    <img src="docs/design/v3/icons/app-mark-light.svg" height="36" alt="AfterSwing icon">
  </picture>
</h1>

<p align="center"><b>中文</b> | <a href="README.en.md">English</a></p>

<p align="center">给业余球友的网球训练笔记和 AI 教练</p>

---

## 🎾 项目愿景

**随挥笔记是一款越来越懂你的网球训练笔记与 AI 教练。** 主要面向 NTRP 2.5–4.0 的成年球友。自己练时可以找练习，有固定教练时优先跟着教练要求练。先安静地记下一句话，需要时再一起选一个小练习，下次根据你的反馈调整。

[产品说明书](docs/product-guide.md) · [产品方向、仓库审阅与路线图](docs/product-vision.md) · [V3 视觉规范](docs/design/v3/spec.md) · [旧版单用户 MVP](docs/legacy-mvp.md)

## Expo 主应用

[MSRA 接续 · P0-3C 个人训练模型](docs/handoff/personal-model.md) · [查看反馈与纠错示例](https://www.frankgqluo.xyz/afterswing/docs/design/v3/personal.html) · [第 1 步验证清单](docs/handoff/step-1.md) · [应用](apps/app/) · [共享数据结构](packages/core/src/training.ts)

根目录用 Node 24 执行 `npm ci`，再用 `npm start` 开发，或运行 `npm run export` 导出三端资源。支持训练记录、复制练习组、日历、同条件周统计、档案和本地教练。原生端使用 SQLite，Expo Web 预览使用独立的 IndexedDB。公开体验页只在本机保存。单独配置 Supabase 的构建可测试邮箱登录与同步，真实项目尚待联调。尚未发放安装包。

点底部「＋」，展开「更多信息」后点 **选择视频**，从本机选片、拖到想回看的位置，点“标记这一拍”。可连续标记并补充观察，最后保存训练。视频只在本机播放，日记只记录时间点与文字。原片留在相册，当前不做自动动作诊断。

[手机体验](https://www.frankgqluo.xyz/afterswing/docs/design/v3/prototype.html) 直接打开网球笔记。点「记今天」写一句话就能保存，也可直接「问教练」。教练页顶部的“技术”里可以按症状搜索、切换左手示范和打开 3D 观摩。浏览器语音输入会先确认，识别服务可能接收语音。没有麦克风权限也可以继续打字。

[首次体验](https://www.frankgqluo.xyz/afterswing/docs/design/v3/prototype.html?welcome=1) 用独立的临时笔记，刷新后清空。平时记训练请使用上面的普通链接，在同一浏览器中打开。升级时若提示等待，请关闭其他旧版标签页，保留网站数据。

[问教练 · 对照体验](https://www.frankgqluo.xyz/afterswing/docs/design/v3/coach-concept.html) 提供「场上练」和「随手记」两种方式。选双反或二发，点发送，试一组后再说感受。可单独纠正建议，或模拟断线。这里只用临时记录，不连接模型，不改变正式版的默认反馈界面。

「教练 → 问教练」默认使用内置练习和技术库，无需配置。可在[教练设置](https://www.frankgqluo.xyz/afterswing/docs/design/v3/prototype.html?settings=coach)连接 Gemini、兼容接口或本机模型。提问时默认只附上本次对话最近至多六条消息和匹配的公开技术资料。

**[一键启动本机 Qwen](docs/handoff/coach-api.md#一键启动)**：已有模型和 Python 环境时，在 VS Code 选择「AfterSwing · 启动本机教练」按 F5，或运行 `npm run coach:local`，不用粘贴访问码。远程 Linux 开发机可用 `npm run coach:local -- --terminal` 配合私密端口转发。**公开体验页不托管模型**；手机或多人使用请看[异地体验 Qwen](docs/handoff/coach-api.md#异地体验-qwen)。

对话记忆默认关闭。在「我的 → 训练档案」开启「对话中参考记忆」，供内置教练和断线时的本地建议使用。本机或在线模型只有在你另行确认「允许当前模型参考」后，才会收到[精简摘要](docs/handoff/coach-api.md#训练记忆与授权)。切换或重新保存模型后需重新授权。模型对话不自动存入笔记；想留下练法和反馈，可点「记入训练档案」。

[动作教学](docs/motion/motion-quality-report.md) 有 42 套主动作，120 张技术卡中 103 张关联了动作。可用[本机审阅工具](docs/motion/animation-system.md)对照背面短裤、握拍、放短和上网衔接。历史训练标签仍可读取。

### 更新公开体验页

在仓库根目录运行 `npm run pages:prepare`，需要 Node 24、Python Playwright 和 Chromium。它会排除私有项目配置，跑类型检查、测试、三端导出、`node scripts/package-pages.mjs` 和浏览器验收。用 `python3 -m http.server 3200 --bind 127.0.0.1 --directory apps/app/dist` 可在本机预览 `/docs/design/v3/prototype.html`。

检查源码改动和生成文件，一并提交 `docs/design/v3/prototype.html` 与 `docs/design/v3/notebook.js`，再执行 `git push origin main`。GitHub Pages 从 main 根目录发布。只推源码不会更新体验页。确认 Pages 部署成功且线上脚本版本与生成的 HTML 一致。

## 独立 Web 试用版

[journal/](journal/) 保留上一轮的全部功能，和 Expo 共用解析及反馈逻辑，两边的记录分开存储。

1. 在“今天”点“记一笔”，输入“今天打了一个半小时，正手比上周稳定，但二发还是不敢发力”。确认时长后保存。在“日历”搜索“二发”，可以修正字段，原文始终保留。
2. 问教练“我刚学两个月，正手老下网怎么办？” 打开动作分解，按口令试一组。点“没帮助”或直接说“刚才的练习没帮助”，看下次怎么调整。“我的”可以修改目标、训练条件、否定猜想或撤销否定。
3. 在技术库里看 13 类 120 张卡的原文和审核状态。首批 7 个练习连到动作定格与原有观摩页。建议和次数门槛只供试练，未做专业教练验证。视频回看只存本人标注和时间点，不保存或上传视频。

## 独立 Web 版运行方式

在仓库根目录使用 Node 24，无需安装项目依赖或提供密钥。

```sh
node scripts/journal.mjs
```

浏览器在本机端口 3000 打开 `/journal/`。历史交互原型在 `/docs/design/v3/sample.html`，含示例数据。开发服务只监听本机，依赖根路径，不宜直接部署到子目录。首次联网打开并完成 Service Worker 缓存后，记录、日历和技术卡文字可以离线使用。完整动作观摩需要连接静态服务。

在另一个终端从仓库根目录运行检查。

```sh
node --test scripts/*.test.mjs packages/core/src/anim/*.test.ts
# 需启动本地服务，并有 Python Playwright 和 Chromium
python scripts/journal-smoke.py
```

技术卡来源见 [编写说明](content/wiki/README.md)。仅在编辑技术内容后运行 `node scripts/wiki-build.ts` 重建 JSON。更新离线资源时同步更新 `journal/sw.js` 的缓存版本。

## 独立 Web 版的数据和模型边界

- 默认使用本地规则，按主题检索历史、选择练习和处理反馈。支持有限的中文句式，可能识别错误。先检查自动填写的字段。语音输入取决于浏览器，在录音前提示可能向浏览器的识别服务发送音频。
- 可选的 DeepSeek 分类只在用户本次填入 API Key 且本地没有识别出球种时使用。浏览器直接发送本次提问和固定分类指令，可能计费。密钥不写入应用存储，分类结果不能改日记。网络策略、接口版本或跨域限制可能阻止调用，届时退回本地。没有接入消费者订阅登录。
- 数据存于当前浏览器和站点的 IndexedDB，无账号隔离或云备份。请用个人浏览器环境，清理网站数据前从“我的”导出 JSON。当前未提供导入。删除记录也会移除对应依据链接，其他独立对话和已导出的文件仍保留。

## 📄 许可

| 路径 | 许可 |
| :--- | :--- |
| `content/`：技术库文字、卡通和插画素材、动画数据（`content/anim3d/` 除外） | [CC BY-NC 4.0](content/LICENSE) |
| `content/anim3d/`：3D 动作数据，改编自 Tennis-MoCap（[出处](content/anim3d/README.md)） | [CC BY-SA 3.0](content/anim3d/LICENSE) |
| `docs/design/`：设计稿图片和 App 图标 | [CC BY-NC 4.0](content/LICENSE) |
| 其余代码和文档 | [Apache-2.0](LICENSE) |
