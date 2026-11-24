# PITFALLS.md — 错误谨记清单

> 本文件记录**已经踩过的坑**：症状（现象）→ 根因 → 规避（正确做法）→ 验证。新增问题请追加到对应章节，不要写成通用教程。

---

## 一、插件加载与崩溃

### 1. factory 里抛出异常 = 整个面板消失

- **现象**：插件装上后侧栏入口、面板全都不出现，控制台只有一行 boot 失败。
- **根因**：`window.__ModuleLoader__.load({ factory })` 的 factory 抛错会冒到 boot 闸门，DSH 判定该条目未激活。
- **做法**：`factory` 整体包在 `try/catch` 里，任何异常都 `return { apply: function noop() {} }`，让插件退化成"不显示"而不是炸掉页面。`test/panel.cjs` 有回归断言。

### 2. `import failed` → `web boot: 1 entry did not activate`

- **现象**：DSH 启动日志出现 `@local/activity-heat: import failed`，插件整条不激活；改好代码后刷新页面、开关插件都没用。
- **根因**：profile 里 `link:` 指向的目录被迁移/删除（曾从 `Tharyla-EEG-v3-admin/plugins/...` 迁到 `D:\codex-project\dsh-activity-heat`）。Host 在启动那一刻做了 `import()`，**失败结果也会进 ESM 解析缓存**。
- **做法**：
  1. 确认 `profiles/<name>/node_modules/@local/activity-heat` 这个 junction 指向真实目录；
  2. 确认 `package.json` 的 `link:` 路径正确；
  3. **完全退出 DSH 再启动**（关窗口、刷新页面、开关插件都不算）。
  4. 排查入口：`%APPDATA%\@deepseek-ai\dsh-desktop\logs\crash-*.log` 会写明确原因。

### 3. 重启后插件不加载，必须手动开关一次

- **现象**：重启 DSH 后插件没出现，去插件列表关一下再开就好了。
- **根因**：`dsh.client.immediately: true` 让 client 模块在重启时早于 UI 的 `slots` 服务执行；若插件**没有在返回的插件对象上声明 `inject`**，只在 `apply` 内部用 `ctx.inject(['slots'])` 异步等待，宿主的 client 运行时会把该插件判为 `waiting for activation`（源码里的 `waitingFor: Object.keys(fiber.inject)…`）并且**不再重试**激活，于是整插件不挂载，只有重新 apply（禁用/启用）才激活。
- **做法**：**在返回的插件对象上声明插件级 `inject: ['slots']`**，由 cordis 在 `slots` 就绪后再调用 `apply`（正是 DSH facade 报错里给的写法：`return { inject: ['slots'], apply(ctx) { ctx.slots.… } }`）；`apply` 内直接用 `ctx.slots` / `ctx.get('slots')`，不要再把 `ctx.inject(['slots'])` 当作唯一激活路径。`test/boot-timing.cjs` 已加断言（插件必须声明 `inject: ['slots']`）。
- **注意**：动态加载的插件拿到的 ctx 是受控 facade，**不暴露 `ctx.inject`**（访问会抛错）；这类插件更必须走插件级 `inject` 声明。

### 4. `declares dsh.client but exports no "./client" bundle`

- **根因**：`package.json` 的 `exports` 少了 `"./client"`，或 `dsh.client` 声明了但文件不在 `files` 里。
- **做法**：`exports` 必须有 `"."`、`"./client"`、`"./package.json"`，`files` 覆盖所有运行时文件（含 `assets/`）。

### 5. 抢占宿主 single 席位 → 重启后整条插件不加载

- **现象**：重启 DSH 后插件消失（侧栏入口、面板都没有），在插件列表「禁用再启用」又出现。
- **根因**：把组件注册到宿主**已占用**的 **single** 席位且同优先级。例如 `sidebar.toggle.badge` 已被内置 `client-ui-settings-general` 的 `DesktopUpdateBadge` 以 priority 0 占用，`slots.register` 会抛 `single slot "..." already has a registration at priority 0`。异常发生在启动的 apply 链路里，会导致本插件其余席位全部注册不上 → 整插件消失；手动开关（重新 apply）才恢复。
- **做法**：**不要抢宿主 single 席位**（折叠徽章已移除）。确需 shadow 时用不同 priority —— slot 规则是「数值最低者渲染」，如贴底的 `shell.bottom` 被内置 inspector 以 0 占用，就用 `priority: -1000` 遮蔽。`npm test` 已断言不再注册 `sidebar.toggle.badge`。

