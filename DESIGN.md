# DESIGN.md — 视觉与交互纲领

> 这是改 UI 前必须对照的**红线清单**，不是实现文档。具体数值在 `client.js` 的 `AH_CSS` / `HEAT_TONES` / `heatBarSurface` 里；本文只写"为什么"和"不许做什么"。

## 0. 这份文件为什么存在

0.2.0 的视觉方案定稿后，后续几轮小修（扫光、标题、顶部渐变、竖条配色）各自看起来都合理，叠起来却明显偏离了最初的方向。原因不是不会写 CSS，而是每次只盯着"这一处"，没有一份成文的纲领可以对照。

所以：**任何 UI/UX 调整，动手前先读第 2 节红线与 [VETO-LIST.md](VETO-LIST.md) 中的偏差记录；如果这次改动必须破例，先改本文并写清理由，再改代码。**

## 1. 风格定义

> 安静的中性底 + 一条蓝色热度 + 克制的玻璃光影。

四条判断标准，按优先级：

1. **信息优先**：任何装饰都不得压过标题、数字和状态标签的可读性。
2. **颜色即语义**：一个色相只能表达一件事，不能为了"好看"加色。
3. **动效解释状态**：动效只回答"发生了什么变化"，不负责吸引注意。
4. **玻璃是表面**：半透明、高光、描边是材质；不是往背后塞一层彩色光。

## 2. 四条红线（违反即回退）

1. **装饰性色相禁用。** 紫、青、粉、橙不得出现在面板背景、卡片、边框、按钮、徽章、状态标签上。允许的色相只有：蓝（热度/运行/主操作）、绿（已完成）、红（危险操作）、琥珀（等待审批/计划待审/等待回答、上下文压力）、中性灰（空闲）。多色只允许出现在耗时卡的图表里（见 §7 例外）。
2. **热度必须整条可见。** 禁止把竖条渐变到纯白或透明，禁止再乘档位 `opacity`。低档也要能看出完整长度；靠"下半截刷白"做质感会让条直接消失。
3. **不做抢注意力的动效。** 无扫光、无循环闪烁（运行中光带与热度条水流是例外）、常规过渡 ≤ 320ms。同一屏不要出现第二个持续动画。**（0.17.0 起底部鲸鱼群已按用户要求移除，不再是例外。）**
4. **面板不自绘背景。** 无渐变、无光斑、无纹理，面板用纯色底（`--dsw-alias-bg-base`，浅色=白），玻璃直接叠底色。要在卡片上做磨砂，背后必须有可模糊的内容，否则别假装有。**0.17.x 的轻玻璃不做 `backdrop-filter` 与边缘折射**（见 §5）。**例外（用户要求，实验）：面板可嵌入外部 `pro-threads` 场景（`.ah-threads-bg` → `<pro-threads scene="mobius" palette="paper">`，iframe 内绘制、`z-index:-1`、`pointer-events:none`，失败/离线退回纯色底）；这是外部资源嵌入，不是本插件自绘 CSS 渐变/纹理。该能力 0.17.1 起默认关闭（`bgEnabled: false`），需在配置中心勾选才启用。**

## 3. 色板与令牌

只允许 `var(--token)` + `color-mix()`；硬编码色值只能作为 `var()` 的 fallback。

| 用途 | 令牌 | 说明 |
|---|---|---|
| 热度 / 运行 / 主操作 | `--color-blue-500`（#3b82f6） | 唯一品牌色 |
| 冷热度 | `--dsw-alias-label-tertiary` / `-secondary` | 灰阶，随主题自动明暗 |
| 已完成 | `--dsw-alias-state-success-primary` | 绿 |
| 等待回答 | `--dsw-alias-state-warn-primary` | 琥珀，仅状态标签 |
| 危险操作 | `--color-red-500` | 仅菜单/对话框 |
| 上下文压力 | `--dsw-alias-state-warn-primary` / `-error-primary` | 琥珀 / 红 |
| 玻璃底 | `--dsw-specific-menu` + `--dsw-alias-bg-base` | 卡片 70% / 浮层 88% / 菜单 92% |
| 描边 | `--dsw-alias-border-l1` | 卡片 92%（其它 72%~80%）混合 |
| 缓动 | `--ds-ease-in-out` | 全站统一 |
| 圆角 | `--dsw-radius-lg` | 浮层 16px；全站圆角落在 4px 网格（4/8/12/16） |

