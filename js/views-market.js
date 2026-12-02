'use strict';
/* ============================================================
   首页 / 行情 / 自选
   ============================================================ */

async function viewHome() {
  const token = SZJ.token;
  viewRoot.innerHTML = `
    <div class="module-grid" id="moduleGrid"></div>
    <div class="home-grid">
      <div class="panel col-6">
        <div class="panel-head"><h3>涨幅榜</h3><span class="sub">全市场 · 实时</span><span class="spacer"></span><a onclick="go('screener')">去筛选</a></div>
        <div class="panel-body no-pad"><table class="grid"><thead><tr><th style="width:34%">名称</th><th>最新</th><th>涨跌幅</th><th>成交额</th><th>换手</th></tr></thead><tbody id="homeGainers"><tr><td colspan="5" class="dim" style="text-align:center">加载中…</td></tr></tbody></table></div>
      </div>
      <div class="panel col-6">
        <div class="panel-head"><h3>跌幅榜</h3><span class="sub">全市场 · 实时</span><span class="spacer"></span><a onclick="go('screener')">去筛选</a></div>
        <div class="panel-body no-pad"><table class="grid"><thead><tr><th style="width:34%">名称</th><th>最新</th><th>涨跌幅</th><th>成交额</th><th>换手</th></tr></thead><tbody id="homeLosers"><tr><td colspan="5" class="dim" style="text-align:center">加载中…</td></tr></tbody></table></div>
      </div>
      <div class="panel col-4">
        <div class="panel-head"><h3>行业板块</h3><span class="sub">按涨幅</span><span class="spacer"></span><a onclick="go('heatmap')">热力图</a></div>
        <div class="panel-body"><div class="sector-bars" id="homeSectors"></div></div>
      </div>
      <div class="panel col-4">
        <div class="panel-head"><h3>主力净流入</h3><span class="sub">个股 Top8</span><span class="spacer"></span><a onclick="go('fund')">资金监控</a></div>
        <div class="panel-body no-pad"><div class="list-rows" id="homeFunds"></div></div>
      </div>
      <div class="panel col-4">
        <div class="panel-head"><h3>涨停梯队</h3><span class="sub">连板结构</span><span class="spacer"></span><a onclick="go('review')">写复盘</a></div>
        <div class="panel-body"><div class="zt-ladder" id="homeZt"></div><div class="mood-note" id="homeMood"></div></div>
      </div>
      <div class="panel col-7">
        <div class="panel-head"><h3>龙虎榜 · 净买入</h3><span class="sub">当日</span><span class="spacer"></span><a onclick="go('billboard')">完整榜单</a></div>
        <div class="panel-body no-pad"><table class="grid"><thead><tr><th style="width:30%">名称</th><th>收盘</th><th>涨跌幅</th><th>净买入</th><th style="width:32%">上榜原因</th></tr></thead><tbody id="homeBillboard"><tr><td colspan="5" class="dim" style="text-align:center">加载中…</td></tr></tbody></table></div>
      </div>
      <div class="panel col-5">
        <div class="panel-head"><h3>我的自选</h3><span class="sub">按涨跌幅</span><span class="spacer"></span><a onclick="go('watchlist')">管理自选</a></div>
        <div class="panel-body no-pad"><div class="list-rows" id="homeWatch"></div></div>
      </div>
    </div>`;

  renderModuleGrid();
  const date = dataTradeDate();

  // 首页主体走服务端聚合快照：一次请求返回榜单/板块/资金/涨停；
  // 快照失败才回退到逐块请求，避免首屏被多个上游串行拖慢。
  loadHomeSnapshot(token);
  loadHomeBillboard(date, token);
  loadHomeWatch(token);
}

async function loadHomeSnapshot(token) {
  let snap;
  try {
    snap = await API.snapshotHome();
  } catch (e) {
    return loadHomeFallback(token, dataTradeDate());
  }
  if (token !== SZJ.token) return;
  renderHomeSnapshot(snap || {});
}

function renderHomeSnapshot(snap) {
  const gainers = snap.gainers || [], losers = snap.losers || [];
  if ($('#homeGainers')) {
    $('#homeGainers').innerHTML = gainers.map(s => homeStockRow(s)).join('')
      || `<tr><td colspan="5" class="dim" style="text-align:center">暂无数据</td></tr>`;
  }
  if ($('#homeLosers')) {
    $('#homeLosers').innerHTML = losers.map(s => homeStockRow(s)).join('')
      || `<tr><td colspan="5" class="dim" style="text-align:center">暂无数据</td></tr>`;
  }
  if ($('#homeSectors')) {
    const list = snap.sectors || [];
    const max = Math.max(1, ...list.map(x => Math.abs(x.chg || 0)));
    $('#homeSectors').innerHTML = list.map(s => `
      <div class="sector-bar" onclick="go('heatmap',{board:'${esc(s.code)}',name:'${esc(s.name)}'})" style="cursor:pointer">
        <span class="nm" title="${esc(s.name)}">${esc(s.name)}</span>
        <span class="bar"><i class="${s.chg < 0 ? 'down' : ''}" style="width:${Math.min(100, Math.abs(s.chg || 0) / max * 100)}%"></i></span>
        <span class="vv ${cls(s.chg)}">${fmtPct(s.chg)}</span>
      </div>`).join('') || '<div class="empty-mini">暂无板块数据</div>';
  }
  if ($('#homeFunds')) {
    const funds = snap.funds || [];
    const industry = snap.fundSource === 'industry';
    const panel = $('#homeFunds').closest('.panel');
    const sub = panel && panel.querySelector('.panel-head .sub');
    if (industry && sub) sub.textContent = '行业 Top8（个股源限流）';
    $('#homeFunds').innerHTML = funds.map((s, i) => `
      <div class="list-row" onclick="${industry ? "go('fund')" : `openStock({code:'${esc(s.code)}',name:'${esc(s.name)}',secid:'${esc(s.secid)}'})`}">
        <span class="rk">${i + 1}</span><span class="nm">${esc(s.name)}${industry ? '' : ` <span class="cd">${esc(s.code)}</span>`}</span>
        <span class="vl ${cls(s.mainIn)}">${s.mainIn == null ? '--' : fmtAmt(s.mainIn)}</span>
      </div>`).join('') || '<div class="empty-mini">暂无资金数据</div>';
  }
  renderHomeZt(snap.zt || {}, snap.dt || {});
}

