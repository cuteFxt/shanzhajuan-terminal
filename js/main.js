'use strict';
/* ============================================================
   应用框架：导航 / 顶栏 / 指数条 / 市场温度 / 路由
   ============================================================ */

const SZJ = window.SZJ = window.SZJ || { token: 0, views: {}, currentView: 'home' };

const ICONS = {
  home: '<svg viewBox="0 0 24 24" fill="none"><path d="M3.5 10.8L12 4l8.5 6.8V19a1.5 1.5 0 0 1-1.5 1.5h-4.5v-5.5H9.5V20.5H5A1.5 1.5 0 0 1 3.5 19z" stroke="currentColor" stroke-width="1.5"/></svg>',
  market: '<svg viewBox="0 0 24 24" fill="none"><path d="M3.5 17l4.5-5.5 3.5 3 5-6.5 4 4.5" stroke="currentColor" stroke-width="1.5"/><path d="M3.5 20h17" stroke="currentColor" stroke-width="1.2" opacity=".5"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 3.8l2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8z" stroke="currentColor" stroke-width="1.4"/></svg>',
  positions: '<svg viewBox="0 0 24 24" fill="none"><rect x="3.5" y="7" width="17" height="12" rx="2.2" stroke="currentColor" stroke-width="1.5"/><path d="M8 7V5.5A1.5 1.5 0 0 1 9.5 4h5A1.5 1.5 0 0 1 16 5.5V7M3.5 11.5h17" stroke="currentColor" stroke-width="1.2" opacity=".7"/><path d="M9 14.5h6" stroke="currentColor" stroke-width="1.2" opacity=".78"/></svg>',
  grid: '<svg viewBox="0 0 24 24" fill="none"><rect x="3.5" y="3.5" width="7" height="7" rx="1.2" stroke="currentColor" stroke-width="1.3"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.2" stroke="currentColor" stroke-width="1.3"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.2" stroke="currentColor" stroke-width="1.3"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.2" stroke="currentColor" stroke-width="1.3"/></svg>',
  rotate: '<svg viewBox="0 0 24 24" fill="none"><path d="M19.5 12a7.5 7.5 0 1 1-2.5-5.6" stroke="currentColor" stroke-width="1.5"/><path d="M19.6 4v4.6h-4.6" stroke="currentColor" stroke-width="1.5"/><path d="M4.5 12a7.5 7.5 0 0 0 2.5 5.6" stroke="currentColor" stroke-width="1.2" opacity=".45"/></svg>',
  wallet: '<svg viewBox="0 0 24 24" fill="none"><rect x="3" y="6" width="18" height="13" rx="2.5" stroke="currentColor" stroke-width="1.5"/><path d="M3 10h18" stroke="currentColor" stroke-width="1.2"/><circle cx="16.5" cy="14.5" r="1.6" fill="currentColor"/></svg>',
  filter: '<svg viewBox="0 0 24 24" fill="none"><path d="M3.5 5h17l-6.5 7.5V19l-4 2v-8.5z" stroke="currentColor" stroke-width="1.5"/></svg>',
  doc: '<svg viewBox="0 0 24 24" fill="none"><path d="M6 3.5h8l4 4V20a.8.8 0 0 1-.8.8H6a.8.8 0 0 1-.8-.8V4.3A.8.8 0 0 1 6 3.5z" stroke="currentColor" stroke-width="1.4"/><path d="M13.5 3.8V8h4.3M8 12h8M8 15.5h8" stroke="currentColor" stroke-width="1.1" opacity=".7"/></svg>',
  flask: '<svg viewBox="0 0 24 24" fill="none"><path d="M9 3.5h6M10 3.5v5L5.5 18a2 2 0 0 0 1.8 2.8h9.4A2 2 0 0 0 18.5 18L14 8.5v-5" stroke="currentColor" stroke-width="1.4"/><path d="M8 15h8" stroke="currentColor" stroke-width="1.2" opacity=".7"/></svg>',
  layers: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 3.5l8.5 4.8-8.5 4.8L3.5 8.3z" stroke="currentColor" stroke-width="1.4"/><path d="M4.5 12.5L12 16.7l7.5-4.2M4.5 16.5L12 20.7l7.5-4.2" stroke="currentColor" stroke-width="1.2" opacity=".7"/></svg>',
  news: '<svg viewBox="0 0 24 24" fill="none"><rect x="3.5" y="5" width="17" height="14" rx="1.5" stroke="currentColor" stroke-width="1.4"/><path d="M6.5 8.5h8M6.5 12h11M6.5 15.5h7" stroke="currentColor" stroke-width="1.1" opacity=".7"/></svg>',
  bars: '<svg viewBox="0 0 24 24" fill="none"><path d="M4.5 20V11M9.5 20V5M14.5 20v-6M19.5 20V8" stroke="currentColor" stroke-width="1.5"/><path d="M3 20.5h18" stroke="currentColor" stroke-width="1.1" opacity=".5"/></svg>',
  pen: '<svg viewBox="0 0 24 24" fill="none"><path d="M4 20l4.2-1 10.5-10.5a2 2 0 0 0 0-2.8l-.4-.4a2 2 0 0 0-2.8 0L5 15.8 4 20z" stroke="currentColor" stroke-width="1.4"/><path d="M13.5 5.8l3.3 3.3" stroke="currentColor" stroke-width="1.1" opacity=".6"/></svg>',
  clip: '<svg viewBox="0 0 24 24" fill="none"><rect x="5" y="4.5" width="14" height="17" rx="1.5" stroke="currentColor" stroke-width="1.4"/><path d="M9 4.5V3h6v1.5M8.5 11h7M8.5 15h7" stroke="currentColor" stroke-width="1.2" opacity=".8"/><path d="M9 18.2l1.6 1.6 3.5-3.4" stroke="currentColor" stroke-width="1.2" opacity=".8"/></svg>',
};