## 4. 热度色阶（`HEAT_TONES`）

三区间：**浅灰 → 深灰 → 亮蓝**。低档用中性 `label` 令牌（浅色主题读浅灰、深色主题读暗灰），只有温热/炽热上蓝。**不要做灰蓝过渡色**——它在浅色主题下发浑、显脏。

| 档位 | 主色来源 | 用途 |
|---|---|---|
| 0 冷却 / 1 陈旧 / 2 近期 | `label-tertiary` 58% | 浅灰，竖条 / 热度计 / 圆点 |
| 3 活跃 | `label-secondary` 92% | 深灰，同上 |
| 4 温热 / 5 炽热 | `blue-500` 100% | 亮蓝，同上 |

**竖条表面（`heatBarSurface`）**

```
linear-gradient(180deg,
  color-mix(tone 74%, #fff) 0%,   /* 顶部受光 */
  tone 62%,                        /* 回到主色 */
  tone 100%)                       /* 底部仍是主色 */
```

**光影（`heatBarShadow`）**：`inset 0 1px 0 rgba(255,255,255,.55)` + `inset 0 0 0 .5px rgba(255,255,255,.18)`；档位 ≥ 4 再叠同色外发光。

**热度条表面（HeatMeter / 卡片竖条 / 悬停竖条，统一一套）**：**不画刻度**，连续填充，做成“管道里的水冲向挡板”：轨道与水体按**圆柱截面**处理（上下压暗、中间提亮），水体是档位色 + 液面渐变并整体轻微晃荡（`ah-water-sloshl`），焦散集中在管腔中部偏上持续前移、水面微光在偏上位置水平起伏，填充末端是一道上下留边、居中的亮水墙（水涌），带轻微涌浪与周期涟漪；高温档叠同色辉光。所有使用热度条的位置共用 `.ah-meter-fill` / `.ah-water-v` / `.ah-water-head`，颜色仍走上面灰→蓝热力色阶。

**卡片最左侧：工作区书签 rail（原温度计已移除）**：会话卡片最左侧是一个**整卡等高、无独立底色的左栏**（`ah-ws-tag`）——11px 文件夹描边图标（`currentColor`）+ 工作区名（`ah-ws-tag-text`，单行省略、`.82em`/字重 500、悬停 `title` 看全名）；图标与名字对齐、**内容水平居中**；左栏与正文之间用 1px 发丝竖线分隔，形成稳定三段式。**rail 只放工作区名，不承载状态**（0.17.3 起，见 §6「状态胶囊」）。左栏宽度 `clamp(104px, 16%, 196px)` 随卡片自适应。无工作区时保留同宽 rail 与分隔线、但不显示内容。工作区视图卡片标题即名，不再重复。**`VerticalHeatPipe` 温度计组件已从卡片移除**（定义暂留，无调用）。

**禁止**：渐变到 `#fff` / `transparent`；乘档位 `opacity`；用纯蓝表达所有档位。

## 5. 表面层级

