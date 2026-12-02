'use strict';
/* ============================================================
   持仓股：成本 / 数量 / 盈亏 / 回本涨幅 / 持仓占比 / 持股天数
   月度盈亏日历：按当前持仓数量回溯日K，聚合每日盈亏
   ============================================================ */

let _posQuoteMap = new Map();
let _posRows = [];
let _posKlineCache = {};
let _posCalSeq = 0;
const _posCalState = {
  y: new Date().getFullYear(),
  m: new Date().getMonth(),
  initialized: false,
};

function positionRawData() {
  const raw = Store.get('positions', []);
  if (!Array.isArray(raw)) return [];
  return raw.map(p => {
    const code = String(p?.code || '').trim();
    const cost = num(p?.cost);
    const qty = num(p?.qty);
    const buyDate = /^\d{4}-\d{2}-\d{2}$/.test(String(p?.buyDate || '')) ? String(p.buyDate) : fmtDate();
    const status = p?.status === 'closed' ? 'closed' : 'open';
    const sellPrice = num(p?.sellPrice);
    const sellDate = /^\d{4}-\d{2}-\d{2}$/.test(String(p?.sellDate || '')) ? String(p.sellDate) : null;
    return {
      code,
      name: String(p?.name || code),
      // 以代码重新推导 secid，顺带修正旧数据里 5 开头 ETF 被存成 0.xxxxxx 的情况。
      secid: secidOf(code),
      cost,
      qty,
      buyDate,
      status,
      sellPrice: status === 'closed' ? sellPrice : null,
      sellDate: status === 'closed' ? sellDate : null,
      closedAt: p?.closedAt || null,
    };
  }).filter(p => /^\d{6}$/.test(p.code) && p.cost != null && p.cost > 0 && p.qty != null && p.qty > 0);
}

function positionsData() {
  return positionRawData().filter(p => p.status !== 'closed');
}

function historyPositionsData() {
  return positionRawData().filter(p => p.status === 'closed');
}

function savePositionsData(list) {
  Store.set('positions', list);
}

function positionQuote(p) {
  return _posQuoteMap.get(p.secid) || _posQuoteMap.get(p.code) || null;
}

function positionQuoteDate(q) {
  const raw = String(q?.quoteDate || '').replace(/[^0-9]/g, '');
  if (raw.length < 8) return null;
  return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
}

function positionDaysBetween(startDate, endDate) {
  const start = new Date(String(startDate || endDate || fmtDate()) + 'T00:00:00');
  const end = new Date(String(endDate || fmtDate()) + 'T00:00:00');
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  return Math.max(1, Math.round((end - start) / 86400000) + 1);
}

function positionHoldingDays(buyDate) {
  return positionDaysBetween(buyDate, fmtDate());
}

function positionDayBase(q) {
  if (!q || q.price == null) return null;
  if (q.prevClose != null && q.prevClose > 0) return q.prevClose;
  if (q.chgAmt != null) return q.price - q.chgAmt;
  return null;
}

function fmtPosMoney(v, d = 2, signed = true) {
  if (v === null || v === undefined || !Number.isFinite(+v)) return '--';
  const n = +v;
  const sign = signed ? (n > 0 ? '+' : n < 0 ? '-' : '') : (n < 0 ? '-' : '');
  const abs = Math.abs(n);
  if (abs >= 1e8) return sign + '¥' + (abs / 1e8).toFixed(2) + '亿';
  if (abs >= 1e4) return sign + '¥' + (abs / 1e4).toFixed(2) + '万';
  return sign + '¥' + abs.toFixed(d);
}

function fmtPosQty(v) {
  if (v === null || v === undefined || !Number.isFinite(+v)) return '--';
  return (+v).toLocaleString('zh-CN', { maximumFractionDigits: 2 });
}

function buildPositionRows(list) {
  const rows = list.map(p => {
    const q = positionQuote(p);
    const price = q?.price != null && Number.isFinite(+q.price) ? +q.price : null;
    const totalCost = p.cost * p.qty;
    const marketValue = price == null ? null : price * p.qty;
    const pnl = price == null ? null : (price - p.cost) * p.qty;
    const pnlPct = price == null ? null : (price / p.cost - 1) * 100;
    const dayBase = p.buyDate === fmtDate() ? p.cost : positionDayBase(q);
    const dayPnl = price == null || dayBase == null ? null : (price - dayBase) * p.qty;
    const breakEven = price == null || price <= 0 ? null : p.cost <= price ? 0 : (p.cost / price - 1) * 100;
    return {
      ...p,
      quote: q,
      price,
      totalCost,
      marketValue,
      pnl,
      pnlPct,
      dayPnl,
      breakEven,
      holdingDays: positionHoldingDays(p.buyDate),
      weight: null,
    };
  });

  const totalCost = rows.reduce((sum, r) => sum + r.totalCost, 0);
  const valued = rows.filter(r => r.marketValue != null);
  const totalMv = valued.reduce((sum, r) => sum + r.marketValue, 0);
  const valuedCost = valued.reduce((sum, r) => sum + r.totalCost, 0);
  const totalPnl = valued.reduce((sum, r) => sum + (r.pnl || 0), 0);
  const totalDay = valued.reduce((sum, r) => sum + (r.dayPnl || 0), 0);
  const pnlPct = valuedCost > 0 ? totalPnl / valuedCost * 100 : null;

  rows.forEach(r => {
    if (r.marketValue != null && totalMv > 0) r.weight = r.marketValue / totalMv * 100;
  });

  return {
    rows,
    totalCost,
    totalMv,
    totalPnl: valued.length ? totalPnl : null,
    totalDay: valued.length ? totalDay : null,
    pnlPct,
    valuedCount: valued.length,
    missingCount: rows.length - valued.length,
    dayUp: valued.filter(r => (r.dayPnl || 0) > 0).length,
    dayDown: valued.filter(r => (r.dayPnl || 0) < 0).length,
  };
}

