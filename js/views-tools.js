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

let _heatState = { mode: 'all', kind: 'industry', color: 'chg', size: 'amount', allRows: null, allAt: 0, allPromise: null };
let _heatSeq = 0;

function heatMetricValue(item, metric) {
  if (metric === 'turnover') return +item.turnover || 0;
  if (metric === 'amount') return +item.amount || 0;
  if (metric === 'amp') return +item.amp || 0;
  return +item.chg || 0;
}
function heatSizeValue(item, size) {
  if (size === 'floatCap') return +item.floatCap || +item.mktCap || 1;
  if (size === 'vol') return +item.vol || 1;
  return +item.amount || 1;
}
function heatMetricColor(value, metric) {
  if (metric === 'chg') return heatColor(value);
  const v = Math.max(0, Math.min(1, Math.abs(+value || 0) / (metric === 'turnover' ? 12 : metric === 'amp' ? 10 : 1e9)));
  if (metric === 'amount') return `rgba(240,180,41,${(0.18 + v * 0.62).toFixed(3)})`;
  if (metric === 'turnover') return `rgba(76,141,255,${(0.16 + v * 0.66).toFixed(3)})`;
  return `rgba(167,139,250,${(0.16 + v * 0.62).toFixed(3)})`;
}
function heatMetricLabel(metric) {
  return { chg: '涨跌幅', turnover: '换手率', amount: '成交额', amp: '振幅' }[metric] || '涨跌幅';
}
function heatSizeLabel(size) {
  return { amount: '成交额', floatCap: '流通市值', vol: '成交量' }[size] || '成交额';
}
function heatTooltip(d, metric, size) {
  return `<b>${esc(d.name)}</b>${d.code ? ' ' + esc(d.code) : ''}<br>涨跌幅 ${fmtPct(d.chg)}<br>${heatMetricLabel(metric)} ${metric === 'amount' ? fmtAmt(d[metric]) : metric === 'turnover' || metric === 'amp' ? fmt(d[metric]) + '%' : fmtSigned(d[metric])}<br>${heatSizeLabel(size)} ${size === 'vol' ? fmtVol(d.rawValue) : fmtAmt(d.rawValue)}${d.industry ? `<br><span style="color:#7f8b9f">${esc(d.industry)}</span>` : ''}`;
}

function heatNotice(text) {
  setChart('heatChart', baseOption({
    title: { text, left: 'center', top: 'middle', textStyle: { color: '#6f7b8e', fontSize: 12 } },
  }));
}

async function viewHeatmap(params = {}) {
  const token = SZJ.token;
  const seq = ++_heatSeq;
  if (params.kind) _heatState.kind = params.kind;
  if (params.mode) _heatState.mode = params.mode;
  if (params.color) _heatState.color = params.color;
  if (params.size) _heatState.size = params.size;
  if (!params.board && !params.mode) _heatState.mode = _heatState.mode || 'all';
  if (params.board) _heatState.mode = 'sector';
  viewRoot.innerHTML = `
    <div class="view-title"><h2>热力图</h2><p>面积=${heatSizeLabel(_heatState.size)}，颜色=${heatMetricLabel(_heatState.color)} · 红涨绿跌</p></div>
    <div class="toolbar heat-toolbar">
      <div class="seg" id="heatMode"><button data-m="all" class="${_heatState.mode === 'all' ? 'active' : ''}">全部A股</button><button data-m="sector" class="${_heatState.mode === 'sector' ? 'active' : ''}">行业板块</button><button data-m="concept" class="${_heatState.mode === 'concept' ? 'active' : ''}">概念板块</button><button data-m="watch" class="${_heatState.mode === 'watch' ? 'active' : ''}">自选股</button></div>
      <select id="heatColor" class="mini-select" title="颜色指标"><option value="chg" ${_heatState.color === 'chg' ? 'selected' : ''}>颜色：涨跌幅</option><option value="turnover" ${_heatState.color === 'turnover' ? 'selected' : ''}>颜色：换手率</option><option value="amount" ${_heatState.color === 'amount' ? 'selected' : ''}>颜色：成交额</option><option value="amp" ${_heatState.color === 'amp' ? 'selected' : ''}>颜色：振幅</option></select>
      <select id="heatSize" class="mini-select" title="面积指标"><option value="amount" ${_heatState.size === 'amount' ? 'selected' : ''}>面积：成交额</option><option value="floatCap" ${_heatState.size === 'floatCap' ? 'selected' : ''}>面积：流通市值</option><option value="vol" ${_heatState.size === 'vol' ? 'selected' : ''}>面积：成交量</option></select>
      <button class="btn ghost" id="heatBack" style="display:none" onclick="viewHeatmap({mode:'sector'})">← 返回板块全景</button>
      <span class="spacer"></span>
      <div class="heat-legend"><span>跌</span><i style="background:#0f7d57"></i><i style="background:#1f3a33"></i><i style="background:#39424f"></i><i style="background:#5b2a2f"></i><i style="background:#c93a3f"></i><span>涨</span></div>
    </div>
    <div class="heat-summary" id="heatSummary"><span>正在读取全市场快照…</span></div>
    <div class="heat-layout">
      <div class="panel"><div class="panel-head"><h3 id="heatTitle">全A热力图</h3><span class="sub" id="heatSub">按行业分组 · 点击个股查看详情</span></div><div class="panel-body" style="padding:0"><div id="heatChart" class="heat-chart"></div></div></div>
      <div class="heat-side">
        <div class="panel"><div class="panel-head"><h3 id="heatListTitle">成交额居前</h3><span class="sub" id="heatCount"></span></div><div class="panel-body no-pad"><div class="heat-stock-table" id="heatList">${loadingHtml()}</div></div></div>
        <div class="panel"><div class="panel-head"><h3>怎么用</h3></div><div class="panel-body" style="font-size:11px;color:var(--muted);line-height:1.75">
          颜色代表当前指标强弱，面积代表${heatSizeLabel(_heatState.size)}。<br>全部A股按行业分组，点击方块查看个股；板块模式可下钻成分股。
        </div></div>
      </div>
    </div>`;

  $$('#heatMode button').forEach(b => b.onclick = () => {
    _heatState.mode = b.dataset.m;
    if (_heatState.mode === 'sector' || _heatState.mode === 'concept') _heatState.kind = _heatState.mode;
    viewHeatmap({ mode: _heatState.mode, kind: _heatState.kind, color: _heatState.color, size: _heatState.size });
  });
  const colorSel = $('#heatColor');
  if (colorSel) colorSel.onchange = () => viewHeatmap({ mode: _heatState.mode, kind: _heatState.kind, color: colorSel.value, size: _heatState.size });
  const sizeSel = $('#heatSize');
  if (sizeSel) sizeSel.onchange = () => viewHeatmap({ mode: _heatState.mode, kind: _heatState.kind, color: _heatState.color, size: sizeSel.value });

  if (params.board) {
    await renderBoardHeat(params.board, params.name || params.board, token, seq);
  } else if (_heatState.mode === 'all') {
    await renderAllHeat(token, seq);
  } else if (_heatState.mode === 'watch') {
    await renderWatchHeat(token, seq);
  } else {
    await renderSectorHeat(_heatState.kind, token, seq);
  }
}