| 层级 | 背景 | 描边 | 光影 | 用在哪 |
|---|---|---|---|---|
| 面板 | 纯色底（外部 `pro-threads` 背景层默认关闭） | 无 | 无 | `.ah-shell` / `.ah-threads-bg` |
| 背景中间层 scrim | 用户配置颜色 + 不透明度（默认白 45%） | 无 | `backdrop-filter: blur(用户配置，默认 10px)` | `.ah-scrim`（背景与列表之间） |
| 卡片 | **轻玻璃**（见下方「V2 轻玻璃」） | 1px `border-l1` **92%** | 单层体积投影 + 顶部 1px 受光 | 会话/工作区卡片 |
| 浮层 | specific-menu **88%** | 0.5px / 80% | `--dsw-shadow-lv3` + inset 高光 | 悬浮卡（tokens/耗时） |
| 菜单 / 对话框 / toast | specific-menu **92%** | 0.5px / 80% | `--dsw-shadow-lv3` | 操作层 |
| 芯片 / 徽章 / 数量 | 透明或 8~16% 蓝 | 透明或 16% 蓝 | 无 | 小面积强调 |
| 顶部工具栏（主行 + 筛选行） | 无（透明，叠面板底） | 底边 1px 发丝（仅在筛选行下） | 无 | `.ah-primary-row` / `.ah-secondary-row` |
| 侧栏行悬停卡（宿主） | 覆盖 `--dsw-alias-hovercard-bg` → `bg-base`（旧宿主兼容 `--dsw-hovercard-bg`） | 无（宿主） | `--dsw-shadow-lv3`（宿主） | `sidebar.session.row.hover` |

**V2 轻玻璃（`.ah-card`，0.17.0 起当前生效）**

```css
border:        1px solid color-mix(border-l1 92%, transparent)
background:    color-mix(bg-base 88%, transparent)      /* 深色主题 90% */
box-shadow:    0 8px 22px -14px rgba(15,23,42,.22), 0 2px 6px rgba(15,23,42,.05), inset 0 1px 0 rgba(255,255,255,.5)
backdrop-filter: none                                    /* 不做模糊、不做折射 */
border-radius: 12px
```

1. **明暗只由 CSS 主题令牌决定**：墨色 = `--ah-ink / --ah-ink-soft / --ah-ink-faint` ← `--dsw-alias-label-primary/secondary/tertiary`，深浅主题各自取对应令牌。**不再由 JS 采样背景亮度反推墨色**（VETO D-008）。
2. **文字禁止混合模式**：`.ah-card-title/-sub/-meta/-time` 的 `mix-blend-mode` 强制 `normal`。`multiply` 叠深色卡底会让标题发暗不可读（这正是 0.17.1 修掉的 bug）。
3. **悬停**：`translateY(-1px)` + 投影加深 + 描边转蓝（浅色 30% / 深色 38%）；按下 `translateY(0) scale(.997)`。
4. **运行中**：卡片本身透明（由 `RunningFrame` 提供外框），外框 = `1.5px solid blue-500 55%` + `0 0 8px blue-500 22%` 光晕；光带用 `mask` 镂空成 1px 边框环，`conic-gradient` 单色蓝（仅从 250° 到 320° 有颜色），`ah-orbit 3.4s linear infinite`。**没有鲸鱼、没有三色跑马灯、不呼吸。**
5. `glassDecorate` / `glassSampleBackdrop` / `glassBuildMap` / SVG `feDisplacementMap` 定义保留（测试静态断言仍引用），但 `enhanceGlassCards` 在 V2 生效时首行短路，浏览器里不会再执行采样与贴图生成。

**历史：七层液态玻璃（0.10.0–0.16.x，已被 V2 覆盖，仅作回退参考）**

