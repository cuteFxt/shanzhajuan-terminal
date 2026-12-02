'use strict';
/* ============================================================
   投研 / 回测 / 市场风格 / 资讯 / 龙虎榜 / 笔记 / 复盘
   ============================================================ */

/* ---------------- 投研 ---------------- */
let _researchState = { tab: 'reports', qType: 0, page: 1, days: 30, boardCode: '', boardName: '' };

async function viewResearch(state = {}) {
  _researchState = Object.assign({}, _researchState, state);
  viewRoot.innerHTML = `
    <div class="view-title"><h2>投研</h2><p>研报 / 行业图谱 / 板块龙头 / 估值快照</p></div>
    <div class="toolbar">
      <div class="seg" id="resMainTabs">
        <button data-tab="reports" class="${_researchState.tab === 'reports' ? 'active' : ''}">研报</button>
        <button data-tab="map" class="${_researchState.tab === 'map' ? 'active' : ''}">行业图谱</button>
        <button data-tab="leaders" class="${_researchState.tab === 'leaders' ? 'active' : ''}">板块龙头</button>
        <button data-tab="valuation" class="${_researchState.tab === 'valuation' ? 'active' : ''}">估值快照</button>
      </div>
      <span class="spacer"></span>
      <span class="result-meta" id="resMeta">加载中…</span>
    </div>
    <div id="resBody"></div>`;
  $$('#resMainTabs button').forEach(b => b.onclick = () => viewResearch({ tab: b.dataset.tab }));
  await renderResearchTab(SZJ.token);
}

async function renderResearchTab(token) {
  if (_researchState.tab === 'map') return renderResearchMap(token);
  if (_researchState.tab === 'leaders') return renderResearchLeaders(token);
  if (_researchState.tab === 'valuation') return renderResearchValuation();
  return renderResearchReports(token);
}

async function renderResearchReports(token) {
  const { qType, page, days } = _researchState;
  const body = $('#resBody');
  if (!body) return;
  body.innerHTML = `
    <div class="toolbar research-toolbar">
      <div class="seg" id="resTabs">
        <button data-q="0" class="${qType === 0 ? 'active' : ''}">个股研报</button>
        <button data-q="1" class="${qType === 1 ? 'active' : ''}">行业研报</button>
        <button data-q="2" class="${qType === 2 ? 'active' : ''}">策略报告</button>
      </div>
      <select id="resDays" class="mini-select">
        <option value="7" ${days === 7 ? 'selected' : ''}>近 7 天</option>
        <option value="30" ${days === 30 ? 'selected' : ''}>近 30 天</option>
        <option value="90" ${days === 90 ? 'selected' : ''}>近 90 天</option>
      </select>
      <input id="resKeyword" class="mini-input" placeholder="筛选标题 / 机构 / 标的">
    </div>
    <div class="panel">
      <div class="panel-head"><h3>研报列表</h3><span class="sub">点击右侧按钮打开 PDF 原文</span></div>
      <div class="panel-body no-pad"><div class="research-list" id="resList">${loadingHtml()}</div></div>
      <div class="research-pager" id="resPager"></div>
    </div>`;
  $$('#resTabs button').forEach(b => b.onclick = () => viewResearch({ qType: +b.dataset.q, page: 1 }));
  $('#resDays').onchange = e => viewResearch({ days: +e.target.value, page: 1 });
  $('#resKeyword').oninput = debounce(() => renderResearchList(), 200);
  try {
    const r = await API.reports(qType, page, days);
    if (token !== SZJ.token) return;
    _researchState.hits = r.hits;
    _researchState.rows = r.data;
    renderResearchList();
  } catch (e) {
    if (token !== SZJ.token) return;
    $('#resList').innerHTML = errHtml(e.message, 'research');
  }
}

function renderResearchList() {
  const box = $('#resList');
  if (!box) return;
  const kw = ($('#resKeyword')?.value || '').trim();
  const rows = (_researchState.rows || []).filter(r => {
    if (!kw) return true;
    return [r.title, r.orgName, r.stockName, r.industryName, r.stockCode].join(' ').includes(kw);
  });
  if (!rows.length) { box.innerHTML = emptyHtml('没有匹配的研报'); return; }
  $('#resMeta').textContent = `共 ${_researchState.hits || 0} 篇 · 当前第 ${_researchState.page} 页`;
  box.innerHTML = rows.map(r => {
    const url = `https://pdf.dfcfw.com/pdf/H3_${r.infoCode}_1.pdf`;
    return `<div class="report-item">
      <div class="rdate">${esc((r.publishDate || '').slice(5, 10))}</div>
      <div class="rmain"><h4>${esc(r.title)}</h4>
        <div class="rmeta"><span>${esc(r.orgName || '')}</span>${r.stockName ? `<span>标的：${esc(r.stockName)} ${esc(r.stockCode)}</span>` : ''}${r.industryName ? `<span>行业：${esc(r.industryName)}</span>` : ''}${r.researcher ? `<span>${esc(r.researcher)}</span>` : ''}</div>
      </div>
      <a class="btn small ropen" href="${url}" target="_blank" rel="noopener">PDF</a>
    </div>`;
  }).join('');
  const pages = Math.max(1, Math.ceil((_researchState.hits || 0) / 50));
  $('#resPager').innerHTML = `<button class="btn small" ${_researchState.page <= 1 ? 'disabled' : ''} onclick="viewResearch({page:${_researchState.page - 1}})">上一页</button>
    <span class="dim" style="font-size:11px;align-self:center">${_researchState.page} / ${pages}</span>
    <button class="btn small" ${_researchState.page >= pages ? 'disabled' : ''} onclick="viewResearch({page:${_researchState.page + 1}})">下一页</button>`;
}

async function renderResearchMap(token) {
  const body = $('#resBody');
  if (!body) return;
  body.innerHTML = `<div class="panel"><div class="panel-head"><h3>行业图谱</h3><span class="sub">按行业涨跌幅排序 · 点击进入龙头</span></div><div class="panel-body"><div id="resMap" class="research-map">${loadingHtml()}</div></div></div>`;
  try {
    const list = await API.sectors('industry', 100, 'f3');
    if (token !== SZJ.token || !$('#resMap')) return;
    _researchState.sectorList = list;
    $('#resMeta').textContent = `${list.length} 个行业板块 · 行情快照`;
    $('#resMap').innerHTML = list.slice(0, 90).map((s, i) => `
      <div class="res-map-row" onclick="viewResearch({tab:'leaders',boardCode:'${esc(s.code)}',boardName:'${esc(s.name)}'})">
        <span class="rank-badge ${i < 3 ? 'top' : ''}">${i + 1}</span>
        <span class="res-map-name">${esc(s.name)}</span>
        <span class="res-map-bar"><i style="width:${Math.min(100, Math.max(2, 50 + (+s.chg || 0) * 5))}%;background:${(+s.chg || 0) >= 0 ? '#ef4d4d' : '#17b579'}"></i></span>
        <b class="${cls(s.chg)}">${fmtPct(s.chg)}</b>
        <span class="dim">${fmtAmt(s.amount)}</span>
        <span class="tag">${s.upCount == null ? '--' : s.upCount + '涨'}</span>
      </div>`).join('');
  } catch (e) {
    if (token === SZJ.token) {
      $('#resMap').innerHTML = emptyHtml('行业图谱加载失败：' + e.message);
      $('#resMeta').textContent = '行业图谱加载失败';
    }
  }
}

