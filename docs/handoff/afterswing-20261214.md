# AfterSwing 交接 · 2026-12-14

> 最新应用同步入口见 [MSRA 教练与网页交接](msra-coach-sync.md)。
> 首页发布与服务器动作复核见 [首页与动作逐帧交接](home-motion-20261214.md)。
> 后续进度见 [P0-3C 验收与 P0-3D 接手入口](personal-model.md)。本文保留同步和外部训练导入的历史验收记录。
> 下文的 `auth.ts`、`supabase.ts` 和 `sync.ts` 已退役。登录与同步请以[当前说明](sync.md)、`cloud.ts`、`replica.ts` 和 `useNotebook.ts` 为准。

## 当前基线

- 仓库：`/data/v-guoqingluo/afterswing`
- 开发分支：直接使用 `main`，不要另建工作分支。
- 本轮从已验证本地提交 `c450ed3 Complete local-first sync and external training facts` 与并发 `origin/main` 提交 `077a76c Integrate quick training notes and coaching feedback, add local-first sync and refresh Pages` 的 merge 收口。
- 本 handoff 随本轮 P0-3A + C2 + P0-3B 核心变更一起提交；云端接手时以 `origin/main` 最新提交为准，并先执行 `git log -1 --oneline` 确认最终 merge commit。
- `.env.local` 已被 `.gitignore` 忽略。Supabase URL、anon key、service-role key、用户私人资料都不可提交。
- 用户已明确授权两个设计 PDF 与本轮核心变更一起提交：
  - `docs/design/AfterSwing-Player-Guide.pdf`
  - `docs/design/AfterSwing-Product-Brief.pdf`

## 产品定位

AfterSwing 是 Personal Agent 在网球训练场景中的垂直实现，但用户不需要理解 Personal Agent、Knowledge Graph、Strategy Memory 等技术概念。

核心用户：
- NTRP 2.5–4.0 成年业余球友。
- 自己练和有固定教练的人都属于核心用户。
- 有固定教练时，以真人教练要求为准；AI 主要帮助记录、执行和两次课之间的训练。
- 零基础、青少年、职业/校队选手、只需要比赛统计/自动剪辑的人当前不专门设计。

产品原则：
- 用复杂技术做简单产品。
- 能自动得到的信息，不让用户重复填写。
- 只追问会显著改变建议的问题。
- 默认一次只给一个主建议，但不剥夺选择权。
- AI 建议必须经过后续训练结果校准。
- 能力向下变深，用户操作不要横向变多。

用户可感知的三层：
1. 表层：轻量训练笔记。
2. 中层：能利用历史提供针对性建议的 AI 教练。
3. 底层：持续更新、纠正、校准对用户理解的 Personal Agent。

姿态分析、视频分析、健康/手表数据、Supabase、长期 Personal Model 都是上述三层的证据和基础设施，不应各自长成复杂的新入口。

## 已完成：P0-1 本地训练记录

已经验证：
- `npm ci`
- TypeScript typecheck
- 74/74 tests
- Web / iOS / Android Expo export
- Expo Web 真实浏览器主流程

曾真实验证的核心操作：
- 新建训练并保存。
- 训练组数据累计。
- 非法数量校验。
- 复制上一组。
- 刷新后本地数据保留。
- 今日统计/摘要恢复。
- 问教练。
- 给建议负反馈后保持上下文连续。
- 删除记录并同步更新界面/统计。

本地记录必须始终先成功，不依赖网络或云端。

## 已完成：P0-2 最小 Personal Model 与训练反馈闭环

最终目标闭环：

`训练原话 → 一个主建议 → 实际执行 → 用户反馈 → 更新个人认识 → 同主题下一次建议发生变化`

已经实现/验证的关键行为：
- 原始训练记录属于事实层，AI 推断不能覆盖用户原话。
- 教练默认给一个主建议。
- 教练能利用已有训练、历史反馈和个人档案。
- 建议后允许记录反馈，例如“有帮助 / 没帮助 / 还不确定 / 没做”等。
- 同主题再次提问时，会读取之前反馈。
- 已验证过“正手老下网”第一次建议与用户标记“没帮助”后的下一次建议发生变化，不只是复述聊天历史。

“我的”产品边界：
默认只暴露用户天然理解、会影响建议、值得自己维护的信息：
- NTRP
- 球龄
- 持拍手
- 反拍技术（单反/双反）
- 当前目标
- 是否有固定教练
- 必要时可记录教练当前要求

不要把后台 Personal Model 做成复杂用户画像面板。