function renderHomeZt(zt, dt) {
  const box = $('#homeZt');
  if (!box) return;
  const ztList = zt.list || [], dtCount = dt.count != null ? dt.count : (dt.list || []).length;
  const ztCount = zt.count != null ? zt.count : ztList.length;
  const counts = { one: 0, two: 0, three: 0 };
  ztList.forEach(x => { const n = +x.lbc || 1; if (n <= 1) counts.one++; else if (n === 2) counts.two++; else counts.three++; });
  box.innerHTML = `
    <div class="zt-row">
      <div class="zt-stat"><b>${ztCount}</b><span>涨停</span></div>
      <div class="zt-stat small"><b>${counts.one}</b><span>首板</span></div>
      <div class="zt-stat small"><b>${counts.two}</b><span>二板</span></div>
      <div class="zt-stat small"><b>${counts.three}</b><span>三板+</span></div>
      <div class="zt-stat small"><b>${dtCount}</b><span>跌停</span></div>
    </div>
    <div class="list-rows" style="margin-top:6px">${ztList.filter(x => (+x.lbc || 1) >= 2).slice(0, 6).map(x => {
      return `<div class="list-row" onclick="openStock({code:'${esc(x.c)}',name:'${esc(x.n)}',secid:secidOf('${esc(x.c)}',${x.m})})">
        <span class="rk">${x.lbc}板</span><span class="nm">${esc(x.n)}</span><span class="vl up">${fmtPct(x.zdp)}</span></div>`;
    }).join('') || '<div class="empty-mini">暂无连板股</div>'}</div>`;
  const mood = $('#homeMood');
  if (mood) mood.textContent = `涨停 ${ztCount == null ? '--' : ztCount} 家、跌停 ${dtCount == null ? '--' : dtCount} 家；涨跌家数见顶部市场温度。`;
}

async function loadHomeBillboard(date, token) {
  try {
    const bb = await API.billboard(date);
    if (token !== SZJ.token || !$('#homeBillboard')) return;
    const rows = bb.data.slice(0, 8);
    $('#homeBillboard').innerHTML = rows.map(x => `
      <tr onclick="openStock({code:'${esc(x.SECURITY_CODE)}',name:'${esc(x.SECURITY_NAME_ABBR)}',secid:secidOf('${esc(x.SECURITY_CODE)}')})" style="cursor:pointer">
        <td><div class="name"><span>${esc(x.SECURITY_NAME_ABBR)}</span><span class="code">${esc(x.SECURITY_CODE)}</span></div></td>
        <td class="num">${fmt(x.CLOSE_PRICE)}</td>
        <td class="num ${cls(x.CHANGE_RATE)}">${fmtPct(x.CHANGE_RATE)}</td>
        <td class="num ${cls(x.BILLBOARD_NET_AMT)}">${fmtAmt(x.BILLBOARD_NET_AMT)}</td>
        <td class="dim" title="${esc(x.EXPLANATION)}" style="overflow:hidden;text-overflow:ellipsis">${esc(x.EXPLANATION || '')}</td>
      </tr>`).join('') || `<tr><td colspan="5" class="dim" style="text-align:center">当日暂无龙虎榜数据</td></tr>`;
  } catch (e) {
    if (token === SZJ.token && $('#homeBillboard')) {
      $('#homeBillboard').innerHTML = '<tr><td colspan="5" class="dim" style="text-align:center">龙虎榜加载失败</td></tr>';
    }
  }
}