async function loadHeatAllRows() {
  if (_heatState.allRows && Date.now() - _heatState.allAt < 180000) return _heatState.allRows;
  if (_heatState.allPromise) return _heatState.allPromise;
  _heatState.allPromise = (async () => {
    // 本地新浪全市场快照很快，先拿到兜底数据；东财分页只用于补充行业字段。
    const fastPromise = fullMarket().catch(() => []);
    const emPromise = (async () => {
      const pages = 10;
      const parts = [];
      for (let start = 1; start <= pages; start += 3) {
        const batch = [];
        for (let p = start; p < Math.min(start + 3, pages + 1); p++) {
          batch.push(API.quotes(A_FS, { pn: p, pz: 100, fid: 'f6', fields: QUOTE_FIELDS })
            .then(v => ({ status: 'fulfilled', value: v }))
            .catch(e => ({ status: 'rejected', reason: e })));
        }
        parts.push(...await Promise.all(batch));
        if (start + 3 <= pages) await new Promise(r => setTimeout(r, 220));
      }
      const out = [];
      parts.forEach(r => { if (r.status === 'fulfilled') out.push(...(r.value?.list || [])); });
      return out.filter(x => x && x.code && x.name && Number.isFinite(+x.price));
    })().catch(() => []);
    const fast = (await fastPromise).filter(x => x && x.code && Number.isFinite(+x.price));
    const em = await Promise.race([emPromise, new Promise(resolve => setTimeout(() => resolve(null), 4200))]);
    let rows = (em && em.length) ? em : fast;
    if (em && em.length && fast.length) {
      const seen = new Set(rows.map(x => x.code));
      fast.forEach(x => { if (!seen.has(x.code)) rows.push(x); });
    }
    if (!rows.length) rows = await emPromise;
    const dedup = new Map();
    rows.forEach(x => { if (!dedup.has(x.code)) dedup.set(x.code, x); });
    _heatState.allRows = [...dedup.values()];
    _heatState.allAt = Date.now();
    return _heatState.allRows;
  })().finally(() => { _heatState.allPromise = null; });
  return _heatState.allPromise;
}

function heatTreemapData(rows, grouped) {
  const node = x => ({
    name: x.name, code: x.code, secid: x.secid, industry: x.industry,
    value: Math.max(1, heatSizeValue(x, _heatState.size)),
    rawValue: heatSizeValue(x, _heatState.size),
    chg: x.chg, turnover: x.turnover, amount: x.amount, amp: x.amp,
    itemStyle: { color: heatMetricColor(heatMetricValue(x, _heatState.color), _heatState.color) },
  });
  if (!grouped) return rows.map(node);
  const groups = new Map();
  rows.forEach(x => {
    const key = String(x.industry || '未分类');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(x);
  });
  return [...groups.entries()].map(([name, list]) => {
    const avg = list.reduce((a, x) => a + (+x.chg || 0), 0) / Math.max(1, list.length);
    return {
      name, count: list.length, chg: +avg.toFixed(2),
      value: list.reduce((a, x) => a + Math.max(1, heatSizeValue(x, _heatState.size)), 0),
      rawValue: list.reduce((a, x) => a + heatSizeValue(x, _heatState.size), 0),
      itemStyle: { color: heatMetricColor(_heatState.color === 'chg' ? avg : list.reduce((a, x) => a + heatMetricValue(x, _heatState.color), 0) / Math.max(1, list.length), _heatState.color) },
      children: list.map(node),
    };
  }).sort((a, b) => b.rawValue - a.rawValue);
}