### 6. 违反官方插件规范：require Harness Client 包 / 非官方注册形态

- **官方手册**（随 DSH 发布，位于 `@deepseek-ai/dsh-agent-preset/skills/cordis-plugin-development/`：`SKILL.md`、`references/ui-plugin.md`、`references/host-plugin.md`、`references/practices.md`）明确规定：
  1. bundle 在 `package.json` 声明 `dsh.bundle.patch`，由 `cordis.patch.yml` **插行**注册 Host 插件；
  2. UI 插件额外声明 `dsh.client`（`platform/immediately/inject`）+ `./client` 导出；
  3. 浏览器侧用 `window.__ModuleLoader__.load({ id: 包名, factory })` 注册**惰性 factory**，返回 `{ inject: ['slots'], apply(ctx) { ctx.slots.inject(...); ctx.slots.register(...) } }`；
  4. **绝对不要 `require` 任何 Harness Client 包**（如 `@deepseek-ai/dsh-client-ui-primitives`）——它们会无预警变更，且一个抛错组件会把整个 slot 条目打空；UI 一律用本地组件 + `--dsw-alias-*` 主题令牌。
- **本插件曾经的违规**：`client.js` `require('@deepseek-ai/dsh-client-ui-primitives')` 取 `StateDot` / `MenuItemButton`。已改为本地 `StatusDot` 与自绘菜单按钮。
- **做法**：注册 slots 主路径只用 `ctx.get('slots')`（本 DSH 版本不声明插件级 `inject:['slots']`，否则冷启动 pending）；`ctx.inject` 仅老宿主/测试兜底。

### 7. combo 顶层作用域函数名冲突 → factory 调用到别人的 build（冷启动不加载的真根因）

- **现象**：冷启动后插件不出现；HMR/手动开关后正常。控制台无本插件日志（默认静默），但 envhub 日志重复出现多次。
- **根因**：DSH 把同一 profile 的多个插件 `client.js` **直接拼进一个 combo 脚本**，顶层声明共享作用域。`dsh-envhub` 也定义了 `function build(`，且排在 activity-heat 之后 → **覆盖了我们的 `build`**。我们的 factory 实际调用 envhub 的 build、返回 envhub 的插件对象并反复注册 envhub；本插件 `apply` 永远不执行。
- **探针证据**（本机 39999 临时探针）：修复前冷启动只有 `module-loaded → factory`（无 build-ok / apply）；IIFE 后为 `module-loaded → build-ok → factory → apply → seats`。
- **做法**：**整个 `client.js` 包进 IIFE**（`(function () { 'use strict'; ... })();`），隔离所有顶层声明；不要假设顶层函数名唯一。已加回归说明，后续新增插件同理。

---

## 二、快捷键注册不上

### 1. `Ctrl+H` 被拒：`reserved`

- **根因**：宿主把 `primary` + `C/V/X/Z/Y/Q/H` 当系统保留键（浏览器历史记录、复制粘贴等），单独按会被判 `reserved`。
- **做法**：默认键加 `alt` → `Ctrl+Alt+H`（macOS `Cmd+Alt+H`）。

### 2. web 端的白名单

web runtime 只接受：

- `Ctrl+/`、`Ctrl+,`、`Ctrl+Shift+,`、`Ctrl+Shift+.`
- `Ctrl+Alt+key` / `Ctrl+Shift+key`（两个修饰键）

### 3. 不要声明 Linux profile

注册时会对**每个已声明的 profile** 逐个校验，任一非法整体抛错。Linux 下 `alt+control` 被判 reserved，所以默认只声明 `desktop:macos` / `desktop:windows` / `web:macos` / `web:windows`，Linux 用户自行在设置页绑定。

### 4. 服务可能还没就绪

- **做法**：先 `ctx.get('shortcuts')` 立即探测，拿不到再 `ctx.inject(['shortcuts'], cb)` 等待；注册用 `ctx.effect(run, 'activity-heat: shortcut')` 包住以便卸载时清理；`label` 用函数（随语言切换）。

### 5. 快捷键标签与别名

`label` 必须是函数并走 `tt()`；`aliases` 保留中英双语，方便搜索。

---

## 三、数字口径必须和宿主状态栏一致