async function loadHomeFallback(token, date) {
  // 备用路径：服务端聚合快照不可用时，逐块请求（原有兜底逻辑）
  API.quotes(A_FS, { fid: 'f3', po: 1, pz: 10, fields: QUOTE_FIELDS }).then(r => {
    if (token !== SZJ.token || !$('#homeGainers')) return;
    $('#homeGainers').innerHTML = r.list.map(s => homeStockRow(s)).join('') || `<tr><td colspan="5" class="dim" style="text-align:center">暂无数据</td></tr>`;
  }).catch(() => { if (token === SZJ.token && $('#homeGainers')) $('#homeGainers').innerHTML = '<tr><td colspan="5" class="dim" style="text-align:center">加载失败</td></tr>'; });

  API.quotes(A_FS, { fid: 'f3', po: 0, pz: 10, fields: QUOTE_FIELDS }).then(r => {
    if (token !== SZJ.token || !$('#homeLosers')) return;
    $('#homeLosers').innerHTML = r.list.map(s => homeStockRow(s)).join('') || `<tr><td colspan="5" class="dim" style="text-align:center">暂无数据</td></tr>`;
  }).catch(() => { if (token === SZJ.token && $('#homeLosers')) $('#homeLosers').innerHTML = '<tr><td colspan="5" class="dim" style="text-align:center">加载失败</td></tr>'; });

  API.sectors('industry', 12, 'f3').then(list => {
    if (token !== SZJ.token || !$('#homeSectors')) return;
    const max = Math.max(1, ...list.map(x => Math.abs(x.chg || 0)));
    $('#homeSectors').innerHTML = list.map(s => `
      <div class="sector-bar" onclick="go('heatmap',{board:'${esc(s.code)}',name:'${esc(s.name)}'})" style="cursor:pointer">
        <span class="nm" title="${esc(s.name)}">${esc(s.name)}</span>
        <span class="bar"><i class="${s.chg < 0 ? 'down' : ''}" style="width:${Math.min(100, Math.abs(s.chg || 0) / max * 100)}%"></i></span>
        <span class="vv ${cls(s.chg)}">${fmtPct(s.chg)}</span>
      </div>`).join('') || '<div class="empty-mini">暂无板块数据</div>';
  }).catch(() => { if (token === SZJ.token && $('#homeSectors')) $('#homeSectors').innerHTML = '<div class="empty-mini">板块加载失败</div>'; });

  API.quotes(A_FS, { fid: 'f62', po: 1, pz: 8, fields: QUOTE_FIELDS }).then(r => {
    if (token !== SZJ.token || !$('#homeFunds')) return;
    $('#homeFunds').innerHTML = r.list.map((s, i) => `
      <div class="list-row" onclick="openStock({code:'${esc(s.code)}',name:'${esc(s.name)}',secid:'${esc(s.secid)}'})">
        <span class="rk">${i + 1}</span><span class="nm">${esc(s.name)} <span class="cd">${esc(s.code)}</span></span>
        <span class="vl ${cls(s.mainIn)}">${s.mainIn == null ? '--' : fmtAmt(s.mainIn)}</span>
      </div>`).join('') || '<div class="empty-mini">暂无资金数据</div>';
  }).catch(async () => {
    if (token !== SZJ.token || !$('#homeFunds')) return;
    try {
      const list = await API.sectors('industry', 8, 'f62');
      if (token !== SZJ.token || !$('#homeFunds')) return;
      const panel = $('#homeFunds').closest('.panel');
      const sub = panel && panel.querySelector('.panel-head .sub');
      if (sub) sub.textContent = '行业 Top8（个股源限流）';
      $('#homeFunds').innerHTML = list.slice(0, 8).map((s, i) => `
        <div class="list-row" onclick="go('fund')">
          <span class="rk">${i + 1}</span><span class="nm">${esc(s.name)}</span>
          <span class="vl ${cls(s.mainIn)}">${s.mainIn == null ? '--' : fmtAmt(s.mainIn)}</span>
        </div>`).join('') || '<div class="empty-mini">暂无资金数据</div>';
    } catch (e) {
      if (token === SZJ.token && $('#homeFunds')) $('#homeFunds').innerHTML = '<div class="empty-mini">资金数据暂不可用（东财资金流限流）</div>';
    }
  });

  Promise.allSettled([API.ztPool(date), API.dtPool(date)]).then(([ztR, dtR]) => {
    if (token !== SZJ.token) return;
    renderHomeZt(
      ztR.status === 'fulfilled' ? ztR.value : { count: null, list: [] },
      dtR.status === 'fulfilled' ? dtR.value : { count: null, list: [] },
    );
  });
}

function homeStockRow(s) {
  return `<tr onclick="openStock({code:'${esc(s.code)}',name:'${esc(s.name)}',secid:'${esc(s.secid)}'})" style="cursor:pointer">
    <td><div class="name"><span>${esc(s.name)}</span><span class="code">${esc(s.code)}</span></div></td>
    <td class="num ${cls(s.chg)}">${fmt(s.price)}</td>
    <td class="num ${cls(s.chg)}">${fmtPct(s.chg)}</td>
    <td class="num">${fmtAmt(s.amount)}</td>
    <td class="num">${fmt(s.turnover)}%</td>
  </tr>`;
}

async function loadHomeWatch(token) {
  const box = $('#homeWatch');
  if (!box) return;
  const list = watchList();
  if (!list.length) {
    box.innerHTML = '<div class="empty-mini">还没有自选股。搜索股票后点“加自选”，或去 <a onclick="go(\'screener\')">筛选器</a> 挑几只。</div>';
    return;
  }
  try {
    let quotes = await API.batchQuotes(list.slice(0, 6).map(x => x.secid));
    if (!quotes.length) quotes = await API.ulist(list.slice(0, 6).map(x => x.secid).join(','), 'f2,f3,f4,f6,f8,f10,f12,f13,f14,f62');
    if (token !== SZJ.token) return;
    quotes.sort((a, b) => (b.chg || -99) - (a.chg || -99));
    box.innerHTML = quotes.map(s => `
      <div class="list-row" onclick="openStock({code:'${esc(s.code)}',name:'${esc(s.name)}',secid:'${esc(s.secid)}'})">
        <span class="nm">${esc(s.name)} <span class="cd">${esc(s.code)}</span></span>
        <span class="vl ${cls(s.chg)}">${fmt(s.price)}  ${fmtPct(s.chg)}</span>
      </div>`).join('');
  } catch (e) {
    if (token === SZJ.token) box.innerHTML = '<div class="empty-mini">自选行情加载失败</div>';
  }
}

/* ---------------- 行情 ---------------- */
const GLOBAL_INDEXES = [
  ['100.DJIA', '道琼斯', '美国'], ['100.NDX', '纳斯达克', '美国'], ['100.SPX', '标普500', '美国'],
  ['100.HSI', '恒生指数', '中国香港'], ['100.N225', '日经225', '日本'],
  ['100.FTSE', '英国富时100', '英国'], ['100.FCHI', '法国CAC40', '法国'],
  ['100.KS11', '韩国KOSPI', '韩国'], ['100.AS51', '澳大利亚标普200', '澳大利亚'],
];

let _marketState = { secid: '1.000001', type: 'trend' };