function buildHistoryRows(list) {
  const rows = list.map(p => {
    if (p.sellPrice == null || p.sellPrice <= 0 || !p.sellDate) return null;
    const totalCost = p.cost * p.qty;
    const proceeds = p.sellPrice * p.qty;
    const pnl = (p.sellPrice - p.cost) * p.qty;
    const pnlPct = (p.sellPrice / p.cost - 1) * 100;
    return {
      ...p,
      totalCost,
      proceeds,
      pnl,
      pnlPct,
      holdingDays: positionDaysBetween(p.buyDate, p.sellDate),
    };
  }).filter(Boolean);
  return {
    rows,
    totalCost: rows.reduce((a, r) => a + r.totalCost, 0),
    totalProceeds: rows.reduce((a, r) => a + r.proceeds, 0),
    totalPnl: rows.length ? rows.reduce((a, r) => a + r.pnl, 0) : null,
    winCount: rows.filter(r => r.pnl > 0).length,
    loseCount: rows.filter(r => r.pnl < 0).length,
  };
}

function positionFilterOptions(list) {
  return list.map(p => `<option value="${esc(p.code)}">${esc(p.name)} ${esc(p.code)}</option>`).join('');
}

async function viewPositions() {
  stopWatchStream();
  const token = SZJ.token;
  const list = positionsData();
  const history = historyPositionsData();

  if (!_posCalState.initialized) {
    const today = new Date();
    _posCalState.y = today.getFullYear();
    _posCalState.m = today.getMonth();
    // 月初只有很少交易日时默认回看上月；仍可用“本月”切回。
    if (today.getDate() <= 3) {
      const prev = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      _posCalState.y = prev.getFullYear();
      _posCalState.m = prev.getMonth();
    }
    _posCalState.initialized = true;
  }

  viewRoot.innerHTML = `
    <div class="view-title"><h2>持仓股</h2><p id="posSub">${list.length ? `共 ${list.length} 只 · 记录成本与数量，自动计算浮盈和持仓结构` : '记录买入成本与数量，生成持仓盈亏与月度日历'}${history.length ? ` · 历史 ${history.length} 笔` : ''}</p></div>
    <div class="toolbar">
      <button class="btn primary" onclick="openPositionEditor()">＋ 新增持仓</button>
      <button class="btn ghost" onclick="go('positions')">刷新行情</button>
      <button class="btn ghost" onclick="exportPositions()">导出 CSV</button>
      <span class="spacer"></span>
      <span class="dim" id="posUpdated">${list.length ? '准备读取行情…' : '数据保存在本机浏览器'}</span>
    </div>
    <div class="pos-stats" id="posStats">
      <div class="stat"><label>持仓总市值</label><b id="posMv">--</b><small id="posMvSub">--</small></div>
      <div class="stat"><label>总成本</label><b id="posCost">--</b><small id="posCostSub">成本价 × 数量</small></div>
      <div class="stat"><label>历史盈亏</label><b id="posPnl">--</b><small id="posPnlSub">按现价相对成本</small></div>
      <div class="stat"><label>今日盈亏</label><b id="posDay">--</b><small id="posDaySub">按现价相对昨收</small></div>
    </div>
    <div class="panel" style="margin-top:10px">
      <div class="panel-head"><h3>持仓明细</h3><span class="sub">成本 / 数量可随时编辑，点“清仓”转入历史</span><span class="spacer"></span><span class="dim" id="posCount"></span></div>
      <div class="panel-body no-pad" id="posTableWrap">${list.length ? loadingHtml('正在读取持仓行情…') : positionTableEmptyHtml()}</div>
    </div>
    <div class="panel" style="margin-top:12px">
      <div class="panel-head"><h3>历史持仓</h3><span class="sub">已清仓 · 按卖出价计算已实现盈亏</span><span class="spacer"></span><b class="pos-realized" id="posHistoryTotal">--</b><button class="btn small ghost" onclick="exportHistoryPositions()">导出历史 CSV</button></div>
      <div class="panel-body no-pad" id="posHistoryWrap"></div>
    </div>
    <div class="panel" style="margin-top:12px">
      <div class="panel-head">
        <h3>盈亏日历</h3><span class="sub">按日聚合 · 红盈绿亏</span><span class="spacer"></span>
        <select class="pos-select" id="posCalFilter" onchange="renderPositionCalendar(SZJ.token)">
          <option value="all">全部持仓</option>${positionFilterOptions(list)}
        </select>
      </div>
      <div class="pos-cal-nav">
        <button class="btn small ghost" onclick="changePositionMonth(-1)" title="上个月">‹</button>
        <b id="posCalMonth">${_posCalState.y}年${_posCalState.m + 1}月</b>
        <button class="btn small ghost" onclick="changePositionMonth(1)" title="下个月">›</button>
        <button class="btn small ghost" onclick="positionCalendarToday()">本月</button>
        <span class="spacer"></span>
        <span class="dim" id="posCalMeta">金额（元） · 仅统计有日线的交易日</span>
      </div>
      <div id="posCalendarBody">${list.length ? loadingHtml('正在计算持仓日历…') : '<div class="empty" style="padding:44px 20px">添加持仓后，这里会按日显示盈亏。</div>'}</div>
      <div id="posCalSummary"></div>
    </div>
    <div class="pos-method">口径：持仓页“历史盈亏” =（现价 − 成本价）× 数量；今日盈亏 =（现价 − 昨收）× 数量；回本需涨 = 成本价 / 现价 − 1；持仓占比 = 个股市值 / 全部持仓市值；持股天数按自然日。历史持仓按（卖出价 − 成本价）× 数量结算已实现盈亏，不含手续费与税费；日历只回溯当前持仓，不含已清仓。</div>`;

  renderPositionSummary(buildPositionRows(list));
  renderPositionHistory();
  if (!list.length) {
    $('#posCount').textContent = '0 只';
    return;
  }

  let quotes = [];
  try {
    quotes = await API.batchQuotes(list.map(p => p.secid));
  } catch (e) {
    if (token === SZJ.token) {
      renderPositionSummary(buildPositionRows(list));
      renderPositionTable(buildPositionRows(list).rows);
      $('#posUpdated').textContent = '行情源暂不可用，当前仅显示成本数据';
    }
  }
  if (token !== SZJ.token) return;

  _posQuoteMap = new Map();
  quotes.forEach(q => {
    if (q?.secid) _posQuoteMap.set(q.secid, q);
    if (q?.code) _posQuoteMap.set(String(q.code), q);
  });
  const data = buildPositionRows(list);
  _posRows = data.rows;
  renderPositionSummary(data);
  renderPositionTable(data.rows);
  $('#posCount').textContent = `${data.rows.length} 只`;
  $('#posUpdated').textContent = `行情更新 ${new Date().toLocaleTimeString('zh-CN', { hour12: false })}`;

  if (quotes.length) {
    const noStream = new URLSearchParams(location.search).get('nostream') === '1';
    if (!noStream) startWatchStream(list.map(p => p.secid), rows => {
      if (token !== SZJ.token || SZJ.currentView !== 'positions') return;
      rows.forEach(q => {
        if (q?.secid) _posQuoteMap.set(q.secid, q);
        if (q?.code) _posQuoteMap.set(String(q.code), q);
      });
      const fresh = buildPositionRows(list);
      _posRows = fresh.rows;
      renderPositionSummary(fresh);
      renderPositionTable(fresh.rows);
      const t = $('#posUpdated');
      if (t) t.textContent = `行情更新 ${new Date().toLocaleTimeString('zh-CN', { hour12: false })}`;
    });
  }

  await renderPositionCalendar(token);
}

