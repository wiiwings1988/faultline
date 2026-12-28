# 多人联机部署与使用说明（1V1–4V4 · 状态同步 / 帧同步 / 无服 P2P）

## 架构概览

- **双模同步引擎（支持局内热切换）**：
  - **确定性数学基座**：[`src/units/det-math.ts`](../src/units/det-math.ts) 与 [`src/domain/det-math.ts`](../src/domain/det-math.ts) 提供纯 IEEE-754 代数实现的 `detSin` / `detCos` / `detAtan2` / `detHypot`、指令坐标量化（`quantizeNetNumber`）与 32 位状态校验和（`Sim.stateHash()`）；[`scripts/check-architecture.mjs`](../scripts/check-architecture.mjs) 静态门禁禁止在 `src/domain/` 与 `src/units/` 中调用 `Math.random` 及跨引擎非确定性超越函数。
  - **状态同步（权威服，`syncMode: 'state'`）**：[`server/room.ts`](../server/room.ts) 独立运行 20 Hz 确定性 `Sim`，按视野计算战争迷雾并下发量化增量快照（Entity Delta），防作弊且低端设备零逻辑负担。
  - **帧同步（转发服，`syncMode: 'lockstep'`）**：服务端**不实例化 `Sim`**（零逻辑算力与堆内存开销），仅每 2 tick（100ms）打包并转发确定性指令回合包（`LockstepTurnBundle`），客户端在本地 Worker（[`src/platform/lockstep-match.ts`](../src/platform/lockstep-match.ts)、[`src/platform/worker.ts`](../src/platform/worker.ts)）以相同 `matchSeed` 运行确定性模拟，并每秒上报 `stateHash()` 校验防偏帧。
  - **局内热切换（`状态同步 ⇄ 帧同步`）**：服务端全程记录紧凑指令日志（`matchActionLog`）并共享同一套确定性回放引擎 [`src/platform/sim-replay.ts`](../src/platform/sim-replay.ts)。房主不仅可在建房/房间页切换模式，**对局进行中也可在暂停菜单（`F10`）一键无缝切换**：
    - `状态同步 → 帧同步`：服务端冻结当前 tick 并下发指令日志与期望哈希，各客户端回放至交接 tick 并校验哈希一致后，服务端立即销毁 `Sim` 释放算力并切入轻量转发。
    - `帧同步 → 状态同步`：服务端即时按指令日志重建并回放 `Sim` 至交接 tick，下发全量快照接管权威推进（出现偏帧告警时也可一键纠正）。
  - **无服 P2P 直连（`transport: 'p2p'`）**：[`src/platform/p2p-transport.ts`](../src/platform/p2p-transport.ts) 基于浏览器原生 WebRTC `RTCDataChannel`（星型拓扑，房主浏览器兼任本地房间与回合转发，支持 1V1–4V4 与电脑 AI，通过压缩邀请码/应答码完成零服务器握手）。在**无 Node 服务器或仅打开本地 `StarCraft3.html`** 时仍可直接多人联机。
- **客户端接入**：统一集成于 [`StarCraft3.html`](../StarCraft3.html) → **联机** 或 **对战 → 联机大厅**。
  - 支持房间列表、6 位房号加入、`?room=CODE` 邀请链接直达房间、席位/种族/AI 策略编辑、房间聊天、90 秒断线重连恢复，以及无服 P2P 建房与邀请码加入。
  - **局内对话与盟友战术信号**：支持 `Enter` 打开聊天（团队局默认 `[盟友]`、1V1 默认 `[所有人]`，`Shift+Enter` 直达 `[所有人]`、`Ctrl+Enter` 直达 `[盟友]`、`Tab` 循环切换频道与单人私聊 `[致 玩家]`）、左下角自动渐隐浮层、`F11` 消息记录与玩家发言屏蔽（Squelch），以及 `Alt` + 点击地面/小地图（或 `Alt+G`）向同阵营盟友发送带三维脉冲信标与雷达波纹的战术信号（`tactical_ping`，支持 `空格` 定位）。`allies` 与 `tactical_ping` 在服务端（[`server/room.ts`](../server/room.ts)）与无服宿主（[`src/platform/p2p-transport.ts`](../src/platform/p2p-transport.ts)）均严格按 `side` 路由，不向敌方下发。

## 七族房间与跨图对战

在「联机 → 创建房间」选择七族中的任一阵营，房主可在创建页和房间地图下方设置星际或魔兽规则。访客能查看本局规则。房主切换后，未开战的访客需要重新准备。无服 P2P 使用同一套房间规则，开局将选定规则写入每个参战席位，断线恢复和帧同步重放沿用开局记录。旧三族记录省略 `rules` 时仍使用原开局。