async function renderResearchLeaders(token) {
  const body = $('#resBody');
  if (!body) return;
  body.innerHTML = `<div class="panel"><div class="panel-head"><h3>板块龙头</h3><span class="sub">选择行业后查看成交额与涨幅居前个股</span><span class="spacer"></span><select id="resBoardSelect" class="mini-select"></select></div><div class="panel-body no-pad"><div id="resLeaders">${loadingHtml()}</div></div></div>`;
  try {
    const list = _researchState.sectorList || await API.sectors('industry', 100, 'f3');
    _researchState.sectorList = list;
    const sel = $('#resBoardSelect');
    if (sel) sel.innerHTML = list.map(s => `<option value="${esc(s.code)}" data-name="${esc(s.name)}" ${s.code === _researchState.boardCode ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
    if (!_researchState.boardCode && list[0]) { _researchState.boardCode = list[0].code; _researchState.boardName = list[0].name; }
    if (sel) {
      sel.value = _researchState.boardCode;
      sel.onchange = () => {
        const opt = sel.selectedOptions[0];
        viewResearch({ tab: 'leaders', boardCode: sel.value, boardName: opt?.dataset.name || '' });
      };
    }
    const code = _researchState.boardCode;
    if (!code) { $('#resLeaders').innerHTML = emptyHtml('暂无行业板块'); return; }
    const rows = await API.boardStocks(code, 100);
    if (token !== SZJ.token || !$('#resLeaders')) return;
    $('#resMeta').textContent = `${_researchState.boardName || code} · ${rows.length} 只成分股`;
    const top = rows.slice().sort((a, b) => (b.amount || 0) - (a.amount || 0)).slice(0, 20);
    $('#resLeaders').innerHTML = `<table class="grid"><thead><tr><th style="width:20%">名称</th><th>最新</th><th>涨跌幅</th><th>成交额</th><th>换手</th><th>量比</th><th>主力净流入</th><th>操作</th></tr></thead><tbody>${top.map(s => `
      <tr onclick="openStock({code:'${esc(s.code)}',name:'${esc(s.name)}',secid:'${esc(s.secid)}'})" style="cursor:pointer">
        <td><div class="name"><span>${esc(s.name)}</span><span class="code">${esc(s.code)}</span></div></td>
        <td class="num ${cls(s.chg)}">${fmt(s.price)}</td><td class="num ${cls(s.chg)}">${fmtPct(s.chg)}</td>
        <td class="num">${fmtAmt(s.amount)}</td><td class="num">${fmt(s.turnover)}%</td><td class="num">${fmt(s.volRatio)}</td>
        <td class="num ${cls(s.mainIn)}">${s.mainIn == null ? '--' : fmtAmt(s.mainIn)}</td>
        <td><button class="btn small" onclick="event.stopPropagation();watchToggle({code:'${esc(s.code)}',name:'${esc(s.name)}',secid:'${esc(s.secid)}'})">${isWatched(s.code) ? '★' : '☆'} 自选</button></td>
      </tr>`).join('')}</tbody></table>`;
  } catch (e) {
    if (token === SZJ.token) {
      $('#resLeaders').innerHTML = emptyHtml('板块龙头加载失败：' + e.message);
      $('#resMeta').textContent = '板块龙头加载失败';
    }
  }
}

function renderResearchValuation() {
  const body = $('#resBody');
  if (!body) return;
  body.innerHTML = `<div class="panel"><div class="panel-head"><h3>估值快照</h3><span class="sub">输入代码读取行情估值与市值 · 财务明细待接入</span></div><div class="panel-body">
    <div class="toolbar" style="margin:0 0 12px"><input id="resCode" class="mini-input" value="600519" maxlength="6" placeholder="6 位股票代码"><button class="btn primary" onclick="loadResearchValuation()">读取</button><span class="result-meta" id="resValMeta"></span></div>
    <div id="resValStats" class="val-stat-grid">${emptyHtml('输入代码后点击读取')}</div>
    <div id="resValChart" style="height:280px;margin-top:12px"></div>
  </div></div>`;
  loadResearchValuation();
}

async function loadResearchValuation() {
  const code = ($('#resCode')?.value || '').trim();
  if (!/^[0-9]{6}$/.test(code)) { toast('请输入 6 位股票代码', 'err'); return; }
  const secid = secidOf(code);
  const meta = $('#resValMeta');
  if (meta) meta.textContent = '读取中…';
  try {
    const [q, k] = await Promise.all([API.stock(secid), API.kline(secid, 101, 120)]);
    if (!$('#resValStats')) return;
    const items = [
      ['最新价', fmt(q.price), cls(q.chg)], ['涨跌幅', fmtPct(q.chg), cls(q.chg)],
      ['总市值', fmtAmt(q.mktCap), ''], ['流通市值', fmtAmt(q.floatCap), ''],
      ['市盈率 TTM', fmt(q.pe), ''], ['市净率', fmt(q.pb), ''],
      ['换手率', fmt(q.turnover) + '%', ''], ['成交额', fmtAmt(q.amount), ''],
      ['最高', fmt(q.high), cls(q.high - q.prevClose)], ['最低', fmt(q.low), cls(q.low - q.prevClose)],
    ];
    $('#resValStats').innerHTML = items.map(([l, v, c]) => `<div class="val-stat"><label>${l}</label><b class="${c}">${v}</b></div>`).join('');
    if (meta) meta.textContent = `${q.name || code} · 行情估值快照`;
    if (k.length) {
      setChart('resValChart', baseOption({
        tooltip: { trigger: 'axis', backgroundColor: 'rgba(14,20,30,.95)', borderColor: '#2b374a', textStyle: { color: '#dfe6f2', fontSize: 11 } },
        grid: { left: 10, right: 12, top: 18, bottom: 12, containLabel: true },
        xAxis: { type: 'category', data: k.map(r => r.date), axisLabel: { color: '#7f8b9f', fontSize: 9, interval: Math.max(1, Math.floor(k.length / 8)) }, axisLine: { lineStyle: { color: '#263043' } } },
        yAxis: { type: 'value', scale: true, axisLabel: { color: '#7f8b9f', fontSize: 10 }, splitLine: { lineStyle: { color: '#18202d' } } },
        series: [{ name: '收盘价', type: 'line', data: k.map(r => r.close), showSymbol: false, lineStyle: { color: '#f0b429', width: 1.3 }, areaStyle: { color: 'rgba(240,180,41,.07)' } }],
      }));
    }
  } catch (e) {
    if (meta) meta.textContent = '读取失败：' + e.message;
    toast('估值快照读取失败：' + e.message, 'err');
  }
}

/* ---------------- 回测 ---------------- */
/* ---------------- 回测 ---------------- */
function calcSMA(arr, n) {
  const out = Array(arr.length).fill(null);
  let sum = 0;
  for (let i = 0; i < arr.length; i++) {
    sum += arr[i];
    if (i >= n) sum -= arr[i - n];
    if (i >= n - 1) out[i] = sum / n;
  }
  return out;
}
function calcEMA(arr, n) {
  const out = Array(arr.length).fill(null);
  if (!arr.length) return out;
  const k = 2 / (n + 1);
  out[0] = arr[0];
  for (let i = 1; i < arr.length; i++) out[i] = arr[i] * k + out[i - 1] * (1 - k);
  return out;
}
function calcRSI(arr, n = 14) {
  const out = Array(arr.length).fill(null);
  if (arr.length <= n) return out;
  let gain = 0, loss = 0;
  for (let i = 1; i <= n; i++) {
    const d = arr[i] - arr[i - 1];
    if (d >= 0) gain += d; else loss -= d;
  }
  gain /= n; loss /= n;
  out[n] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  for (let i = n + 1; i < arr.length; i++) {
    const d = arr[i] - arr[i - 1];
    gain = (gain * (n - 1) + (d > 0 ? d : 0)) / n;
    loss = (loss * (n - 1) + (d < 0 ? -d : 0)) / n;
    out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  }
  return out;
}
function calcMACD(arr) {
  const e12 = calcEMA(arr, 12), e26 = calcEMA(arr, 26);
  const dif = arr.map((_, i) => e12[i] - e26[i]);
  const dea = calcEMA(dif, 9);
  return { dif, dea };
}

async function viewBacktest() {
  const token = SZJ.token;
  const today = guessTradeDate();
  viewRoot.innerHTML = `
    <div class="view-title"><h2>策略回测</h2><p>真实历史行情 · 次日开盘成交 · 含手续费与滑点</p></div>
    <div class="panel" style="margin-bottom:12px">
      <div class="panel-head"><h3>回测设置</h3><span class="sub">默认贵州茅台 · 双均线 · 近两年</span></div>
      <div class="bt-form">
        <div class="form-grid five">
          <div class="field"><label>股票代码</label><input id="btCode" value="600519" maxlength="6"></div>
          <div class="field"><label>策略</label><select id="btStrategy"><option value="ma">双均线交叉</option><option value="breakout">N日突破</option><option value="rsi">RSI 反转</option><option value="macd">MACD 金叉</option></select></div>
          <div class="field"><label>开始日期</label><input id="btStart" type="date" value="${shiftDate(today, -730)}"></div>
          <div class="field"><label>结束日期</label><input id="btEnd" type="date" value="${today}"></div>
          <div class="field"><label>初始资金（元）</label><input id="btCash" type="number" value="1000000" step="100000"></div>
        </div>
        <div class="bt-params" id="btParams">
          <div class="field" data-p="ma"><label>快均线</label><input id="btFast" type="number" value="5"></div>
          <div class="field" data-p="ma"><label>慢均线</label><input id="btSlow" type="number" value="20"></div>
          <div class="field" data-p="breakout"><label>突破周期 N</label><input id="btN" type="number" value="20"></div>
          <div class="field" data-p="breakout"><label>离场周期 M</label><input id="btM" type="number" value="10"></div>
          <div class="field" data-p="rsi"><label>RSI 周期</label><input id="btRsiN" type="number" value="14"></div>
          <div class="field" data-p="rsi"><label>超卖阈值</label><input id="btRsiBuy" type="number" value="30"></div>
          <div class="field" data-p="rsi"><label>超买阈值</label><input id="btRsiSell" type="number" value="70"></div>
          <div class="field" data-p="macd"><label>快线</label><input id="btMf" type="number" value="12"></div>
          <div class="field" data-p="macd"><label>慢线</label><input id="btMs" type="number" value="26"></div>
          <div class="field" data-p="macd"><label>信号线</label><input id="btMsig" type="number" value="9"></div>
        </div>
        <div class="screener-actions">
          <button class="btn primary" id="btRun" onclick="runBacktest()">开始回测</button>
          <span class="result-meta" id="btMeta">手续费 0.03%，卖出印花税 0.1%，滑点 0.1%</span>
        </div>
      </div>
    </div>
    <div id="btResult">${emptyHtml('设置参数后开始回测，结果会显示在这里')}</div>
    <div class="panel bt-ai-panel">
      <div class="panel-head"><h3>AI 策略助手</h3><span class="sub">本地规则解析 · 自动填参并执行回测</span><span class="spacer"></span><button class="link" onclick="clearBtChat()">清空对话</button></div>
      <div class="panel-body">
        <div class="bt-chat" id="btChat"></div>
        <div class="bt-ask">
          <textarea id="btAsk" placeholder="例如：600519 双均线 5/20，回测近两年；或 300750 MACD 金叉，近一年"></textarea>
          <button class="btn primary" onclick="askBacktestAI()">发送并回测</button>
        </div>
        <div class="bt-suggest"><button class="chip" onclick="fillBtAsk('600519 双均线 5/20 近两年')">茅台双均线</button><button class="chip" onclick="fillBtAsk('300750 MACD 金叉 近一年')">宁德 MACD</button><button class="chip" onclick="fillBtAsk('002594 20日突破 近半年')">比亚迪突破</button></div>
      </div>
    </div>`;

  $('#btStrategy').onchange = () => updateBtParams();
  updateBtParams();
  renderBtChat();
}

function updateBtParams() {
  const v = $('#btStrategy')?.value;
  $$('#btParams .field').forEach(f => { f.style.display = f.dataset.p === v ? '' : 'none'; });
}

/* ---------------- AI 策略助手（本地规则） ---------------- */
let _btChat = Store.get('bt_chat', []);
function renderBtChat() {
  const box = $('#btChat');
  if (!box) return;
  if (!_btChat.length) _btChat = [{ role: 'bot', text: '告诉我代码、策略和区间，我会自动填好参数并跑一遍回测。支持双均线、突破、RSI、MACD。' }];
  box.innerHTML = _btChat.map(m => `<div class="bt-msg ${m.role}">${esc(m.text)}</div>`).join('');
  box.scrollTop = box.scrollHeight;
}
function fillBtAsk(text) { const el = $('#btAsk'); if (el) { el.value = text; el.focus(); } }
function clearBtChat() { _btChat = []; Store.set('bt_chat', []); renderBtChat(); }
function parseBacktestRequest(text) {
  const code = (String(text).match(/\b(\d{6})\b/) || [])[1] || '';
  const strategy = /MACD/i.test(text) ? 'macd' : /RSI/i.test(text) ? 'rsi' : /突破|新高|平台/i.test(text) ? 'breakout' : 'ma';
  const pair = String(text).match(/(\d+)\s*\/\s*(\d+)/);
  const fast = pair ? +pair[1] : null;
  const slow = pair ? +pair[2] : null;
  let days = 730;
  if (/半年|6个月/.test(text)) days = 180;
  else if (/一年|12个月/.test(text)) days = 365;
  else if (/三年/.test(text)) days = 1095;
  else if (/今年/.test(text)) {
    const d = new Date();
    days = Math.max(30, Math.floor((Date.now() - new Date(d.getFullYear(), 0, 1).getTime()) / 86400000));
  }
  return { code, strategy, fast, slow, days };
}
async function askBacktestAI() {
  const el = $('#btAsk');
  const text = (el?.value || '').trim();
  if (!text) return toast('先输入一句回测指令', 'err');
  _btChat.push({ role: 'user', text });
  _btChat = _btChat.slice(-18);
   Store.set('bt_chat', _btChat);
  if (el) el.value = '';
  renderBtChat();
  const req = parseBacktestRequest(text);
  if (!req.code) {
    _btChat.push({ role: 'bot', text: '还需要一个 6 位股票代码，例如“600519 双均线 5/20 近两年”。' });
    renderBtChat(); return;
  }
  $('#btCode').value = req.code;
  $('#btStrategy').value = req.strategy;
  updateBtParams();
  if (req.fast) $('#btFast').value = req.fast;
  if (req.slow) $('#btSlow').value = req.slow;
  if (req.strategy === 'ma' && !req.slow) $('#btSlow').value = 20;
  if (req.strategy === 'ma' && !req.fast) $('#btFast').value = 5;
  $('#btEnd').value = guessTradeDate();
  $('#btStart').value = shiftDate(guessTradeDate(), -req.days);
  _btChat.push({ role: 'bot', text: `已解析：${req.code} · ${({ ma: '双均线', breakout: '突破', rsi: 'RSI', macd: 'MACD' })[req.strategy]} · 近 ${req.days} 天，开始回测…` });
  renderBtChat();
  await runBacktest();
  const meta = $('#btMeta')?.textContent || '回测已提交';
  _btChat.push({ role: 'bot', text: `回测完成：${meta}` });
  _btChat = _btChat.slice(-18);
  Store.set('bt_chat', _btChat);
  renderBtChat();
}

async function runBacktest() {
  const btn = $('#btRun');
  if (!btn) return;
  const code = ($('#btCode').value || '').trim();
  if (!/^[0-9]{6}$/.test(code)) return toast('请输入 6 位股票代码', 'err');
  const strategy = $('#btStrategy').value;
  const start = $('#btStart').value, end = $('#btEnd').value;
  const initCash = Math.max(1000, num($('#btCash').value) || 1000000);
  btn.disabled = true;
  $('#btMeta').textContent = '正在拉取历史行情…';
  try {
    const secid = secidOf(code);
    const [stockK, benchK, quote] = await Promise.all([
      API.kline(secid, 101, 900),
      API.kline(BENCH, 101, 900),
      API.stock(secid).catch(() => null),
    ]);
    if (!stockK.length) throw new Error('没有取到该股票的K线数据');
    const rows = stockK.filter(r => (!start || r.date >= start) && (!end || r.date <= end));
    if (rows.length < 60) throw new Error('区间内交易日不足 60 天，请放宽日期');
    const closes = rows.map(r => r.close);
    const signals = buildSignals(strategy, rows, closes);
    if (!signals.buy.some(Boolean)) throw new Error('该策略在区间内没有产生买入信号，可调整参数或区间');
    const result = simulate(rows, signals, initCash);
    if (!result.trades.length && !result.open) {
      throw new Error('区间内没有成交：初始资金可能不足一手（A股 100 股起买），或策略信号未触发');
    }
    const benchMap = Object.fromEntries(benchK.map(r => [r.date, r.close]));
    const benchSeries = rows.map(r => benchMap[r.date] ?? null);
    renderBacktestResult({ rows, result, benchSeries, quote, strategy, initCash, start, end });
    $('#btMeta').textContent = `${quote?.name || code} · ${rows[0].date} ~ ${rows[rows.length - 1].date} · ${rows.length} 个交易日`;
  } catch (e) {
    $('#btResult').innerHTML = `<div class="panel"><div class="empty">回测失败：${esc(e.message)}</div></div>`;
    toast('回测失败：' + e.message, 'err');
  } finally {
    btn.disabled = false;
  }
}

function buildSignals(strategy, rows, closes) {
  const buy = Array(rows.length).fill(false), sell = Array(rows.length).fill(false);
  if (strategy === 'ma') {
    const fastN = Math.max(2, num($('#btFast').value) || 5), slowN = Math.max(fastN + 1, num($('#btSlow').value) || 20);
    const f = calcSMA(closes, fastN), s = calcSMA(closes, slowN);
    for (let i = 1; i < rows.length; i++) {
      if (f[i] == null || s[i] == null || f[i - 1] == null || s[i - 1] == null) continue;
      if (f[i] > s[i] && f[i - 1] <= s[i - 1]) buy[i] = true;
      if (f[i] < s[i] && f[i - 1] >= s[i - 1]) sell[i] = true;
    }
  } else if (strategy === 'breakout') {
    const N = Math.max(3, num($('#btN').value) || 20), M = Math.max(2, num($('#btM').value) || 10);
    for (let i = Math.max(N, M); i < rows.length; i++) {
      const hh = Math.max(...closes.slice(i - N, i));
      const ll = Math.min(...closes.slice(i - M, i));
      if (closes[i] > hh) buy[i] = true;
      if (closes[i] < ll) sell[i] = true;
    }
  } else if (strategy === 'rsi') {
    const n = Math.max(2, num($('#btRsiN').value) || 14);
    const buyTh = num($('#btRsiBuy').value) || 30, sellTh = num($('#btRsiSell').value) || 70;
    const rsi = calcRSI(closes, n);
    for (let i = 1; i < rows.length; i++) {
      if (rsi[i] == null || rsi[i - 1] == null) continue;
      if (rsi[i] > buyTh && rsi[i - 1] <= buyTh) buy[i] = true;
      if (rsi[i] < sellTh && rsi[i - 1] >= sellTh) sell[i] = true;
    }
  } else {
    const { dif, dea } = calcMACD(closes);
    for (let i = 1; i < rows.length; i++) {
      if (dif[i] > dea[i] && dif[i - 1] <= dea[i - 1]) buy[i] = true;
      if (dif[i] < dea[i] && dif[i - 1] >= dea[i - 1]) sell[i] = true;
    }
  }
  return { buy, sell };
}

function simulate(rows, signals, initial) {
  let cash = initial, shares = 0, entryPrice = 0, entryDate = '', entryIdx = 0;
  const trades = [];
  const equity = [initial];
  const feeRate = 0.0003, stamp = 0.001, slip = 0.001;
  for (let i = 1; i < rows.length; i++) {
    if (shares === 0 && signals.buy[i - 1]) {
      const price = rows[i].open * (1 + slip);
      const maxShares = Math.floor(cash / (price * (1 + feeRate)) / 100) * 100;
      if (maxShares > 0) {
        const amount = maxShares * price;
        const fee = Math.max(5, amount * feeRate);
        cash -= amount + fee;
        shares = maxShares; entryPrice = price; entryDate = rows[i].date; entryIdx = i;
      }
    } else if (shares > 0 && signals.sell[i - 1]) {
      const price = rows[i].open * (1 - slip);
      const amount = shares * price;
      const fee = Math.max(5, amount * feeRate) + amount * stamp;
      cash += amount - fee;
      const pnl = amount - fee - shares * entryPrice;
      trades.push({ buyDate: entryDate, buyPrice: entryPrice, sellDate: rows[i].date, sellPrice: price, pnl, pct: (price / entryPrice - 1) * 100, days: i - entryIdx });
      shares = 0; entryPrice = 0;
    }
    equity.push(cash + shares * rows[i].close);
  }
  const final = equity[equity.length - 1];
  const total = final / initial - 1;
  const years = Math.max(0.1, equity.length / 252);
  const annual = Math.pow(final / initial, 1 / years) - 1;
  let peak = equity[0], maxDD = 0;
  equity.forEach(v => { peak = Math.max(peak, v); maxDD = Math.max(maxDD, 1 - v / peak); });
  const rets = [];
  for (let i = 1; i < equity.length; i++) rets.push(equity[i] / equity[i - 1] - 1);
  const avg = rets.reduce((a, b) => a + b, 0) / (rets.length || 1);
  const sd = Math.sqrt(rets.reduce((a, b) => a + (b - avg) ** 2, 0) / (rets.length || 1)) || 1e-9;
  const sharpe = (avg / sd) * Math.sqrt(252);
  const wins = trades.filter(t => t.pnl > 0);
  const losses = trades.filter(t => t.pnl <= 0);
  const grossWin = wins.reduce((a, b) => a + b.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((a, b) => a + b.pnl, 0));
  return {
    equity, trades, final, total, annual, maxDD, sharpe,
    winRate: trades.length ? wins.length / trades.length : 0,
    profitFactor: grossLoss > 0 ? grossWin / grossLoss : (grossWin > 0 ? 99 : 0),
    open: shares > 0,
  };
}

function renderBacktestResult({ rows, result, benchSeries, quote, strategy, initCash, start, end }) {
  const dates = rows.map(r => r.date);
  const closes = rows.map(r => r.close);
  const eq = result.equity.map(v => v / initCash * 100);
  const hold = closes.map(c => c / closes[0] * 100);
  const bench = benchSeries.map(v => v == null ? null : v / benchSeries.find(x => x != null) * 100);
  const dd = [];
  let peak = result.equity[0];
  result.equity.forEach(v => { peak = Math.max(peak, v); dd.push(-(1 - v / peak) * 100); });
  $('#btResult').innerHTML = `
    <div class="stat-grid bt-summary">
      <div class="stat"><label>策略总收益</label><b class="${cls(result.total)}">${fmtPct(result.total * 100)}</b><small>期末 ${fmtAmt(result.final)} 元</small></div>
      <div class="stat"><label>年化收益</label><b class="${cls(result.annual)}">${fmtPct(result.annual * 100)}</b><small>按 252 交易日折算</small></div>
      <div class="stat"><label>最大回撤</label><b class="down">-${fmt(result.maxDD * 100)}%</b><small>净值峰谷</small></div>
      <div class="stat"><label>夏普比率</label><b>${fmt(result.sharpe)}</b><small>无风险利率按 0</small></div>
      <div class="stat"><label>胜率</label><b>${fmt(result.winRate * 100)}%</b><small>${result.trades.length} 笔已平仓</small></div>
      <div class="stat"><label>盈亏比</label><b>${fmt(result.profitFactor)}</b><small>总盈利 / 总亏损</small></div>
      <div class="stat"><label>买入持有</label><b class="${cls((closes[closes.length - 1] / closes[0] - 1) * 100)}">${fmtPct((closes[closes.length - 1] / closes[0] - 1) * 100)}</b><small>同期 ${esc(quote?.name || '')}</small></div>
    </div>
    <div class="bt-charts">
      <div class="panel"><div class="panel-head"><h3>资金曲线</h3><span class="sub">策略 / 买入持有 / 上证指数</span></div><div id="btEquity"></div><div class="note-line">假设：信号收盘确认，次日开盘成交；买卖各 0.1% 滑点；佣金 0.03%（最低 5 元）；卖出印花税 0.1%；A股 100 股整数买入。</div></div>
      <div class="panel"><div class="panel-head"><h3>回撤曲线</h3><span class="sub">占总资产比例</span></div><div id="btDrawdown"></div><div class="note-line">回撤为策略净值相对历史高点的跌幅。回撤越深，说明策略对极端行情越敏感。</div></div>
    </div>
    <div class="panel">
      <div class="panel-head"><h3>交易明细</h3><span class="sub">最近 100 笔 · ${esc(strategyName(strategy))}</span><span class="spacer"></span><span class="dim">区间 ${esc(rows[0].date)} ~ ${esc(rows[rows.length - 1].date)}</span></div>
      <div class="panel-body no-pad"><div class="trades-table">${result.trades.length ? `<table class="grid"><thead><tr><th>买入日期</th><th>买入价</th><th>卖出日期</th><th>卖出价</th><th>收益率</th><th>持有天数</th><th>盈亏额</th></tr></thead><tbody>${result.trades.slice(-100).reverse().map(t => `<tr>
        <td>${esc(t.buyDate)}</td><td class="num">${fmt(t.buyPrice)}</td><td>${esc(t.sellDate)}</td><td class="num">${fmt(t.sellPrice)}</td>
        <td class="num ${cls(t.pct)}">${fmtPct(t.pct)}</td><td class="num">${t.days}</td><td class="num ${cls(t.pnl)}">${fmtAmt(t.pnl)}</td>
      </tr>`).join('')}</tbody></table>` : emptyHtml('区间内没有完成的交易')}</div></div>
    </div>`;

  setChart('btEquity', baseOption({
    tooltip: Object.assign({}, TOOLTIP, { valueFormatter: v => fmt(v) }),
    legend: { top: 4, left: 10, itemWidth: 9, itemHeight: 9, textStyle: { color: '#9aa6b8', fontSize: 10 } },
    grid: { left: 10, right: 14, top: 34, bottom: 12, containLabel: true },
    xAxis: { type: 'category', data: dates, boundaryGap: false, axisLine: AXIS.axisLine, axisLabel: { color: '#7f8b9f', fontSize: 9, interval: Math.max(1, Math.floor(dates.length / 6)) }, splitLine: { show: false } },
    yAxis: { type: 'value', scale: true, axisLabel: { color: '#7f8b9f', fontSize: 10, formatter: v => v.toFixed(0) }, splitLine: { lineStyle: { color: '#18202d' } } },
    series: [
      { name: '策略净值', type: 'line', data: eq, showSymbol: false, itemStyle: { color: '#ef4d4d' }, lineStyle: { color: '#ef4d4d', width: 1.6 } },
      { name: '买入持有', type: 'line', data: hold, showSymbol: false, itemStyle: { color: '#f0b429' }, lineStyle: { color: '#f0b429', width: 1.1 } },
      { name: '上证指数', type: 'line', data: bench, showSymbol: false, itemStyle: { color: '#5f6c80' }, lineStyle: { color: '#5f6c80', width: 1.1, type: 'dashed' } },
    ],
  }));

  setChart('btDrawdown', baseOption({
    tooltip: Object.assign({}, TOOLTIP, { valueFormatter: v => fmt(v) + '%' }),
    grid: { left: 10, right: 14, top: 18, bottom: 12, containLabel: true },
    xAxis: { type: 'category', data: dates, boundaryGap: false, axisLine: AXIS.axisLine, axisLabel: { show: false }, splitLine: { show: false } },
    yAxis: { type: 'value', max: 0, axisLabel: { color: '#7f8b9f', fontSize: 10, formatter: v => v.toFixed(0) + '%' }, splitLine: { lineStyle: { color: '#18202d' } } },
    series: [{ name: '回撤', type: 'line', data: dd, showSymbol: false, areaStyle: { color: 'rgba(23,181,121,.35)' }, lineStyle: { color: '#17b579', width: 1 } }],
  }));
  if (result.open) toast('注意：当前仍有持仓，期末按收盘价计入净值，未计入平仓交易', '');
}

function strategyName(s) { return { ma: '双均线交叉', breakout: 'N日突破', rsi: 'RSI 反转', macd: 'MACD 金叉' }[s] || s; }

/* ---------------- 市场风格 ---------------- */
const STYLE_INDICES = [
  { code: '000016', market: 1, name: '上证50', tag: '大盘价值' },
  { code: '000300', market: 1, name: '沪深300', tag: '大盘' },
  { code: '000905', market: 1, name: '中证500', tag: '中盘' },
  { code: '000852', market: 1, name: '中证1000', tag: '小盘' },
  { code: '399006', market: 0, name: '创业板指', tag: '成长' },
  { code: '000922', market: 1, name: '中证红利', tag: '价值' },
];

async function viewStyle() {
  const token = SZJ.token;
  viewRoot.innerHTML = `
    <div class="view-title"><h2>市场风格</h2><p>大小盘 / 成长价值 · 相对强弱与风格切换</p></div>
    <div class="style-cards" id="styleCards"><div class="style-card"><label>加载中</label><b>--</b></div></div>
    <div class="panel" style="margin-bottom:12px"><div class="panel-head"><h3>主要指数相对走势</h3><span class="sub">90 个交易日 · 归一化 100</span></div><div class="panel-body" style="padding:0"><div id="styleChart">${loadingHtml()}</div></div></div>
    <div class="style-ratios">
      <div class="panel"><div class="panel-head"><h3>大小盘比值</h3><span class="sub">沪深300 / 中证1000</span></div><div id="ratioSize" class="style-ratio-box"></div></div>
      <div class="panel"><div class="panel-head"><h3>成长价值比值</h3><span class="sub">创业板指 / 上证50</span></div><div id="ratioValue" class="style-ratio-box"></div></div>
    </div>
    <div class="panel" style="margin-top:12px"><div class="panel-head"><h3>指数表现对比</h3><span class="sub">近 5 / 20 / 60 日</span></div><div class="panel-body no-pad"><table class="grid" id="styleTable"><thead><tr><th>指数</th><th>风格</th><th>最新</th><th>5日</th><th>20日</th><th>60日</th><th>20日超额(对上证)</th></tr></thead><tbody><tr><td colspan="7" class="dim" style="text-align:center">加载中…</td></tr></tbody></table></div>
      <div class="rotation-note">比值上行代表前者相对走强：大小盘比值上行=大盘占优，成长价值比值上行=成长占优。数据由公开行情计算，仅供研究。</div>
    </div>`;

  try {
    const [klines, bench] = await Promise.all([
      Promise.all(STYLE_INDICES.map(x => API.indexKline(`${x.market}.${x.code}`, 101, 120))),
      API.indexKline(BENCH, 101, 120),
    ]);
    if (token !== SZJ.token) return;
    const n = Math.min(...klines.map(k => k.length), bench.length, 90);
    const series = klines.map(k => k.slice(-n));
    const benchS = bench.slice(-n);
    const dates = series[0].map(r => r.date);
    const norm = k => { const base = k[0].close; return k.map(r => +(r.close / base * 100).toFixed(2)); };
    const colorList = ['#ef4d4d', '#f0b429', '#4c8dff', '#a78bfa', '#17b579', '#f97316'];

    setChart('styleChart', baseOption({
      tooltip: { trigger: 'axis', backgroundColor: 'rgba(14,20,30,.95)', borderColor: '#2b374a', textStyle: { color: '#dfe6f2', fontSize: 11 } },
      legend: { top: 5, left: 10, itemWidth: 9, itemHeight: 9, textStyle: { color: '#9aa6b8', fontSize: 10 } },
      grid: { left: 10, right: 14, top: 36, bottom: 10, containLabel: true },
      xAxis: { type: 'category', data: dates, boundaryGap: false, axisLine: AXIS.axisLine, axisLabel: { color: '#7f8b9f', fontSize: 9, interval: Math.max(1, Math.floor(n / 6)) }, splitLine: { show: false } },
      yAxis: { type: 'value', scale: true, axisLabel: { color: '#7f8b9f', fontSize: 10 }, splitLine: { lineStyle: { color: '#18202d' } } },
      series: STYLE_INDICES.map((x, i) => ({ name: x.name, type: 'line', data: norm(series[i]), showSymbol: false, itemStyle: { color: colorList[i] }, lineStyle: { width: 1.4, color: colorList[i] }, emphasis: { focus: 'series' } })),
    }));

    const ratioSize = series[1].map((r, i) => +(r.close / series[3][i].close * 100).toFixed(2));
    const ratioValue = series[4].map((r, i) => +(r.close / series[0][i].close * 100).toFixed(2));
    drawRatioChart('ratioSize', dates, ratioSize, '#4c8dff');
    drawRatioChart('ratioValue', dates, ratioValue, '#a78bfa');

    const stats = STYLE_INDICES.map((x, i) => {
      const k = series[i];
      const ret = m => k.length > m ? (k[k.length - 1].close / k[k.length - 1 - m].close - 1) * 100 : null;
      const b20 = benchS.length > 20 ? (benchS[benchS.length - 1].close / benchS[benchS.length - 21].close - 1) * 100 : null;
      return { name: x.name, tag: x.tag, price: k[k.length - 1].close, r5: ret(5), r20: ret(20), r60: ret(60), ex20: ret(20) == null || b20 == null ? null : ret(20) - b20 };
    });

    $('#styleTable tbody').innerHTML = stats.map(s => `<tr>
      <td>${esc(s.name)}</td><td class="dim">${esc(s.tag)}</td><td class="num">${fmt(s.price, 0)}</td>
      <td class="num ${cls(s.r5)}">${fmtPct(s.r5)}</td><td class="num ${cls(s.r20)}">${fmtPct(s.r20)}</td><td class="num ${cls(s.r60)}">${fmtPct(s.r60)}</td>
      <td class="num ${cls(s.ex20)}">${fmtSigned(s.ex20)}</td></tr>`).join('');

    const size20 = (ratioSize[ratioSize.length - 1] / ratioSize[Math.max(0, ratioSize.length - 21)] - 1) * 100;
    const value20 = (ratioValue[ratioValue.length - 1] / ratioValue[Math.max(0, ratioValue.length - 21)] - 1) * 100;
    const sizeLabel = size20 > 0 ? '大盘占优' : '小盘占优';
    const valueLabel = value20 > 0 ? '成长占优' : '价值占优';
    const best = [...stats].sort((a, b) => (b.r20 || -99) - (a.r20 || -99))[0];
    $('#styleCards').innerHTML = `
      <div class="style-card"><label>大小盘（近20日比值）</label><b class="${size20 > 0 ? 'up' : 'down'}">${sizeLabel}</b><p>沪深300/中证1000 比值 ${fmtSigned(size20)}%，${size20 > 0 ? '大盘相对走强' : '小盘相对走强'}。</p></div>
      <div class="style-card"><label>成长价值（近20日比值）</label><b class="${value20 > 0 ? 'up' : 'down'}">${valueLabel}</b><p>创业板指/上证50 比值 ${fmtSigned(value20)}%，${value20 > 0 ? '成长风格占优' : '价值风格占优'}。</p></div>
      <div class="style-card"><label>近20日最强指数</label><b>${esc(best?.name || '--')}</b><p>20 日涨幅 ${fmtPct(best?.r20)}，当前风格偏向 ${esc(best?.tag || '')}。</p></div>`;
  } catch (e) {
    if (token === SZJ.token) toast('风格数据加载失败：' + e.message, 'err');
  }
}

function drawRatioChart(id, dates, data, color) {
  setChart(id, baseOption({
    tooltip: { trigger: 'axis', backgroundColor: 'rgba(14,20,30,.95)', borderColor: '#2b374a', textStyle: { color: '#dfe6f2', fontSize: 11 }, valueFormatter: v => fmt(v) },
    grid: { left: 10, right: 14, top: 16, bottom: 10, containLabel: true },
    xAxis: { type: 'category', data: dates, boundaryGap: false, axisLine: AXIS.axisLine, axisLabel: { color: '#7f8b9f', fontSize: 9, interval: Math.max(1, Math.floor(dates.length / 4)) }, splitLine: { show: false } },
    yAxis: { type: 'value', scale: true, axisLabel: { color: '#7f8b9f', fontSize: 10 }, splitLine: { lineStyle: { color: '#18202d' } } },
    series: [{ type: 'line', data, showSymbol: false, lineStyle: { color, width: 1.4 }, areaStyle: { color: color + '22' } }],
  }));
}

/* ---------------- 资讯 ---------------- */
let _newsState = { list: [], sortEnd: '', timer: 0, tab: 'all' };

async function viewNews() {
  const token = SZJ.token;
  viewRoot.innerHTML = `
    <div class="view-title"><h2>资讯</h2><p>东方财富 7×24 快讯 · 支持公告筛选与本地书签</p></div>
    <div class="news-toolbar">
      <div class="seg" id="newsTabs"><button data-tab="all" class="${_newsState.tab === 'all' ? 'active' : ''}">全部</button><button data-tab="fast" class="${_newsState.tab === 'fast' ? 'active' : ''}">快讯</button><button data-tab="announcement" class="${_newsState.tab === 'announcement' ? 'active' : ''}">公告</button><button data-tab="bookmarks" class="${_newsState.tab === 'bookmarks' ? 'active' : ''}">我的书签</button></div>
      <button class="btn" onclick="loadNews(false)">刷新</button>
      <label class="dim" style="font-size:11px;display:flex;align-items:center;gap:5px"><input type="checkbox" id="newsAuto"> 自动刷新（60秒）</label>
      <input id="newsFilter" placeholder="筛选关键词…">
      <span class="spacer"></span><span class="result-meta" id="newsMeta"></span>
    </div>
    <div class="panel"><div class="panel-head"><h3 id="newsTitle">快讯流</h3><span class="sub">来源：东方财富</span><span class="spacer"></span><button class="link" onclick="loadNews(false)">最新</button></div>
      <div class="panel-body no-pad"><div class="news-list" id="newsList">${loadingHtml()}</div>
      <div class="research-pager"><button class="btn small" id="newsMore" onclick="loadNews(true)">加载更多</button></div></div>
    </div>`;
  $$('#newsTabs button').forEach(b => b.onclick = () => { _newsState.tab = b.dataset.tab; viewNews(); });
  $('#newsFilter').oninput = debounce(() => renderNews(), 200);
  $('#newsAuto').onchange = e => {
    clearInterval(_newsState.timer);
    if (e.target.checked) _newsState.timer = setInterval(() => { if ($('#newsList')) loadNews(false, true); else clearInterval(_newsState.timer); }, 60000);
  };
  if (_newsState.list.length) renderNews(); else await loadNews(false, false, token);
}

async function loadNews(more = false, silent = false, token = SZJ.token) {
  const box = $('#newsList');
  if (!box) return;
  if (!more) box.innerHTML = loadingHtml('正在拉取快讯…');
  try {
    const r = await API.news(50, more ? _newsState.sortEnd : '');
    if (token !== SZJ.token && !silent) return;
    if (more) _newsState.list = _newsState.list.concat(r.list); else { _newsState.list = r.list; _newsState.sortEnd = r.sortEnd; }
    if (!more && r.sortEnd) _newsState.sortEnd = r.sortEnd;
    renderNews();
    $('#newsMeta').textContent = `已加载 ${_newsState.list.length} 条 · 更新 ${new Date().toLocaleTimeString('zh-CN', { hour12: false })}`;
    $('#newsMore').style.display = r.list.length >= 20 ? '' : 'none';
  } catch (e) {
    if (!silent) { box.innerHTML = errHtml(e.message, 'news'); }
  }
}

function newsBookmarks() { return Store.get('news_bookmarks', []); }
function saveNewsBookmarks(list) { Store.set('news_bookmarks', list.slice(-120)); }
function newsKey(n) { return String(n.code || n.title || ''); }

function toggleNewsBookmark(key) {
  const list = newsBookmarks();
  const idx = list.findIndex(x => newsKey(x) === key);
  if (idx >= 0) { list.splice(idx, 1); toast('已取消书签'); }
  else {
    const item = _newsState.list.find(n => newsKey(n) === key) || list.find(n => newsKey(n) === key);
    if (!item) return;
    list.push({ code: item.code, title: item.title, summary: item.summary, showTime: item.showTime });
    toast('已加入书签', 'ok');
  }
  saveNewsBookmarks(list);
  renderNews();
}

function renderNews() {
  const box = $('#newsList');
  if (!box) return;
  const kw = ($('#newsFilter')?.value || '').trim();
  let rows = _newsState.tab === 'bookmarks' ? newsBookmarks() : _newsState.list;
  if (_newsState.tab === 'announcement') rows = rows.filter(n => /公告|年报|季报|半年报|业绩|披露|预告/i.test((n.title || '') + ' ' + (n.summary || '')));
  if (_newsState.tab === 'fast') rows = rows.filter(n => !/公告|年报|季报|半年报|业绩|披露|预告/i.test((n.title || '') + ' ' + (n.summary || '')));
  rows = rows.filter(n => !kw || ((n.title || '') + ' ' + (n.summary || '')).includes(kw));
  const title = $('#newsTitle');
  if (title) title.textContent = { all: '快讯流', fast: '市场快讯', announcement: '公告 / 财报', bookmarks: '我的书签' }[_newsState.tab] || '快讯流';
  if (!rows.length) { box.innerHTML = emptyHtml(_newsState.tab === 'bookmarks' ? '还没有书签，点击资讯右侧星标收藏' : '没有匹配的快讯'); return; }
  const marked = new Set(newsBookmarks().map(newsKey));
  box.innerHTML = rows.map(n => {
    const key = newsKey(n);
    const url = n.code ? `https://finance.eastmoney.com/a/${n.code}.html` : '#';
    return `<div class="news-item">
      <time>${esc((n.showTime || '').slice(5, 16))}</time>
      <div class="nbody"><h4>${esc(n.title || '')}</h4><p>${esc((n.summary || '').slice(0, 180))}</p></div>
      <button class="news-star ${marked.has(key) ? 'active' : ''}" title="书签" onclick="toggleNewsBookmark('${esc(key)}')">${marked.has(key) ? '★' : '☆'}</button>
      ${n.code ? `<a href="${url}" target="_blank" rel="noopener">原文</a>` : ''}
    </div>`;
  }).join('');
}

