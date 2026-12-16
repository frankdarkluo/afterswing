# 随挥笔记 · 连接自己的教练模型

## 球友使用

[打开教练设置](https://www.frankgqluo.xyz/afterswing/docs/design/v3/prototype.html?settings=coach)，也可以从「我的 → 设置 → 教练 API 设置」进入。未连接时仍使用本地教练。

1. 从 [Google AI Studio](https://aistudio.google.com/apikey) 复制密钥，粘贴后点「测试并保存」。默认模型为 **Gemini 3.8 Flash**，API ID 为 `gemini-3.8-flash`，与 [Google Gen AI SDK 3.10.0 示例](https://www.npmjs.com/package/@google/genai/v/3.10.0) 一致。可用性取决于密钥权限、地区和配额。
2. 测试只发固定的连接短句和教练指令，可能计费。测试成功后点「开始问教练」。等待时随挥标志外圈转动，系统开启减少动态效果时保持静止。可以取消请求，取消前已发出的请求仍可能计费。
3. 点模型名展开设置，可读取可用列表或填写模型 ID。其他服务请选择「OpenAI 兼容」，填写可信的 HTTPS 地址（如 `https://example.com/v1`）、模型 ID 和新服务的密钥。需支持 Chat Completions 与 JSON 回复。网页直连需服务商支持跨域访问。
4. 在「问教练」右上角切回本地、恢复上次连接或删除密钥。每个设备上的每个账号只存一条连接，访客共用该浏览器的访客设置。更换地址需重新输入新密钥，连接成功才替换原设置。删除只清除本机副本，如需吊销请到服务商后台操作。

## 隐私与边界

- 在线教练收到当前问题及本次对话最近六条文字，不自动带上档案、笔记、视频或本地教练历史。网页语音输入需确认，语音识别服务可能接收音频。对话在内存里，切换到「技术」再返回「问教练」可继续对话，离开教练页或更换服务地址后不保留，服务商的数据留存以其条款为准。
- 连接配置独立于训练记录、同步队列和 Supabase。iOS 和 Android 使用 Expo SecureStore。网页版在当前来源的 IndexedDB 使用 Web Crypto AES-GCM 加密，密钥对象不可导出。同源脚本仍可调用解密，请使用可信站点和个人设备，并为 API 密钥限制权限与配额。不同域名和浏览器之间不共享设置。`?welcome=1` 临时体验不读取已保存的连接。
- 不要把真实密钥写到 GitHub、聊天、URL、截图或 `EXPO_PUBLIC_*` 变量。若怀疑泄漏，请在服务商后台撤销并更换。

## 对话与技术库

本地教练与在线教练共用 [Conversation](../../apps/app/src/coach/Conversation.tsx)。本地建议保存在现有笔记中，点「新对话」仍可从「提问历史」回看。在线模式不会读入本地问答。两种模式都支持点选追问选项、键入补充说明或在支持语音的网页上听写。

空白对话会显示 3 条配有插图的[建议问题](../../apps/app/src/coach/starters.ts)。本机从下次重点、仍生效的真人教练要求、目标、对你有帮助的方法和最近 5 条训练中挑选主题。没有记录时提供常见问题。点选只填入输入框，可继续修改。只有点发送才会调用模型，选择问题不会把档案或训练原文附带给服务商。语音识别失败时提示单独显示，输入框和发送按钮仍在一行。

- [本机匹配](../../apps/app/src/coach/library.ts) 从同一份 `content/wiki.json` 选最多 3 张相关技术卡，只发送卡号、名称、口令、简短表现和可用练习的名称与次数。完整练习、图解和动画保留在本机。无需额外模型调用。短回答可以接续此前的话题，明确改问其他动作时重新匹配。
- 只说「我二发总是出界」时，先问落点。此时不提供一发卡，也不认定缺少上旋。补充「想往上刷，但刷不转还飞长」后，优先提供 `sv-18`「上旋刷不起来」及其配套练习供模型选择。
- 模型仅返回文字、可选追问和一张候选卡的 ID。追问阶段不展示卡片。无匹配或返回未提供的 ID 时只显示文字。按钮、图片、动画和练习均由本地数据提供，模型无权自动保存或触发操作。
- 关联现有 24 个首页主题的卡可直接打开分解、换练习或设为下次重点。其他卡仍可进技术页查看已有内容。例如说「遇到深球，双反总是来不及」，再补充「想留在底线借力，但引拍太大被挤到」，可以选择 `bh-05`，打开「转肩带拍走」。
- 支持流式读取的网页使用 Gemini SSE。对话先显示文字，完整校验后再显示按钮。Gemini 3.8 Flash 使用 LOW 思考级别。连接测试、原生端和兼容接口继续一次返回完整 JSON。首段可显示文字最多等 45 秒，每次收到新文字后重新计时，连续 20 秒无进展才中断。非流式生成整次限时 45 秒。超时保留问题，可点「重新发送」。中断不自动重试，以免重复计费。
- 网页可在浏览器 Performance 面板查看 `afterswing.coach.prepare`（本地读配置及匹配）、`afterswing.coach.firstText`（请求开始至首段可显示文字，含网络和服务商处理）、`afterswing.coach.total`（到完整解析结束）。计时留在当前页面，不记录密钥或对话内容。测试中的 600 毫秒来自主动暂停的模拟流，不能代表实际 Gemini 延迟。

## 如何判断哪里慢

同一设备、同一网络、同一模型下，分开比较首次连接、后续追问和长对话。保持问题和回答长度相近。下面的代码只在浏览器控制台汇总本页已完成的请求，单位为毫秒。它不发请求，也不读取问题或密钥。切换模型或网络前先保存统计结果，新一组从新页面开始。

```js
const samples = name => performance.getEntriesByName('afterswing.coach.' + name, 'measure')
const first = samples('firstText')
const rows = samples('total').flatMap(turn => {
  const chunk = first.find(m => m.startTime >= turn.startTime && m.startTime + m.duration <= turn.startTime + turn.duration)
  if (!chunk) return []
  const ready = chunk.startTime + chunk.duration - turn.startTime
  return [{ local: ready - chunk.duration, remote: chunk.duration, ready, total: turn.duration }]
})
console.table(Object.keys(rows[0] ?? {}).map(phase => {
  const ms = rows.map(row => row[phase]).sort((a, b) => a - b)
  const percentile = p => Math.round(ms[Math.ceil(p * ms.length) - 1])
  return { phase, n: ms.length, p50: percentile(.5), p95: percentile(.95) }
}))
```

- `local` 从点击发送后的处理开始，到准备好请求。每次仍重新读取设备上的连接，切换账号、删密钥或改配置后不会复用明文凭据。
- `remote` 包括发送、网络、排队、生成及解析首段文字。若这段慢，先看浏览器 Network → Timing 中的预检、DNS 和连接耗时。等待首字节同时包含网络往返和服务端等待，单凭浏览器不能分离排队与推理。不要分享含请求头的网络日志。
- `ready` 是前两段之和，表示首段文字可交给界面的时间。若这时界面仍卡顿，用 Performance 面板检查绘制和滚动。历史气泡和图解已复用，聊天内容统一 16px，页面标题和导航保留原有层级。
- `total` 到完整答案可用。若仅这一项慢，检查生成长度、流式传输是否被缓冲。无流式支持时 `ready` 会接近 `total`。取消和失败单独统计，少量样本的 p95 只作参考。

**下一步取舍**　若线上等待占主导，优先试用本地规则处理意图明确的查卡和少量常见追问。用追问是否恰当、首段等待和到可操作建议的总耗时一起评估。可复用公开卡片索引和静态素材，内容变更时随版本失效。不要跨用户复用个性化回答，也不要把旧建议直接套到已纠正反馈的新对话里。只有离线需求明确，或托管服务的延迟、成本在真实负载下持续不达标时，再评估端侧模型或独立推理服务。

## 开发与验收

在仓库根目录使用 Node 24。复制 [空模板](../../.env.example) 为本机 `.env`，仅在私有环境填写 `GEMINI_API_KEY`。也可直接注入同名环境变量。默认 `GEMINI_MODEL=gemini-3.8-flash`。这份文件供终端检查使用，公开静态网页不读取服务器的密钥。

```sh
npm run coach:models
npm run coach:check
```

第一条请求模型列表，第二条发送与应用相同的测试消息。两条命令都不打印密钥。旧版 Python 后端的 `backend/.env` 保持独立。

应用和终端共用 [请求和解析逻辑](../../apps/app/src/coach/api.ts)。`npm run pages:prepare` 会运行类型检查、Node 测试、三平台导出和 Chromium 验收，包括 [连接与切换回归](../../scripts/coach-settings-smoke.py)。自动化全部使用模拟服务，不产生模型费用。真机权限、计费、实际回答质量和第三方跨域配置需单独验证。