[联机布局编码](../src/platform/room-layout.ts)传输有界通行层、顶点高程和地图点位。地图原包留在本机。房间服与客户端需要使用配套版本。已在本机通过两条 WebSocket 连接验证 W3X 导入、亡灵对异虫的换规则与就绪、双方指令、投降结算和回房，并核对双方以同一开局记录推进 60 步的状态摘要。直连仅核对了本机房主与电脑的规则、席位和开局，跨设备联机待验。

## 人族编制

每位真人可以在自己的席位设置或个人快捷栏选择「SC2 经典人族」和「原创新人类」。房主可以分别设置每个电脑席位，不能替其他真人选编制。随机种族的选择只在抽到人类时生效。玩家换座时带走自己的编制。非房主修改种族或编制后需要重新准备，房主改自己或电脑的编制会取消其他玩家的准备状态。

房间服按每个席位的 `rosterMode` 生成参战名单，断线重连沿用开局名单。房间顶层同名字段只兼容旧客户端，代表房主个人的编制。此功能需要客户端和房间服同时更新。仅执行 `npm run build` 不会替换运行中的 Node 服务。

---

## 本机启动（开发 / 局域网试玩）

1. 先构建客户端产物（如尚未构建）：
   ```bash
   npm run build
   ```
2. 启动联机服务器（默认监听 `0.0.0.0:8787`，同时提供静态页面与 `/ws`）：
   ```bash
   npm run server
   ```
3. 打开浏览器访问 `http://localhost:8787/`（或打开多个标签页），进入 **联机**，创建或加入房间即可。
   - 若直接打开根目录 `StarCraft3.html`（`file://` 协议），客户端默认连接 `ws://localhost:8787/ws`，也可在页签内修改服务器地址或用 URL 参数 `?ws=wss://starcraft.woa.com/ws` 指定。

---

## `anydev` / Nginx 内网服部署

静态资源已由 `scripts/deploy-lan.sh` 发布到 Nginx（如 `https://starcraft.woa.com/`），联机服只需在同机运行纯 WebSocket 模式即可：

```bash
# 仅启动 WebSocket + 健康检查接口（静态资源仍由 Nginx 直接提供）
PORT=8787 SERVE_STATIC=0 npm run server:ws-only
```

在 Nginx 对应 `server {}` 块中增加 WebSocket 与状态接口反代：

```nginx
location /ws {
    proxy_pass http://127.0.0.1:8787/ws;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_read_timeout 3600s;
    proxy_send_timeout 3600s;
}

location /api/mp/ {
    proxy_pass http://127.0.0.1:8787/api/;
    proxy_set_header Host $host;
}
```

客户端通过 `https://starcraft.woa.com/` 打开后，会自动识别并默认连接 `wss://starcraft.woa.com/ws`，无需玩家手动填地址。

### 健康检查接口

- `GET /api/health`（Nginx 反代后 `GET /api/mp/health`）：返回当前房间数、对局中房间数、在线人数、单 tick 平均/峰值耗时（ms）与进程内存占用。
- `GET /api/rooms`（Nginx 反代后 `GET /api/mp/rooms`）：返回当前公开房间摘要列表。

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | 监听地址 |
| `PORT` | `8787` | 监听端口 |
| `SERVE_STATIC` | `1` | 设为 `0` 时关闭内置静态文件服务（推荐配合 Nginx） |
| `STATIC_DIR` | 自动探测最新构建的 `out` / `out-web` | 内置静态服务目录 |

---

## 已知问题与暂缓项记录

### 1. 无服 P2P 直连（当前暂缓推进，已构建、未真机测）

[`src/platform/p2p-transport.ts`](../src/platform/p2p-transport.ts) 与联机大厅中的「无服 P2P 直连」入口已实现原型并随包构建，但按制作人指示**暂时不做进一步开发与真机联调**；已知问题归档如下，待后续需要无服公网联机时再专项补齐：

- **NAT 穿透失败（缺 TURN 中继）**：当前仅配置公共 STUN（`stun.l.google.com:19302`），无自建 TURN 服务器。同局域网或普通锥形 NAT 可直连，但国内访问 Google STUN 易超时（1.6s 后退化为仅本地局域网候选），双方处于对称型 NAT（手机热点、严格公司内网防火墙）时 WebRTC 无法建连。
- **手工复制粘贴握手门槛高**：零信令服方案要求房主复制压缩 SDP 邀请码发给访客、访客生成应答码回传、房主再粘贴确认；2V2/4V4 需对每个访客逐一重复握手。
- **房主单点与防作弊边界**：房主浏览器兼任星型转发节点，关页/掉线会立刻中断整局（无自动主机迁移）；各端本地持有全图 `Sim`，防开图能力弱于权威服状态同步。
- **弱网队头阻塞与大地图分片未实测**：WebRTC 有序可靠 `RTCDataChannel`（SCTP）丢包会阻塞后续回合包；自定义大地图的 44 KB 分片重组链路尚未在真实浏览器间实测。

