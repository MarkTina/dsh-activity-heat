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

  function SessionCard(o) {
    o = o || {};
    var level = clamp(o.level || 0, 0, 5);
    var tone = heatToneOf(level);
    var status = o.status || 'idle';
    var ws = o.workspace ? '<div class="dsah-ws-rail">'
      + '<span class="dsah-ws-icon" aria-hidden="true">'
      + '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M1.5 4.2a1 1 0 0 1 1-1h3l1.2 1.4h6.8a1 1 0 0 1 1 1v6.2a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z"/></svg></span>'
      + '<span class="dsah-ws-name">' + esc(o.workspace) + '</span></div>' : '';
    var statusRow = '<div class="dsah-card-status">' + StatusDot({ status: status, sub: o.subagent }) + '</div>';
    var heat = HeatMeter({ level: level });
    var time = '<span class="dsah-card-time">' + esc(o.time || '') + '</span>';
    /* 宽屏增密：main 右侧一组轻量指标，把中间横向空白填成可读数据（窄屏由 CSS 隐藏） */
    var metricsHtml = '';
    if (o.rounds != null || o.tokens != null || o.context != null) {
      metricsHtml = '<div class="dsah-card-metrics">'
        + MetricStat({ value: fmtNum(o.rounds), label: '轮次', small: true })
        + MetricStat({ value: fmtNum(o.tokens), label: 'tokens', small: true })
        + MetricStat({ value: (o.context || 0) + '%', label: '上下文', small: true,
            tone: o.context >= 85 ? 'error' : (o.context >= 60 ? 'warn' : '') })
        + '</div>';
    }
    return '<article class="dsah-card dsah-card--session dsah-tone-' + tone + '">'
      + ws
      + '<div class="dsah-card-main">'
      + '<div class="dsah-card-head"><span class="dsah-card-title">' + esc(o.title || '') + '</span>'
      + (o.badge ? Badge({ text: o.badge }) : '') + '</div>'
      + '<div class="dsah-card-lower">' + statusRow + metricsHtml + '</div>'
      + '</div>'
      + '<div class="dsah-card-side">' + heat + time + '</div>'
      + '</article>';
  }

  function WorkspaceCard(o) {
    o = o || {};
    var level = clamp(o.level || 0, 0, 5);
    var tone = heatToneOf(level);
    return '<article class="dsah-card dsah-card--ws dsah-tone-' + tone + '">'
      + '<div class="dsah-card-head"><span class="dsah-card-title dsah-card-title--ws">' + esc(o.title || '') + '</span>'
      + (o.count != null ? Badge({ text: o.count + ' 会话', tone: 'neutral' }) : '') + '</div>'
      + '<div class="dsah-ws-metrics">'
      + MetricStat({ value: fmtNum(o.rounds), label: '轮次', small: true })
      + MetricStat({ value: fmtNum(o.tokens), label: 'tokens', small: true })
      + MetricStat({ value: (o.context || 0) + '%', label: '上下文', small: true, tone: o.context >= 85 ? 'error' : (o.context >= 60 ? 'warn' : '') })
      + '</div>'
      + '<div class="dsah-card-side dsah-card-side--row">' + HeatMeter({ level: level }) + '</div>'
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
