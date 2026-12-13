# 第 1 步交接 · 本地训练记录

> 最新接续顺序见 [MSRA 交接](msra-p0-2.md)。下方为第 1 步的历史记录。

2026-12-13。当前可试用本地训练流程。上次的 Web 版保留在 `journal/`，Expo 没有读取、迁移或覆盖它的数据。两个入口共用一句话解析、教练建议和反馈规则。

## 复现

根目录使用 Node 24。只需本机依赖，不用提供密钥。

```sh
npm ci
npm run typecheck
npm test
npm run export
python -m http.server 3100 --bind 127.0.0.1 --directory apps/app/dist
```

另开终端跑 `python scripts/expo-smoke.py`。旧入口用 `npm run journal` 启动后跑 `python scripts/journal-smoke.py`。两套脚本需要 Chromium 和 Python Playwright，各自使用隔离的浏览器环境。交互开发用 `npm start`。修改分类后跑 `node scripts/taxonomy.mjs` 并一起提交生成的 JSON。

## 已交付及验证边界

- 1.0、1.2 部分完成。npm workspaces、Expo SDK 54、Router、共享 TypeScript 和 Zod、基础 CI。Web、Android、iOS 均可导出。Android/iOS 产物是 Hermes 字节码和资源，未签名、未安装。核心版本 e253058 已通过远程 CI。
- 1.1 旧数据库、向量索引和 15 篇参考稿已不再跟踪，旧镜像不再复制这些稿件。当前工作区保留原文件和仓库外副本。旧提交仍包含它们。已有部署请先备份本地数据，旧服务如需教程，请将私有目录只读挂载到 /app/data/tutorial。
- 1.3、1.5 部分完成。可编辑、复制和删除练习组，支持子标签、方式、时长、感受、比赛信息。进球数可空。周统计只计算已填进球数、练习方式明确且合计至少 20 球的同类组。Expo Web 使用独立 IndexedDB，实测打开后断网记录三组、恢复网络后刷新找回、查询统计、教练切换练习和删除。只保证已保存记录，切勿将预览用作唯一备份。
- 原生端用 expo-sqlite 同事务写入记录和待发变更。Node SQLite 测试覆盖事务回滚、删除标记和内容清理，队列测试覆盖回执顺序。没有连接服务器，不会上传。Expo 页使用本地教练，支持本地选片、回放和标记时间点。Web 版首页提供首次记录、视频、教练和动作示范。旧原型保留在 docs/design/v3/sample.html。导出个人记录和可选模型分类仍在 journal 入口。

## 后续工程计划

1. 在 Android 和 iPhone 上用兼容 SDK 的开发客户端验证 SQLite，飞行模式记三组，强退再开并核对；检查系统深色、大字号和语音键盘。修复真机问题后再生成安装包。当前云端缺 Android SDK、Xcode 和测试设备。
2. 建立 apps/api 和数据库迁移。按访谈的后续决定采用东京区 Supabase Auth、数据库和 Storage，香港 Hono 接口。先实现一次性邀请码、用户隔离、同意书、退出和注销；行为统计默认关闭，90 天清理。不要把服务密钥打进 App。补 Postgres 集成测试和 CI 服务。
3. 给本地库加用户隔离与迁移，确认本地数据归属后再接同步。实现幂等回执、版本与历史、冲突检查、删除、分页、恢复游标。特别测试丢回执后另一台设备写入、重发不得覆盖、跨账号拒绝、离线删除。补导出和恢复后再迁移真实笔记。
4. 继续原生教学资产整合、教练记录管理和视频标注真机验收，完成待审内容的人工审核。复测旧功能，保留旧 MVP 到新端可替代时再打 legacy-poc 标签并退役。
5. 上线前由负责人确认正式包名、东京存储及敏感数据同意书、香港域名与备份地点。通过安全设置配置 Supabase、部署和构建凭据。签名、EAS 上传、TestFlight、正式部署和邀请均未执行。

当前环境的旧文件备份在仓库外，换机器不会自动迁移；用户原始资料应另行保管。