async function viewMarket(params = {}) {
  const token = SZJ.token;
  const selected = params.secid || _marketState.secid || '1.000001';
  _marketState.secid = selected;
  viewRoot.innerHTML = `
    <div class="view-title"><h2>行情</h2><p>指数 / 板块 / 个股 · 分时与K线</p></div>
    <div class="market-layout">
      <div class="panel">
        <div class="panel-head"><h3>指数一览</h3><span class="sub">点击切换</span></div>
        <div class="market-index-list" id="marketIndexList"><div class="loading">加载中…</div></div>
      </div>
      <div class="panel">
        <div class="chart-head">
          <h3 id="marketName">--</h3>
          <span class="price" id="marketPrice">--</span>
          <span class="chg" id="marketChg">--</span>
          <span class="spacer"></span>
          <div class="seg" id="marketTabs">
            <button class="active" data-t="trend">分时</button><button data-t="5d">5日</button><button data-t="day">日K</button><button data-t="week">周K</button><button data-t="month">月K</button><button data-t="quarter">季K</button><button data-t="year">年K</button>
            <select class="period-more" id="marketMore" title="更多周期"><option value="">更多⌄</option><option value="60m">60分</option><option value="30m">30分</option><option value="15m">15分</option><option value="5m">5分</option><option value="1m">1分</option></select>
          </div>
        </div>
        <div class="kline-panel" id="marketKlinePanel">
          <div class="kline-toolbar">
            <span class="kline-status" id="marketKlineStatus">← / → 平移 · 滚轮缩放</span>
            <span class="kline-ind-tag">BOLL 20,2</span><span class="kline-ind-tag">MACD 12,26,9</span>
            <span class="spacer"></span>
            <button class="btn small ghost kline-trade-btn" onclick="toggleKlineTradeMarks('marketChart')">买卖点</button>
            ${klineDrawToolsHTML('marketChart')}
            <button class="btn small ghost kline-draw-btn" onclick="toggleKlineDraw('marketChart')" disabled>✎ 划线</button>
            <button class="btn small ghost kline-undo-btn" onclick="undoKlineDrawing('marketChart')" disabled>撤销</button>
            <button class="btn small ghost kline-clear-btn" onclick="clearKlineDrawings('marketChart')" disabled>清除</button>
            <button class="btn small ghost kline-fs-btn" onclick="toggleKlineFullscreen('marketKlinePanel','marketChart')">⛶ 霸屏</button>
          </div>
          <div class="kline-readout" id="marketKlineReadout"><span class="kl-empty">移动鼠标查看 K 线 OHLC · BOLL · MACD</span></div>
          <div class="kline-legend" aria-label="K线线条含义">
            <span class="lg" title="5 日收盘价简单移动平均，图中的黄色线"><i style="background:#f0b429"></i>MA5 · 5日均线</span>
            <span class="lg" title="10 日收盘价简单移动平均，图中的橙色线"><i style="background:#ff8a65"></i>MA10 · 10日均线</span>
            <span class="lg" title="20 日收盘价简单移动平均，图中的蓝色线"><i style="background:#4c8dff"></i>MA20 · 20日均线</span>
            <span class="lg" title="60 日收盘价简单移动平均，图中的紫色线"><i style="background:#a78bfa"></i>MA60 · 60日均线</span>
            <span class="lg" title="BOLL 上轨/下轨：20 日均线 ± 2 倍标准差，图中半透明黄色带"><i class="boll-band"></i>BOLL 上/下轨</span>
            <span class="lg" title="BOLL 中轨：20 日收盘均线，图中灰白色线"><i class="boll-mid"></i>BOLL 中轨</span>
            <span class="lg" title="MACD 的 9 日 EMA 信号线，副图中的黄色线"><i class="dea"></i>DEA · MACD信号线</span>
            <span class="hint">MA=收盘均线 · BOLL=20日±2σ · 黄线优先看 MA5/BOLL/DEA</span>
          </div>
          <div class="chart-box kline-chart" id="marketChart"></div>
        </div>
        <div class="rotation-note" id="marketMeta">数据来源：东方财富公开接口 · 仅供学习研究</div>
      </div>
    </div>
    <div class="market-tables">
      <div class="panel"><div class="panel-head"><h3>行业板块涨幅榜</h3><span class="sub">点击进入热力图</span></div><div class="panel-body no-pad"><table class="grid" id="industryTable"><thead><tr><th style="width:32%">板块</th><th>涨幅</th><th>成交额</th><th>领涨股</th></tr></thead><tbody><tr><td colspan="4" class="dim" style="text-align:center">加载中…</td></tr></tbody></table></div></div>
      <div class="panel"><div class="panel-head"><h3>概念板块涨幅榜</h3><span class="sub">点击进入热力图</span></div><div class="panel-body no-pad"><table class="grid" id="conceptTable"><thead><tr><th style="width:32%">板块</th><th>涨幅</th><th>成交额</th><th>领涨股</th></tr></thead><tbody><tr><td colspan="4" class="dim" style="text-align:center">加载中…</td></tr></tbody></table></div></div>
    </div>
    <div class="market-tables global-markets">
      <div class="panel"><div class="panel-head"><h3>全球指数</h3><span class="sub">美股 / 港股 / 亚太 / 欧洲 · 东方财富公开行情</span></div><div class="panel-body no-pad"><table class="grid" id="globalTable"><thead><tr><th>市场</th><th>指数</th><th>最新</th><th>涨跌幅</th><th>涨跌额</th></tr></thead><tbody><tr><td colspan="5" class="dim" style="text-align:center">加载中…</td></tr></tbody></table></div></div>
    </div>`;

  try {
    const list = await API.indices();
    if (token !== SZJ.token || !$('#marketIndexList')) return;
    $('#marketIndexList').innerHTML = list.map(q => {
      const idxInfo = INDEX_MAP[q.code];
      const secid = q.secid || `${q.market}.${q.code}`;
      return `<div class="mi-row ${secid === selected ? 'active' : ''}" data-secid="${esc(secid)}" data-name="${esc(q.name)}" onclick="selectMarketIndex('${esc(secid)}','${esc(q.name)}')">
        <span class="nm">${esc(idxInfo?.name || q.name)}</span>
        <span class="pr ${cls(q.chg)}">${fmt(q.price)}</span>
        <span class="cg ${cls(q.chg)}">${fmtPct(q.chg)}</span>
      </div>`;
    }).join('');
    const q = list.find(x => x.secid === selected || `${x.market}.${x.code}` === selected);
    if (q) fillMarketHead(q);
    selectMarketIndex(selected, q?.name || '');
  } catch (e) {
    if (token === SZJ.token && $('#marketIndexList')) $('#marketIndexList').innerHTML = '<div class="empty-mini">指数加载失败</div>';
  }

  $$('#marketTabs button').forEach(b => b.onclick = () => {
    $$('#marketTabs button').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    _marketState.type = b.dataset.t;
    drawMarketChart(_marketState.secid, _marketState.type);
  });
  const more = $('#marketMore');
  if (more) more.onchange = () => {
    if (!more.value) return;
    $$('#marketTabs button').forEach(x => x.classList.remove('active'));
    _marketState.type = more.value;
    drawMarketChart(_marketState.secid, more.value);
    more.value = '';
  };

  loadSectorRank('industry', '#industryTable', token);
  loadSectorRank('concept', '#conceptTable', token);
  loadGlobalIndices(token);
}