function icon(name) { return ICONS[name] || ICONS.home; }

const MODULES = [
  { id: 'home', label: '首页', icon: 'home' },
  { id: 'market', label: '行情', icon: 'market' },
  { id: 'watchlist', label: '自选', icon: 'star' },
  { id: 'positions', label: '持仓', icon: 'positions' },
  { id: 'heatmap', label: '热力图', icon: 'grid' },
  { id: 'rotation', label: '相对轮动', icon: 'rotate' },
  { id: 'fund', label: '资金监控', icon: 'wallet' },
  { id: 'screener', label: '筛选器', icon: 'filter' },
  { id: 'research', label: '投研', icon: 'doc' },
  { id: 'backtest', label: '回测', icon: 'flask' },
  { id: 'style', label: '市场风格', icon: 'layers' },
  { id: 'news', label: '资讯', icon: 'news' },
  { id: 'billboard', label: '龙虎榜', icon: 'bars' },
  { id: 'notes', label: '笔记', icon: 'pen' },
  { id: 'review', label: '复盘', icon: 'clip' },
];
const QUICK_MODULES = MODULES.filter(x => !['home', 'market', 'watchlist', 'review'].includes(x.id));

function renderSidebar() {
  const box = $('#sidebar');
  if (!box) return;
  box.innerHTML = MODULES.map(m => `<button class="side-item ${m.id === SZJ.currentView ? 'active' : ''}" data-view="${m.id}">${icon(m.icon)}<span>${m.label}</span></button>`).join('');
  $$('.side-item').forEach(b => {
    b.onclick = () => go(b.dataset.view);
    b.addEventListener('mouseenter', () => prefetchView(b.dataset.view));
  });
}

function renderModuleGrid() {
  const box = $('#moduleGrid');
  if (!box) return;
  box.innerHTML = QUICK_MODULES.map(m => `<button class="mod-card" data-view="${m.id}">${icon(m.icon)}<span>${m.label}</span></button>`).join('');
  $$('.mod-card').forEach(b => {
    b.onclick = () => go(b.dataset.view);
    b.addEventListener('mouseenter', () => prefetchView(b.dataset.view));
  });
}

