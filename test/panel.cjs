/**
 * 纯逻辑验收：加载真实的 client.js（用最小 React 替身），不需要浏览器。
 *
 * 覆盖：
 * - 四个 seat 的注册与 id
 * - 面板：会话/工作区视图、数量选择、热度筛选、卡片内容、点击跳转
 * - 热度：连续比例、单色、主题令牌
 * - 运行中：徽标、跑马灯层、行首交给原生状态点
 * - 日志：正式模式静默、测试模式输出
 *
 * 运行：node test/panel.cjs
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const CLIENT = path.join(__dirname, '..', 'client.js');
const raw = fs.readFileSync(CLIENT, 'utf8');

let failed = 0;
function check(ok, label, extra) {
  if (ok) console.log('ok  :', label);
  else {
    console.error('FAIL:', label, extra === undefined ? '' : '-> ' + extra);
    failed += 1;
  }
}

/** 用指定 DEBUG 值加载插件。 */
function load(debug) {
  let plugin = null;
  const logs = [];
  const warns = [];
  const styles = [];

  const R = {
    createElement: (t, pr, ...c) => {
      const props = pr || {};
      if (c.length === 1) props.children = c[0];
      else if (c.length > 1) props.children = c;
      return { type: t, props, children: c };
    },
    useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
    useEffect: (fn) => { try { fn(); } catch (e) { /* 测试替身忽略 */ } },
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
    useRef: (init) => ({ current: init === undefined ? null : init }),
    Fragment: 'Fragment',
  };

  const sb = {
    console: {
      log: (...a) => logs.push(a.join(' ')),
      warn: (...a) => warns.push(a.join(' ')),
      error: () => {},
    },
    setTimeout,
    clearTimeout,
    setInterval: () => 0,
    clearInterval: () => {},
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    Map,
    Set,
    Promise,
    document: {
      head: { appendChild: (el) => styles.push(el) },
      getElementById: () => null,
      createElement: () => ({ id: '', textContent: '' }),
    },
  };
  sb.window = sb;
  sb.globalThis = sb;
  sb.__ModuleLoader__ = {
    load: (def) => {
      plugin = def.factory((name) => {
        if (name === 'react') return R;
        throw new Error('unexpected module ' + name);
      });
    },
  };

  vm.createContext(sb);
  const src = raw.replace(
    'var ACTIVITY_HEAT_DEBUG = false;',
    'var ACTIVITY_HEAT_DEBUG = ' + (debug ? 'true' : 'false') + ';',
  );
  vm.runInContext(src, sb);

  return { plugin, logs, warns, styles, R };
}

/* ---------------- 固定测试数据 ---------------- */
const NOW = Date.now();
const byId = {
  run: { id: 'run', title: '运行中的会话', updatedAt: NOW - 2 * 60000, running: true, retainedBy: { mainView: 1 } },
  hot: { id: 'hot', title: '炽热会话', updatedAt: NOW - 5 * 60000 },
  warm: { id: 'warm', title: '温热会话', updatedAt: NOW - 30 * 60000 },
  active: { id: 'active', title: '活跃会话', updatedAt: NOW - 4 * 3600000 },
  recent: { id: 'recent', title: '近期会话', updatedAt: NOW - 30 * 3600000 },
  stale: { id: 'stale', title: '陈旧会话', updatedAt: NOW - 4 * 86400000 },
  blank: { id: 'blank', title: '', blank: true, updatedAt: NOW - 1000 },
  sub: { id: 'sub', title: '子代理', origin: 'subagent', updatedAt: NOW - 1000 },
  archived: { id: 'archived', title: '已归档', updatedAt: NOW - 1000 },
};
const sessions = {
  ids: Object.keys(byId),
  byId,
  projectionsBySession: {
    run: {
      values: {
        // 提示词来源（状态栏不展示提示词，仍取 contextTimeline）
        contextTimeline: {
          counts: { turns: 12 },
          current: { total: 1520000 },
          contextWindow: 2000000,
          requests: [{ prompt: 40000, cacheRead: 30000, total: 1520000 }],
          initialPrompt: '把面板做得更好看一点',
          timing: {
            wallMs: 2780000,
            ttftMs: 620000,
            genMs: 1020000,
            reasoningMs: 400000,
            textMs: 520000,
            toolArgMs: 100000,
            toolsMs: 480000,
            calls: 245,
            toolCalls: 362,
            speedMs: 800000,
            speedTokens: 161600000,
          },
        },
        // 与宿主 composer 状态栏同源的三份投影
        sessionStats: { turns: 14, steps: 40, totalTokens: 1520000 },
        tokenUsage: {
          uncachedInputTokens: 200000,
          cacheReadTokens: 300000,
          cacheWriteTokens: 0,
          outputTokens: 10000,
        },
        contextPressure: { projectedTokens: 800000, contextWindow: 1000000 },
      },
    },
  },
};
const workspaces = {
  archivedSessionIds: ['archived'],
  items: [
    { workspaceId: 'w1', path: 'D:/p/alpha', title: 'alpha', sessionIds: ['run', 'hot', 'warm'] },
    { workspaceId: 'w2', path: 'D:/p/beta', title: '', sessionIds: ['active', 'recent'] },
    { workspaceId: 'w3', path: 'D:/p/gamma', title: 'gamma', sessionIds: ['stale'] },
  ],
};

const panelProps = {
  useSessions: (sel) => sel(sessions),
  useWorkspaces: (sel) => sel(workspaces),
};

/** 装配一次 apply，返回注册结果与可复用上下文。 */
function boot(debug, opts) {
  const env = load(debug);
  const regs = [];
  const opened = [];
  const wsCalls = [];
  const commandDefs = [];
  const rightbarDefs = [];
  const shortcutDefs = [];
  const layoutCalls = [];
  const cmRegs = [];

  const services = {
    slots: {
      inject: (k, f) => f(),
      register: (o, C) => {
        regs.push({ o, C });
        return () => {};
      },
    },
    contextMenus: {
      register: (o) => {
        cmRegs.push(o);
        return () => {};
      },
      notify: () => {},
    },
    uiWorkspace: {
      openSession: (id) => opened.push('session:' + id),
      openWorkspace: (id) => opened.push('workspace:' + id),
      pinSession: (id) => { wsCalls.push('pin:' + id); return Promise.resolve(); },
      unpinSession: (id) => { wsCalls.push('unpin:' + id); return Promise.resolve(); },
      archiveSession: (id, opts) => { wsCalls.push('archive:' + id + (opts && opts.stopActivity ? '!' : '')); return Promise.resolve(); },
      unarchiveSession: (id) => { wsCalls.push('unarchive:' + id); return Promise.resolve(); },
      forkSession: (id) => { wsCalls.push('fork:' + id); return Promise.resolve(); },
      startSession: (id) => { wsCalls.push('start:' + id); return Promise.resolve(); },
    },
    shortcuts: {
      register: (d) => {
        shortcutDefs.push(d);
        return () => {};
      },
      catalog: { getSnapshot: () => [] },
    },
    commandUi: {
      register: (c) => {
        commandDefs.push(c);
        return () => {};
      },
    },
    sidebarRightTabs: {
      register: (d) => {
        rightbarDefs.push(d);
        return () => {};
      },
    },
    layout: { selectPanel: (id) => layoutCalls.push(id) },
  };
  if (opts && opts.locale) services.locale = opts.locale;
  const runEffect = (fn) => {
    const d = fn();
    return typeof d === 'function' ? d : () => {};
  };

  env.plugin.apply({
    get: (n) => services[n],
    effect: runEffect,
    inject: (deps, cb) => {
      if (deps.every((d) => services[d] !== undefined)) {
        cb({ ...services, get: (n) => services[n], effect: runEffect });
      }
      return () => {};
    },
  });

  return { env, regs, opened, wsCalls, commandDefs, rightbarDefs, shortcutDefs, layoutCalls, services, cmRegs };
}

/** 递归展开函数组件，收集按钮、文本与指定组件 props。 */
function walk(node, out, depth) {
  if ((depth || 0) > 100 || node === null || node === undefined) return out;
  if (typeof node === 'string' || typeof node === 'number') {
    out.texts.push(String(node));
    return out;
  }
  if (Array.isArray(node)) {
    node.forEach((c) => walk(c, out, (depth || 0) + 1));
    return out;
  }
  if (typeof node !== 'object') return out;
  // 原生元素（div/span/button...）与组件都要收进 nodes，便于做结构断言
  out.nodes.push(node);
  if (typeof node.type === 'function') {
    out.components.push({ name: node.type.name, props: node.props, type: node.type });
    walk(node.type(node.props), out, (depth || 0) + 1);
    return out;
  }
  if (node.type === 'button') out.buttons.push(node);
  (node.children || []).forEach((c) => walk(c, out, (depth || 0) + 1));
  return out;
}
function collect(tree) {
  return walk(tree, { texts: [], buttons: [], components: [], nodes: [] }, 0);
}