/* ---------------- 龙虎榜 ---------------- */
let _bbState = { date: dataTradeDate(), data: [] };

async function viewBillboard(params = {}) {
  const token = SZJ.token;
  if (params.date) _bbState.date = params.date;
  const date = _bbState.date;
  viewRoot.innerHTML = `
    <div class="view-title"><h2>龙虎榜</h2><p>每日上榜明细 · 按机构/营业部净买入排序</p></div>
    <div class="toolbar">
      <label class="dim" style="font-size:11px">交易日</label>
      <input type="date" id="bbDate" value="${esc(date)}" style="height:30px;background:#0c1119;border:1px solid var(--line2);border-radius:6px;color:var(--text);padding:0 8px">
      <button class="btn" onclick="loadBillboard(document.getElementById('bbDate').value)">查询</button>
      <span class="spacer"></span>
      <select id="bbReason" style="height:30px;background:#0c1119;border:1px solid var(--line2);border-radius:6px;color:var(--text);padding:0 8px"><option value="">全部上榜原因</option></select>
      <label class="dim" style="font-size:11px;display:flex;align-items:center;gap:4px"><input type="checkbox" id="bbPositive"> 只看净买入</label>
    </div>
    <div class="panel">
      <div class="bb-summary" id="bbSummary"><span>加载中…</span></div>
      <div class="panel-body no-pad"><div class="bb-table" id="bbTable">${loadingHtml()}</div>
      <div class="rotation-note">龙虎榜为交易所公开披露的异动个股成交明细，数据来自东方财富数据中心。上榜不等于推荐，注意游资与机构席位差异。</div></div>
    </div>`;
  $('#bbDate').onchange = e => loadBillboard(e.target.value);
  $('#bbReason').onchange = renderBillboard;
  $('#bbPositive').onchange = renderBillboard;
  await loadBillboard(date, token);
}