“记一笔”产品边界：
- 自然语言优先，例如“今天打得怎么样？”
- 保存清楚的训练记录本身就是完整操作终点，不强迫经过 AI。
- 比分/对手只在比赛场景重点出现。
- 场地、陪练/教练等次要信息按需折叠或从上下文自动获得。
- 不要默认摆一整张类似数据库的表单。
- “整体感受 1–5”之类用户不清楚用途的裸字段应避免。

技术卡：
- 参考资料默认折叠，需要时再展开。
- 3D、辅助操作、来源信息不要同时抢主注意力。
- 保留 V3 总体美学和现有技术分类体系。

## 已落地并推送的最近改动

提交：
`0372562 Refine personal coaching flows and prepare local-first sync`

提交前确认：
- typecheck 通过。
- 74/74 tests 通过。
- Expo Web / iOS / Android export 通过。
- `.env.local` 与 Supabase 密钥未进 Git。

该提交包含：
- P0-2 教练/反馈/Personal Modeling 相关数据结构和 UI 收敛。
- `apps/app/src/Editor.tsx`
- `apps/app/src/Technique.tsx`
- `apps/app/src/app/index.tsx`
- `apps/app/src/data/types.ts`
- Supabase local-first 所需的依赖与准备代码。
- `docs/product-guide.md`
- `.gitignore` 安全规则等相关修改。

接手时必须重新检查实际 `git status` 和当前远端，因为后续可能已有新提交，不要只依赖本文的点时间状态。

## P0-3A Supabase local-first · 当前实现状态（2026-12-14）

### C2“我的”已进入正式 App 代码

当前实现：
- 基础资料默认压成一行阅读态：`NTRP · 球龄 · 持拍手 · 反拍`，编辑降到第二层。
- 保留“当前目标”。
- “最近在练”只从真实 coach turn 中选择已有 lesson，且排除已否定、已判定“没帮助”或已进入“有帮助”的条目。
- “已验证有效”只展示用户明确反馈“有帮助”的 lesson，不凭空生成。
- “教练”仅在 `hasCoach` 且存在 `coachNote` 时出现。
- 移除了“我的”页面中的同步后台状态和原“每周练习”统计，避免把基础设施和次要指标放进个人首页。

主要文件：
- `apps/app/src/app/index.tsx`

### P0-3A 代码进度

已写入代码：
- Native SQLite durable outbox：本地 entry 与 outgoing change 在事务中写入。
- Web IndexedDB durable outbox：entry + pending change 使用同一 readwrite transaction。
- 同一 record 连续本地编辑会替换尚未发送的 pending change，保留该 record 的远端 `baseVersion`。
- pending change 保存 `changeId`、`baseVersion`、`attempts`、`retryAt`。
- retry 使用指数 backoff，最高 60 秒。
- acknowledgement 校验 change id 后才移除对应 pending change。
- pull page 与 cursor 在同一本地事务中应用。
- pull 不静默覆盖仍有 pending change 的本地事实。
- 删除以远端 tombstone 表示；云端禁止普通 update resurrect 已删除 record。
- App 启动和本地保存后均 best-effort 调用后台同步；本地写入仍是成功边界，云同步失败不会回滚本地记录。
- Supabase client 只读取 `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY`，没有 service-role key。
- 已写 Magic Link 方法。
- 已新增 Supabase migration，包含 `records`、`sync_changes`、RLS、`push_changes` RPC、`pull_changes` RPC、版本冲突检测和 tombstone 保护。
- 已新增 local sync 单测源码，覆盖 coalescing、delete base version、retry delay、ack receipt 和失败重试状态。

主要文件：
- `packages/core/src/local.ts`
- `packages/core/src/local.test.ts`
- `apps/app/src/data/store.ts`
- `apps/app/src/data/store.web.ts`
- `apps/app/src/data/supabase.ts`
- `apps/app/src/data/sync.ts`
- `apps/app/src/data/auth.ts`
- `supabase/migrations/20261214_local_sync.sql`

### 验收状态必须严格区分

#### 代码完成
上述 C2 与 P0-3A 基础代码已经写入工作区，但在运行完整测试前不得宣称 P0-3A 已完成验收。

#### 本地静态检查
- VS Code diagnostics：当前工作区 Error 数为 0。
- `git diff --check`：通过。
- 当前 shell 环境找不到 `node` 与 `npm`，因此本轮无法真实执行：
  - `npm run typecheck`
  - `npm test`
  - `npm run export`
  - browser smoke
  - auth/sync runtime smoke
