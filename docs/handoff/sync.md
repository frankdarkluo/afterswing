---
title: 本地保存、账号同步与运动导入
aliases: [笔记同步, 外部训练记录]
tags: [afterswing/同步, afterswing/训练]
---

# 本地保存、账号同步与运动导入

断网时也能保存训练。**登录、复制访客记录、授权教练参考记忆，是三件不同的事。** 云端 Qwen 邀请码只开通对话，不开通笔记同步。

[文档目录](../README.md) · [个人训练记忆](personal-model.md) · [教练授权](coach-api.md#训练记忆与授权) · [开发与验收](../development.md)

## 记录归谁

| 使用方式 | 保存位置与切换规则 |
| --- | --- |
| 普通 Expo Web / 原生 App | Web 用 IndexedDB `afterswing-expo`，原生用 SQLite `afterswing.db`。访客和每个账号分区保存，换浏览器或网页来源不会自动带走本机记录。 |
| 临时体验 `?welcome=1` | Web 只用内存，刷新清空；不连接同步项目。不能用它验收持久化。 |
| [独立 Web 笔记](../../frontend/journal/index.html) | 使用另一个库 `afterswing-journal`。与 Expo 共用部分教练规则，不自动迁移或合并数据。 |

配置了同步的构建可从「我的 → 账号与同步」登录。登录后访客记录仍留在原处。点「复制本机未登录记录」并确认后，程序复制所有有内容的访客条目，包括档案、内置教练记录及可能已有的外部运动事实。账号本机副本里已有相同编号或删除标记的条目会跳过。这个操作不复制模型连接和记忆授权。

会话过期时仍可在原分区记笔记，重新登录同一账号后补发。主动退出回到访客分区，不会擦除账号的本机副本。仅在可信设备上使用；清除应用或站点数据前先确认没有待同步修改。

## 保存和同步（P0-3A）

- **升级旧库**：[IndexedDB](../../frontend/src/training/data/indexed.ts) 在版本变更事务中把 v1 记录移到 v2 访客分区；[SQLite](../../frontend/src/training/data/sqlite.ts) 同时迁移旧记录和未发出的删除。浏览器升级受阻时先关闭旧标签页，不要清站点数据。回滚应用时须保留能读新版库的适配器。
- **先落盘**：[副本与待发变更](../../frontend/src/training/data/replica.ts) 共用一行。连续编辑合并未发快照，已尝试的旧变更保留编号。迟到的回执可更新基础版本，不能清除新编辑。[应用](../../frontend/src/training/data/useNotebook.ts) 在加载、写入、回到前台和每隔 15 秒尝试同步；失败的条目最长退避 5 分钟。访客不发请求。
- **按账号收发**：[云端适配器](../../frontend/src/training/data/cloud.ts) 在请求前校验当前账号与登录会话。[现行迁移](../../backend/database/supabase/migrations/20261214000100_notebook.sql) 用行级安全策略（RLS）限制本人读取 `notebook_entries`。客户端只能通过 `apply_notebook_change` 写入；服务端核对身份、记录类型和基础版本，按用户和变更编号返回幂等回执。`notebook_receipts` 不保存笔记正文。
- **断点恢复**：按 `revision` 每次最多拉 100 条，逐条验证并合并，整页写完才推进游标。推送回执不推进拉取游标；中途失败可从原游标重放。
- **冲突与删除**：不同设备并发修改时，在「账号与同步」对照两个版本后确认取舍。删除保留编号和版本，正文置空。云端已删除时，本机未发文字只供冲突复核，先另存需要的内容，再接受删除。旧设备不能复活原记录。

## 外部运动事实

P0-3B 已实现[导入规则](../../core/training/external.ts)和[访客存储适配器](../../frontend/src/training/data/external.ts)。`ExternalTrainingFact` 是独立的 `external-training` 条目，和 `training`、`profile`、`coach` 使用同一套副本与同步格式，不覆盖球友的笔记。当前导入函数只读写访客分区；「我的 → 连接」展示记录数量，运动手表仍标为「暂不支持直连」。

| 步骤 | 现有规则 |
| --- | --- |
| 校验 | `source` 区分 Apple Health、Health Connect、华为、小米及其他来源。须有非空外部编号、活动类型和有效开始时间。结束不能早于开始；时长（秒）、距离（米）、热量和心率必须是非负有限值，平均心率不能高于最高心率。可带 `rawMetadataDigest`。 |
| 去重与刷新 | 按 `source + externalId` 去重，保留本地 ID。`importedAt` 只表示本次观察时间。时间相同也可接收新内容；只变时间不重复写入。`planExternalTrainingImport` 区分 `writes` 与 `unchanged`，适配器逐条写入前者。 |
| 判断关联 | 默认找开始时间相差不超过 30 分钟的训练。没有合格项为 `unlinked`；若前两项的时间偏差相差不足 5 分钟（如分别偏 8 分钟和 10 分钟），记为 `candidate`，不写猜测的训练 ID；否则关联最近一项，记为 `linked`。 |
| 解绑与删除 | 刷新保留已有链接，也保留已保存的 `unlinked` 状态。`disconnectExternalTrainingSource(id)` 只解除这一条关联，不撤销厂商授权。删除只给该外部事实写删除标记；关联训练不变。解绑、删除或原训练消失后，该事实不再为原训练提供支持。 |

> [!WARNING]
> **尚未接入真实设备。** 目前适配器将只有日期的 `Training.date` 作为匹配时间，不能据此确认实际开球时刻。接入前要获得可靠时间或让本人确认；逐平台核实权限，按需申请最小读取范围，提供撤销来源授权和清除导入数据的操作。还要在复制访客记录前明确提示运动数据范围。来源枚举不代表已获授权；运动指标本身不构成技术诊断。

## Supabase 部署

在项目齿轮 **Project Settings → Integrations → GitHub** 中，`Working directory` 填 `backend/database`，即 `supabase/` 的父目录，不是仓库根目录 `.`。移动[迁移目录](../../backend/database/supabase/migrations/)时同步更新此设置。当前生产分支为 `main`，开启了 `Deploy to production`，推送前应核对待执行的迁移。

如果 `Supabase Preview` 报 `Remote migration versions not found in local migrations directory`，先核对该提交的目录，再只读查询目标库：

```sql
SELECT version, name FROM supabase_migrations.schema_migrations ORDER BY version;
```

已执行的迁移不要原地修改。新增文件用唯一的 `YYYYMMDDhhmmss_name.sql`。推送前运行 `node --test tools/migrations.test.mjs`，不要等与生产部署并行的 CI 来拦截错误。

### 旧库一次性切换

`077a76c` 的 `notebook` 只允许三类记录；`49f28ba` 在相同版本号下加了 `external-training`。**改号不改变表结构。** [增量迁移](../../backend/database/supabase/migrations/20261222070000_external_training.sql)只把已知三类约束扩至四类；已有四类就跳过。获取表锁最多等待 3 秒，超时或目标约束异常则停止。新库按顺序部署全部文件，不运行维护脚本。

1. **预检。** 仅处理 [check.sql](../../backend/database/maintenance/check.sql) 返回 `old / 4 / 3 / 2 / 3 / true` 的两行旧库。[verify.sql](../../backend/database/maintenance/verify.sql) 仅接受 `49f28ba` 且六项全真，或 `077a76c` 且仅 `constraints_ok` 为假并已批准配套增量迁移。其他情况停止。
2. **冻结。** 经确认暂停 `Deploy to production`，冻结推送与其他迁移，等在途任务结束。记录原提交和设置，复查预检。完整导出只读 [backup.sql](../../backend/database/maintenance/backup.sql) 的结果到仓库外私密位置，核对两行未截断；不要分享或提交。`backup_stamp` 不是备份。
3. **改号。** 仅在 SQL Editor 的 [renumber.sql](../../backend/database/maintenance/renumber.sql) 副本中把方向设为 `forward`，填入原备份校验值，完整执行 `DO` 块。复查历史为 `new`，除版本外备份内容与结构均不变。`notebook`：`202612140001` → `20261214000100`；`local_sync`：`20261214` → `20261214000200`。
4. **部署。** 保持冻结，经授权推送配套文件，确认前两条编号与远端一致，唯一待执行项是 `20261222070000_external_training.sql`。经批准恢复原设置并核验实际部署，别把保存设置当作部署成功。最终 `check.sql` 为 `current` 且其余项不变，`verify.sql` 六项全真且为 `49f28ba`。如失败，先复查版本与约束，不盲重试。

**回滚边界：** 只在冻结、仍为 `new`、结构与原备份时相同且无后续迁移时，用原校验值和 `rollback` 方向恢复 `old`，核对完整备份并配对恢复旧仓库版本。已应用第三条时不要回改编号或收窄约束，避免影响已写入的外部记录。

## 如何验收

### 不连接真实项目

在仓库根目录按[开发环境说明](../development.md)准备依赖。先运行：

```sh
node --test core/training/external.test.ts core/memory/personal.test.ts tools/sync.test.mjs tools/migrations.test.mjs
```

核对重复导入、同一时刻刷新、候选歧义、手动解绑后刷新，以及拉取后重启、解绑和删除只撤回该条证据。同步测试使用模拟 IndexedDB、Node SQLite、PGlite 和模拟身份，覆盖旧库升级、断网、错误回执、并发编辑、权限隔离、冲突与删除。

再用独立 Web 导出测试真实客户端 SDK。下列命令只使用回环地址和占位值；[浏览器脚本](../../tools/auth-smoke.py)模拟邮件与数据库响应，验证验证码、PKCE 回调、访客显式复制、账号间记忆授权隔离和退出。不要发布这份测试包。

```sh
out=$(mktemp -d)
EXPO_NO_DOTENV=1 EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:3176 \
EXPO_PUBLIC_SUPABASE_ANON_KEY=offline-test-placeholder \
./node_modules/.bin/expo export frontend --platform web --clear --output-dir "$out" --max-workers 2
node --input-type=module - "$out" <<'JS'
import { cpSync } from 'node:fs'
import { publicFiles } from './deploy/public-files.mjs'
for (const file of publicFiles) cpSync(file, `${process.argv[2]}/${file}`)
JS
python3 -m http.server 3176 --bind 127.0.0.1 --directory "$out"
# 另一终端，在仓库根目录运行
python3 -B tools/auth-smoke.py
```

### 真实项目与真机（待验）

> [!NOTE]
> **旧协议的结果不能代替现行验收。** 历史测试项目曾以两个专用账号的密码登录，验证跨客户端拉取、账号隔离、版本冲突、重复提交和删除保护。`npm run test:supabase` 运行[旧版脚本](../../tools/supabase-p03a-integration.py)，读取根目录私有 `.env.local`，通过[旧协议](../../backend/database/supabase/migrations/20261214000200_local_sync.sql)的 `push_changes`、`pull_changes` 读写 `records`。它不验证当前 App 的 `notebook_entries` 协议。默认邮件链接曾返回 `otp_expired`，邮件投递与自定义 SMTP 仍须独立验证。

1. 只用获准的隔离测试项目和合成数据。数据库工作目录为 `backend/database/`。先核对已应用的迁移和权限，不要在生产库重跑 SQL，也不要仅为旧脚本安装旧表。客户端只用公开权限的密钥，严禁 `service_role`。
2. 在被忽略的 `frontend/.env.local` 配置 `EXPO_PUBLIC_SUPABASE_URL`、`EXPO_PUBLIC_SUPABASE_ANON_KEY`，单独导出，不打包进 Pages。邮件回调允许测试网页的来源加路径，以及原生 `afterswing://auth`。分别验证邮箱验证码和发起登录的同一浏览器或 App 内的 PKCE 链接。
3. 用账号 A 在两端验证：访客确认复制、离线写入并强退重开、恢复网络、重复提交、迟到回执、跨页拉取、令牌过期后补发。两端离线改同一条，再试一端删除另一端编辑。用账号 B 确认不能读写 A 的记录或删除标记。外部记录也要覆盖这套检查。
4. 在安装了对应依赖和 URL scheme 的 iOS、Android 构建上验证冷启动、热启动、SQLite 和安全存储。只记录环境、版本及脱敏结果，不保留账号、令牌、原始笔记或健康样本。
