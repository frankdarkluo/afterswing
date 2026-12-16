# 随挥笔记 · 连接自己的教练模型

## 球友使用

[打开教练设置](https://www.frankgqluo.xyz/afterswing/docs/design/v3/prototype.html?settings=coach)，也可以从「我的 → 设置 → 教练 API 设置」进入。未连接时仍使用本地教练。

1. 从 [Google AI Studio](https://aistudio.google.com/apikey) 复制密钥，粘贴后点「测试并保存」。默认模型为 **Gemini 3.8 Flash**，API ID 为 `gemini-3.8-flash`，与 [Google Gen AI SDK 3.10.0 示例](https://www.npmjs.com/package/@google/genai/v/3.10.0) 一致。可用性取决于密钥权限、地区和配额。
2. 测试只发固定的连接短句和教练指令，可能计费。测试成功后点「开始问教练」。等待时随挥标志外圈转动，系统开启减少动态效果时保持静止。可以取消请求，取消前已发出的请求仍可能计费。
3. 点模型名展开设置，可读取可用列表或填写模型 ID。其他服务请选择「OpenAI 兼容」，填写可信的 HTTPS 地址（如 `https://example.com/v1`）、模型 ID 和新服务的密钥。需支持 Chat Completions 与 JSON 回复。网页直连需服务商支持跨域访问。
4. 在「问教练」右上角切回本地、恢复上次连接或删除密钥。每个设备上的每个账号只存一条连接，访客共用该浏览器的访客设置。更换地址需重新输入新密钥，连接成功才替换原设置。删除只清除本机副本，如需吊销请到服务商后台操作。

## 隐私与边界

- 在线教练收到当前问题及本次对话最近六条文字，不自动带上档案、笔记、视频或本地教练历史。网页语音输入需确认，语音识别服务可能接收音频。对话在内存里，离开对话页或换服务地址后不保留，服务商的数据留存以其条款为准。
- 连接配置独立于训练记录、同步队列和 Supabase。iOS 和 Android 使用 Expo SecureStore。网页版在当前来源的 IndexedDB 使用 Web Crypto AES-GCM 加密，密钥对象不可导出。同源脚本仍可调用解密，请使用可信站点和个人设备，并为 API 密钥限制权限与配额。不同域名和浏览器之间不共享设置。`?welcome=1` 临时体验不读取已保存的连接。
- 不要把真实密钥写到 GitHub、聊天、URL、截图或 `EXPO_PUBLIC_*` 变量。若怀疑泄漏，请在服务商后台撤销并更换。

## 开发与验收

在仓库根目录使用 Node 24。复制 [空模板](../../.env.example) 为本机 `.env`，仅在私有环境填写 `GEMINI_API_KEY`。也可直接注入同名环境变量。默认 `GEMINI_MODEL=gemini-3.8-flash`。这份文件供终端检查使用，公开静态网页不读取服务器的密钥。

```sh
npm run coach:models
npm run coach:check
```

第一条请求模型列表，第二条发送与应用相同的测试消息。两条命令都不打印密钥。旧版 Python 后端的 `backend/.env` 保持独立。

应用和终端共用 [请求和解析逻辑](../../apps/app/src/coach/api.ts)。`npm run pages:prepare` 会运行类型检查、Node 测试、三平台导出和 Chromium 验收，包括 [连接与切换回归](../../scripts/coach-settings-smoke.py)。自动化全部使用模拟服务，不产生模型费用。真机权限、计费、实际回答质量和第三方跨域配置需单独验证。