async function loadGlobalIndices(token) {
  const box = $('#globalTable tbody');
  if (!box) return;
  try {
    const list = await API.ulist(GLOBAL_INDEXES.map(x => x[0]).join(','), 'f2,f3,f4,f12,f14');
    if (token !== SZJ.token || !$('#globalTable')) return;
    const rows = GLOBAL_INDEXES.map(([secid, name, region]) => {
      const q = list.find(x => x.secid === secid || x.code === secid.split('.')[1]);
      return `<tr><td class="dim">${region}</td><td>${esc(name)}</td><td class="${cls(q?.chg)}">${fmt(q?.price)}</td><td class="${cls(q?.chg)}">${fmtPct(q?.chg)}</td><td class="${cls(q?.chg)}">${fmtSigned(q?.chgAmt)}</td></tr>`;
    }).join('');
    box.innerHTML = rows || '<tr><td colspan="5" class="dim" style="text-align:center">暂无全球指数数据</td></tr>';
  } catch (e) {
    if (token === SZJ.token) box.innerHTML = '<tr><td colspan="5" class="dim" style="text-align:center">全球指数加载失败</td></tr>';
  }
}

function fillMarketHead(q) {
  if (!$('#marketName')) return;
  $('#marketName').textContent = q.name;
  $('#marketPrice').textContent = fmt(q.price);
  $('#marketPrice').className = 'price ' + cls(q.chg);
  $('#marketChg').textContent = `${fmtSigned(q.chgAmt)}  ${fmtPct(q.chg)}`;
  $('#marketChg').className = 'chg ' + cls(q.chg);
  $('#marketMeta').textContent = `成交额 ${fmtAmt(q.amount)} · ${dataTradeDate()} · 腾讯/新浪公开行情`;
}

function updateMarketIndexList(list) {
  const box = $('#marketIndexList');
  if (!box || !Array.isArray(list)) return;
  list.forEach(q => {
    const secid = q.secid || `${q.market}.${q.code}`;
    const row = box.querySelector(`.mi-row[data-secid="${secid}"]`);
    if (!row) return;
    const pr = row.querySelector('.pr');
    const cg = row.querySelector('.cg');
    if (pr) { pr.textContent = fmt(q.price); pr.className = 'pr ' + cls(q.chg); }
    if (cg) { cg.textContent = fmtPct(q.chg); cg.className = 'cg ' + cls(q.chg); }
  });
  if ($('#marketIndexList') && _marketState.secid) {
    const quote = list.find(x => (x.secid || `${x.market}.${x.code}`) === _marketState.secid);
    if (quote) fillMarketHead({ ...quote, name: INDEX_MAP[quote.code]?.name || quote.name });
  }
}

function selectMarketIndex(secid, name) {
  _marketState.secid = secid;
  _marketState.type = _marketState.type || 'trend';
  $$('.mi-row').forEach(row => row.classList.toggle('active', row.dataset.secid === secid));
  if (name) {
    const nm = $('#marketName');
    if (nm) nm.textContent = name;
  }
  drawMarketChart(secid, _marketState.type);
}