- 因此不能沿用 P0-2 的历史 74/74 结果冒充本轮结果。

#### 真实 Supabase 项目验收
尚未完成。
- 当前 `.env.local` 未检测到 `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY`。
- 当前 shell 也没有 `supabase` CLI。
- migration/RLS/RPC 尚未实际应用到远端测试项目。
- Magic Link、设备 A push、设备 B pull、RLS 隔离、跨设备 tombstone 尚未做真实项目联调。

真实项目联调前唯一需要补齐的外部条件是：提供测试 Supabase 项目的 public URL + anon key，并在可运行 Supabase migration 的环境中应用 `supabase/migrations/20261214_local_sync.sql`。不得把 service-role key 放进客户端或 Git。

## 下一阶段：P0-3A Supabase local-first

这是接下来最优先的工程任务；当前重点已经从“从零实现”切换为运行时测试、修复和真实 Supabase 联调。

### 目标

云端只解决：
- 数据归属。
- 跨设备恢复/同步。
- 后续 Personal Agent 长期历史。

它不能成为“记一笔”的前置条件。

### 建议模块

#### 1. 本地持久化 + durable outbox

Web：
- IndexedDB/local DB 继续做第一写入点。
- 在现有 store 层增加持久化 outbox。

Native：
- Expo SQLite 继续做第一写入点。
- outbox 必须存 SQLite，不能只存在 JS 内存。

建议 queue item 至少包含：
- `change_id`
- `entity_type`
- `entity_id`
- `operation` (`upsert` / `delete`)
- `payload`
- `created_at`
- `attempt_count`
- `next_attempt_at`
- `last_error`

要求：
- 本地数据与 outgoing change 尽可能原子提交。
- App 重启后未发送 change 仍存在。
- 远端成功后才 acknowledge。
- retry/backoff，不能网络抖动就丢数据。

重点检查/扩展：
- `packages/core/src/local.ts`
- `apps/app/src/data/store.web.ts`
- `apps/app/src/data/store.ts`
- 同步 adapter / queue 相关新增文件

#### 2. Supabase schema

第一版只建最小映射，不提前设计庞大的 Personal Graph。

建议至少覆盖：
- profile / explicit user facts
- training entries
- coach turns
- intervention/feedback information
- tombstone/delete state
- sync revision/timestamps

每条用户数据必须绑定 `user_id`。

AI 候选判断不要和用户明确事实混在同一不可区分字段里。

#### 3. RLS

Supabase 所有个人表开启 Row Level Security。

基本原则：
- authenticated user 只能 select/insert/update/delete 其 `user_id = auth.uid()` 的数据。
- 客户端永远不使用 `service_role`。
- service-role 只允许未来可信服务端环境使用，而且不得进客户端仓库。

必须增加可检查的 migration/SQL，而不是只在 Dashboard 手工点配置后没有代码记录。

#### 4. Magic Link

第一批用户只做邮箱验证码/Magic Link，暂时不做同时支持 Apple/Google/微信/密码体系。

账号的目的：
- 跨设备恢复。
- 数据归属。

不要让“注册账号”压过“记一笔”成为第一屏主流程。

未登录仍然可以本地完整使用 P0-2。

#### 5. push / pull / merge

Local-first：
1. 用户操作先本地成功。
2. UI 立即完成。
3. 后台 push outbox。
4. 再 pull 远端变化。
5. merge 不得静默覆盖用户记录。

冲突原则：
- 用户原始训练原话、本地新编辑属于高保护事实。
- 不允许简单 last-write-wins 静默改写用户原话。
- 至少依据版本/revision/updated_at 检出冲突。
- 无法安全自动合并时保存双方或标记冲突，不要悄悄丢一方。

#### 6. 删除

删除使用 tombstone，保证多设备传播。

要求：
- 本机删除立即消失。
- tombstone 入 outbox。
- 云端收到删除。
- 另一设备 pull 后同步删除。
- 避免旧设备重新上传已删除对象。

#### 7. 退化行为

必须测试：
- 未登录。
- airplane/offline。
- Supabase DNS/network failure。
- token 过期。
- push 一半失败。
- 重启恢复 outbox。

无论哪种情况，P0-2 本地记录/教练/反馈闭环都不能失效。

### P0-3A 完成定义

不能只以“安装了 Supabase SDK”判断完成。