/* 鼠标停留 260ms 后预取数据；不渲染隐藏页面，只把接口/client 缓存焐热。 */
let _prefetchTimer = null;
const _prefetchedViews = new Set();

function prefetchView(id) {
  if (!id || id === SZJ.currentView || _prefetchedViews.has(id)) return;
  clearTimeout(_prefetchTimer);
  _prefetchTimer = setTimeout(() => {
    _prefetchedViews.add(id);
    const jobs = {
      home: () => Promise.all([API.snapshotHome(), API.snapshotMarketBar()]),
      market: () => Promise.all([API.snapshotMarketBar(), API.indices(), API.sectors('industry', 100, 'f3')]),
      watchlist: () => {
        const list = watchList();
        return list.length ? API.batchQuotes(list.map(x => x.secid)) : null;
      },
      positions: () => {
        const list = positionsData();
        return list.length ? API.batchQuotes(list.map(x => x.secid)) : null;
      },
      heatmap: () => API.sectors('industry', 100, 'f6'),
      rotation: async () => {
        const sectors = (await API.sectorsEastmoney('industry', 40, 'f6'))
          .filter(x => x.amount && x.code).slice(0, 30);
        if (sectors.length) {
          await Promise.all([
            API.indexKline(BENCH, 101, 80),
            API.boardKlineBatch(sectors.map(x => x.code), 80),
          ]);
        }
      },
      fund: () => API.sectors('industry', 50, 'f62'),
      research: () => API.reports(0, 1, 30),
      news: () => API.news(50),
      billboard: () => API.billboard(guessTradeDate()),
    };
    const job = jobs[id];
    if (job) Promise.resolve(job()).catch(() => {});
  }, 260);
}

async function go(id, params = {}) {
  if (!SZJ.views[id]) return;
  SZJ.token++;
  const token = SZJ.token;
  SZJ.currentView = id;
  try { history.replaceState(null, '', '#' + id); } catch (e) { }
  closeModal(); hideSearch();
  stopWatchStream();
  disposeAllCharts();
  $$('.side-item').forEach(b => b.classList.toggle('active', b.dataset.view === id));
  $$('.top-tab').forEach(b => b.classList.toggle('active', b.dataset.view === id));
  const root = $('#viewRoot');
  if (root) { root.innerHTML = loadingHtml(); root.scrollTop = 0; }
  try {
    await SZJ.views[id](params || {});
  } catch (e) {
    console.error(e);
    if (token === SZJ.token && root) root.innerHTML = errHtml(e.message || '未知错误', id);
    toast('页面加载失败：' + (e.message || e), 'err');
  }
  if (root) root.scrollTop = 0;
}

/* ---------------- 指数条 ---------------- */
let _sparkCache = {};

function sparkSvg(closes, up) {
  if (!closes || closes.length < 2) return '';
  const w = 152, h = 38, pad = 2;
  const min = Math.min(...closes), max = Math.max(...closes), span = max - min || 1;
  const pts = closes.map((c, i) => `${(pad + i * (w - pad * 2) / (closes.length - 1)).toFixed(1)},${(h - pad - (c - min) / span * (h - pad * 2)).toFixed(1)}`).join(' ');
  const color = up ? '#ef4d4d' : '#17b579';
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polygon points="0,${h} ${pts} ${w},${h}" fill="${color}" opacity=".1"/><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.3"/></svg>`;
}

async function refreshIndexStrip() {
  const strip = $('#indexStrip');
  if (!strip) return;
  try {
    const list = await API.indices();
    renderIndexStrip(list);
    hydrateIndexSparks(list);
  } catch (e) {
    if (strip) strip.innerHTML = '<div class="dim" style="padding:18px 4px">指数行情加载失败，请检查网络</div>';
  }
}