function heatTreemapOption(rows, grouped) {
  return baseOption({
    tooltip: {
      trigger: 'item', backgroundColor: 'rgba(14,20,30,.95)', borderColor: '#2b374a', textStyle: { color: '#dfe6f2', fontSize: 11 },
      formatter: p => p.data?.children ? `<b>${esc(p.data.name)}</b><br>行业 ${p.data.count} 只<br>平均涨跌 ${fmtPct(p.data.chg)}<br>${heatSizeLabel(_heatState.size)} ${fmtAmt(p.data.rawValue)}` : heatTooltip(p.data, _heatState.color, _heatState.size),
    },
    series: [{
      type: 'treemap', left: 0, right: 0, top: 0, bottom: 0, roam: false, nodeClick: false,
      breadcrumb: { show: false }, width: '100%', height: '100%',
      upperLabel: { show: grouped, height: 20, color: '#eef3fb', fontSize: 10, fontWeight: 600 },
      label: { show: true, formatter: p => p.data?.children ? '' : `${p.name}\n${fmtPct(p.data.chg)}`, color: '#fff', fontSize: 10, lineHeight: 14, overflow: 'truncate' },
      itemStyle: { borderColor: '#0b0f15', borderWidth: 2, gapWidth: 2 },
      emphasis: { itemStyle: { borderColor: '#ffffff77' } },
      levels: grouped ? [
        { itemStyle: { borderColor: '#0b0f15', borderWidth: 2, gapWidth: 2 }, upperLabel: { show: true, height: 20, color: '#eef3fb', fontSize: 10, fontWeight: 600 } },
        { itemStyle: { borderColor: '#0b0f15', borderWidth: 1, gapWidth: 1 }, label: { show: true, color: '#fff', fontSize: 10, lineHeight: 14 } },
      ] : undefined,
      data: heatTreemapData(rows, grouped),
    }],
  });
}

function bindHeatClick(chart) {
  if (!chart) return;
  chart.off('click');
  chart.on('click', p => {
    if (p.data?.code) openStock({ code: p.data.code, name: p.data.name, secid: p.data.secid });
  });
}

function heatSummaryHtml(rows, label = '行业', groupCount = null) {
  const up = rows.filter(x => +x.chg > 0).length;
  const down = rows.filter(x => +x.chg < 0).length;
  const flat = rows.length - up - down;
  const avg = rows.reduce((a, x) => a + (+x.chg || 0), 0) / Math.max(1, rows.length);
  const amount = rows.reduce((a, x) => a + (+x.amount || 0), 0);
  const groups = groupCount == null ? new Set(rows.map(x => String(x.industry || '未分类'))).size : groupCount;
  const max = rows.slice().sort((a, b) => heatMetricValue(b, _heatState.color) - heatMetricValue(a, _heatState.color))[0];
  return `<span class="hs-strong">${up} 涨</span><span class="hs-weak">${down} 跌</span><span>${flat} 平</span><span>均涨跌 <b class="${cls(avg)}">${fmtSigned(avg)}</b></span><span>成交额 <b>${fmtAmt(amount)}</b></span><span>${label} <b>${groups}</b> 个</span><span>${heatMetricLabel(_heatState.color)}最高 <b>${esc(max?.name || '--')}</b> <em class="${cls(max?.chg)}">${fmtPct(max?.chg)}</em></span>`;
}

function heatListHtml(rows) {
  const sorted = rows.slice().sort((a, b) => heatMetricValue(b, _heatState.color) - heatMetricValue(a, _heatState.color)).slice(0, 15);
  return sorted.map((s, i) => `
    <div class="list-row" onclick="openStock({code:'${esc(s.code)}',name:'${esc(s.name)}',secid:'${esc(s.secid)}'})">
      <span class="rk">${i + 1}</span><span class="nm">${esc(s.name)} <span class="cd">${esc(s.code)}</span></span>
      <span class="vl ${cls(s.chg)}">${fmtPct(s.chg)}</span>
    </div>`).join('');
}

async function renderAllHeat(token, seq = _heatSeq) {
  if (seq !== _heatSeq || !$('#heatChart')) return;
  $('#heatBack').style.display = 'none';
  $('#heatTitle').textContent = '全A · 行业分组热力图';
  $('#heatSub').textContent = `按行业分组 · 面积=${heatSizeLabel(_heatState.size)} · 点击个股查看详情`;
  $('#heatListTitle').textContent = heatMetricLabel(_heatState.color) + '居前';
  $('#heatList').innerHTML = loadingHtml();
  $('#heatSummary').innerHTML = '<span>正在读取全市场快照…</span>';
  heatNotice('全市场数据加载中…');
  try {
    const rows = await loadHeatAllRows();
    if (seq !== _heatSeq || token !== SZJ.token || !$('#heatChart')) return;
    const grouped = rows.some(x => x.industry);
    $('#heatTitle').textContent = grouped ? '全A · 行业分组热力图' : '全A · 全市场热力图';
    $('#heatSub').textContent = grouped ? `按行业分组 · 面积=${heatSizeLabel(_heatState.size)} · 点击个股查看详情` : `面积=${heatSizeLabel(_heatState.size)} · 颜色=${heatMetricLabel(_heatState.color)} · 点击个股查看详情`;
    const opt = heatTreemapOption(rows, grouped);
    const chart = setChart('heatChart', opt);
    bindHeatClick(chart);
    $('#heatSummary').innerHTML = heatSummaryHtml(rows, grouped ? '行业' : '个股', grouped ? null : rows.length);
    $('#heatCount').textContent = `共 ${rows.length} 只${grouped ? ' · 已分组' : ''}`;
    $('#heatList').innerHTML = heatListHtml(rows) || emptyHtml('暂无个股数据');
  } catch (e) {
    if (seq === _heatSeq && token === SZJ.token) {
      heatNotice('全市场数据加载失败');
      $('#heatSummary').innerHTML = `<span class="hs-weak">加载失败：${esc(e.message)}</span>`;
      $('#heatList').innerHTML = emptyHtml('加载失败：' + e.message);
      toast('热力图加载失败：' + e.message, 'err');
    }
  }
}

