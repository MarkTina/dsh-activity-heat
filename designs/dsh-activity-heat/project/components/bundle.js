/*! DSH Activity Heat — design system bundle (classic script, no deps) */
(function () {
  'use strict';

  var HEAT_TONES = ['cold', 'stale', 'recent', 'active', 'warm', 'hot'];
  var HEAT_ALPHA = [0, 0.28, 0.4, 0.56, 0.76, 1];
  var LEVELS = [
    { max: 10 * 60 * 1000, level: 5 },
    { max: 60 * 60 * 1000, level: 4 },
    { max: 6 * 60 * 60 * 1000, level: 3 },
    { max: 24 * 60 * 60 * 1000, level: 2 },
    { max: 7 * 24 * 60 * 60 * 1000, level: 1 }
  ];
  var LEVEL_LABEL = {
    cold: '冷却', stale: '陈旧', recent: '近期', active: '活跃', warm: '温热', hot: '炽热'
  };

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

  /** 距上次活动毫秒 → 热度档 0..5（与插件 LEVELS 同口径）。 */
  function heatLevel(ms) {
    if (ms == null || isNaN(ms)) return 0;
    for (var i = 0; i < LEVELS.length; i++) { if (ms <= LEVELS[i].max) return LEVELS[i].level; }
    return 0;
  }
  function heatToneOf(level) { return HEAT_TONES[clamp(level || 0, 0, 5)]; }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function fmtNum(n) {
    if (n == null || isNaN(n)) return '—';
    return Math.round(Number(n)).toLocaleString('en-US');
  }

  function fmtRelative(ms) {
    if (ms == null || isNaN(ms)) return '—';
    var m = Math.floor(ms / 60000);
    if (m < 1) return '刚刚';
    if (m < 60) return m + ' 分钟前';
    var h = Math.floor(m / 60);
    if (h < 24) return h + ' 小时前';
    var d = Math.floor(h / 24);
    if (d < 7) return d + ' 天前';
    return Math.floor(d / 7) + ' 周前';
  }

  var STATUS = {
    running: { kind: 'running', label: '进行中' },
    approval: { kind: 'waiting', label: '等待审批' },
    plan: { kind: 'waiting', label: '计划待审' },
    question: { kind: 'waiting', label: '等待回答' },
    done: { kind: 'done', label: '已完成' },
    idle: { kind: 'idle', label: '空闲' }
  };

  /* ---------------- 组件（返回 HTML 字符串） ---------------- */

  function HeatDot(o) {
    o = o || {};
    var level = clamp(o.level || 0, 0, 5);
    var tone = heatToneOf(level);
    var cls = 'dsah-dot dsah-tone-' + tone + (level >= 4 ? ' dsah-dot--solid' : ' dsah-dot--hollow') + (o.pulse ? ' dsah-dot--pulse' : '');
    return '<span class="' + cls + '" role="img" aria-label="热度 ' + esc(LEVEL_LABEL[tone]) + '"></span>';
  }

  function StatusDot(o) {
    o = o || {};
    var st = STATUS[o.status] || STATUS.idle;
    var text = o.label != null ? o.label : st.label;
    var sub = o.sub ? '<span class="dsah-status-sub">' + esc(o.sub) + '</span>' : '';
    return '<span class="dsah-status dsah-status--' + st.kind + '" role="status">'
      + '<span class="dsah-status-dot" aria-hidden="true"></span>'
      + '<span class="dsah-status-text">' + esc(text) + '</span>' + sub + '</span>';
  }

  function HeatMeter(o) {
    o = o || {};
    var level = clamp(o.level || 0, 0, 5);
    var tone = heatToneOf(level);
    var pct = clamp(o.pct != null ? o.pct : (level / 5 * 100), 0, 100);
    if (level === 0) pct = 6; /* 冷却档也保留一点可见长度 */
    var vertical = !!o.vertical;
    var cls = 'dsah-meter dsah-tone-' + tone + (level >= 4 ? ' dsah-meter--hot' : '') + (vertical ? ' dsah-meter--v' : '');
    var style = vertical ? ('height:' + pct + '%') : ('width:' + pct + '%');
    var track = vertical
      ? '<span class="dsah-meter-fill" style="height:' + pct + '%"><span class="dsah-water-head"></span></span>'
      : '<span class="dsah-meter-fill" style="width:' + pct + '%"><span class="dsah-water-head"></span></span>';
    return '<span class="' + cls + '" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.round(pct) + '" aria-label="热度 ' + esc(LEVEL_LABEL[tone]) + '">'
      + track + '</span>';
  }

  function MetricStat(o) {
    o = o || {};
    var unit = o.unit ? '<span class="dsah-stat-unit">' + esc(o.unit) + '</span>' : '';
    var warn = o.tone === 'warn' ? ' dsah-stat--warn' : (o.tone === 'error' ? ' dsah-stat--error' : '');
    var small = o.small ? ' dsah-stat--sm' : '';
    return '<span class="dsah-stat' + small + warn + '">'
      + '<span class="dsah-stat-value">' + esc(o.value) + unit + '</span>'
      + (o.label ? '<span class="dsah-stat-label">' + esc(o.label) + '</span>' : '')
      + '</span>';
  }

  function Badge(o) {
    o = o || {};
    var tone = o.tone === 'count' ? 'dsah-badge--count' : (o.tone === 'neutral' ? 'dsah-badge--neutral' : 'dsah-badge--brand');
    return '<span class="dsah-badge ' + tone + '">' + esc(o.text) + '</span>';
  }

  function SegmentedControl(o) {
    o = o || {};
    var items = o.items || [];
    var active = o.value;
    var btns = items.map(function (it) {
      var v = typeof it === 'string' ? it : it.value;
      var label = typeof it === 'string' ? it : it.label;
      var on = v === active;
      return '<button type="button" class="dsah-seg' + (on ? '" data-active="true' : '" data-active="false') + '" role="tab" aria-selected="' + on + '">' + esc(label) + '</button>';
    }).join('');
    return '<div class="dsah-seg-group" role="tablist">' + btns + '</div>';
  }

  function FilterChip(o) {
    o = o || {};
    var on = !!o.active;
    var count = o.count != null ? '<span class="dsah-chip-count">' + esc(o.count) + '</span>' : '';
    var tone = o.tone ? ' dsah-tone-' + esc(o.tone) : '';
    return '<button type="button" class="dsah-tab' + (on ? ' dsah-tab--on' : '') + tone + '" data-active="' + on + '" aria-pressed="' + on + '">'
      + (o.dot ? '<span class="dsah-tab-dot"></span>' : '')
      + '<span class="dsah-tab-label">' + esc(o.label) + '</span>' + count + '</button>';
  }

  function Tooltip(o) {
    o = o || {};
    return '<div class="dsah-popover" role="tooltip">' + (o.html || esc(o.text || '')) + '</div>';
  }

  function miniBar(pct, tone) {
    var w = clamp(Number(pct) || 0, 0, 100);
    var cls = 'dsah-mini-fill' + (tone === 'error' ? ' dsah-mini-fill--error' : (tone === 'warn' ? ' dsah-mini-fill--warn' : ''));
    return '<span class="dsah-mini-bar" aria-hidden="true"><span class="' + cls + '" style="width:' + w + '%"></span></span>';
  }

  function compactTok(n) {
    if (n == null || isNaN(n)) return '—';
    var v = Number(n);
    if (v >= 1000000) return (v / 1000000).toFixed(1).replace(/\.0$/, '') + 'M tok';
    if (v >= 1000) return Math.round(v / 1000) + 'k tok';
    return v + ' tok';
  }

  function renderMetaRow(o) {
    var gA = [];
    if (o.cache != null) {
      gA.push('<span class="dsah-meta-chip">缓存命中 ' + esc(o.cache) + '%' + miniBar(o.cache, '') + '</span>');
    }
    if (o.context != null) {
      var cTone = o.context >= 85 ? 'error' : (o.context >= 60 ? 'warn' : '');
      gA.push('<span class="dsah-meta-chip">上下文 ' + esc(o.context) + '%' + miniBar(o.context, cTone) + '</span>');
    }
    var gB = [];
    if (o.count != null) gB.push('<span class="dsah-meta-chip">' + esc(o.count) + ' 个会话</span>');
    if (o.rounds != null) gB.push('<span class="dsah-meta-chip">' + esc(fmtNum(o.rounds)) + ' 轮</span>');
    if (o.steps != null) gB.push('<span class="dsah-meta-chip">' + esc(fmtNum(o.steps)) + ' 步</span>');
    if (o.tokens != null) gB.push('<span class="dsah-meta-chip">' + esc(typeof o.tokens === 'number' ? compactTok(o.tokens) : o.tokens) + '</span>');
    var gC = [];
    if (o.duration) gC.push('<span class="dsah-meta-chip">' + esc(o.duration) + '</span>');

    var groups = [gA, gB, gC].filter(function (g) { return g.length > 0; });
    if (!groups.length) return '';
    return '<div class="dsah-meta-row">' + groups.map(function (g) {
      return g.join('<span class="dsah-meta-sep">·</span>');
    }).join('<span class="dsah-meta-div" aria-hidden="true"></span>') + '</div>';
  }

  function SessionCard(o) {
    o = o || {};
    var level = clamp(o.level || 0, 0, 5);
    var tone = heatToneOf(level);
    var status = o.status || 'idle';
    var running = status === 'running';
    var statusNode = status !== 'idle'
      ? '<div class="dsah-card-status">'
        + StatusDot({ status: status })
        + (o.subagent ? '<span class="dsah-status-sub">' + esc(o.subagent) + '</span>' : '')
        + '</div>'
      : '';
    var ws = '<div class="dsah-ws-rail">'
      + (o.workspace ? '<div class="dsah-ws-rail-top">'
        + '<span class="dsah-ws-icon" aria-hidden="true">'
        + '<svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M2 4.6c0-.8.6-1.4 1.4-1.4h2.7l1.3 1.6h4.2c.8 0 1.4.6 1.4 1.4v4.4c0 .8-.6 1.4-1.4 1.4H3.4C2.6 11.9 2 11.3 2 10.5z"/></svg></span>'
        + '<span class="dsah-ws-name">' + esc(o.workspace) + '</span></div>' : '')
      + statusNode
      + '</div>';
    var promptSub = o.prompt ? '<div class="dsah-card-sub">' + esc(o.prompt) + '</div>' : '';
    var metaHtml = renderMetaRow({
      cache: o.cache != null ? o.cache : (o.rounds != null ? 78 : null),
      context: o.context,
      rounds: o.rounds,
      steps: o.steps,
      tokens: o.tokens,
      duration: o.duration
    });
    var heat = '<div class="dsah-card-side-top">' + HeatMeter({ level: level }) + '<span class="dsah-meter-label">' + esc(LEVEL_LABEL[tone]) + '</span></div>';
    var time = '<span class="dsah-card-time">' + esc(o.time || '') + '</span>';
    var ring = running ? '<span class="dsah-running-ring" aria-hidden="true"></span>' : '';
    return '<article class="dsah-card dsah-card--session' + (running ? ' dsah-card--running' : '') + ' dsah-tone-' + tone + '">'
      + ring
      + ws
      + '<div class="dsah-card-main">'
      + '<div class="dsah-card-head">' + (o.badge ? Badge({ text: o.badge }) : '') + '<span class="dsah-card-title">' + esc(o.title || '') + '</span></div>'
      + promptSub
      + metaHtml
      + '</div>'
      + '<div class="dsah-card-side">' + heat + time + '</div>'
      + '</article>';
  }

  function WorkspaceCard(o) {
    o = o || {};
    var level = clamp(o.level || 0, 0, 5);
    var tone = heatToneOf(level);
    var running = o.running === true || o.status === 'running';
    var ring = running ? '<span class="dsah-running-ring" aria-hidden="true"></span>' : '';
    var metaHtml = renderMetaRow({
      cache: o.cache != null ? o.cache : 78,
      context: o.context,
      count: o.count,
      rounds: o.rounds,
      steps: o.steps,
      tokens: o.tokens,
      duration: o.duration
    });
    var rankBadge = o.rank != null ? '<span class="dsah-rank-badge">#' + esc(o.rank) + '</span>' : '';
    var heatRow = '<div class="dsah-card-side-top">'
      + HeatMeter({ level: level })
      + '<span class="dsah-meter-label">' + esc(LEVEL_LABEL[tone]) + '</span>'
      + rankBadge
      + '</div>';
    var time = '<span class="dsah-card-time">' + esc(o.time || '刚刚') + '</span>';
    return '<article class="dsah-card dsah-card--ws' + (running ? ' dsah-card--running' : '') + ' dsah-tone-' + tone + '">'
      + ring
      + '<div class="dsah-card-main">'
      + '<div class="dsah-card-head">'
      + (running ? StatusDot({ status: 'running' }) : '')
      + '<span class="dsah-card-title dsah-card-title--ws">' + esc(o.title || '') + '</span>'
      + '</div>'
      + metaHtml
      + '</div>'
      + '<div class="dsah-card-side">' + heatRow + time + '</div>'
      + '</article>';
  }

  window.DSHActivityHeat = {
    version: '1.0.0',
    constants: { HEAT_TONES: HEAT_TONES, HEAT_ALPHA: HEAT_ALPHA, LEVEL_LABEL: LEVEL_LABEL },
    helpers: { heatLevel: heatLevel, heatToneOf: heatToneOf, fmtNum: fmtNum, fmtRelative: fmtRelative },
    components: {
      HeatDot: HeatDot, StatusDot: StatusDot, HeatMeter: HeatMeter, MetricStat: MetricStat,
      Badge: Badge, SegmentedControl: SegmentedControl, FilterChip: FilterChip, Tooltip: Tooltip,
      SessionCard: SessionCard, WorkspaceCard: WorkspaceCard
    }
  };
})();