function renderIndexStrip(list) {
  const strip = $('#indexStrip');
  if (!strip || !list || !list.length) return;
  strip.innerHTML = list.map(q => {
    const name = INDEX_MAP[q.code]?.name || q.name;
    const secid = q.secid || secidOf(q.code, q.market);
    const spark = _sparkCache[secid]?.v || _sparkCache[`${q.market}.${q.code}`]?.v || '';
    return `<div class="idx-card ${cls(q.chg)}" data-secid="${esc(secid)}" onclick="go('market',{secid:'${esc(secid)}'})">
      <div class="idx-name">${esc(name)}<i>${q.code}</i></div>
      <div class="idx-price ${cls(q.chg)}">${fmt(q.price)}</div>
      <div class="idx-chg ${cls(q.chg)}">${fmtPct(q.chg)} ${fmtSigned(q.chgAmt)}</div>
      <div class="idx-spark">${spark}</div>
    </div>`;
  }).join('');
}

async function hydrateIndexSparks(list) {
  // K 线只用于迷你走势，放后台补，不阻塞指数价格先出来
  await Promise.all(INDICES.map(async x => {
    const key = `${x.market}.${x.code}`;
    const c = _sparkCache[key];
    if (c && Date.now() - c.t < 300000) return;
    try {
      const k = await API.indexKline(key, 101, 40);
      const up = (list.find(q => q.code === x.code)?.chg || 0) >= 0;
      _sparkCache[key] = { t: Date.now(), v: sparkSvg(k.map(r => r.close), up) };
      const card = $(`.idx-card[data-secid="${key}"] .idx-spark`);
      if (card) card.innerHTML = _sparkCache[key].v;
    } catch (e) { }
  }));
}

/* ---------------- 市场温度条 ---------------- */
function renderMarketBar(up, down, flat, amount, zt, dt, hasBreadth) {
  const bar = $('#marketBar');
  if (!bar) return;
  const total = up + down + flat || 1;
  if (!hasBreadth) {
    bar.innerHTML = `
      <span class="market-count">涨跌家数 <b>暂不可用</b></span>
      <div class="bread-bar"><span class="b-flat" style="width:100%"></span></div>
      <span class="market-count">成交额 <b>${fmtAmt(amount)}</b></span>
      <div class="market-extra"><span>涨停 <b class="up">${zt.count == null ? '--' : zt.count}</b></span><span>跌停 <b class="down">${dt.count == null ? '--' : dt.count}</b></span><span id="mktTime">更新 ${new Date().toLocaleTimeString('zh-CN', { hour12: false })}</span></div>`;
    return;
  }
  bar.innerHTML = `
    <span class="market-count up">涨 <b>${up || '--'}</b></span>
    <div class="bread-bar"><span class="b-up" style="width:${up / total * 100}%"></span><span class="b-flat" style="width:${flat / total * 100}%"></span><span class="b-down" style="width:${down / total * 100}%"></span></div>
    <span class="market-count down">跌 <b>${down || '--'}</b></span>
    <span class="market-count">平 <b>${flat || '--'}</b></span>
    <div class="market-extra"><span>成交额 <b>${fmtAmt(amount)}</b></span><span>涨停 <b class="up">${zt.count == null ? '--' : zt.count}</b></span><span>跌停 <b class="down">${dt.count == null ? '--' : dt.count}</b></span><span id="mktTime">更新 ${new Date().toLocaleTimeString('zh-CN', { hour12: false })}</span></div>`;
}

