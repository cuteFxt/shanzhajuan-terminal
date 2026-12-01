'use strict';
/* ============================================================
   热力图 / 相对轮动 / 资金监控 / 筛选器
   ============================================================ */

function heatColor(chg) {
  const v = clamp(chg || 0, -9, 9);
  if (v > 0) return `rgba(239,77,77,${(0.18 + Math.min(1, v / 8) * 0.72).toFixed(3)})`;
  if (v < 0) return `rgba(23,181,121,${(0.16 + Math.min(1, -v / 8) * 0.68).toFixed(3)})`;
  return 'rgba(58,67,79,.85)';
}

let _heatState = { kind: 'industry' };

function heatNotice(text) {
  setChart('heatChart', baseOption({
    title: { text, left: 'center', top: 'middle', textStyle: { color: '#6f7b8e', fontSize: 12 } },
  }));
}

async function viewHeatmap(params = {}) {
  const token = SZJ.token;
  _heatState.kind = params.kind || _heatState.kind || 'industry';
  viewRoot.innerHTML = `
    <div class="view-title"><h2>热力图</h2><p>面积=成交额，颜色=涨跌幅 · 红涨绿跌</p></div>
    <div class="toolbar">
      <div class="seg" id="heatKind"><button data-k="industry" class="${_heatState.kind === 'industry' ? 'active' : ''}">行业板块</button><button data-k="concept" class="${_heatState.kind === 'concept' ? 'active' : ''}">概念板块</button></div>
      <button class="btn ghost" id="heatBack" style="display:none" onclick="viewHeatmap()">← 返回板块全景</button>
      <span class="spacer"></span>
      <div class="heat-legend"><span>跌</span><i style="background:#0f7d57"></i><i style="background:#1f3a33"></i><i style="background:#39424f"></i><i style="background:#5b2a2f"></i><i style="background:#c93a3f"></i><span>涨</span></div>
    </div>
    <div class="heat-layout">
      <div class="panel"><div class="panel-head"><h3 id="heatTitle">板块全景</h3><span class="sub" id="heatSub">点击板块可下钻成分股</span></div><div class="panel-body" style="padding:0"><div id="heatChart"></div></div></div>
      <div class="heat-side">
        <div class="panel"><div class="panel-head"><h3>成交额居前</h3><span class="sub" id="heatCount"></span></div><div class="panel-body no-pad"><div class="heat-stock-table" id="heatList">${loadingHtml()}</div></div></div>
        <div class="panel"><div class="panel-head"><h3>怎么用</h3></div><div class="panel-body" style="font-size:11px;color:var(--muted);line-height:1.75">
          颜色越红代表涨幅越大，越绿代表跌幅越大；方块面积代表成交额。<br>点击任一板块进入成分股热力图，再点个股查看分时与K线。
        </div></div>
      </div>
    </div>`;

  $$('#heatKind button').forEach(b => b.onclick = () => { viewHeatmap({ kind: b.dataset.k }); });

  if (params.board) {
    _heatState.kind = _heatState.kind;
    await renderBoardHeat(params.board, params.name || params.board, token);
  } else {
    await renderSectorHeat(_heatState.kind, token);
  }
}