function positionTableEmptyHtml() {
  return `<div class="empty" style="padding:58px 20px">
    <div style="font-size:14px;color:#cfd7e5;margin-bottom:6px">还没有持仓记录</div>
    先记录一只股票的成本价、数量和买入日期；之后会自动计算历史盈亏、当日盈亏、回本涨幅和持仓占比。
    <div style="margin-top:14px"><button class="btn primary" onclick="openPositionEditor()">新增第一只持仓</button></div>
  </div>`;
}

function renderPositionSummary(data) {
  const set = (id, text, className = '') => {
    const el = $('#' + id);
    if (!el) return;
    el.textContent = text;
    el.className = className;
  };
  const hasRows = data.rows.length > 0;
  set('posMv', hasRows ? (data.valuedCount ? fmtPosMoney(data.totalMv, 2, false) : '--') : '¥0.00');
  set('posCost', hasRows ? fmtPosMoney(data.totalCost, 2, false) : '¥0.00');
  set('posPnl', data.totalPnl == null ? '--' : fmtPosMoney(data.totalPnl), data.totalPnl == null ? '' : cls(data.totalPnl));
  set('posDay', data.totalDay == null ? '--' : fmtPosMoney(data.totalDay), data.totalDay == null ? '' : cls(data.totalDay));
  set('posMvSub', hasRows
    ? `${data.rows.length} 只持仓${data.missingCount ? ` · ${data.missingCount} 只缺报价` : ''}`
    : '尚未添加持仓');
  set('posCostSub', '成本价 × 数量');
  set('posPnlSub', data.pnlPct == null ? '等待行情报价' : `${fmtPct(data.pnlPct)} · 不含已平仓`);
  set('posDaySub', data.valuedCount
    ? `涨 ${data.dayUp} 只 / 跌 ${data.dayDown} 只`
    : '等待行情报价');
}