/* ================= 1~5：主功能 ================= */
{
  const b = boot(false);
  const withCtx = { ...panelProps, ctx: { get: (n) => b.services[n] } };

  const seatNames = b.regs.map((r) => r.o.name);
  ['sidebar.session.row.leading', 'sidebar.session.row.hover',
    'sidebar.panellist.actions', 'shell.bottom', 'sidebar.panellist', 'main',
    'sidebar.right.pane.tab'].forEach((name) => {
    check(seatNames.indexOf(name) !== -1, '注册 seat ' + name, seatNames.join(','));
  });
  check(seatNames.filter((n) => n === 'sidebar.workspaces.session.menu.item').length === 0,
    '有 contextMenus 时不再注册旧自绘菜单项', seatNames.filter((n) => n === 'sidebar.workspaces.session.menu.item').length);
  check(b.cmRegs.some((o) => o.id === 'activity-heat.session'), '侧栏会话菜单注册到 contextMenus 服务');
  check(seatNames.filter((n) => n === 'sidebar.workspaces.session.row.action').length === 1,
    '侧栏行按钮注册终端动作', seatNames.filter((n) => n === 'sidebar.workspaces.session.row.action').length);
  check(b.regs.find((r) => r.o.name === 'main').o.key === 'activity-heat', 'main 面板 key 与入口 id 一致');
  const panellist = b.regs.find((r) => r.o.name === 'sidebar.panellist');
  check(typeof panellist.o.label === 'function' && panellist.o.label() === '最近活跃会话', '侧栏入口名为「最近活跃会话」');
  check(panellist.o.locale === '@local/activity-heat', '侧栏入口声明 locale 命名空间');

  const panelReg = b.regs.find((r) => r.o.name === 'main');
  const injected = typeof panelReg.o.inject === 'function' ? panelReg.o.inject() : {};
  const c = collect(panelReg.C({ ...injected, ...withCtx }));
  const all = c.texts.join(' | ');
  const titled = c.buttons.filter((x) => x.props['aria-label']);

  check(all.indexOf('最近活跃会话') === -1, '面板不再渲染标题（视图切换直接打头）');
  check(all.indexOf('会话 6') !== -1, '显示会话总数 6（排除归档/子代理/空白）');
  check(all.indexOf('工作区 3') !== -1, '显示工作区总数');
  check(!titled.some((x) => String(x.props['aria-label']).indexOf('子代理') !== -1), '排除子代理会话');
  check(!titled.some((x) => String(x.props['aria-label']).indexOf('已归档') !== -1), '排除归档会话');

  const sessionCards = titled.filter((x) => String(x.props['aria-label']).indexOf('打开「') === 0);
  check(sessionCards.length === 6, '默认会话视图展示全部 6 个（默认上限 10）', sessionCards.length);

  const chips = c.buttons.filter((x) => {
    if (String(x.props.className || '').indexOf('ah-tab') === -1) return false;
    if (x.props['aria-label']) return false;
    const label = (x.children && x.children[0]) || '';
    return ['全部', '炽热', '温热', '活跃', '近期', '陈旧'].indexOf(String(label)) !== -1;
  });
  check(chips.length === 6, '热度筛选 6 档', chips.length);

  const segLabels = c.buttons.map((x) => String((x.children && x.children[0]) || ''));
  check(c.buttons.some((b) => b.props && b.props['aria-label'] === '主题与设置'), '顶部有主题与设置入口');
  check(['10', '20', '30', '50'].every((v) => segLabels.indexOf(v) !== -1), '会话数量选项 10/20/30/50');

  /* 顶部三级排布：数量为淡文字、筛选为下划线 tab */
  check(all.indexOf('条数') !== -1, '数量选择带「条数」标签');
  const activeFilter = chips.find((x) => String((x.children && x.children[0]) || '') === '全部');
  check(
    activeFilter && String(activeFilter.props.className || '').indexOf('ah-tab') !== -1,
    '筛选 chip 走 ah-tab 类（实心底由 class + data-active 控制）',
  );
  check(
    activeFilter && activeFilter.props['data-active'] === 'true',
    '选中的筛选 chip 标记 data-active',
  );
  check(activeFilter && activeFilter.props['data-empty'] !== undefined, '筛选 chip 带 data-empty（空档位淡化）');
  const countPill = c.buttons.find((x) => String((x.children && x.children[0]) || '') === '10');
  check(countPill && String(countPill.props.className || '').indexOf('ah-count') !== -1, '数量选择走 ah-count（玻璃表面由 class 统一）');
  check(countPill && countPill.props['data-active'] === 'true', '选中的数量标记 data-active');
  // 顶部所有控件共用同一套玻璃表面：对象/范围/数量/筛选都在同一组 CSS 选择器里
  const styleCss = String((b.env.styles[0] && b.env.styles[0].textContent) || '');
  check(
    /\.ah-seg,\s*\.ah-count,\s*\.ah-tab\s*\{/.test(styleCss),
    '对象/范围/数量/筛选共用同一玻璃控件表面（设计语言统一）',
  );

  check(all.indexOf('14 轮') !== -1, '轮次取宿主 sessionStats（与状态栏一致）');
  check(all.indexOf('40 步') !== -1, '步数取宿主 sessionStats.steps');
  check(all.indexOf('510k tok') !== -1, 'tokens 取 tokenUsage 计费总量（与状态栏一致）');
  const tokenChips = c.components.filter((x) => x.name === 'TokensChip');
  check(tokenChips.length === 1, 'tokens 胶囊携带明细数据', tokenChips.length);
  check(
    tokenChips[0] && tokenChips[0].props.parts
      && tokenChips[0].props.parts.total === 510000
      && tokenChips[0].props.parts.uncached === 200000
      && tokenChips[0].props.parts.cacheRead === 300000
      && tokenChips[0].props.parts.output === 10000,
    '四个计费桶与总量传给明细卡',
  );
  check(all.indexOf('缓存命中 60%') !== -1, '缓存命中率与状态栏同算法');
  check(all.indexOf('上下文 80%') !== -1, '上下文占比取 contextPressure（与状态栏一致）');
  check(all.indexOf('46m20s') !== -1, '显示累计对话时长');
  const durChips = c.components.filter((x) => x.name === 'DurationChip');
  check(durChips.length === 1, '累计时长来自 contextTimeline.timing', durChips.length);
  check(all.indexOf('缓存命中') < all.indexOf('14 轮'), '百分比排在用量之前');
  check(all.indexOf('510k tok') < all.indexOf('分钟前'), '相对时间收在行尾');

  const miniMeters = c.components.filter((x) => x.name === 'MiniMeter');
  check(miniMeters.length >= 2, '缓存/上下文各带一条迷你进度条', miniMeters.length);
  check(
    miniMeters.some((m) => Math.abs(m.props.ratio - 0.6) < 0.001),
    '缓存命中率进度条按 60% 填充',
  );
  check(
    miniMeters.some((m) => Math.abs(m.props.ratio - 0.8) < 0.001),
    '上下文进度条按 80% 填充',
  );
  check(all.indexOf('把面板做得更好看一点') !== -1, '显示最近提示词');
  check(all.indexOf('“') === -1, '提示词无引号');

  const frames = c.nodes.filter(
    (x) => x.props && typeof x.props.style === 'object' && x.props.style.isolation === 'isolate',
  );
  const pxTicks = c.nodes.filter(
    (x) => x.props && String(x.props.className || '').indexOf('ah-run-px ') === 0,
  );
  const whaleBgs = c.components.filter((x) => x.name === 'WhaleBgLayer');
  check(frames.length === 1, '运行中卡片有像素活跃外框', frames.length);
  check(pxTicks.length === 4, '运行中外框含 4 颗像素角点（取代模糊旋转大层）', pxTicks.length);
  check(whaleBgs.length === 1, '运行中卡片内嵌 DeepSeek 小鲸鱼背景层', whaleBgs.length);
  check(
    frames[0] && String(frames[0].props.style.border || '').indexOf('color-mix') !== -1
      && String(frames[0].props.style.border).indexOf('--color-blue-500') !== -1,
    '运行中外框常亮高亮蓝边框',
    frames[0] && frames[0].props.style.border,
  );
  check(
    frames[0] && String(frames[0].props.style.animation || '') === '',
    '运行中外框不做呼吸/闪烁动画（常亮）',
  );
  check(all.indexOf('进行中') !== -1, '显示原生「进行中」状态');
  const currentBadges = c.components.filter((x) => x.name === 'CurrentBadge');
  check(currentBadges.length === 1, '「当前」做成标题前徽章');
  const oldStatusCol = c.nodes.find(
    (n) => n.props && n.props.key === 'status' && n.props.style && n.props.style.width === 66,
  );
  check(!oldStatusCol, '状态不再占独立的右侧 66px 列（0.17.3：改到标题行胶囊）');
  const wsRail = c.nodes.find(
    (n) => String(n.props.className || '').indexOf('ah-ws-tag') !== -1,
  );
  check(Boolean(wsRail), '工作区段 rail 仍存在（只放工作区名，不承载状态）');
  check(!wsRail || wsRail.children.length === 0 || wsRail.children.every(
    (ch) => !ch || !ch.props || String(ch.props.className || '').indexOf('ah-status-pill') === -1,
  ), 'rail 内不再渲染状态胶囊');

  /* 0.17.3 方案 A：状态改「标题行语义色胶囊」，宽屏长卡片扫视即得 */
  const statusPills = c.nodes.filter(
    (n) => String(n.props.className || '').indexOf('ah-status-pill') !== -1,
  );
  check(statusPills.length >= 1, '状态渲染为标题行胶囊（ah-status-pill）', statusPills.length);
  check(
    statusPills.every((n) => n.props.style && n.props.style.borderRadius === 999),
    '状态胶囊为圆角胶囊（999）',
  );
  check(
    statusPills.every((n) => String((n.props.style && n.props.style.background) || '').indexOf('color-mix') !== -1),
    '状态胶囊用语义色淡底（color-mix）',
  );
  check(
    statusPills.some((n) => String(n.props.style.color || '').indexOf('blue-500') !== -1),
    '进行中胶囊文字取品牌蓝',
  );
  check(
    statusPills.every((n) => String(n.props.style.fontWeight || '') === '600'),
    '状态胶囊文字加粗（600）',
  );
  check(
    c.components.some((x) => x.name === 'StatusTag' && x.props.items && x.props.items[0].state === 'ongoing'),
    '进行中用 StatusTag(ongoing)',
  );

  const meters = c.components.filter((x) => x.name === 'HeatMeter');
  check(meters.length > 0, '存在热度计', meters.length);
  check(meters.every((m) => typeof m.props.ratio === 'number'), '热度计都收到连续 ratio');
  const ratios = meters.map((m) => m.props.ratio);
  check(Math.max(...ratios) > 0.85, '最热的接近满格', Math.max(...ratios));
  check(Math.min(...ratios) < 0.5, '较冷的明显不满格', Math.min(...ratios));
  check(new Set(ratios.map((r) => r.toFixed(2))).size >= 4, '存在多档比例（连续填充）');
  check(c.nodes.some((n) => String(n.props.className || '') === 'ah-meter-fill'), '热度条为管道水流水体');
  check(!c.nodes.some((n) => String(n.props.className || '').indexOf('ah-meter-tick') !== -1), '热度条没有分段刻度');

  sessionCards[0].props.onClick();
  check(b.opened[0] && b.opened[0].indexOf('session:') === 0, '点击会话跳转', b.opened[0]);

  /* 行首不再渲染可见标记；热度改为标题下方常驻下划线（颜色深浅表热度，仅活跃会话闪动） */
  const rowReg = b.regs.find((r) => r.o.name === 'sidebar.session.row.leading');
  const rowOf = (id) => {
    const inj = typeof rowReg.o.inject === 'function' ? rowReg.o.inject() : {};
    return rowReg.C({ ...inj, sessionId: id, ...panelProps });
  };
  check(rowOf('run') === null, '行首不渲染可见节点（运行中交给原生状态点）');
  check(rowOf('archived') === null, '行首不渲染可见节点（归档）');
  check(rowOf('hot') === null, '行首不渲染可见节点（把格子让给定时任务时钟）');
  check(rowOf('recent') === null, '行首不渲染可见节点（冷门会话同样不占格）');
  const flowStyle = b.env.styles.find((s) => String(s.textContent || '').indexOf('session:hot') !== -1);
  const flowCss = flowStyle ? String(flowStyle.textContent) : '';
  const rules = flowCss.split('}').filter(Boolean);
  const hotRule = rules.filter((r) => r.indexOf('session:hot') !== -1).join('');
  const recentRule = rules.filter((r) => r.indexOf('session:recent') !== -1).join('');
  check(Boolean(flowStyle), '为会话生成标题前圆点规则');
  check(hotRule.indexOf('[data-row-key="session:hot"]::before') !== -1, '圆点画在会话行的 ::before 上（脱离标题 overflow 裁剪与跑马灯 mask）');
  check(hotRule.indexOf('padding-left:13px') !== -1, '标题左内边距为圆点留位（文字位置不变）');
  check(hotRule.indexOf('border-radius:50%') !== -1, '圆点形状');
  check(hotRule.indexOf('corner-shape:round') !== -1, '圆点是纯圆（corner-shape:round）');
  check(hotRule.indexOf('margin-top:-3.5px') !== -1, '圆点垂直居中（不用 transform，避让脉冲动画）');
  check(hotRule.indexOf('background:var(--color-blue-500') !== -1, '最热圆点是纯蓝');
  check(recentRule.indexOf('--dsw-alias-label') !== -1, '低热度圆点走中性灰阶（不再全蓝）');
  check(hotRule.indexOf('border:none') !== -1, '高热为实心无描边');
  check(hotRule.indexOf('--color-blue-500') !== -1, '圆点用蓝色令牌');
  check(hotRule.indexOf('animation:ah-dot-pulse') !== -1, '活跃会话圆点脉冲');
  check(recentRule !== '' && recentRule.indexOf('border:1.5px solid') !== -1, '低热度为空心描边');
  check(recentRule.indexOf('animation:') === -1, '非活跃会话圆点不脉冲');
  check(String(b.env.styles.map((s) => s.textContent || '').join('')).indexOf('session:run') === -1, '运行中不生成热度圆点');

  /* 悬停卡 */
  const hoverReg = b.regs.find((r) => r.o.name === 'sidebar.session.row.hover');
  const hoverInj = typeof hoverReg.o.inject === 'function' ? hoverReg.o.inject() : {};
  const hoverText = collect(hoverReg.C({ ...hoverInj, sessionId: 'warm', ...panelProps })).texts.join(' ');
  check(hoverText.indexOf('热度 4/5') !== -1, '悬停卡显示热度档位');
  check(hoverText.indexOf('最后活动') !== -1, '悬停卡显示最后活动');
  check(hoverText.indexOf('工作区') !== -1, '悬停卡显示工作区排名');

  /* 快捷键 */
  const sc = b.shortcutDefs[0];
  check(!!sc, '注册了快捷键');
  check(sc && sc.id === 'activity-heat.open', '快捷键 id 正确');
  check(sc && sc.label() === '最近活跃会话', '快捷键标签正确');
  check(sc && sc.defaults['web:windows'].code === 'KeyH', '默认键 KeyH');
  check(sc && sc.defaults['web:windows'].modifiers.join('+') === 'primary+alt', '修饰键 primary+alt');
  check(sc && !sc.defaults['web:linux'] && !sc.defaults['desktop:linux'], '不声明 linux profile');

  // 本块前面已渲染过面板 → panelVisible 为 true，此时快捷键应回到会话
  if (sc) sc.resolve({ target: null }).run();
  check(b.layoutCalls[0] === null, '面板已打开时快捷键返回会话');

  // 另起一个从未渲染面板的实例：首次激活应进入面板
  const fresh = boot(false);
  const freshSc = fresh.shortcutDefs[0];
  if (freshSc) freshSc.resolve({ target: null }).run();
  check(fresh.layoutCalls[0] === 'activity-heat', '首次快捷键进入面板');
}

/* ================= 6. 日志开关 ================= */
{
  const quiet = boot(false);
  check(
    quiet.env.logs.length === 0 && quiet.env.warns.length === 0,
    '正式模式完全静默',
    quiet.env.logs.length + '/' + quiet.env.warns.length,
  );

  const loud = boot(true);
  check(loud.env.logs.length > 0, '测试模式有日志输出', loud.env.logs.length);
  check(loud.env.logs.join(' ').indexOf('[activity-heat]') !== -1, '日志带统一前缀');
}

/* ================= 7. 样式注入 ================= */
{
  const b = boot(false);
  const css = b.env.styles[0] ? b.env.styles[0].textContent : '';
  check(b.env.styles.length === 1, '注入了一个 style 标签', b.env.styles.length);
  {
    const ob = (css.match(/\{/g) || []).length;
    const cb = (css.match(/\}/g) || []).length;
    check(ob === cb, '注入 CSS 花括号平衡（防止整段样式被吞）', ob + '/' + cb);
  }
  check(css.indexOf('ah-orbit') !== -1, '含跑马灯 keyframes');
  check(css.indexOf('ah-frame-flash') === -1, '无边框闪烁 keyframes（常亮高亮）');
  check(css.indexOf('ah-pulse') !== -1, '含脉冲 keyframes');
  check(css.indexOf('ah-dot-pulse') !== -1, '含标题前圆点脉冲 keyframes');
  check(css.indexOf('prefers-reduced-motion') !== -1, '尊重减少动态偏好');

  /* 视觉层：半透明 + 磨砂 + 渐变 */
  check(css.indexOf('.ah-shell') !== -1, '含面板外壳');
  check(css.indexOf('.ah-shell::before') === -1, '面板无自绘背景（纯色底，已按要求移除渐变）');
  check(css.indexOf('ah-bg-drift') === -1, '无背景流动 keyframes（已移除）');
  check(css.indexOf('.ah-seg:active') !== -1 && /translateY\(1px\)/.test(css), '按钮按下整体下沉 1px（手册 001 子集）');
  check(raw.indexOf('function inSafeZone') !== -1, '级联菜单含安全三角区');
  check(raw.indexOf('function pointInTriangle') !== -1, '级联菜单三角命中测试');
  check(raw.indexOf('safeTick') !== -1, '级联菜单 80ms 安全窗口复查');
  check(raw.indexOf('THEME_PRESETS') !== -1 && raw.indexOf('resolveThemeVars') !== -1, '主题 Token 系统与预设列表存在');
  check(raw.indexOf('cardGap') !== -1 && raw.indexOf('cardRadius') !== -1, '主题 Token 含间距与圆角参数');
  check(css.indexOf('ah-theme-swatch') !== -1 && css.indexOf('data-ah-theme-custom') !== -1, 'CSS 含预设主题与自定义 Token 规则');
  check(css.indexOf('outline-offset:-3px') !== -1, '键盘焦点框采用内缩轮廓（不被 RunningFrame 裁剪）');
  check(raw.indexOf('导入 / 导出（JSON）') !== -1, '配置支持 JSON 导入导出');
  check(raw.indexOf("addEventListener('keydown', onKeyDown, true)") !== -1, '键盘监听走 capture 阶段（避免宿主/子按钮吞键）');
  check(raw.indexOf("key === 'Tab' && k.view === 'sessions'") !== -1, 'Tab 键切换列表与看板');
  check(raw.indexOf('scrollIntoView') !== -1, '键盘移动焦点自动滚入可视区');
  check(css.indexOf('--color-violet') === -1 && css.indexOf('--color-teal') === -1, 'CSS 里没有紫 / 青杂色');
  check(css.indexOf('backdrop-filter') !== -1, '含背景磨砂');
  check(css.indexOf('--dsw-menu-backdrop-filter') !== -1, '磨砂优先用宿主令牌');
  check(css.indexOf('--dsw-specific-menu') !== -1, '玻璃底色用宿主半透明表面令牌');
  check(css.indexOf('linear-gradient') !== -1, '含渐变表面');
  check(css.indexOf('body[data-ds-dark-theme]') !== -1, '深色主题单独调高光与阴影');
  check(css.indexOf('@media (hover: hover)') !== -1, '悬停特效只在支持悬停的设备上生效');
  check(css.indexOf('ah-card-in') !== -1, '含卡片入场 keyframes');
  check(css.indexOf('ah-sheen') === -1, '悬停扫光已移除（不再一闪而过）');
  check(css.indexOf('ah-pop-in') !== -1, '含浮层入场 keyframes');
  check(css.indexOf('ah-pop-out') !== -1, '含浮层退场 keyframes');
  check(css.indexOf('.ah-popover') !== -1, '浮层有玻璃表面');
  check(css.indexOf('.ah-tab::after') !== -1, '筛选下划线由 ::after 绘制');

  /* 液态玻璃材质层（本次改造） */
  check(css.indexOf('.ah-card--glass-light') !== -1, '有浅色玻璃变体（暗背景→浅色）');
  check(css.indexOf('.ah-card--glass-dark') !== -1, '有深色玻璃变体（亮背景→深色）');
  check(css.indexOf('mix-blend-mode:multiply') !== -1, '浅色玻璃文字用正片叠底');
  check(css.indexOf('mix-blend-mode:plus-lighter') !== -1, '深色玻璃文字用叠加提亮（plus-lighter）');
  check(/blur\(2px\) saturate\(180%\) brightness\(1\.06\)/.test(css), '浅色玻璃：模糊2px / 饱和180% / 亮度1.06');
  check(/blur\(2px\) saturate\(160%\) brightness\(\.8\)/.test(css), '深色玻璃：模糊2px / 饱和160% / 亮度0.8');
  check(css.indexOf('inset 1px 1px 0') !== -1 && css.indexOf('inset -1px -1px 0') !== -1, '边缘光：左上 + 右下两道');
  check(css.indexOf('inset 0 0 0 1px') !== -1, '边缘光：内侧再缩进一道');
  check(/\.ah-card--running\{[^}]*background-color:var\(--ah-tint/.test(css), '运行中卡片也走玻璃着色');
  check(css.indexOf('.ah-run-px') !== -1 && css.indexOf('ah-pixel-blink') !== -1, '运行中改为像素角点闪动（无模糊大遮罩旋转层）');
  check(css.indexOf('@property --ah-tint') !== -1, '用 @property 注册着色令牌（状态平滑过渡）');
  check(css.indexOf('prefers-reduced-transparency') !== -1, '尊重「减少透明」（退化为实底）');
  check(css.indexOf('forced-colors: active') !== -1, '尊重强制颜色模式（退化为实底）');
  check(css.indexOf('corner-shape:superellipse(1.25)') !== -1, '连续圆角（超椭圆）渐进增强');
  check(raw.indexOf('feDisplacementMap') !== -1, '含 SVG 位移折射滤镜（feDisplacementMap）');
  check(raw.indexOf('glassBuildMap') !== -1, '含位移贴图生成（边缘往内压）');
  check(raw.indexOf('glassSampleBackdrop') !== -1, '含背景亮度多点采样（自动切换明暗）');
  check(raw.indexOf('Math.min(w, h) / 3.5') !== -1, '边宽按短边/3.5 收敛');
  check(raw.indexOf('Math.pow(t, 2.6)') !== -1, 'rim 非线性衰减 ^2.6');
  check(/sample\.luma >= 0\.5/.test(raw), '背景亮(≥0.5)切浅色玻璃（保对比，见 VETO 偏差）');

  const reduced = css.slice(css.indexOf('prefers-reduced-motion'));
  check(reduced.indexOf('ah-pop-in') === -1, '减少动态时关掉浮层进场');
  check(reduced.indexOf('.ah-shell::before') === -1, '减少动态选择器不再包含背景层（已移除）');
  check(reduced.indexOf('.ah-tab::after') !== -1, '减少动态时关掉下划线过渡');
  check(reduced.indexOf('.ah-card') !== -1, '减少动态时关掉卡片过渡');
}

/* ================= 8. locale 服务 ================= */
{
  const registered = {};
  const localeService = {
    register(ns, dict) {
      registered[ns] = dict;
      return () => {};
    },
    bind(ns) {
      return (key, params) => {
        const table = (registered[ns] && registered[ns].en) || {};
        const text = table[key] !== undefined ? table[key] : key;
        return params
          ? text.replace(/\{(\w+)\}/g, (m, n) => (n in params ? String(params[n]) : m))
          : text;
      };
    },
  };

  const b = boot(false, { locale: localeService });
  const panelReg = b.regs.find((r) => r.o.name === 'main');
  const injected = typeof panelReg.o.inject === 'function' ? panelReg.o.inject() : {};
  const c = collect(panelReg.C({ ...injected, ...panelProps }));
  const all = c.texts.join(' | ');

  check(registered['@local/activity-heat'] !== undefined, 'locale: 注册了插件命名空间');
  check(all.indexOf('Recent Activity') === -1, 'locale: 面板不渲染标题（英文）');
  check(all.indexOf('Sessions 6') !== -1, 'locale: 会话计数走英文');
  check(all.indexOf('Workspaces 3') !== -1, 'locale: 工作区计数走英文');
  check(all.indexOf('Count') !== -1, 'locale: 数量标签走英文');
  check(all.indexOf('Blazing') !== -1, 'locale: 热度档位走英文');

  const hoverReg = b.regs.find((r) => r.o.name === 'sidebar.session.row.hover');
  const hoverInj = typeof hoverReg.o.inject === 'function' ? hoverReg.o.inject() : {};
  const hoverText = collect(hoverReg.C({ ...hoverInj, sessionId: 'warm', ...panelProps })).texts.join(' ');
  check(hoverText.indexOf('Heat 4/5') !== -1, 'locale: 悬停卡走英文');

  const sc = b.shortcutDefs[0];
  check(sc && sc.label() === 'Recent Activity', 'locale: 快捷键标签走英文');
}

/* ================= 9. 状态栏同源 / 旧宿主回退 ================= */
{
  const b = boot(false);
  const reg = b.regs.find((r) => r.o.name === 'main');
  const injected = typeof reg.o.inject === 'function' ? reg.o.inject() : {};
  const render = (sessionState) => collect(reg.C({
    ...injected,
    useSessions: (sel) => sel(sessionState),
    useWorkspaces: (sel) => sel(workspaces),
  })).texts.join(' | ');

  /* 旧宿主：只有 contextTimeline，数字仍需显示 */
  const legacy = {
    ids: ['run'],
    byId: { run: byId.run },
    projectionsBySession: {
      run: {
        values: {
          contextTimeline: {
            counts: { turns: 12 },
            current: { total: 1520000 },
            contextWindow: 2000000,
            requests: [{ prompt: 40000, cacheRead: 30000, total: 1520000 }],
            initialPrompt: '把面板做得更好看一点',
          },
        },
      },
    },
  };
  const legacyText = render(legacy);
  check(legacyText.indexOf('12 轮') !== -1, '回退：轮次取 contextTimeline');
  check(legacyText.indexOf('1.5M tok') !== -1, '回退：tokens 取 contextTimeline');
  check(legacyText.indexOf('缓存命中 75%') !== -1, '回退：缓存命中率');
  check(legacyText.indexOf('上下文 76%') !== -1, '回退：上下文占比');

  /* 接近满命中：宿主口径不会四舍五入成 100% */
  const nearFull = {
    ids: ['run'],
    byId: { run: byId.run },
    projectionsBySession: {
      run: {
        values: {
          tokenUsage: {
            uncachedInputTokens: 1,
            cacheReadTokens: 999999,
            cacheWriteTokens: 0,
            outputTokens: 0,
          },
        },
      },
    },
  };
  const nearFullText = render(nearFull);
  check(nearFullText.indexOf('缓存命中 100%') === -1, '接近满命中不显示 100%');
  check(nearFullText.indexOf('99.9999') !== -1, '非满命中保留有效小数位');
}

/* ================= 10. 工作区视图的运行中动效 ================= */
{
  const b = boot(false);
  const reg = b.regs.find((r) => r.o.name === 'main');
  const injected = typeof reg.o.inject === 'function' ? reg.o.inject() : {};
  const c = collect(reg.C({
    ...injected,
    initialView: 'workspaces',
    ...panelProps,
  }));
  const all = c.texts.join(' | ');

  check(all.indexOf('工作区 3') !== -1, '工作区视图可渲染');
  check(all.indexOf('进行中') !== -1, '含运行会话的工作区显示「进行中」标识');

  const frames = c.nodes.filter(
    (x) => x.props && typeof x.props.style === 'object' && x.props.style.isolation === 'isolate',
  );
  const orbits = c.nodes.filter(
    (x) => x.props && typeof x.props.style === 'object'
      && String(x.props.style.animation || '').indexOf('ah-orbit') !== -1,
  );
  const pxTicks = c.nodes.filter(
    (x) => x.props && String(x.props.className || '').indexOf('ah-run-px ') === 0,
  );
  check(frames.length === 1, '只有含运行会话的工作区有常亮高亮外框', frames.length);
  check(pxTicks.length === 4, '只有含运行会话的工作区有 4 颗像素角点', pxTicks.length);
  const aboveOrbit = c.nodes.filter(
    (x) => x.type === 'button' && x.props && x.props.style && x.props.style.zIndex === 1
      && x.props.style.position === 'relative',
  );
  check(aboveOrbit.length >= 1, '运行中工作区按钮压在光带之上（定位 + z-index）', aboveOrbit.length);
  check(all.indexOf('3 个会话') !== -1, '工作区汇总会话数');
  check(all.indexOf('14 轮') !== -1 && all.indexOf('40 步') !== -1, '工作区汇总轮次与步数');
  check(all.indexOf('510k tok') !== -1, '工作区汇总 tokens');
  check(all.indexOf('缓存命中 60%') !== -1, '工作区按计费桶加权缓存命中');
  check(all.indexOf('上下文 80%') !== -1, '工作区取最紧张的上下文占比');
  check(all.indexOf('46m20s') !== -1, '工作区汇总累计耗时');
  check(all.indexOf('tok') !== -1 && all.indexOf('tokens') === -1, '工作区用量文案与状态栏一致');
}

/* ================= 11. 指标图标与滚动列表 ================= */
{
  const b = boot(false);
  const reg = b.regs.find((r) => r.o.name === 'main');
  const injected = typeof reg.o.inject === 'function' ? reg.o.inject() : {};
  const c = collect(reg.C({ ...injected, ...panelProps }));

  const icons = c.components.filter((x) => x.name === 'MetricIcon').map((x) => x.props.name);
  check(
    ['turns', 'tokens', 'cache', 'context', 'current'].every((n) => icons.indexOf(n) !== -1),
    '五个指标统一用 SVG 图标',
    icons.join(','),
  );
  check(c.texts.join(' ').indexOf('⚡') === -1, '不再使用彩色 emoji 图标');

  const listEl = c.nodes.find((n) => n.props && n.props.className === 'ah-list');
  check(Boolean(listEl), '列表容器带 ah-list 类');
  check(listEl && listEl.props.style.overflowY === 'auto', '列表可纵向滚动');
  check(listEl && listEl.props.style.display === 'block', '列表用块级流，数量多也不压扁卡片');
  check(
    listEl && String(listEl.props.style.padding).indexOf('12px') === 0,
    '列表上下留白，首尾卡片的呼吸光晕不被裁掉',
  );
  check(
    listEl && String(listEl.props.style.maxHeight).indexOf('100vh') !== -1,
    '列表高度受视口限制',
  );

  const rightCol = c.nodes.find(
    (n) => n.props && n.props.style && n.props.style.width === 110 && n.props.style.justifyContent === 'center',
  );
  check(Boolean(rightCol), '右侧信息列收窄并居中两行（工作区名已移到左侧）');
  const cardButtons = c.buttons.filter((b) => b.props && b.props['aria-label']);
  check(
    cardButtons.length > 0 && cardButtons.every((b) => !b.props.title),
    '卡片用 aria-label，不弹原生 tooltip 遮挡浮层',
  );
  const dividers = c.nodes.filter(
    (n) => n.props && n.props.style && n.props.style.width === 1 && n.props.style.height === 12,
  );
  check(dividers.length >= 2, 'meta 行按组插入竖线分隔', dividers.length);
  check(
    rightCol && rightCol.children && rightCol.children.length === 2,
    '右侧列两行：热度 / 时间',
    rightCol && rightCol.children ? rightCol.children.length : 'none',
  );
}

/* ================= 12. 玻璃 / 磨砂 / 渐变视觉层 ================= */
{
  const b = boot(false);
  const reg = b.regs.find((r) => r.o.name === 'main');
  const injected = typeof reg.o.inject === 'function' ? reg.o.inject() : {};
  const sessionsView = collect(reg.C({ ...injected, ...panelProps }));

  const root = sessionsView.nodes.find(
    (n) => String(n.props.className || '').indexOf('ah-shell') !== -1,
  );
  check(Boolean(root), '面板根节点带 ah-shell 类（背景光斑 + 淡入）');

  const sessionCards = sessionsView.buttons.filter(
    (x) => String(x.props.className || '').indexOf('ah-card') !== -1,
  );
  check(sessionCards.length === 6, '六张会话卡片都带 ah-card 类', sessionCards.length);
  check(
    sessionsView.nodes.some((n) => String(n.props.className || '') === 'ah-card-title'),
    '卡片标题带 ah-card-title（文字着色锚点）',
  );
  check(
    sessionCards.every((x) => typeof x.props.style.animationDelay === 'string'),
    '卡片带错峰入场延迟',
  );
  check(
    sessionCards.every((x) => Number(String(x.props.style.animationDelay).replace('ms', '')) <= 160),
    '错峰延迟封顶 160ms',
  );
  const runningCard = sessionCards.find(
    (x) => String(x.props.className).indexOf('ah-card--running') !== -1,
  );
  check(Boolean(runningCard), '运行中卡片带 ah-card--running（也走玻璃，光带环形遮罩）');
  check(
    runningCard && String(runningCard.props.style.background || '') === '',
    '运行中卡片的底色不再写死在行内（交给主题令牌）',
  );

  const workspacesView = collect(reg.C({ ...injected, initialView: 'workspaces', ...panelProps }));
  const groupCards = workspacesView.buttons.filter(
    (x) => String(x.props.className || '').indexOf('ah-card--group') !== -1,
  );
  check(groupCards.length === 3, '三张工作区卡片带 ah-card--group', groupCards.length);
  check(
    groupCards.every((x) => x.props['data-openable'] === 'true' || x.props['data-openable'] === 'false'),
    '工作区卡片用 data-openable 表达可点击',
  );
  check(
    groupCards.every((x) => /^[0-5]$/.test(String(x.props['data-heat-level']))),
    '工作区卡片带 data-heat-level（0–5 档位钩子）',
  );
  const heatSessionCards = sessionsView.buttons.filter(
    (x) => String(x.props.className || '').indexOf('ah-card') !== -1 && String(x.props.className || '').indexOf('ah-card--group') === -1,
  );
  check(
    heatSessionCards.length === 6 && heatSessionCards.every((x) => /^[0-5]$/.test(String(x.props['data-heat-level']))),
    '会话卡片全部带 data-heat-level（0–5 档位钩子）',
    heatSessionCards.map((x) => x.props['data-heat-level']).join(','),
  );
  const injectedCss = (b.env.styles[0] && b.env.styles[0].textContent) || '';
  check(
    injectedCss.indexOf('[data-heat-level="4"]') !== -1
      && injectedCss.indexOf('[data-heat-level="2"]') !== -1
      && injectedCss.indexOf('[data-heat-level="1"]') !== -1
      && injectedCss.indexOf('border:2px dashed') !== -1
      && injectedCss.indexOf('.ah-card[data-heat-level]:active') !== -1
      && injectedCss.indexOf('.ah-card--running[data-heat-level]') !== -1,
    'CSS 含热度档位分层规则（温热静音蓝框 / 近期陈旧 2px 虚线无硬影 / 按下与运行中覆盖）',
  );

  const inner = sessionsView.nodes.find(
    (n) => String(n.props.className || '') === 'ah-list-inner',
  );
  check(Boolean(inner), '列表内容包一层 ah-list-inner（切换时重播淡入）');
  check(
    inner && String(inner.props.key || '').indexOf('sessions|all|10') === 0,
    '淡入层的 key 绑定视图 / 筛选 / 数量',
    inner && inner.props.key,
  );

  const meters = sessionsView.components.filter((x) => x.name === 'HeatMeter');
  check(meters.length > 0, '热度计仍走组件（视觉由 ah-meter-* 类接管）', meters.length);
  const wsTags = sessionsView.nodes.filter((n) => String(n.props.className || '').indexOf('ah-ws-tag') !== -1);
  check(wsTags.length > 0, '卡片最左侧显示工作区名标签（替代温度计）', wsTags.length);
  const wsInners = sessionsView.nodes.filter((n) => String(n.props.className || '').indexOf('ah-ws-tag-inner') !== -1);
  check(wsInners.length > 0, '工作区列含 inner（图标 + 名）', wsInners.length);
  const noPipes = sessionsView.components.filter((x) => x.name === 'VerticalHeatPipe');
  check(noPipes.length === 0, '会话卡片已移除温度计组件', noPipes.length);
}

/* ================= 13. 已完成（未查看）状态 ================= */
{
  const b = boot(false);
  const reg = b.regs.find((r) => r.o.name === 'main');
  const injected = typeof reg.o.inject === 'function' ? reg.o.inject() : {};
  const future = Date.now() + 5000;
  const emptyWorkspaces = { archivedSessionIds: [], items: [] };
  const state = {
    ids: ['done', 'old'],
    byId: {
      done: { id: 'done', title: '刚跑完的会话', updatedAt: future },
      old: { id: 'old', title: '旧会话', updatedAt: Date.now() - 3 * 3600000 },
    },
    projectionsBySession: {},
  };
  const render = (sessionState, workspaceState) => collect(reg.C({
    ...injected,
    useSessions: (sel) => sel(sessionState),
    useWorkspaces: (sel) => sel(workspaceState || emptyWorkspaces),
  }));

  const first = render(state);
  check(first.texts.join(' | ').indexOf('已完成') !== -1, '已结束且未查看的会话显示「已完成」');
  const tags = first.components.filter(
    (x) => x.name === 'StatusTag' && x.props.items && x.props.items[0].state === 'done',
  );
  check(tags.length === 1, '只有未查看的那一个带 StatusTag(done)', tags.length);
  const glyph = first.nodes.find((n) => n.props && n.props['data-state'] === 'done' && String(n.props.className || '') === 'ah-status-dot');
  check(Boolean(glyph), '已完成用 done 状态点（data-state=done）');
  check(
    first.buttons.some((x) => String(x.props['aria-label'] || '').indexOf('刚跑完的会话') !== -1),
    '已完成会话仍是可点击的卡片',
  );
  check(
    Boolean(glyph && String(glyph.props.style && glyph.props.style.background || '').indexOf('--dsw-alias-state-success-primary') !== -1),
    '已完成用宿主 success 绿色，与蓝色区分',
  );

  const second = render(state);
  check(second.texts.join(' ').indexOf('已完成') !== -1, '未打开前保持「已完成」');

  const opened = render({
    ids: ['done'],
    byId: { done: { id: 'done', title: '刚跑完的会话', updatedAt: future, retainedBy: { mainView: 1 } } },
    projectionsBySession: {},
  });
  check(opened.texts.join(' ').indexOf('已完成') === -1, '打开会话后「已完成」立即消失');
}

/* ================= 14. 等待回答状态 ================= */
{
  const b = boot(false);
  const reg = b.regs.find((r) => r.o.name === 'main');
  const injected = typeof reg.o.inject === 'function' ? reg.o.inject() : {};
  const state = {
    ids: ['waiting'],
    byId: { waiting: { id: 'waiting', title: '等待回答的会话', updatedAt: Date.now() - 3600000 } },
    projectionsBySession: {
      waiting: {
        values: {
          userQuestions: {
            active: [{ callId: 'c1', questions: [{ id: 'q1', question: '继续吗' }], state: 'open' }],
            settled: [],
          },
        },
      },
    },
  };
  const view = collect(reg.C({
    ...injected,
    useSessions: (sel) => sel(state),
    useWorkspaces: (sel) => sel({ archivedSessionIds: [], items: [] }),
  }));
  const all = view.texts.join(' | ');
  check(all.indexOf('等待回答') !== -1, '未回答的提问显示「等待回答」');
  const tags = view.components.filter(
    (x) => x.name === 'StatusTag' && x.props.items && x.props.items[0].kind === 'question',
  );
  check(tags.length === 1, '等待回答用 StatusTag(question)', tags.length);
  const warnDot = view.nodes.find((n) => n.props && n.props['data-state'] === 'warning' && String(n.props.className || '') === 'ah-status-dot');
  check(Boolean(warnDot), '等待回答用 warning 状态点');
  check(
    Boolean(warnDot && String(warnDot.props.style && warnDot.props.style.background || '').indexOf('--dsw-alias-state-warn-primary') !== -1),
    '等待回答用宿主 warn 琥珀色',
  );

  /* 有未回答提问时，优先级高于已完成 */
  const both = {
    ids: ['both'],
    byId: { both: { id: 'both', title: '又完成又在等回答', updatedAt: Date.now() + 5000 } },
    projectionsBySession: {
      both: {
        values: {
          userQuestions: {
            active: [{ callId: 'c2', questions: [{ id: 'q2', question: '下一步？' }], state: 'open' }],
            settled: [],
          },
        },
      },
    },
  };
  const bothView = collect(reg.C({
    ...injected,
    useSessions: (sel) => sel(both),
    useWorkspaces: (sel) => sel({ archivedSessionIds: [], items: [] }),
  }));
  const bothText = bothView.texts.join(' ');
  check(bothText.indexOf('等待回答') !== -1, '等待回答优先于已完成');
  check(bothText.indexOf('已完成') === -1, '等待回答时不显示已完成');
}

/* ================= 15. 五态：审批 / 计划待审 ================= */
{
  const b = boot(false);
  const reg = b.regs.find((r) => r.o.name === 'main');
  const injected = typeof reg.o.inject === 'function' ? reg.o.inject() : {};
  const now = Date.now();
  const state = {
    ids: ['a', 'p'],
    byId: {
      a: { id: 'a', title: '待审批的会话', updatedAt: now - 60000 },
      p: { id: 'p', title: '待审计划的会话', updatedAt: now - 60000 },
    },
    projectionsBySession: {},
  };
  const statuses = new Map([
    ['a', { pendingInteraction: { kind: 'approval' } }],
    ['p', { pendingInteraction: { kind: 'plan-review' } }],
  ]);
  const view = collect(reg.C({
    ...injected,
    useSessions: (sel) => sel(state),
    useWorkspaces: (sel) => sel({ archivedSessionIds: [], items: [] }),
    useSessionStatus: (sel) => sel(statuses),
  }));
  const all = view.texts.join(' | ');
  check(all.indexOf('等待审批') !== -1, '读取 pendingInteraction 显示「等待审批」');
  check(all.indexOf('计划待审') !== -1, '读取 pendingInteraction 显示「计划待审」');
  const approvals = view.components.filter(
    (x) => x.name === 'StatusTag' && x.props.items && x.props.items[0].kind === 'approval',
  );
  const plans = view.components.filter(
    (x) => x.name === 'StatusTag' && x.props.items && x.props.items[0].kind === 'plan-review',
  );
  check(approvals.length === 1, '审批用 StatusTag(approval)', approvals.length);
  check(plans.length === 1, '计划审阅用 StatusTag(plan-review)', plans.length);
}

/* ================= 16. 范围视图：已归档 / 子代理 ================= */
{
  const b = boot(false);
  const reg = b.regs.find((r) => r.o.name === 'main');
  const injected = typeof reg.o.inject === 'function' ? reg.o.inject() : {};

  const archivedView = collect(reg.C({
    ...injected,
    initialRange: 'archived',
    useSessions: (sel) => sel(sessions),
    useWorkspaces: (sel) => sel(workspaces),
  }));
  const archivedLabels = archivedView.buttons
    .filter((x) => x.props['aria-label'])
    .map((x) => String(x.props['aria-label']));
  check(archivedLabels.some((l) => l.indexOf('已归档') !== -1), '归档范围显示已归档会话', archivedLabels.join(','));
  check(!archivedLabels.some((l) => l.indexOf('炽热会话') !== -1), '归档范围不显示常规会话');
  const archivedCard = archivedView.components.find(
    (x) => x.name === 'SessionCard' && x.props.session && x.props.session.archived === true,
  );
  check(Boolean(archivedCard), '归档卡片带 archived 标记');
  check(
    Boolean(archivedCard && (archivedCard.props.menuItems || []).some((i) => i.id === 'restore')),
    '归档卡片菜单含「恢复会话」',
  );

  const subView = collect(reg.C({
    ...injected,
    initialRange: 'subagent',
    useSessions: (sel) => sel(sessions),
    useWorkspaces: (sel) => sel(workspaces),
  }));
  const subLabels = subView.buttons
    .filter((x) => x.props['aria-label'])
    .map((x) => String(x.props['aria-label']));
  check(subLabels.some((l) => l.indexOf('子代理') !== -1), '子代理范围显示子代理会话', subLabels.join(','));
  check(!subLabels.some((l) => l.indexOf('炽热会话') !== -1), '子代理范围不显示常规会话');
}

/* ================= 17. 轻量触达：更多菜单 / 会话头角落 ================= */
{
  const b = boot(false);

  const badgeReg = b.regs.find((r) => r.o.name === 'sidebar.toggle.badge');
  check(!badgeReg, '不注册 sidebar.toggle.badge（宿主 single 席位，避免启动冲突）');

  const moreReg = b.regs.find((r) => r.o.name === 'sidebar.panellist.actions');
  check(Boolean(moreReg), '注册「更多」菜单 seat');
  const moreInj = moreReg && typeof moreReg.o.inject === 'function' ? moreReg.o.inject() : {};
  let opened = null;
  let dismissed = false;
  const more = collect(moreReg.C({
    ...moreInj,
    onOpen: (id) => { opened = id; },
    onDismiss: () => { dismissed = true; },
  }));
  check(more.texts.join('').indexOf('最近活跃会话') !== -1, '更多菜单行文案');
  const moreBtn = more.buttons[0];
  check(Boolean(moreBtn), '更多菜单行是按钮');
  if (moreBtn && typeof moreBtn.props.onClick === 'function') moreBtn.props.onClick();
  check(opened === 'activity-heat', '更多菜单点击打开面板', opened);
  check(dismissed, '更多菜单点击后关闭');
}

/* ================= 18. 底部活动条 ================= */
{
  const b = boot(false);
  const reg = b.regs.find((r) => r.o.name === 'shell.bottom');
  check(Boolean(reg), '注册底部活动条 seat（conversation.composer.dock）');
  const inj = reg && typeof reg.o.inject === 'function' ? reg.o.inject() : {};
  const view = collect(reg.C({
    ...inj,
    useSessions: (sel) => sel({
      ids: ['run', 'hot'],
      byId: {
        run: { id: 'run', title: '运行中', running: true, updatedAt: 1 },
        hot: { id: 'hot', title: '空闲', updatedAt: 2 },
      },
    }),
    useWorkspaces: (sel) => sel({ archivedSessionIds: [], items: [] }),
  }));
  check(view.texts.join(' ').indexOf('运行中') !== -1, '活动条列出运行中会话');
  check(view.texts.join(' ').indexOf('空闲') === -1, '活动条不含空闲会话');
  const chip = view.buttons[0];
  check(Boolean(chip), '活动条 chip 是按钮');
  if (chip && typeof chip.props.onClick === 'function') chip.props.onClick();
  check(b.opened.indexOf('session:run') !== -1, '点击 chip 打开会话', b.opened.join(','));
  const none = collect(reg.C({
    ...inj,
    useSessions: (sel) => sel({ ids: [], byId: {} }),
    useWorkspaces: (sel) => sel({ archivedSessionIds: [], items: [] }),
  }));
  check(none.texts.length === 0, '无活动时活动条不渲染');
}

/* ================= 19. 已移除批量选择/复选框（按用户需求） ================= */
{
  const b = boot(false);
  const reg = b.regs.find((r) => r.o.name === 'main');
  const injected = typeof reg.o.inject === 'function' ? reg.o.inject() : {};
  const view = collect(reg.C({
    ...injected,
    initialSelectMode: true,
    initialSelected: ['run', 'hot'],
    useSessions: (sel) => sel(sessions),
    useWorkspaces: (sel) => sel(workspaces),
  }));
  const all = view.texts.join(' | ');
  check(view.buttons.some((btn) => btn.props && String(btn.props.className || '').indexOf('ah-select-toggle') !== -1), '19.1 列表模式渲染批量「选择」入口按钮');
  check(!view.nodes.some((n) => n.props && n.props.className === 'ah-batch'), '19.1 默认未开启选择模式时不渲染批量操作条');
  check(all.indexOf('已选 ') === -1 && all.indexOf('✓') === -1, '19.1 默认未开启选择模式时卡片内不渲染勾选标记', all);
}

/* ================= 26. 效率与像素仪表套件（搜索/快筛/排序/折叠/KPI/热力图/阈值/成本/键盘/看板） ================= */
{
  const b = boot(false);
  const reg = b.regs.find((r) => r.o.name === 'main');
  const injected = typeof reg.o.inject === 'function' ? reg.o.inject() : {};
  const listView = collect(reg.C({
    ...injected,
    useSessions: (sel) => sel(sessions),
    useWorkspaces: (sel) => sel(workspaces),
    initialView: 'sessions',
    initialSessionsLayout: 'list',
  }));
  check(listView.nodes.some((n) => n.props && n.props.className === 'ah-stats-strip'), '26.1 渲染顶部像素 KPI 仪表条');
  check(listView.nodes.some((n) => n.props && n.props.className === 'ah-search-input'), '26.2 渲染面板内搜索输入框');
  check(listView.texts.join('|').indexOf('需关注') !== -1, '26.3 渲染「需关注」状态快筛按钮');
  check(listView.texts.join('|').indexOf('排序') !== -1 && listView.texts.join('|').indexOf('Tokens') !== -1, '26.4 渲染排序切换按钮');
  check(listView.nodes.some((n) => n.props && n.props.className === 'ah-ctx-alert'), '26.5 上下文 ≥80% 会话渲染像素预警标');
  check(listView.nodes.some((n) => n.props && n.props.className === 'ah-section-head'), '26.6 列表模式渲染冷热时段虚线分段头');
  check(listView.texts.join('|').indexOf('热力图') !== -1, '26.7 渲染热力图开关按钮');
  check(listView.nodes.some((n) => n.props && n.props.className === 'ah-kbd-hint'), '26.8 渲染键盘流提示行');

  const boardView = collect(reg.C({
    ...injected,
    useSessions: (sel) => sel(sessions),
    useWorkspaces: (sel) => sel(workspaces),
    initialView: 'sessions',
    initialSessionsLayout: 'board',
  }));
  check(boardView.nodes.some((n) => n.props && n.props.className === 'ah-board-tools'), '26.9 看板模式渲染增强工具栏');
  const btText = boardView.texts.join('|');
  check(btText.indexOf('隐藏冷列') !== -1 && btText.indexOf('未分组置后') !== -1, '26.9 看板工具栏含隐藏冷列与未分组置后');

  const settingsComp = listView.components.find((x) => x.name === 'SettingsDialog');
  const settingsTree = settingsComp ? collect(settingsComp.type({ ...settingsComp.props, open: true })) : { texts: [] };
  const stText = settingsTree.texts.join('|');
  check(stText.indexOf('lody-acp-capabilities-') !== -1, '26.10 设置面板含自动会话折叠快捷预设按钮');
  check(stText.indexOf('紧凑') !== -1 && stText.indexOf('宽松') !== -1, '26.10 设置面板含热度时间窗口预设');
  check(stText.indexOf('启用估算费用显示') !== -1, '26.10 设置面板含费用估算开关');

  const cssAll = (b.env.styles[0] && b.env.styles[0].textContent) || '';
  check(
    cssAll.indexOf('.ah-stats-strip') !== -1
      && cssAll.indexOf('.ah-hm-cell') !== -1
      && cssAll.indexOf('.ah-search-input') !== -1
      && cssAll.indexOf('.ah-section-head') !== -1
      && cssAll.indexOf('.ah-noise-strip') !== -1
      && cssAll.indexOf('.ah-ctx-alert') !== -1
      && cssAll.indexOf('.ah-card--kbd-focus') !== -1,
    '26.11 CSS 包含全部新功能像素样式类',
  );
}

/* ================= 27. 连续性动画改造套件（10 项全量） ================= */
{
  const b = boot(false);
  const reg = b.regs.find((r) => r.o.name === 'main');
  const injected = typeof reg.o.inject === 'function' ? reg.o.inject() : {};
  const listView = collect(reg.C({
    ...injected,
    useSessions: (sel) => sel(sessions),
    useWorkspaces: (sel) => sel(workspaces),
    initialView: 'sessions',
    initialSessionsLayout: 'list',
  }));
  const raw = fs.readFileSync(path.join(__dirname, '..', 'client.js'), 'utf8');
  const cssAll = (b.env.styles[0] && b.env.styles[0].textContent) || '';

  // 1. 共享选中胶囊
  check(
    listView.nodes.some((n) => n.props && n.props.className === 'ah-active-pill'),
    '27.1 Segmented / FilterBar 渲染共享选中胶囊 .ah-active-pill',
  );
  // 2 & 3. FLIP data-flip-id + 运动引擎
  check(
    listView.nodes.some((n) => n.props && n.props['data-flip-id'] === 'run')
      && listView.nodes.some((n) => n.props && n.props['data-flip-id'] === 'hot'),
    '27.2 运行中与普通会话卡均带 data-flip-id（支持列表↔看板/筛选/排序 FLIP）',
  );
  check(
    raw.indexOf('function ahAnimateFlip(') !== -1 && raw.indexOf('function ahAnimateFromAnchor(') !== -1,
    '27.3 内置 FLIP 与锚点展开引擎（零外部依赖）',
  );
  // 4. 右键菜单共享高亮滑块与 25ms 错峰
  check(
    raw.indexOf('ah-menu-hover-pill') !== -1 && cssAll.indexOf('--ah-mi') !== -1 && cssAll.indexOf('25ms') !== -1,
    '27.4 右键菜单含共享高亮滑块与 25ms 错峰淡入',
  );
  // 5. 抽屉展开 + 热力格错峰 + 列表 translateY FLIP
  check(
    cssAll.indexOf('.ah-drawer-in') !== -1 && cssAll.indexOf('.ah-hm-cell') !== -1 && raw.indexOf('listPrevTopRef') !== -1,
    '27.5 摘要/热力图/批量抽屉含展开动画与列表 translateY FLIP（禁动画 height）',
  );
  // 6. 弹窗锚点展开与焦点归还
  check(
    raw.indexOf('captureDialogAnchor') !== -1 && raw.indexOf('restoreDialogFocus') !== -1,
    '27.6 对话框支持自触发元素展开与关闭后焦点归还',
  );
  // 8. 浮层与 toast 统一连续曲线
  check(
    cssAll.indexOf('cubic-bezier(.32,.72,0,1)') !== -1 && cssAll.indexOf('ah-pop-enter') !== -1 && cssAll.indexOf('ah-toast-smooth') !== -1,
    '27.8 浮层与 Toast 统一使用 cubic-bezier(.32,.72,0,1)',
  );
  // 9. 共享键盘焦点游标（绝对坐标插值，严禁动画到 0,0 导致跳回左上角）
  check(
    listView.nodes.some((n) => n.props && n.props.className === 'ah-kbd-cursor'),
    '27.9 列表容器内渲染共享键盘焦点游标 .ah-kbd-cursor',
  );
  check(
    raw.indexOf('placeKbdCursor') !== -1
      && raw.indexOf("ahAnimateFlip(cursor") === -1
      && raw.indexOf('inFlightRect = pill.__ahAnim') !== -1,
    '27.9 游标与选中胶囊全程使用绝对坐标 + 中途视觉接管（禁止回跳 0,0）',
  );
  // 10. 减弱动态保留 150ms 淡入淡出
  const v2Reduced = cssAll.slice(cssAll.lastIndexOf('prefers-reduced-motion'));
  check(
    v2Reduced.indexOf('150ms') !== -1 && v2Reduced.indexOf('transform:none!important') !== -1,
    '27.10 prefers-reduced-motion 移除位移与缩放并保留 150ms 纯透明度淡入淡出',
  );
}

/* ================= 25. 像素风 UI + Dither/ASCII 小鲸鱼背景 + 性能优化 ================= */
{
  const b = boot(false);
  const reg = b.regs.find((r) => r.o.name === 'main');
  const injected = typeof reg.o.inject === 'function' ? reg.o.inject() : {};
  const panel = collect(reg.C({ ...injected, ...panelProps }));
  const styleText = b.env.styles.map((s) => s.textContent).join('');

  // 性能修复：默认纯色底不挂载全视口 .ah-scrim 模糊层
  check(!panel.nodes.some((n) => n.props && n.props.className === 'ah-scrim'), '25.1 默认纯色底不渲染 .ah-scrim 全屏模糊层');

  // 参数化小鲸鱼背景：默认 dither 模式 + SVG crispEdges + 两帧摆尾
  const whaleBg = panel.nodes.find((n) => n.props && n.props.className === 'ah-whale-bg');
  check(Boolean(whaleBg) && whaleBg.props['data-whale-mode'] === 'dither', '25.2 默认活跃框内小鲸鱼背景为 dither 模式');
  const whaleSvgs = panel.nodes.filter((n) => n.type === 'svg' && n.props && n.props.shapeRendering === 'crispEdges');
  check(whaleSvgs.length >= 2, '25.2 小鲸鱼 dither 背景使用 crispEdges 像素 SVG', whaleSvgs.length);

  // SettingsDialog 支持 Dither / ASCII / 关闭切换 + 密度参数
  const sd = panel.components.find((x) => x.name === 'SettingsDialog');
  check(Boolean(sd), '25.3 面板含 SettingsDialog');
  if (sd) {
    const sdTree = collect(sd.type(Object.assign({}, sd.props, { open: true })));
    const sdText = sdTree.texts.join(' | ');
    check(sdText.indexOf('Dither 抖动') !== -1 && sdText.indexOf('ASCII 字符') !== -1 && sdText.indexOf('抖动密度') !== -1, '25.3 SettingsDialog 含小鲸鱼 Dither/ASCII/密度设置');
  }

  // 直接渲染 WhaleBgLayer 验证 ascii / off 模式
  const whaleComp = panel.components.find((x) => x.name === 'WhaleBgLayer');
  if (whaleComp) {
    const asciiTree = collect(whaleComp.type({ mode: 'ascii', density: 0.78, opacity: 0.25 }));
    check(asciiTree.nodes.some((n) => n.type === 'pre' && n.props && n.props.className === 'ah-whale-ascii'), '25.4 WhaleBgLayer(ascii) 渲染 <pre> 字符鲸鱼');
    const offTree = whaleComp.type({ mode: 'off', density: 0.78, opacity: 0.25 });
    check(offTree === null, '25.4 WhaleBgLayer(off) 不渲染背景');
  } else {
    check(false, '25.4 未找到 WhaleBgLayer');
  }

  // 像素风 CSS 覆写断言
  check(styleText.indexOf('steps(8,end)') !== -1 && styleText.indexOf('steps(2,end)') !== -1, '25.5 CSS 含像素风 steps() 阶梯动效');
  check(styleText.indexOf('repeating-linear-gradient(90deg,currentColor 0 6px,transparent 6px 8px)') !== -1, '25.5 热度条改为离散像素方块格');
  check(styleText.indexOf('.ah-whale-bg{') !== -1 && styleText.indexOf('.ah-whale-lane{') !== -1, '25.5 CSS 含小鲸鱼 GPU transform 游动动画');
  check(styleText.indexOf('.ah-whale-dir{') !== -1 && styleText.indexOf('.ah-whale-bob{') !== -1, '25.5 CSS 小鲸鱼分离 X 移动 / 朝向翻转 / Y 浮动三层 transform');
  check(styleText.indexOf('ah-whale-track 14s linear infinite') !== -1, '25.5 小鲸鱼横向游动为平滑 linear 轨迹');
  check(styleText.indexOf('.ah-meter-fill{display:block!important;') !== -1, '25.5 .ah-meter-fill 显式 display:block 确保百分比条渲染');
  check(styleText.indexOf('--dsw-alias-hovercard-bg:#fff!important;') !== -1 && styleText.indexOf('[data-ah-hovercard="1"]') !== -1 && styleText.indexOf('background-color:#fff!important;') !== -1, '25.5 会话悬浮窗按运行时标记与兼容选择器强制白底深字');
  check(raw.indexOf('data-ah-hovercard-bg') !== -1 && raw.indexOf('data-ah-hover-ink') !== -1, '25.5 SessionHoverHeat 运行时定位宿主 HoverCard 并修正浅色文字');
  check(styleText.indexOf('.ah-run-frame{') !== -1 && styleText.indexOf('.ah-run-px{') !== -1, '25.5 CSS 含像素活跃外框与角点');
  check(raw.indexOf('schedulePersistSeen()') !== -1, '25.6 点击会话采用异步延迟写入 localStorage');
}

/* ================= 20. 斜杠命令 /heat ================= */
{
  const b = boot(false);
  check(b.commandDefs.length === 1, '注册了 /heat 命令', b.commandDefs.length);
  const d = b.commandDefs[0] || {};
  check(d.name === 'heat', '命令名为 heat');
  check(d.ui && d.ui.kind === 'action', '命令是客户端 action');
  check(typeof d.available === 'function' && d.available() === true, '命令默认可用');
  if (d.ui && typeof d.ui.run === 'function') d.ui.run({});
  check(b.layoutCalls[b.layoutCalls.length - 1] === 'activity-heat', '执行命令进入面板', b.layoutCalls.join(','));
}

/* ================= 21. 右侧栏常驻面板 ================= */
{
  const b = boot(false);
  check(b.rightbarDefs.length === 1, '注册右侧栏 tab 类型', b.rightbarDefs.length);
  const def = b.rightbarDefs[0] || {};
  check(def.id === '@local/activity-heat/active', 'tab 类型 id 正确');
  check(def.kind === 'activity-heat.active', 'tab kind 正确');
  check(Array.isArray(def.guide) && def.guide.length === 1, 'tab 类型含引导入口');

  const bodyReg = b.regs.find((r) => r.o.name === 'sidebar.right.pane.tab');
  check(Boolean(bodyReg), '注册右侧栏正文 seat');
  check(bodyReg && bodyReg.o.key === '@local/activity-heat/active', '正文 seat key 与类型 id 一致');

  const inj = bodyReg && typeof bodyReg.o.inject === 'function' ? bodyReg.o.inject() : {};
  const view = collect(bodyReg.C({
    ...inj,
    useSessions: (sel) => sel(sessions),
    useWorkspaces: (sel) => sel(workspaces),
  }));
  check(view.texts.join(' ').indexOf('炽热会话') !== -1, '右侧栏列出最近活跃会话');
  const rowBtn = view.buttons.find((x) => String(x.props['aria-label'] || '').indexOf('炽热会话') !== -1);
  check(Boolean(rowBtn), '右侧栏行是按钮');
  if (rowBtn && typeof rowBtn.props.onClick === 'function') rowBtn.props.onClick();
  check(b.opened.indexOf('session:hot') !== -1, '右侧栏点击打开会话', b.opened.join(','));
}

/* ================= 22. 原生状态：running / completionUnread / idle / 子智能体叠加 ================= */
{
  const b = boot(false);
  const reg = b.regs.find((r) => r.o.name === 'main');
  const injected = typeof reg.o.inject === 'function' ? reg.o.inject() : {};
  const emptyWs = { archivedSessionIds: [], items: [] };
  const render = (sessionState, statuses) => collect(reg.C({
    ...injected,
    useSessions: (sel) => sel(sessionState),
    useWorkspaces: (sel) => sel(emptyWs),
    useSessionStatus: (sel) => sel(statuses),
  }));
  const base = (extra) => Object.assign({ id: 's', title: '会话', updatedAt: Date.now() - 3600000 }, extra);

  // running 来自 useSessionStatus（summary 里没有 running 字段）
  const runView = render(
    { ids: ['s'], byId: { s: base({}) }, projectionsBySession: {} },
    new Map([['s', { running: true, completionUnread: false }]]),
  );
  check(runView.texts.join(' ').indexOf('进行中') !== -1, '原生 running 驱动「进行中」');
  check(runView.components.some((x) => x.name === 'StatusTag' && x.props.items[0].state === 'ongoing'), '进行中用 StatusTag(ongoing)');

  // completionUnread 驱动「已完成」（即使 updatedAt 很旧）
  const doneView = render(
    { ids: ['s'], byId: { s: base({ updatedAt: Date.now() - 86400000 }) }, projectionsBySession: {} },
    new Map([['s', { running: false, completionUnread: true }]]),
  );
  check(doneView.texts.join(' ').indexOf('已完成') !== -1, '原生 completionUnread 驱动「已完成」');

  // 原生 completionUnread=false 覆盖本地水位兜底：不再显示「已完成」
  const notDoneView = render(
    { ids: ['s'], byId: { s: base({ updatedAt: Date.now() + 5000 }) }, projectionsBySession: {} },
    new Map([['s', { running: false, completionUnread: false }]]),
  );
  check(notDoneView.texts.join(' ').indexOf('已完成') === -1, 'completionUnread=false 时不显示「已完成」');

  // idle：卡片不画状态、也不出现「空闲」文字
  const idleView = render(
    { ids: ['s'], byId: { s: base({}) }, projectionsBySession: {} },
    new Map([['s', { running: false, completionUnread: false }]]),
  );
  check(idleView.components.filter((x) => x.name === 'StatusTag').length === 0, 'idle 卡片不画状态标签');
  check(idleView.texts.join(' ').indexOf('空闲') === -1, 'idle 不在卡片内显示「空闲」');

  // 子智能体叠加：父会话 running + 子会话 running
  const subView = render(
    {
      ids: ['p'],
      byId: { p: base({ id: 'p', title: '父会话' }), c: { id: 'c', title: '子', running: true } },
      projectionsBySession: { p: { values: { subagentCatalog: [{ id: 'c' }] } } },
    },
    new Map([
      ['p', { running: true, completionUnread: false }],
      ['c', { running: true, completionUnread: false }],
    ]),
  );
  check(subView.components.some((x) => x.name === 'SubagentTag'), '子智能体运行中作为叠加状态渲染');
  check(subView.texts.join(' ').indexOf('进行中') !== -1 && subView.texts.join(' ').indexOf('子智能体') !== -1, '主状态与子智能体状态并列');
}

/* ---------------- F4：侧栏入口「已完成未查看」计数角标 ---------------- */
{
  const b = boot(false);
  const plReg = b.regs.find((r) => r.o.name === 'sidebar.panellist');
  const unreadState = {
    ids: ['u1', 'u2'],
    byId: {
      u1: { id: 'u1', title: '完成1', updatedAt: NOW - 1000 },
      u2: { id: 'u2', title: '完成2', updatedAt: NOW - 2000 },
    },
    projectionsBySession: {},
  };
  const unreadWs = { archivedSessionIds: [], items: [] };
  const unreadStatus = new Map([
    ['u1', { running: false, completionUnread: true }],
    ['u2', { running: false, completionUnread: true }],
  ]);
  const tree = plReg.C({
    useSessions: (sel) => sel(unreadState),
    useWorkspaces: (sel) => sel(unreadWs),
    useSessionStatus: (sel) => sel(unreadStatus),
  });
  check(collect(tree).texts.join('').indexOf('2') !== -1, 'F4 侧栏入口显示未读计数 2');

  const cleanTree = plReg.C({
    useSessions: (sel) => sel(unreadState),
    useWorkspaces: (sel) => sel(unreadWs),
    useSessionStatus: (sel) => sel(new Map([
      ['u1', { running: false, completionUnread: false }],
      ['u2', { running: false, completionUnread: false }],
    ])),
  });
  check(collect(cleanTree).texts.join('').indexOf('2') === -1, 'F4 无未读时不显示角标');
}

/* ================= 23. portal 对话框 Esc / Enter 键盘 + 齿轮入口 + 设置字典（回归） ================= */
{
  const b = boot(false);
  const reg = b.regs.find((r) => r.o.name === 'main');
  const injected = typeof reg.o.inject === 'function' ? reg.o.inject() : {};

  /* 用 spies 直接驱动组件函数：onKeyDown 在组件内闭包捕获传入的 props，
     因此把 onCancel / onConfirm / onSave 换成计数 spy 后再取根节点 onKeyDown 最干净。 */
  function renderDialog(compProps, spies) {
    const node = collect(compProps.type(Object.assign({}, compProps.props, spies)));
    const root = node.nodes.find((n) => n.props && n.props.role === 'dialog');
    return { node, root };
  }
  function keyOf(key, extra) {
    let prevented = false;
    const ev = Object.assign({ key: key, preventDefault: function () { prevented = true; } }, extra || {});
    return { ev: ev, prevented: function () { return prevented; } };
  }

  /* ---- 23.1 SettingsDialog：根节点含 onKeyDown；Esc → onCancel；Enter 不整体提交 ---- */
  {
    let cancels = 0;
    let saves = 0;
    const sdComp = { type: null, props: null };
    // 从面板实际渲染里拿到 SettingsDialog 组件类型与默认 props
    const panel = collect(reg.C({ ...injected, ...panelProps }));
    const sd = panel.components.find((x) => x.name === 'SettingsDialog');
    check(Boolean(sd), '23.1 面板渲染出 SettingsDialog 组件');
    if (sd) {
      const openProps = Object.assign({}, sd.props, { open: true });
      const cmp = { type: sd.type, props: openProps };
      const spies = { onCancel: function () { cancels += 1; }, onSave: function () { saves += 1; } };
      const { root } = renderDialog(cmp, spies);
      check(Boolean(root), '23.1 SettingsDialog(open) 渲染出根节点');
      check(root && typeof root.props.onKeyDown === 'function', '23.1 SettingsDialog 根节点含 onKeyDown 函数');
      if (root && typeof root.props.onKeyDown === 'function') {
        const esc = keyOf('Escape');
        root.props.onKeyDown(esc.ev);
        check(cancels === 1, '23.1 SettingsDialog 按 Escape 调用 onCancel', cancels);
        check(esc.prevented(), '23.1 SettingsDialog Esc 调用 preventDefault');
        // 内部全是多行 textarea，Enter 不整体提交（canConfirm=false）
        const enter = keyOf('Enter');
        root.props.onKeyDown(enter.ev);
        check(saves === 0, '23.1 SettingsDialog 按 Enter 不整体提交（不调用 onSave）', saves);
        check(enter.prevented() === false, '23.1 SettingsDialog Enter 不拦截默认（不 preventDefault）');
      }
      // 静态属性断言：替身不支持 autoFocus 聚焦行为，只验 autoFocus 属性存在
      const saveBtn = renderDialog(cmp, spies).node.buttons.find((btn) => btn.props && btn.props['data-primary'] === 'true');
      check(Boolean(saveBtn) && saveBtn.props.autoFocus === true, '23.1 SettingsDialog 保存按钮带 autoFocus 属性（静态断言）');
    }
  }

  /* ---- 23.2 ConfirmArchive：Esc → onCancel；Enter(!pending) → onConfirm；pending 时不触发 ---- */
  {
    const ca = { type: null, props: null };
    const panel = collect(reg.C({ ...injected, ...panelProps }));
    const comp = panel.components.find((x) => x.name === 'ConfirmArchive');
    check(Boolean(comp), '23.2 面板渲染出 ConfirmArchive 组件');
    const baseProps = { open: true, stop: false, session: { id: 'x', title: '示例' }, activity: [] };
    if (comp) {
      /* 非 pending：Esc → onCancel，Enter → onConfirm */
      let cancels = 0;
      let confirms = 0;
      const cmp = {
        type: comp.type,
        props: Object.assign(baseProps, { pending: false, onCancel: function () { cancels += 1; }, onConfirm: function () { confirms += 1; } }),
      };
      const { root } = renderDialog(cmp, {});
      check(Boolean(root), '23.2 ConfirmArchive(open) 渲染出根节点');
      check(root && typeof root.props.onKeyDown === 'function', '23.2 ConfirmArchive 根节点含 onKeyDown 函数');
      if (root && typeof root.props.onKeyDown === 'function') {
        const esc = keyOf('Escape');
        root.props.onKeyDown(esc.ev);
        check(cancels === 1, '23.2 ConfirmArchive 按 Escape 调用 onCancel', cancels);
        check(esc.prevented(), '23.2 ConfirmArchive Esc 调用 preventDefault');
        const enter = keyOf('Enter');
        root.props.onKeyDown(enter.ev);
        check(confirms === 1, '23.2 ConfirmArchive 非 pending 按 Enter 调用 onConfirm', confirms);
        check(enter.prevented(), '23.2 ConfirmArchive 非 pending Enter 调用 preventDefault');
      }
      const confirmBtn = renderDialog(cmp, {}).node.buttons.find((btn) => btn.props && btn.props['data-primary'] === 'true');
      check(Boolean(confirmBtn) && confirmBtn.props.autoFocus === true, '23.2 ConfirmArchive 确认按钮带 autoFocus 属性（静态断言）');

      /* pending 时：Enter 不触发 onConfirm */
      let confirms2 = 0;
      const cmpP = {
        type: comp.type,
        props: Object.assign({}, baseProps, { pending: true, onCancel: function () {}, onConfirm: function () { confirms2 += 1; } }),
      };
      const rootP = renderDialog(cmpP, {}).root;
      check(Boolean(rootP) && typeof rootP.props.onKeyDown === 'function', '23.2 ConfirmArchive(pending) 根节点含 onKeyDown');
      if (rootP) rootP.props.onKeyDown(keyOf('Enter').ev);
      check(confirms2 === 0, '23.2 ConfirmArchive pending 时 Enter 不调用 onConfirm', confirms2);
      // pending 时确认按钮 disabled
      const pendBtn = renderDialog(cmpP, {}).node.buttons.find((btn) => btn.props && btn.props['data-primary'] === 'true');
      check(Boolean(pendBtn) && pendBtn.props.disabled === true, '23.2 ConfirmArchive pending 时确认按钮 disabled');
    }
  }

  /* ---- 23.3 设置入口：不再含 '⚙' 字符，渲染为内联 <svg> ---- */
  {
    const panel = collect(reg.C({ ...injected, ...panelProps }));
    check(panel.texts.join('').indexOf('⚙') === -1, "23.3 设置入口渲染文本不再含 '⚙' 字符");
    const gearBtn = panel.buttons.find((btn) => btn.props && btn.props['aria-label'] === '主题与设置');
    check(Boolean(gearBtn), '23.3 找到设置入口按钮（aria-label=主题与设置）');
    const gearChildren = gearBtn && Array.isArray(gearBtn.children) ? gearBtn.children : [];
    check(gearChildren.some((child) => child && child.type === 'svg'), '23.3 设置入口渲染为内联 <svg> 齿轮');
    check(
      gearBtn && String(gearBtn.props.className || '').indexOf('ah-settings-btn') !== -1,
      '23.3 设置入口按钮带 ah-settings-btn 类',
    );
  }

  /* ---- 23.4 SettingsDialog 渲染文本来自字典：中文抽查（无 locale 服务→退回内置中文） ---- */
  {
    const panel = collect(reg.C({ ...injected, ...panelProps }));
    const sd = panel.components.find((x) => x.name === 'SettingsDialog');
    if (sd) {
      const node = collect(sd.type(Object.assign({}, sd.props, { open: true })));
      const text = node.texts.join(' | ');
      check(text.indexOf('主题与设置') !== -1, '23.4 zh：settings.title 渲染为「主题与设置」');
      check(text.indexOf('跟随宿主') !== -1 && text.indexOf('像素暗夜') !== -1 && text.indexOf('复古终端') !== -1, '23.4 zh：显示多种预设主题');
      check(text.indexOf('启用外部背景') === -1 && text.indexOf('背景嵌入代码') === -1 && text.indexOf('中间层') === -1, '23.4 zh：已移除旧外部背景与中间层设置');
      check(text.indexOf('卡片间距') !== -1 && text.indexOf('卡片圆角') !== -1, '23.4 zh：settings.cardGap/cardRadius 渲染为中文');
      check(text.indexOf('恢复默认') !== -1, '23.4 zh：settings.restoreDefault 渲染为「恢复默认」');
    } else check(false, '23.4 zh：未找到 SettingsDialog');
  }

  /* ---- 23.5 SettingsDialog 渲染文本来自字典：英文抽查（绑定 en 的 locale 服务） ---- */
  {
    const registered = {};
    const localeService = {
      register(ns, dict) { registered[ns] = dict; return () => {}; },
      bind(ns) {
        return (key, params) => {
          const table = (registered[ns] && registered[ns].en) || {};
          const text = table[key] !== undefined ? table[key] : key;
          return params ? text.replace(/\{(\w+)\}/g, (m, n) => (n in params ? String(params[n]) : m)) : text;
        };
      },
    };
    const eb = boot(false, { locale: localeService });
    const ereg = eb.regs.find((r) => r.o.name === 'main');
    const einj = typeof ereg.o.inject === 'function' ? ereg.o.inject() : {};
    const epanel = collect(ereg.C({ ...einj, ...panelProps }));
    const esd = epanel.components.find((x) => x.name === 'SettingsDialog');
    if (esd) {
      const node = collect(esd.type(Object.assign({}, esd.props, { open: true })));
      const text = node.texts.join(' | ');
      check(text.indexOf('Theme & Settings') !== -1, '23.5 en：settings.title 渲染为英文');
      check(text.indexOf('Follow host') !== -1 && text.indexOf('Pixel Dark') !== -1, '23.5 en：显示英文预设主题');
      check(text.indexOf('Card gap') !== -1 && text.indexOf('Card radius') !== -1, '23.5 en：settings.cardGap/cardRadius 渲染为英文');
      check(text.indexOf('Restore defaults') !== -1, '23.5 en：settings.restoreDefault 渲染为英文');
    } else check(false, '23.5 en：未找到 SettingsDialog');
  }
}

/* ================= 24. 会话看板模式（工作区分列、排序、紧凑卡、未分组正常排序） ================= */
{
  const b = boot(false);
  const reg = b.regs.find((r) => r.o.name === 'main');
  const injected = typeof reg.o.inject === 'function' ? reg.o.inject() : {};

  // 1) 默认会话视图：列表模式，带「列表 / 看板」切换按钮（线性 SVG）
  const listView = collect(reg.C({ ...injected, ...panelProps }));
  const layoutGroup = listView.nodes.find((n) => n.props && n.props.role === 'group' && n.props['aria-label'] === '会话呈现方式');
  check(Boolean(layoutGroup), '24.1 列表视图含「会话呈现方式」切换组');
  check(listView.texts.join(' ').indexOf('看板') !== -1 && listView.texts.join(' ').indexOf('列表') !== -1, '24.1 切换组显示「列表」「看板」');
  check(!listView.nodes.some((n) => n.props && n.props.className === 'ah-board'), '24.1 默认列表模式不渲染 .ah-board');
  check(listView.components.some((x) => x.name === 'SessionCard'), '24.1 默认列表模式渲染 SessionCard');
  const layoutIcons = listView.components.filter((x) => x.name === 'LayoutIcon');
  check(layoutIcons.length === 2, '24.1 切换组含 2 个线性 SVG LayoutIcon', layoutIcons.length);

  // 2) 看板模式：自定义数据验证「运行中置顶 + 未分组正常参与 max(at) 排序 + 列内热度降序」
  const b2 = boot(false);
  const reg2 = b2.regs.find((r) => r.o.name === 'main');
  const inj2 = typeof reg2.o.inject === 'function' ? reg2.o.inject() : {};
  const boardSessions = {
    ids: ['sRun', 'sOldA', 'sMidA', 'sUngroupNew', 'sB1', 'sB2'],
    byId: {
      sRun: { id: 'sRun', title: '跑着的任务', updatedAt: NOW - 40 * 60000, running: true },
      sOldA: { id: 'sOldA', title: 'A较旧', updatedAt: NOW - 3 * 3600000 },
      sMidA: { id: 'sMidA', title: 'A较新', updatedAt: NOW - 20 * 60000 },
      sUngroupNew: { id: 'sUngroupNew', title: '未分组最新', updatedAt: NOW - 3 * 60000 },
      sB1: { id: 'sB1', title: 'B旧', updatedAt: NOW - 6 * 3600000 },
      sB2: { id: 'sB2', title: 'B新', updatedAt: NOW - 15 * 60000 },
    },
    projectionsBySession: {},
  };
  const boardWorkspaces = {
    archivedSessionIds: [],
    items: [
      { workspaceId: 'wa', path: 'D:/p/alpha', title: 'alpha', sessionIds: ['sRun', 'sOldA', 'sMidA'] },
      { workspaceId: 'wb', path: 'D:/p/beta', title: 'beta', sessionIds: ['sB1', 'sB2'] },
    ],
  };
  const boardView = collect(reg2.C({
    ...inj2,
    useSessions: (sel) => sel(boardSessions),
    useWorkspaces: (sel) => sel(boardWorkspaces),
    initialView: 'sessions',
    initialSessionsLayout: 'board',
    initialSelectMode: true,
  }));
  check(boardView.nodes.some((n) => n.props && n.props.className === 'ah-board'), '24.2 看板模式渲染 .ah-board 容器');
  check(!boardView.components.some((x) => x.name === 'SessionCard'), '24.2 看板模式不渲染列表 SessionCard');
  check(!boardView.nodes.some((n) => n.props && String(n.props.className || '').indexOf('ah-ws-tag') !== -1), '24.2 看板紧凑卡不含 ah-ws-tag 左栏');
  check(!boardView.buttons.some((btn) => btn.props && String(btn.props.className || '').indexOf('ah-select-toggle') !== -1), '24.2 看板模式隐藏批量「选择」按钮');
  check(!boardView.nodes.some((n) => n.props && n.props.className === 'ah-batch'), '24.2 看板模式不渲染批量操作条');

  const cols = boardView.components.filter((x) => x.name === 'BoardColumn');
  const colKeys = cols.map((c) => c.props.column.key);
  check(
    colKeys.join(',') === 'wa,\u0000ungrouped,wb',
    '24.3 看板列排序：含运行中工作区 wa 置顶，其次按 max(at)（未分组插在 wb 前）',
    JSON.stringify(colKeys),
  );
  const waIds = cols[0].props.column.sessions.map((s) => s.id);
  check(waIds.join(',') === 'sRun,sMidA,sOldA', '24.4 alpha 列内排序：运行中置顶 → 较新 → 较旧', JSON.stringify(waIds));
  const wbIds = cols[2].props.column.sessions.map((s) => s.id);
  check(wbIds.join(',') === 'sB2,sB1', '24.4 beta 列内排序：热度/时间降序', JSON.stringify(wbIds));

  // 运行中卡片仍套 RunningFrame；状态胶囊固定 pill:true
  check(boardView.components.some((x) => x.name === 'RunningFrame'), '24.5 看板进行中会话仍套 RunningFrame');
  const boardStatusTags = boardView.components.filter((x) => x.name === 'StatusTag');
  check(boardStatusTags.length > 0 && boardStatusTags.every((t) => t.props.pill === true), '24.5 看板会话状态固定为标题行胶囊（pill:true）');

  // 列头可打开与未分组禁用
  const openHead = boardView.buttons.find((btn) => btn.props && btn.props.className === 'ah-board-col-head' && btn.props['data-openable'] === 'true');
  check(Boolean(openHead), '24.6 工作区列头为可点击按钮（data-openable=true）');
  if (openHead) openHead.props.onClick();
  check(b2.opened.indexOf('workspace:wa') !== -1, '24.6 点击工作区列头调用 uiWorkspace.openWorkspace', JSON.stringify(b2.opened));
  const ungroupedHead = boardView.nodes.find((n) => n.props && n.props.className === 'ah-board-col-head' && n.props['data-openable'] === 'false');
  check(Boolean(ungroupedHead), '24.6 未分组列头不可点击（data-openable=false）');
  check(Boolean(cols[0].props.menuItems && cols[0].props.menuItems.length > 0), '24.6 工作区列头挂载右键菜单');
  check(cols[1].props.menuItems === null, '24.6 未分组列头不挂载右键菜单');
  const ungroupedBoardIcons = boardView.components.filter((x) => x.name === 'UngroupedPixelIcon');
  check(ungroupedBoardIcons.length === 1, '24.6 未分组看板列头使用像素风未分组图标', ungroupedBoardIcons.length);

  // 列表模式下未分组会话左栏填充「未分组」文案与像素图标
  const ungroupedListView = collect(reg.C({
    ...injected,
    useSessions: (sel) => sel(boardSessions),
    useWorkspaces: (sel) => sel(boardWorkspaces),
    useSessionStatus: () => null,
    initialView: 'sessions',
    initialSessionsLayout: 'list',
  }));
  const emptyWsRail = ungroupedListView.nodes.find(
    (n) => n.props && String(n.props.className || '').indexOf('ah-ws-tag--empty') !== -1,
  );
  check(Boolean(emptyWsRail), '24.6 列表模式下未分组会话保留 ah-ws-tag--empty 左栏');
  check(
    Boolean(emptyWsRail && emptyWsRail.props.title === '未分组会话'),
    '24.6 未分组左栏悬停 title 为「未分组会话」',
    emptyWsRail && emptyWsRail.props.title,
  );
  check(
    ungroupedListView.components.some((x) => x.name === 'UngroupedPixelIcon'),
    '24.6 未分组左栏渲染 UngroupedPixelIcon 像素图标',
  );
  const emptyWsText = emptyWsRail ? collect(emptyWsRail).texts.join('') : '';
  check(
    emptyWsText.indexOf('未分组') !== -1,
    '24.6 未分组左栏显示「未分组」文案',
    emptyWsText,
  );

  // 卡片点击打开会话
  const boardCards = boardView.components.filter((x) => x.name === 'BoardSessionCard');
  check(boardCards.length === 6, '24.7 看板渲染全部 6 张紧凑会话卡', boardCards.length);
  boardCards[0].props.onClick();
  check(b2.opened.indexOf('session:sRun') !== -1, '24.7 点击看板会话卡调用 openSession', JSON.stringify(b2.opened));

  // 英文 locale 抽查
  const registered = {};
  const localeService = {
    register(ns, dict) { registered[ns] = dict; return () => {}; },
    bind(ns) {
      return (key, params) => {
        const table = (registered[ns] && registered[ns].en) || {};
        const text = table[key] !== undefined ? table[key] : key;
        return params ? text.replace(/\{(\w+)\}/g, (m, n) => (n in params ? String(params[n]) : m)) : text;
      };
    },
  };
  const eb = boot(false, { locale: localeService });
  const ereg = eb.regs.find((r) => r.o.name === 'main');
  const einj = typeof ereg.o.inject === 'function' ? ereg.o.inject() : {};
  const eBoard = collect(ereg.C({
    ...einj,
    useSessions: (sel) => sel(boardSessions),
    useWorkspaces: (sel) => sel(boardWorkspaces),
    initialView: 'sessions',
    initialSessionsLayout: 'board',
  }));
  const eText = eBoard.texts.join(' | ');
  check(eText.indexOf('List') !== -1 && eText.indexOf('Board') !== -1 && eText.indexOf('Latest ') !== -1, '24.8 en：看板切换与最新时间文案走英文');

  // CSS 静态断言：看板横向滚动与列宽规则存在
  const styleText = b.env.styles.map((s) => s.textContent).join('');
  check(styleText.indexOf('.ah-board{') !== -1 && styleText.indexOf('overflow-x:auto') !== -1, '24.9 CSS 包含 .ah-board 横向滚动规则');
  check(styleText.indexOf('.ah-board-col{') !== -1 && styleText.indexOf('min-width:280px') !== -1, '24.9 CSS 包含 .ah-board-col 列宽规则');
  check(styleText.indexOf('.ah-board::-webkit-scrollbar{display:none') !== -1, '24.9 看板隐藏笨重底部横向滑块');
  check(boardView.components.some((x) => x.name === 'BoardStrip'), '24.10 看板渲染 BoardStrip 导航容器');
  check(boardView.nodes.some((n) => n.props && n.props.className === 'ah-board-nav'), '24.10 看板渲染顶部工作区跳转索引条');
  const navChips = boardView.buttons.filter((btn) => btn.props && btn.props.className === 'ah-board-nav-chip');
  check(navChips.length === 3, '24.10 索引条渲染 3 个工作区跳转 chip', navChips.length);
  const navArrows = boardView.buttons.filter((btn) => btn.props && btn.props.className === 'ah-board-nav-btn');
  check(navArrows.length === 2, '24.10 索引条渲染 ‹ / › 翻列按钮', navArrows.length);
  check(styleText.indexOf('.ah-board-fade--left') !== -1 && styleText.indexOf('.ah-board-fade--right') !== -1, '24.10 CSS 含左右边缘渐隐提示');
}

console.log(failed === 0 ? '\nHARNESS PASSED' : '\nHARNESS FAILED (' + failed + ')');
process.exitCode = failed === 0 ? 0 : 1;
