# 手机安装与真实邮箱同步验收

**一台手机 + 一台电脑，使用不同的本机存储。** 先让手机在飞行模式下从桌面图标重开，再让电脑看见手机离线写的内容、改回去，由手机核对。只有收到了邮件或只看见「已登录」都不算同步通过。

这是发布前的手动检查，不需要推送 `main`。普通 Pages 包不含同步配置；要测账号，手机和电脑必须用**同一份独立同步包**。不要用生产项目、真实球记、无痕窗口、微信内置浏览器或 `?welcome=1`。

## 1. 准备一个隔离环境

- 选获准的 Supabase **测试**项目，按[项目验收要求](sync.md#真实项目与真机待验)核对迁移、按账号隔离的读取策略和写入权限。当前 App 用 `notebook_entries` 和 `apply_notebook_change`，不是旧 `records` 协议。没确认环境或权限就先停，不在生产库运行维护脚本。
- 关闭公开注册，准备两个自己能收信的已确认测试账号 A、B。先用 A 测两端，B 只测隔离。核对 [Authentication → Emails](https://supabase.com/docs/guides/auth/auth-email-passwordless) 的 Magic link or OTP 模板包含 `{{ .Token }}`，建议测试时只发验证码。在 URL Configuration 里精确允许实际测试入口（含末尾 `/`）。
- [默认发信服务](https://supabase.com/docs/guides/auth/auth-smtp)只送达项目团队邮箱且有严格限额。给普通球友发信前先配自有发信服务，不要为收邮件给球友项目成员权限。验证码只输回发起请求的窗口，不能在两台设备复用；第二次请求要遵守发信间隔。
- 用单独的、手机和电脑都信任的 HTTPS 来源。仅改同域路径不能隔离浏览器本机数据。若看到任何原有私人记录，立即停止，换干净的测试环境。

## 2. 只打包，不发布

在 Node 24 环境的仓库根目录运行。将示例来源换成自己的测试来源，不带路径。只在受信任的终端输入测试项目 URL 和 `sb_publishable_…` 客户端公钥；两者会编入测试网页。不要输入服务端密钥、发信密码或验证码。

```bash
(
  set -eu
  umask 077
  mkdir -p .review
  run=$(mktemp -d "$PWD/.review/device-run-XXXXXXXX")
  read -rp '测试项目 URL: ' AFTERSWING_SYNC_URL
  read -rsp '测试项目 publishable key: ' AFTERSWING_SYNC_PUBLISHABLE_KEY
  printf '\n'
  export AFTERSWING_SYNC_URL AFTERSWING_SYNC_PUBLISHABLE_KEY
  node deploy/prepare-beta.mjs --site https://test.example.com --out "$run/www/afterswing" --sync
  printf '只托管这个目录：%s/www\n' "$run"
)
```

只测安装时可省略两个 `read`、`export` 和 `--sync`。生成命令不创建域名、不部署。只把本次的 `www` 放到获准的私有 HTTPS 测试站点，访问 `/afterswing/`；不要托管仓库或整个 `.review`。页面、脚本、图标和字体须能直接返回，不能出现证书警告、登录重定向、`private` 或 `no-store` 响应。

若已有获准的 [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve) 环境，可只在测试设备有权访问的私网临时提供该目录。确认端口空闲、设备域名和证书设置获准，在两个终端分别运行：

```bash
# 终端一：将路径替换为上一步输出的 www 绝对路径；不要记录回调参数
python3 -m http.server 3178 --bind 127.0.0.1 --directory "/实际路径/www" 2>/dev/null
# 终端二：仅在上一步已成功监听、本机未占用该 Serve 端口时运行
tailscale serve --https=8443 http://127.0.0.1:3178
```

用 Serve 显示的 HTTPS 来源加 `/afterswing/`，与测试回调一致。仅限获准的测试网络；不要创建公网隧道。结束时先停止本次 Serve，再停回环服务。没有私有 HTTPS 时，不要把电脑上的 `127.0.0.1` 或普通局域网 HTTP 当作手机安装结果。

## 3. 逐项验证

每轮换一个短标记，例如 `Q73`。不要在测试记录中填入邮箱、手机号、真实训练内容或健康信息。

| 检查 | 操作和通过标准 |
| --- | --- |
| 安装 | [iPhone](https://support.apple.com/zh-cn/guide/iphone/iphea86e5236/ios)：Safari → 共享 → 添加到主屏幕 → 作为网页 App 打开。[Android](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=zh-Hans)：Chrome → 更多 → 安装并创建快捷方式 → 安装。关闭原标签页，从白底网球图标启动。「我的 → 存储」应显示**独立窗口**、**离线记球 · 已就绪**。在「我的 → 关于」核对手机与电脑的版本号一致。 |
| 访客离线 | 开飞行模式并关闭 Wi-Fi，彻底关闭 App 后从图标重新打开，记 `Q73 访客`。再次关闭、离线重开，能看到同一条。只测安装可到此为止。 |
| 真实收信 | 恢复网络。手机在「我的 → 账号与同步」向 A 发送登录邮件，收到后回到这个 App 输码。电脑用 A 再单独收一封、输新码。不点「复制本机未登录记录」。两端都不应出现访客笔记。 |
| 手机 → 电脑 | 手机仍为 A，重新断网记 `Q73 二发 10 球`，看到「待同步」。关掉 App，离线重开，记录仍在；电脑此时看不到。手机恢复网络、保持前台，必要时点「检查更新」。电脑检查更新后能看到**恰好一条**。 |
| 电脑 → 手机 | 在电脑点开刚才那条，改成 `Q73 二发 12 球` 并保存。手机检查更新后应只有修改版，关掉重开仍正确。 |
| 退出与隔离 | 手机退出 A，应只回到原访客笔记。登录 B、检查更新，不能看到 A 的记录。电脑 A 仍能找到修改版。测试完退出测试账号。 |

**失败就暂停发布。** 版本不一致或「待更新」先关闭所有旧窗口后联网重开，不清站点数据。收不到邮件查受邀身份、模板、发信范围和限额；已登录但不同步查待发数量、冲突和测试项目权限。保留待发记录，不要靠清库或重复开户排错。

只记录日期、系统与浏览器版本、页面版本号和每步的通过/失败/未测；不保存验证码、账户标识、回调地址或笔记原文。一个平台通过不代表另一个通过；私网测试也不能证明国内外公网可达。以上不替代[真实项目的权限、冲突和删除检查](sync.md#真实项目与真机待验)，也不代表原生 App 已验收。