async function loadBillboard(date, token = SZJ.token) {
  if (!$('#bbTable')) return;
  $('#bbTable').innerHTML = loadingHtml('正在查询龙虎榜…');
  _bbState.date = date;
  try {
    let data = [], usedDate = date;
    for (let i = 0; i < 6; i++) {
      const r = await API.billboard(usedDate);
      if (r.data && r.data.length) { data = r.data; break; }
      usedDate = shiftDate(usedDate, -1);
    }
    if (token !== SZJ.token || !$('#bbTable')) return;
    _bbState.data = data;
    const totalNet = data.reduce((a, x) => a + (x.BILLBOARD_NET_AMT || 0), 0);
    const posNet = data.filter(x => (x.BILLBOARD_NET_AMT || 0) > 0).reduce((a, x) => a + x.BILLBOARD_NET_AMT, 0);
    const negNet = data.filter(x => (x.BILLBOARD_NET_AMT || 0) < 0).reduce((a, x) => a + x.BILLBOARD_NET_AMT, 0);
    const reasons = [...new Set(data.map(x => x.EXPLANATION).filter(Boolean))];
    $('#bbReason').innerHTML = '<option value="">全部上榜原因</option>' + reasons.map(r => `<option value="${esc(r)}">${esc(r)}</option>`).join('');
    $('#bbSummary').innerHTML = `<span>交易日 <b>${esc(data.length ? usedDate : date)}</b></span><span>上榜 <b>${data.length}</b> 条</span><span>净买入合计 <b class="${cls(totalNet)}">${fmtAmt(totalNet)}</b></span><span>净买入榜合计 <b class="up">${fmtAmt(posNet)}</b></span><span>净卖出榜合计 <b class="down">${fmtAmt(negNet)}</b></span>`;
    if (usedDate !== date) $('#bbDate').value = usedDate;
    renderBillboard();
    if (!data.length) $('#bbTable').innerHTML = emptyHtml('该交易日没有龙虎榜数据');
  } catch (e) {
    if (token === SZJ.token) $('#bbTable').innerHTML = errHtml(e.message, 'billboard');
  }
}

