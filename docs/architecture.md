---
title: AfterSwing 架构基准
aliases: [随挥笔记架构, 仓库结构, 代码分层]
tags: [afterswing/engineering, afterswing/decision]
status: accepted
date: 2026-12-18
---

# AfterSwing 架构基准

**新功能沿用下列七个一级目录。** 先确定谁负责数据、谁做判断、谁向用户呈现，再把改动放进对应模块。私人教练在不同设备、不同模型下应当尊重同一份证据和纠正。

## 目录与职责

```text
afterswing/
├── frontend/
│   ├── app/                 # Expo 路由入口与页面组装
│   ├── src/
│   │   ├── today/           # 首页、练习轮换、本机下次重点
│   │   ├── calendar/        # 月历补记、主题回顾、视频标记和练习回访
│   │   ├── training/        # 训练记录、视频标记、设备存储与同步适配
│   │   ├── coach/           # 教练对话、练习反馈、连接和授权交互
│   │   ├── technique/       # 技术教学、示范与回放
│   │   ├── profile/         # 我的、训练档案、账号与纠错入口
│   │   └── ui/              # 共用组件、字体、颜色与交互反馈
│   ├── assets/              # 字体、图标、首页插画
│   └── journal/             # 独立 Web 试用版
├── backend/
│   ├── coach/               # 云端 Qwen、邀请认证和配额
│   ├── local/               # 本机 Qwen 研发与质量对照
│   └── database/            # 数据库迁移、服务端权限和同步协议
├── core/
│   ├── memory/              # 长期记忆、证据和召回
│   ├── coaching/            # 候选练法、训练建议、模型协议与回退
│   ├── feedback/            # 反馈、纠错、情境和策略调整
│   └── training/            # 训练数据、外部运动事实和统计规则
├── content/
│   ├── wiki/                # 技术知识、教学来源和生成索引
│   ├── motion/              # 动作数据、阶段与时间线
│   ├── media/               # 2D、3D 教学影片、分解图和示意图
│   └── taxonomy/            # 技术分类、稳定编号和训练标签
├── deploy/                  # 部署、发布和环境模板
├── tools/                   # 素材生成、检查和开发工具
│   └── legacy/              # 旧版独立系统归档
├── docs/                    # 产品、设计和工程文档
├── index.html               # Pages 项目入口，由 deploy/package-pages.mjs 生成
├── README.md
├── LICENSE
├── package.json
├── package-lock.json
└── tsconfig.json
```

根目录统一管理 npm 工作区、锁文件、类型检查和脚本入口。`.github/` 等工具配置按平台要求保留。`node_modules/`、`frontend/dist/`、`.review/` 和本机配置不是新的源码层。

## 依赖方向

- **界面和服务分别复用核心。** `frontend` 与 `backend` 通过接口通信，互不导入源码。App 使用 `@afterswing/core`；[邀请服务](../backend/coach/README.md)只带所需的公开规则与卡片索引，不依赖 Expo、React 或用户的笔记库。
- **核心定义规则，内容提供事实材料。** `core` 可以读取 `content` 的公开索引，不从界面、服务、构建工具或设计稿导入业务判断。模型协议可共用，凭据和设备读写由调用端负责。新增问题先查[候选与排除规则](../core/coaching/library.ts)，不要在服务和客户端各写一套。
- **存储按运行位置分开。** [设备适配器](../frontend/src/training/data/)处理 SQLite、IndexedDB、账号切换及离线队列；[数据库迁移](../backend/database/supabase/migrations/)定义云端表、行权限和写入过程。教练服务的邀请库不是个人笔记库。独立 Web 版的记录也不与 Expo 自动合并。
- **工具和发布流程消费上述模块。** `tools` 生成索引、素材并做回归，`deploy` 按[公开清单](../deploy/public-files.mjs)组装导出包。不要反向依赖 `tools/legacy`。Pages 只从项目根 `/afterswing/` 加载 `docs/design/v3/notebook.js`。`prototype.html` 仅兼容旧书签，3D 查看器仍在 `docs/design/v3/` 下；改地址要同时验证构建、旧链接和子路径访问。

`npm test` 会检查[前端、邀请服务和核心的源码依赖](../tools/architecture.test.mjs)，并在[没有 App 的临时目录](../tools/coach-boundary.test.mjs)加载邀请服务，核对它与客户端生成的公开候选是否一致。

## Web 录像复盘的设备边界

1. [回放工具](../frontend/src/training/PoseReview.tsx)在用户点分析后才启动同源 Worker。[资源准备](../deploy/prepare-pose.mjs)负责 SDK、WASM、模型和许可的独立白名单。Expo 导出、独立内测和 Pages 从各自站点的 `frontend/assets/pose/` 加载，不把模型加入离线记球壳。资源不可用时保留原有回放与手标。
2. [逐拍记录](../core/memory/shotArchive.ts)区分本人选择的动作、可用的二维量测、本人感受和教练转述。同一球记最多 12 拍。「这拍参与分析」默认开，不等于同意留图、存骨架或发送。关掉只停用这一拍及依赖它的判断，不否定其他拍或整个技术。
3. `Entry` 会进入备份、复制或同步，不能承载本机图像。Web 沿用 IndexedDB `afterswing-expo` v3 的 `reviews` 和 `frames`。首拍保留旧键，其他拍的图片键再加片段编号。[事务](../frontend/src/training/data/visualJournal.ts)同时维护笔记、图片、引用和复测关系；只改本机复盘不新建同步任务。回退也要保留对多拍记录的读写能力，不能靠清库降级。
4. [直连复查](../core/coaching/visualReview.ts)仅限底线正手三个观察点。照片不经邀请服务或普通文字对话；本次和历史画面要分别允许。模型只提名观察、引用和练习量。[视觉记忆](../core/memory/visualMemory.ts)获准后从有效来源重建，同一技术假设按训练日计，删图会废止跨日引用。详见[录像复盘交接](handoff/visual-review.md)。