### 2. 中后期局内热切换（> 3 分钟多人局）

当前 `状态同步 ⇄ 帧同步` 局内热切换基于从 tick 0 重演完整指令日志（[`src/platform/sim-replay.ts`](../src/platform/sim-replay.ts)）。无头实测：`1V1 ashes` 打至 5 分钟重演耗时约 2.9s（安全），但 `2V2 storm` 高密度混战在 3 分钟耗时 9.4s、5 分钟耗时 14.9s、9 分钟耗时 25.1s，会超过 [`server/room.ts`](../server/room.ts) 的 `SWITCH_TIMEOUT_MS = 10_000` 并同步阻塞 Node 事件循环。若需支持多人中后期无感热切，后续需升级为「定期世界状态检查点 + 增量重演」。

### 3. 帧同步无头一致性验证记录（2026-12-25）

- **跨 JS 引擎位级一致性（已通过）**：同一份 `esbuild` IIFE 产物（约 2.9 MB）在 4 个运行时（覆盖 **V8 / JavaScriptCore / SpiderMonkey** 三大主流 JS 引擎：`Node.js v24.6.0 V8`、`Apple Safari JavaScriptCore jsc`、`Google Chrome 159.0.8154.113 V8`、`Mozilla Firefox 162.0 SpiderMonkey`）同台运行：
  - `det-math` 10,000+ 次 IEEE-754 64 位浮点位模式校验 4 端完全一致（`0x8f5631bd`）。
  - 11 场整局（7 张地图含 3 张解码 SC1 `.scm`、1V1/2V2/4V4、三族 + 人族双阵容、沙尘暴天气、`classic` 旧场景、三族全技能高密度混战，共 10,260 ticks / 266 检查点）4 端 `Sim.stateHash()` 100% 位级一致，0 分歧。
- **Node 无头 100 场与边界项（已通过）**：100 场并行全分支验证（100/100 PASS，含跨视角修补 `physics.ts` 狂热者冲锋只读副作用）、沙尘暴天气校验、实跑 WS 断线 90 秒宽限内重连补帧全部通过。
- **双浏览器真实整局 E2E 联机实跑（已通过）**：实启 Node 服务端托管 `out/`（`StarCraft3.html` 正式产物），双独立 Google Chrome 159（WebGL2 + 真实 Web Worker + 真实 WS）全流程一次通过，全程 `pageerror=0`、`console.error=0`：
  - 单机 `StarCraft3.html` 对战冒烟通过（实时时钟推进至 `00:34`、WebGL 画面正常）。
  - 联机大厅创房/房号直连/异虫选族准备/3 秒倒计时开战 → 1V1「帧同步」实时推进（`01:28`/`01:30`，服务端 `avgTickMs=0`，0 偏差）。
  - 局内暂停菜单真实点击双向热切换：`帧同步 → 状态同步`（`02:33`/`02:34`）→ `帧同步`（`03:35`/`03:37`），无缝衔接、0 偏差。
  - 客端局内刷新页面，凭 `sessionToken` 重连并通过重演补帧追至 `04:57`/`04:56`（0 偏差，热切换按钮恢复可用）；房主投降后双端分别弹出「中枢陷落 / 战区胜利」结算页。
  - 实跑顺带捕获并修复 5 处真实缺陷：`Sim.command` `NaN` 误归零、`build.mjs` 缺 `lockstep-match.js -> worker.js` 依赖致冷加载卡死 67%、补帧/重连漏发 `sync_mode_switched` 锁死按钮、`LockstepMatch` 帧队列无上限积压慢动作、联机暂停菜单每帧重写 `innerHTML` 致按钮点击脱焦。
- **既有回归现状（如实记录）**：`tsc --noEmit` 与 `scripts/check-soldier.mjs` 通过；`npm run smoke` / `npm run verify` 的仓库浏览器脚本因本机缺少 Playwright 缓存二进制 `chromium_headless_shell-1248` 未能拉起；`scripts/check-architecture.mjs`、`npm run check:rig` 与 `npm test` 存在若干归属其他并行会话或旧基线的失败项（详见交接报告），未擅改既有基线。
- **尚未验证范围**：跨 CPU 架构对照（ARM64 vs Windows x86-64）；无服 P2P 真机联调（已暂缓）；仓库内置 `tests/*.browser.mjs`（待补齐 Playwright `chromium_headless_shell-1248` 后可直跑）。