### 1. 不要用 `contextTimeline.current.total` 当"总用量"

- **现象**：面板显示 `583k tokens`，底部状态栏是 `371M tok`。
- **根因**：`current.total` 是**当前上下文占用**，不是整段日志的累计消耗。
- **做法**：`tokenUsage` 的 `uncachedInputTokens + cacheReadTokens + cacheWriteTokens + outputTokens`。

### 2. 轮次 / 步数

用 `sessionStats.turns` / `sessionStats.steps`，不要用 `contextTimeline.counts.turns`（后者会少）。

### 3. 上下文占比

用 `contextPressure`：`projectedTokens ?? pressureTokens` 除以 `contextWindow`，与 composer 的 ContextMeter 同源。

### 4. 缓存命中率取整

必须复刻宿主算法：整百分比四舍五入，但**非满命中绝不显示 100%**（999999/1000000 要显示 `99.9999%`）。`client.js` 里的 `cacheHitTextOf` 是移植版。

### 5. `updatedAt` 不随运行中的工具步骤刷新

- **现象**：38 分钟前开始、一直在跑工具/流式输出的会话，热度只有「温热」，排在 11 分钟前的空闲会话后面。
- **根因**：`SessionSummary.updatedAt` 只在轮次开始/结束等节点刷新，运行期间不变；热度按 `now - updatedAt` 算，长任务会被低估。
- **做法**：`running === true` 的会话 `level` 固定 5、`ratio ≥ 0.92`，排序时 `running` 优先（会话与工作区两层都要）；真实时间仍用 `at` 显示，悬停卡用 `hover.heatRunning` 把文案写成「工作中」。**不要**反过来改 `at`——右侧的「最后活动」必须保持真实。

---

## 四、布局与动效

### 1. 跑马灯盖住卡片内容

- **根因**：光带是 `position: absolute; z-index: 0` 的**定位元素**，会绘制在非定位的 `<button>` 之上。
- **做法**：卡片按钮必须 `position: relative; z-index: 1; overflow: hidden`（会话卡片与工作区卡片都要，漏一个就穿帮）。

### 2. 悬浮浮层被裁剪

- **根因**：浮层渲染在 `overflow: auto` 的列表里，祖先的裁剪/层叠上下文会切掉它。
- **做法**：`ReactDOM.createPortal(card, document.body)` + 视口坐标 + 底部空间不足时上翻。

### 3. 列表多数量被压扁

- **根因**：列表是 `display: flex; flex-direction: column`，卡片作为 flex item 默认 `flex-shrink: 1`，`maxHeight` 一限制就被等比压缩。
- **做法**：列表用 `display: block`，让每张卡片保持自身高度并滚动。

### 4. 首尾卡片的外发光被裁

- **做法**：滚动容器上下各留 12px 内边距（`padding: 12px 18px`）。

### 5. 图标不要用 emoji

emoji 带彩色和不同字重，和文字不在一个体系。统一用 13px、1.3 描边、`currentColor` 的内联 SVG。

### 6. 悬浮卡片的原生 tooltip

按钮的 `title` 会在悬停时弹出并盖住浮层，卡片按钮改用 `aria-label`。

### 7. 行首格不要放任何插件标记（热度改到标题前圆点）