async function renderWatchHeat(token, seq = _heatSeq) {
  if (seq !== _heatSeq || !$('#heatChart')) return;
  $('#heatBack').style.display = 'none';
  $('#heatTitle').textContent = '自选股 · 热力图';
  $('#heatSub').textContent = `面积=${heatSizeLabel(_heatState.size)} · 颜色=${heatMetricLabel(_heatState.color)}`;
  $('#heatListTitle').textContent = '自选涨跌';
  $('#heatList').innerHTML = loadingHtml();
  heatNotice('自选行情加载中…');
  const list = watchList();
  if (!list.length) {
    heatNotice('自选列表为空');
    $('#heatSummary').innerHTML = '<span>先在搜索或行情页把股票加入自选</span>';
    $('#heatList').innerHTML = emptyHtml('自选列表为空');
    $('#heatCount').textContent = '0 只';
    return;
  }
  try {
    const quotes = await API.ulist(list.map(x => x.secid).join(','), QUOTE_FIELDS);
    if (seq !== _heatSeq || token !== SZJ.token || !$('#heatChart')) return;
    const rows = quotes.filter(q => q && q.code);
    const grouped = rows.some(x => x.industry);
    const chart = setChart('heatChart', heatTreemapOption(rows, grouped));
    bindHeatClick(chart);
    $('#heatSummary').innerHTML = heatSummaryHtml(rows, '自选', rows.length);
    $('#heatCount').textContent = `${rows.length} 只`;
    $('#heatList').innerHTML = heatListHtml(rows) || emptyHtml('暂无自选行情');
  } catch (e) {
    if (seq === _heatSeq && token === SZJ.token) {
      heatNotice('自选行情加载失败');
      const sum = $('#heatSummary');
      if (sum) sum.innerHTML = `<span class="hs-weak">加载失败：${esc(e.message)}</span>`;
      $('#heatList').innerHTML = emptyHtml('加载失败：' + e.message);
    }
  }
}

async function renderSectorHeat(kind, token, seq = _heatSeq) {
  if (seq !== _heatSeq || !$('#heatChart')) return;
  $('#heatBack').style.display = 'none';
  $('#heatTitle').textContent = kind === 'concept' ? '概念板块 · 热力图' : '行业板块 · 热力图';
  $('#heatSub').textContent = `面积=${heatSizeLabel(_heatState.size)} · 颜色=${heatMetricLabel(_heatState.color)} · 点击下钻`;
  $('#heatListTitle').textContent = heatMetricLabel(_heatState.color) + '居前';
  $('#heatList').innerHTML = loadingHtml();
  heatNotice('板块数据加载中…');
  try {
    const list = await API.sectors(kind, 100, 'f6');
    if (seq !== _heatSeq || token !== SZJ.token || !$('#heatChart')) return;
    const items = list.filter(x => x.amount && x.amount > 0).slice(0, 90);
    if (!items.length) {
      heatNotice('该分类暂无成交额数据');
      $('#heatList').innerHTML = emptyHtml('该分类暂无成交额数据');
      $('#heatCount').textContent = '共 0 个板块';
      return;
    }
    _heatState.list = items;
    const option = baseOption({
      tooltip: { trigger: 'item', backgroundColor: 'rgba(14,20,30,.95)', borderColor: '#2b374a', textStyle: { color: '#dfe6f2', fontSize: 11 }, formatter: p => { const d = p.data; return `<b>${esc(d.name)}</b><br>涨跌幅 ${fmtPct(d.chg)}<br>${heatMetricLabel(_heatState.color)} ${_heatState.color === 'amount' ? fmtAmt(heatMetricValue(d, 'amount')) : fmt(d[ _heatState.color ]) + '%'}<br>${heatSizeLabel(_heatState.size)} ${_heatState.size === 'vol' ? fmtVol(d.rawValue) : fmtAmt(d.rawValue)}<br>上涨 ${d.up == null ? '--' : d.up} 家 / 下跌 ${d.down == null ? '--' : d.down} 家<br><span style="color:#7f8b9f">点击下钻成分股</span>`; } },
      series: [{
        type: 'treemap', left: 0, right: 0, top: 0, bottom: 0, roam: false, nodeClick: false,
        breadcrumb: { show: false }, width: '100%', height: '100%',
        label: { show: true, formatter: p => `${p.name}\n${fmtPct(p.data.chg)}`, color: '#fff', fontSize: 11, lineHeight: 16, overflow: 'truncate' },
        upperLabel: { show: false },
        itemStyle: { borderColor: '#0b0f15', borderWidth: 2, gapWidth: 2 },
        emphasis: { itemStyle: { borderColor: '#ffffff55' } },
        data: items.map(s => ({
          name: s.name, value: Math.max(1, heatSizeValue(s, _heatState.size)), rawValue: heatSizeValue(s, _heatState.size),
          chg: s.chg, turnover: s.turnover, amount: s.amount, amp: s.amp, code: s.code, up: s.upCount, down: s.downCount,
          itemStyle: { color: heatMetricColor(heatMetricValue(s, _heatState.color), _heatState.color) },
        })),
      }],
    });
    const chart = setChart('heatChart', option);
    if (chart) {
      chart.off('click');
      chart.on('click', p => { if (p.data?.code) viewHeatmap({ board: p.data.code, name: p.data.name }); });
    }
    $('#heatCount').textContent = `共 ${items.length} 个板块`;
    $('#heatSummary').innerHTML = heatSummaryHtml(items, '板块', items.length);
    $('#heatList').innerHTML = items.slice().sort((a, b) => heatMetricValue(b, _heatState.color) - heatMetricValue(a, _heatState.color)).slice(0, 12).map((s, i) => `
      <div class="list-row" onclick="viewHeatmap({board:'${esc(s.code)}',name:'${esc(s.name)}'})">
        <span class="rk">${i + 1}</span><span class="nm">${esc(s.name)}</span>
        <span class="vl ${cls(s.chg)}">${fmtPct(s.chg)}</span>
      </div>`).join('');
  } catch (e) {
    if (seq === _heatSeq && token === SZJ.token) {
      heatNotice('板块数据加载失败');
      $('#heatList').innerHTML = emptyHtml('板块数据加载失败：' + e.message);
      toast('热力图加载失败：' + e.message, 'err');
    }
  }
}

