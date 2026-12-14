# 随挥笔记 · P0-3A 本地保存与同步交接

2026-12-14 · 基于 `0372562` 整合首次使用流程和 P0-2。**下一项是用真实 Supabase 测试项目验证邮件与跨设备同步。** 本地迁移、权限、故障回退和浏览器测试已通过。未连接线上数据库，未验收原生真机。

## MSRA 接手

在现有工作区使用 `main`。先查看本机状态和远端新增提交。

```sh
git status -sb
git fetch origin main
git rev-list --left-right --count HEAD...origin/main
git log -5 --oneline origin/main
```

若在 main 且本机没有独有提交或未提交的代码改动，执行 `git pull --ff-only origin main`。有分叉或本地修改时先比较差异，保留本机工作，按[原交接的同步表](msra-p0-2.md)处理。不要重置、强推或把本地设计 PDF、私人训练数据、环境文件加入提交。先读[产品说明书](../product-guide.md)，再看最新代码和下面的验收记录。

## 用户体验与数据归属

- 普通[体验页](https://www.frankgqluo.xyz/afterswing/docs/design/v3/prototype.html)默认本地保存。首次使用可以点「记今天」，写一句话后保存，或直接「问教练」。补充字段和视频在「更多信息」。有问题时才邀请用户看建议。保留真人教练要求优先、反馈改变下次建议和技术卡分层展示。
- [临时体验](https://www.frankgqluo.xyz/afterswing/docs/design/v3/prototype.html?welcome=1)只用内存。公开构建不包含项目配置。不同站点、不同浏览器及 legacy `journal/` 的本地数据相互独立。
- `apps/app/src/data/indexed.ts` 和 `sqlite.ts` 在事务内迁移旧笔记到未登录空间。浏览器提示等待时先关闭旧版标签页，保留站点数据。新版数据库升级后旧版客户端无法直接读取，回滚前应保留新版存储适配器。
- 单独配置的构建在「我的 → 账号与同步」登录。未登录记录不会自动上传。确认复制后仅导入账号下尚无相同编号的记录，原记录仍保留。退出回到本机未登录空间。账号本机副本保留以便离线使用，退出不等于擦除设备数据。仅在可信个人设备使用。
- `replica.ts` 将最新快照和待发送变更放在同一行。连续编辑合并，已尝试的变更保留编号以识别迟到回执。写入后、回到前台及每 15 秒尝试同步，失败退避最长 5 分钟。拉取按版本分页，整页落盘才推进游标。网络、会话故障均不阻塞本地保存。
- 数据库中的 `training` 保存用户原话，`profile` 保存明确资料，`coach` 保存建议、执行反馈和纠正。RLS 限定本人读取，客户端只经核对身份和基础版本的 RPC 写入。回执只保留编号与版本。删除写入空内容和删除标记，旧设备无法覆盖。冲突在「账号与同步」展示双方，确认后取舍。云端已删除时只能接受删除，先复制仍需保留的本机文字。

## 真实项目验收（待办）

1. 取得授权的测试项目后先核对已有迁移。在该项目应用 [SQL 迁移](../../supabase/migrations/202612140001_notebook.sql) 一次。检查两张表的 RLS、授权和 RPC。不要在生产库盲目重跑。
2. 开启邮箱登录。邮件模板可使用 `{{ .Token }}` 和 `{{ .ConfirmationURL }}`。重定向白名单填测试 Web 页的 origin 加路径及原生 `afterswing://auth`。PKCE 登录链接要在发起请求的同一浏览器或 App 内打开。
3. 仅在已忽略的 `apps/app/.env.local` 设置 `EXPO_PUBLIC_SUPABASE_URL` 和 `EXPO_PUBLIC_SUPABASE_ANON_KEY`，客户端只用公开权限的密钥。严禁使用 service role。执行 `npm run export` 后在本地托管 `apps/app/dist` 并访问根路径。含配置的构建不要打包进 Pages。
4. 在两台设备使用同一测试账号。验证验证码、邮件链接、访客笔记显式复制、离线新建并重启、联网恢复、另一端拉取。两端离线改同一条，重连后检查冲突双方。再测试一端删除、另一端离线编辑，确认旧数据无法复活。
5. 换第二账号，确认无法读写前一账号的数据。测试令牌失效时仍可记录、给反馈，再登录同一账号确认补发。原生端需用安装了原生依赖和对应 URL scheme 的构建验证冷启动、热启动、SQLite 和安全存储。记录结果时移除真实标识和凭据。

## 可复现检查与发布

Node 24 下运行 `npm ci`。准备 Python Playwright 与 Chromium 后执行 `npm run pages:prepare`。此命令跳过 dotenv、清空 Metro 缓存，依次跑类型检查、测试、三端导出、Pages 打包及真实子路径浏览器回归。检查生成的 HTML 和 JS，与源码一起提交到 main，推送后核对 Pages 构建的提交号。该命令不会自行推送。

本轮 84 项测试通过。迁移和权限测试使用 PGlite 上的 PostgreSQL 与模拟身份，存储测试使用 fake-indexeddb 和 Node SQLite。Chromium 回归覆盖离线记录、反馈、视频标记及首次体验。另用上一版页面写入记录，验证旧标签页关闭后 IndexedDB v1 升级到 v2、刷新保留及临时数据隔离。旧版 Web 回归在 `node scripts/journal.mjs` 运行时执行 `python scripts/journal-smoke.py`。

可在仓库根目录用独立的本机测试构建验证真实 SDK 与模拟的邮件、数据库响应。以下参数仅指向回环地址。

```sh
out=$(mktemp -d)
EXPO_NO_DOTENV=1 EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:3176 \
EXPO_PUBLIC_SUPABASE_ANON_KEY=offline-test-placeholder \
./node_modules/.bin/expo export apps/app --platform web --clear --output-dir "$out" --max-workers 2
ln -s "$PWD/docs" "$out/docs"
python -m http.server 3176 --bind 127.0.0.1 --directory "$out"
# 另一个终端
python scripts/auth-smoke.py
```

## 后续顺序

- **P0-3B** 在 3A 联调通过后调研 HealthKit、华为和小米实际开放范围，按最小权限读取运动事实。按来源和外部编号去重，保留来源和候选关联，支持撤销授权和清除导入，保留用户原话。
- **P0-3C** 分清明确事实、观察、候选原因、干预反馈与有效策略。用新证据更新可信度，用户纠正和真人教练明确要求优先。
- **P0-3D** 用视频时间点与可核查动作作为证据，保留不确定性。只向用户呈现优先建议，避免直接把姿态指标解释成原因。