至少：
- schema/migration 有代码。
- RLS 有代码且规则可验证。
- Magic Link 可以使用或清楚区分真实项目凭据尚未应用的阻断。
- Web durable outbox。
- Native durable outbox。
- push/pull。
- tombstone。
- retry/backoff。
- conflict detection/protection。
- offline/unauthenticated fallback。
- typecheck。
- unit/integration tests。
- Expo Web/iOS/Android export。
- browser smoke。
- 如果已有真实 Supabase 项目权限，完成真实项目 migration/连通测试；如果没有，只把这一项写为未完成，不影响其余代码完成。

## P0-3A 最终验收状态（2026-12-14）

P0-3A 的 local-first sync 主链路已经完成真实项目验收，可以进入 P0-3B。

已通过：
- TypeScript typecheck。
- 本地自动测试；P0-3B 已覆盖 External Training Facts、provider 输入校验、关联/候选关联、断开关联、幂等批量导入与 import planning；当前完整测试为 102/102 全绿。
- Expo Web / iOS / Android export。
- Expo browser smoke，包括 C2“我的”正式结构。
- 真实 Supabase migration。
- 两个独立测试用户的真实 authenticated session。
- A push → A 第二客户端 pull。
- RLS：B 不能读取或修改 A 的记录。
- 正确 `base_version` 更新。
- stale `base_version` 冲突拒绝，且不会覆盖远端正确版本。
- tombstone 写入与跨客户端 pull。
- stale device 不能复活已经删除的记录。
- `change_id` 幂等。
- tombstone 的跨用户 RLS 隔离。
- 真实项目验收已固化为 `scripts/supabase-p03a-integration.py`，只读取 `.env.local` 中 public Supabase 配置及两个专用测试用户凭据；不需要、也不得使用 service-role key。
- `.env.local` 由 `.gitignore` 忽略；tracked secret scan 已通过。

Auth 产品路径单独记录：
- 默认 Supabase Magic Link 邮件在当前默认邮件服务下出现过 `otp_expired`，不能宣称该交互已通过。
- 已确认 Redirect URLs 正确，且 Auth 本身、authenticated session、RLS、sync 已由双测试用户真实验证。
- 当前项目默认邮件模板只有配置 Custom SMTP 后才能编辑；本阶段明确不为了 P0-3A 引入 Custom SMTP。
- 代码保留 6 位 Email OTP 支持，后续配置生产邮件能力时再完成最终产品化 Auth 验收；这不再阻断已经通过的 P0-3A sync/RLS 基础层。

## P0-3B 运动/健康数据导入

P0-3A sync/RLS 已稳定并完成真实项目验收。P0-3B ExternalTrainingFact 已完成首轮实现与验收，可以进入 P0-3C。

P0-3B 收口状态（2026-12-14）：
- `ExternalTrainingFact` 已成为独立 Entry，并复用现有 local-first store / durable outbox / Supabase sync。
- provider 输入已完成规范化与校验，使用 `source + externalId` 作为稳定外部去重键。
- provider refresh 保持已持久化 fact 的本地 ID；同 key 新 provider 值可以覆盖旧 provider 值。
- `importedAt` 仅记录观测时间，不作为 provider 内容变化；因此完全相同的后续重复导入仍保持 no-op。
- 自动关联仅在唯一可信 Training 候选时落 `linked`；多个候选保持 `candidate`，不保存猜测的 training ID。
- 已有用户关联属于用户状态，provider refresh 不会静默改写；用户手动 disconnect 后也不会因下一次 refresh 被自动重新关联。
- 删除 ExternalTrainingFact 只产生该外部事实自身的 tombstone，不修改或删除用户自己的 Training。
- App 数据层已有批量 import planning / persistence / disconnect / delete 路径。
- P0-3A 真实 Supabase 双用户回归、RLS、conflict、tombstone、stale-device 防复活与幂等 change_id 均继续作为回归门禁。
- Custom SMTP 暂不配置；默认 Magic Link 的 `otp_expired` 是独立产品 Auth 待办，不阻断已验证的 sync/RLS 基础层。

产品定位：External Training Facts。

来源可以逐步支持：
- Apple Health / HealthKit
- 华为健康生态
- 小米运动健康生态
- 其他可导入运动记录

这些数据不是新的复杂入口，而是自动补充现有训练记录。

第一版统一内部结构为 `ExternalTrainingFact`。第一批 core 实现已经开始落地：

- `source`
- `externalId`
- `startedAt`
- `endedAt`
- 可选 `durationMinutes`
- 可选 `heartRateAvg`
- 可选 `heartRateMax`
- 可选 `energyKcal`
- 可选 `sport`
- 可选 `raw`