async function renderBoardHeat(code, name, token, seq = _heatSeq) {
  if (seq !== _heatSeq || !$('#heatChart')) return;
  $('#heatBack').style.display = '';
  $('#heatTitle').textContent = name + ' · 成分股热力图';
  $('#heatSub').textContent = `面积=${heatSizeLabel(_heatState.size)} · 颜色=${heatMetricLabel(_heatState.color)} · 点击查看个股`;
  $('#heatListTitle').textContent = heatMetricLabel(_heatState.color) + '居前';
  $('#heatList').innerHTML = loadingHtml();
  heatNotice('成分股加载中…');
  try {
    const list = await API.boardStocks(code, 100);
    if (seq !== _heatSeq || token !== SZJ.token || !$('#heatChart')) return;
    const items = list.filter(x => x.amount && x.amount > 0).slice(0, 90);
    if (!items.length) {
      heatNotice('该板块暂无成分股数据');
      $('#heatList').innerHTML = emptyHtml('该板块暂无成分股数据');
      return;
    }
    const chart = setChart('heatChart', heatTreemapOption(items, false));
    bindHeatClick(chart);
    $('#heatCount').textContent = `成交额前 ${items.length} 只`;
    $('#heatSummary').innerHTML = heatSummaryHtml(items, '成分股', items.length);
    $('#heatList').innerHTML = items.slice().sort((a, b) => heatMetricValue(b, _heatState.color) - heatMetricValue(a, _heatState.color)).slice(0, 12).map((s, i) => `
      <div class="list-row" onclick="openStock({code:'${esc(s.code)}',name:'${esc(s.name)}',secid:'${esc(s.secid)}'})">
        <span class="rk">${i + 1}</span><span class="nm">${esc(s.name)} <span class="cd">${esc(s.code)}</span></span>
        <span class="vl ${cls(s.chg)}">${fmtPct(s.chg)}</span>
      </div>`).join('');
  } catch (e) {
    if (seq === _heatSeq && token === SZJ.token) {
      heatNotice('成分股加载失败');
      $('#heatList').innerHTML = emptyHtml('成分股加载失败：' + e.message);
      toast('成分股加载失败：' + e.message, 'err');
    }
  }
}