async function renderSectorHeat(kind, token) {
  if (!$('#heatChart')) return;
  $('#heatBack').style.display = 'none';
  $('#heatTitle').textContent = kind === 'concept' ? '概念板块 · 热力图' : '行业板块 · 热力图';
  $('#heatSub').textContent = '面积=成交额 · 颜色=涨跌幅 · 点击下钻';
  $('#heatList').innerHTML = loadingHtml();
  heatNotice('板块数据加载中…');
  try {
    const list = await API.sectors(kind, 100, 'f6');
    if (token !== SZJ.token || !$('#heatChart')) return;
    const items = list.filter(x => x.amount && x.amount > 0).slice(0, 90);
    if (!items.length) {
      heatNotice('该分类暂无成交额数据');
      $('#heatList').innerHTML = emptyHtml('该分类暂无成交额数据');
      $('#heatCount').textContent = '共 0 个板块';
      return;
    }
    _heatState.list = items;
    const option = baseOption({
      tooltip: { trigger: 'item', backgroundColor: 'rgba(14,20,30,.95)', borderColor: '#2b374a', textStyle: { color: '#dfe6f2', fontSize: 11 }, formatter: p => { const d = p.data; return `<b>${esc(d.name)}</b><br>涨跌幅 ${fmtPct(d.chg)}<br>成交额 ${fmtAmt(d.value)}<br>上涨 ${d.up == null ? '--' : d.up} 家 / 下跌 ${d.down == null ? '--' : d.down} 家<br><span style="color:#7f8b9f">点击下钻成分股</span>`; } },
      series: [{
        type: 'treemap', left: 0, right: 0, top: 0, bottom: 0, roam: false, nodeClick: false,
        breadcrumb: { show: false }, width: '100%', height: '100%',
        label: { show: true, formatter: p => `${p.name}\n${fmtPct(p.data.chg)}`, color: '#fff', fontSize: 11, lineHeight: 16, overflow: 'truncate' },
        upperLabel: { show: false },
        itemStyle: { borderColor: '#0b0f15', borderWidth: 2, gapWidth: 2 },
        emphasis: { itemStyle: { borderColor: '#ffffff55' } },
        data: items.map(s => ({ name: s.name, value: Math.max(1, s.amount || 1), chg: s.chg, code: s.code, up: s.upCount, down: s.downCount, itemStyle: { color: heatColor(s.chg) } })),
      }],
    });
    const chart = setChart('heatChart', option);
    if (chart) {
      chart.off('click');
      chart.on('click', p => { if (p.data?.code) viewHeatmap({ board: p.data.code, name: p.data.name }); });
    }
    $('#heatCount').textContent = `共 ${items.length} 个板块`;
    $('#heatList').innerHTML = items.slice(0, 12).map((s, i) => `
      <div class="list-row" onclick="viewHeatmap({board:'${esc(s.code)}',name:'${esc(s.name)}'})">
        <span class="rk">${i + 1}</span><span class="nm">${esc(s.name)}</span>
        <span class="vl ${cls(s.chg)}">${fmtPct(s.chg)}</span>
      </div>`).join('');
  } catch (e) {
    if (token === SZJ.token) {
      heatNotice('板块数据加载失败');
      $('#heatList').innerHTML = emptyHtml('板块数据加载失败：' + e.message);
      toast('热力图加载失败：' + e.message, 'err');
    }
  }
}

async function renderBoardHeat(code, name, token) {
  if (!$('#heatChart')) return;
  $('#heatBack').style.display = '';
  $('#heatTitle').textContent = name + ' · 成分股热力图';
  $('#heatSub').textContent = '面积=成交额 · 颜色=涨跌幅 · 点击查看个股';
  $('#heatList').innerHTML = loadingHtml();
  heatNotice('成分股加载中…');
  try {
    const list = await API.boardStocks(code, 100);
    if (token !== SZJ.token || !$('#heatChart')) return;
    const items = list.filter(x => x.amount && x.amount > 0).slice(0, 90);
    if (!items.length) {
      heatNotice('该板块暂无成分股数据');
      $('#heatList').innerHTML = emptyHtml('该板块暂无成分股数据');
      return;
    }
    const option = baseOption({
      tooltip: { trigger: 'item', backgroundColor: 'rgba(14,20,30,.95)', borderColor: '#2b374a', textStyle: { color: '#dfe6f2', fontSize: 11 }, formatter: p => { const d = p.data; return `<b>${esc(d.name)}</b> ${d.code}<br>涨跌幅 ${fmtPct(d.chg)}<br>成交额 ${fmtAmt(d.value)}<br>换手 ${fmt(d.turnover)}%`; } },
      series: [{
        type: 'treemap', left: 0, right: 0, top: 0, bottom: 0, roam: false, nodeClick: false,
        breadcrumb: { show: false }, width: '100%', height: '100%',
        label: { show: true, formatter: p => p.data?.cancel ? '' : `${p.name}\n${fmtPct(p.data.chg)}`, color: '#fff', fontSize: 10, lineHeight: 14, overflow: 'truncate' },
        itemStyle: { borderColor: '#0b0f15', borderWidth: 2, gapWidth: 2 },
        data: items.map(s => ({ name: s.name, value: Math.max(1, s.amount || 1), chg: s.chg, code: s.code, secid: s.secid, turnover: s.turnover, itemStyle: { color: heatColor(s.chg) } })),
      }],
    });
    const chart = setChart('heatChart', option);
    if (chart) {
      chart.off('click');
      chart.on('click', p => { if (p.data?.code) openStock({ code: p.data.code, name: p.data.name, secid: p.data.secid }); });
    }
    $('#heatCount').textContent = '成交额前 90 只';
    $('#heatList').innerHTML = items.slice(0, 12).map((s, i) => `
      <div class="list-row" onclick="openStock({code:'${esc(s.code)}',name:'${esc(s.name)}',secid:'${esc(s.secid)}'})">
        <span class="rk">${i + 1}</span><span class="nm">${esc(s.name)} <span class="cd">${esc(s.code)}</span></span>
        <span class="vl ${cls(s.chg)}">${fmtPct(s.chg)}</span>
      </div>`).join('');
  } catch (e) {
    if (token === SZJ.token) {
      heatNotice('成分股加载失败');
      $('#heatList').innerHTML = emptyHtml('成分股加载失败：' + e.message);
      toast('成分股加载失败：' + e.message, 'err');
    }
  }
}