function renderPositionTable(rows) {
  const box = $('#posTableWrap');
  if (!box) return;
  if (!rows.length) {
    box.innerHTML = positionTableEmptyHtml();
    return;
  }
  box.innerHTML = `<table class="grid pos-grid">
    <thead><tr>
      <th style="width:20%">持仓</th>
      <th style="width:9%">现价 / 成本</th>
      <th style="width:10%">数量 / 市值</th>
      <th style="width:8%">持仓占比</th>
      <th style="width:11%">历史盈亏</th>
      <th style="width:10%">今日盈亏</th>
      <th style="width:8%">回本需涨</th>
      <th style="width:7%">持股天数</th>
      <th style="width:17%">操作</th>
    </tr></thead>
    <tbody>${rows.map(positionRowHtml).join('')}</tbody>
  </table>`;
}

function renderPositionHistory() {
  const box = $('#posHistoryWrap');
  if (!box) return;
  const data = buildHistoryRows(historyPositionsData());
  const total = $('#posHistoryTotal');
  if (total) {
    total.textContent = data.totalPnl == null
      ? '暂无已清仓记录'
      : `已实现 ${fmtPosMoney(data.totalPnl)} · 盈利 ${data.winCount} / 亏损 ${data.loseCount}`;
    total.className = 'pos-realized ' + (data.totalPnl == null ? '' : cls(data.totalPnl));
  }
  if (!data.rows.length) {
    box.innerHTML = `<div class="empty-mini" style="padding:22px 12px">还没有已清仓记录。持仓明细里点“清仓”，记录卖出价后会在这里结算历史盈亏。</div>`;
    return;
  }
  box.innerHTML = `<table class="grid pos-grid pos-history-grid">
    <thead><tr>
      <th style="width:20%">股票</th>
      <th style="width:8%">数量</th>
      <th style="width:11%">成本 / 卖出</th>
      <th style="width:16%">买入 / 清仓</th>
      <th style="width:7%">持股</th>
      <th style="width:12%">已实现盈亏</th>
      <th style="width:8%">收益率</th>
      <th style="width:10%">操作</th>
    </tr></thead>
    <tbody>${data.rows.map(historyPositionRowHtml).join('')}</tbody>
  </table>`;
}

function historyPositionRowHtml(p) {
  return `<tr data-code="${esc(p.code)}">
    <td><div class="pos-name" onclick="openStock({code:'${esc(p.code)}',name:'${esc(p.name)}',secid:'${esc(p.secid)}'})" title="查看个股详情"><b>${esc(p.name)}</b><small>${esc(p.code)}</small></div></td>
    <td><div class="pos-two"><b>${fmtPosQty(p.qty)}</b><small>${fmtPosMoney(p.totalCost, 2, false)}</small></div></td>
    <td><div class="pos-two"><b>成本 ${fmt(p.cost, 3)}</b><small>卖出 ${fmt(p.sellPrice, 3)}</small></div></td>
    <td><div class="pos-two"><b>${esc(p.buyDate)}</b><small>清仓 ${esc(p.sellDate || '--')}</small></div></td>
    <td><div class="pos-two"><b>${p.holdingDays == null ? '--' : p.holdingDays}</b><small>天</small></div></td>
    <td><div class="pos-two"><b class="${cls(p.pnl)}">${fmtPosMoney(p.pnl)}</b><small>${fmtPosMoney(p.proceeds, 2, false)} 回款</small></div></td>
    <td class="${cls(p.pnlPct)}" style="font:600 12px Consolas,monospace">${fmtPct(p.pnlPct)}</td>
    <td class="pos-actions"><button class="btn small ghost" onclick="event.stopPropagation();openStockNote('${esc(p.code)}','${esc(p.name)}')">笔记</button><button class="pos-del" onclick="event.stopPropagation();removeHistoryPosition('${esc(p.code)}')">删</button></td>
  </tr>`;
}

function positionRowHtml(p) {
  const priceClass = p.quote ? cls(p.quote.chg) : 'flat';
  const weight = p.weight == null ? '--' : `${fmt(p.weight, 1)}%`;
  const weightWidth = p.weight == null ? 0 : Math.max(0, Math.min(100, p.weight));
  const pnlText = p.pnl == null ? '--' : fmtPosMoney(p.pnl);
  const pnlSub = p.pnlPct == null ? '等待报价' : fmtPct(p.pnlPct);
  const dayText = p.dayPnl == null ? '--' : fmtPosMoney(p.dayPnl);
  let breakEvenHtml = '<span class="pos-be-zero">--</span>';
  if (p.breakEven != null) {
    breakEvenHtml = p.breakEven <= 0
      ? '<span class="pos-be-zero">已回本</span>'
      : `<b class="pos-be">+${fmt(p.breakEven, 2)}%</b>`;
  }
  return `<tr data-code="${esc(p.code)}">
    <td>
      <div class="pos-name" onclick="openStock({code:'${esc(p.code)}',name:'${esc(p.name)}',secid:'${esc(p.secid)}'})" title="查看个股详情">
        <b>${esc(p.name)}</b>
        <small>${esc(p.code)} · 买入 ${esc(p.buyDate)}</small>
      </div>
    </td>
    <td><div class="pos-two"><b class="${priceClass}">${p.price == null ? '--' : fmt(p.price)}</b><small>成本 ${fmt(p.cost, 3)}</small></div></td>
    <td><div class="pos-two"><b>${fmtPosQty(p.qty)}</b><small>${p.marketValue == null ? '--' : fmtPosMoney(p.marketValue, 2, false)}</small></div></td>
    <td><div class="pos-weight-cell"><b>${weight}</b><span class="pos-weight"><i style="width:${weightWidth}%"></i></span></div></td>
    <td><div class="pos-two"><b class="${p.pnl == null ? '' : cls(p.pnl)}">${pnlText}</b><small>${pnlSub}</small></div></td>
    <td><div class="pos-two"><b class="${p.dayPnl == null ? '' : cls(p.dayPnl)}">${dayText}</b><small>${p.price == null ? '等待报价' : '现价 − 昨收'}</small></div></td>
    <td>${breakEvenHtml}</td>
    <td><div class="pos-two"><b>${p.holdingDays == null ? '--' : p.holdingDays}</b><small>天</small></div></td>
    <td class="pos-actions">
      <button class="btn small ghost" onclick="event.stopPropagation();openStockNote('${esc(p.code)}','${esc(p.name)}')">笔记</button>
      <button class="btn small ghost" onclick="event.stopPropagation();openClosePosition('${esc(p.code)}')">清仓</button>
      <button class="btn small" onclick="event.stopPropagation();openPositionEditor({id:'${esc(p.code)}'})">编辑</button>
      <button class="pos-del" onclick="event.stopPropagation();removePosition('${esc(p.code)}')">删</button>
    </td>
  </tr>`;
}