当前已经实现并测试：
- provider 输入规范化：统一生成稳定本地 ID、`importedAt` 和初始 `unlinked` 状态。
- provider 输入入库前校验：拒绝空 external ID、空活动类型、非法时间、负时长/距离/热量、无效心率以及平均心率高于最高心率。
- 用 `source + externalId` 形成稳定去重键；同一导入时刻 provider 返回更新值时允许新事实覆盖旧事实，但真正完全相同的重复导入不会产生冗余 write。
- 自动匹配已有 Training：唯一可信近邻直接 `linked`；多个近似候选保持 `candidate`，不保存猜测的 training ID；无可靠候选保持 `unlinked`。
- 用户可以断开已有 ExternalTrainingFact 关联，断开不会修改原始 Training。
- 已实现幂等批量 import planning，区分 `writes` 与 `unchanged`；同 key 的本轮 provider refresh 即使 `importedAt` 相同也允许新值覆盖旧值，而内容真正相同的重复导入仍归入 `unchanged`、不制造冗余 write。
- App 数据层已有 `apps/app/src/data/external.ts`，批量导入复用现有 local-first store/outbox/sync；删除导入事实只为该 ExternalTrainingFact 产生 tombstone，不会删除或修改用户自己的 Training。
- P0-3A 的真实 Supabase 双用户回归继续通过，并已固化为 `scripts/supabase-p03a-integration.py` / `npm run test:supabase`。
- 外部事实保持独立，不覆盖用户自己的 `Training` 原话。
- 时间匹配只有唯一、足够接近的训练记录时才自动链接。
- 多个训练都同样接近时返回 `candidate`，不擅自决定。
- 距离太远或时间无效时保持 `unlinked`。
- `Entry` 已扩展为可持久化 `ExternalTrainingFact`，因此沿用现有 local-first store / outbox / sync 层，而不是另造第二套存储。
- `duration_seconds`
- `activity_type`
- `heart_rate_avg/max`（有则存）
- `calories`（有则存）
- `distance`（适用时）
- `raw_metadata_digest`
- `linked_training_id`
- `imported_at`

要求：
- 导入幂等，依赖 `source + external_id` 去重。
- 不能覆盖用户自己写的原始训练笔记。
- 自动匹配现有训练时保留来源。
- 匹配不确定时允许“候选关联”，不要伪装成事实。
- 用户可断开来源并删除导入的数据。
- 隐私权限按最小范围申请。

先研究各平台真实 API 能力和限制，再决定实现顺序；不要假设华为/小米与 HealthKit 有相同开放权限。

## P0-3C 丰富长期 Personal Model

在同步和外部事实稳定后做。

目标不是堆 memory，而是学习“什么对这个具体的人有效”。

建议明确分层：

### Explicit facts
用户明确提供/确认：
- NTRP
- 球龄
- 持拍手
- 反拍类型
- 当前目标
- 是否固定教练
- 教练明确要求

### Observations
训练/视频/健康数据的可验证观察。

### Hypotheses
AI 的候选原因：
- claim
- evidence refs
- confidence
- status (`candidate`, `supported`, `rejected`)
- created/updated timestamps

### Intervention response
- 给过什么建议/练习/口令
- 用户是否执行
- 结果如何
- 在什么上下文下有效/无效

### Strategy memory
只保存有足够证据的“对这个人有效的方式”，并允许后续反例推翻。

必须支持 Belief Revision：
- 新证据降低旧假设置信度。
- 用户纠正优先。
- 真人教练明确要求优先于 AI 冲突建议。
- 不保存“用户内心一定怎么想”之类不可验证结论。

用户前台不需要看到这一整套数据结构；只在需要时展示依据和可纠正信息。

## P0-3D 姿态/视频证据

定位：证据模块，不是第四层产品。

建议流程：
1. 用户已有视频或选择视频。
2. 提取可验证的动作/时间点/关键帧。
3. 将 observation 接到已有技术卡与 Personal Model。
4. 教练用它来缩小候选原因。
5. 用户仍然只看到少量最值得先改的东西。

未来可接：
- pose/keypoint
- stroke phase detection
- contact timing
- stance / shoulder / hip / racket-side evidence
- 与现有 3D/2D 技术卡映射

原则：
- 姿态模型输出是 observation，不自动变成“根本原因”。
- 技术诊断必须保留置信度和证据。
- 不为了展示 AI 能力把骨架、坐标和模型指标全部堆给普通用户。

