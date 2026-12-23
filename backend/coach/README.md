# 云端 Qwen 邀请内测

球友在网页打开「教练 → 切换模型 → 输入邀请码」。没有码仍可用内置练习。**邀请只开通对话，不开通笔记同步，也不授权读取训练档案。**

静态网页只知道随挥服务的公开地址。独立的 Node 服务在服务器上核对邀请、控制用量、从公开技术库还原候选卡，向阿里云百炼提交问题。它不依赖旧版 Python 后端、Supabase 或 GPU。本机 Qwen 仍用 `npm run coach:local`，不接公网请求，也不是云端故障时的代理。

## 球友入口

日常记球用[主页下的随挥笔记](https://www.frankgqluo.xyz/afterswing/)，从「我的 → 连接」复制的也是这个地址。不需要另建站点或发码。默认的 [Pages 构建](../../README.md#更新公开体验页)只有本机笔记和内置教练，不含账号同步或云端 Qwen。「我的 → 训练档案 → 对话中参考记忆」默认关闭，开启后本机才能查阅球记，向模型共享摘要还要单独确认。

隔天回来，若最近一篇有明确主题、没有另选重点，首页可能出现「接着上次」。点「今天怎么练反手？」只填入一个可编辑的问题，不带球记原文，不自动发送；也可以点「换一换」看其他练习。第一次试用时别要求球友照抄测试句，观察他们用自己的话能否接着聊。

「我的 → 存储」导出当前可见的训练笔记（含原话、地点、练习组和视频标记），**明文文件只交本人保管**，不含视频原片、档案、对话和登录信息。恢复时先退出账号，选文件预览后确认，只补访客笔记中缺少的编号，已有或已删除的同编号记录跳过。备份上限 10 MB、10,000 条，每条最多 1,000 组。换域名或浏览器不会自动带走本机数据。

### 可选：独立站点构建与分享

仅试「PWA + 可选账号」时追加 `--sync` 即可，直接分享托管目录的入口，打开仍是访客笔记本。`?invite=1` 是可选的邀请引导。若同时启用账号和云端教练，先登录，再在常用窗口兑换。访客和账号是两个笔记本；登录后可在「我的 → 账号与同步」确认复制访客记录，不复制教练连接或记忆授权。账号保存回执显示「待同步」时，不要清理网站数据。

在仓库根目录使用 Node 24，替换示例域名，输出用全新目录。下面只生成网页，不发布、不发码、不改数据库或 GitHub Pages：

```sh
node deploy/prepare-beta.mjs --site https://court.example.com --out .review/players-web
```

- 默认带内置教练和本机笔记，不读取 `.env`。构建时可分别或同时追加以下选项，每次换新输出路径。
- `--coach`：按下文准备独立服务。`COACH_ORIGIN` 就是 `--site`；在**同一个 HTTPS 站点**下将 `/v1/` 反代到服务，其他路径托管输出目录。服务端密钥、发码库和仓库均不能放进网页目录。
- `--sync`：只从构建环境读取独立内测项目的 `AFTERSWING_SYNC_URL`（`https://项目编号.supabase.co`）与 `AFTERSWING_SYNC_PUBLISHABLE_KEY`（`sb_publishable_…`）。先验收[同步与账号隔离](../../docs/handoff/sync.md)，在服务端[关闭公开注册](https://supabase.com/docs/guides/auth/general-configuration)，预建受邀账号，配置[外部邮箱发信](https://supabase.com/docs/guides/auth/auth-smtp)。建议在[登录邮件](https://supabase.com/docs/guides/auth/auth-email-passwordless)里提供 `{{ .Token }}` 验证码，让球友回到发起登录的桌面 App 输入。使用邮件链接时，精确允许实际入口回调，例如 `/afterswing/`，启用邀请引导时另加 `/afterswing/?invite=1`。前端不自动开户，不替代服务端限制。

`--site` 仍只传 HTTPS 来源，不含路径。输出目录可挂在站点根或 `/afterswing/` 这样的子目录（保留末尾 `/`），按原路径提供 `sw.js`、清单、脚本和图标。勿把带账号配置的独立包写回 Pages。离线缓存只用于公开页面和指定静态资源，不缓存登录回调、同步请求、教练对话或视频。

告知球友哪些数据会发给哪个服务、所在地域和如何退出。先由国内和海外各一位球友用常用手机浏览器分别验证：首屏与动作示范、添加到主屏幕、首次联网打开并确认「离线记球」已就绪、断网写一句并关闭重开、备份恢复；启用云功能时另测邮件登录、另一设备同步、兑码和真实回复。网页能打开不代表云端可用。通过后从「我的 → 连接」复制体验链接，仅在启用云端教练时私发每人的码。不要用 `?welcome=1` 记正式笔记。

### 运行边界

运行和发码只需按仓库相对路径保留以下文件：

- `backend/coach/`：`server.mjs`、`access.mjs`、`admin.mjs`。
- [core/coaching/](../../core/coaching/)：`api.ts`、`beta.ts`、`library.ts`、`homeLessons.ts`、`questions.ts`、`prompt.ts`、`nextSet.ts`、`grounding.ts`。
- [core/feedback/](../../core/feedback/)：`context.mjs`、`intent.mjs`、`speech.mjs`、`subjects.ts`、`wording.ts`、`results.ts`、`trials.ts`。
- 公开技术卡索引 [content/wiki/wiki.json](../../content/wiki/wiki.json)。

无需复制 `frontend/`、笔记、第三方依赖或旧版数据库。[独立加载测试](../../tools/coach-boundary.test.mjs)在空目录验证最小依赖和正反手候选还原。`fixture.mjs` 仅供本机验收，不是生产入口。

## 管理员：首次开通

1. 选一台有持久磁盘的主机，使用独立的普通系统用户和新版 Node 24。运行单个服务进程即可；不要在临时文件系统或多副本上分别建库。服务直接运行仓库里的 `.mjs` 和 `.ts`，无需安装前端依赖。
2. 在[百炼控制台](https://help.aliyun.com/zh/model-studio/get-api-key)为内测准备独立密钥，在同一地域、同一业务空间复制[兼容模式基础地址](https://help.aliyun.com/zh/model-studio/qwen-api-via-openai-chat-completions)，结尾为 `/compatible-mode/v1`。核对模型可用性、数据处理地域和费用，设置供应商侧的消费告警或限额。不要把密钥写进聊天、版本库、前端变量或网页。
3. 在仓库和网页根目录**以外**创建仅服务用户可访问的目录（权限 `0700`）。按 [`deploy/coach.env.example`](../../deploy/coach.env.example) 设置私有环境文件（权限 `0600`），例如 `/etc/afterswing/coach.env`。`COACH_ORIGIN` 是**网页**的精确来源，例如 `https://www.frankgqluo.xyz`，不带 `/afterswing`；`COACH_DB` 指向独立私有目录中的绝对路径，父目录须已存在。命令从仓库根目录执行：

   ```sh
   node --env-file=/etc/afterswing/coach.env backend/coach/server.mjs
   # 另一个终端：仅检查进程，不推理、不计入用量
   curl -i http://127.0.0.1:8787/healthz
   ```

   正常返回 `204`。生产中交给主机的进程管理器运行；已由主机注入环境变量时可直接 `npm run coach:beta`。默认模型是 `qwen3.7-flash`，也可固定 `qwen3.7-flash-2026-07-15` 或选择 `qwen3.8-flash`。仅启用非思考模式和 [JSON 对象输出](https://help.aliyun.com/zh/model-studio/qwen-structured-output)。更换模型 ID 后旧连接需要新码和重新授权；变更服务商地域或数据政策前也应先撤销旧资格、告知球友。
4. 给内测服务准备独立 **HTTPS** 域名，入口仅转发到同机 `127.0.0.1:8787`，不要暴露推理端口或仓库目录。保留 `Origin`、`Authorization`、`OPTIONS`，不要额外注入跨域头。关闭响应缓冲、缓存以及记录请求头、正文或对话的日志和追踪。配置入口的请求速率与连接限制。示例：[NGINX](https://nginx.org/en/docs/http/ngx_http_proxy_module.html) 已配置好证书的专用虚拟主机中可使用：

   ```nginx
   location /v1/ {
       proxy_pass http://127.0.0.1:8787;
       proxy_http_version 1.1;
       proxy_buffering off;
       proxy_cache off;
       proxy_read_timeout 70s;
       client_max_body_size 64k;
       access_log off;
   }
   ```

5. 在**构建机**明确指定上述服务的公开来源（示例域名需替换，不能带路径、参数或邀请码）：

   ```sh
   npm run pages:prepare -- --coach-beta-url https://coach.example.com
   ```

   这只生成并验收网页，不发布、不启动后端。确认域名、留存说明和预算后再按[发布步骤](../../README.md#更新公开体验页)发布。其他 Expo 构建只需公开 `EXPO_PUBLIC_COACH_BETA_URL` 这个来源。无参数的 `npm run pages:prepare` 会移除继承的配置，关闭入口；客户端不会向旧地址发请求。关闭**已有**访问请同时停服、撤销资格或将总额度设为 `0` 并重启，不要只隐藏入口。

## 发码与退出

在服务主机、同一服务用户下操作。管理命令只需 `COACH_DB`，无需给发码终端配置百炼密钥。先发一张给自己，验证手机上的真实答复及账单，再小范围发放。

```sh
export COACH_DB=/var/lib/afterswing-coach/access.sqlite
npm run --silent coach:invite
# 撤销尚未兑换的码或已兑换的会话，参数用上一步返回的 id，不是 code
npm run --silent coach:revoke -- "替换成要撤销的 id"
```

`issue` 输出一次 `{id, code, expiresAt}`，截止时间为 UTC 毫秒。管理员只留 `id`，通过私密渠道将 `code` 发给球友。不要把命令输出写入日志。可另发网页链接，在页面地址后加 `?coach=1&invite=1` 直接打开空白输入框；**链接里不放码**。无 npm 的精简部署可用 `node backend/coach/admin.mjs issue` 或 `node backend/coach/admin.mjs revoke <id>`。

- 码 7 天内有效，只能兑换一次。新会话自兑换起有效 30 天，保存在当前设备、浏览器和笔记身份下。不绑定硬件，不是账号系统；换浏览器、清站点数据或换设备需要新码。保存失败时先在弹窗里重试保存；若兑换时断网且重试提示已使用，请先撤销旧 `id` 再发新码。
- 暂停后可恢复，不消耗新码。退出或更换连接会清掉本机原会话并尝试撤销；离线退出未能确认撤销时联系管理员。管理端撤销阻止后续请求，不能追回已发出的内容。
- 额度按每张已兑换的邀请计，默认每分钟 6 次、每日 30 次，全体每日 300 次。按 UTC 自然分钟和自然日重置，SQLite 原子计数，重启不清零。每个会话同时 1 个，全服同时 4 个；兑换入口每分钟最多 30 次尝试。受理后即计数，失败和中途取消不返还额度。每次最多输出 512 个 token。**请求上限不是金额上限。**

## 数据边界

`POST /v1/redeem` 只收邀请码，不调用模型。`POST /v1/coach` 和 `/v1/logout` 使用短期 Bearer 会话凭证，不是百炼密钥。网页来源必须匹配，原生和命令行请求可以没有 `Origin`，都要凭证。没有发码或任意模型转发的 HTTP 接口。

只发送当前问题、最近至多 6 条本次对话文字和至多 3 个公开卡号。仅在[单独授权](../../docs/handoff/coach-api.md#训练记忆与授权)后附带限定摘要。明确反馈和纠错在本地回应，不将这一对消息或被否决的旧建议再发给云端。内测库只存随机管理 ID、邀请码或会话的摘要、期限和计数，不存聊天、笔记或模型回答。上游的数据处理以所选服务的条款为准。

网页流式预览只有文字，最终答案和可点击的卡片需在两端通过校验。断线、额度用完或资格失效时标明「本地建议」，不转给别的模型。主动取消不会生成替代回复。

## 无费用联调与实测

```sh
# 仓库根目录；需前端依赖、Node 24、Python Playwright 和 Chromium
node --test tools/coach-access.test.mjs tools/coach-beta.test.mjs tools/coach-boundary.test.mjs
EXPO_NO_DOTENV=1 EXPO_PUBLIC_COACH_BETA_URL=http://127.0.0.1:8787 npm run export
python -B tools/coach-beta-smoke.py frontend/dist
```

浏览器测试只用回环地址和临时数据库，真实兑换和问答路径，模拟百炼上游。不要发布该调试包。临时预览 `?welcome=1` 和本机启动器不会启用邀请。

以下为两项功能都打开的**离线验收样例，不可部署**。浏览器拦截网页、登录及同步请求，验证受邀邮箱不自动开户、链接不携带私有参数、跨标签草稿归属和保存回执：

```sh
AFTERSWING_SYNC_URL=https://abcdefghij0123456789.supabase.co \
AFTERSWING_SYNC_PUBLISHABLE_KEY=sb_publishable_a1b2c3d4a1b2c3d4a1b2c3d4a1b2c3d4 \
node deploy/prepare-beta.mjs --site https://court.example.com --out .review/mock-players --coach --sync
python -B tools/auth-smoke.py --beta .review/mock-players
```

只测可选账号时，用同一组模拟参数，去掉 `--coach` 并换一个新输出目录。运行 `python -B tools/auth-smoke.py --sync-only 新输出目录`，核对 `/afterswing/` 子路径下的登录、访客隔离和分享链接。

**仅在批准模型费用后**，可用一张新码跑质量对照。在服务机设置好上面的 `COACH_DB`，确认下方地址为自己的 HTTPS 后端，再执行：

```sh
node backend/coach/admin.mjs issue | \
  EXPO_PUBLIC_COACH_BETA_URL=https://coach.example.com node tools/coach-latency-bench.mjs --beta
```

脚本只从管道读邀请码，用 8 个合成回合和 1 次取消，遵守默认每分钟限额，中途停 61 秒；结束时尝试撤销本次会话。与[本机 `--local` 基线](../../docs/handoff/coach-api.md#手动连接已有服务)比较首段和完整耗时、候选卡命中、追问和纠错。两边提示和候选数量不同，不能把命中率当作教学质量。真实上游、跨域和移动网络需另外验收；`/healthz` 成功并不代表能调用模型。