1. **投影**：多层体积投影撑起厚度（外阴影 `0 10px 26px -12px` / `0 2px 6px` + 顶部受光）。
2. **模糊与提亮**：`backdrop-filter: blur(2px) saturate(180%) brightness(1.06)`（浅色玻璃）/ `saturate(160%) brightness(.8)`（深色玻璃）。**性能：静态卡片不挂 `backdrop-filter`（只靠着色+边缘光+投影，面板为纯色底，视觉仍是玻璃）；仅悬停的单张卡启用模糊+折射。**
3. **边缘折射**（仅 Chrome/Edge）：canvas 位移贴图 + SVG `feDisplacementMap` 三通道位移（R 比 B 多弯 `±15%` 色散）+ `feBlend screen` 复合；边宽 `rim=max(4, min(44, 短边/3.5))`，向内位移 `1.1×rim×(1-d/rim)^2.6`（边硬、到内缘平滑归零）；`backdrop-filter: url(#…)` 探到支持才启用，否则退回纯 blur。
4. **着色**：半透明遮罩，透明度按背景复杂度在浅色 6%–22% / 深色 16%–38% 间自适应；对比度不足时**加密度、不降墨色**。
5. **边缘光**：左上、右下各一道 + 内侧缩进一道（inset box-shadow）；深色玻璃约三分之一强度、描边更深。
6. **文字着色**：浅色玻璃 `mix-blend-mode: multiply`；深色玻璃 `plus-lighter`（叠加提亮）。墨色由材质给 `--ah-ink`（浅玻璃=深墨 / 深玻璃=浅墨），文字带背景色又保证可读。
7. **明暗判定**：采样卡片背后多点平均亮度，**≥0.5 浅色玻璃 / <0.5 深色玻璃**（保对比、与场景同向）。⚠ 手册原文为「<0.5 切浅色」，在纯白/纯黑主题会产生「反相卡」（白底深卡、黑底亮卡）并需加大密度才可读，违反 §1「安静中性底 + 克制玻璃」，故偏离，见 VETO-LIST。

- 参数：边宽 `min(44px, 短边/3.5)`（floor 4px）；边缘偏移 `1.1×rim×(1-d/rim)^2.6`；色散 ±15%；hover 着色提亮约 14%（不靠大投影）；`@property` 注册颜色令牌让明暗平滑过渡。
- 无障碍：`prefers-reduced-transparency: reduce` 与 `forced-colors: active` 下退化为同色不透明实底。
- 运行中卡片也走液态玻璃；跑马灯光带用 `mask` 镂空成「只描边框的环」，不会透进卡内。颜色只走 `var()`/`color-mix()`，硬编码色值仅作 fallback。
- **禁止**：让跑马灯光带透进卡片内部（必须环遮罩）；用纯黑/纯白硬编码遮盖整卡；让混合模式把标题/正文压到不可读（信息优先，≥4.5:1）。

**顶部工具栏：一套材质，三种强调（禁止混用材质）**

所有工具栏控件（对象 / 范围 / 数量 / 筛选）**共用同一个玻璃控件表面**（`.ah-seg, .ah-count, .ah-tab` 同一组选择器）：
半透明玻璃底 70%（`--dsw-specific-menu` 70% 混 `bg-base`）+ 发丝描边 `--border-l1 70%` + 顶部 1px 白高光。选中态**不换材质**，只叠加蓝色：淡蓝底 10~12% + 蓝边 34~42% + 蓝字。层级差异只体现在★强调强度★，不体现在材质：

| 层级 | 控件 | 未选中 | 选中（同一玻璃 + 蓝色强化） |
|---|---|---|---|
| 对象层（最重） | `会话 / 工作区` | 玻璃胶囊 | 蓝底 12% + 蓝边 42% + 蓝字 600（`.ah-seg`） |
| 筛选层（中） | 热度 chip | 玻璃胶囊（圆角） | 蓝底 12% + 蓝边 40% + 蓝字（`.ah-tab`） |
| 范围层（轻） | 常规/已归档/子代理 | 玻璃胶囊 | 蓝底 10% + 蓝边 34% + 蓝字（`.ah-count`） |
| 数量（最轻） | 条数 10/20/30/50 | 玻璃胶囊 | 同上（`.ah-count`） |

排布仍是两行：主行（对象 + 范围 + 数量/选择）＋筛选行（热度 chip，可横向滚动 `.ah-filter-scroll`）。

> **禁止**：对象用"实心白块"、范围用"裸文字"、筛选用"实蓝胶囊"——三种材质混在一行就是这次被指出的问题。也禁止用 `border-radius:0` 的无底文字 tab，那属于上一版已废弃的下划线方案。

