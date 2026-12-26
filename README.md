# dsh-cura

> Cura，拉丁语的「照看、照料」。在 DeepSeek Harness 里替你照看生活——健康记录、周期关怀、常用坐标、出门查路、点杯咖啡；DSH 里**所有会话**随叫随到。

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![平台](https://img.shields.io/badge/platform-Windows%20%7C%20DSH%20desktop-5b5bd6)

**dsh-cura** 是 [DeepSeek Harness](https://chat.deepseek.com)（DSH）的私人生活管家插件：一份生活关怀层挂在插件根 ctx 上，主对话框、子会话、任何渠道会话都共享同一份关怀上下文。

```
 DSH 任何会话（主对话框 / 子会话 / 其它渠道…）
 ┌────────────────────────────────────────────┐
 │ 生活关怀层（插件根 ctx，全部会话可见）        │
 │   健康记录 · 周期关怀 · 常用坐标 · 管家工具   │
 └────────────────────────────────────────────┘
        │ 注入                     │ 工具
        ▼                          ▼
  systemPrompt            say_aloud / voice_chat(beta)
  cura:health / places     health_log / health_profile
  cura:butler（MCP 引导）  管家 MCP（高德 / 瑞幸）
```

> 从 0.9.x 起，插件不再包含 QQ 伴生层：回复规则、人设、语料、情境规则库与自动学习、QQ 来电配置、常驻托管的 Python 通话引擎都已移除。它只是一个在 DSH 里照看生活的插件。

## 功能

| 功能 | 状态 | 说明 |
|---|---|---|
| 健康日志（所有人通用） | ✅ | 面板「健康日志」页手动记一条，或在任意会话里说（`health_log` 工具自动抽取：睡眠、质量、情绪、运动、体重、血压、心率、备注）；这一页与经期无关，历史只列通用健康记录；同意「每日关怀」后，近 7 天汇总 + 关注目标每轮注入**所有会话**，Cura 会顺势劝早睡/夸坚持。数据只存本机 `health.json`（gitignored） |
| 周期打卡与经期起点（仅在周期关怀） | ✅ | 经量 `flow`（0 无 / 1 点滴 / 2 少量 / 3 正常 / 4 大量）与症状多选（痛经、疲劳、腰酸…）只出现在「周期关怀」页的今日打卡里，`health_log` 工具仅在用户主动提到经期时才接收这些字段。说一句「今天月经来了」或在「周期关怀」页点「月经今天来了」→ `recordPeriodStart` 把末次月经推到当天并写入历史（同一天重复记录只留一条），**当日就是月经期第 1 天** |
| 每日关怀（开关 + 挡位） | ✅ | 面板「健康日志」页顶部「每日关怀」卡，数据存 `health.json` 的 `care`：`consent` 默认 `unset`（还没问过）→ 只让 agent 在话题自然相关时问一次，表态前不读取、不记任何健康/周期数据；`on` 才注入数据；`off` 什么都不提不记。挡位：轻触 `light`（仅主动提及时顺手记一笔）/ 日常 `daily`（每天关心一次，没打卡时轻提一句）/ 上心 `attentive`（早晚各一次，追问昨天不适，提醒吃饭休息）。未开启周期关怀时，指令只谈睡眠、心情、精力等通用状态，不出现经期字样；开启后才加入经期关心。聊天里回答后由 `care_prefs` 工具写入，面板可随时改 |
| 周期关怀（独立的可选模块，默认关） | ✅ | 面向有月经周期的人，与性别字段无关、不强制开关：在面板「周期关怀」页开启后，才有经量/症状打卡、打卡记录、日历与四阶段（月经/卵泡/排卵/黄体）估算，今日阶段 + 相处建议注入所有会话。未开启时不展示任何经期内容，「每日关怀」文案也不会提经期/周期。阶段建议可在面板改。生活方式参考，非医疗建议 |
| 管家工具（butler） | ✅ | 把外部 MCP server（高德地图、瑞幸点单等）挂进**所有会话**。server 清单来自 Config `butlerServers` + 面板「出行」「瑞幸」页写入的 `travel.json` / `luckin.json`（同名以面板为准）。与 DSH 设置里的 MCP 连接管理不冲突 |
| 出行 · 高德面板 | ✅ | 填高德 key 或完整 MCP 地址 → 校验/打码 → 真连一次（握手 → 工具列表 → 试调只读工具）；「常用坐标」卡支持地名查坐标并注入 `cura:places`，模型算「附近」时不用每轮反问你在哪 |
| 瑞幸 · 点单面板 | 🧪 beta | 填 token → 存储/打码 → 探针只握手与列工具，**绝不试调**（有会真实下单的 `createOrder`）。真实下单流程尚未实操验证 |
| DSH 内语音 | 🧪 beta | `say_aloud` 用本机扬声器朗读；`voice_chat` 启动一段电脑前语音对话（`engine/engine.py dsh-chat`）。依赖本机麦克风/扬声器与 Python 依赖，首次使用可能要调设备 |
| 语音大脑代理 | ✅ | `/cura/v1/chat/completions` 挂在宿主 webServer 的 exact 路由上（不自开端口），经 `connection` 准入或以本进程内存 token 鉴权；供语音引擎调用当前会话的模型 |
| 面板（DSH 侧边栏 "Cura"） | ✅ | 四页：**健康日志 / 周期关怀 / 出行 · 高德 / 瑞幸 · 点单 · beta**。数据走 Typert Remote（`curaCare` 命名空间，宿主行 `lib/rules-remote.js`，id 沿用历史名），所有改动实时落盘、下一条消息生效 |

## 安装（Windows + DSH 桌面版）

> 需要 Node.js ≥ 20。

### 方式一：dsh plugin（推荐）

```powershell
dsh plugin --profile web add dsh-cura
```

`--profile` 换成你实际在用的 profile（默认 `web`）。这条命令会在 profile 目录里装包并把插件登记进 bundles，装完重启 DSH 即可。

### 方式二：npm 手动装

1. 进 DSH profile 目录装（默认 profile 一般是 `~/.dsh/profiles/desktop`，装了多个 profile 时就选你用的那个）：
   ```powershell
   cd <DSH profile 目录>
   npm install dsh-cura
   ```
2. 编辑同目录的 `package.json`，把插件登记进 bundles（`dependencies` 那行 npm 已经写好了）：
   ```jsonc
   "dsh": { "profile": { "bundles": [ "dsh-cura" /* 追加到数组 */ ] } }
   ```
3. 重启 DSH。插件设置页里填机器相关项（见「配置」）。

包的默认路径（`health.json` / `travel.json` / `luckin.json` / `say.ps1` / `stt-whisper.py` / `engine/`）全部按**插件包根目录**推导，装在哪个盘都不用改；要挪到别处（比如放自己的数据盘）在 profile 层覆盖即可。

### 方式三：从源码（要改代码/跟 main 走时用）

1. 把仓库克隆到固定位置：
   ```powershell
   git clone https://github.com/slow-stack/dsh-cura.git <你的目录>
   ```
2. 在 DSH profile 的 `node_modules` 里建 junction（以默认 profile 为例）：
   ```powershell
   cmd /c mklink /J "<DSH profile 目录>\node_modules\dsh-cura" "<你的目录>"
   ```
3. 编辑 `<DSH profile 目录>\package.json`，两处登记：
   ```jsonc
   "dependencies": { "dsh-cura": "link:<你的目录>" },
   "dsh": { "profile": { "bundles": [ "dsh-cura" /* 追加到数组 */ ] } }
   ```
4. 重启 DSH。

> ⚠️ 踩坑提示（都是实测踩过的）：bundle 层 `cordis.patch.yml` 必须是 `- insert:` 操作方言；插件 `package.json` 必须带 `"dsh": {"bundle": {"patch": "./cordis.patch.yml"}}` 元数据，否则加载器静默跳过；只放 node_modules 不登记 bundles 不会加载。

## 配置

机器相关的值（Python 路径、引擎目录）**不要**写进本仓库——在 profile 层的 `cordis.patch.yml` 按 id 覆盖：

```yaml
- id: dsh-cura
  name: dsh-cura
  config:
    provider: xdpool
    model: deepseek-v4.1-flash
    enginePython: <你的 python.exe>   # 可选，留空则用 CURA_PYTHON 或 PATH 里的 python
    engineDir: <插件目录>\engine       # 可选，voice_chat 用
- id: dsh-cura-rules-remote
  name: 'dsh-cura/rules-remote'
  config: {}                          # 行 id / 模块路径沿用历史名，功能是 curaCare 数据面
```

其余字段都在 Config schema 里，重启后在 DSH 插件设置页可视化修改：

| 字段 | 默认 | 说明 |
|---|---|---|
| `provider` / `model` | `xdpool` / `deepseek-v4.1-flash` | 语音对话优先使用的模型组合（失败自动回退） |
| `systemPrompt` / `maxTokens` / `historyLimit` | 见 schema | 语音对话的人格与长度限制 |
| `comboTimeoutMs` / `replyTimeoutMs` / `idleTimeoutMs` | 8000 / 25000 / 8000 | 语音回退组合的超时策略 |
| `enginePython` / `engineDir` | 空 | `voice_chat` 用；不再常驻托管引擎 |
| `sayScript` | 包内 `say.ps1` | `say_aloud` 用的合成脚本 |
| `healthFile` / `travelFile` / `luckinFile` | 包根对应 json | 数据文件位置 |
| `butlerEnabled` / `butlerServers` / `butlerPrompt` | `true` / `'[]'` / 内置引导语 | 管家 MCP 挂载 |

## 组件说明

### lib/care.js（生活关怀层 · 所有会话）

挂到插件根 ctx 的 systemPrompt，DSH 里任何会话都能看到同一份关怀上下文。

| 条目 | order | 内容 | 形态 |
|---|---|---|---|
| `cura:butler` | 93 | 管家引导语 + 当前已挂的 server 清单 | section（函数文本，每轮重读） |
| `cura:health` | 94 | 近 7 天汇总 + 关注目标 + 周期关怀 | context（动态） |
| `cura:places` | 94 | 面板里存的常用坐标 | context（动态） |

设计取舍：

- 每条注入都显式 `interpolate: false`：文本里有用户自己写的地名/备注，一旦出现 `{{x}}` 形式，宿主会抛 unknown prompt variable 把整轮 pre-step 打崩。
- 每条单独 try/catch：一条 section 重名不会连坐另两条；挂不上的进 `failed` 并记日志，全部失败时显式 warning「未挂上任何条目」。
- 宿主没有 `systemPrompt` 服务时不挂并记 warning，不再回退到任何渠道专用模式。

### lib/butler.js（管家工具挂载）

让所有会话里的 Agent 调用外部 MCP server，把「照顾」落进现实：点咖啡（瑞幸 MCP）、查地点/路线/天气（高德 amap MCP）等。

配置（机器相关项请写在 profile 层 patch）：

```jsonc
// dsh-cura 的 Config.butlerServers（JSON 数组；默认 [] = 关）
[
  { "serverName": "luckin", "transport": "streamable-http", "url": "http://你的云服务器:3000/mcp",
    "headers": { "Authorization": "Bearer xxx" } },
  { "serverName": "amap", "transport": "stdio", "command": "npx",
    "args": ["-y", "@amap/amap-maps-mcp-server"], "env": { "AMAP_MAPS_API_KEY": "你的key" } }
]
```

- 挂载走 DSH 官方通道：`loader.import('@deepseek-ai/dsh-mcp-client')` → `scope.plugin(mcpPlugin, config)`，挂在插件根 ctx（所有会话）。
- 重名防御：挂载前读核心连接表，同一 `serverName` 已在 DSH 设置里连接的以核心为准、跳过并记 warning。
- server 挂了不连坐：`failOnStartupError: false` + 后台汇报结果。
- 引导语 `butlerPrompt` 作为 `cura:butler` 注入，让模型把工具和「照顾人」的场景对上。

### lib/travel.js（出行 / 高德面板）

- 两种输入：裸 key（16–64 位十六进制 → 自动拼 `https://mcp.amap.com/mcp?key=…`）或完整 MCP 地址。
- key 只以明文存本机 `travel.json`（gitignored、不进包），面板只回打码地址与末四位；测试结果里也不含完整 key。
- 「测试连接」按 `initialize` → `notifications/initialized` → `tools/list` → 试调只读工具走，失败就停在哪一步并把原始报错贴回面板。
- 「常用坐标」：地名 → `maps_geo` 查坐标（可带城市消除歧义）→ 存成「学校 / 家」等，注入 `cura:places`；上限 20 条，按 `名字|坐标` 去重。

### lib/luckin.js（瑞幸面板 · 🧪 beta）

> **beta**：token 保存、MCP 握手、工具列表都已实测通过，但**真实下单流程一次也没跑过**。

- 端点固定 `https://gwmcp.lkcoffee.com/order/user/mcp`（streamable-http），鉴权走 `Authorization: Bearer <token>`。
- token 只存本机 `luckin.json`，面板只回打码串与末四位；有效期按「写入时间 + 30 天」估算，不是平台承诺。
- 探针绝不试调工具，只握手 + 列工具，不替用户下单。

### lib/rules-remote.js（宿主数据面 · `curaCare`）

- 服务名 `curaCare`（文件与行 id 沿用历史名），`inject: []`——不依赖 agents / llm / configEditor。
- 方法只有 16 个：`getHealth` / `saveHealthProfile` / `saveHealthConfig` / `saveCycle` / `addHealthLog` / `deleteHealthLog` / `getTravel` / `saveTravel` / `testTravel` / `locateTravel` / `aroundTravel` / `savePlace` / `deletePlace` / `getLuckin` / `saveLuckin` / `testLuckin`；客户端 `lib/client.js` 的 descriptor 一一对齐。
- 状态放模块级 WeakMap（不用 `#` 私有字段），兼容 cordis traceable Proxy。
- `saveCycle({ recordPeriodStart })`：校验合法日期且不晚于今天，去重写入历史（最多留 24 条），并把 `lastStart` 设为该日。

### engine/（Python 语音引擎）

DSH 内语音对话的 Python 侧：采集（sounddevice，WDM-KS 优先）→ VAD/断句 → faster-whisper ASR → 大脑（DSH 的 `/cura/v1` 路由，或自填 OpenAI 兼容端点）→ TTS → 播放，含打断（barge-in）。`voice_chat` 工具按需调用 `engine/engine.py dsh-chat`，不再常驻托管进程。

- `config.json`、`engine.log`、探针产物与 `.scratch` 下的探索脚本都不入库（含本机路径）。

### say.ps1（语音合成助手）

```powershell
powershell -NoProfile -File <插件目录>\say.ps1 -Text "要说的话" -Out "$env:TEMP\reply.mp3"
```

优先云 TTS，失败自动降级为 Windows 离线 SAPI 语音；`say_aloud` 工具合成后用 `play-audio.py` 播放。

### stt-whisper.py（STT 包装器）

faster-whisper 包装，接受 `--file {file} --out {out}` 形式的调用。

## 开发

```bash
npm install          # 只是跑测试用的开发依赖（@deepseek-ai/schemastery）
npm test             # 一次跑完所有单测
npm test -- travel   # 只跑指定的（cycle / plugin / brain / care / travel / luckin / remote / release-body / tts-inject）
```

单测都在 `tests/`，全部直接驱动 `lib/` 里的生产函数（不 mock 掉被测对象），覆盖：

| 套件 | 管什么 |
|---|---|
| `test-cycle.mjs` | 健康日志聚合 + 周期推算的纯函数 |
| `test-plugin.mjs` | 装载面：`inject` 只含 `tools`、`resolveDshHome` 三级优先级、大脑回退与冷却、`assistant.source` 契约 |
| `test-brain.mjs` | 大脑代理准入（cookie / 本机 token / 跨站拒绝 / 只档 `/cura/v1/chat/completions`）与回退策略 |
| `test-care.mjs` | 生活关怀层：名字表、渲染器降级、注册顺序、单条失败不连坐、`health_log` 的 flow/symptoms/periodStarted 接线 |
| `test-remote.mjs` | `curaCare` 数据面全方法（stub cordis ctx 直测）+ traceable proxy 回归 + 经期起点/去重/上限 + 出行/瑞幸接线 + client descriptor 对齐 |
| `test-travel.mjs` | 高德 key 收敛与打码、MCP 探针（真起 127.0.0.1 假 server）、常用坐标、`placesPrompt` |
| `test-luckin.mjs` | 瑞幸 token 收敛、到期推算、探针带 `Authorization` 且**绝不试调**（防误下单） |
| `test-release-body.mjs` | Release 正文骨架：提交筛选、手写说明解析、四段格式、CLI 落盘 |
| `test-tts-inject.mjs` | say.ps1 的 stdin 传参安全（不把模型输出拼进命令/脚本） |

不联网：所有 MCP 交互都打本机 `127.0.0.1` 上的假服务端；临时文件一律落系统临时目录，不往仓库里写。

CI 在 `.github/workflows/test.yml`：每次 push 与 PR 都跑 Node 20 / 22 两档。安装依赖特意用 `npm install --omit=peer`——只装 `schemastery`，另外三个 peer 故意缺席，因为 `rules-remote` 的降级路径正是测试要覆盖的形状（装上反而测不到）。

### 发版

推一个 `v*` 标签就会自动发版（`.github/workflows/release.yml`）：

```bash
npm version patch --no-git-tag-version   # 或 minor / major，改 package.json
git commit -am "chore: 发版 0.9.2"
git push
git tag -a v0.9.2 -m "v0.9.2"
git push origin v0.9.2                   # ← 这一步触发整个流程
```

流程分三段，任何一段红了后面都不跑：**test**（Node 20 / 22 双档）→ **publish**（校验版本一致、查 registry、`npm publish --access public --provenance`、回查确认可见）→ **release**（列提交拼正文建 GitHub Release，正文格式见 `.github/scripts/release-body.mjs`；想手写加 `release-notes/v<版本>.md`，首行 `# 标题`）。

需要仓库里配 `NPM_TOKEN`（Settings → Secrets → Actions），权限是 npm 的 Automation token；`--provenance` 需要 workflow 的 `id-token: write`。

### 发版演练

手动触发时勾上 `dry_run`：

```bash
gh workflow run release.yml -f tag=v0.10.0 -f dry_run=true
```

照样跑完整测试和全部校验，把 Release 标题和正文打在日志里，**不发 npm、不建 Release**；标签可以还不存在。

## Roadmap

- [x] 生活关怀层（`lib/care.js`）：健康汇总 / 周期关怀 / 常用坐标 / 管家 MCP 挂到插件根 ctx，所有会话共享
- [x] 「记一笔」：健康日志与经期起点（经量 / 症状 / 一键记录月经第一天）在面板与 `health_log` 工具两端可用
- [x] 管家面板页（高德先行）：面板填 key → 写 `travel.json` → 自动挂 `amap`（所有会话），带真连测试
- [x] 管家面板第二页（瑞幸）：面板填 token → 写 `luckin.json` → 自动挂 `my-coffee`（所有会话），探针只握手不试调
- [ ] 手机健康数据导入：Apple Health export.zip / Health Connect 导出文件解析入库（本机解析，不上传）
- [ ] 管家面板通用化：`butlerServers` 可视化编辑 + 各 server 连接状态展示
- [ ] 周期关怀更准：支持记录结束日、按历史周期长度自适应估算
- [ ] 语音通话（`voice_chat`）从 beta 走向稳定：设备选择与更有耐心的首次配置引导

## 致谢

- [tabler/tabler-icons](https://github.com/tabler/tabler-icons) —— 面板图标（MIT，`<path d>` 数据内联在 `lib/client.js` 的 `ICON_PATHS`，版权声明见仓库根 [NOTICE](NOTICE)）

## 免责声明

健康与周期相关功能均为生活方式参考，不构成医疗建议；如有明显不适或周期紊乱请就医。瑞幸面板属于 beta，真实下单前请自行确认订单与支付信息。