async function refreshMarketBar() {
  const bar = $('#marketBar');
  if (!bar) return;
  try {
    // 服务端聚合：指数 + 涨跌家数 + 涨跌停，一次拿回；缓存命中时毫秒级
    const m = await API.snapshotMarketBar();
    if (m?.breadth?.total) {
      renderMarketBar(m.breadth.up, m.breadth.down, m.breadth.flat, m.breadth.amount, m.zt || {}, m.dt || {}, true);
      return;
    }
  } catch (e) { }
  try {
    const [breadth, zt, dt] = await Promise.all([
      API.ulist('1.000001,0.399001', 'f2,f3,f6,f12,f13,f14,f104,f105,f106'),
      API.ztPool(dataTradeDate()).catch(() => ({ count: null })),
      API.dtPool(dataTradeDate()).catch(() => ({ count: null })),
    ]);
    let up = breadth.reduce((a, x) => a + (x.upCount || 0), 0);
    let down = breadth.reduce((a, x) => a + (x.downCount || 0), 0);
    let flat = breadth.reduce((a, x) => a + (x.flatCount || 0), 0);
    let amount = breadth.reduce((a, x) => a + (x.amount || 0), 0);
    let hasBreadth = breadth.some(x => x.upCount != null);
    if (!hasBreadth) {
      try {
        const b = await API.breadth();
        if (b && b.total) {
          up = b.up; down = b.down; flat = b.flat;
          amount = amount || b.amount || 0;
          hasBreadth = true;
        }
      } catch (e) { /* 涨跌家数备用源也失败，下面显示暂不可用 */ }
    }
    renderMarketBar(up, down, flat, amount, zt, dt, hasBreadth);
  } catch (e) {
    if (bar) bar.innerHTML = '<span class="market-count">市场温度加载失败</span>';
  }
}

/* ---------------- 启动 ---------------- */
function startClock() {
  const el = $('#clock');
  const tick = () => { if (el) el.textContent = new Date().toLocaleTimeString('zh-CN', { hour12: false }); };
  tick(); setInterval(tick, 1000);
}

async function loadAppVersion() {
  const el = $('#appVersion');
  if (!el) return;
  try {
    const health = await localJson('/api/health');
    if (health && health.version) el.textContent = 'v' + health.version;
  } catch (e) { /* 服务未就绪时保留静态版本号 */ }
}

async function refreshAll() {
  _cache.clear();
  _rotationCache = null;
  _sparkCache = {};
  await Promise.allSettled([refreshIndexStrip(), refreshMarketBar()]);
  go(SZJ.currentView);
  toast('已刷新行情数据', 'ok');
}

function initApp() {
  renderSidebar();
  startClock();
  loadAppVersion();
  initSearch();
  $('#refreshAll').onclick = debounce(refreshAll, 400);
  $$('.top-tab').forEach(b => {
    b.onclick = () => go(b.dataset.view);
    b.addEventListener('mouseenter', () => prefetchView(b.dataset.view));
  });
  $('#indexStrip').innerHTML = INDICES.map(x => `<div class="idx-card flat"><div class="idx-name">${x.name}</div><div class="idx-price">--</div><div class="idx-chg">加载中…</div></div>`).join('');
  $('#marketBar').innerHTML = '<span class="market-count">正在连接行情…</span>';
  refreshIndexStrip();
  refreshMarketBar();
  const qs = new URLSearchParams(location.search || '');
  // 指数条走 SSE，2 秒推送；轮询只作为断线兜底；nostream=1 用于无头截图/排障
  if (qs.get('nostream') !== '1') startIndexStream(list => {
    renderIndexStrip(list);
    if (SZJ.currentView === 'market') updateMarketIndexList(list);
  });
  setInterval(() => { if (!$('#indexStrip')) return; refreshIndexStrip(); }, 60000);
  setInterval(() => { if (!$('#marketBar')) return; refreshMarketBar(); }, 10000);
  const startView = qs.get('view') || (location.hash || '').replace('#', '');
  go(SZJ.views[startView] ? startView : 'home');
}

SZJ.views = {
  home: viewHome,
  market: viewMarket,
  watchlist: viewWatchlist,
  positions: viewPositions,
  heatmap: viewHeatmap,
  rotation: viewRotation,
  fund: viewFund,
  screener: viewScreener,
  research: viewResearch,
  backtest: viewBacktest,
  style: viewStyle,
  news: viewNews,
  billboard: viewBillboard,
  notes: viewNotes,
  review: viewReview,
};

window.addEventListener('error', e => {
  if (e?.message) console.error('window error:', e.message);
});
window.addEventListener('unhandledrejection', e => {
  console.error('unhandled rejection:', e.reason);
});

initApp();