## 页面继续收敛

### 今天
第一屏只强调最快完成核心任务：
- “今天打得怎么样？”
- “+ 记一笔”
- 最近记录/继续上次
- 问教练可作为第二任务

首次用户应在 30–60 秒完成一次有价值循环。

### 日历
终点是回顾训练事实，不是装饰性统计。

以后健康/手表数据可进入同一时间线，但必须能区分来源。

### +
作为最快记录入口，而不是复杂表单入口。

### 教练
- 不知道练什么：一个优先事项。
- 用户已有教练计划：帮助执行，不重写计划。
- 用户主动要原理：可以展开。
- 用户只想记录：保持安静。

### 我的
C2 已定为正式产品结构：
- 顶部基础资料压成一行小号 metadata：`NTRP · 球龄 · 持拍手 · 反拍`。
- 默认阅读态；资料编辑降到第二层操作。
- 当前目标：用户明确目标，可编辑。
- 最近在练：仅在已有真实 coach lesson/训练依据时出现。
- 已验证有效：仅在用户明确反馈“有帮助”等真实执行反馈支持时出现。
- 教练：只有 `hasCoach` 且存在教练要求时出现；真人教练要求优先。

Memory、置信度、Supabase、同步队列、RPC 等后台概念不放到“我的”。其他 Personal Model 信息只在确实对用户有价值且有真实依据时条件展示。

### 技术卡
- 主建议优先。
- 参考资料默认折叠。
- 3D/2D 是解释手段，不抢占主要行动。
- 有存疑内容时明确状态，不伪装成确定结论。

## 测试与验收

任何阶段结束都至少运行：
- `npm run typecheck`
- `npm test`
- `npm run export`

P0-2 基线曾达到：
- typecheck pass
- 74/74 tests pass
- Web/iOS/Android export pass
- browser smoke pass

P0-3A 新增建议测试：

### local-first
- local write succeeds with network unavailable
- outbox survives restart
- retry does not duplicate
- acknowledge only after remote success

### auth/RLS
- anonymous/local mode works
- user A cannot read/write user B
- token expiry degrades safely

### sync
- push create/update
- pull remote update
- concurrent changes detected
- tombstone propagation
- stale device cannot resurrect deleted row

### Personal Agent regression
- original text unchanged
- negative intervention feedback changes later recommendation
- user correction overrides model hypothesis
- coach requirement takes precedence

## 目前不要做

- 不为了技术展示增加新页面。
- 不把 Supabase 变成“记一笔”的依赖。
- 不重写 V3 设计语言。
- 不一次支持所有社交登录方式。
- 不提前做巨大知识图谱/Personal Model schema。
- 不把健康数据或姿态数据当作诊断结论。
- 不提交 `.env.local`、service-role key 或用户真人数据。
- 不未经确认提交当前两个未跟踪 PDF。

## 建议下一位 agent 的起手顺序

1. `git status` + `git fetch origin`，确认当前 main 是否仍以 `0372562` 为基线；有更新就先读新提交。
2. 读 `docs/product-guide.md`、`docs/handoff/msra-p0-2.md`、本文件。
3. 检查现有 Supabase/local sync 文件和 tests，不重复已经做完的模块。
4. 完成 P0-3A durable outbox + schema/RLS + Magic Link + push/pull + tombstone + conflict/retry。
5. 在没有网络/未登录条件下回归 P0-2。
6. 跑 typecheck/tests/export/browser smoke。
7. 有真实 Supabase 凭据权限时再应用 migration 并做真实项目连通测试。
8. P0-3A 过线后才进入 P0-3B。
9. P0-3B 完成后再 P0-3C，最后 P0-3D。

## Handoff 生命周期

AfterSwing 的 handoff 统一放在：

`/data/v-guoqingluo/afterswing/docs/handoff/`

尚未完成或下一阶段仍依赖的 handoff 保留。

当 handoff 描述的工作已经完整实现、测试和验收，而且不再被后续工作引用时，可以删除，避免目录积累失效历史说明。

本文件本身在上述 P0-3A/B/C/D 全部完成并形成新的长期文档后即可删除。

## 云端环境接手入口

以下内容用于 ChatGPT / 其他云端 coding agent 只通过 GitHub commit 接手，不依赖本机历史会话。

### 接手基线