function renderBillboard() {
  const box = $('#bbTable');
  if (!box || !_bbState.data.length) return;
  const reason = $('#bbReason')?.value || '';
  const positive = $('#bbPositive')?.checked;
  let rows = _bbState.data.filter(x => (!reason || x.EXPLANATION === reason) && (!positive || (x.BILLBOARD_NET_AMT || 0) > 0));
  if (!rows.length) { box.innerHTML = emptyHtml('没有符合筛选条件的记录'); return; }
  box.innerHTML = `<table class="grid">
    <thead><tr><th style="width:20%">名称</th><th>收盘</th><th>涨跌幅</th><th>净买入</th><th>买入额</th><th>卖出额</th><th>换手</th><th style="width:30%">上榜原因</th></tr></thead>
    <tbody>${rows.map(x => `<tr onclick="openStock({code:'${esc(x.SECURITY_CODE)}',name:'${esc(x.SECURITY_NAME_ABBR)}',secid:secidOf('${esc(x.SECURITY_CODE)}')})" style="cursor:pointer">
      <td><div class="name"><span>${esc(x.SECURITY_NAME_ABBR)}</span><span class="code">${esc(x.SECURITY_CODE)}</span></div></td>
      <td class="num">${fmt(x.CLOSE_PRICE)}</td>
      <td class="num ${cls(x.CHANGE_RATE)}">${fmtPct(x.CHANGE_RATE)}</td>
      <td class="num ${cls(x.BILLBOARD_NET_AMT)}">${fmtAmt(x.BILLBOARD_NET_AMT)}</td>
      <td class="num">${fmtAmt(x.BILLBOARD_BUY_AMT)}</td>
      <td class="num">${fmtAmt(x.BILLBOARD_SELL_AMT)}</td>
      <td class="num">${fmt(x.TURNOVERRATE)}%</td>
      <td class="dim" title="${esc(x.EXPLANATION)}" style="overflow:hidden;text-overflow:ellipsis">${esc(x.EXPLANATION || '')}</td>
    </tr>`).join('')}</tbody></table>`;
}

