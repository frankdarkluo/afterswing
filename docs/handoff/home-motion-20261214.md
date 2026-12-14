# AfterSwing · 首页发布与动作逐帧复核交接

2026-12-14 · 给 MSRA 服务器上的 Claude Code

**先同步，再从正手上旋、上旋发球、正手后回位做三组小样。** 每组交付同机位的修前与修后、2D 与 3D、全身与局部对照，附来源时码和仍看不清的地方。三组审完，再按同一方法覆盖其他动作。

本轮更新了首页、排版和 Pages 包，复用了现有教学角色。下文的真人对照与动作修订是服务器下一轮任务。仓库的自动检查不能代替这一步。

## 1. 同步到实际最新 main

在 Bash 中执行。遇到本地改动、分叉、当前分支不符或本地领先时，保留现场，先查看差异。不自动 reset、stash、切分支或强推。同步前基线为 `42bc9fa`，下列命令打印实际同步 SHA 与本交接所在的发布 SHA。

```bash
(
  set -eu
  cd /data/v-guoqingluo/afterswing
  git status --short --branch
  git fetch origin main
  git log -1 --oneline origin/main
  git log --left-right --oneline HEAD...origin/main
  test "$(git branch --show-current)" = main
  test -z "$(git status --porcelain)"
  git merge-base --is-ancestor HEAD origin/main
  git merge --ff-only origin/main
  git rev-parse HEAD
  git log -1 --diff-filter=A --format='%H %s' -- docs/handoff/home-motion-20261214.md
  node -v
  node -e "if (+process.versions.node.split('.')[0] < 24) process.exit(1)"
  npm ci
  npm run typecheck
  npm test
)
```

本轮新增按图标加载的 `lucide-react-native`。依赖有变化，按锁文件安装。保留服务器自己的环境配置，原始视频、提取帧、私人转写、账号和密钥留在仓库外。素材盘点可以和依赖安装并行。

## 2. 保留此次发布的产品行为

