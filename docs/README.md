---
title: AfterSwing 文档导航
aliases: [随挥笔记文档, AfterSwing 文档首页]
tags: [afterswing/index]
---

# 随挥笔记 · 文档导航

第一次接手，先读[产品与路线](product-guide.md)，再看[架构基准](architecture.md)。要在本机跑起来，直接看[开发与验收](development.md)。[English guide](README.en.md)

## 按手头的任务找

| 要解决的问题 | 先读这里 |
| --- | --- |
| 新需求归哪个目录？前后端能共用什么？ | [架构与依赖方向](architecture.md) |
| 为什么教练又推荐了我否定过的练法？ | [反馈的含义](GLOSSARY.md) → [记忆与证据](handoff/personal-model.md) |
| 哪些信息会发给模型？怎么连接 Qwen？ | [教练接入与授权](handoff/coach-api.md) · [邀请制服务](../backend/coach/README.md) |
| 怎么复查正手、同条件复测或撤下视频依据？ | [Web 操作、数据边界与复现](handoff/visual-review.md) · [产品参考与实证计划](research/2026-12-27-visual-coaching.md) |
| 离线记录、换账号或外部运动记录怎么处理？ | [本地存储与同步](handoff/sync.md) |
| 怎样新增技术卡或修正一段动作？ | [教学制作与验收](handoff/teaching.md) → [卡片格式](../content/wiki/README.md) · [动作工具](motion/animation-system.md) |
| 哪些页面能实际使用，哪些只是试样？ | [运行入口](../README.md) · [设计与交互稿](design/v3/README.md) |
| 如何复现问题、跑检查、更新公开体验页？ | [开发与验收](development.md) |

## 查原始依据

- **动作**：[质量报告](motion/motion-quality-report.md) · [仍待复核](motion/remaining-issues.md) · [参考资料与帧索引](motion/motion-reference-index.md) · [运动学复核](motion/biomechanics-review.md) · [历次审计](motion/motion-audit.md)。自动检查通过不等于真人教学审核通过。
- **设计**：[V3 原始规范](design/v3/spec.md) · [残影账本](design/v3/explore/afterimage-ledger.md) · [字体试印](design/v3/explore/type-lab/README.md) · [问题关系图](design/v3/issue-map/README.md) · [早期设计 V1](design/visual-v1/design-philosophy.md) / [V2](design/visual-v2/design-philosophy-v2.md)。
- **教学研究**：[定标与逐卡映射](handoff/teaching-history.md) · [运动学习调研](research/2026-12-08-ai-coach-learning.md)。调研中的引用尚未逐条核实。
- **旧系统**：[单用户版与早期检索原型](legacy-mvp.md)。只在维护原部署时使用，不是新 App 的安装步骤。

> [!TIP]
> 用 Obsidian 本地阅读时，可以把**不含私人数据的干净检出**作为库打开，从 `docs/README.md` 开始。文件间用相对 Markdown 链接，GitHub 上也能跳转。无需开启同步或发布。

维护时直接更新对应专题，不另开一份同内容的日期交接。功能取舍写进产品文档，目录或依赖变更写进架构基准，可复现的验证步骤写进开发文档。历史测量、素材来源和许可保留在原专题。