function openPositionEditor(q = {}) {
  const list = positionsData();
  const item = q.id
    ? list.find(p => p.code === String(q.id))
    : q.code ? list.find(p => p.code === String(q.code)) : null;
  const code = item?.code || q.code || '';
  const name = item?.name || q.name || '';
  const secid = item?.secid || q.secid || (code ? secidOf(code) : '');
  const title = item ? '编辑持仓' : '新增持仓';
  const today = fmtDate();
  openModal(`
    <div class="modal-head">
      <div><div class="mname">${title}</div><div class="mcode">${item ? '修改成本、数量或买入日期' : '记录一只股票的当前持仓'}</div></div>
      <span class="spacer"></span>
      <button class="modal-close" onclick="closeModal()">×</button>
    </div>
    <div class="modal-body">
      <div class="pos-form">
        <div class="field"><label>股票代码</label><input id="pfCode" inputmode="numeric" maxlength="6" placeholder="例如 600519" value="${esc(code)}" ${item ? 'readonly' : ''} onblur="fillPositionName()"></div>
        <div class="field"><label>股票名称</label><input id="pfName" placeholder="自动识别，也可手填" value="${esc(name)}"></div>
        <div class="field"><label>成本价（元 / 股）</label><input id="pfCost" type="number" min="0" step="0.001" placeholder="例如 1680.50" value="${item ? item.cost : ''}" oninput="updatePositionFormTotal()"></div>
        <div class="field"><label>持仓数量（股）</label><input id="pfQty" type="number" min="0" step="1" placeholder="例如 100" value="${item ? item.qty : ''}" oninput="updatePositionFormTotal()"></div>
        <div class="field full"><label>买入日期（用于持股天数与日历回溯）</label><input id="pfDate" type="date" max="${today}" value="${item?.buyDate || today}"></div>
      </div>
      <div class="pos-form-total" id="pfTotal">总成本：--</div>
      <div class="pos-form-tip" id="pfTip">成本价 × 数量 = 总成本。日历按当前数量回溯，若后续加减仓，历史日历会按新数量重算。</div>
      <input type="hidden" id="pfEditing" value="${esc(item?.code || '')}">
      <div class="pos-form-actions">
        <button class="btn ghost" onclick="closeModal()">取消</button>
        <button class="btn primary" id="pfSave" onclick="savePosition()">保存持仓</button>
      </div>
    </div>`, 'position-modal');
  updatePositionFormTotal();
  setTimeout(() => { const el = $('#pfCode'); if (el && !item) el.focus(); }, 40);
}

function updatePositionFormTotal() {
  const cost = num($('#pfCost')?.value);
  const qty = num($('#pfQty')?.value);
  const box = $('#pfTotal');
  if (!box) return;
  if (cost == null || qty == null || cost <= 0 || qty <= 0) {
    box.textContent = '总成本：--';
    return;
  }
  box.textContent = `总成本：${fmtPosMoney(cost * qty, 2, false)}`;
}

async function fillPositionName() {
  const code = String($('#pfCode')?.value || '').trim();
  const nameEl = $('#pfName');
  if (!nameEl || nameEl.value.trim() || !/^\d{6}$/.test(code)) return;
  const tip = $('#pfTip');
  try {
    const q = await API.stock(secidOf(code));
    if (q?.name) {
      nameEl.value = q.name;
      if (tip) tip.textContent = '已识别股票名称；填写成本价和数量后保存。';
    }
  } catch (e) {
    if (tip) tip.textContent = '名称自动识别失败，可以手动填写名称。';
  }
}