async function drawMarketChart(secid, type) {
  if (!$('#marketChart')) return;
  // 切换周期时先清掉旧图，避免请求较慢时看起来“点了没反应”
  setChart('marketChart', baseOption({
    title: { text: '图表加载中…', left: 'center', top: 'middle', textStyle: { color: '#6f7b8e', fontSize: 12 } },
  }));
  try {
    if (type === 'trend' || type === '5d') {
      const ndays = type === '5d' ? 5 : 1;
      const t = await API.trends(secid, ndays);
      if (!$('#marketChart')) return;
      if (!t.points.length) { setChart('marketChart', baseOption({ title: { text: `暂无${type === '5d' ? '5日' : '分时'}数据`, left: 'center', top: 'middle', textStyle: { color: '#6f7b8e', fontSize: 12 } } })); registerKlineChart('marketChart', { secid, period: type, rows: [], panelId: 'marketKlinePanel' }); return; }
      const pre = t.prevClose;
      const interval = type === '5d' ? Math.max(1, Math.floor(t.points.length / 8)) : 59;
      setChart('marketChart', baseOption({
        tooltip: Object.assign({}, TOOLTIP, { formatter: p => `${p[0].axisValue}<br>点位 ${fmt(p[0].data)}<br>均价 ${fmt(p[1]?.data)}` }),
        grid: { left: 10, right: 12, top: 20, bottom: 24, containLabel: true },
        xAxis: { type: 'category', data: t.points.map(p => p.time), boundaryGap: false, axisLabel: { color: '#7f8b9f', fontSize: 9, interval }, axisLine: { lineStyle: { color: '#263043' } }, splitLine: { show: false } },
        yAxis: { type: 'value', scale: true, axisLabel: { color: '#7f8b9f', fontSize: 10 }, splitLine: { lineStyle: { color: '#18202d' } } },
        series: [
          { name: '点位', type: 'line', data: t.points.map(p => p.price), showSymbol: false, lineStyle: { color: '#ef4d4d', width: 1.4 }, areaStyle: { color: 'rgba(239,77,77,.08)' }, markLine: pre ? { silent: true, symbol: 'none', data: [{ yAxis: pre }], lineStyle: { color: '#4a5568', type: 'dashed' }, label: { color: '#7f8b9f', fontSize: 9, position: 'insideEndTop', formatter: '昨收 ' + fmt(pre) } } : undefined },
          { name: '均价', type: 'line', data: t.points.map(p => p.avg), showSymbol: false, lineStyle: { color: '#f0b429', width: 1, opacity: .8 } },
        ],
      }));
      registerKlineChart('marketChart', { secid, period: type, rows: [], baseSeries: [], panelId: 'marketKlinePanel' });
    } else {
      // 指数走腾讯 K 线优先，避免东财 push2his 断连时 20 秒超时；
      // 个股仍走三级回退（东财 → 市场网关 → 腾讯）。
      const rows = await klineRowsForPeriod(secid, type, klineTradeHistoryLimit(secid, 220, type), isIndexSecid(secid));
      if (!$('#marketChart')) return;
      if (!rows.length) { setChart('marketChart', baseOption({ title: { text: '暂无K线数据', left: 'center', top: 'middle', textStyle: { color: '#6f7b8e', fontSize: 12 } } })); return; }
      const pack = klineChartPack(rows, { start: rows.length < 80 ? 0 : 35, secid, period: type });
      pack.option.series = pack.baseSeries.concat(klineDrawingSeries({ secid, period: type, rows }));
      setChart('marketChart', pack.option);
      registerKlineChart('marketChart', { secid, period: type, rows, baseSeries: pack.baseSeries, ind: pack.ind, readoutId: 'marketKlineReadout', panelId: 'marketKlinePanel' });
    }
  } catch (e) {
    if ($('#marketChart')) {
      setChart('marketChart', baseOption({ title: { text: '行情图加载失败：' + e.message, left: 'center', top: 'middle', textStyle: { color: '#ef8a7a', fontSize: 12 } } }));
    }
    toast('行情图加载失败：' + e.message, 'err');
  }
}

async function loadSectorRank(kind, sel, token) {
  try {
    const list = await API.sectors(kind, 15, 'f3');
    if (token !== SZJ.token) return;
    const tbody = $(sel + ' tbody');
    if (!tbody) return;
    const rows = list.slice(0, 12);
    tbody.innerHTML = rows.map(s => `
      <tr onclick="go('heatmap',{board:'${esc(s.code)}',name:'${esc(s.name)}'})" style="cursor:pointer">
        <td>${esc(s.name)}</td>
        <td class="num ${cls(s.chg)}">${fmtPct(s.chg)}</td>
        <td class="num">${fmtAmt(s.amount)}</td>
        <td class="dim">${esc(s.leadStock || '--')}${s.upCount != null ? ` <span class="tag">${s.upCount}涨</span>` : ''}</td>
      </tr>`).join('') || `<tr><td colspan="4" class="dim" style="text-align:center">暂无数据</td></tr>`;
  } catch (e) {
    if (token === SZJ.token) {
      const tbody = $(sel + ' tbody');
      if (tbody) tbody.innerHTML = '<tr><td colspan="4" class="dim" style="text-align:center">加载失败</td></tr>';
    }
  }
}

/* ---------------- 自选 ---------------- */
let _watchQuotes = [];
let _watchSelected = '';