- **现象**：先画圆点、后改竖条，都会和行首原生标记挤在一起；连竖条也躲不掉——有定时任务的会话，`dsh-client-ui-schedule` 的时钟标记同样占用 `sidebar.session.row.leading`，于是时钟和插件标记并排。改成标题下划线后，用户又嫌横条干扰太大。
- **根因**：行首 16px 格是多方共用的：非 idle 行宿主画 `SessionStatusDots`，有定时任务时调度插件画时钟。插件在这里放任何可见元素都会被挤；而标题下方的横线又太抢眼。
- **做法**：行首 slot 仍注册，但组件 `return null`——只借这个 seat 读 `sessionId`/`useSessions`，把规则写进 `<style id="activity-heat-title-dot">`；热度改为**会话行 `::before` 的小圆点**（`[data-row-key="session:<id>"]::before`），用标题的 `padding-left:13px` 占位，视觉上仍在标题文字前；颜色深浅表达热度、level ≥ 4 实心、更低空心，只有活跃会话（level ≥ 3）加 `ah-dot-pulse`。**不要改回画在标题元素的 `::before` 上**：标题是 `overflow:hidden` + 跑马灯 mask，会把圆点和光晕裁掉/淡掉（见下一条）。不新增 DOM、不占行首格，也不干扰行首。
- **注意**：`[class*="_title"]` 依赖宿主 CSS Module 的 `[hash]_local` 命名后缀；若某次升级后标题不再命中，圆点会静默消失（不报错），需重新核对类名。别再用 `text-decoration`/背景横线：标题带 `overflow:hidden`，会被裁掉或过于抢眼。
- **圆点/光晕看着像被边缘截断**：两层原因。① 本环境把 `border-radius:50%` 渲染成 squircle（超椭圆），7px 小圆四边发平，看着像圆角方块——宿主每个圆形组件都显式写 `corner-shape:round`，我们也要写。② 更关键：圆点原来画在**标题**的 `::before` 上，而宿主的会话标题 `.wnFoaW_title` 是 `overflow:hidden`，长标题 hover 时还会跑马灯并加 `mask-image: linear-gradient(90deg,transparent,#000 12px)` 把左侧 12px 渐隐；圆点贴在标题内容盒左缘，于是**外发光向左溢出的部分被 `overflow:hidden` 直接裁掉，跑马灯时圆点本身也被 mask 淡掉**。这**不是对齐或边距问题**。做法：把圆点改画在**会话行的 `::before`**（行没有 overflow、不参与标题 mask），同时给标题 `padding-left:13px` 让出原来 7px+6px 的位置，文字位置不变；空心态别用 `inset 0 0 4px`（会填满 4px 内圈）。

### 8. 玻璃、磨砂与渐变（0.2.0 视觉层）

- **现象**：卡片加了 `backdrop-filter` 却看不出磨砂。
  **根因**：main 区背景是宿主的不透明纯色，没有可被模糊的内容。
  **做法**：背景渐变已经按要求**整个移除**（`.ah-shell::before` 删掉），面板玻璃直接叠在宿主底色上。磨砂现在只在**浮层**上真正可见（背后是卡片/页面内容）；若以后又要卡片磨砂，必须重新铺一层背景，否则 `backdrop-filter` 没有可模糊的内容。曾经的紫 / 青 / 蓝三种光斑都被判定为"杂色"，别再加回来。
- **现象**：半透明卡片上的文字发虚、像隔了一层雾。
  **根因**：`.ah-card::before` 是定位元素（`z-index:0`），按层叠顺序画在**非定位**内容之上。
  **做法**：`.ah-card > * { position:relative; z-index:1 }`，让内容压在玻璃层上；扫光 `::after` 用更高层（`z-index:3`）且 `pointer-events:none`。
- **现象**：写在类里的渐变/高光不生效。
  **根因**：内联 `background` 是简写，会把 `background-image` 重置成 `none`，且内联优先级更高。
  **做法**：内联只写 `background-color`（如 `MiniMeter` 的填充色），或者干脆不写内联背景，表面全交给 `ah-*` 类。
- **现象**：运行中卡片加了玻璃后，跑马灯光带从卡片里透出来。
  **根因**：卡片底变半透明，背后的 conic-gradient 可见。
  **做法**：`.ah-card--running` 保持 `var(--dsw-alias-bg-base)` 实底，并关掉 `::before`/`::after` 与 hover 位移。
- **现象**：列表上下用 `mask-image` 做淡出后，卡片磨砂失效。
  **根因**：`mask` 会给子元素建立合成/裁剪组，`backdrop-filter` 的 backdrop root 被截断。
  **做法**：改用两个绝对定位的渐变遮罩（`.ah-list-mask`），不碰合成。
- **现象**：悬停时卡片"闪"一下变成磨砂。
  **根因**：`backdrop-filter` 不可平滑过渡，直接切类会跳变。
  **做法**：玻璃层单独做成 `::before`，模糊恒定，只过渡 `opacity`。
- **现象**：给按钮的选中态写了 `font-weight:600`，实际没变粗。
  **根因**：内联 `font: inherit` 是简写，包含 `font-weight`，且内联优先级高于类。
  **做法**：把 `fontWeight` 放在内联 `font` **之后**（对象属性顺序即 CSS 声明顺序）。