async function savePosition() {
  const editing = String($('#pfEditing')?.value || '');
  const code = String($('#pfCode')?.value || '').trim();
  let name = String($('#pfName')?.value || '').trim();
  const cost = num($('#pfCost')?.value);
  const qty = num($('#pfQty')?.value);
  const buyDate = String($('#pfDate')?.value || fmtDate());
  if (!/^\d{6}$/.test(code)) return toast('请输入 6 位股票代码', 'err');
  if (cost == null || cost <= 0) return toast('成本价必须大于 0', 'err');
  if (qty == null || qty <= 0) return toast('持仓数量必须大于 0', 'err');
  if (buyDate > fmtDate()) return toast('买入日期不能晚于今天', 'err');
  if (!name) {
    try { await fillPositionName(); } catch (e) { }
    name = String($('#pfName')?.value || '').trim();
  }
  if (!name) name = code;
  const list = positionsData();
  const duplicate = list.find(p => p.code === code && p.code !== editing);
  if (duplicate) return toast('该股票已有持仓记录，请直接编辑', 'err');
  const old = list.find(p => p.code === editing);
  const item = {
    code,
    name,
    secid: secidOf(code),
    cost,
    qty,
    buyDate,
    status: 'open',
    sellPrice: null,
    sellDate: null,
    closedAt: null,
  };
  // 编辑时原位替换，避免保存后持仓行跳到列表末尾；新增才追加。
  const nextOpen = editing && old
    ? list.map(p => p.code === editing ? item : p)
    : list.filter(p => p.code !== code).concat(item);
  const history = positionRawData().filter(p => p.status === 'closed');
  savePositionsData(nextOpen.concat(history));
  closeModal();
  toast(`已保存持仓：${name}`, 'ok');
  go('positions');
}

function removePosition(code) {
  const item = positionsData().find(p => p.code === code);
  if (!item) return;
  if (!confirm(`确定删除持仓「${item.name}」？本地记录会被移除，不影响券商账户。`)) return;
  savePositionsData(positionRawData().filter(p => p.status !== 'closed' ? p.code !== code : true));
  toast('已删除持仓：' + item.name);
  go('positions');
}

function openClosePosition(code) {
  const item = positionsData().find(p => p.code === code);
  if (!item) return;
  const q = positionQuote(item);
  const price = q?.price != null && Number.isFinite(+q.price) ? +q.price : null;
  const today = fmtDate();
  openModal(`
    <div class="modal-head">
      <div><div class="mname">清仓 ${esc(item.name)}</div><div class="mcode">${esc(item.code)} · 全部 ${fmtPosQty(item.qty)} 股</div></div>
      <span class="spacer"></span>
      <button class="modal-close" onclick="closeModal()">×</button>
    </div>
    <div class="modal-body">
      <div class="pos-form">
        <div class="field"><label>卖出价（元 / 股）</label><input id="closePrice" type="number" min="0" step="0.001" value="${price == null ? '' : fmt(price, 3)}" oninput="updateClosePreview()"></div>
        <div class="field"><label>卖出日期</label><input id="closeDate" type="date" min="${esc(item.buyDate)}" max="${today}" value="${today}" onchange="updateClosePreview()"></div>
      </div>
      <div class="pos-form-total" id="closePreview">卖出金额 / 已实现盈亏：--</div>
      <div class="pos-form-tip">清仓后这只股票会移入“历史持仓”，按卖出价结算已实现盈亏；不会影响券商账户。</div>
      <input type="hidden" id="closeCode" value="${esc(item.code)}">
      <div class="pos-form-actions">
        <button class="btn ghost" onclick="closeModal()">取消</button>
        <button class="btn primary" onclick="saveClosePosition()">确认清仓</button>
      </div>
    </div>`, 'position-modal');
  updateClosePreview();
}

function updateClosePreview() {
  const code = String($('#closeCode')?.value || '');
  const item = positionsData().find(p => p.code === code);
  const box = $('#closePreview');
  if (!item || !box) return;
  const sell = num($('#closePrice')?.value);
  if (sell == null || sell <= 0) { box.textContent = '卖出金额 / 已实现盈亏：--'; return; }
  const proceeds = sell * item.qty;
  const pnl = (sell - item.cost) * item.qty;
  box.textContent = `卖出金额 ${fmtPosMoney(proceeds, 2, false)} · 已实现盈亏 ${fmtPosMoney(pnl)}（${fmtPct((sell / item.cost - 1) * 100)}）`;
}

function saveClosePosition() {
  const code = String($('#closeCode')?.value || '');
  const item = positionsData().find(p => p.code === code);
  if (!item) return;
  const sellPrice = num($('#closePrice')?.value);
  const sellDate = String($('#closeDate')?.value || '');
  if (sellPrice == null || sellPrice <= 0) return toast('卖出价必须大于 0', 'err');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sellDate)) return toast('请选择卖出日期', 'err');
  if (sellDate < item.buyDate) return toast('卖出日期不能早于买入日期', 'err');
  if (sellDate > fmtDate()) return toast('卖出日期不能晚于今天', 'err');
  const all = positionRawData();
  const closed = { ...item, status: 'closed', sellPrice, sellDate, closedAt: new Date().toISOString() };
  savePositionsData(all.map(p => p.status !== 'closed' && p.code === code ? closed : p));
  closeModal();
  toast(`已清仓：${item.name}`, 'ok');
  go('positions');
}

function removeHistoryPosition(code) {
  const item = historyPositionsData().find(p => p.code === code);
  if (!item) return;
  if (!confirm(`确定删除历史持仓「${item.name}」？该笔已实现盈亏记录会被移除。`)) return;
  savePositionsData(positionRawData().filter(p => !(p.status === 'closed' && p.code === code)));
  toast('已删除历史持仓：' + item.name);
  go('positions');
}