> 宿主 HoverCard **是设计上恒深色的浮层**：0.16.2 起背景走 `--dsw-alias-hovercard-bg`（主题里两个主题块都写死 `#2C2C2E`），卡内文字走 `--dsw-alias-hovercard-label-primary/secondary/tertiary`（写死浅色）；旧宿主是 `--dsw-hovercard-bg:#2C2C2E` + `_hoverTitle/_hoverPath/_hoverTime/_hoverStatus` 独立文字类。本插件用 `[class*="_card_"]:has(.ah-hover-content)` 精确定位"装了本插件内容的卡"，**两代变量名一起覆盖**（新令牌 → `bg-base` / `label-primary/secondary/tertiary`，旧名保留兼容），使浅色主题下是白卡深字、深色主题下随主题变深底浅字。**不要**只改背景不改文字，会出现白底白字。宿主升级若改了令牌名或类名后缀，卡会重新变深（见 PITFALLS §13）。

悬停：卡片 `translateY(-1px)` + 外发光 + 磨砂层 `opacity 0→1`；按下 `translateY(0) scale(.995)`。**没有扫光。**

## 6. 状态语义与互斥

状态模型、语义标签、视觉与数据源全部对齐宿主原生 `useSessionStatus` / `sessionStatuses()`，不再自绘鲸尾状态标。

| 状态 | 视觉（本地 StatusDot，语义对齐宿主） | 判定（原生字段） |
|---|---|---|
| 等待审批 | warning 橙点 +「等待审批」 | `pendingInteraction.kind === 'approval'` |
| 计划待审 | warning 橙点 +「计划待审」 | `pendingInteraction.kind === 'plan-review'` |
| 等待回答 | warning 橙点 +「等待回答」 | `pendingInteraction.kind === 'question'` |
| 进行中 | ongoing 蓝色缺口圆弧转圈（10px）+「进行中」 | `running === true` |
| 子智能体运行中 | ongoing +「{n} 个子智能体运行中」 | `runningSubagentCount > 0`（可叠加） |
| 已完成 | done 绿点 +「已完成」 | `completionUnread === true` |
| 空闲 | idle 灰点；行内不显示点 | 其它 |

- 视觉用**本地 `StatusDot`**（转圈/点/对勾与颜色语义对齐宿主），颜色一律走 `--dsw-alias-state-*` / `--color-blue-500` 令牌。**不要再 require 宿主 `@deepseek-ai/dsh-client-ui-primitives`**：官方规范禁止加载 Harness Client 包，且其抛错会把整个 slot 条目打空。
- **进行中圆环规格（0.17.1）**：直径 **10px**（子代理 10 / 普通态 8），`1.6px solid blue-500` + `border-top-color: transparent`（缺口圆弧，非闭合圆环），`animation: ah-orbit .85s linear infinite`。与设计系统 `dsah-status--running` 完全一致；`prefers-reduced-motion` 下停转。
- **状态胶囊（0.17.3，会话卡）**：状态固定渲染成**标题行里的语义色胶囊**（`ah-status-pill`），紧跟标题前，任何卡片宽度都不搬家。规格：
  ```
  padding 1px 7px / border-radius 999 / font-size 0.88em / font-weight 600
  border  1px solid color-mix(语义色 40%, transparent)
  background color-mix(语义色 12%, transparent)
  color   语义色（进行中 blue-500 / 等待 warn / 已完成 success）
  ```
  提供 `StatusTag({ pill: true })` 开关；其它位置（悬停卡、底部条、工作区卡标题行）仍用非胶囊的紧凑 `StatusTag`。
  **为什么不做按宽度响应式**：宽屏面板卡片可拉到 1500px，放两侧（rail 或右侧 66px 列）都会让状态退化成 10px 浅色小字，且紧挨更醒目的亮蓝热度条，扫视时根本读不到。状态是扫视第一信息，必须贴着标题。