- **提醒**：`ensureStyles()` 用 `document.getElementById('activity-heat-style')` 判重，已存在就直接 return。改了 `AH_CSS` 必须**完全退出 DSH 再启动**，刷新页面看不到。
- **现象**：竖条从蓝色渐变改成"实心多色"后显得没质感；之后又改成"渐变到纯白"，反而更糟——下半截融进白底，整条只剩顶端一点颜色。
  **根因**：实心色块没有光影过渡；而"渐变到纯白"在白的卡片上等于让竖条消失。质感来自**整条都有颜色 + 顶部受光**，不是把下半截刷白。
  **做法**：竖条用 `linear-gradient(180deg, color-mix(档位色 74%, #fff) 0%, 档位色 62%, 档位色 100%)`：整条保持档位色，只在顶部提亮；再叠 `inset 0 1px 0 rgba(255,255,255,.55)` 与 `inset 0 0 0 0.5px rgba(255,255,255,.18)` 做玻璃边缘；只有高档加外发光。**不要渐变到纯白**，也不要给竖条乘档位 opacity。

### 9. 「已完成未查看」没有宿主字段可用

- **现象**：想给"agent 跑完但还没看"的会话加标识，翻遍 `SessionSummary` 也没有未读字段。
  **根因**：`SessionSummary` 只有 `agentAvailable / updatedAt / running / blank / parentSessionId / origin / cwd / projections`（`@deepseek-ai/dsh-session` 的类型声明），"已读"是纯客户端概念。
- **做法**：插件自己记水位 `localStorage['activity-heat.seen.v1'] = { bootAt, seen: { id: updatedAt } }`：
  1. 首次运行记 `bootAt`；
  2. 活动早于 `bootAt`、且已超过 recent 窗口的历史会话视为已读，否则一装插件就满屏「已完成」；
  3. `updatedAt > 水位` 且这一轮已结束、且不是当前选中的会话 → 已完成未查看；
  4. 点击卡片打开会话时把水位推到 `updatedAt`。
- **注意**：
  - **别用 `retainedBy.mainView` 判断"当前会话"**：它是引用计数，主视图会同时保留多个会话的引用。截图里「当前」标在非当前会话、已完成标记不出现，都是这个原因。用宿主侧栏选中行的 `_selected` 类（`[data-row-key^="session:"]` + `[class*="_selected"]`）。
  - **`running` 会滞后**：有会话跑完后 `running` 仍是 true，只等 `running === false` 会永远不显示。补一条「60 秒没有新活动即视为结束」，有新活动会自动切回「工作中」。
  - **Web 版端口变化会丢 localStorage**（origin 含端口），水位整份丢失。用「最近 30 分钟内结束的仍算刚完成」兜底，否则重启后所有会话都被当历史已读。
  - **「等待回答」不是 `SessionSummary` 字段**：读 `projectionsBySession[id].values.userQuestions.active`（非空 = 有未回答的提问，来自 `@deepseek-ai/dsh-user-questions`）。它优先于「已完成 / 工作中」。
  - 不要只用 `updatedAt` 判定，否则所有已结束会话都会标；
  - 首次批量初始化要一次 `persistSeen()` 落盘，别为每个会话写一遍；
  - `localStorage` 在隐私模式/测试沙箱里会抛，必须 try 包住并退回内存。

### 10. 右键菜单与对话框必须 portal

- **现象**：菜单写在卡片里，靠近列表底部时被 `overflow:auto` 裁掉一半，`position:fixed` 也救不回来。
  **根因**：`.ah-list` 是滚动容器，`fixed` 仍可能被祖先的裁剪/层叠上下文截断。
  **做法**：`portalLayer()` 统一 `ReactDOM.createPortal(node, document.body)`；没有 react-dom 时才退回原位（测试沙箱走这条）。定位用 `menuPosition()`：右下越界先翻转、再夹到 8px。关闭后 `lastMenuTrigger.focus()` 把焦点还给卡片；外部 `pointerdown`、滚动、`resize`、`Esc` 都关闭。
- **提醒**：菜单项不要用原生 `disabled`——它会吞掉 `aria-disabled` 的可读原因，也会让键盘无法跳过；用 `aria-disabled` + click 守卫。

### 11. 写操作只走宿主公开面，逐项能力检测