function exportHistoryPositions() {
  const data = buildHistoryRows(historyPositionsData());
  if (!data.rows.length) return toast('还没有历史持仓', 'err');
  const header = ['代码', '名称', '买入日期', '清仓日期', '数量', '成本价', '卖出价', '总成本', '卖出金额', '已实现盈亏', '收益率(%)', '持股天数'];
  const csv = v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
  const lines = [header.map(csv).join(',')];
  data.rows.forEach(r => lines.push([
    r.code, r.name, r.buyDate, r.sellDate, r.qty, r.cost, r.sellPrice, r.totalCost, r.proceeds, r.pnl, r.pnlPct, r.holdingDays,
  ].map(csv).join(',')));
  const blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '山楂卷_历史持仓_' + fmtDate() + '.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1200);
  toast('已导出历史持仓 CSV', 'ok');
}

function exportPositions() {
  const list = positionsData();
  if (!list.length) return toast('还没有持仓', 'err');
  const data = buildPositionRows(list);
  const header = ['代码', '名称', '成本价', '数量', '总成本', '现价', '市值', '历史盈亏', '历史收益率(%)', '今日盈亏', '回本需涨(%)', '持仓占比(%)', '持股天数', '买入日期'];
  const csv = v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
  const lines = [header.map(csv).join(',')];
  data.rows.forEach(r => {
    lines.push([
      r.code, r.name, r.cost, r.qty, r.totalCost, r.price, r.marketValue,
      r.pnl, r.pnlPct, r.dayPnl, r.breakEven, r.weight, r.holdingDays, r.buyDate,
    ].map(csv).join(','));
  });
  const blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '山楂卷_持仓_' + fmtDate() + '.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1200);
  toast('已导出持仓 CSV', 'ok');
}

/* ---------------- 盈亏日历 ---------------- */

function changePositionMonth(delta) {
  const d = new Date(_posCalState.y, _posCalState.m + delta, 1);
  _posCalState.y = d.getFullYear();
  _posCalState.m = d.getMonth();
  renderPositionCalendar(SZJ.token);
}

function positionCalendarToday() {
  const d = new Date();
  _posCalState.y = d.getFullYear();
  _posCalState.m = d.getMonth();
  renderPositionCalendar(SZJ.token);
}

async function positionKlineRows(secid) {
  const hit = _posKlineCache[secid];
  if (hit && Date.now() - hit.t < 5 * 60 * 1000) return hit.rows;
  let rows = [];
  // 持仓日历优先走腾讯日K：本地部署环境里东财 push2his 常断连，
  // 先等它重试会让每只持仓多花 3-4 秒；腾讯日K一次可取 500 根。
  try {
    rows = await tencentKline(secid, 101, 500);
  } catch (e) { rows = []; }
  if (!rows.length) {
    try { rows = await API.kline(secid, 101, 500); } catch (e) { rows = []; }
  }
  _posKlineCache[secid] = { t: Date.now(), rows: rows || [] };
  return rows || [];
}

function positionMonthChangeFromRows(rows, y, m) {
  if (!rows || !rows.length) return null;
  const p2 = n => String(n).padStart(2, '0');
  const start = `${y}-${p2(m + 1)}-01`;
  const next = new Date(y, m + 1, 1);
  const end = fmtDate(next);
  const inMonth = rows.filter(r => r.date >= start && r.date < end);
  if (!inMonth.length) return null;
  const first = inMonth[0];
  const idx = rows.indexOf(first);
  const base = idx > 0 ? rows[idx - 1].close : first.close;
  const last = inMonth[inMonth.length - 1].close;
  if (!base || !last) return null;
  return (last / base - 1) * 100;
}

async function positionIndexMonthChange(y, m) {
  try {
    const rows = await API.indexKline('1.000001', 101, 500);
    return positionMonthChangeFromRows(rows, y, m);
  } catch (e) {
    return null;
  }
}

function positionDailyPnlMap(p, rows, q) {
  const result = {};
  if (rows && rows.length) {
    const buyDate = p.buyDate;
    let start = rows.findIndex(r => r.date >= buyDate);
    if (start < 0) start = rows.length;
    // 日线窗口起点早于买入日时，第一条没有“前收”，跳过它，避免把整段历史涨幅记在一天。
    if (buyDate < rows[0].date) start = Math.max(start, 1);
    for (let i = start; i < rows.length; i++) {
      const row = rows[i];
      if (!row || row.close == null) continue;
      let pnl = null;
      if (i === start && buyDate >= rows[0].date && row.date >= buyDate) {
        pnl = (row.close - p.cost) * p.qty;
      } else if (i > 0 && rows[i - 1]?.close != null) {
        pnl = (row.close - rows[i - 1].close) * p.qty;
      }
      if (pnl != null) result[row.date] = (result[row.date] || 0) + pnl;
    }
  }
  // 盘中当日 K 线可能还没落库，用腾讯快照的行情日期 + 昨收补齐今天。
  const qDate = positionQuoteDate(q);
  if (qDate === fmtDate() && q && q.price != null && p.buyDate <= fmtDate()) {
    const base = p.buyDate === fmtDate() ? p.cost : positionDayBase(q);
    if (base != null && base > 0) result[fmtDate()] = (q.price - base) * p.qty;
  }
  return result;
}