- **禁用**：把状态再放回 rail、右侧固定列、或任何随卡片宽度左右搬家的位置（VETO D-010）。
- 数据源以宿主 `useSessionStatus` 为准：`running` / `pendingInteraction` / `completionUnread`。仅当该会话快照缺失时，才退回 `summary.running`、`userQuestions.active`、本地查看水位。
- 互斥优先级：**等待审批/计划待审/等待回答 > 进行中 > 子智能体 > 已完成 > 空闲**；“子智能体运行中”可与前一状态并列（可叠加），不替代主状态。
- 等待用户处理 / 已完成卡片**不套运行中外框/跑马灯**；只有“进行中”套。
- 侧栏行首 16px 格永不放任何元素；热度只体现在标题前的圆点。圆点**画在会话行的 `::before` 上**（不是标题元素），并用标题的 `padding-left` 占位——因为宿主的 `.wnFoaW_title` 是 `overflow:hidden` + 长标题 hover 跑马灯（`data-scrolled` 时加左 12px 渐隐 `mask-image`），画在标题盒内会被裁/被淡掉。
- 圆点：≥4 实心、更低空心；颜色走同一色阶；`corner-shape:round` 保证纯圆；行悬停时外扩 3px 同色光晕。

## 7. 动效与例外

| 场景 | 效果 | 时长 |
|---|---|---|
| 面板出现 | 整体淡入 | 200ms |
| 卡片入场 | 淡入 + 按 `min(index,8)×20ms` 错峰 | 240ms |
| 列表切换 | 内容层淡入 | 220ms |
| 筛选下划线 | `scaleX` 从左生长 | 220ms |
| 筛选 chip | 底色 / 描边过渡 | 170ms |
| 分段/数量 | 底色过渡 | 180ms |
| 卡片悬停 | 上浮 + 外发光 + 磨砂淡入 | 180~240ms |
| 浮层 | 上浮淡入 / 反向退场 | 170 / 130ms |
| 菜单 / 对话框 / toast | 淡入 + 3~6px 位移 | 120 / 140 / 160ms |
| 运行中 | 光带绕 1px 边框环旋转（边框常亮高亮、不呼吸也不闪） | 3.4s |
| ~~运行中底部鲸鱼~~ | **0.17.0 起已移除**（V2 + VETO「去鲸鱼」），不再渲染 `whaleNodes` | — |
| 进行中状态点 | 本地 `StatusDot` 缺口圆弧转圈（10px，`ah-orbit`） | 850ms |
| 热度条水流 | 焦散前移 + 液面晃荡 + 水面微光 + 末端水涌 | 1.6s / 2.6s / 2.2s / 1.2s |

- `prefers-reduced-motion: reduce` 下以上全部停止，静态玻璃保留。
- **曲线按用途分（手册 011）**：入场用 `ease-out`（`--ah-ease-out`：卡片/菜单/对话框/toast），退场用 `ease-in`（浮层退场），原地换位用 `ease-in-out`（chip/seg 底色、下划线），小确认（当前徽章）用 overshoot（`--ah-ease-overshoot`，约 10%）。
- **例外（图表语义色）**：耗时卡的紫/粉/琥珀/青/灰只允许用在环形图、图例、时间轴；上下文 ≥60% 琥珀、≥85% 红。

## 8. 布局红线