async function viewWatchlist() {
  const token = SZJ.token;
  const list = watchList();
  viewRoot.innerHTML = `
    <div class="view-title"><h2>自选股</h2><p>${list.length ? `共 ${list.length} 只 · 按涨跌幅排序 · 右侧共享盘口` : '搜索股票后加入自选'}</p></div>
    <div class="toolbar">
      <button class="btn" onclick="go('watchlist')">刷新行情</button>
      <button class="btn ghost" onclick="go('screener')">去筛选器挑股</button>
      <span class="spacer"></span>
      <button class="btn ghost" onclick="exportWatch()">导出自选</button>
    </div>
    <div class="watch-layout">
      <div class="panel watch-table-panel">
        <div class="panel-head"><h3>自选列表</h3><span class="sub">点击行切换盘口</span><span class="spacer"></span><span class="dim" id="watchTime"></span></div>
        <div class="panel-body no-pad" id="watchBody">${loadingHtml('正在读取自选行情…')}</div>
      </div>
      <div class="panel watch-board-panel" id="watchBoard">
        <div class="panel-head"><h3>共享盘口</h3><span class="sub">选中个股实时快照</span></div>
        <div class="panel-body" id="watchBoardBody"><div class="empty-mini">点击左侧任意自选股查看盘口</div></div>
      </div>
    </div>`;

  if (!list.length) {
    $('#watchBody').innerHTML = `<div class="empty" style="padding:70px 20px">
      <div style="font-size:14px;color:#cfd7e5;margin-bottom:6px">自选列表还是空的</div>
      用右上角搜索框找股票，打开个股详情后点“加自选”；或在筛选器里批量挑股。
      <div style="margin-top:14px"><button class="btn primary" onclick="go('screener')">打开筛选器</button></div>
    </div>`;
    return;
  }

  try {
    // 自选先用腾讯批量（1 个请求拿全部价格），东财只作为兜底
    let quotes = [];
    try { quotes = await API.batchQuotes(list.map(x => x.secid)); } catch (e) { /* 批量源整体失败时仍保留自选行 */ }
    if (!quotes.length) {
      try { quotes = await API.ulist(list.map(x => x.secid).join(','), 'f2,f3,f4,f6,f8,f9,f10,f12,f13,f14,f62,f100,f184'); } catch (e) { /* 占位行兜底 */ }
    }
    if (token !== SZJ.token) return;
    // 批量源可能不认识某个市场（例如伦敦金 122.XAU）。自选列表以本地条目为准，
    // 取不到报价的标的也要保留一行，避免“已加入自选却整行消失”。
    const quoteMap = new Map(quotes.map(q => [String(q.code), q]));
    const rows = list.map(item => quoteMap.get(String(item.code)) || {
      code: item.code, name: item.name, secid: item.secid, market: null,
      price: null, chg: null, chgAmt: null, amount: null, turnover: null,
      volRatio: null, pe: null, mainIn: null, mainPct: null,
      high: null, low: null, open: null, prevClose: null,
      quoteDate: null, industry: null,
    });
    rows.sort((a, b) => (b.chg == null ? -99 : b.chg) - (a.chg == null ? -99 : a.chg));
    _watchQuotes = rows;
    _watchSelected = _watchSelected && rows.some(q => q.code === _watchSelected) ? _watchSelected : rows[0]?.code || '';
    renderWatchTable(rows);
    if (_watchSelected) selectWatchStock(_watchSelected);
    startWatchStream(list.map(x => x.secid), rows => updateWatchPrices(rows));
  } catch (e) {
    if (token === SZJ.token) $('#watchBody').innerHTML = errHtml(e.message, 'watchlist');
  }
}

function renderWatchTable(quotes) {
  const body = $('#watchBody');
  if (!body) return;
  $('#watchTime').textContent = '更新 ' + new Date().toLocaleTimeString('zh-CN', { hour12: false });
  body.innerHTML = `<table class="grid">
    <thead><tr><th style="width:22%">名称</th><th>最新</th><th>涨跌幅</th><th>涨跌额</th><th>成交额</th><th>换手</th><th>量比</th><th>市盈率</th><th>主力净流入</th><th style="width:14%">操作</th></tr></thead>
    <tbody>${quotes.map(s => `
      <tr data-code="${esc(s.code)}" class="${s.code === _watchSelected ? 'active-row' : ''}" onclick="selectWatchStock('${esc(s.code)}')" style="cursor:pointer">
        <td><div class="name"><span>${esc(s.name)}</span><span class="code">${esc(s.code)}</span></div></td>
        <td class="num ${cls(s.chg)}" data-f="price">${fmt(s.price)}</td>
        <td class="num ${cls(s.chg)}" data-f="chg">${fmtPct(s.chg)}</td>
        <td class="num ${cls(s.chgAmt)}" data-f="chgAmt">${fmtSigned(s.chgAmt)}</td>
        <td class="num" data-f="amount">${fmtAmt(s.amount)}</td>
        <td class="num" data-f="turnover">${fmt(s.turnover)}%</td>
        <td class="num" data-f="volRatio">${fmt(s.volRatio)}</td>
        <td class="num" data-f="pe">${fmt(s.pe)}</td>
        <td class="num ${cls(s.mainIn)}" data-f="mainIn">${s.mainIn == null ? '--' : fmtAmt(s.mainIn)}</td>
        <td class="watch-actions"><button class="btn small ghost" onclick="event.stopPropagation();openStock({code:'${esc(s.code)}',name:'${esc(s.name)}',secid:'${esc(s.secid)}'})">详情</button><button class="btn small" onclick="event.stopPropagation();removeWatch('${esc(s.code)}')">移除</button></td>
      </tr>`).join('')}</tbody></table>`;
}

function watchBoardMetric(label, value, className = '') {
  return `<div class="board-stat"><label>${label}</label><b class="${className}">${value}</b></div>`;
}