function positionCalendarFmt(v) {
  if (v === null || v === undefined || !Number.isFinite(+v)) return '—';
  const n = +v;
  const abs = Math.abs(n);
  const sign = n > 0 ? '+' : n < 0 ? '-' : '';
  if (abs >= 1e4) return sign + (abs / 1e4).toFixed(2) + '万';
  return sign + abs.toFixed(2);
}

function positionCalendarGrid(dayMap, y, m) {
  const today = fmtDate();
  const first = new Date(y, m, 1);
  const lastDate = new Date(y, m + 1, 0);
  const firstWeekday = first.getDay(); // 0=周日, 1=周一 ... 6=周六
  const lead = firstWeekday >= 1 && firstWeekday <= 5 ? firstWeekday - 1 : 0;
  const cells = [];
  let monthSum = 0, win = 0, loss = 0, dataDays = 0;

  for (let day = 1; day <= lastDate.getDate(); day++) {
    const d = new Date(y, m, day);
    const wd = d.getDay();
    if (wd === 0 || wd === 6) continue;
    const key = fmtDate(d);
    const has = Object.prototype.hasOwnProperty.call(dayMap, key);
    const val = has ? dayMap[key] : null;
    const future = key > today;
    const isToday = key === today;
    if (has && val != null) {
      monthSum += +val;
      dataDays++;
      if (val > 0) win++;
      else if (val < 0) loss++;
    }
    const state = !has || val == null ? 'no-data' : val > 0 ? 'pos' : val < 0 ? 'neg' : 'zero';
    const title = has && val != null
      ? `${key} 当日盈亏 ${fmtPosMoney(val)}`
      : `${key} 暂无持仓日线数据`;
    cells.push(`<div class="pos-cal-day ${state}${isToday ? ' today' : ''}${future ? ' future' : ''}" title="${esc(title)}">
      <div class="pos-cal-date"><span>${String(day).padStart(2, '0')}</span>${isToday ? '<i>今</i>' : ''}</div>
      <div class="pos-cal-value">${has && val != null ? positionCalendarFmt(val) : (future ? '' : '—')}</div>
    </div>`);
  }

  const blanks = Array(lead).fill('<div class="pos-cal-day empty"></div>');
  const tail = (5 - (lead + cells.length) % 5) % 5;
  const tailBlanks = Array(tail).fill('<div class="pos-cal-day empty"></div>');
  return {
    html: `<div class="pos-cal-week"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span></div>
      <div class="pos-calendar">${blanks.join('')}${cells.join('')}${tailBlanks.join('')}</div>`,
    monthSum,
    win,
    loss,
    dataDays,
  };
}

async function renderPositionCalendar(token = SZJ.token) {
  const box = $('#posCalendarBody');
  if (!box) return;
  const seq = ++_posCalSeq;
  const list = positionsData();
  const filter = $('#posCalFilter')?.value || 'all';
  const selected = filter === 'all' ? list : list.filter(p => p.code === filter);
  const y = _posCalState.y, m = _posCalState.m;
  const title = `${y}年${m + 1}月`;
  const titleEl = $('#posCalMonth');
  if (titleEl) titleEl.textContent = title;

  if (!selected.length) {
    box.innerHTML = '<div class="empty" style="padding:44px 20px">添加持仓后，这里会按日显示盈亏。</div>';
    const sum = $('#posCalSummary');
    if (sum) sum.innerHTML = '';
    return;
  }

  box.innerHTML = loadingHtml('正在读取日线并聚合盈亏…');
  const sumBox = $('#posCalSummary');
  if (sumBox) sumBox.innerHTML = '';
  const klines = await Promise.all(selected.map(async p => ({ p, rows: await positionKlineRows(p.secid) })));
  const indexChange = await positionIndexMonthChange(y, m);
  if (seq !== _posCalSeq || token !== SZJ.token) return;

  const dayMap = {};
  klines.forEach(({ p, rows }) => {
    const q = positionQuote(p);
    const one = positionDailyPnlMap(p, rows, q);
    Object.keys(one).forEach(date => { dayMap[date] = (dayMap[date] || 0) + one[date]; });
  });
  const grid = positionCalendarGrid(dayMap, y, m);
  box.innerHTML = grid.html + (grid.dataDays === 0 ? '<div class="pos-cal-empty">所选持仓在本月暂无可用日线数据；可切换月份或刷新行情。</div>' : '');
  const hasData = grid.dataDays > 0;
  const selectedName = filter === 'all' ? '全部持仓' : (selected[0]?.name || filter);
  if (sumBox) {
    sumBox.innerHTML = `<div class="pos-cal-summary">
      <div><label>当月收益</label><b class="${hasData ? cls(grid.monthSum) : ''}">${hasData ? fmtPosMoney(grid.monthSum) : '--'}</b></div>
      <div><label>盈利 / 亏损天数</label><b><span class="up">${grid.win}</span><i> / </i><span class="down">${grid.loss}</span></b></div>
      <div><label>上证指数</label><b class="${indexChange == null ? '' : cls(indexChange)}">${indexChange == null ? '--' : fmtPct(indexChange)}</b></div>
      <div><label>统计口径</label><b class="pos-cal-meta">${esc(selectedName)} · ${grid.dataDays} 个有数据交易日</b></div>
    </div>`;
  }
}