/* ---------------- 笔记 ---------------- */
let _noteState = { id: null, filter: '' };

function viewNotes() {
  viewRoot.innerHTML = `
    <div class="view-title"><h2>笔记</h2><p>交易记录 / 个股逻辑 / 复盘想法 · 本地保存</p></div>
    <div class="toolbar">
      <button class="btn primary" onclick="newNote()">+ 新建笔记</button>
      <input id="noteFilter" placeholder="搜索笔记…" style="height:30px;width:220px;background:#0c1119;border:1px solid var(--line2);border-radius:6px;color:var(--text);padding:0 9px;outline:none" value="${esc(_noteState.filter)}">
      <span class="spacer"></span>
      <button class="btn ghost" onclick="exportLocalData()">备份全部本地数据</button>
      <button class="btn ghost" onclick="importLocalData()">恢复备份</button>
      <button class="btn ghost" onclick="exportNotes()">导出全部 Markdown</button>
      <span class="result-meta" id="noteCount"></span>
    </div>
    <div class="notes-layout">
      <div class="panel"><div class="panel-head"><h3>笔记列表</h3><span class="sub">本地存储</span></div><div class="panel-body no-pad"><div class="notes-list" id="notesList"></div></div></div>
      <div class="panel"><div class="panel-head"><h3 id="noteEditorTitle">新建笔记</h3><span class="sub">支持纯文本 / Markdown 语法</span><span class="spacer"></span><button class="link" onclick="deleteNote()">删除</button></div>
        <div class="note-editor">
          <div class="field"><label>标题</label><input id="noteTitle" placeholder="例如：中际旭创 趋势跟踪计划"></div>
          <div class="form-grid" style="grid-template-columns:1fr 1fr 1fr;margin-bottom:10px">
            <div class="field"><label>关联代码</label><input id="noteCode" placeholder="如 300308"></div>
            <div class="field"><label>标签</label><input id="noteTags" placeholder="趋势 / 龙头 / 观察"></div>
            <div class="field"><label>日期</label><input id="noteDate" type="date" value="${fmtDate()}"></div>
          </div>
          <div class="field"><label>正文</label><textarea id="noteContent" placeholder="写下你的逻辑、买点、风险与计划…"></textarea></div>
          <div class="actions"><button class="btn ghost" onclick="newNote()">清空</button><button class="btn primary" onclick="saveNote()">保存笔记</button></div>
        </div>
      </div>
    </div>`;
  $('#noteFilter').oninput = debounce(e => { _noteState.filter = e.target.value.trim(); renderNoteList(); }, 200);
  renderNoteList();
  fillNoteEditor();
}

function notesData() { return Store.get('notes', []); }
function saveNotesData(list) { Store.set('notes', list); }

function renderNoteList() {
  const box = $('#notesList');
  if (!box) return;
  const list = notesData().filter(n => !_noteState.filter || [n.title, n.content, n.code, n.tags].join(' ').includes(_noteState.filter));
  $('#noteCount').textContent = `共 ${notesData().length} 篇`;
  if (!list.length) { box.innerHTML = '<div class="empty-mini">还没有笔记，点“新建笔记”开始记录。</div>'; return; }
  box.innerHTML = list.map(n => `<div class="note-item ${n.id === _noteState.id ? 'active' : ''}" onclick="selectNote('${n.id}')">
    <h4>${esc(n.title || '未命名笔记')}</h4>
    <p>${esc((n.content || '').slice(0, 90))}</p>
    <time>${esc(n.date || '')} ${n.code ? '· ' + esc(n.code) : ''} ${n.tags ? '· ' + esc(n.tags) : ''}</time>
  </div>`).join('');
}