- **现象**：以为有 `sessions.rename`，实际只有 `sessions.using`；旧宿主上 `uiWorkspace.pinSession` 可能直接不存在。
  **根因**：会话写操作分散在 `uiWorkspace`（pin/unpin/archive/unarchive/fork/startSession）与 `sessions.using(...).binding.session.rename(title)`，没有统一 CRUD 服务。
  **做法**：`capabilitiesOf()` 逐方法 `typeof` 检测，缺哪个只禁用哪个菜单项并显示「当前宿主不支持」；不要让整份菜单消失或抛错。归档前先看 `running`；宿主仍拒绝时按错误 message 里的 `active / running / busy` 映射到「会话仍在运行」。**宿主没有删除会话**，菜单里不要放删除。

### 12. 「在其他应用打开」改为自研 Host 路由（2026-11-05 用户决策，覆盖旧「复用宿主 open-in-app」方案）

- **背景（旧方案为何失败）**：旧做法复用宿主 `dsh-host-open-in-app`（`/open-in-app/apps` + `/open-in-app/open`）。用户实测 **VS Code 打开不生效**：宿主 catalog 里 `vscode` 启动参数只有 `appPaths('Code.exe')`、**没带 `{path}`**，只激活/启动 Code 而不打开工作目录；但路由仍返回 200（launched），前端据此 toast「已在 VS Code 中打开」→ **假成功**。
- **决策**：本插件自己探测 + 打开，不再依赖宿主 catalog：
  - `GET /activity-heat/open-with/apps`：Windows 读 `App Paths` 注册表（HKLM+HKCU；本地化默认值标签形如 `(Ĭ��)`，正则用 `^\([^)]*\)\s+REG_SZ`）+ 常见安装路径 + PATH（**只认 `.EXE`**：`.cmd/.bat` 壳如 `code.CMD` 无法被 detached spawn 直接执行）；JetBrains 另扫 `%ProgramFiles%\JetBrains\<Product> <ver>\bin`；macOS 扫 `/Applications`、`/System/Applications/Utilities`、`~/Applications` 的 `.app`；Linux 用 `xdg-open` + PATH。探测结果缓存 60s，失败回退旧 `open-in-app/apps`（不退化）。
  - `POST /activity-heat/open-with/open`：body `{app, path}`，按应用解析出**带目标目录**的 argv（`Code.exe <path>`、`pycharm64.exe <path>`、`explorer.exe <path>`、`wt.exe -d <path>`、`git-bash.exe --cd=<path>`、`wsl.exe --cd /mnt/c/...`、macOS `open -a "<App>" <path>`），用 `spawn` 的 `spawn`/`error` 事件判定真实成败，失败回非 2xx。客户端 toast 依据真实返回码，成功才说「已在 X 中打开」。
- **注意**：`gitbash` / `wsl` 现在作为「终端」类列出（能在目录开 shell），不再过滤；终端项仍固定第一项，走 `POST /activity-heat/open-terminal`。
- **注意（2026-11-06 更新）**：侧栏会话右键已改用宿主 `contextMenus` 服务注册数据动作，`children` 自动成为原生二级级联（hover 展开，无需二次点击），不再用「模块级 store + 常驻 HeatRing 自绘浮层」；仅老宿主无 `contextMenus` 服务时回退旧自绘项。面板子菜单仍用 `ContextMenu` 的嵌套 submenu。两者共用 `buildOpenWithMenuItems` 构建器与分组排序，避免漂移。**旧「自绘浮层」说明仅作历史记录**（见 VETO D-006）。
- **注意**：菜单内部滚动不能触发"滚动关闭"；`ContextMenu` 的 scroll 监听要判断 `event.target` 是否在菜单里，否则应用多时一滚就关。
- **注意（0.16.1 真根因）**：宿主 `dsh-desktop-host` 自身以 `ELECTRON_RUN_AS_NODE=1` 运行（Electron 当 Node 用）。spawn 外部应用时若继承该变量，`Code.exe <dir>` 会以 **Node 模式**把目录当脚本执行、约 64ms 报错退出、**不开窗口**，但 `spawn` 的 `spawn` 事件已成功 → 路由 200 → 前端 toast 假成功（用户「一次都没打开成功过」的真因）。**`index.js` 必须用 `launcherEnv()`（复制 `process.env` 后 `delete ELECTRON_RUN_AS_NODE`）作为子进程 env**，禁止裸 `spawn` 继承默认环境。判断依据：宿主进程是 `DeepSeek Harness.exe --expose-internals .../dsh-desktop-host/lib/index.js`（监听 Web 端口），其环境块含该变量；GUI 主进程不含。