async function selectWatchStock(code) {
  _watchSelected = code;
  $$('#watchBody tr').forEach(tr => tr.classList.toggle('active-row', tr.dataset.code === code));
  const q = _watchQuotes.find(x => x.code === code);
  const box = $('#watchBoardBody');
  if (!box || !q) return;
  const pos = q.high && q.low && q.price != null && q.high !== q.low ? Math.max(0, Math.min(100, (q.price - q.low) / (q.high - q.low) * 100)) : 0;
  box.innerHTML = `
    <div class="board-head"><div><div class="board-name">${esc(q.name)} <span class="code">${esc(q.code)}</span></div><div class="board-sub">${esc(q.industry || '所属行业待同步')} · 共享盘口</div></div>
      <b class="board-price ${cls(q.chg)}">${fmt(q.price)}</b></div>
    <div class="board-range"><span>${fmt(q.low)}</span><div class="board-range-track"><i style="left:${pos.toFixed(1)}%"></i></div><span>${fmt(q.high)}</span></div>
    <div class="board-grid">
      ${watchBoardMetric('今开', fmt(q.open), cls(q.open - q.prevClose))}
      ${watchBoardMetric('昨收', fmt(q.prevClose))}
      ${watchBoardMetric('最高', fmt(q.high), cls(q.high - q.prevClose))}
      ${watchBoardMetric('最低', fmt(q.low), cls(q.low - q.prevClose))}
      ${watchBoardMetric('涨跌幅', fmtPct(q.chg), cls(q.chg))}
      ${watchBoardMetric('涨跌额', fmtSigned(q.chgAmt), cls(q.chgAmt))}
      ${watchBoardMetric('成交额', fmtAmt(q.amount))}
      ${watchBoardMetric('成交量', fmtVol(q.vol))}
      ${watchBoardMetric('换手率', fmt(q.turnover) + '%')}
      ${watchBoardMetric('量比', fmt(q.volRatio))}
      ${watchBoardMetric('振幅', fmt(q.amp) + '%')}
      ${watchBoardMetric('市盈率', fmt(q.pe))}
      ${watchBoardMetric('总市值', fmtAmt(q.mktCap))}
      ${watchBoardMetric('流通市值', fmtAmt(q.floatCap))}
      ${watchBoardMetric('主力净流入', q.mainIn == null ? '--' : fmtAmt(q.mainIn), cls(q.mainIn))}
      ${watchBoardMetric('主力占比', q.mainPct == null ? '--' : fmt(q.mainPct) + '%', cls(q.mainPct))}
    </div>
    <div class="board-actions">
      <button class="btn primary" onclick="openStock({code:'${esc(q.code)}',name:'${esc(q.name)}',secid:'${esc(q.secid)}'})">打开个股详情</button>
      <button class="btn ghost" onclick="openStockNote('${esc(q.code)}','${esc(q.name)}')">✎ 笔记</button>
      <button class="btn ghost" onclick="go('heatmap',{mode:'watch'})">看自选热力图</button>
    </div>`;
  try {
    const stats = await API.stock(q.secid);
    if (!stats || _watchSelected !== code || !$('#watchBoardBody')) return;
    const merged = { ...q, ...stats };
    const sub = document.querySelector('.board-sub');
    if (sub && merged.industry) sub.textContent = `${merged.industry} · 共享盘口`;
    const statsBox = $('#watchBoardBody');
    if (statsBox) {
      const current = _watchQuotes.find(x => x.code === code);
      if (current) Object.assign(current, stats);
      const extra = statsBox.querySelector('.board-grid');
      if (extra) {
        extra.innerHTML = [
          watchBoardMetric('今开', fmt(merged.open), cls(merged.open - merged.prevClose)),
          watchBoardMetric('昨收', fmt(merged.prevClose)),
          watchBoardMetric('最高', fmt(merged.high), cls(merged.high - merged.prevClose)),
          watchBoardMetric('最低', fmt(merged.low), cls(merged.low - merged.prevClose)),
          watchBoardMetric('涨跌幅', fmtPct(merged.chg), cls(merged.chg)),
          watchBoardMetric('涨跌额', fmtSigned(merged.chgAmt), cls(merged.chgAmt)),
          watchBoardMetric('成交额', fmtAmt(merged.amount)),
          watchBoardMetric('成交量', fmtVol(merged.vol)),
          watchBoardMetric('换手率', fmt(merged.turnover) + '%'),
          watchBoardMetric('量比', fmt(merged.volRatio)),
          watchBoardMetric('振幅', fmt(merged.amp) + '%'),
          watchBoardMetric('市盈率', fmt(merged.pe)),
          watchBoardMetric('总市值', fmtAmt(merged.mktCap)),
          watchBoardMetric('流通市值', fmtAmt(merged.floatCap)),
          watchBoardMetric('主力净流入', merged.mainIn == null ? '--' : fmtAmt(merged.mainIn), cls(merged.mainIn)),
          watchBoardMetric('主力占比', merged.mainPct == null ? '--' : fmt(merged.mainPct) + '%', cls(merged.mainPct)),
        ].join('');
      }
    }
  } catch (e) { /* 盘口快照已足够，详情接口失败不打断 */ }
}

function updateWatchPrices(rows) {
  const table = $('#watchBody table');
  if (!table) return;
  rows.forEach(q => {
    const tr = table.querySelector(`tr[data-code="${q.code}"]`);
    if (!tr) return;
    const set = (field, html, className) => {
      const td = tr.querySelector(`[data-f="${field}"]`);
      if (!td) return;
      td.innerHTML = html;
      if (className !== undefined) td.className = 'num ' + className;
    };
    set('price', fmt(q.price), cls(q.chg));
    set('chg', fmtPct(q.chg), cls(q.chg));
    set('chgAmt', fmtSigned(q.chgAmt), cls(q.chgAmt));
    set('amount', fmtAmt(q.amount));
    set('turnover', fmt(q.turnover) + '%');
    set('pe', fmt(q.pe));
    // 腾讯批量不含主力净额，保留初始东财值；没有就显示 --
    if (q.mainIn != null) set('mainIn', fmtAmt(q.mainIn), cls(q.mainIn));
  });
  const t = $('#watchTime');
  if (t) t.textContent = '更新 ' + new Date().toLocaleTimeString('zh-CN', { hour12: false });
  if (_watchSelected) {
    const cur = _watchQuotes.find(x => x.code === _watchSelected);
    const board = $('#watchBoardBody');
    if (cur && board) {
      const price = board.querySelector('.board-price');
      if (price && cur.price != null) { price.textContent = fmt(cur.price); price.className = 'board-price ' + cls(cur.chg); }
    }
  }
}

function removeWatch(code) {
  const list = watchList();
  const item = list.find(x => x.code === code);
  Store.set('watchlist', list.filter(x => x.code !== code));
  toast('已移除自选：' + (item?.name || code));
  go('watchlist');
}

function exportWatch() {
  const list = watchList();
  if (!list.length) return toast('自选为空', 'err');
  const text = ['代码,名称', ...list.map(x => `${x.code},${x.name}`)].join('\n');
  const blob = new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '山楂卷_自选_' + fmtDate() + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('已导出自选 CSV', 'ok');
}