function fillNoteEditor() {
  const note = notesData().find(n => n.id === _noteState.id);
  if (!note) {
    _noteState.id = null;
    if ($('#noteEditorTitle')) $('#noteEditorTitle').textContent = '新建笔记';
    ['noteTitle', 'noteCode', 'noteTags', 'noteContent'].forEach(id => { const el = $('#' + id); if (el) el.value = ''; });
    const nd = $('#noteDate'); if (nd) nd.value = fmtDate();
    return;
  }
  $('#noteEditorTitle').textContent = '编辑笔记';
  $('#noteTitle').value = note.title || '';
  $('#noteCode').value = note.code || '';
  $('#noteTags').value = note.tags || '';
  $('#noteDate').value = note.date || fmtDate();
  $('#noteContent').value = note.content || '';
}

function newNote() {
  _noteState.id = null;
  renderNoteList();
  fillNoteEditor();
  $('#noteTitle')?.focus();
}

function selectNote(id) {
  _noteState.id = id;
  renderNoteList();
  fillNoteEditor();
}

function saveNote() {
  const title = ($('#noteTitle').value || '').trim();
  const content = $('#noteContent').value || '';
  if (!title) return toast('请填写标题', 'err');
  const list = notesData();
  const existing = list.find(n => n.id === _noteState.id);
  const note = {
    id: existing?.id || ('n' + Date.now()),
    title, content,
    code: ($('#noteCode').value || '').trim(),
    tags: ($('#noteTags').value || '').trim(),
    date: $('#noteDate').value || fmtDate(),
    updated: new Date().toISOString(),
  };
  if (existing) Object.assign(existing, note); else list.unshift(note);
  saveNotesData(list);
  _noteState.id = note.id;
  renderNoteList(); fillNoteEditor();
  toast('笔记已保存', 'ok');
}

function deleteNote() {
  if (!_noteState.id) return toast('当前没有可删除的笔记', 'err');
  if (!confirm('确定删除这篇笔记？')) return;
  saveNotesData(notesData().filter(n => n.id !== _noteState.id));
  _noteState.id = null;
  renderNoteList(); fillNoteEditor();
  toast('笔记已删除');
}

function exportNotes() {
  const list = notesData();
  if (!list.length) return toast('还没有笔记', 'err');
  const md = list.map(n => `# ${n.title}\n\n- 日期：${n.date || ''}\n${n.code ? '- 代码：' + n.code + '\n' : ''}${n.tags ? '- 标签：' + n.tags + '\n' : ''}\n${n.content || ''}\n`).join('\n---\n\n');
  downloadText(md, '山楂卷_笔记_' + fmtDate() + '.md');
  toast('已导出 Markdown', 'ok');
}

function collectLocalData() {
  const values = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || !key.startsWith('szj_')) continue;
    try { values[key] = JSON.parse(localStorage.getItem(key)); }
    catch (e) { values[key] = localStorage.getItem(key); }
  }
  return {
    app: '山楂卷终端',
    exportedAt: new Date().toISOString(),
    values,
  };
}

function exportLocalData() {
  const data = collectLocalData();
  downloadText(JSON.stringify(data, null, 2), '山楂卷_本地备份_' + fmtDate() + '.json', 'application/json;charset=utf-8');
  toast('已备份自选、笔记和设置', 'ok');
}

function importLocalData() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.onchange = async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    let data;
    try { data = JSON.parse(await file.text()); }
    catch (e) { return toast('备份文件不是有效 JSON', 'err'); }
    if (!data || typeof data.values !== 'object' || data.values === null) {
      return toast('备份文件缺少 values 字段', 'err');
    }
    const entries = Object.entries(data.values).filter(([k]) => k.startsWith('szj_'));
    if (!entries.length) return toast('备份里没有可恢复的本地数据', 'err');
    if (!confirm(`将用备份覆盖当前自选、笔记和设置（${entries.length} 项），确定恢复？`)) return;
    entries.forEach(([k, v]) => localStorage.setItem(k, JSON.stringify(v)));
    toast('备份已恢复，正在刷新页面', 'ok');
    setTimeout(() => location.reload(), 600);
  };
  input.click();
}