- 卡片最左侧是**工作区书签 rail**（`ah-ws-tag`：整卡等高、无独立底色、`width: clamp(104px,16%,196px)`、1px 发丝分隔线、名字单行省略/`.82em`、内容水平居中；无工作区保留同宽 rail）；**温度计已不在卡片内**。**状态固定放标题行胶囊（见 §6），不再按卡片宽度在 rail / 右侧列之间搬家**——宽屏卡片可长达 1500px，状态一旦被推到两端就扫不到。卡片右侧信息列固定 **110px**（热度计 + 时间）。
- 工作区视图卡片（GroupCard）标题放不下时**最多两行换行**（`-webkit-line-clamp:2`），卡片本身占满整行宽度、尽量完整展示工作区名。
- 列表 `padding: 12px 18px`、`maxHeight: calc(100vh - 236px)`、`display: block`（禁止 flex 压扁卡片）；卡片间距 `margin-bottom: 12px`。
- 卡片必须 `position: relative; z-index: 1; overflow: hidden`（否则跑马灯会盖住内容）。
- **运行中卡片与非运行中卡片上下内边距必须对称**（会话卡与工作区卡统一 `12px`）：`padding: '12px 14px 12px 0'`（会话卡，左侧由 rail 承担）/ `'12px 16px'`（工作区卡）。0.17.0 删鲸鱼后仍留了 `18px/20px` 的底部空白，0.17.1 已修（VETO 附录 A）。
- **工作区卡（`GroupCard`）右侧列与会话卡同一栅格**：纵向两行——第 1 行 `HeatMeter`（96px）+ 档位标签 + `#排名` 徽章；第 2 行相对时间。**禁止**把相对时间塞回左侧 `renderMetaGroups` 指标流。
- 浮层、菜单、对话框、toast 一律 portal 到 `document.body`。
- 悬停只允许 1px 位移，不得改变卡片高度或其它元素位置。
- 不改行首格、不改宿主行的类名依赖（`[data-row-key]`、`[class*="_title"]`、`[class*="_selected"]`）。
- **侧栏悬停卡（`sidebar.session.row.hover`）必须分块**：状态行由宿主 `SessionHoverContent` 原生渲染（StateDot + 原生标签），插件只追加 ① 热度条与档位 ② 分隔线 + 2×2 指标网格 ③ 分隔线 + 工作区行 ④ 页脚最后活动。**禁止插件侧再写一遍状态文字**，禁止把多个指标用 ` · ` 拼在一行。

## 9. 偏差记录（已迁移）

> 偏差记录已整体迁移至 [VETO-LIST.md](VETO-LIST.md)（否决清单 + 附录 A 历史偏差，按 ID / 场景逐条对照）。改 UI 前同时对照本文件 §2 红线与 `VETO-LIST.md`；产生新偏差补进 `VETO-LIST.md`。

## 10. 改 UI 的固定流程

1. 读本文 §2 红线与 [VETO-LIST.md](VETO-LIST.md) 偏差记录，确认这次改动不踩旧坑。
2. 归类：**语义 / 层级 / 质感 / 布局**——只改其中一类，不要一次动三类。
3. 改 `AH_CSS` 或 `HEAT_TONES`，不要在组件里散落色值；新增颜色先问"它表达什么"。
4. 明暗主题都看一遍；有条件就出一张对照截图。
5. 跑 `node --check client.js` + `pnpm test`（panel 里有视觉断言）。
6. 更新 `CHANGELOG.md`，需要时更新 `README`；**产生新偏差就补进 [VETO-LIST.md](VETO-LIST.md)**。
7. 完全退出 DSH 再启动验收（`link:` 安装 + 样式按 id 判重，刷新无效）。

## 11. 验收清单