/* ---------------- 相对轮动 ---------------- */
let _rotationCache = null;
let _rotationMode = 'rs';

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
      <div class="seg" id="rotMode"><button data-m="rs" class="${_rotationMode === 'rs' ? 'active' : ''}">RS 象限</button><button data-m="rrg" class="${_rotationMode === 'rrg' ? 'active' : ''}">RRG 轮动</button></div>
      <span class="result-meta" id="rotTime">取成交额前 30 的行业板块 · 60 个交易日</span>
      <span class="spacer"></span>
      <span class="tag">RS20 > 0 且 RS5 > 0：持续强势</span>
    </div>
    <div class="rotation-grid">
      <div class="panel"><div class="panel-head"><h3>相对强弱走势</h3><span class="sub">TOP6 + 上证基准</span></div><div class="panel-body" style="padding:0"><div id="rotationChart">${loadingHtml()}</div></div></div>
      <div class="panel"><div class="panel-head"><h3 id="rotPanelTitle">轮动象限</h3><span class="sub" id="rotPanelSub">X=20日超额 · Y=5日超额</span></div><div class="panel-body" style="padding:0"><div id="rotationScatter">${loadingHtml()}</div></div></div>
    </div>
    <div class="panel">
      <div class="panel-head"><h3>板块相对强弱排行</h3><span class="sub">按 20 日超额排序</span><span class="spacer"></span><button class="link" onclick="go('heatmap')">看热力图</button></div>
      <div class="panel-body no-pad"><table class="grid" id="rotationTable">
        <thead><tr><th style="width:26%">板块</th><th>今日</th><th>5日</th><th>20日</th><th>60日</th><th>RS5</th><th>RS20</th><th>RS60</th><th>成交额</th><th>领涨股</th></tr></thead>
        <tbody><tr><td colspan="10" class="dim" style="text-align:center">加载中…</td></tr></tbody>
      </table></div>
      <div class="rotation-note">RS 为正表示跑赢上证，为负表示跑输。短期 RS5 向上、中期 RS20 同时为正，通常代表资金持续流入；RS20 高但 RS5 转负，需警惕高位走弱。数据为公开行情计算，不构成投资建议。</div>
    </div>`;

  $$('#rotMode button').forEach(b => b.onclick = () => {
    _rotationMode = b.dataset.m;
    $$('#rotMode button').forEach(x => x.classList.toggle('active', x.dataset.m === _rotationMode));
    if (_rotationCache) renderRotation(_rotationCache.data);
  });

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

  const panelTitle = $('#rotPanelTitle');
  const panelSub = $('#rotPanelSub');
  if (_rotationMode === 'rrg') {
    if (panelTitle) panelTitle.textContent = 'RRG 轮动图';
    if (panelSub) panelSub.textContent = 'X=相对强度 · Y=相对动量 · 100 为基准';
    renderRotationRRG(list);
    return;
  }
  if (panelTitle) panelTitle.textContent = '轮动象限';
  if (panelSub) panelSub.textContent = 'X=20日超额 · Y=5日超额';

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

function renderRotationRRG(list) {
  const quadrants = [
    { name: '领先', test: (x, y) => x >= 100 && y >= 100, color: '#ef4d4d' },
    { name: '走弱', test: (x, y) => x >= 100 && y < 100, color: '#f0b429' },
    { name: '改善', test: (x, y) => x < 100 && y >= 100, color: '#4c8dff' },
    { name: '落后', test: (x, y) => x < 100 && y < 100, color: '#17b579' },
  ];
  const points = list.map(s => {
    const rel = s.rel || [];
    const last = rel.length - 1;
    const ratio = last >= 0 ? rel[last] : 100;
    const momentum = last >= 5 && rel[last - 5] ? rel[last] / rel[last - 5] * 100 : 100;
    const tail = [];
    for (let i = Math.max(0, rel.length - 9); i < rel.length; i++) {
      if (i >= 5 && rel[i - 5]) tail.push([rel[i], +(rel[i] / rel[i - 5] * 100).toFixed(2)]);
    }
    return { name: s.name, code: s.code, chg: s.chg, ratio: +ratio.toFixed(2), momentum: +momentum.toFixed(2), tail };
  });
  const scatter = quadrants.map(q => ({
    name: q.name, type: 'scatter', symbolSize: 13,
    data: points.filter(p => q.test(p.ratio, p.momentum)).map(p => ({ ...p, value: [p.ratio, p.momentum] })),
    itemStyle: { color: q.color },
    label: { show: true, formatter: p => p.data.name, position: 'right', color: '#aab5c5', fontSize: 9 },
    markLine: { silent: true, symbol: 'none', lineStyle: { color: '#3a465a', type: 'dashed' }, data: [{ xAxis: 100 }, { yAxis: 100 }] },
    emphasis: { label: { show: true, color: '#fff' } },
  }));
  const tailSeries = points.filter(p => p.tail.length).sort((a, b) => Math.abs(b.ratio - 100) + Math.abs(b.momentum - 100) - (Math.abs(a.ratio - 100) + Math.abs(a.momentum - 100))).slice(0, 10).map((p, i) => ({
    name: p.name + '轨迹',
    type: 'line',
    data: p.tail,
    symbol: 'none',
    animation: false,
    lineStyle: { width: 1.2, color: quadrants.find(q => q.test(p.ratio, p.momentum))?.color || '#6f7b8e', opacity: .42 },
    emphasis: { disabled: true },
  }));
  setChart('rotationScatter', baseOption({
    tooltip: { trigger: 'item', backgroundColor: 'rgba(14,20,30,.95)', borderColor: '#2b374a', textStyle: { color: '#dfe6f2', fontSize: 11 }, formatter: p => p.data?.value ? `<b>${esc(p.data.name)}</b><br>RS-Ratio ${fmt(p.data.value[0], 2)}<br>RS-Momentum ${fmt(p.data.value[1], 2)}<br>今日 ${fmtPct(p.data.chg)}` : '' },
    legend: { top: 4, left: 10, itemWidth: 8, itemHeight: 8, textStyle: { color: '#9aa6b8', fontSize: 10 }, data: quadrants.map(q => q.name) },
    grid: { left: 12, right: 18, top: 34, bottom: 18, containLabel: true },
    xAxis: { type: 'value', name: 'RS-Ratio', nameTextStyle: { color: '#7f8b9f', fontSize: 10 }, axisLabel: { color: '#7f8b9f', fontSize: 10 }, splitLine: { lineStyle: { color: '#18202d' } }, axisLine: { lineStyle: { color: '#263043' } } },
    yAxis: { type: 'value', name: 'RS-Momentum', nameTextStyle: { color: '#7f8b9f', fontSize: 10 }, axisLabel: { color: '#7f8b9f', fontSize: 10 }, splitLine: { lineStyle: { color: '#18202d' } }, axisLine: { lineStyle: { color: '#263043' } } },
    series: [...scatter, ...tailSeries],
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
const SCREEN_FACTORS = [
  { key: 'chg', label: '涨跌幅', unit: '%', field: 'chg', def: 3, group: '行情', type: 'num' },
  { key: 'price', label: '现价', unit: '元', field: 'price', def: 10, group: '行情', type: 'num' },
  { key: 'amount', label: '成交额', unit: '亿', field: 'amount', scale: 1e8, def: 5, group: '行情', type: 'num' },
  { key: 'vol', label: '成交量', unit: '万手', field: 'vol', scale: 1e4, def: 30, group: '行情', type: 'num' },
  { key: 'turnover', label: '换手率', unit: '%', field: 'turnover', def: 5, group: '股性', type: 'num' },
  { key: 'volRatio', label: '量比', unit: '', field: 'volRatio', def: 2, group: '股性', type: 'num' },
  { key: 'amp', label: '振幅', unit: '%', field: 'amp', def: 5, group: '波动', type: 'num' },
  { key: 'mainIn', label: '主力净流入', unit: '亿', field: 'mainIn', scale: 1e8, def: 0, group: '资金', type: 'num' },
  { key: 'mktCap', label: '总市值', unit: '亿', field: 'mktCap', scale: 1e8, def: 50, group: '估值', type: 'num' },
  { key: 'floatCap', label: '流通市值', unit: '亿', field: 'floatCap', scale: 1e8, def: 20, group: '估值', type: 'num' },
  { key: 'pe', label: '市盈率', unit: '倍', field: 'pe', def: 50, group: '估值', type: 'num' },
  { key: 'industry', label: '行业包含', unit: '', field: 'industry', def: '', group: '范围', type: 'text' },
  { key: 'board', label: '板块', unit: '', field: '', def: 'all', group: '范围', type: 'select', options: [['all', '全部A股'], ['sh', '沪市主板'], ['sz', '深市主板'], ['cyb', '创业板'], ['kcb', '科创板'], ['bj', '北交所']] },
  { key: 'noSt', label: '排除 ST', unit: '', field: '', def: '1', group: '范围', type: 'bool', options: [['1', '是'], ['0', '否']] },
];
const SCREEN_GROUPS = ['行情', '股性', '波动', '资金', '估值', '范围'];
let _screenConditions = [
  { factor: 'chg', op: '>=', value: 3 },
  { factor: 'turnover', op: '>=', value: 5 },
  { factor: 'floatCap', op: '>=', value: 20 },
  { factor: 'floatCap', op: '<=', value: 500 },
  { factor: 'mainIn', op: '>=', value: 0 },
  { factor: 'noSt', op: 'is', value: '1' },
];

function screenFactor(key) { return SCREEN_FACTORS.find(x => x.key === key); }
function screenOpText(op) { return { '>=': '≥', '<=': '≤', '>': '>', '<': '<', '=': '=', 'is': '是' }[op] || op; }
function screenPresetStore() { return Store.get('screen_presets', []); }

async function viewScreener() {
  const token = SZJ.token;
  viewRoot.innerHTML = `
    <div class="view-title"><h2>筛选器</h2><p>全市场条件选股 · 因子卡片可叠加 · 首次加载约 10~20 秒</p></div>
    <div class="screener-top">
      <div class="panel">
        <div class="panel-head"><h3>因子库</h3><span class="sub">点击卡片添加条件</span></div>
        <div class="panel-body factor-lib" id="factorLib">
          ${SCREEN_GROUPS.map(group => `<div class="factor-group"><label>${group}</label><div class="factor-grid">${SCREEN_FACTORS.filter(f => f.group === group).map(f => `<button class="factor-card" onclick="addScreenFactor('${f.key}')"><b>${f.label}</b><span>${f.type === 'num' ? '≥ ' + f.def + (f.unit ? f.unit : '') : f.type === 'text' ? '包含关键词' : '选择范围'}</span></button>`).join('')}</div></div>`).join('')}
        </div>
      </div>
      <div class="panel condition-panel">
        <div class="panel-head"><h3>筛选条件</h3><span class="sub" id="condCount">同时满足</span></div>
        <div class="panel-body" id="condList"></div>
        <div class="panel-foot screener-actions">
          <button class="btn ghost" onclick="resetScreenConditions()">重置</button>
          <button class="btn ghost" onclick="saveScreenPreset()">保存方案</button>
          <select class="mini-select" id="screenPreset" onchange="loadScreenPreset(this.value)"><option value="">我的方案</option>${screenPresetStore().map((p, i) => `<option value="${i}">${esc(p.name)}</option>`).join('')}</select>
          <span class="spacer"></span>
          <button class="btn primary" id="btnScreen" onclick="runScreener()">开始筛选</button>
        </div>
      </div>
    </div>
    <div class="panel" style="margin-top:12px">
      <div class="panel-head"><h3>筛选结果</h3><span class="sub" id="screenCount">--</span><span class="result-meta" id="screenMeta">尚未执行</span><span class="spacer"></span><span class="dim" id="screenTime"></span></div>
      <div class="panel-body no-pad"><div class="screener-table" id="screenResult">${emptyHtml('设置条件后点击“开始筛选”')}</div></div>
    </div>`;
  renderScreenConditions();
  if (_fullCache && _screenRows.length) {
    const meta = $('#screenMeta');
    if (meta) meta.textContent = '已加载全市场缓存';
    renderScreenRows(_screenRows);
  }
}

function renderScreenConditions() {
  const list = $('#condList');
  if (!list) return;
  const count = $('#condCount');
  if (count) count.textContent = `同时满足 ${_screenConditions.length} 条`;
  if (!_screenConditions.length) { list.innerHTML = '<div class="empty-mini">从左侧因子库点击卡片添加条件</div>'; return; }
  list.innerHTML = _screenConditions.map((c, i) => {
    const f = screenFactor(c.factor);
    if (!f) return '';
    let input = '';
    if (f.type === 'text') input = `<input data-i="${i}" data-k="value" type="text" value="${esc(c.value || '')}" placeholder="${esc(f.label)}关键词">`;
    else if (f.type === 'select' || f.type === 'bool') input = `<select data-i="${i}" data-k="value">${f.options.map(o => `<option value="${o[0]}" ${String(c.value) === String(o[0]) ? 'selected' : ''}>${o[1]}</option>`).join('')}</select>`;
    else input = `<input data-i="${i}" data-k="value" type="number" step="any" value="${c.value == null ? '' : esc(c.value)}"><span class="cond-unit">${esc(f.unit || '')}</span>`;
    const op = f.type === 'num'
      ? `<select data-i="${i}" data-k="op">${['>=', '<=', '>', '<', '='].map(o => `<option value="${o}" ${c.op === o ? 'selected' : ''}>${screenOpText(o)}</option>`).join('')}</select>`
      : f.type === 'text' ? '<span class="cond-op">包含</span>' : '';
    return `<div class="cond-row"><span class="cond-name">${esc(f.label)}</span>${input}${op}<button class="cond-del" onclick="removeScreenCondition(${i})" title="移除">×</button></div>`;
  }).join('');
  $$('#condList [data-k]').forEach(el => {
    el.onchange = () => {
      const i = +el.dataset.i, k = el.dataset.k;
      if (!_screenConditions[i]) return;
      _screenConditions[i][k] = k === 'value' && screenFactor(_screenConditions[i].factor)?.type === 'num' ? num(el.value) : el.value;
    };
  });
}

function addScreenFactor(key) {
  const f = screenFactor(key);
  if (!f) return;
  if (f.type === 'num') {
    const exists = _screenConditions.find(c => c.factor === key && c.op === '>=');
    if (exists) { toast('该因子已存在，可直接改数值', 'warn'); return; }
  }
  if (_screenConditions.length >= 10) { toast('最多同时使用 10 个条件', 'warn'); return; }
  _screenConditions.push({ factor: key, op: f.type === 'num' ? '>=' : 'is', value: f.def });
  renderScreenConditions();
}

function removeScreenCondition(i) {
  _screenConditions.splice(i, 1);
  renderScreenConditions();
}

function resetScreenConditions() {
  _screenConditions = [
    { factor: 'chg', op: '>=', value: 3 },
    { factor: 'turnover', op: '>=', value: 5 },
    { factor: 'floatCap', op: '>=', value: 20 },
    { factor: 'floatCap', op: '<=', value: 500 },
    { factor: 'mainIn', op: '>=', value: 0 },
    { factor: 'noSt', op: 'is', value: '1' },
  ];
  renderScreenConditions();
}

function saveScreenPreset() {
  const name = window.prompt('方案名称', '我的强势股');
  if (!name || !String(name).trim()) return;
  const list = screenPresetStore();
  list.push({ name: String(name).trim(), conds: JSON.parse(JSON.stringify(_screenConditions)) });
  Store.set('screen_presets', list.slice(-12));
  toast('已保存筛选方案', 'ok');
  go('screener');
}

function loadScreenPreset(index) {
  if (index === '' || index == null) return;
  const preset = screenPresetStore()[+index];
  if (!preset?.conds) return;
  _screenConditions = JSON.parse(JSON.stringify(preset.conds));
  renderScreenConditions();
  toast('已载入方案：' + preset.name, 'ok');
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

function screenConditionPass(s, c) {
  const f = screenFactor(c.factor);
  if (!f) return true;
  if (f.type === 'text') return !String(c.value || '').trim() || String(s[f.field] || '').includes(String(c.value).trim());
  if (f.type === 'select') return c.factor === 'board' ? matchBoard(s.code, c.value) : true;
  if (f.type === 'bool') return String(c.value) === '1' ? !/ST/i.test(s.name || '') : true;
  let raw = s[f.field];
  if (raw == null || !Number.isFinite(+raw)) {
    // 新浪全市场快照没有主力净额字段，未提供时不要把全部结果排除
    if (f.key === 'mainIn') return s.source === 'sina';
    return false;
  }
  const v = f.scale ? +raw / f.scale : +raw;
  const target = +c.value;
  if (!Number.isFinite(target)) return true;
  switch (c.op) {
    case '>=': return v >= target;
    case '<=': return v <= target;
    case '>': return v > target;
    case '<': return v < target;
    case '=': return Math.abs(v - target) < 1e-6;
    default: return true;
  }
}

async function runScreener() {
  const btn = $('#btnScreen');
  const meta = $('#screenMeta');
  const token = SZJ.token;
  if (!btn) return;
  btn.disabled = true;
  meta.textContent = '正在加载全市场行情…';
  try {
    const all = await fullMarket((got, total) => {
      meta.textContent = `已加载 ${got} / ${total} 只…`;
    });
    if (token !== SZJ.token) return;
    const rows = all.filter(s => {
      if (s.chg == null || s.price == null) return false;
      return _screenConditions.every(c => screenConditionPass(s, c));
    }).sort((a, b) => (b.chg || 0) - (a.chg || 0));
    _screenRows = rows;
    meta.textContent = `全市场 ${all.length} 只，命中 ${rows.length} 只`;
    $('#screenTime').textContent = '更新 ' + new Date().toLocaleTimeString('zh-CN', { hour12: false });
    renderScreenRows(rows);
  } catch (e) {
    meta.textContent = '加载失败：' + e.message;
    toast('筛选失败：' + e.message, 'err');
  } finally {
    btn.disabled = false;
  }
}

function renderScreenRows(rows) {
  const box = $('#screenResult');
  if (!box) return;
  $('#screenCount').textContent = `命中 ${rows.length} 只 · 展示前 200 只 · 点击名称查看详情`;
  if (!rows.length) { box.innerHTML = emptyHtml('没有符合条件的股票，放宽条件再试'); return; }
  const show = rows.slice(0, 200);
  box.innerHTML = `<table class="grid">
    <thead><tr><th style="width:18%">名称</th><th>最新</th><th>涨跌幅</th><th>振幅</th><th>换手</th><th>量比</th><th>成交额</th><th>总市值</th><th>流通市值</th><th>PE</th><th>主力净流入</th><th>行业</th><th>操作</th></tr></thead>
    <tbody>${show.map(s => `
      <tr>
        <td onclick="openStock({code:'${esc(s.code)}',name:'${esc(s.name)}',secid:'${esc(s.secid)}'})" style="cursor:pointer"><div class="name"><span>${esc(s.name)}</span><span class="code">${esc(s.code)}</span></div></td>
        <td class="num ${cls(s.chg)}">${fmt(s.price)}</td>
        <td class="num ${cls(s.chg)}">${fmtPct(s.chg)}</td>
        <td class="num ${cls(s.chg)}">${fmt(s.amp)}%</td>
        <td class="num">${fmt(s.turnover)}%</td>
        <td class="num">${fmt(s.volRatio)}</td>
        <td class="num">${fmtAmt(s.amount)}</td>
        <td class="num">${fmtAmt(s.mktCap)}</td>
        <td class="num">${fmtAmt(s.floatCap)}</td>
        <td class="num">${fmt(s.pe)}</td>
        <td class="num ${cls(s.mainIn)}">${s.mainIn == null ? '--' : fmtAmt(s.mainIn)}</td>
        <td class="dim">${esc(s.industry || '--')}</td>
        <td><button class="btn small" onclick="event.stopPropagation();watchToggle({code:'${esc(s.code)}',name:'${esc(s.name)}',secid:'${esc(s.secid)}'})">${isWatched(s.code) ? '★' : '☆'} 自选</button></td>
      </tr>`).join('')}</tbody></table>`;
}

function exportScreen() {
  if (!_screenRows.length) return toast('没有可导出的结果', 'err');
  const head = ['代码', '名称', '最新价', '涨跌幅%', '振幅%', '换手%', '量比', '成交额', '总市值', '流通市值', '市盈率', '主力净流入', '行业'];
  const lines = _screenRows.map(s => [s.code, s.name, fmt(s.price), fmt(s.chg), fmt(s.amp), fmt(s.turnover), fmt(s.volRatio), fmtAmt(s.amount), fmtAmt(s.mktCap), fmtAmt(s.floatCap), fmt(s.pe), fmtAmt(s.mainIn), s.industry || ''].join(','));
  const blob = new Blob(['\ufeff' + [head.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '山楂卷_筛选结果_' + fmtDate() + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(`已导出 ${_screenRows.length} 条结果`, 'ok');
}