function downloadText(text, filename, mime = 'text/markdown;charset=utf-8') {
  const blob = new Blob([text], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------------- 复盘 ---------------- */
let _reviewState = { current: null, date: '' };

function viewReview() {
  if (!_reviewState.date) _reviewState.date = fmtDate();
  viewRoot.innerHTML = `
    <div class="view-title"><h2>复盘</h2><p>看板 + 复盘底稿 + 历史记录 · 一键汇总当日市场数据</p></div>
    <div class="toolbar">
      <button class="btn ghost" onclick="shiftReviewDate(-1)">← 上一日</button>
      <input id="revDate" type="date" value="${_reviewState.date}" onchange="onReviewDateChange(this.value)">
      <button class="btn ghost" onclick="shiftReviewDate(1)">下一日 →</button>
      <button class="btn ghost" onclick="goLatestReview()">回到最新</button>
      <button class="btn primary" id="revGen" onclick="generateReview()">一键生成今日复盘</button>
      <button class="btn" onclick="saveReview()">保存复盘</button>
      <button class="btn ghost" onclick="exportReview()">导出 Markdown</button>
      <span class="spacer"></span>
      <span class="result-meta" id="revStatus">${esc(_reviewState.current ? '正在编辑：' + _reviewState.current.date : '暂无草稿')}</span>
    </div>
    <div id="reviewDashboard">${loadingHtml('正在汇总复盘看板…')}</div>
    <div class="review-layout">
      <div class="panel"><div class="panel-head"><h3>复盘底稿</h3><span class="sub">自动数据 + 你的计划</span><span class="spacer"></span><span class="dim" id="revDateLabel">${_reviewState.date} ${weekdayName(_reviewState.date)}</span></div>
        <div class="review-editor"><textarea id="revContent" placeholder="点“一键生成今日复盘”，自动汇总指数、情绪、板块、资金、龙虎榜与自选表现…">${esc(_reviewState.current?.content || '')}</textarea></div>
      </div>
      <div class="panel"><div class="panel-head"><h3>历史复盘</h3><span class="sub">本地保存</span></div><div class="panel-body no-pad"><div class="review-history" id="reviewHistory"></div></div></div>
    </div>`;
  renderReviewHistory();
  renderReviewDashboard();
}

async function renderReviewDashboard() {
  const box = $('#reviewDashboard');
  if (!box) return;
  const today = dataTradeDate();
  const watch = watchList();
  try {
    const [indices, breadth, sectors, zt, dt, watchQ] = await Promise.all([
      API.indices().catch(() => []),
      API.breadth().catch(() => null),
      API.sectors('industry', 100, 'f3').catch(() => []),
      API.ztPool(today).catch(() => ({ count: 0, list: [] })),
      API.dtPool(today).catch(() => ({ count: 0, list: [] })),
      watch.length ? API.ulist(watch.map(x => x.secid).join(','), 'f2,f3,f12,f14').catch(() => []) : Promise.resolve([]),
    ]);
    if (!$('#reviewDashboard')) return;
    const mainIdx = indices.filter(x => ['000001', '399001', '399006', '000688', '000300', '000905'].includes(String(x.code))).slice(0, 6);
    const up = breadth?.up || 0, down = breadth?.down || 0, flat = breadth?.flat || 0;
    const total = breadth?.total || up + down + flat;
    const upPct = total ? up / total * 100 : 0;
    const amt = breadth?.amount || mainIdx.reduce((a, x) => a + (x.amount || 0), 0);
    const ztCount = zt.count || (zt.list || []).length || 0;
    const dtCount = dt.count || (dt.list || []).length || 0;
    const secSorted = sectors.slice().sort((a, b) => (b.chg || 0) - (a.chg || 0));
    box.innerHTML = `
      <div class="review-dashboard">
        <div class="review-idx-grid">${mainIdx.map(x => `<div class="review-idx ${cls(x.chg)}"><label>${esc(INDEX_MAP[x.code]?.name || x.name)}</label><b>${fmt(x.price, 2)}</b><span>${fmtPct(x.chg)} · ${fmtAmt(x.amount)}</span></div>`).join('') || '<div class="empty-mini">指数数据暂不可用</div>'}</div>
        <div class="review-breadth panel-like">
          <div class="panel-head"><h3>市场宽度</h3><span class="sub">${today} 收盘 · ${total || '--'} 只</span></div>
          <div class="breadth-line"><span class="up">上涨 ${up}</span><span class="flat">平 ${flat}</span><span class="down">下跌 ${down}</span><span class="dim">涨停 ${ztCount} / 跌停 ${dtCount}</span><span class="dim">成交额 ${fmtAmt(amt)}</span></div>
          <div class="breadth-bar"><i class="up" style="width:${upPct.toFixed(1)}%"></i><i class="down" style="width:${(100 - upPct).toFixed(1)}%"></i></div>
        </div>
        <div class="review-side-grid">
          <div class="panel-like"><div class="panel-head"><h3>板块领涨</h3><span class="sub">行业</span></div><div class="review-sec-list">${secSorted.slice(0, 6).map(s => `<div><span>${esc(s.name)}</span><b class="up">${fmtPct(s.chg)}</b><em>${fmtAmt(s.amount)}</em></div>`).join('') || '<div class="empty-mini">暂无板块数据</div>'}</div></div>
          <div class="panel-like"><div class="panel-head"><h3>板块领跌</h3><span class="sub">行业</span></div><div class="review-sec-list">${secSorted.slice(-5).reverse().map(s => `<div><span>${esc(s.name)}</span><b class="down">${fmtPct(s.chg)}</b><em>${fmtAmt(s.amount)}</em></div>`).join('') || '<div class="empty-mini">暂无板块数据</div>'}</div></div>
        </div>
        <div class="review-watch panel-like"><div class="panel-head"><h3>自选表现</h3><span class="sub">${watchQ.length} 只</span><span class="spacer"></span><button class="link" onclick="go('watchlist')">查看自选</button></div><div class="review-watch-list">${watchQ.slice().sort((a, b) => (b.chg || -99) - (a.chg || -99)).map(s => `<div><span>${esc(s.name)}</span><b class="${cls(s.chg)}">${fmtPct(s.chg)}</b><em>${fmt(s.price)}</em></div>`).join('') || '<div class="empty-mini">暂无自选股</div>'}</div></div>
      </div>`;
  } catch (e) {
    if ($('#reviewDashboard')) box.innerHTML = `<div class="panel"><div class="empty">复盘看板加载失败：${esc(e.message)}</div></div>`;
  }
}

function shiftReviewDate(delta) {
  const d = shiftDate(_reviewState.date || fmtDate(), delta);
  _reviewState.date = d;
  _reviewState.current = reviewsData().find(r => r.date === d) || null;
  viewReview();
}

function goLatestReview() {
  _reviewState.date = fmtDate();
  _reviewState.current = reviewsData().find(r => r.date === _reviewState.date) || null;
  viewReview();
}

function onReviewDateChange(value) {
  if (!value) return;
  _reviewState.date = value;
  const saved = reviewsData().find(r => r.date === value);
  _reviewState.current = saved || { date: value, content: '' };
  const content = $('#revContent');
  if (content) content.value = _reviewState.current.content || '';
  $('#revStatus').textContent = saved ? '正在编辑：' + value : '该日期暂无复盘，可生成底稿';
  $('#revDateLabel').textContent = value + ' ' + weekdayName(value);
}


function reviewsData() { return Store.get('reviews', []); }
function saveReviewsData(list) { Store.set('reviews', list); }

function renderReviewHistory() {
  const box = $('#reviewHistory');
  if (!box) return;
  const list = reviewsData();
  if (!list.length) { box.innerHTML = '<div class="empty-mini">还没有历史复盘</div>'; return; }
  box.innerHTML = list.map(r => `<div class="review-item" onclick="loadReview('${r.id}')">
    <h4>${esc(r.date)} ${esc(weekdayName(r.date))}</h4>
    <p>${esc((r.content || '').slice(0, 80))}</p>
  </div>`).join('');
}

async function generateReview() {
  const btn = $('#revGen');
  btn.disabled = true;
  const status = $('#revStatus');
  status.textContent = '正在汇总指数 / 情绪 / 板块 / 资金 / 龙虎榜…';
  try {
    const reviewDate = _reviewState.date || fmtDate();
    const today = reviewDate === fmtDate() ? dataTradeDate() : reviewDate;
    const sectorFlowP = API.sectors('industry', 50, 'f62').catch(() => []);
    const [indices, zt, dt, sectors, fundsOut, fundsIn, bb, watchQ, breadth] = await Promise.all([
      API.indices(),
      API.ztPool(today).catch(() => ({ count: 0, list: [] })),
      API.dtPool(today).catch(() => ({ count: 0, list: [] })),
      API.sectors('industry', 100, 'f3').catch(() => []),
      API.quotes(A_FS, { fid: 'f62', po: 0, pz: 5, fields: QUOTE_FIELDS }).catch(async () => {
        const list = await sectorFlowP;
        return { list: list.filter(x => (x.mainIn || 0) < 0).sort((a, b) => a.mainIn - b.mainIn).slice(0, 5) };
      }),
      API.quotes(A_FS, { fid: 'f62', po: 1, pz: 5, fields: QUOTE_FIELDS }).catch(async () => {
        const list = await sectorFlowP;
        return { list: list.filter(x => (x.mainIn || 0) > 0).sort((a, b) => b.mainIn - a.mainIn).slice(0, 5) };
      }),
      API.billboard(today).catch(() => ({ data: [] })),
      watchList().length ? API.ulist(watchList().map(x => x.secid).join(','), 'f2,f3,f12,f14').catch(() => []) : Promise.resolve([]),
      API.breadth().catch(() => null),
    ]);

    const breadthIdx = indices.filter(x => ['000001', '399001'].includes(x.code));
    const b = breadth && breadth.total ? breadth : null;
    const up = b ? b.up : breadthIdx.reduce((a, x) => a + (x.upCount || 0), 0);
    const down = b ? b.down : breadthIdx.reduce((a, x) => a + (x.downCount || 0), 0);
    const flat = b ? b.flat : breadthIdx.reduce((a, x) => a + (x.flatCount || 0), 0);
    const amount = breadthIdx.reduce((a, x) => a + (x.amount || 0), 0);
    const idxMain = indices.filter(x => ['上证指数', '深证成指', '创业板指', '科创50', '沪深300', '中证1000'].includes(INDEX_MAP[x.code]?.name || x.name));
    const ztCount = zt.count || zt.list.length || 0;
    const ladder = { one: 0, two: 0, three: 0 };
    (zt.list || []).forEach(x => { const n = +x.lbc || 1; if (n <= 1) ladder.one++; else if (n === 2) ladder.two++; else ladder.three++; });
    const secSorted = [...sectors].filter(x => x.chg != null).sort((a, b) => b.chg - a.chg);
    const upSec = secSorted.filter(x => x.chg > 0).slice(0, 5);
    const downSec = secSorted.filter(x => x.chg < 0).slice(-5).reverse();
    const bbNet = (bb.data || []).slice().sort((a, b) => (b.BILLBOARD_NET_AMT || 0) - (a.BILLBOARD_NET_AMT || 0));

    const lines = [];
    lines.push(`# ${reviewDate}（${weekdayName(reviewDate)}）复盘\n`);
    lines.push(`> 行情数据截至 ${today} 收盘；盘前/非交易时段取上一交易日。\n`);
    lines.push('## 一、指数表现');
    idxMain.forEach(x => lines.push(`- ${INDEX_MAP[x.code]?.name || x.name}：${fmt(x.price, 2)}，${fmtPct(x.chg)}，成交额 ${fmtAmt(x.amount)}`));
    lines.push(`- 两市成交额合计约 ${fmtAmt(amount)}。\n`);

    lines.push('## 二、市场情绪');
    if (b || breadthIdx.some(x => x.upCount != null)) {
      lines.push(`- 上涨 ${up} 家 / 平盘 ${flat} 家 / 下跌 ${down} 家；涨停 ${ztCount} 家、跌停 ${dt.count || 0} 家。`);
    } else {
      lines.push(`- 涨跌家数暂不可用（行情源限流，备用快照不含家数）；涨停 ${ztCount} 家、跌停 ${dt.count || 0} 家。`);
    }
    lines.push(`- 涨停梯队：首板 ${ladder.one} 家、二板 ${ladder.two} 家、三板及以上 ${ladder.three} 家。\n`);

    lines.push('## 三、板块强弱');
    lines.push('领涨：' + (upSec.length ? upSec.map(s => `${s.name} ${fmtPct(s.chg)}`).join('、') : '暂不可用（行情源限流）'));
    lines.push('领跌：' + (downSec.length ? downSec.map(s => `${s.name} ${fmtPct(s.chg)}`).join('、') : '暂不可用（行情源限流）') + '\n');

    lines.push('## 四、资金流向');
    lines.push('主力净流入：' + ((fundsIn.list || []).length ? (fundsIn.list || []).map(s => `${s.name}（${fmtAmt(s.mainIn)}）`).join('、') : '暂不可用（行情源限流）'));
    lines.push('主力净流出：' + ((fundsOut.list || []).length ? (fundsOut.list || []).map(s => `${s.name}（${fmtAmt(s.mainIn)}）`).join('、') : '暂不可用（行情源限流）') + '\n');

    lines.push('## 五、龙虎榜');
    lines.push('净买入：' + (bbNet.length ? bbNet.slice(0, 5).map(x => `${x.SECURITY_NAME_ABBR}（${fmtAmt(x.BILLBOARD_NET_AMT)}，${x.EXPLANATION || ''}）`).join('、') : '暂无数据') + '\n');

    lines.push('## 六、自选表现');
    if (watchQ.length) watchQ.slice().sort((a, b) => (b.chg || -99) - (a.chg || -99)).forEach(s => lines.push(`- ${s.name} ${s.code}：${fmt(s.price)}，${fmtPct(s.chg)}`));
    else lines.push('- 暂无自选股。');
    lines.push('\n## 七、明日计划');
    lines.push('1. ');
    lines.push('2. ');
    lines.push('3. ');

    if (!$('#revContent')) return;
    $('#revContent').value = lines.join('\n');
    $('#revStatus').textContent = '已生成底稿 · 请补充“明日计划”后保存';
    toast('复盘底稿已生成', 'ok');
  } catch (e) {
    toast('生成失败：' + e.message, 'err');
    if (status) status.textContent = '生成失败：' + e.message;
  } finally {
    btn.disabled = false;
  }
}

function saveReview() {
  const content = $('#revContent')?.value || '';
  if (!content.trim()) return toast('复盘内容为空', 'err');
  const date = _reviewState.current?.date || _reviewState.date || fmtDate();
  const list = reviewsData();
  let item = list.find(r => r.date === date);
  if (!item) { item = { id: 'r' + Date.now(), date }; list.unshift(item); }
  item.content = content; item.updated = new Date().toISOString();
  saveReviewsData(list);
  _reviewState.current = item;
  $('#revStatus').textContent = '已保存 · ' + new Date().toLocaleTimeString('zh-CN', { hour12: false });
  renderReviewHistory();
  toast('复盘已保存', 'ok');
}

function loadReview(id) {
  const item = reviewsData().find(r => r.id === id);
  if (!item) return;
  _reviewState.current = item;
  _reviewState.date = item.date;
  const dateInput = $('#revDate');
  if (dateInput) dateInput.value = item.date;
  $('#revContent').value = item.content || '';
  $('#revStatus').textContent = '正在编辑：' + item.date;
  $('#revDateLabel').textContent = item.date + ' ' + weekdayName(item.date);
  renderReviewHistory();
}

function exportReview() {
  const content = $('#revContent')?.value || '';
  if (!content.trim()) return toast('没有可导出的内容', 'err');
  downloadText(content, '山楂卷_复盘_' + (_reviewState.current?.date || fmtDate()) + '.md');
  toast('已导出复盘 Markdown', 'ok');
}