/* ---------------- 相对轮动 ---------------- */
let _rotationCache = null;

function rotationTimeout(promise, ms, msg) {
  let timer = 0;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(msg)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function rotationMessage(msg) {
  const opt = baseOption({
    title: { text: msg, left: 'center', top: 'middle', textStyle: { color: '#ef8a7a', fontSize: 12 } },
    xAxis: { show: false }, yAxis: { show: false }, series: [],
  });
  setChart('rotationChart', opt);
  setChart('rotationScatter', opt);
}

async function viewRotation(params = {}) {
  const token = SZJ.token;
  const force = !!params.force;
  viewRoot.innerHTML = `
    <div class="view-title"><h2>相对轮动</h2><p>板块相对上证指数的强弱 · RS = 板块累计涨幅 − 上证累计涨幅</p></div>
    <div class="toolbar">
      <button class="btn" onclick="viewRotation({force:true})">重新计算</button>
      <span class="result-meta" id="rotTime">取成交额前 30 的行业板块 · 60 个交易日</span>
      <span class="spacer"></span>
      <span class="tag">RS20 > 0 且 RS5 > 0：持续强势</span>
    </div>
    <div class="rotation-grid">
      <div class="panel"><div class="panel-head"><h3>相对强弱走势</h3><span class="sub">TOP6 + 上证基准</span></div><div class="panel-body" style="padding:0"><div id="rotationChart">${loadingHtml()}</div></div></div>
      <div class="panel"><div class="panel-head"><h3>轮动象限</h3><span class="sub">X=20日超额 · Y=5日超额</span></div><div class="panel-body" style="padding:0"><div id="rotationScatter">${loadingHtml()}</div></div></div>
    </div>
    <div class="panel">
      <div class="panel-head"><h3>板块相对强弱排行</h3><span class="sub">按 20 日超额排序</span><span class="spacer"></span><button class="link" onclick="go('heatmap')">看热力图</button></div>
      <div class="panel-body no-pad"><table class="grid" id="rotationTable">
        <thead><tr><th style="width:26%">板块</th><th>今日</th><th>5日</th><th>20日</th><th>60日</th><th>RS5</th><th>RS20</th><th>RS60</th><th>成交额</th><th>领涨股</th></tr></thead>
        <tbody><tr><td colspan="10" class="dim" style="text-align:center">加载中…</td></tr></tbody>
      </table></div>
      <div class="rotation-note">RS 为正表示跑赢上证，为负表示跑输。短期 RS5 向上、中期 RS20 同时为正，通常代表资金持续流入；RS20 高但 RS5 转负，需警惕高位走弱。数据为公开行情计算，不构成投资建议。</div>
    </div>`;

  if (!force && _rotationCache && Date.now() - _rotationCache.t < 300000) {
    renderRotation(_rotationCache.data);
    return;
  }

  try {
    // 轮动必须用东财板块代码（BKxxxx）才能取日线；腾讯板块只有当日行情
    const sectors = (await rotationTimeout(API.sectorsEastmoney('industry', 40, 'f6'), 8000, '板块列表加载超时')).filter(x => x.amount && x.code);
    const usable = sectors;
    if (!usable.length) throw new Error('板块日线源限流，轮动暂不可用；稍后刷新或等东财恢复');
    const queue = usable.slice(0, 30);
    const [indexK, klineMap] = await rotationTimeout(Promise.all([
      API.indexKline(BENCH, 101, 80),
      API.boardKlineBatch(queue.map(x => x.code), 80),
    ]), 20000, '板块日线加载超时');
    if (!Object.keys(klineMap || {}).length) throw new Error('板块日线备用源无数据');
    const results = [];
    queue.forEach(s => {
      const k = (klineMap && klineMap[s.code]) || [];
      if (k.length > 20 && indexK.length > 20) results.push(buildRotationRow(s, k, indexK));
    });
    if (!results.length) throw new Error('板块日线数据不足，轮动暂不可用');
    if (token !== SZJ.token) return;
    results.sort((a, b) => b.rs20 - a.rs20);
    const data = { list: results, indexK, klineDate: results[0]?.klineDate || '' };
    _rotationCache = { t: Date.now(), data };
    renderRotation(data);
  } catch (e) {
    if (token === SZJ.token) {
      const tb = $('#rotationTable tbody');
      if (tb) tb.innerHTML = `<tr><td colspan="10" class="dim" style="text-align:center">加载失败：${esc(e.message)}</td></tr>`;
      const meta = $('#rotTime');
      if (meta) meta.textContent = '加载失败 · 可点击“重新计算”重试';
      rotationMessage('加载失败：' + e.message);
    }
  }
}

function pctChange(arr, n) {
  if (!arr || arr.length <= n) return null;
  const a = arr[arr.length - 1 - n], b = arr[arr.length - 1];
  return a ? (b / a - 1) * 100 : null;
}

function buildRotationRow(sector, k, idxK) {
  const n = Math.min(k.length, idxK.length, 60);
  const sc = k.slice(-n).map(x => x.close);
  const ic = idxK.slice(-n).map(x => x.close);
  const ret5 = pctChange(sc, 5), ret20 = pctChange(sc, 20), ret60 = pctChange(sc, Math.min(59, n - 1));
  const idx5 = pctChange(ic, 5), idx20 = pctChange(ic, 20), idx60 = pctChange(ic, Math.min(59, n - 1));
  const rel = [];
  const baseS = sc[0], baseI = ic[0];
  for (let i = 0; i < n; i++) rel.push(+((sc[i] / baseS) / (ic[i] / baseI) * 100).toFixed(2));
  return {
    code: sector.code, name: sector.name, chg: sector.chg, amount: sector.amount, leadStock: sector.leadStock,
    klineDate: k[k.length - 1]?.date || '',
    ret5, ret20, ret60,
    rs5: ret5 == null || idx5 == null ? null : ret5 - idx5,
    rs20: ret20 == null || idx20 == null ? null : ret20 - idx20,
    rs60: ret60 == null || idx60 == null ? null : ret60 - idx60,
    rel,
  };
}

function renderRotation(data) {
  const list = data.list;
  if (!$('#rotationTable')) return;
  const klineDate = data.klineDate || (data.indexK && data.indexK.length ? data.indexK[data.indexK.length - 1].date : '');
  $('#rotTime').textContent = `取成交额前 30 的行业板块 · 日线截至 ${klineDate || guessTradeDate()} · ${guessTradeDate()} 更新`;
  $('#rotationTable tbody').innerHTML = list.map((s, i) => `
    <tr onclick="viewHeatmap({board:'${esc(s.code)}',name:'${esc(s.name)}'})" style="cursor:pointer">
      <td><span class="rank-badge ${i < 3 ? 'top' : ''}">${i + 1}</span> ${esc(s.name)}</td>
      <td class="num ${cls(s.chg)}">${fmtPct(s.chg)}</td>
      <td class="num ${cls(s.ret5)}">${fmtPct(s.ret5)}</td>
      <td class="num ${cls(s.ret20)}">${fmtPct(s.ret20)}</td>
      <td class="num ${cls(s.ret60)}">${fmtPct(s.ret60)}</td>
      <td class="num ${cls(s.rs5)}">${fmtSigned(s.rs5)}</td>
      <td class="num ${cls(s.rs20)}">${fmtSigned(s.rs20)}</td>
      <td class="num ${cls(s.rs60)}">${fmtSigned(s.rs60)}</td>
      <td class="num">${fmtAmt(s.amount)}</td>
      <td class="dim">${esc(s.leadStock || '--')}</td>
    </tr>`).join('');

  const top = list.slice(0, 6);
  const colors = ['#ef4d4d', '#f0b429', '#4c8dff', '#a78bfa', '#17b579', '#f97316'];
  const xData = top[0]?.rel ? top[0].rel.map((_, i) => '') : [];
  setChart('rotationChart', baseOption({
    tooltip: { trigger: 'axis', backgroundColor: 'rgba(14,20,30,.95)', borderColor: '#2b374a', textStyle: { color: '#dfe6f2', fontSize: 11 }, valueFormatter: v => fmt(v, 1) },
    legend: { top: 4, left: 10, itemWidth: 8, itemHeight: 8, textStyle: { color: '#9aa6b8', fontSize: 10 } },
    grid: { left: 10, right: 14, top: 34, bottom: 14, containLabel: true },
    xAxis: { type: 'category', data: xData, boundaryGap: false, axisLine: AXIS.axisLine, axisLabel: { show: false }, splitLine: { show: false } },
    yAxis: { type: 'value', scale: true, axisLabel: { color: '#7f8b9f', fontSize: 10 }, splitLine: { lineStyle: { color: '#18202d' } } },
    series: [
      ...top.map((s, i) => ({ name: s.name, type: 'line', data: s.rel, showSymbol: false, smooth: true, itemStyle: { color: colors[i] }, lineStyle: { width: 1.6, color: colors[i] }, emphasis: { focus: 'series' } })),
      { name: '上证指数', type: 'line', data: data.indexK.slice(-(top[0]?.rel.length || 0)).map((_, i, arr) => +(arr[i].close / arr[0].close * 100).toFixed(2)), showSymbol: false, itemStyle: { color: '#5f6c80' }, lineStyle: { width: 1.2, color: '#5f6c80', type: 'dashed' }, emphasis: { focus: 'series' } },
    ],
  }));

  const quadrants = [
    { name: '双强', color: '#ef4d4d' },
    { name: '中强/短弱', color: '#f0b429' },
    { name: '短强/中弱', color: '#4c8dff' },
    { name: '双弱', color: '#17b579' },
  ];
  const scatterData = list.map((s, i) => {
    const rs20 = s.rs20 || 0, rs5 = s.rs5 || 0;
    const cat = rs20 > 0 && rs5 > 0 ? 0 : rs20 > 0 ? 1 : rs5 > 0 ? 2 : 3;
    return { name: s.name, value: [rs20, rs5], chg: s.chg, cat, label: { show: i < 10 } };
  });
  setChart('rotationScatter', baseOption({
    tooltip: { trigger: 'item', backgroundColor: 'rgba(14,20,30,.95)', borderColor: '#2b374a', textStyle: { color: '#dfe6f2', fontSize: 11 }, formatter: p => `<b>${esc(p.data.name)}</b><br>RS20 ${fmtSigned(p.data.value[0])}<br>RS5 ${fmtSigned(p.data.value[1])}<br>今日 ${fmtPct(p.data.chg)}` },
    legend: { top: 4, left: 10, width: '96%', itemWidth: 8, itemHeight: 8, textStyle: { color: '#9aa6b8', fontSize: 10 }, data: quadrants.map(q => q.name) },
    grid: { left: 12, right: 18, top: 34, bottom: 18, containLabel: true },
    xAxis: { type: 'value', name: 'RS20', nameTextStyle: { color: '#7f8b9f', fontSize: 10 }, axisLabel: { color: '#7f8b9f', fontSize: 10 }, splitLine: { lineStyle: { color: '#18202d' } }, axisLine: { lineStyle: { color: '#263043' } } },
    yAxis: { type: 'value', name: 'RS5', nameTextStyle: { color: '#7f8b9f', fontSize: 10 }, axisLabel: { color: '#7f8b9f', fontSize: 10 }, splitLine: { lineStyle: { color: '#18202d' } }, axisLine: { lineStyle: { color: '#263043' } } },
    series: quadrants.map((q, qi) => ({
      name: q.name, type: 'scatter', symbolSize: 12,
      data: scatterData.filter(d => d.cat === qi),
      itemStyle: { color: q.color },
      label: { show: false, formatter: p => p.data.name, position: 'right', color: '#8f9bb0', fontSize: 9 },
      markLine: { silent: true, symbol: 'none', lineStyle: { color: '#3a465a', type: 'dashed' }, data: [{ xAxis: 0 }, { yAxis: 0 }] },
      emphasis: { label: { show: true, color: '#fff' } },
    })),
  }));
}

/* ---------------- 资金监控 ---------------- */
let _fundKind = 'stock';

async function viewFund(kind) {
  if (typeof kind !== 'string') kind = null;
  const token = SZJ.token;
  _fundKind = kind || _fundKind || 'stock';
  viewRoot.innerHTML = `
    <div class="view-title"><h2>资金监控</h2><p>主力净流入 = 超大单 + 大单 · 数据源东方财富</p></div>
    <div class="toolbar">
      <div class="seg" id="fundSeg">
        <button data-k="stock" class="${_fundKind === 'stock' ? 'active' : ''}">个股</button>
        <button data-k="industry" class="${_fundKind === 'industry' ? 'active' : ''}">行业</button>
        <button data-k="concept" class="${_fundKind === 'concept' ? 'active' : ''}">概念</button>
      </div>
      <span class="spacer"></span><span class="result-meta" id="fundTime"></span>
    </div>
    <div class="panel" style="margin-bottom:12px">
      <div class="fund-sum" id="fundSum"><span>加载中…</span></div>
      <div id="fundChart" style="height:340px"></div>
    </div>
    <div class="panel">
      <div class="panel-head"><h3>净流入排行</h3><span class="sub">Top50 · 按主力净额</span><span class="spacer"></span><button class="link" onclick="viewFund()">刷新</button></div>
      <div class="panel-body no-pad"><table class="grid" id="fundTable"><thead><tr><th style="width:26%">名称</th><th>最新</th><th>涨跌幅</th><th>主力净额</th><th>主力占比</th><th>成交额</th><th>换手</th><th>所属行业</th></tr></thead><tbody><tr><td colspan="8" class="dim" style="text-align:center">加载中…</td></tr></tbody></table></div>
    </div>`;
  $$('#fundSeg button').forEach(b => b.onclick = () => viewFund(b.dataset.k));
  try {
    let rows;
    if (_fundKind === 'stock') rows = (await API.quotes(A_FS, { fid: 'f62', pz: 50, po: 1, fields: QUOTE_FIELDS })).list;
    else rows = await API.sectors(_fundKind, 50, 'f62');
    if (token !== SZJ.token) return;
    const pos = rows.filter(x => (x.mainIn || 0) > 0).reduce((a, x) => a + x.mainIn, 0);
    const neg = rows.filter(x => (x.mainIn || 0) < 0).reduce((a, x) => a + x.mainIn, 0);
    const topIn = rows.filter(x => (x.mainIn || 0) > 0).slice(0, 10);
    const topOut = rows.filter(x => (x.mainIn || 0) < 0).slice(-10).reverse();
    $('#fundSum').innerHTML = `<span>样本净流入合计 <b class="up">${fmtAmt(pos)}</b></span><span>样本净流出合计 <b class="down">${fmtAmt(neg)}</b></span><span>净额榜首 <b>${esc(rows[0]?.name || '--')}</b></span><span>更新 ${new Date().toLocaleTimeString('zh-CN', { hour12: false })}</span>`;

    const bars = [...topIn, ...topOut].reverse();
    setChart('fundChart', baseOption({
      tooltip: { trigger: 'axis', backgroundColor: 'rgba(14,20,30,.95)', borderColor: '#2b374a', textStyle: { color: '#dfe6f2', fontSize: 11 }, formatter: p => `${p[0].name}<br>主力净额 ${fmtAmt(p[0].value * 1e8)}` },
      grid: { left: 10, right: 16, top: 12, bottom: 12, containLabel: true },
      xAxis: { type: 'value', axisLabel: { color: '#7f8b9f', fontSize: 10, formatter: v => v + '亿' }, splitLine: { lineStyle: { color: '#18202d' } }, axisLine: { show: false } },
      yAxis: { type: 'category', data: bars.map(x => x.name), axisLabel: { color: '#aab4c5', fontSize: 10 }, axisLine: { lineStyle: { color: '#263043' } }, splitLine: { show: false } },
      series: [{ type: 'bar', data: bars.map(x => ({ value: +(((x.mainIn || 0) / 1e8).toFixed(2)), itemStyle: { color: (x.mainIn || 0) >= 0 ? '#ef4d4d' : '#17b579', borderRadius: 2 } })), barMaxWidth: 12 }],
    }));

    $('#fundTime').textContent = (_fundKind === 'stock' ? '全市场个股' : _fundKind === 'industry' ? '行业板块' : '概念板块') + ' · ' + guessTradeDate();
    $('#fundTable tbody').innerHTML = rows.map(s => `
      <tr onclick="${_fundKind === 'stock' ? `openStock({code:'${esc(s.code)}',name:'${esc(s.name)}',secid:'${esc(s.secid)}'})` : `viewHeatmap({board:'${esc(s.code)}',name:'${esc(s.name)}'})`}" style="cursor:pointer">
        <td><div class="name"><span>${esc(s.name)}</span>${_fundKind === 'stock' ? `<span class="code">${esc(s.code)}</span>` : ''}</div></td>
        <td class="num ${cls(s.chg)}">${_fundKind === 'stock' ? fmt(s.price) : '--'}</td>
        <td class="num ${cls(s.chg)}">${fmtPct(s.chg)}</td>
        <td class="num ${cls(s.mainIn)}">${s.mainIn == null ? '--' : fmtAmt(s.mainIn)}</td>
        <td class="num ${cls(s.mainPct)}">${s.mainPct == null ? '--' : fmt(s.mainPct) + '%'}</td>
        <td class="num">${fmtAmt(s.amount)}</td>
        <td class="num">${_fundKind === 'stock' ? fmt(s.turnover) + '%' : (s.upCount == null ? '--' : s.upCount + '涨')}</td>
        <td class="dim">${_fundKind === 'stock' ? esc(s.industry || '--') : esc(s.leadStock || '--')}</td>
      </tr>`).join('');
  } catch (e) {
    if (token === SZJ.token) {
      if (_fundKind === 'stock') {
        toast('个股资金流接口限流，已切到行业资金', 'warn');
        return viewFund('industry');
      }
      toast('资金数据加载失败：' + e.message, 'err');
    }
  }
}

/* ---------------- 筛选器 ---------------- */
let _screenRows = [];

async function viewScreener() {
  const token = SZJ.token;
  viewRoot.innerHTML = `
    <div class="view-title"><h2>筛选器</h2><p>全市场条件选股 · 首次加载约需 10~20 秒</p></div>
    <div class="panel" style="margin-bottom:12px">
      <div class="panel-head"><h3>筛选条件</h3><span class="sub">留空表示不限 · 市值/成交额单位为亿元</span></div>
      <div class="screener-form">
        <div class="form-grid five">
          <div class="field"><label>涨跌幅 ≥ (%)</label><input id="fChgMin" type="number" step="0.1" value="3"></div>
          <div class="field"><label>涨跌幅 ≤ (%)</label><input id="fChgMax" type="number" step="0.1" placeholder="不限"></div>
          <div class="field"><label>换手率 ≥ (%)</label><input id="fToMin" type="number" step="0.1" value="5"></div>
          <div class="field"><label>换手率 ≤ (%)</label><input id="fToMax" type="number" step="0.1" placeholder="不限"></div>
          <div class="field"><label>量比 ≥</label><input id="fVrMin" type="number" step="0.1" placeholder="不限"></div>
          <div class="field"><label>市盈率 ≤</label><input id="fPeMax" type="number" step="1" placeholder="不限"></div>
          <div class="field"><label>流通市值 ≥ (亿)</label><input id="fCapMin" type="number" step="1" value="20"></div>
          <div class="field"><label>流通市值 ≤ (亿)</label><input id="fCapMax" type="number" step="1" value="500"></div>
          <div class="field"><label>成交额 ≥ (亿)</label><input id="fAmtMin" type="number" step="0.1" placeholder="不限"></div>
          <div class="field"><label>主力净流入 ≥ (亿)</label><input id="fMainMin" type="number" step="0.1" value="0"></div>
          <div class="field"><label>行业包含</label><input id="fIndustry" type="text" placeholder="如：半导体"></div>
          <div class="field"><label>板块</label><select id="fBoard"><option value="all">全部A股</option><option value="sh">沪市主板</option><option value="sz">深市主板</option><option value="cyb">创业板</option><option value="kcb">科创板</option><option value="bj">北交所</option></select></div>
          <div class="field"><label>排除 ST</label><select id="fNoSt"><option value="1">是</option><option value="0">否</option></select></div>
          <div class="field"><label>&nbsp;</label><button class="btn primary" id="btnScreen" onclick="runScreener()">开始筛选</button></div>
        </div>
        <div class="screener-actions">
          <div class="progress-line" id="screenProgress"><i></i></div>
          <span class="result-meta" id="screenMeta">尚未执行</span>
          <span class="spacer"></span>
          <button class="btn ghost" onclick="exportScreen()">导出结果 CSV</button>
        </div>
      </div>
    </div>
    <div class="panel">
      <div class="panel-head"><h3>筛选结果</h3><span class="sub" id="screenCount">--</span><span class="spacer"></span><span class="dim" id="screenTime"></span></div>
      <div class="panel-body no-pad"><div class="screener-table" id="screenResult">${emptyHtml('设置条件后点击“开始筛选”')}</div></div>
    </div>`;
  // 缓存过则直接出结果
  if (_fullCache && _screenRows.length) {
    $('#screenMeta').textContent = '已加载全市场缓存';
    renderScreenRows(_screenRows);
  }
}

function matchBoard(code, board) {
  const c = String(code);
  if (board === 'sh') return c.startsWith('60') || c.startsWith('68');
  if (board === 'sz') return c.startsWith('00');
  if (board === 'cyb') return c.startsWith('30');
  if (board === 'kcb') return c.startsWith('68');
  if (board === 'bj') return c.startsWith('8') || c.startsWith('4') || c.startsWith('92');
  return true;
}

async function runScreener() {
  const btn = $('#btnScreen');
  const prog = $('#screenProgress');
  const bar = $('#screenProgress i');
  const meta = $('#screenMeta');
  if (!btn) return;
  btn.disabled = true;
  prog.classList.add('show');
  bar.style.width = '0%';
  meta.textContent = '正在加载全市场行情…';
  try {
    const all = await fullMarket((got, total) => {
      const pct = total ? Math.min(99, got / total * 100) : 0;
      bar.style.width = pct + '%';
      meta.textContent = `已加载 ${got} / ${total} 只…`;
    });
    const fChgMin = num($('#fChgMin').value), fChgMax = num($('#fChgMax').value);
    const fToMin = num($('#fToMin').value), fToMax = num($('#fToMax').value);
    const fVrMin = num($('#fVrMin').value), fPeMax = num($('#fPeMax').value);
    const fCapMin = num($('#fCapMin').value), fCapMax = num($('#fCapMax').value);
    const fAmtMin = num($('#fAmtMin').value), fMainMin = num($('#fMainMin').value);
    const industry = ($('#fIndustry').value || '').trim();
    const board = $('#fBoard').value, noSt = $('#fNoSt').value === '1';

    const rows = all.filter(s => {
      if (s.chg == null || s.price == null) return false;
      if (fChgMin != null && s.chg < fChgMin) return false;
      if (fChgMax != null && s.chg > fChgMax) return false;
      if (fToMin != null && (s.turnover == null || s.turnover < fToMin)) return false;
      if (fToMax != null && (s.turnover == null || s.turnover > fToMax)) return false;
      if (fVrMin != null && (s.volRatio == null || s.volRatio < fVrMin)) return false;
      if (fPeMax != null && (s.pe == null || s.pe <= 0 || s.pe > fPeMax)) return false;
      if (fCapMin != null && (s.floatCap == null || s.floatCap / 1e8 < fCapMin)) return false;
      if (fCapMax != null && (s.floatCap == null || s.floatCap / 1e8 > fCapMax)) return false;
      if (fAmtMin != null && (s.amount == null || s.amount / 1e8 < fAmtMin)) return false;
      if (fMainMin != null && s.source !== 'sina' && (s.mainIn == null || s.mainIn / 1e8 < fMainMin)) return false;
      if (industry && !(s.industry || '').includes(industry)) return false;
      if (!matchBoard(s.code, board)) return false;
      if (noSt && /ST/i.test(s.name || '')) return false;
      return true;
    }).sort((a, b) => b.chg - a.chg);

    _screenRows = rows;
    bar.style.width = '100%';
    meta.textContent = `全市场 ${all.length} 只，命中 ${rows.length} 只`;
    $('#screenTime').textContent = '更新 ' + new Date().toLocaleTimeString('zh-CN', { hour12: false });
    renderScreenRows(rows);
  } catch (e) {
    meta.textContent = '加载失败：' + e.message;
    toast('筛选失败：' + e.message, 'err');
  } finally {
    btn.disabled = false;
    setTimeout(() => prog.classList.remove('show'), 800);
  }
}

function renderScreenRows(rows) {
  const box = $('#screenResult');
  if (!box) return;
  $('#screenCount').textContent = `命中 ${rows.length} 只 · 展示前 200 只 · 点击名称查看详情`;
  if (!rows.length) { box.innerHTML = emptyHtml('没有符合条件的股票，放宽条件再试'); return; }
  const show = rows.slice(0, 200);
  box.innerHTML = `<table class="grid">
    <thead><tr><th style="width:20%">名称</th><th>最新</th><th>涨跌幅</th><th>换手</th><th>量比</th><th>成交额</th><th>流通市值</th><th>PE</th><th>主力净流入</th><th>行业</th><th>操作</th></tr></thead>
    <tbody>${show.map(s => `
      <tr>
        <td onclick="openStock({code:'${esc(s.code)}',name:'${esc(s.name)}',secid:'${esc(s.secid)}'})" style="cursor:pointer"><div class="name"><span>${esc(s.name)}</span><span class="code">${esc(s.code)}</span></div></td>
        <td class="num ${cls(s.chg)}">${fmt(s.price)}</td>
        <td class="num ${cls(s.chg)}">${fmtPct(s.chg)}</td>
        <td class="num">${fmt(s.turnover)}%</td>
        <td class="num">${fmt(s.volRatio)}</td>
        <td class="num">${fmtAmt(s.amount)}</td>
        <td class="num">${fmtAmt(s.floatCap)}</td>
        <td class="num">${fmt(s.pe)}</td>
        <td class="num ${cls(s.mainIn)}">${s.mainIn == null ? '--' : fmtAmt(s.mainIn)}</td>
        <td class="dim">${esc(s.industry || '--')}</td>
        <td><button class="btn small" onclick="event.stopPropagation();watchToggle({code:'${esc(s.code)}',name:'${esc(s.name)}',secid:'${esc(s.secid)}'})">${isWatched(s.code) ? '★' : '☆'} 自选</button></td>
      </tr>`).join('')}</tbody></table>`;
}

function exportScreen() {
  if (!_screenRows.length) return toast('没有可导出的结果', 'err');
  const head = ['代码', '名称', '最新价', '涨跌幅%', '换手%', '量比', '成交额', '流通市值', '市盈率', '主力净流入', '行业'];
  const lines = _screenRows.map(s => [s.code, s.name, fmt(s.price), fmt(s.chg), fmt(s.turnover), fmt(s.volRatio), fmtAmt(s.amount), fmtAmt(s.floatCap), fmt(s.pe), fmtAmt(s.mainIn), s.industry || ''].join(','));
  const blob = new Blob(['\ufeff' + [head.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '山楂卷_筛选结果_' + fmtDate() + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(`已导出 ${_screenRows.length} 条结果`, 'ok');
}