- [公开体验页](https://www.frankgqluo.xyz/afterswing/docs/design/v3/prototype.html) 从 `apps/app/src/` 构建。首页两个主操作仍是「记今天」「问教练」。首次优先「下次想练什么？」，以后重新打开时随机避开上次栏目。换一换依次切换，右上角更多可选栏目、固定当前栏目或恢复随机。
- 重点和固定偏好只存本机，按账号隔离。切换练习不改用户所选重点。临时体验 `?welcome=1` 刷新清空。选择练习不写入个人模型。参考 `HomePractice.tsx`、`home.ts`、`homeMedia.ts`。首页保留三个可点的 2D 阶段与完整动作，技术卡的 3D 入口保留。
- Web 顶部页名用得意黑，其余界面文字含数字统一 Noto Sans SC。保留品牌字标和浅深色。详见 [字体约定](../design/v3/type/README.md)。
- 不改 P0-3A/B/C 存储、同步或推断规则。教学演示和职业选手参考均不能充当用户本人的观察。后续视频观察接入另见 [Personal Model](personal-model.md)。

## 3. 先核对可复现的时间点

下表来自本次提交的动作 JSON 和浅深色 MP4。时间从母动作开头计，单位为毫秒。帧号从 0 开始，对应 30 fps 的 2D 影片。精确阶段图直接在阶段时刻采样，可能落在两帧之间。

| 首页重点 / 动作 ID | 3D 关键时刻 | 对应 2D 帧附近 | 关联技术卡与复核重点 |
|---|---|---|---|
| 正手对拉更稳 · `fh.topspin` | backswing 1100 → contact 1550 → follow 1900 | 33 → 46/47 → 57，共 75 帧 | fh-01 至 fh-17。检查空手放拍、肩肘带动、前臂旋转、拍头滞后和随挥减速 |
| 二发少一点双误 · `sv.kick` | trophy 2540 → contact 2990 → landing 3280 | 76/77 → 89/90 → 98/99，共 131 帧 | sv-04、18、19、20。检查抛球手回收、蹬伸、拍头下落、触球和落地缓冲。片头含颠球，ready 在 1400 ms |
| 打完一拍及时回位 · `fw.recovery` | finish 0 → shuffle 629 → land 1200 | 0 → 18/19 → 36，共 71 帧 | fw-05。以场线为参照追踪支撑脚、摆动脚、并步、垫步及再启动，保留 hop 与 go 的连续运动 |

**范围盘点**　本次索引有 48 个母动作。120 张技术卡中 103 张通过 `anim.id` 关联 33 个母动作。按母动作修一次，再逐卡检查不同镜头、重点和口令。其余母动作按索引复核。没有 `anim.id` 的 17 张卡单列，核对专项 2D 或不适用原因。项目旧文档里的 45/45 属于早期版本。

```bash
# 从实际 checkout 生成服务器工作清单，含没有直接关联卡片的母动作
node --input-type=module <<'JS'
import { readFileSync } from 'node:fs'
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const cards = Object.values(read('content/wiki.json').categories).flat()
for (const {id} of read('content/anim3d/index.json')) {
  const a = read('content/anim3d/' + id + '.json')
  const phases = a.phases.map(p => p.name + '@' + Math.round(p.t * a.duration_ms))
  const related = cards.filter(c => c.anim?.id === id).map(c => c.id)
  console.log(id, phases.join(' '), related.join(','))
}
console.log('单独核对', cards.filter(c => !c.anim).map(c => c.id).join(','))
JS
```

## 4. 真人对照与逐帧记录

1. 先读 [已有动作修订和出处](technique-animation-backlog.md)、[母动作来源和改编](../../content/anim3d/README.md) 及 `content/wiki/{fh,sv,fw}.md`。查找服务器上可用、有使用权限的盖奥教学与职业比赛或训练素材。每个动作尽量选同技术、同持拍侧、相近来球高度、步型和机位的两类参考。盖奥用于核对教学意图，职业素材用于观察真实节奏和个体差异。保留原创教学角色，不复刻球员形象。
2. 盖奥的起点包括[正手引拍](https://www.xiaohongshu.com/explore/63414466000000001d024e7f)、[发球串联](https://www.xiaohongshu.com/explore/65aa90b00000000011009a1d)、[分腿垫步](https://www.xiaohongshu.com/discovery/item/673df99e000000000202fa29)。旧交接中的费德勒慢放 0–3.5 秒用于发球准备，桑普拉斯截击连拍用于支撑与跟步。不要把它们套到正手上旋或二发触球。每条新参考先核实内容和可见范围，缺片填「待补」，转写、标题和链接不能算逐帧看过。
3. 原片按解码顺序对应的展示时间戳逐帧阅读，记录来源 ID、机位、左右手、是否镜像、原始帧率、慢放倍率、剪辑点与遮挡。单机位看不清的前臂旋转、掌心朝向、深度或指位标「不可判定」。慢放倍率未知只对比动作先后。以下命令以单个本地短片为例，输出在仓库外，不补帧。

```bash
(
  set -eu
  : "${CLIP:?请将 CLIP 设为服务器上可读取的本地参考短片路径}"
  out=$(mktemp -d /tmp/afterswing-review.XXXXXXXX)
  echo "$out"
  ffprobe -v error -select_streams v:0 -show_streams -show_frames \
    -show_entries stream=avg_frame_rate,r_frame_rate,time_base:frame=best_effort_timestamp_time \
    -of json "$CLIP" > "$out/timing.json"
  ffmpeg -v error -i "$CLIP" -map 0:v:0 -fps_mode passthrough -start_number 0 "$out/%06d.png"
)
```

4. 按事件对齐，不按片长等比例拉伸。击球类以触球为零点，再向两侧标准备、引拍末端、加速、随挥、制动和回位。步法用离地、脚尖或脚跟接地、重心转移、再启动。相邻事件之间逐帧来回看，保留原时长与误差，触球只落在两帧间就记录区间。正面看横移和肩髋，持拍侧看前后距离，斜后方看拍面与脚跟。
5. 3D 以 `docs/design/v3/viewer3d/rig.js` 实际采样为准。阶段时间为 `phase.t × duration_ms`，密集帧时间为 `frames.t0 × duration_ms + i × 1000 / frames.fps`。不能把原始动捕 100 Hz、JSON 采样率、2D 30 fps、检查器 200 Hz 混用。对照关节轨迹时统一世界坐标，保留局部旋转。镜像只做一次，确认拍手和方向标注一致。

每条发现记录一行，缺证据的项单独列出，便于接力复查。

| 动作 / 卡 / 阶段 | 来源及帧号、PTS | 直接观察与遮挡 | 修前 3D 时间与 2D 帧 | 拟修部位及依据 | 修后同帧、回归结果、待复核点 |
|---|---|---|---|---|---|
| fh.topspin / fh-07 / contact | 职业和盖奥各填一行 | 待看原片 | 1550 ms，46–47 | 待定 | 待复核 |

## 5. 动作验收

| 检查部位 | 逐帧观察与通过条件 |
|---|---|
| 脚底与摆动腿 | 分清支撑、脚尖旋转、主动滑步和摆动。固定支撑时以实际接触点测世界坐标漂移，转脚允许脚跟绕前掌走弧。摆动脚有离地间隙、自然落点与制动，鞋底不穿地，膝髋能缓冲。 |
| 全身与手臂 | 连看脚、膝、髋、躯干、肩、肘、前臂到拍头的先后和速度变化。双臂有弧线及惯性，手肘不跳点，骨段不伸缩。腾空时检查整体重心轨迹，避免无支撑时突变方向。骨盆位置只作近似。 |
| 手腕、手掌与球拍 | 区分前臂旋转、腕屈伸和侧偏。允许自然滞后与回弹，禁止用随机抖动表现放松。检查拇指、指根、掌心、拍柄接触和空手平衡，双反两手不互穿。握拍变化应有过渡，拍柄不滑脱。 |
| 球与节奏 | 球、拍面和触球事件同刻一致，明确来球、抛球、反弹和出球。球速可在碰撞处突变，肢体不能瞬移。切削、截击、放小球分别核对节奏。保留教学刻意停顿与自然连贯挥拍的区别。 |
| 可读性 | 同一阶段对照 3D、2D 影片、静帧和技术卡特写。1× 看整体节奏，0.25× 和逐帧看穿模、抖动及支撑。手机尺寸、深浅色、左右手都检查。每个阶段用一句话讲清看哪里和怎么动。 |

## 6. 修正和回归顺序

- 先保留当前渲染作基线。单动作时序看 `content/anim3d/<id>.json` 的 phases、frames 和 variants。多个动作同时异常时，再检查共用的 `rig.js`、`figure.js`、`scripts/flat-take.js`。避免直接手改导出的 PNG 或 MP4。四元数插值保持同半球，接触时刻和支撑点作约束，避免全段平滑抹掉加速峰。
- 手部、拍面、重心和脚底轨迹做修前修后比较。对有固定支撑的区间报告最大漂移，标注单位和时段。检查器对触球附近和末尾淡出有抖动豁免，这些区间要人工复核。不要通过放宽检查阈值消除失败。
- 重新渲染需要 FFmpeg、Node Playwright 与其 Chromium。检查 `scripts/anim3d-stills.cjs` 开头的 `OT_TOOLS`、`PLAYWRIGHT_MODULE`、`PLAYWRIGHT_BROWSERS_PATH`。Pages 测试另需 Python Playwright 和 PATH 上的 chromium。

```bash
# 仅在相应母动作已修改后执行写入命令。下例以正手为例
node scripts/anim3d-check.mjs fh.topspin sv.kick fw.recovery
# 涉及球拍或触球时序变化时，只对有 ball_spec 的动作重算球路
node scripts/anim3d-ball.mjs fh.topspin
node scripts/anim3d-check.mjs fh.topspin
node scripts/anim3d-stills.cjs --flat fh.topspin
node scripts/anim3d-stills.cjs fh.topspin
# fh-07 专项画面受影响时单独重导
node scripts/anim3d-stills.cjs --fh-07
node scripts/anim3d-check.mjs --all --json /tmp/afterswing-motion-check.json
git status --short
# 先核对新增公开资产已列入 git ls-files，再构建
npm run pages:prepare
git diff --check
git diff --cached --check
```

回交时列出实际提交 SHA、已看和待补的来源时段、逐帧记录、修改过的母动作与受影响卡片、修前修后对照、测试结果及遗留问题。遵守 [动作授权与署名](../../content/anim3d/README.md)，公开仓库只放可再分发的教学资产和出处。

## 7. 本次云端基线

- 代码测试 126/126。动作自动检查 `node scripts/anim3d-check.mjs --all` 为 48/48。
- `npm run pages:prepare` 包含类型检查、完整测试、Web / iOS / Android 导出和真实 Pages 路径下的 Chromium 验收。已将 `scripts/home-smoke.py` 接入该流程，覆盖首页切换、偏好、三个 2D 片段播放、深色、字体与临时体验隔离。
- 本轮没有重新采集职业选手或盖奥视频，没有执行服务器同步、真人逐帧签收或真机验收。
