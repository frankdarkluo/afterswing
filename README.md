<h1 align="center">
  随挥笔记 · AfterSwing
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="frontend/assets/icons/app-mark-dark.svg">
    <img src="frontend/assets/icons/app-mark-light.svg" height="36" alt="AfterSwing icon">
  </picture>
</h1>

<p align="center"><b>中文</b> | <a href="docs/README.en.md">English</a></p>

<p align="center">给业余球友的网球训练笔记和 AI 教练</p>

[打开随挥笔记](https://www.frankgqluo.xyz/afterswing/) · [临时试用（刷新清空）](https://www.frankgqluo.xyz/afterswing/?welcome=1) · [文档导航](docs/README.md) · [架构基准](docs/architecture.md) · [开发与验收](docs/development.md)

> [!NOTE] 版本区别
> 2026-12-29 的开发版与上方公开体验页不是同一构建。要试「安排训练」和新版录像回看，请用[独立内测包](docs/development.md#独立内测)，先在「我的 → 关于」核对版本。

## 先记一笔，下次接着练

[30 秒动画指南（MP4）](frontend/assets/guide/first-note.mp4) · 网页版点「我的 → 关于 → 使用指南」，可看动画或读步骤。

随挥笔记主要面向 NTRP 2.5–4.0 的成年业余球友。下场时写一句「反手截击碰到快球，拍面就不稳」，下次上场前问教练怎么练。试过后告诉它有没有帮助；如果判断本来就不对，也可以直接纠正。有固定教练时，优先照着真人教练的要求练。

- **随手记**：从首页写一句话，也可以点「添加视频」回看本机录像。默认只记标注和时间点，不保存或上传原片。普通体验页把笔记保存在当前浏览器，临时试用刷新即清空。清理前请备份。计划、分项感受和复盘材料不进球记备份。
- **日历**：点首页右上角的日期查找、补记。同一技术在不同日子有了记录，日历会先把两篇放在一起看，右上角仍可切回月历。有视频标记或下次重点时，才出现相应的回看和回访入口。
- **问教练**：内置教练不用密钥。[本机参考训练记忆](docs/handoff/personal-model.md)默认关闭；向[当前模型共享摘要](docs/handoff/coach-api.md#训练记忆与授权)要另行确认。模型对话不自动入档。语音识别可能使用浏览器厂商的服务。
- **[安排训练](docs/handoff/plan-exchange.md)**：点「教练 → 安排训练」，或从技术卡点「练这一项」。核对初稿，点「开始练习 → 保存计划」，自动进入「我的计划」，不算练过。练完点「记录训练」，已有实绩则点「再练一次」。已经写过球记就选「关联球记」。
- **查技术**：在「教练 → 技术」按动作找示范，或查 123 张常见问题卡。52 个动作入口中，42 个有专用 3D 示范。试试「发球 → 上旋发球」和「侧旋发球」：停在击球，看拍头往哪里走，再看下一组球要记什么。公开版不含私人讲解视频。[教学与讲解](docs/handoff/teaching.md) · [动作复核情况](docs/motion/motion-quality-report.md)

**[Web 录像复盘](docs/handoff/visual-review.md)**：在「随手记」点「添加视频」，或从练习球记点「加一拍」。拖进度条、点胶片回看；只有点「开始本机分析」才运行姿态模型。同一篇球记能留多拍，可分开记感受和教练意见（本人转述）。留帧、另存骨架和对外选图都要另选。只有底线正手的三个观察点支持在线复查和同条件复测。复盘数据不含在笔记备份中。

[产品与路线](docs/product-guide.md) · [反馈与纠正的区别](docs/GLOSSARY.md) · [教练交互对照稿](https://www.frankgqluo.xyz/afterswing/docs/design/v3/coach-concept.html)

**分享给球友**：开发版在常规 HTTPS 网页点「我的 → 复制球友体验链接」，复制的是当前站点入口，不带球记或邀请码。临时体验和本机教练启动器没有此项。公开体验用常用浏览器即可，不要用无痕模式或 `?welcome=1` 记正式笔记。

### 手机记球

1. **已有访客笔记？** 添加前先到「我的 → 存储」导出训练笔记。桌面 App 和浏览器可能不共用数据；若桌面里看不到原记录，可在访客状态到同一处点「从备份恢复」。换设备或清理网站数据前也请先备份。
2. 在正式入口点「我的 → 添加到主屏幕」。有安装窗口就按提示操作；在 iPhone 上用 Safari 的「共享 → 添加到主屏幕」。从微信收到链接时，先用系统浏览器打开。
3. 首次点桌面图标时保持联网，等「我的 → 存储 → 离线记球」显示「已就绪」。之后断网也能打开、写笔记和回看本机记录。视频、完整动作示范和云端服务仍需联网。
4. 公开 Pages 版只在本机保存。在[另行启用同步的版本](backend/coach/README.md#可选独立站点构建与分享)，可在「我的 → 账号与同步」用受邀邮箱登录。登录不会自动上传访客记录；要迁入，需在原来的窗口确认复制。账号同步不代表同意向教练共享训练记忆。

发布前按[手机安装与真实邮箱同步验收](docs/handoff/mobile-acceptance.md)检查独立窗口、断网重开、两端互改和账号隔离。模拟邮件和桌面浏览器测试不能替代真机。

## 在本机运行

使用 Node 24，在仓库根目录执行：

```sh
npm ci
npm start
```

默认不依赖远端服务。原生端用 SQLite，Web 用 IndexedDB。[账号与同步](docs/handoff/sync.md)需要单独配置。可选入口：

| 想做什么 | 如何开始 |
| --- | --- |
| 预览本机教学片段 | `npm run export` 后运行 `npm run preview:lessons`，打开 `http://127.0.0.1:3217/#tech`。仅加载[本机已安装的片段](docs/handoff/teaching.md#本机视频讲解)，普通导出不含私人讲解。 |
| 连接本机 Qwen 做研发对照 | 准备好权重和 Python 环境后运行 `npm run coach:local`，或在 VS Code 中按 F5。[一键启动](docs/handoff/coach-api.md#一键启动) · [远程开发](docs/handoff/coach-api.md#异地体验-qwen) |
| 体验云端 Qwen | 仅限配置了[独立邀请服务](backend/coach/README.md)的版本。默认公开构建关闭内测入口。 |
| 使用[独立 Web 笔记](frontend/journal/) | `npm run journal`，在本机 3000 端口打开 `/journal/`。它与 Expo 分库存储，支持导出，不支持导入或云同步。 |

## 仓库结构

以[架构基准](docs/architecture.md)为准。界面在 [frontend/](frontend/)，服务在 [backend/](backend/)，共用规则在 [core/](core/)。[技术内容](content/) · [部署](deploy/) · [工具](tools/) · [文档](docs/) · [独立的旧版单用户系统](tools/legacy/README.md)（不自动迁移记录）

## 更新公开体验页

`npm run export` 导出 Web、Android 和 iOS，不更新 Pages。发布前按[发布检查](docs/development.md#更新公开体验页)跑 `npm run pages:prepare`；核对同次生成的入口、脚本、`manifest.webmanifest`、`sw.js` 和 [App 图标](frontend/assets/icons/)。Pages 从 `main` 根目录发布到 `/afterswing/`，不替换个人主页。构建不会发布；推送前另确认 Supabase 部署。

## 📄 许可

| 路径 | 许可 |
| :--- | :--- |
| `content/`：技术库文字、卡通和插画素材、动画数据（下列改编素材除外） | [CC BY-NC 4.0](content/LICENSE) |
| `content/motion/anim3d/`：改编自 Tennis-MoCap 的 3D 动作数据（[出处](content/motion/anim3d/README.md)）及[派生影片和分解图](content/media/flat/README.md) | [CC BY-SA 3.0](content/motion/anim3d/LICENSE) |
| `docs/design/` 的设计稿图片及 `frontend/assets/` 的首页插画和图标 | [CC BY-NC 4.0](content/LICENSE) |
| 随附的第三方字体和 Three.js | [字体来源与许可](frontend/assets/type/README.md)、[Three.js 许可](docs/design/v3/viewer3d/vendor/LICENSE) |
| `frontend/assets/pose/` 中的 MediaPipe Tasks Vision 和 Pose Landmarker Full | [LICENSE](frontend/assets/pose/LICENSE) · [NOTICE](frontend/assets/pose/NOTICE) · [模型出处和版本](docs/handoff/visual-review.md#发布和未验证项) |
| 其余代码和文档 | [Apache-2.0](LICENSE) |
