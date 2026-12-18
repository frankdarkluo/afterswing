---
title: 旧单用户版与早期检索原型
aliases: [Legacy MVP, Open Tennis Backend RAG Handoff]
tags: [afterswing/archive]
status: archived
---

# 旧单用户版与早期检索原型

> [!WARNING]
> 这里只用于维护已有的[单用户系统](../tools/legacy/README.md)。运行新版 [Expo 应用](../README.md)不需要 FastAPI、Chroma 或旧数据库。移动源码不会导入旧笔记，也不要用新服务覆盖原来的数据卷。

## 旧版在做什么

所有者导入教程，核对原文后发布技术 Wiki，选择一张训练卡，练后保存观察。助手可以生成带出处的个人 Wiki，但技术修改只能保存为草稿，由本人决定是否发布。回滚会产生一个新版本；编译失败不影响原始记录。术语见[旧版词汇](GLOSSARY.md#旧版术语)。

| 维护任务 | 入口与注意事项 |
| --- | --- |
| 升级或恢复 | 先核对 Compose 项目、卷、路径和浏览器内草稿，再按[备份与恢复](../tools/legacy/deploy/README.md#backup-and-restore)复制 SQLite 并恢复到**新文件**。启动会执行迁移；看到空库先停下来检查挂载。 |
| 运行后端 | 从 `tools/legacy/backend/` 按 [FastAPI 说明](../tools/legacy/backend/README.md)安装并启动。开发时优先使用仓库外的新数据库绝对路径。私人教程只读挂载，导入不等于批准。 |
| 运行前端 | 在另一个终端进入 `tools/legacy/frontend/`，按 [Next.js 说明](../tools/legacy/frontend/README.md)启动。两端的所有者配置和 `PUBLIC_ORIGIN` 必须一致。凭据只在服务端，不能放入 `NEXT_PUBLIC_*`。 |
| 配置公网入口 | 见[原部署与持久化说明](../tools/legacy/deploy/README.md)。只让 HTTPS 入口对外；数据库、索引、来源快照和备份不公开。 |
| 回归 | 分别运行[后端检查](../tools/legacy/backend/README.md#tests-and-backup)与[前端检查](../tools/legacy/frontend/README.md#checks)，再用合成数据走一遍导入、审核、采纳、反馈、重试和恢复。根目录 `npm test` 不代替这两套检查。 |

## 数据与权限

- **不覆盖原文**：重复提交只允许相同编号和内容重放。明确保存到本机的页面与训练卡带来源；草稿不会随重连自动上传。收到对应回执并保存到本地后才移除草稿。登录保护不能擦除其他设备的离线副本。
- **显式启用生成**：普通阅读和记录无需模型。`AGENT_ENABLED` 控制生成，`ALLOW_PERSONAL_MODEL_CONTEXT` 单独控制个人材料能否送给模型。提问还要看逐次授权；自动编译个人 Wiki 需要服务端许可。失败时保留原文和重试入口。
- **两份索引分开**：可选的 `SEMANTIC_INDEX_ENABLED` 用独立集合索引已批准技术依据和获准的个人原文，不把未审草稿或模型摘要算成证据。未启用、尚未就绪或失败时明确显示文本检索。旧 CLI 使用 `CHROMA_DB_PATH` 指向的教程索引，不与该集合互换。

## 2026 年 5 月的 Open Tennis 原型

`calvinkawai/open-tennis` 的 `guoqing` 分支在 `07c53c1` 做过一次后端验证：把教程拆成技术要点和分段，结合向量距离、关键词和来源去重选片段，由 Gemini 生成结构化练习计划，按需存入 SQLite。原记录中的 58 个片段、`/api/v1/plans` 和临时数据库测试只描述当时的实验，不是当前 AfterSwing 的 API、内容数量或运行前提。

原始英文交接及当时的命令可只读追溯：`git show 45ed768:docs/open-tennis-handoff-2026-05-22.md`。请勿在现有索引上复跑历史重建命令。

[文档导航](README.md) · [当前架构](architecture.md)