- 分支：`main`。
- 本轮基线提交之前为 `0372562 Refine personal coaching flows and prepare local-first sync`。
- 本轮要提交的是该基线之后已经实际完成并验收的 P0-3A + C2 + P0-3B 核心变更。
- `.env.local`、两个 Supabase 测试用户凭据以及任何密钥都不进入 Git。
- `docs/design/AfterSwing-Player-Guide.pdf` 和 `docs/design/AfterSwing-Product-Brief.pdf` 当前只是本地未跟踪设计资产，不属于本轮核心代码提交，云端接手不要依赖它们。
- 不要把默认 Supabase Magic Link 的 `otp_expired` 误写为已修复。它是独立产品 Auth 待办；本轮没有为了它配置 Custom SMTP。

### 已完成：C2“我的”

正式页面已经收敛为：
- 顶部基础资料阅读态：NTRP、球龄、持拍手、反拍。
- 编辑资料进入第二层。
- 当前目标。
- 最近在练：只来自真实、尚未被否定或完成反馈的 coach lesson。
- 已验证有效：只来自用户明确反馈“有帮助”的 lesson。
- 固定教练信息只在 `hasCoach` 且真实存在教练信息时出现。
- 不在“我的”展示 sync、RPC、置信度等后台概念，也移除了旧的“每周练习”展示。

### 已完成：P0-3A local-first Supabase sync

核心实现包括：
- SQLite / IndexedDB local-first Entry 存储。
- entry 与 durable outbox change 同事务。
- 同 record 未发送变更 coalescing，同时同 change ID 仍受唯一约束保护。
- base version、retry attempts、retryAt、指数退避。
- pull cursor / sync state。
- remote page 原子应用。
- tombstone。
- Supabase `records`、`applied_changes`、RLS、`push_changes`、`pull_changes` migration。
- authenticated push/pull。
- stale `base_version` 冲突保护。
- `change_id` 幂等。
- stale device 删除后不可复活。
- Web / Native store 均接入 sync。
- Email Auth 代码保留 Magic Link redirect 与 6 位 OTP 支持。

真实测试项目已经验证：
- 两个独立测试用户 password authentication。
- A push -> A 第二客户端 pull。
- B 不能读取 A。
- B 不能修改 A。
- 正确 base_version 更新成功。
- stale base_version 被拒绝且远端正确版本不被覆盖。
- tombstone push / pull。
- stale device 无法复活删除记录。
- change_id 幂等。
- tombstone 跨用户 RLS 隔离。

上述真实项目回归已固化为：
- `scripts/supabase-p03a-integration.py`
- `npm run test:supabase`

它只读取本地 `.env.local` 的 public Supabase 配置和专用测试用户凭据，不使用 service-role key。

### Auth 尚未完成的独立待办

默认 Supabase 邮件服务下，Magic Link 曾真实返回：
`error=access_denied&error_code=otp_expired`

已确认：
- Redirect URLs 配置正确。
- authenticated session / RLS / sync 本身均由双测试用户真实验证。
- 当前默认邮件模板需要配置 Custom SMTP 后才能编辑，因此本阶段明确不因为 P0-3A 配 SMTP。
- 代码已经保留 6 位 Email OTP 验证支持。

因此后续应把“生产 Auth 邮件最终验收”作为独立待办，不要回退或阻断已经验收通过的 sync/RLS 基础层。

### 已完成：P0-3B ExternalTrainingFact

已经实现：
- 独立 `ExternalTrainingFact` Entry，复用 P0-3A local-first store / durable outbox / Supabase sync。
- provider 输入规范化。
- provider 输入校验。
- `source + externalId` 稳定去重键。
- provider refresh 保持已持久化 fact 的本地 ID。
- 同 key 新 provider 内容可覆盖旧 provider 内容。
- `importedAt` 只是观测时间，不把“时间变了但内容相同”误判成 provider 内容变化。
- 真正重复导入保持 no-op，不产生冗余 write。
- 唯一可信 Training 候选自动 `linked`。
- 多个候选只标记 `candidate`，不保存猜测的 training ID。
- 无可靠候选保持 `unlinked`。
- 已有用户关联属于用户状态，provider refresh 不静默改写。
- 用户手动 disconnect 后，后续 refresh 不会自动重新关联。
- 删除 ExternalTrainingFact 只产生该 fact 的 tombstone，不修改或删除用户自己的 Training。
- App 数据层已有 batch import planning / persistence / disconnect / delete 路径。

### 当前验收基线