## 用自己的 AI 细化计划

已有连接把问题发给指定服务，笔记备份却包含训练原文；两者都不适合交给用户自己选择的聊天窗口。另设一个[手动往返入口](handoff/plan-exchange.md)，原有内置教练、连接和授权不变。

- **出包**：[本机初稿](../core/coaching/planPack.ts)按公开技术名和情境排多项练习。档案、同项训练、反馈和画面摘要按本机授权及本次勾选取用。Web [选帧配图](../frontend/src/coach/PlanAttachments.tsx)还要逐张选择、重新读图和确认；图片不进 JSON。Skill 只读用户交出的快照，没有数据库访问权。
- **回填**：[草稿协议](../core/coaching/planExchange.ts)只收 `exercises` 和／或 `memory`。本机重验当前身份、七个本地日内的凭据、授权、材料与练法限制。对外没有请求号，不能验证同名旧回复的出处。计划由本人采纳；[记忆](../core/memory/planNotes.ts)逐条确认，可由本人关联画面。两者都不写成实练或好评。
- **练后**：[计划执行](../core/training/planRuns.ts)按实际分项生成普通球记，或关联已有球记，不复制原文、不重复计球。`Entry` 的训练数据增添可选 `practiced`（未计球数或按次、轮计）和 `blocks[].serve`（一发、二发、未区分），按原备份、复制和同步路径处理。旧达标数不解释为发球进界。外部服务和主库版本不变。
- **存储与回退**：[独立设备库](../frontend/src/training/data/exchangeJournal.ts)按笔记本保存待回填凭据、采纳的计划、执行关联和本机感受、独立记忆，不进球记备份或同步。写入时比较旧值，兼读旧计划。球记和计划库不是一个事务：先保存球记，关联失败时复用已写记录。原记录改删使旧关联失效。回退要保留新字段和独立数据，不用旧客户端覆盖新记录。

## 一个例子：纠正反手截击建议

教练刚给出一条反手截击建议，球友回复「这条建议不对」。这是纠正判断，不是一次练习失败。改这条行为时，沿着以下路径查：

1. [对话入口](../frontend/src/coach/Conversation.tsx)区分当前提问、练后反馈与纠正；[意图规则](../core/feedback/intent.mjs)识别身体不适等需要优先处理的情况。
2. [情境](../core/feedback/context.mjs)限定反手、来球和练习条件。[策略](../core/feedback/strategy.ts)决定哪些练法应停用。不能仅凭同一卡号停掉正手建议。
3. 当前对话先排除这条建议。若纠正已经入档，[个人模型](../core/memory/personal.ts)从当前账号可见的记录重建证据，[召回](../core/memory/recall.ts)再按问题取用。删掉依据后重新计算，不另存一份难以撤回的模型结论。
4. 内置教练、模型候选和断线回退都要检查排除结果。验证「再问反手」「换问正手」「换页后追问」「撤销纠正」四种情况，分别看建议和原始记录。

> [!IMPORTANT]
> 允许本机参考档案不等于允许模型读取。只有另行授权当前连接，才能发送约定范围的摘要。切换账号、模型或撤权时都要验证隔离；公开技术卡、示范画面和试样数据不能充当个人证据。详见[授权范围](handoff/coach-api.md#训练记忆与授权)。

## 以后怎样扩展

| 需求 | 在哪里改 | 至少验证什么 |
| --- | --- | --- |
| 日历和教练回答同一周的训练量 | 统计口径放 `core/training`，日历与对话只负责呈现 | 跨月、跨年、缺失进球数、不同喂球方式 |
| 增加一种截击示范 | `content` 写卡片和动作，`tools` 生成素材，`frontend/src/technique` 展示 | 稳定 ID、来源许可、正反手与镜像、双主题、2D 和 3D 触球时刻 |
| 接入一种运动记录来源 | `core/training` 定义事实与去重，`frontend` 负责授权与确认；需要云同步才改 `backend/database` | 拒绝授权、重复导入、解绑、删除、换账号，不改写原笔记 |
| 接入另一种模型 | 共用判断留在 `core`，服务凭据和配额留在 `backend`，公开配置由 `deploy` 注入 | 无授权时的请求、取消、断线、非法卡号、被纠正的建议不重现 |

小功能优先放在现有领域内。需要新增一级目录、改变依赖方向或扩大数据可见范围时，先在这里写明现有边界为什么不够、替代方案、迁移和回退方式，再同步更新实现、测试与[开发验收](development.md)。**不要另起一份相互冲突的架构说明。**

[文档导航](README.md) · [产品与路线](product-guide.md) · [领域词汇](GLOSSARY.md)