### 13. 宿主行悬停卡是固定深色，插件内容会低对比

- **现象**：侧栏会话行 hover 出来的卡是深色 `#2C2C2E`，插件内容用主题 token，在浅色主题下变成深灰字，看不清。**升级宿主后复现过一次：卡又变回深色，插件内容仍低对比**。
  **根因**：宿主 HoverCard 是**设计上恒深色的浮层**，不随明暗主题变。它的取色方式随版本变过：
  - **0.16.2（当前）**：卡片类名 `_card_<hash>_<n>`（如 `_card_l6gf9_9`），背景 `background: var(--dsw-alias-hovercard-bg)`，卡片内文字 `--dsw-alias-hovercard-label-primary/secondary/tertiary`；这些令牌在主题文件（`dsh-client-ui-theme` 的 `design-platform.css`）里两个主题块**都写死**成 `static-neutral-bluish-850`(#2C2C2E) / `bluish-00`(#fff) 等。新版**不再有** `_hoverTitle/_hoverPath/_hoverTime/_hoverStatus` 独立文字类。
  - **旧宿主**：直接 `--dsw-hovercard-bg:#2C2C2E`（类名 `_card_38jqx_9`），并用 `wnFoaW_hoverTitle{color:#fff}`、`_hoverPath/_hoverTime/#cfd3d6`、`_hoverStatus/#adb2b8` 写死浅色。
  插件内容用的是正文主题 token（浅色主题=深字），落在深底上就低对比。
  **做法**：给插件内容根节点加 `.ah-hover-content`，用
  `[class*="_card_"]:has(.ah-hover-content)` 覆盖**两代**变量名：0.16.2 的 `--dsw-alias-hovercard-bg` + `--dsw-alias-hovercard-label-*`（→ `bg-base` / `label-primary/secondary/tertiary`），旧宿主的 `--dsw-hovercard-bg` + `_hoverTitle/_hoverPath/_hoverTime/_hoverStatus` 类。**只改背景不改文字会白底白字**（宿主原生渲染的状态行用卡片标签令牌）。
  **注意**：`38jqx`/`l6gf9`/`wnFoaW` 都是构建 hash，插件用 `[class*="_card_"]` 这类 local 名后缀匹配；宿主升级若改了 local 名或令牌名，卡又会变深，需重新核对（本次即因 0.16.2 把 `--dsw-hovercard-bg` 换成 `--dsw-alias-hovercard-bg`、删掉 `_hoverTitle` 等类而失效）。

### 14. V2 轻玻璃上线后深色主题文字发暗（JS 采样墨色 × CSS 主题底色打架）

- **现象**：0.17.0 换成 V2 轻玻璃后，深色主题下面板卡片标题/副标题明显发暗、对比度不足；同屏侧栏悬停卡变成「亮白底 + 极浅灰字」几乎看不清。
  **根因**：两套明暗判定同时存在——
  1. `glassDecorate` 仍在跑，按 `glassSampleBackdrop` 采样背景平均亮度，`luma >= 0.5` 就给卡加 `.ah-card--glass-light`。这个 class 会写死 `--ah-ink: rgba(14,18,26,.94)`（深墨）并给 `.ah-card-title/-sub/-meta/-time` 加 `mix-blend-mode: multiply`。
  2. V2 又把深色主题的卡底强制成 `color-mix(bg-base 90%)`（`#1c1c1e` 系）。
  → 深色卡底 + 深墨文字 + 正片叠底 = 不可读。悬停卡那侧同理：插件只覆盖了旧变量名，宿主 0.16.2 的新令牌没被覆盖，背景按 `bg-base` 变亮而宿主卡片标签令牌仍是写死浅色。
  **做法**：
  - `AH_CSS_V2` 里显式重置 `--ah-ink / --ah-ink-soft / --ah-ink-faint` 为 `--dsw-alias-label-primary/secondary/tertiary`（浅色/深色主题各一组），并把 `.ah-card-title,.ah-card-sub,.ah-card-meta,.ah-card-time` 的 `mix-blend-mode` 强制 `normal !important`。
  - `enhanceGlassCards(root)` **首行 `if (AH_CSS_V2) return;`**：V2 生效时完全不采样背景、不生成位移贴图、不加玻璃 class（顺带省掉每卡 `elementsFromPoint` 与 canvas 开销）。
  - 悬停卡按 §13 覆盖两代令牌（0.17.1 已补）。
  **注意**：`glassDecorate` / `glassSampleBackdrop` / `glassBuildMap` / `feDisplacementMap` 的定义**不能删**——`test/panel.cjs` 第 7 节有源码静态断言引用它们；删定义要同时改测试。**今后卡内文字颜色只走 `--dsw-alias-label-*`，禁止再用 `mix-blend-mode` 做文字着色**（VETO D-008）。

---

## 五、改完怎么验证

```bash
pnpm test                # 五项：panel / menu / shortcut / boot-timing / locale
node --check client.js   # 语法
```

- 字典改动：`test/locale.cjs` 会比对 `client.js` 内联字典与 `locale/*.json`，键和占位符必须完全一致。
- 状态改动：会话状态以宿主 `useSessionStatus`（`running` / `pendingInteraction` / `completionUnread`）为准，视觉用 `Primitives.StateDot`；不要再自绘鲸尾状态标或自行判定“已完成”。
- **改完必须完全重启 DSH** 才能看到效果（`link:` 安装，刷新页面不会重新读模块）。
  - 首次安装新 bundle：宿主通常能通过 HMR 直接激活，不必重启；列表里没出现再重启一次。
  - 更新已安装副本 / 换 tag 升级 / 改 `link:` 目录：必须完全退出再启动。
  - 只开关插件无法替代重启：它改的是 `disabled` 状态，不会重新 `import` 模块。

---

## 六、发布约定

- 插件**不发布 npm**：`private: true`，靠 GitHub 仓库或本地目录安装。
- 版本号、`CHANGELOG.md`、`README.md` / `README.zh.md` 三处要同步更新。

---

## 七、网络与代理（本机环境）

- **现象**：`web_fetch` 报 `URL hostname resolves to a non-public IP address`，但浏览器能正常访问 GitHub。
  **根因**：Clash 的 fake-ip 把域名解析到 `198.18.0.0/15`，DSH 的 `web_fetch` 有 SSRF 防护，看到这个网段直接拒绝。**与文件沙箱、approval 无关**，改成 `danger-full-access` 也不会放行。
  **确认**：`Resolve-DnsName github.com -Type A` 若返回 `198.18.x.x` 即命中。
  **做法**：
  1. 长期放行：在 Clash 配置的 `dns.fake-ip-filter` 里加 `'+.github.com'`、`'+.githubusercontent.com'`，重载内核后这些域名返回真实公网 IP；
  2. 临时绕过：用 shell 走 mixed 端口，例如 `curl.exe -x http://127.0.0.1:7890 -L <url> -o <file>`；
  3. 不建议关掉 SSRF 防护或把域名写进 hosts——前者放开内网访问，后者 IP 会失效。
- 本机 Clash mixed 端口是 `7890`，系统代理开关为关（TUN/fake-ip 在生效）。拿不准端口时用
  `Get-NetTCPConnection -State Listen | Where LocalPort -in 7890,7897,1080` 查。

---

## 八、0.4.0 启动崩溃（import failed）

- **现象**：装上 0.4.0 后 DSH 启动报 `web boot: 1 entry did not activate` / `@local/activity-heat: import failed (see console for the import error)`，插件被崩溃恢复自动从 profile 的 `dsh.profile.bundles` 移除。
- **根因**：0.4.0 在 `apply` 里新增多个 slot 注册，全塞在**同一个 try**；其中 `conversation.session.header.corner` 是 single slot、已被 ui-sidebar-right 的右侧栏按钮占用，同优先级重复注册会抛错，连带整段席位注册中断。另 `commandUi` / `sidebarRightTabs` 用 `ctx.inject` 建立可选依赖，服务未就绪时也有挂起/失败风险。
- **做法**：
  1. 每个 `slots.inject` 走 `safeRegister`，单独 `try/catch`，一个席位失败只跳过它；
  2. 可选服务只用 `ctx.get` 轮询，**不要**为它建立 `ctx.inject` 依赖；
  3. factory / apply / 席位注册失败改成 `console.error` 输出堆栈，crash log 才能看到真实原因；
  4. 不再注册 `conversation.session.header.corner`（归 ui-sidebar-right 所有）；
  5. 崩溃恢复后把 `@local/activity-heat` 加回 `~/.dsh/profiles/<profile>/package.json` 的 `dsh.profile.bundles`。