在本轮最终收口时必须保持：
- `tsc --noEmit` 通过。
- 完整 Node tests 102/102 全绿。云端接手后仍应在实际 commit 上重新执行，不要仅依赖历史结果。
- `python3 scripts/supabase-p03a-integration.py` 真实双用户回归通过。
- Expo Web / iOS / Android export 通过。
- Expo browser smoke 通过。
- `git diff --check` 通过。
- tracked secret scan 通过。
- `.env.local` 被 `.gitignore` 忽略。

### 2026-12-14 最终 merge 收口验收

本轮语义整合了 4 个冲突文件：
- `apps/app/src/app/index.tsx`
- `apps/app/src/data/store.ts`
- `apps/app/src/data/store.web.ts`
- `scripts/expo-smoke.py`

整合结果以 `replica.ts` + `useNotebook.ts` + `cloud.ts` 作为统一 local-first/sync 架构，移除已被取代的 `apps/app/src/data/sync.ts`，同时保留 C2“我的”、快速训练笔记、教练反馈和 P0-3B ExternalTrainingFact。Supabase `entity_type` 已允许 `external-training`，ExternalTrainingFact 复用同一 replica/outbox/sync 路径。

最终提交前实际验收：
- `npm ci` 成功。
- `npm run typecheck` 通过。
- `npm test`：102/102 通过。
- `python3 scripts/supabase-p03a-integration.py`：双用户真实 Supabase sync/RLS 全部通过。
- Expo Web / iOS / Android 三平台 export 通过。
- Expo Web browser smoke 通过。
- Pages 子路径 browser smoke 通过。
- 专用 loopback 构建的 Auth SDK smoke 通过：Email OTP、PKCE callback、guest isolation、显式 copy、logout。
- `git diff --check` 通过。
- tracked secret scan 通过；`.env.local` 继续被忽略。
- 两个设计 PDF 已由用户明确授权纳入核心 merge commit。

Auth 产品待办保持不变：默认 Supabase Magic Link 的 `otp_expired` / Custom SMTP 属于独立生产 Auth 待办，不阻断已真实验收的 P0-3A sync/RLS 基础层。

### 下一步：P0-3C 丰富长期 Personal Model

下一阶段不是继续增加入口，而是在已经稳定的 Training、coach feedback、ExternalTrainingFact 和 sync 基础上建立可修正的长期 Personal Model。

建议首先实现 core 数据模型与纯函数测试，再接 UI。至少分为：

1. **Explicit facts**
   - NTRP
   - 球龄
   - 持拍手
   - 反拍类型
   - 当前目标
   - 是否固定教练
   - 真人教练明确要求

2. **Observations**
   - 训练记录可验证事实
   - ExternalTrainingFact
   - 未来视频/姿态产生的可验证 observation
   - 必须保存 evidence refs，不能把 observation 自动升级成原因

3. **Hypotheses**
   - claim
   - evidence refs
   - confidence
   - status: `candidate | supported | rejected`
   - created / updated timestamps

4. **Intervention response**
   - 给过什么建议、练习或场上口令
   - 用户是否执行
   - 结果如何
   - 什么上下文下有效或无效

5. **Strategy memory**
   - 只保存有足够证据的“什么对这个具体用户有效”
   - 必须允许后续反例推翻

P0-3C 的硬规则：
- 必须支持 belief revision。
- 新证据可以降低旧 hypothesis confidence。
- 用户明确纠正优先。
- 真人教练明确要求优先于冲突的 AI 建议。
- 不保存“用户内心一定怎么想”等不可验证结论。
- 前台不要暴露完整 memory schema；只展示当前有用、可解释、可纠正的信息。
- 不要为了“更智能”重新制造复杂首页或新的顶层产品模块。
- P0-3A 真实 Supabase regression 和 P0-3B import/idempotency tests 必须继续作为回归门禁。

### 云端 agent 推荐第一步

1. checkout 本轮新提交。
2. 读取：
   - `docs/product-vision.md`
   - `docs/product-guide.md`
   - `docs/engineering-product-principles.md`
   - 本 handoff
   - `packages/core/src/external.ts`
   - `packages/core/src/external.test.ts`
   - `packages/core/src/local.ts`
   - `apps/app/src/data/external.ts`
   - `apps/app/src/data/replica.ts`
   - `apps/app/src/data/useNotebook.ts`
   - `apps/app/src/data/cloud.ts`
3. 重新跑不依赖秘密的 typecheck / Node tests。
4. 若云端没有 `.env.local`，不要伪造 Supabase 集成结果；以本 handoff 记录的本地真实验收为历史基线，并继续保证 integration script 不被破坏。
5. 从 P0-3C core schema + belief revision tests 开始，不先做大 UI。