- [ ] 明暗主题下文字都可读，没有刺眼白块；**深色主题下卡片标题/副标题不发暗**（墨色走 `--dsw-alias-label-*`，无文字混合模式）。
- [ ] 面板为纯色底（`--dsw-alias-bg-base`，浅色=白），无任何自绘渐变 / 光斑 / 纹理；可选的 `pro-threads` 外部背景层（`.ah-threads-bg`，iframe、z-index:-1、pointer-events:none）**默认关闭**（`bgEnabled: false`），可在配置中心勾选开启，关闭/失败/离线时退回纯色底且不加载脚本。
- [ ] 背景与列表之间有中间层 `.ah-scrim`（颜色 / 不透明度 / 模糊度来自配置中心），默认白 45% / 10px。
- [ ] 顶部右侧有「背景与外观设置」入口：可粘贴背景 embed 代码切换场景、开关外部背景、调中间层、卡片间距/圆角/背景不透明度；脚本按 src 只加载一次（缓存）。
- [ ] 配置中心显示背景原地址链接，并支持 **JSON 导入 / 导出**（导出含 `bgEnabled/bgEmbed/scrimColor/scrimOpacity/scrimBlur/cardGap/cardRadius/bgOpacity`）。
- [ ] 装饰区域没有紫/青/粉/橙；多色只出现在耗时卡。
- [ ] 竖条整条可见，最低档也不是空白；没有"渐变到白"。
- [ ] 热度条没有分段刻度，连续填充；做成管道水流 + 末端挡板水涌，所有热度条位置一致。
- [ ] 卡片最左侧是工作区书签 rail（整卡等高、无独立底色、发丝分隔线、名字单行省略 `.82em`、图标与名对齐、内容水平居中）；**rail 只放工作区名，不承载状态**；无温度计；工作区卡标题即名、不重复。
- [ ] 除运行中光带与热度条水流外，没有额外循环动画；**没有鲸鱼群**。
- [ ] 运行中卡片：`1.5px` 单色蓝描边 + 极淡光晕 + 1px 边框环旋转光带（3.4s）；**上下内边距对称 12px**，没有为鲸鱼预留的底部空白；`prefers-reduced-motion` 下停转。
- [ ] `prefers-reduced-motion` 下动效全停。
- [ ] 会话卡右侧列 110px（热度计 + 时间）；**工作区卡右侧列同样是纵向两行（热度条 + `#排名` 在上、相对时间在下）**，时间不混进左侧指标流。
- [ ] 「等待审批 / 计划待审 / 等待回答 / 进行中 / 已完成 / 空闲」互斥且优先级正确；“N 个子智能体运行中”可叠加。
- [ ] 状态视觉为本地 `StatusDot`（**进行中 = 10px 缺口圆弧转圈 `ah-orbit .85s`** / 橙点 / 绿点 / 灰点，令牌取色），语义对齐宿主，无鲸尾状态标。
- [ ] **会话卡状态是标题行胶囊**（`ah-status-pill`，语义色 12% 底 + 40% 边 + 加粗文字），宽屏 1500px 卡片下也贴标题、一眼可读；rail 与右侧列都不承载状态。
- [ ] 顶部工具栏分两行：主行（对象 + 范围 + 数量）、筛选行（热度 chip）；**所有控件共用同一套玻璃表面**，层级只靠蓝色强调强度区分，不出现实心白块 / 裸文字 / 实蓝胶囊混排。
- [ ] 浮层、菜单、对话框不被列表裁剪。
- [ ] 卡片为 **V2 轻玻璃**：`bg-base 88%`（深色 90%）着色 + 单层体积投影 + 1px `border-l1 92%` + 顶部 1px 受光；`backdrop-filter: none`；明暗由主题令牌决定，不做 JS 背景亮度采样。
- [ ] 文字着色：**一律 `mix-blend-mode: normal`**，墨色走 `--ah-ink`（← `--dsw-alias-label-*`）；亮/暗底标题均 ≥4.5:1。**禁止 `multiply` / `plus-lighter` / `screen` 做文字着色**（VETO D-008）。
- [ ] 边缘折射 / 位移贴图在 V2 下**不执行**（`enhanceGlassCards` 首行短路）；`glassDecorate` 等定义仅为测试静态断言与回退保留。
- [ ] `@property` / `prefers-reduced-transparency` / `forced-colors` / `corner-shape: superellipse` 渐进增强到位。
- [ ] 性能：静态与悬停卡片都不挂 `backdrop-filter`；不执行逐卡 `elementsFromPoint` 采样与 canvas 位移贴图生成；长列表滚动顺滑。
- [ ] `pnpm test` 五项全绿。
