'use strict';
/* ============================================================
   山楂卷 · 数据层与通用工具
   数据源：东方财富公开行情接口（JSONP）
   ============================================================ */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => (v === null || v === undefined || v === '-' || v === '' || Number.isNaN(+v)) ? null : +v;

const A_FS = 'm:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23';
const PUSH = 'https://push2.eastmoney.com/api/qt';
const PUSH_HIS = 'https://push2his.eastmoney.com/api/qt';
const PUSH_DELAY = 'https://push2delay.eastmoney.com/api/qt';
const HIS = 'https://push2his.eastmoney.com/api/qt';
const SEARCH_API = 'https://searchadapter.eastmoney.com/api/suggest/get';
const SEARCH_ALIAS = {
  '伦敦黄金现货': '伦敦金',
  '伦敦黄金': '伦敦金',
  '伦敦金现': '伦敦金',
  '伦敦金': '伦敦金',
  '伦敦现货黄金': '伦敦金',
  '伦敦现货金': '伦敦金',
  '伦敦金价': '伦敦金',
  '现货黄金': '伦敦金',
  '黄金现货': '伦敦金',
  '国际黄金': '伦敦金',
  '国际金价': '伦敦金',
  '国际金': '伦敦金',
  'xauusd': 'XAU',
  'xau/usd': 'XAU',
};
const REPORT_API = 'https://reportapi.eastmoney.com/report/list';
const API_BASE = (location.protocol === 'http:' || location.protocol === 'https:') ? '' : 'http://127.0.0.1:8765';

const INDICES = [
  { code: '000001', market: 1, name: '上证指数' },
  { code: '399001', market: 0, name: '深证成指' },
  { code: '399006', market: 0, name: '创业板指' },
  { code: '000688', market: 1, name: '科创50' },
  { code: '000985', market: 1, name: '中证全指' },
  { code: '000300', market: 1, name: '沪深300' },
  { code: '000016', market: 1, name: '上证50' },
  { code: '000905', market: 1, name: '中证500' },
  { code: '000852', market: 1, name: '中证1000' },
  { code: '899050', market: 0, name: '北证50' },
];
const INDEX_MAP = Object.fromEntries(INDICES.map(x => [x.code, x]));
const BENCH = '1.000001';

// 东财板块代码静态映射：clist 断连时用腾讯板块名称兜底，保证轮动仍有 BK 代码可用
const BK_BY_NAME = {
  '电子': 'BK1201', '半导体': 'BK1036', '机械设备': 'BK1205', '计算机': 'BK1207',
  '通信': 'BK1215', '通信设备': 'BK0448', '元件': 'BK0459', '数字芯片设计': 'BK1331',
  '医药生物': 'BK1216', '印制电路板': 'BK1340', '电力设备': 'BK1200', '通信网络设备及器件': 'BK1591',
  '基础化工': 'BK1206', '通用设备': 'BK0545', 'IT服务Ⅲ': 'BK1444', 'IT服务Ⅱ': 'BK1238',
  '汽车': 'BK1211', '传媒': 'BK0486', '汽车零部件': 'BK0481', '有色金属': 'BK0478',
  '消费电子': 'BK1037', '软件开发': 'BK0737', '自动化设备': 'BK1237', '消费电子零部件及组装': 'BK1338',
  '半导体设备': 'BK1326', '国防军工': 'BK1204', '电池': 'BK1033', '化学制药': 'BK0465',
  '光学光电子': 'BK1038', '垂直应用软件': 'BK1447', '银行': 'BK1283', '家用电器': 'BK0456',
  '食品饮料': 'BK0438', '非银金融': 'BK1203', '公用事业': 'BK0427', '建筑装饰': 'BK1209',
  '交通运输': 'BK1210', '建筑材料': 'BK1208', '房地产': 'BK1202', '商贸零售': 'BK1213',
  '环保': 'BK0728', '煤炭': 'BK0437', '轻工制造': 'BK1212', '农林牧渔': 'BK0433',
  '电力': 'BK0428', '专用设备': 'BK0910', '计算机设备': 'BK0735', '通信服务': 'BK0736',
  '医疗服务': 'BK0727', '光伏设备': 'BK1031', '证券Ⅱ': 'BK0473', '医疗器械': 'BK1041',
  '塑料': 'BK0454', '仪器仪表': 'BK0458', '化学制品': 'BK0538',
  '石油石化': 'BK0464', '纺织服饰': 'BK0436', '社会服务': 'BK1214',
  '钢铁': 'BK0479', '美容护理': 'BK1035', '综合': 'BK0539',
};

/* ---------------- 格式化 ---------------- */
function fmt(v, d = 2) {
  if (v === null || v === undefined || !isFinite(v)) return '--';
  return (+v).toFixed(d);
}
function fmtSigned(v, d = 2) {
  if (v === null || v === undefined || !isFinite(v)) return '--';
  return (v > 0 ? '+' : '') + (+v).toFixed(d);
}
function fmtPct(v, d = 2) {
  if (v === null || v === undefined || !isFinite(v)) return '--';
  return (v > 0 ? '+' : '') + (+v).toFixed(d) + '%';
}
function fmtAmt(v) {
  if (v === null || v === undefined || !isFinite(v)) return '--';
  const abs = Math.abs(v);
  if (abs >= 1e12) return (v / 1e12).toFixed(2) + '万亿';
  if (abs >= 1e8) return (v / 1e8).toFixed(2) + '亿';
  if (abs >= 1e4) return (v / 1e4).toFixed(0) + '万';
  return (+v).toFixed(0);
}
function fmtVol(v) {
  if (v === null || v === undefined || !isFinite(v)) return '--';
  const abs = Math.abs(v);
  if (abs >= 1e8) return (v / 1e8).toFixed(2) + '亿手';
  if (abs >= 1e4) return (v / 1e4).toFixed(2) + '万手';
  return (+v).toFixed(0) + '手';
}
function cls(v) { return v > 0 ? 'up' : v < 0 ? 'down' : 'flat'; }
function fmtDate(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function shiftDate(str, n) {
  const d = new Date(str + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return fmtDate(d);
}
function weekdayName(str) {
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(str + 'T00:00:00').getDay()];
}
function guessTradeDate() {
  const d = new Date();
  if (d.getDay() === 0) d.setDate(d.getDate() - 2);
  else if (d.getDay() === 6) d.setDate(d.getDate() - 1);
  return fmtDate(d);
}
/* 最近一个有收盘数据的交易日（盘前取上一交易日；不含法定节假日判断） */
function dataTradeDate() {
  const d = new Date();
  const hm = d.getHours() * 60 + d.getMinutes();
  if (hm < 9 * 60 + 30) d.setDate(d.getDate() - 1);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() - 1);
  return fmtDate(d);
}
function debounce(fn, ms = 300) {
  let t = 0;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}
function toNum(v) { return num(v); }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

const Store = {
  get(k, d) { try { const v = localStorage.getItem('szj_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('szj_' + k, JSON.stringify(v)); } catch (e) { } },
};

/* ---------------- JSONP（带并发限制与一次重试） ---------------- */
let _jpSeq = 0;
let _reqActive = 0;
const _reqQueue = [];
const MAX_REQ = 6;
function _nextReq() {
  while (_reqActive < MAX_REQ && _reqQueue.length) _reqQueue.shift()();
}
function _scheduleReq(task) {
  return new Promise((resolve, reject) => {
    const run = () => {
      _reqActive++;
      Promise.resolve().then(task).then(resolve, reject).finally(() => { _reqActive--; _nextReq(); });
    };
    if (_reqActive < MAX_REQ) run(); else _reqQueue.push(run);
  });
}
function jsonpOnce(url, cbName, timeout) {
  return new Promise((resolve, reject) => {
    const name = '__szj' + (++_jpSeq) + '_' + Math.floor(Math.random() * 1e6);
    const script = document.createElement('script');
    let done = false;
    const cleanup = () => { try { delete window[name]; } catch (e) { } ; try { script.remove(); } catch (e) { } };
    const timer = setTimeout(() => { if (done) return; done = true; cleanup(); reject(new Error('请求超时')); }, timeout);
    window[name] = data => { if (done) return; done = true; clearTimeout(timer); cleanup(); resolve(data); };
    script.onerror = () => { if (done) return; done = true; clearTimeout(timer); cleanup(); reject(new Error('网络错误')); };
    const sep = url.includes('?') ? '&' : '?';
    script.src = url + sep + cbName + '=' + name + '&_=' + Date.now();
    document.head.appendChild(script);
  });
}
async function proxyJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(`${API_BASE}/api/proxy?url=${encodeURIComponent(url)}`, {
      signal: ctrl.signal,
      cache: 'no-store',
    });
    if (!r.ok) {
      let msg = '';
      try { msg = (await r.text()).slice(0, 120); } catch (e) { }
      throw new Error(`本地服务 ${r.status} ${msg}`);
    }
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}
async function localJson(path) {
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch(`${API_BASE}${path}`, { cache: 'no-store' });
      if (!r.ok) {
        let msg = '';
        try { msg = (await r.text()).slice(0, 120); } catch (e) { }
        throw new Error(`本地备用源 ${r.status} ${msg}`);
      }
      return await r.json();
    } catch (e) {
      lastError = e;
      if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 220));
    }
  }
  const raw = String(lastError?.message || '');
  if (/Failed to fetch|NetworkError|Load failed/i.test(raw)) {
    throw new Error('本地服务未连接（可能正在启动或升级），请刷新页面或重新打开终端');
  }
  throw lastError;
}
async function jsonp(url, cbName = 'cb', timeout = 15000, retries = 1) {
  return _scheduleReq(async () => {
    let last = null;
    // 优先走本地数据服务：服务端带 Referer、做缓存和限速，避免浏览器直连被限流
    try { return await proxyJson(url); }
    catch (e) { last = e; }
    // 本地服务未启动时，退回浏览器 JSONP，保证双击 index.html 也能用
    for (let i = 0; i <= retries; i++) {
      try { return await jsonpOnce(url, cbName, timeout); }
      catch (e) { last = e; if (i < retries) await new Promise(r => setTimeout(r, 450)); }
    }
    throw last;
  });
}

/* ---------------- SSE 行情流 ---------------- */
let _indexStream = null, _watchStream = null, _indexHandler = null;
function startIndexStream(handler) {
  _indexHandler = handler;
  if (_indexStream || typeof EventSource === 'undefined') return _indexStream;
  try {
    _indexStream = new EventSource(`${API_BASE}/api/stream/indices`);
    _indexStream.onmessage = ev => {
      try {
        const j = JSON.parse(ev.data || '{}');
        if (j.data && _indexHandler) _indexHandler(j.data, j.ts);
      } catch (e) { }
    };
  } catch (e) {
    _indexStream = null;
  }
  return _indexStream;
}
function stopWatchStream() {
  if (_watchStream) { try { _watchStream.close(); } catch (e) { } _watchStream = null; }
}
function startWatchStream(secids, handler) {
  stopWatchStream();
  if (typeof EventSource === 'undefined') return null;
  const codes = (Array.isArray(secids) ? secids : String(secids || '').split(','))
    .map(x => String(x || '').trim()).filter(Boolean).slice(0, 80);
  if (!codes.length) return null;
  try {
    _watchStream = new EventSource(`${API_BASE}/api/stream/watch?secids=${encodeURIComponent(codes.join(','))}`);
    _watchStream.onmessage = ev => {
      try {
        const j = JSON.parse(ev.data || '{}');
        if (j.data && handler) handler(j.data, j.ts);
      } catch (e) { }
    };
  } catch (e) {
    _watchStream = null;
  }
  return _watchStream;
}

/* 备用数据源：东财延迟行情（push2 被限流时）+ 腾讯行情（K线/分时） */
const TX_KLINE = 'https://web.ifzq.gtimg.cn/appstock/app/kline/kline';
const TX_MIN = 'https://web.ifzq.gtimg.cn/appstock/app/minute/query';
function txSymbol(secid) {
  const [m, c] = String(secid || '').split('.');
  // 东财国际现货 122.XAU（伦敦金）；旧数据可能存成 0.XAU。
  if (String(c).toUpperCase() === 'XAU' && ['122', '0', ''].includes(m)) return 'hf_XAU';
  if (m === '1') return 'sh' + c;
  if (m === '0') {
    if (/^(399|000|001|002|003|300|301)/.test(c)) return 'sz' + c;
    return 'bj' + c;
  }
  if (m === '90' && c.startsWith('pt')) return c;
  return null;
}
function isIndexSecid(secid) {
  return INDICES.some(x => `${x.market}.${x.code}` === secid);
}
async function txJson(url) {
  // 腾讯 web 接口不带 CORS 头，浏览器直连会失败；统一走本地服务代理。
  const r = await fetch(`${API_BASE}/api/proxy?url=${encodeURIComponent(url)}`, { cache: 'no-store' });
  if (!r.ok) throw new Error('腾讯接口 HTTP ' + r.status);
  return r.json();
}
async function tencentKline(secid, klt = 101, lmt = 250) {
  const sym = txSymbol(secid);
  if (!sym) throw new Error('该标的暂无备用K线');
  const per = klt === 102 ? 'week' : klt === 103 ? 'month' : 'day';
  const j = await txJson(`${TX_KLINE}?param=${sym},${per},,,${lmt}&_=${Date.now()}`);
  const d = j?.data?.[sym] || {};
  const rows = d[per] || d['qfq' + per] || [];
  if (!rows.length) throw new Error('备用K线为空');
  return rows.map(a => ({
    date: a[0], open: +a[1], close: +a[2], high: +a[3], low: +a[4],
    vol: +(a[5] || 0), amount: +(a[6] || 0),
  }));
}

// 腾讯概念板块成分股：pt... 代码无法直接传给东财 b: 板块，
// 走腾讯 board rank 接口，转换成前端统一报价结构。
async function tencentBoardStocks(boardCode, pz = 100) {
  const url = 'https://proxy.finance.qq.com/cgi/cgi-bin/rank/hs/getBoardRankList'
    + `?_appver=11.17.0&board_code=${encodeURIComponent(boardCode)}`
    + `&sort_type=turnover&direct=down&offset=0&count=${Math.max(1, Math.min(200, pz))}`;
  const j = await txJson(url);
  const rows = j?.data?.rank_list || [];
  if (!rows.length) throw new Error('该概念板块暂无成分股');
  return rows.map(x => {
    const sym = String(x.code || '');
    const code = sym.replace(/^(sh|sz|bj)/, '');
    const market = sym.startsWith('sh') ? 1 : 0;
    return mapQuote({
      f12: code, f13: market, f14: x.name,
      f2: x.zxj, f3: x.zdf, f4: x.zd,
      f5: x.volume, f6: x.turnover == null ? null : +x.turnover * 10000,
      f8: x.hsl, f9: x.pe_ttm, f10: x.lb,
      f20: x.zsz == null ? null : +x.zsz * 1e8,
      f21: x.ltsz == null ? null : +x.ltsz * 1e8,
      f62: x.zljlr == null ? null : +x.zljlr * 10000,
      f100: null, f104: null, f105: null,
    });
  }).filter(Boolean);
}

// 板块日线第三备用源：东财板块接口被限流时，走市场数据网关（BK 代码通用）
async function ftshareBoardKline(bkCode, lmt = 80) {
  const d = new Date();
  d.setDate(d.getDate() - 260);
  const start = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const raw = `https://market.ft.tech/gateway/api/v1/market/data/eastmoney-board-daily-ohlc?board_code=${encodeURIComponent(bkCode)}&start_date=${start}&page=1&page_size=200`;
  const j = await localJson('/api/proxy?url=' + encodeURIComponent(raw));
  const recs = j?.data?.records || [];
  if (!recs.length) throw new Error('备用板块日线为空');
  return recs.slice(-lmt).map(r => ({
    date: r.date, open: +r.open, close: +r.close, high: +r.high, low: +r.low,
    vol: +(r.volume || 0), amount: +(r.turnover || 0),
  }));
}
async function tencentTrends(secid) {
  const sym = txSymbol(secid);
  if (!sym) throw new Error('该标的暂无备用分时');
  const j = await txJson(`${TX_MIN}?code=${sym}&_=${Date.now()}`);
  const d = j?.data?.[sym] || {};
  const qt = d.qt?.[sym] || [];
  const prevClose = num(qt[4]);
  const rows = d?.data?.data || [];
  if (!rows.length) throw new Error('备用分时为空');
  const idx = isIndexSecid(secid);
  const points = rows.map(s => {
    const a = String(s).split(' ');
    const t = a[0] || '';
    const vol = +a[2], amt = +a[3];
    const avg = idx || !vol ? null : amt / (vol * 100);
    return { time: t.slice(0, 2) + ':' + t.slice(2, 4), price: +a[1], avg, vol, amount: amt };
  });
  return { prevClose, points };
}
/* 腾讯批量快照：东财 ulist/stock 被限流时兜底，GBK 编码 */
async function tencentQuote(secids) {
  const syms = String(secids).split(',').map(txSymbol).filter(Boolean);
  if (!syms.length) return [];
  const r = await fetch(`https://qt.gtimg.cn/q=${syms.join(',')}&_=${Date.now()}`, { cache: 'no-store' });
  if (!r.ok) throw new Error('腾讯快照 HTTP ' + r.status);
  const text = new TextDecoder('gbk').decode(await r.arrayBuffer());
  const out = [];
  for (const line of text.split(';')) {
    const mhf = line.match(/v_(hf_[A-Za-z0-9_]+)="([^"]*)"/i);
    if (mhf) {
      if (mhf[1].toLowerCase() !== 'hf_xau') continue;
      const a = mhf[2].split(',');
      if (a.length < 14 || !a[0]) continue;
      const price = num(a[0]), prevClose = num(a[7]);
      out.push({
        code: 'XAU', name: a[13] || '伦敦金', market: 122,
        price, chg: num(a[1]),
        chgAmt: price != null && prevClose != null ? +(price - prevClose).toFixed(2) : null,
        vol: 0, amount: null,
        high: num(a[4]), low: num(a[5]), open: num(a[8]), prevClose,
        quoteDate: a[12] ? String(a[12]).replace(/-/g, '') : null,
        turnover: null, pe: null,
        mktCap: null, floatCap: null, mainIn: null, mainPct: null,
        upCount: null, downCount: null, flatCount: null,
        leadStock: null, leadCode: null, industry: null,
        secid: '122.XAU', raw: a,
      });
      continue;
    }
    const m = line.match(/v_([a-z]{2}\d{6})="([^"]*)"/i);
    if (!m) continue;
    const a = m[2].split('~');
    const sym = m[1].toLowerCase();
    const market = sym.startsWith('sh') ? 1 : 0;
    const code = a[2] || sym.slice(2);
    const amountRaw = num(a[37]);
    out.push({
      code, name: a[1], market,
      price: num(a[3]), chg: num(a[32]), chgAmt: num(a[31]),
      vol: num(a[6]), amount: amountRaw == null ? null : amountRaw * 10000,
      high: num(a[33]), low: num(a[34]), open: num(a[5]), prevClose: num(a[4]),
      quoteDate: a[30] && String(a[30]).slice(0, 8) || null,
      turnover: num(a[38]), pe: num(a[39]),
      mktCap: null, floatCap: null, mainIn: null, mainPct: null,
      upCount: null, downCount: null, flatCount: null,
      leadStock: null, leadCode: null, industry: null,
      secid: `${market}.${code}`, raw: a,
    });
  }
  return out;
}

const _cache = new Map();
async function cached(key, ttl, fn) {
  const hit = _cache.get(key);
  if (hit && Date.now() - hit.t < ttl) return await hit.v;
  const p = Promise.resolve().then(fn);
  _cache.set(key, { t: Date.now(), v: p });
  try { return await p; } catch (e) { if (_cache.get(key)?.v === p) _cache.delete(key); throw e; }
}

/* ---------------- 行情映射 ---------------- */
function secidOf(code, market) {
  if (market !== undefined && market !== null && market !== '') return `${market}.${code}`;
  const c = String(code);
  if (c.startsWith('6')) return '1.' + c;
  if (c.startsWith('9') && c.length === 6 && !c.startsWith('92')) return '1.' + c;
  // 上证 ETF/LOF/REITs 多为 5 开头（510/511/512/513/515/516/518/560/588 等），
  // 深市基金 159/16 开头仍归 0；此前一律 0 会让持仓页的 ETF 报价全部丢失。
  if (c.startsWith('5')) return '1.' + c;
  return '0.' + c;
}
function mapQuote(o) {
  if (!o) return null;
  return {
    code: o.f12, name: o.f14, market: o.f13,
    price: num(o.f2), chg: num(o.f3), chgAmt: num(o.f4), vol: num(o.f5), amount: num(o.f6),
    amp: num(o.f7), turnover: num(o.f8), pe: num(o.f9), volRatio: num(o.f10),
    high: num(o.f15), low: num(o.f16), open: num(o.f17), prevClose: num(o.f18),
    quoteDate: o.quoteDate || null,
    mktCap: num(o.f20), floatCap: num(o.f21), mainIn: num(o.f62), mainPct: num(o.f184),
    upCount: num(o.f104), downCount: num(o.f105), flatCount: num(o.f106),
    leadStock: o.f128, leadCode: o.f140, industry: o.f100,
    secid: (o.f13 !== undefined && o.f13 !== null && o.f13 !== '-') ? `${o.f13}.${o.f12}` : secidOf(o.f12),
    raw: o,
  };
}
async function sinaQuotes(fid, po, pz) {
  const sort = fid === 'f6' ? 'amount' : fid === 'f8' ? 'turnoverratio' : fid === 'f5' ? 'volume' : 'changepercent';
  const asc = po === 1 ? 0 : 1;
  const j = await localJson(`/api/sina/rank?sort=${sort}&asc=${asc}&num=${Math.min(50, Math.max(5, pz))}`);
  const list = (j?.data?.diff || []).map(mapQuote).filter(Boolean).map(x => ({ ...x, source: 'sina' }));
  return { total: j?.data?.total || list.length, list };
}
async function txSectors(kind, pz, fid) {
  const sort = fid === 'f62' ? 'f62' : fid === 'f6' ? 'f6' : 'f3';
  const j = await localJson(`/api/tx/board?kind=${kind}&count=${Math.min(200, Math.max(5, pz))}&sort=${sort}`);
  const list = (j?.data?.diff || []).map(o => ({
    code: o.f12, name: o.f14, price: num(o.f2), chg: num(o.f3), chgAmt: num(o.f4),
    amount: num(o.f6), turnover: num(o.f8), mainIn: num(o.f62),
    mktCap: num(o.f20), floatCap: num(o.f21), upCount: num(o.f104), downCount: num(o.f105),
    leadStock: o.f128, leadCode: o.f140, industry: o.f100,
    secid: `90.${o.f12}`, source: 'tencent',
  })).filter(x => x.name);
  return list;
}

const QUOTE_FIELDS = 'f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f12,f13,f14,f15,f16,f17,f18,f20,f21,f62,f100,f104,f105,f106,f128,f140,f184';
const SCREEN_FIELDS = 'f2,f3,f6,f8,f9,f10,f12,f13,f14,f20,f21,f62,f100';

const API = {
  async quotes(fs, opt = {}) {
    const { pn = 1, pz = 100, fid = 'f3', po = 1, fields = QUOTE_FIELDS } = opt;
    const path = `/clist/get?pn=${pn}&pz=${pz}&po=${po}&np=1&fltt=2&invt=2&fid=${fid}&fs=${fs}&fields=${fields}`;
    return cached('q:' + path, 15000, async () => {
      let r;
      try {
        try { r = await jsonp(PUSH + path, 'cb'); }
        catch (e) { r = await jsonp(PUSH_DELAY + path, 'cb'); }
      } catch (e) {
        // 榜单类小数据量请求，东财 clist 断连时用新浪兜底
        if (fs === A_FS && pz <= 50 && fid !== 'f62') {
          try { return await sinaQuotes(fid, po, pz); } catch (e2) { /* 继续抛原错误 */ }
        }
        throw e;
      }
      return { total: r?.data?.total || 0, list: (r?.data?.diff || []).map(mapQuote).filter(Boolean) };
    });
  },

  async ulist(secids, fields = 'f1,f2,f3,f4,f6,f12,f13,f14,f104,f105,f106') {
    const path = `/ulist.np/get?fltt=2&invt=2&secids=${secids}&fields=${fields}`;
    try {
      let r;
      try { r = await jsonp(PUSH + path, 'cb'); }
      catch (e) { r = await jsonp(PUSH_DELAY + path, 'cb'); }
      return (r?.data?.diff || []).map(mapQuote);
    } catch (e) {
      const tx = await tencentQuote(secids);
      if (tx.length) return tx;
      throw e;
    }
  },

  async batchQuotes(secids) {
    const list = Array.isArray(secids) ? secids : String(secids || '').split(',');
    const codes = list.map(x => String(x || '').trim()).filter(Boolean);
    if (!codes.length) return [];
    const chunks = [];
    for (let i = 0; i < codes.length; i += 100) chunks.push(codes.slice(i, i + 100));
    const parts = await Promise.all(chunks.map(async chunk => {
      const j = await localJson('/api/quote/batch?secids=' + encodeURIComponent(chunk.join(',')));
      return j?.data || [];
    }));
    return parts.flat();
  },

  async boardKlineBatch(codes, lmt = 80) {
    const list = (Array.isArray(codes) ? codes : String(codes || '').split(','))
      .map(x => String(x || '').trim()).filter(Boolean);
    if (!list.length) return {};
    return await cached(`bk:${list.join(',')}:${lmt}`, 120000, async () => {
      const j = await localJson(`/api/board/kline/batch?codes=${encodeURIComponent(list.join(','))}&lmt=${lmt}`);
      if (!j?.data) throw new Error('板块日线批量为空');
      return j.data;
    });
  },

  async snapshotHome() {
    return await localJson('/api/snapshot/home');
  },

  async snapshotMarketBar() {
    return await localJson('/api/snapshot/marketbar');
  },

  indices() {
    return cached('indices', 3000, async () => {
      try {
        const tx = await API.batchQuotes(INDICES.map(i => `${i.market}.${i.code}`).join(','));
        if (tx.length >= 8) return tx;
      } catch (e) { /* 腾讯批量失败，回退东财/新浪 */ }
      return API.ulist(INDICES.map(i => `${i.market}.${i.code}`).join(','));
    });
  },

  breadth() {
    return localJson('/api/breadth');
  },

  kline(secid, klt = 101, lmt = 250) {
    return cached(`k:${secid}:${klt}:${lmt}`, 30000, async () => {
      const url = `${HIS}/stock/kline/get?secid=${secid}&fields1=f1,f2,f3&fields2=f51,f52,f53,f54,f55,f56,f57&klt=${klt}&fqt=1&lmt=${lmt}&end=20500101`;
      try {
        const r = await jsonp(url, 'cb');
        if (!r?.data?.klines?.length) throw new Error('K线为空');
        return r.data.klines.map(s => {
          const [date, open, close, high, low, vol, amount] = s.split(',');
          return { date, open: +open, close: +close, high: +high, low: +low, vol: +vol, amount: +amount };
        });
      } catch (e) {
        const bk = String(secid || '').startsWith('90.BK') ? String(secid).slice(3) : '';
        if (bk) {
          try { return await ftshareBoardKline(bk, lmt); }
          catch (e2) { /* 第三源也失败，继续走腾讯/抛错 */ }
        }
        if (!txSymbol(secid)) throw e;
        return await tencentKline(secid, klt, lmt);
      }
    });
  },

  indexKline(secid, klt = 101, lmt = 40) {
    // 指数迷你走势优先走腾讯：东财 push2his 断连时避免 10 个请求各等 2.7 秒
    return cached(`ik:${secid}:${klt}:${lmt}`, 300000, async () => {
      try {
        const rows = await tencentKline(secid, klt, lmt);
        if (rows && rows.length) return rows;
      } catch (e) { /* 腾讯失败再走原链路 */ }
      return await API.kline(secid, klt, lmt);
    });
  },

  trends(secid, ndays = 1) {
    return cached(`t:${secid}:${ndays}`, 20000, async () => {
      const path = `/stock/trends2/get?secid=${secid}&fields1=f1,f2,f3,f4,f5,f6,f7,f8&fields2=f51,f52,f53,f54,f55,f56,f57,f58&iscr=0&ndays=${ndays}`;
      const base = ndays > 1 ? PUSH_HIS : PUSH;
      let r = null;
      try { r = await jsonp(base + path, 'cb'); }
      catch (e) {
        try { r = await jsonp((ndays > 1 ? PUSH_HIS : PUSH_DELAY) + path, 'cb'); }
        catch (e2) { if (txSymbol(secid)) return await tencentTrends(secid); throw e; }
      }
      if (!r?.data?.trends) return { prevClose: null, points: [] };
      const points = r.data.trends.map(s => {
        const a = s.split(',');
        const time = ndays > 1 ? String(a[0] || '').slice(5, 16) : String(a[0] || '').slice(11, 16);
        return { time, price: +a[2], avg: +a[7], vol: +a[5], amount: +a[6] };
      });
      return { prevClose: r.data.preClose, points };
    });
  },

  async stock(secid) {
    const fields = 'f43,f44,f45,f46,f47,f48,f57,f58,f60,f62,f100,f116,f117,f162,f167,f168,f169,f170,f184,f7,f10';
    const path = `/stock/get?secid=${secid}&fltt=2&invt=2&fields=${fields}`;
    let d = null;
    try {
      let r = null;
      try { r = await jsonp(PUSH + path, 'cb'); }
      catch (e) { r = await jsonp(PUSH_DELAY + path, 'cb'); }
      d = r?.data || null;
    } catch (e) {
      const tx = await tencentQuote([secid]);
      if (tx[0]) {
        return {
          code: tx[0].code, name: tx[0].name, price: tx[0].price, high: tx[0].high, low: tx[0].low,
          open: tx[0].open, vol: tx[0].vol, amount: tx[0].amount, prevClose: tx[0].prevClose,
          mktCap: null, floatCap: null, pe: tx[0].pe, pb: null,
          turnover: tx[0].turnover, chgAmt: tx[0].chgAmt, chg: tx[0].chg, secid,
        };
      }
      throw e;
    }
    if (!d) return null;
    return {
      code: d.f57, name: d.f58, price: num(d.f43), high: num(d.f44), low: num(d.f45),
      open: num(d.f46), vol: num(d.f47), amount: num(d.f48), prevClose: num(d.f60),
      mktCap: num(d.f116), floatCap: num(d.f117), pe: num(d.f162), pb: num(d.f167),
      turnover: num(d.f168), chgAmt: num(d.f169), chg: num(d.f170),
      amp: num(d.f7), volRatio: num(d.f10),
      mainIn: num(d.f62), mainPct: num(d.f184), industry: d.f100 || null,
      secid,
    };
  },

  async search(kw) {
    const token = 'D43BF722C8E33BDC906FB84D85E326E8';
    const compact = String(kw || '').replace(/\s+/g, '').toLowerCase();
    const aliasHit = !!SEARCH_ALIAS[compact];
    const q = SEARCH_ALIAS[compact] || kw;
    const url = `${SEARCH_API}?input=${encodeURIComponent(q)}&type=14&token=${token}&count=10`;
    const r = await jsonp(url, 'cb');
    let rows = r?.QuotationCodeTable?.Data || [];
    if (aliasHit) {
      const gold = rows.filter(x => ['XAU', 'HLAU'].includes(String(x.Code).toUpperCase()));
      if (gold.length) rows = gold;
    }
    if (q !== kw) {
      const idx = rows.findIndex(x => String(x.Code).toUpperCase() === 'XAU');
      if (idx > 0) rows = [rows[idx], ...rows.filter((_, i) => i !== idx)];
    }
    return rows.map(x => ({
      code: x.Code, name: x.Name, quoteId: x.QuoteID, market: x.MktNum,
      classify: x.Classify, typeName: x.SecurityTypeName,
    }));
  },

  async sectors(kind = 'industry', pz = 100, fid = 'f6') {
    // 腾讯板块榜作为首选：批量一次返回，避免东财 clist 断连时等 6~12 秒
    try {
      const list = await txSectors(kind, pz, fid);
      if (list.length) return list;
    } catch (e) { /* 腾讯失败再试东财 */ }
    return await API.sectorsEastmoney(kind, pz, fid);
  },

  // 相对轮动需要东财 BK 代码才能取板块日线，必须单独保留东财板块列表
  async sectorsEastmoney(kind = 'industry', pz = 100, fid = 'f6') {
    const fs = kind === 'concept' ? 'm:90+t:3' : 'm:90+t:2';
    // 轮动只需要 BK 代码；先用腾讯板块名称做静态映射，通常 1 个请求即可，
    // 避免东财 clist 断连时 10 多个 1.4 秒重试拖慢首次加载。
    let mapped = [];
    try {
      const tx = await txSectors(kind, pz, fid);
      mapped = tx.map(x => {
        const code = BK_BY_NAME[x.name];
        return code ? { ...x, code, source: 'tencent-map' } : null;
      }).filter(Boolean);
      if (mapped.length >= Math.min(24, pz)) return mapped;
    } catch (e) { /* 腾讯失败再走东财 */ }
    try {
      const r = await API.quotes(fs, { pz, fid, fields: QUOTE_FIELDS });
      if (r.list.length) return r.list.map(x => ({ ...x, source: 'eastmoney' }));
    } catch (e) { /* 东财 clist 断连时返回腾讯映射结果 */ }
    return mapped;
  },

  async boardStocks(bkCode, pz = 100) {
    const code = String(bkCode || '');
    if (code.startsWith('pt')) return await tencentBoardStocks(code, pz);
    const r = await API.quotes(`b:${bkCode}`, { pz, fid: 'f6', fields: QUOTE_FIELDS });
    return r.list;
  },

  async billboard(date) {
    const filter = encodeURIComponent(`(TRADE_DATE='${date}')`);
    const url = `https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_DAILYBILLBOARD_DETAILSNEW&columns=ALL&pageNumber=1&pageSize=100&sortTypes=-1&sortColumns=BILLBOARD_NET_AMT&filter=${filter}&source=WEB&client=WEB`;
    const r = await jsonp(url, 'callback');
    return { total: r?.result?.pages ? r.result.pages * 100 : 0, data: r?.result?.data || [] };
  },

  async reports(qType, page = 1, days = 30) {
    const end = guessTradeDate();
    const begin = shiftDate(end, -days);
    const fields = 'title,stockName,stockCode,orgName,publishDate,infoCode,industryName,researcher';
    const url = `${REPORT_API}?pageSize=50&beginTime=${begin}&endTime=${end}&pageNo=${page}&qType=${qType}&code=*&industryCode=*&fields=${fields}`;
    const r = await jsonp(url, 'cb');
    return { hits: r?.hits || 0, data: r?.data || [] };
  },

  async news(size = 50, sortEnd = '') {
    const url = `https://np-listapi.eastmoney.com/comm/web/getFastNewsList?client=web&biz=web_724&fastColumn=102&sortEnd=${sortEnd || ''}&pageSize=${size}&req_trace=${Date.now()}`;
    const r = await jsonp(url, 'callback');
    const d = r?.data || {};
    return { list: d.fastNewsList || [], sortEnd: d.sortEnd || '' };
  },

  async ztPool(date) {
    const day = String(date || '').replace(/-/g, '');
    const url = `https://push2ex.eastmoney.com/getTopicZTPool?ut=7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt&Pageindex=0&pagesize=300&sort=fbt:asc&date=${day}`;
    const r = await jsonp(url, 'cb');
    const d = r?.data || {};
    return { count: d.tc || (d.pool ? d.pool.length : 0), list: d.pool || [] };
  },

  async dtPool(date) {
    const day = String(date || '').replace(/-/g, '');
    const url = `https://push2ex.eastmoney.com/getTopicDTPool?ut=7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt&Pageindex=0&pagesize=100&sort=fund:asc&date=${day}`;
    const r = await jsonp(url, 'cb');
    const d = r?.data || {};
    return { count: d.tc || (d.pool ? d.pool.length : 0), list: d.pool || [] };
  },
};

/* 全市场（筛选器用）：新浪服务端快照优先，东财只在备用时走 56 页 */
let _fullCache = null, _fullAt = 0, _fullPromise = null;
async function fullMarket(onProgress) {
  if (_fullCache && Date.now() - _fullAt < 180000) return _fullCache;
  if (_fullPromise) return _fullPromise;
  _fullPromise = (async () => {
    try {
      const j = await localJson('/api/sina/all');
      const all = (j?.data?.diff || []).map(mapQuote).filter(Boolean).map(x => ({ ...x, source: 'sina' }));
      if (!all.length) throw new Error('新浪全市场快照为空');
      _fullCache = all; _fullAt = Date.now();
      onProgress && onProgress(all.length, all.length);
      return all;
    } catch (e) {
      // 新浪快照失败才回退东财；东财 clist 断连时不会先白等超时
      onProgress && onProgress(0, 0);
      try {
        const first = await API.quotes(A_FS, { pn: 1, pz: 100, fid: 'f3', fields: SCREEN_FIELDS });
        const total = first.total || 0;
        const pages = Math.max(1, Math.ceil(total / 100));
        const all = [...first.list];
        onProgress && onProgress(all.length, total);
        for (let start = 2; start <= pages; start += 8) {
          const batch = [];
          for (let p = start; p < Math.min(start + 8, pages + 1); p++) {
            batch.push(API.quotes(A_FS, { pn: p, pz: 100, fid: 'f3', fields: SCREEN_FIELDS }));
          }
          const res = await Promise.all(batch);
          res.forEach(r => all.push(...r.list));
          onProgress && onProgress(all.length, total);
        }
        _fullCache = all; _fullAt = Date.now();
        return all;
      } catch (e2) {
        throw e;
      }
    }
  })().finally(() => { _fullPromise = null; });
  return _fullPromise;
}

/* ---------------- 图表 ---------------- */
const chartInstances = {};
function getChart(id) {
  const dom = document.getElementById(id);
  if (!dom || typeof echarts === 'undefined') return null;
  let c = chartInstances[id];
  // 直接重渲染页面（如热力图切换行业/概念）时 DOM 已换新，
  // 旧 ECharts 实例还绑在被移除的节点上，必须销毁重建，否则新容器没有 canvas。
  if (c && !c.isDisposed() && c.getDom() !== dom) {
    try { c.dispose(); } catch (e) { }
    delete chartInstances[id];
    c = null;
  }
  if (!c || c.isDisposed()) {
    c = echarts.init(dom, null, { renderer: 'canvas' });
    chartInstances[id] = c;
  }
  return c;
}
function setChart(id, option) {
  const c = getChart(id);
  if (!c) return null;
  c.setOption(option, true);
  return c;
}
function disposeAllCharts() {
  Object.keys(chartInstances).forEach(k => { try { chartInstances[k].dispose(); } catch (e) { } delete chartInstances[k]; });
}
window.addEventListener('resize', debounce(() => { Object.values(chartInstances).forEach(c => { try { c.resize(); } catch (e) { } }); }, 200));

const AXIS = {
  axisLine: { lineStyle: { color: '#263043' } },
  axisTick: { show: false },
  axisLabel: { color: '#7f8b9f', fontSize: 10 },
  splitLine: { lineStyle: { color: '#18202d' } },
};
const TOOLTIP = {
  trigger: 'axis',
  backgroundColor: 'rgba(14,20,30,.95)',
  borderColor: '#2b374a',
  textStyle: { color: '#dfe6f2', fontSize: 11 },
  axisPointer: { lineStyle: { color: '#3b4b67' }, crossStyle: { color: '#3b4b67' } },
};
function baseOption(extra) {
  return Object.assign({
    backgroundColor: 'transparent',
    animation: false,
    textStyle: { color: '#cfd7e5', fontSize: 11 },
    grid: { left: 10, right: 12, top: 24, bottom: 8, containLabel: true },
  }, extra || {});
}

/* ---------------- 专业K线图：主图 + 成交量 + MACD ---------------- */
function klineMA(values, n) {
  let sum = 0;
  return values.map((v, i) => {
    sum += (+v || 0);
    if (i >= n) sum -= (+values[i - n] || 0);
    return i >= n - 1 ? +(sum / n).toFixed(3) : null;
  });
}
function klineEMA(values, n) {
  const k = 2 / (n + 1);
  let prev = null;
  return values.map(v => {
    if (v === null || v === undefined || !Number.isFinite(+v)) return null;
    prev = prev === null ? +v : (+v) * k + prev * (1 - k);
    return prev;
  });
}
function klineBOLL(closes, n = 20, mult = 2) {
  const mid = [], up = [], low = [];
  let sum = 0, sq = 0;
  for (let i = 0; i < closes.length; i++) {
    const v = +closes[i] || 0;
    sum += v; sq += v * v;
    if (i >= n) { const old = +closes[i - n] || 0; sum -= old; sq -= old * old; }
    if (i < n - 1) { mid.push(null); up.push(null); low.push(null); continue; }
    const m = sum / n;
    const sd = Math.sqrt(Math.max(0, sq / n - m * m));
    mid.push(+m.toFixed(3));
    up.push(+(m + mult * sd).toFixed(3));
    low.push(+(m - mult * sd).toFixed(3));
  }
  return { mid, up, low };
}
function klineMACD(closes, fast = 12, slow = 26, signal = 9) {
  const ef = klineEMA(closes, fast), es = klineEMA(closes, slow);
  const dif = closes.map((_, i) => (ef[i] === null || es[i] === null) ? null : +(ef[i] - es[i]).toFixed(4));
  const dea = klineEMA(dif, signal).map(v => v === null ? null : +v.toFixed(4));
  const hist = dif.map((v, i) => (v === null || dea[i] === null) ? null : +((v - dea[i]) * 2).toFixed(4));
  return { dif, dea, hist };
}
function klineBollBandSeries(dates, boll) {
  const anchor = boll.mid.findIndex(v => v !== null);
  if (anchor < 0) return null;
  return {
    name: 'BOLL带',
    type: 'custom',
    coordinateSystem: 'cartesian2d',
    xAxisIndex: 0,
    yAxisIndex: 0,
    z: 1,
    silent: true,
    clip: true,
    data: [[dates[anchor], boll.mid[anchor]]],
    renderItem(params, api) {
      const pts = [];
      boll.up.forEach((v, i) => { if (v !== null) pts.push(api.coord([dates[i], v])); });
      for (let i = boll.low.length - 1; i >= 0; i--) {
        if (boll.low[i] !== null) pts.push(api.coord([dates[i], boll.low[i]]));
      }
      if (pts.length < 4) return null;
      return {
        type: 'polygon',
        shape: { points: pts },
        style: { fill: 'rgba(240,180,41,.065)', stroke: 'rgba(240,180,41,.16)', lineWidth: 1 },
      };
    },
  };
}
function klineChangeInfo(rows, i) {
  const d = rows[i];
  const prev = i > 0 ? +rows[i - 1].close : +d.open;
  const pct = prev ? (+d.close / prev - 1) * 100 : 0;
  return { pct, color: pct > 0 ? '#ff8078' : pct < 0 ? '#41c79a' : '#93a0b4' };
}
/* ---------------- K线买卖点：持仓 / 历史清仓 ---------------- */
function klineTradeMarksOn() {
  return Store.get('klineTradeMarks', true) !== false;
}

function klineTradeEvents(secid) {
  if (typeof positionRawData !== 'function') return [];
  const target = String(secid || '').trim().toUpperCase();
  const code = target.split('.').pop();
  const list = positionRawData().filter(p => {
    const ps = String(p.secid || '').toUpperCase();
    return target.includes('.') ? ps === target : p.code === code;
  });
  const out = [];
  list.forEach((p, pi) => {
    out.push({
      kind: 'buy', label: '买', date: p.buyDate, price: p.cost, qty: p.qty,
      name: p.name, status: p.status, cost: p.cost, key: `${pi}:buy`,
    });
    if (p.status === 'closed' && p.sellDate && p.sellPrice != null) {
      out.push({
        kind: 'sell', label: '卖', date: p.sellDate, price: p.sellPrice, qty: p.qty,
        name: p.name, status: p.status, cost: p.cost,
        pnl: (p.sellPrice - p.cost) * p.qty,
        key: `${pi}:sell`,
      });
    }
  });
  const seen = new Set();
  return out
    .filter(e => /^\d{4}-\d{2}-\d{2}$/.test(String(e.date || '')) && Number.isFinite(+e.price) && +e.price > 0)
    .filter(e => {
      const k = `${e.date}|${e.kind}|${e.price}|${e.qty}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => a.date.localeCompare(b.date) || (a.kind === 'buy' ? -1 : 1));
}

function klineTradeRowIndex(rows, date, period = 'day') {
  const target = String(date || '').slice(0, 10);
  if (!rows?.length || !target) return -1;
  const rowDate = r => String(r?.date || '').slice(0, 10);
  const exact = rows.findIndex(r => rowDate(r) === target);
  if (exact >= 0) return exact;
  if (['60m', '30m', '15m', '5m', '1m'].includes(period)) {
    return rows.findIndex(r => String(r?.date || '').startsWith(target + ' '));
  }
  const q = `${target.slice(0, 4)}Q${Math.floor((+target.slice(5, 7) - 1) / 3) + 1}`;
  const qi = rows.findIndex(r => String(r?.date || '') === q);
  if (qi >= 0) return qi;
  const yi = rows.findIndex(r => String(r?.date || '') === target.slice(0, 4));
  if (yi >= 0) return yi;
  const mi = rows.findIndex(r => String(r?.date || '').startsWith(target.slice(0, 7)));
  if (mi >= 0) return mi;
  // 周/月/季/年K的横轴是区间末交易日，用最近的交易日吸附；
  // 超过该周期的合理范围就不画，避免把多年前的交易点硬贴到最早一根K线上。
  const maxDays = { week: 10, month: 45, quarter: 100, year: 400 }[period] || 5;
  let best = -1, bestDiff = Infinity;
  rows.forEach((r, i) => {
    const d = new Date(rowDate(r) + 'T00:00:00');
    if (Number.isNaN(d.getTime())) return;
    const diff = Math.abs(d - new Date(target + 'T00:00:00'));
    if (diff < bestDiff) { bestDiff = diff; best = i; }
  });
  return bestDiff <= maxDays * 86400000 ? best : -1;
}

function klineTradeIndexes(ctx) {
  if (!ctx?.rows?.length) return [];
  return klineTradeEvents(ctx.secid)
    .map(e => {
      const idx = klineTradeRowIndex(ctx.rows, e.date, ctx.period);
      return idx >= 0 ? { ...e, idx } : null;
    })
    .filter(Boolean);
}

function klineTradeHistoryLimit(secid, base, period = 'day') {
  if (!klineTradeEvents(secid).length || period !== 'day') return base;
  const oldest = klineTradeEvents(secid)[0]?.date;
  const days = Math.ceil((Date.now() - new Date(oldest + 'T00:00:00').getTime()) / 86400000);
  return Math.min(1000, Math.max(base, Math.round(Math.max(0, days) * 0.72) + 60));
}

function klineTradeSeries(ctx) {
  if (!ctx?.tradeVisible || !ctx.rows?.length) return null;
  if (!['day', 'week', 'month', 'quarter', 'year', '60m', '30m', '15m', '5m', '1m'].includes(ctx.period)) return null;
  const events = klineTradeIndexes(ctx);
  if (!events.length) return null;
  return {
    id: 'kline-trade-marks',
    name: '买卖点',
    type: 'scatter',
    xAxisIndex: 0,
    yAxisIndex: 0,
    z: 12,
    symbol: 'pin',
    symbolSize: 34,
    data: events.map(e => ({
      name: e.label,
      value: [e.idx, +e.price],
      itemStyle: {
        color: e.kind === 'buy' ? '#ef5350' : '#26a69a',
        borderColor: '#f5f8ff',
        borderWidth: 1,
        shadowBlur: 6,
        shadowColor: e.kind === 'buy' ? 'rgba(239,83,80,.45)' : 'rgba(38,166,154,.45)',
      },
      label: { formatter: e.label },
      _trade: e,
    })),
    label: {
      show: true, position: 'inside', color: '#fff', fontSize: 10,
      fontWeight: 700, offset: [0, -2],
    },
    tooltip: {
      trigger: 'item',
      backgroundColor: 'rgba(12,18,28,.97)',
      borderColor: '#34445e',
      textStyle: { color: '#dfe6f2', fontSize: 10.5 },
      formatter: p => {
        const e = p.data?._trade;
        if (!e) return '';
        const qty = Number.isFinite(+e.qty) ? (+e.qty).toLocaleString('zh-CN', { maximumFractionDigits: 2 }) : '--';
        const amount = Number.isFinite(+e.price) && Number.isFinite(+e.qty) ? e.price * e.qty : null;
        const pnl = e.kind === 'sell' && Number.isFinite(+e.pnl) ? e.pnl : null;
        return `<div style="min-width:196px;line-height:1.65">
          <b style="color:${e.kind === 'buy' ? '#ff8a80' : '#55d3ab'}">${e.kind === 'buy' ? '买入' : '卖出'} ${esc(e.name)}</b><br>
          ${esc(e.date)} · ${fmt(e.price)} × ${qty} 股<br>
          ${e.kind === 'buy' ? '买入金额' : '卖出金额'} ${fmtAmt(amount)}${pnl == null ? '' : `<br>已实现盈亏 <span style="color:${pnl >= 0 ? '#ff8078' : '#41c79a'}">${fmtPosMoney(pnl)}</span>`}
          <br><span style="color:#7f8b9f">${e.status === 'closed' ? '历史清仓记录' : '当前持仓记录'}</span>
        </div>`;
      },
    },
  };
}

function updateKlineTradeLegend(panel, ctx, count) {
  if (!panel) return;
  let el = panel.querySelector('.kline-trade-legend');
  if (!count || !ctx?.tradeVisible) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement('span');
    el.className = 'lg kline-trade-legend';
    el.title = 'K线上的买卖点来自持仓与历史清仓记录';
    el.innerHTML = '<i class="trade-buy"></i>买点<i class="trade-sell"></i>卖点';
    const legend = panel.querySelector('.kline-legend');
    const hint = legend?.querySelector('.hint');
    legend?.insertBefore(el, hint || null);
  }
}

function toggleKlineTradeMarks(chartId) {
  const ctx = _klineCtx.get(chartId);
  if (!ctx) return;
  const events = klineTradeEvents(ctx.secid);
  if (!events.length) {
    toast('这只股票没有持仓或历史清仓记录', 'err');
    return;
  }
  const next = !klineTradeMarksOn();
  Store.set('klineTradeMarks', next);
  for (const c of _klineCtx.values()) {
    c.tradeVisible = next;
    if (c.baseSeries?.length && c.panelId && document.getElementById(c.panelId)) applyKlineDrawings(c);
    updateKlineToolbar(c);
  }
  toast(next ? `已显示 ${events.length} 个买卖点` : '已隐藏买卖点', 'ok');
}

function klineTooltipHtml(rows, ind, i) {
  const d = rows[i];
  if (!d) return '';
  const { pct, color } = klineChangeInfo(rows, i);
  const amount = d.amount === undefined ? '' : `<br>额 ${fmtAmt(d.amount)}`;
  return `<div style="min-width:190px;line-height:1.65">
    <b style="color:#e8edf7">${esc(d.date)}</b>
    <span style="color:${color};margin-left:8px">${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%</span><br>
    开 <span style="color:#ff9a91">${fmt(d.open)}</span>　高 <span style="color:#ff9a91">${fmt(d.high)}</span><br>
    低 <span style="color:#55d3ab">${fmt(d.low)}</span>　收 <span style="color:${color}">${fmt(d.close)}</span><br>
    量 ${fmtVol(d.vol)}${amount}<br>
    <span style="color:#7f8b9f">MA5 ${fmt(ind.ma5[i])}　MA20 ${fmt(ind.ma20[i])}　MA60 ${fmt(ind.ma60[i])}</span><br>
    <span style="color:#7f8b9f">BOLL ${fmt(ind.boll.mid[i])} (${fmt(ind.boll.up[i])} / ${fmt(ind.boll.low[i])})</span><br>
    <span style="color:#7f8b9f">MACD DIF ${fmt(ind.macd.dif[i])}　DEA ${fmt(ind.macd.dea[i])}　柱 ${fmt(ind.macd.hist[i])}</span>
  </div>`;
}
function klineChartPack(rows, opts = {}) {
  const dates = rows.map(r => r.date);
  const closes = rows.map(r => +r.close);
  const ma5 = klineMA(closes, 5), ma10 = klineMA(closes, 10), ma20 = klineMA(closes, 20), ma60 = klineMA(closes, 60);
  const boll = klineBOLL(closes, 20, 2);
  const macd = klineMACD(closes);
  const volData = rows.map(r => ({
    value: r.vol,
    itemStyle: { color: +r.close >= +r.open ? 'rgba(239,83,80,.78)' : 'rgba(38,166,154,.78)' },
  }));
  const histData = macd.hist.map(v => ({
    value: v,
    itemStyle: { color: v === null ? 'transparent' : v >= 0 ? '#ef5350' : '#26a69a' },
  }));
  const ind = { ma5, ma10, ma20, ma60, boll, macd };
  const baseSeries = [];
  const band = klineBollBandSeries(dates, boll);
  if (band) baseSeries.push(band);
  baseSeries.push(
    { name: 'K线', type: 'candlestick', data: rows.map(r => [r.open, r.close, r.low, r.high]), itemStyle: { color: '#ef5350', color0: '#26a69a', borderColor: '#ef5350', borderColor0: '#26a69a' }, barMaxWidth: 10, z: 4 },
    { name: 'MA5', type: 'line', data: ma5, showSymbol: false, connectNulls: false, lineStyle: { width: 1, color: '#f0b429' }, z: 3 },
    { name: 'MA10', type: 'line', data: ma10, showSymbol: false, connectNulls: false, lineStyle: { width: 1, color: '#ff8a65', opacity: .75 }, z: 3 },
    { name: 'MA20', type: 'line', data: ma20, showSymbol: false, connectNulls: false, lineStyle: { width: 1, color: '#4c8dff' }, z: 3 },
    { name: 'MA60', type: 'line', data: ma60, showSymbol: false, connectNulls: false, lineStyle: { width: 1, color: '#a78bfa', opacity: .8 }, z: 3 },
    { name: 'BOLL上轨', type: 'line', data: boll.up, showSymbol: false, connectNulls: false, lineStyle: { width: 1, color: 'rgba(240,180,41,.55)' }, z: 2 },
    { name: 'BOLL中轨', type: 'line', data: boll.mid, showSymbol: false, connectNulls: false, lineStyle: { width: 1, color: 'rgba(190,201,222,.55)' }, z: 2 },
    { name: 'BOLL下轨', type: 'line', data: boll.low, showSymbol: false, connectNulls: false, lineStyle: { width: 1, color: 'rgba(240,180,41,.55)' }, z: 2 },
    { name: '成交量', type: 'bar', xAxisIndex: 1, yAxisIndex: 1, data: volData, barMaxWidth: 7, z: 3 },
    { name: 'MACD柱', type: 'bar', xAxisIndex: 2, yAxisIndex: 2, data: histData, barMaxWidth: 5, z: 3 },
    { name: 'DIF', type: 'line', xAxisIndex: 2, yAxisIndex: 2, data: macd.dif, showSymbol: false, connectNulls: false, lineStyle: { width: 1, color: '#dbe6ff' }, z: 4 },
    { name: 'DEA', type: 'line', xAxisIndex: 2, yAxisIndex: 2, data: macd.dea, showSymbol: false, connectNulls: false, lineStyle: { width: 1, color: '#f0b429' }, z: 4 },
  );
  let start = Number.isFinite(opts.start) ? opts.start : 38;
  if (opts.secid && klineTradeMarksOn()) {
    const tradeIndexes = klineTradeEvents(opts.secid)
      .map(e => klineTradeRowIndex(rows, e.date, opts.period || 'day'))
      .filter(i => i >= 0);
    if (tradeIndexes.length) {
      // dataZoom.start 是百分比，不是行号；把最早买卖点转成百分比，留 10 根 K 线的左边距，避免标记被裁掉。
      const firstPct = Math.max(0, (Math.min(...tradeIndexes) - 10) / Math.max(1, rows.length) * 100);
      start = Math.min(start, firstPct);
    }
  }
  const option = {
    backgroundColor: 'transparent',
    animation: false,
    textStyle: { color: '#cfd7e5', fontSize: 11 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: 'rgba(12,18,28,.97)',
      borderColor: '#34445e',
      textStyle: { color: '#dfe6f2', fontSize: 10.5 },
      axisPointer: { type: 'cross', lineStyle: { color: '#4a5b76', type: 'dashed' }, crossStyle: { color: '#4a5b76', type: 'dashed' }, label: { backgroundColor: '#263247', color: '#dbe6ff', fontSize: 10 } },
      formatter: p => {
        const k = p.find(x => x.seriesName === 'K线');
        return k ? klineTooltipHtml(rows, ind, k.dataIndex) : '';
      },
    },
    axisPointer: { link: [{ xAxisIndex: 'all' }], lineStyle: { color: '#4a5b76', type: 'dashed' } },
    title: [
      { text: 'VOL', left: 10, top: '62.8%', textStyle: { color: '#6f7b8e', fontSize: 9, fontWeight: 'normal' } },
      { text: 'MACD(12,26,9)', left: 10, top: '78.8%', textStyle: { color: '#6f7b8e', fontSize: 9, fontWeight: 'normal' } },
    ],
    grid: [
      { left: 8, right: 8, top: 8, height: '53%', containLabel: true },
      { left: 8, right: 8, top: '65%', height: '13%', containLabel: true },
      { left: 8, right: 8, top: '81%', height: '13%', containLabel: true },
    ],
    xAxis: [
      { type: 'category', data: dates, gridIndex: 0, boundaryGap: true, axisLine: { lineStyle: { color: '#263043' } }, axisTick: { show: false }, axisLabel: { show: false }, splitLine: { show: false } },
      { type: 'category', data: dates, gridIndex: 1, boundaryGap: true, axisLine: { lineStyle: { color: '#202a3a' } }, axisTick: { show: false }, axisLabel: { show: false }, splitLine: { show: false } },
      { type: 'category', data: dates, gridIndex: 2, boundaryGap: true, axisLine: { lineStyle: { color: '#263043' } }, axisTick: { show: false }, axisLabel: { color: '#7f8b9f', fontSize: 9, hideOverlap: true }, splitLine: { show: false } },
    ],
    yAxis: [
      { scale: true, gridIndex: 0, position: 'right', splitNumber: 4, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: '#8b98ad', fontSize: 9, formatter: v => fmt(v, 2) }, splitLine: { lineStyle: { color: '#1b2534', type: 'dashed' } } },
      { scale: true, gridIndex: 1, position: 'right', splitNumber: 2, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: '#68758a', fontSize: 8, formatter: v => fmtVol(v) }, splitLine: { show: false } },
      { scale: true, gridIndex: 2, position: 'right', splitNumber: 2, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: '#8b98ad', fontSize: 9, formatter: v => fmt(v, 2) }, splitLine: { lineStyle: { color: '#1b2534', type: 'dashed' } } },
    ],
    dataZoom: [{ type: 'inside', xAxisIndex: [0, 1, 2], start, end: 100, zoomOnMouseWheel: true, moveOnMouseMove: true, moveOnMouseWheel: false }],
    series: baseSeries,
  };
  return { option, baseSeries, ind, dates, rows };
}
function klineReadoutHtml(rows, ind, i) {
  const d = rows[i];
  if (!d) return '<span class="kl-empty">移动鼠标查看 K 线 OHLC · BOLL · MACD</span>';
  const { pct, color } = klineChangeInfo(rows, i);
  return `<span class="kl-date">${esc(d.date)}</span>
    <span>开 <b class="up">${fmt(d.open)}</b></span><span>高 <b class="up">${fmt(d.high)}</b></span>
    <span>低 <b class="down">${fmt(d.low)}</b></span><span>收 <b style="color:${color}">${fmt(d.close)}</b></span>
    <span style="color:${color}">${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%</span>
    <span>量 <b>${fmtVol(d.vol)}</b></span>
    <span class="kl-ind">MA5 ${fmt(ind.ma5[i])} · MA20 ${fmt(ind.ma20[i])} · BOLL ${fmt(ind.boll.mid[i])} · DIF ${fmt(ind.macd.dif[i])}</span>`;
}
function updateKlineReadout(ctx, i) {
  if (!ctx) return;
  const panel = ctx.panelId ? document.getElementById(ctx.panelId) : null;
  const el = (ctx.readoutId && document.getElementById(ctx.readoutId)) || panel?.querySelector('.kline-readout');
  if (!el) return;
  if (!ctx.rows?.length || !ctx.ind) {
    el.innerHTML = '<span class="kl-empty">分时图 · 切到K线周期查看 BOLL / 成交量 / MACD</span>';
    return;
  }
  const idx = Math.max(0, Math.min(ctx.rows.length - 1, Number.isFinite(i) ? i : ctx.rows.length - 1));
  el.innerHTML = klineReadoutHtml(ctx.rows, ctx.ind, idx);
}
function klineAggregateRows(rows, bucket) {
  const groups = new Map();
  (rows || []).forEach(r => {
    const date = String(r.date || '');
    const y = date.slice(0, 4);
    const m = Number(date.slice(5, 7)) || 1;
    const key = bucket === 'year' ? y : `${y}Q${Math.floor((m - 1) / 3) + 1}`;
    if (!key || key === 'QNaN' || !y) return;
    const g = groups.get(key);
    if (!g) {
      groups.set(key, { date: key, open: +r.open, close: +r.close, high: +r.high, low: +r.low, vol: +r.vol || 0, amount: +r.amount || 0 });
    } else {
      g.close = +r.close;
      g.high = Math.max(g.high, +r.high);
      g.low = Math.min(g.low, +r.low);
      g.vol += +r.vol || 0;
      g.amount += +r.amount || 0;
    }
  });
  return [...groups.values()].sort((a, b) => a.date.localeCompare(b.date));
}
async function klineRowsForPeriod(secid, type, lmt = 220, isIndex = false) {
  if (type === 'quarter' || type === 'year') {
    const monthly = isIndex ? await API.indexKline(secid, 103, 260) : await API.kline(secid, 103, 260);
    return klineAggregateRows(monthly, type);
  }
  const klt = {
    day: 101, week: 102, month: 103,
    '60m': 60, '30m': 30, '15m': 15, '5m': 5, '1m': 1,
  }[type] || 101;
  const lim = ['60m', '30m', '15m', '5m', '1m'].includes(type) ? 320 : lmt;
  return isIndex ? await API.indexKline(secid, klt, lim) : await API.kline(secid, klt, lim);
}

/* ---------------- K线交互：键盘平移 / 全屏 / 划线 ---------------- */
const _klineCtx = new Map();

function klinePeriodLabel(period) {
  return {
    day: '日K', week: '周K', month: '月K', quarter: '季K', year: '年K',
    trend: '分时', '5d': '5日', '60m': '60分', '30m': '30分', '15m': '15分', '5m': '5分', '1m': '1分',
  }[period] || 'K线';
}
const KLINE_DRAW_COLORS = [
  ['#f0b429', '黄'], ['#ef4d4d', '红'], ['#4c8dff', '蓝'],
  ['#17b579', '绿'], ['#a78bfa', '紫'], ['#e5e7eb', '白'],
];
function klineDrawToolsHTML(chartId) {
  const cid = esc(chartId);
  return `<div class="kline-draw-tools" aria-label="划线工具">
    <select class="kline-tool-select" title="线条类型" onchange="setKlineDrawOption('${cid}','tool',this.value)">
      <option value="trend">╱ 趋势线</option>
      <option value="hline">— 水平线</option>
      <option value="vline">│ 垂直线</option>
      <option value="ray">↗ 射线</option>
    </select>
    <div class="kline-color-swatches" role="group" aria-label="线条颜色">
      ${KLINE_DRAW_COLORS.map(([c, n]) => `<button type="button" class="kline-color active" data-color="${c}" title="${n}色" style="--sw:${c}" onclick="setKlineDrawOption('${cid}','color','${c}')"></button>`).join('')}
    </div>
    <select class="kline-line-style" title="线型" onchange="setKlineDrawOption('${cid}','style',this.value)">
      <option value="solid">实线</option>
      <option value="dashed">虚线</option>
      <option value="dotted">点线</option>
    </select>
    <select class="kline-line-width" title="线宽" onchange="setKlineDrawOption('${cid}','width',this.value)">
      <option value="1">细</option>
      <option value="1.5" selected>中</option>
      <option value="2">粗</option>
      <option value="3">特粗</option>
    </select>
  </div>`;
}
function klineDrawStore() {
  const raw = Store.get('drawings', {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}
function klineDrawKey(secid, period) { return `${secid || ''}:${period || 'day'}`; }
function klineLineType(line) {
  return ['trend', 'hline', 'vline', 'ray'].includes(line?.type) ? line.type : 'trend';
}
function klineYExtent(ctx) {
  const values = (ctx.rows || []).flatMap(r => [Number(r.low), Number(r.high), Number(r.close)]).filter(Number.isFinite);
  if (!values.length) return [0, 1];
  const lo = Math.min(...values), hi = Math.max(...values);
  const pad = (hi - lo) * 0.04 || Math.max(0.01, Math.abs(hi) * 0.01);
  return [lo - pad, hi + pad];
}
function klineLineData(ctx, line) {
  const rows = ctx.rows || [];
  if (!rows.length) return [];
  const first = rows[0].date, last = rows[rows.length - 1].date;
  const type = klineLineType(line);
  if (type === 'hline') return [[first, +line.y1], [last, +line.y1]];
  if (type === 'vline') {
    const [lo, hi] = klineYExtent(ctx);
    return [[line.x1, lo], [line.x1, hi]];
  }
  if (type === 'ray') {
    const i1 = rows.findIndex(r => String(r.date) === String(line.x1));
    const i2 = rows.findIndex(r => String(r.date) === String(line.x2));
    if (i1 < 0 || i2 < 0 || i2 === i1) return [];
    const target = i2 > i1 ? rows.length - 1 : 0;
    const k = (target - i1) / (i2 - i1);
    const y = +line.y1 + (+line.y2 - +line.y1) * k;
    return [[line.x1, +line.y1], [rows[target].date, +y.toFixed(3)]];
  }
  return [[line.x1, +line.y1], [line.x2, +line.y2]];
}
function klineSavedLines(secid, period) {
  const lines = klineDrawStore()[klineDrawKey(secid, period)];
  return Array.isArray(lines) ? lines.filter(l => {
    if (!l) return false;
    const type = klineLineType(l);
    if (type === 'hline') return Number.isFinite(+l.y1);
    if (type === 'vline') return !!l.x1;
    return !!l.x1 && !!l.x2 && Number.isFinite(+l.y1) && Number.isFinite(+l.y2);
  }) : [];
}
function saveKlineLines(secid, period, lines) {
  const store = klineDrawStore();
  const key = klineDrawKey(secid, period);
  if (!lines.length) delete store[key]; else store[key] = lines;
  Store.set('drawings', store);
}
function klineDrawingSeries(ctx) {
  return klineSavedLines(ctx.secid, ctx.period).map((l, i) => ({
    id: 'kline-draw-' + (l.id || i),
    name: 'drawing',
    type: 'line',
    data: klineLineData(ctx, l),
    symbol: 'none',
    silent: true,
    animation: false,
    clip: true,
    z: 12,
    lineStyle: {
      color: l.color || '#f0b429',
      width: Number.isFinite(+l.width) ? +l.width : 1.5,
      type: ['solid', 'dashed', 'dotted'].includes(l.style) ? l.style : 'solid',
      opacity: .95,
    },
    emphasis: { disabled: true },
    tooltip: { show: false },
  }));
}
function klinePreviewStyle(ctx) {
  return {
    color: ctx.drawColor,
    width: ctx.drawWidth,
    type: ctx.drawStyle,
    opacity: .88,
  };
}
function klinePreviewData(ctx, point) {
  if (!ctx.drawMode || !point) return [];
  const tool = ctx.tool || 'trend';
  if (tool === 'hline') {
    const rows = ctx.rows || [];
    if (!rows.length) return [];
    return [[rows[0].date, +point.y], [rows[rows.length - 1].date, +point.y]];
  }
  if (tool === 'vline') {
    const [lo, hi] = klineYExtent(ctx);
    return [[point.x, lo], [point.x, hi]];
  }
  if (!ctx.start) return [];
  if (tool === 'ray') {
    return klineLineData(ctx, { type: 'ray', x1: ctx.start.x, y1: ctx.start.y, x2: point.x, y2: point.y });
  }
  return [[ctx.start.x, +ctx.start.y], [point.x, +point.y]];
}
function showKlinePreview(ctx, point) {
  if (!ctx?.chart) return;
  const data = klinePreviewData(ctx, point);
  ctx.chart.setOption({
    series: [{
      id: 'kline-preview',
      name: 'draw-preview',
      type: 'line',
      data,
      symbol: data.length ? 'circle' : 'none',
      symbolSize: 4,
      showSymbol: !!data.length,
      silent: true,
      animation: false,
      clip: true,
      z: 20,
      lineStyle: klinePreviewStyle(ctx),
      itemStyle: { color: ctx.drawColor },
      emphasis: { disabled: true },
      tooltip: { show: false },
    }],
  }, { lazyUpdate: true });
}
function clearKlinePreview(ctx) {
  if (!ctx?.chart) return;
  try {
    ctx.chart.setOption({ series: [{ id: 'kline-preview', data: [] }] }, { lazyUpdate: true });
  } catch (e) { }
}
function klineDrawHint(ctx) {
  const tool = ctx.tool || 'trend';
  return {
    trend: '趋势线：点起点 → 移动预览 → 点终点',
    hline: '水平线：移动预览，点击放置',
    vline: '垂直线：移动预览，点击放置',
    ray: '射线：点起点 → 移动预览 → 点终点',
  }[tool] || '点两个位置画线';
}
function klinePointFromEvent(ctx, ev) {
  if (!ctx?.chart || !ctx.rows?.length) return null;
  const pixel = ctx.chart.convertFromPixel({ gridIndex: 0 }, [ev.offsetX, ev.offsetY]);
  if (!Array.isArray(pixel)) return null;
  let idx = Number(pixel[0]);
  if (!Number.isFinite(idx)) idx = ctx.rows.findIndex(r => r.date === String(pixel[0]));
  idx = Math.round(idx);
  const price = Number(pixel[1]);
  if (!Number.isInteger(idx) || idx < 0 || idx >= ctx.rows.length || !Number.isFinite(price)) return null;
  return { x: ctx.rows[idx].date, y: +price.toFixed(3) };
}
function applyKlineDrawings(ctx) {
  if (!ctx?.baseSeries) return;
  const series = ctx.baseSeries.concat(klineDrawingSeries(ctx));
  const trade = klineTradeSeries(ctx);
  if (trade) series.push(trade);
  ctx.chart.setOption({ series }, { replaceMerge: ['series'] });
}
function setKlineStatus(ctx, text) {
  const panel = ctx?.panelId ? document.getElementById(ctx.panelId) : null;
  const el = panel?.querySelector('.kline-status');
  if (el) el.textContent = text;
}
function updateKlineToolbar(ctx) {
  if (!ctx) return;
  const panel = ctx.panelId ? document.getElementById(ctx.panelId) : null;
  if (!panel) return;
  const canDraw = ctx.period !== 'trend' && ctx.rows.length > 1;
  const drawBtn = panel.querySelector('.kline-draw-btn');
  const undoBtn = panel.querySelector('.kline-undo-btn');
  const clearBtn = panel.querySelector('.kline-clear-btn');
  if (drawBtn) {
    drawBtn.disabled = !canDraw;
    drawBtn.classList.toggle('active', !!ctx.drawMode);
    drawBtn.textContent = ctx.drawMode ? '✎ 划线中' : '✎ 划线';
  }
  if (undoBtn) undoBtn.disabled = !canDraw || !ctx.lines.length;
  if (clearBtn) clearBtn.disabled = !canDraw || !ctx.lines.length;
  const tradeBtn = panel.querySelector('.kline-trade-btn');
  const tradeCount = canDraw ? klineTradeEvents(ctx.secid).length : 0;
  if (tradeBtn) {
    tradeBtn.disabled = !tradeCount;
    tradeBtn.classList.toggle('active', !!tradeCount && !!ctx.tradeVisible);
    tradeBtn.textContent = tradeCount ? `买卖点 ${ctx.tradeVisible ? '开' : '关'} ${tradeCount}` : '买卖点';
    tradeBtn.title = tradeCount
      ? `显示或隐藏持仓/历史清仓记录的买卖点（共 ${tradeCount} 个）`
      : '这只股票没有持仓或历史清仓记录';
  }
  updateKlineTradeLegend(panel, ctx, tradeCount);
  panel.classList.toggle('draw-mode', !!ctx.drawMode);
  const toolSel = panel.querySelector('.kline-tool-select');
  if (toolSel) toolSel.value = ctx.tool || 'trend';
  const styleSel = panel.querySelector('.kline-line-style');
  if (styleSel) styleSel.value = ctx.drawStyle || 'solid';
  const widthSel = panel.querySelector('.kline-line-width');
  if (widthSel) widthSel.value = String(ctx.drawWidth || 1.5);
  panel.querySelectorAll('.kline-color').forEach(btn => {
    btn.classList.toggle('active', (btn.dataset.color || '').toLowerCase() === String(ctx.drawColor || '').toLowerCase());
  });
  if (!ctx.drawMode) {
    setKlineStatus(ctx, canDraw
      ? `${klinePeriodLabel(ctx.period)} · ← / → 平移 · 滚轮缩放 · 可划线`
      : '分时 · 切到K线周期后可划线');
  }
}
function setKlineDrawOption(chartId, key, value) {
  const ctx = _klineCtx.get(chartId);
  if (!ctx) return;
  if (key === 'tool' && ['trend', 'hline', 'vline', 'ray'].includes(value)) {
    ctx.tool = value;
    ctx.start = null;
    clearKlinePreview(ctx);
    setKlineStatus(ctx, klineDrawHint(ctx));
  } else if (key === 'color') {
    ctx.drawColor = value;
    if (ctx.drawMode && (ctx.hover || ctx.start)) showKlinePreview(ctx, ctx.hover || ctx.start);
  } else if (key === 'style' && ['solid', 'dashed', 'dotted'].includes(value)) {
    ctx.drawStyle = value;
    if (ctx.drawMode && (ctx.hover || ctx.start)) showKlinePreview(ctx, ctx.hover || ctx.start);
  } else if (key === 'width') {
    ctx.drawWidth = Number(value) || 1.5;
    if (ctx.drawMode && (ctx.hover || ctx.start)) showKlinePreview(ctx, ctx.hover || ctx.start);
  }
  updateKlineToolbar(ctx);
}function registerKlineChart(chartId, opts = {}) {
  const chart = getChart(chartId);
  if (!chart) return null;
  const old = chart.__szjKline;
  if (old) {
    try { chart.getZr().off('click', old.handler); } catch (e) { }
    try { chart.getZr().off('mousemove', old.pointerHandler); } catch (e) { }
    try { chart.getZr().off('globalout', old.outHandler); } catch (e) { }
    try { chart.off('updateAxisPointer', old.axisHandler); } catch (e) { }
    _klineCtx.delete(chartId);
  }
  const period = opts.period || 'trend';
  const rows = opts.rows || [];
  const ctx = {
    chart,
    chartId,
    secid: opts.secid || '',
    period,
    rows,
    baseSeries: opts.baseSeries || [],
    ind: opts.ind || null,
    readoutId: opts.readoutId || '',
    panelId: opts.panelId || '',
    drawMode: false,
    start: null,
    hover: null,
    tool: 'trend',
    drawColor: '#f0b429',
    drawStyle: 'solid',
    drawWidth: 1.5,
    tradeVisible: klineTradeMarksOn(),
    lines: period === 'trend' ? [] : klineSavedLines(opts.secid || '', period),
  };
  ctx.handler = ev => {
    if (!ctx.drawMode || ctx.period === 'trend') return;
    const point = klinePointFromEvent(ctx, ev);
    if (!point) return;
    const tool = ctx.tool || 'trend';
    const makeLine = (extra) => ({
      id: 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      type: tool,
      color: ctx.drawColor,
      style: ctx.drawStyle,
      width: ctx.drawWidth,
      ...extra,
    });
    if (tool === 'hline') {
      const rows = ctx.rows;
      ctx.lines.push(makeLine({
        x1: rows[0].date, x2: rows[rows.length - 1].date,
        y1: point.y, y2: point.y,
      }));
      ctx.start = null;
      saveKlineLines(ctx.secid, ctx.period, ctx.lines);
      applyKlineDrawings(ctx);
      updateKlineToolbar(ctx);
      setKlineStatus(ctx, `已放置水平线 ${fmt(point.y, 2)} · 继续移动预览`);
      return;
    }
    if (tool === 'vline') {
      const [lo, hi] = klineYExtent(ctx);
      ctx.lines.push(makeLine({
        x1: point.x, x2: point.x, y1: lo, y2: hi,
      }));
      ctx.start = null;
      saveKlineLines(ctx.secid, ctx.period, ctx.lines);
      applyKlineDrawings(ctx);
      updateKlineToolbar(ctx);
      setKlineStatus(ctx, `已放置垂直线 ${point.x} · 继续移动预览`);
      return;
    }
    if (!ctx.start) {
      ctx.start = point;
      ctx.hover = point;
      showKlinePreview(ctx, point);
      setKlineStatus(ctx, `起点 ${point.x} · ${fmt(point.y, 2)} → 移动鼠标预览，点击落点`);
      return;
    }
    if (ctx.start.x === point.x && Math.abs(ctx.start.y - point.y) < 1e-6) {
      toast('起点和终点不能重合', 'err');
      return;
    }
    ctx.lines.push(makeLine({
      x1: ctx.start.x, y1: ctx.start.y, x2: point.x, y2: point.y,
    }));
    ctx.start = null;
    saveKlineLines(ctx.secid, ctx.period, ctx.lines);
    applyKlineDrawings(ctx);
    updateKlineToolbar(ctx);
    setKlineStatus(ctx, `已保存 ${ctx.lines.length} 条划线 · ${klineDrawHint(ctx)}`);
  };
  ctx.pointerHandler = ev => {
    if (!ctx.rows.length) return;
    try {
      const p = ctx.chart.convertFromPixel({ gridIndex: 0 }, [ev.offsetX, ev.offsetY]);
      if (Array.isArray(p) && Number.isFinite(+p[0])) {
        updateKlineReadout(ctx, Math.round(+p[0]));
      }
    } catch (e) { }
    if (!ctx.drawMode) return;
    const point = klinePointFromEvent(ctx, ev);
    if (!point) return;
    ctx.hover = point;
    const tool = ctx.tool || 'trend';
    if (!ctx.start && (tool === 'trend' || tool === 'ray')) return;
    showKlinePreview(ctx, point);
    if (tool === 'hline') setKlineStatus(ctx, `水平线预览 ${fmt(point.y, 2)} · 点击放置`);
    else if (tool === 'vline') setKlineStatus(ctx, `垂直线预览 ${point.x} · 点击放置`);
    else if (ctx.start) setKlineStatus(ctx, `起点 ${ctx.start.x} · ${fmt(ctx.start.y, 2)} → 终点预览 ${point.x} · ${fmt(point.y, 2)}`);
  };
  ctx.axisHandler = ev => {
    if (!ctx.rows.length) return;
    const info = (ev.axesInfo || []).find(a => a.axisDim === 'x');
    let idx = Number.isFinite(ev.dataIndex) ? ev.dataIndex : -1;
    if (info && info.value !== undefined) {
      const found = ctx.rows.findIndex(r => String(r.date) === String(info.value));
      if (found >= 0) idx = found;
    }
    if (idx >= 0) updateKlineReadout(ctx, idx);
  };
  ctx.outHandler = () => {
    updateKlineReadout(ctx, ctx.rows.length - 1);
    if (ctx.drawMode) {
      clearKlinePreview(ctx);
      setKlineStatus(ctx, ctx.start
        ? `起点 ${ctx.start.x} · ${fmt(ctx.start.y, 2)} → 移动鼠标预览，点击落点`
        : klineDrawHint(ctx));
    }
  };
  chart.getZr().on('click', ctx.handler);
  chart.getZr().on('mousemove', ctx.pointerHandler);
  chart.getZr().on('globalout', ctx.outHandler);
  chart.on('updateAxisPointer', ctx.axisHandler);
  chart.__szjKline = ctx;
  _klineCtx.set(chartId, ctx);
  if (ctx.baseSeries.length) applyKlineDrawings(ctx);
  updateKlineReadout(ctx, ctx.rows.length - 1);
  updateKlineToolbar(ctx);
  return ctx;
}
function toggleKlineDraw(chartId) {
  const ctx = _klineCtx.get(chartId);
  if (!ctx) return;
  if (ctx.period === 'trend' || ctx.rows.length < 2) {
    toast('切到K线周期后才能划线', 'err');
    return;
  }
  ctx.drawMode = !ctx.drawMode;
  ctx.start = null;
  ctx.hover = null;
  clearKlinePreview(ctx);
  ctx.chart.getZr().setCursorStyle(ctx.drawMode ? 'crosshair' : 'default');
  updateKlineToolbar(ctx);
  if (ctx.drawMode) setKlineStatus(ctx, klineDrawHint(ctx));
  else setKlineStatus(ctx, `已有 ${ctx.lines.length} 条划线`);
}
function cancelKlineDraw(chartId) {
  const ctx = _klineCtx.get(chartId);
  if (!ctx) return;
  ctx.start = null;
  ctx.hover = null;
  clearKlinePreview(ctx);
  ctx.drawMode = false;
  try { ctx.chart.getZr().setCursorStyle('default'); } catch (e) { }
  updateKlineToolbar(ctx);
  setKlineStatus(ctx, `已取消划线 · 已有 ${ctx.lines.length} 条划线`);
}
function undoKlineDrawing(chartId) {
  const ctx = _klineCtx.get(chartId);
  if (!ctx || !ctx.lines.length) return toast('当前没有可撤销的划线', 'err');
  ctx.lines.pop();
  ctx.start = null;
  ctx.hover = null;
  clearKlinePreview(ctx);
  saveKlineLines(ctx.secid, ctx.period, ctx.lines);
  applyKlineDrawings(ctx);
  updateKlineToolbar(ctx);
  toast('已撤销上一条划线');
}
function clearKlineDrawings(chartId) {
  const ctx = _klineCtx.get(chartId);
  if (!ctx || !ctx.lines.length) return toast('当前没有划线', 'err');
  if (!confirm('清除当前周期的全部划线？')) return;
  ctx.lines = [];
  ctx.start = null;
  ctx.hover = null;
  clearKlinePreview(ctx);
  saveKlineLines(ctx.secid, ctx.period, ctx.lines);
  applyKlineDrawings(ctx);
  updateKlineToolbar(ctx);
  toast('已清除划线');
}
function setKlineFullscreenUi(panel, on) {
  const btn = panel.querySelector('.kline-fs-btn');
  if (btn) btn.textContent = on ? '⤢ 退出霸屏' : '⛶ 霸屏';
  const any = document.querySelector('.kline-panel.kline-fullscreen');
  document.body.classList.toggle('kline-fs-open', !!any);
}
async function setNativeImmersion(on) {
  try {
    const res = await fetch('/api/window/immerse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ on: !!on }),
    });
    return res.ok;
  } catch (e) {
    return false;
  }
}
async function toggleKlineFullscreen(panelId, chartId) {
  const panel = document.getElementById(panelId);
  if (!panel) return;
  const on = !panel.classList.contains('kline-fullscreen');
  panel.classList.toggle('kline-fullscreen', on);
  setKlineFullscreenUi(panel, on);
  if (on) {
    // 优先进操作系统级霸屏，铺满并盖住任务栏；失败时退回浏览器 Fullscreen。
    const osOk = await setNativeImmersion(true);
    if (!osOk) {
      try {
        if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(() => {});
        }
      } catch (e) { /* 浏览器不支持时忽略 */ }
    }
  } else {
    await setNativeImmersion(false);
    if (document.fullscreenElement) {
      try { document.exitFullscreen().catch(() => {}); } catch (e) { }
    }
  }
  setTimeout(() => {
    const chart = getChart(chartId);
    if (chart) chart.resize();
  }, 120);
}
document.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement) return;
  const panel = document.querySelector('.kline-panel.kline-fullscreen');
  if (panel) {
    panel.classList.remove('kline-fullscreen');
    setKlineFullscreenUi(panel, false);
    const chartId = panel.querySelector('.kline-chart')?.id;
    setTimeout(() => {
      const chart = chartId ? getChart(chartId) : null;
      if (chart) chart.resize();
    }, 120);
  }
  setNativeImmersion(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const panel = document.querySelector('.kline-panel.kline-fullscreen');
  if (panel) {
    const chartId = panel.querySelector('.kline-chart')?.id;
    toggleKlineFullscreen(panel.id, chartId);
    return;
  }
  const ctx = activeKlineContext();
  if (ctx?.drawMode) cancelKlineDraw(ctx.chartId);
});
function activeKlineContext() {
  if ($('#stockModalChart')) return _klineCtx.get('stockModalChart') || null;
  if (SZJ.currentView === 'market') return _klineCtx.get('marketChart') || null;
  return null;
}
function panKline(ctx, direction) {
  if (!ctx?.chart || !ctx.rows?.length) return;
  const opt = ctx.chart.getOption();
  const dz = Array.isArray(opt.dataZoom) ? opt.dataZoom[0] : null;
  let start = Number(dz?.start);
  let end = Number(dz?.end);
  if (!Number.isFinite(start) || !Number.isFinite(end)) { start = 45; end = 100; }
  const span = Math.max(1, Math.min(99.9, end - start));
  const step = Math.min(span, 100 / Math.max(1, ctx.rows.length - 1));
  const next = clamp(start + direction * step, 0, 100 - span);
  ctx.chart.dispatchAction({ type: 'dataZoom', dataZoomIndex: 0, start: next, end: next + span });
}
function isTypingTarget(el) {
  if (!el) return false;
  const tag = String(el.tagName || '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!el.isContentEditable;
}

/* ---------------- 个股笔记 ---------------- */
function stockNotesList() {
  const list = Store.get('notes', []);
  return Array.isArray(list) ? list : [];
}
function findStockNote(code) {
  const c = String(code || '').trim();
  return stockNotesList().find(n => String(n.code || '').trim() === c) || null;
}
function openStockNote(code, name = '') {
  const c = String(code || '').trim();
  const n = findStockNote(c);
  openModal(`
    <div class="modal-head">
      <div><div class="mname">${esc(name || c)}</div><div class="mcode">${esc(c)} · 个股笔记</div></div>
      <span class="spacer"></span>
      <button class="modal-close" onclick="closeModal()">×</button>
    </div>
    <div class="modal-body">
      <div class="field"><label>这只股票的独立笔记</label><textarea id="stockNoteContent" class="stock-note-input" placeholder="记录买入逻辑、关键价位、风险点和后续计划…">${esc(n?.content || '')}</textarea></div>
      <div class="pos-form-tip">按股票代码保存；内容会同步出现在“笔记”页，不会上传服务器。</div>
      <div class="pos-form-actions">
        <button class="btn ghost" onclick="go('notes')">打开完整笔记</button>
        <button class="btn primary" onclick="saveStockNote('${esc(c)}','${esc(name || c)}')">保存笔记</button>
      </div>
    </div>`, 'stock-note-modal');
  setTimeout(() => $('#stockNoteContent')?.focus(), 40);
}
function saveStockNote(code, name = '') {
  const c = String(code || '').trim();
  const content = String($('#stockNoteContent')?.value || '').trim();
  const list = stockNotesList();
  const idx = list.findIndex(n => String(n.code || '').trim() === c);
  if (!content) {
    if (idx >= 0) {
      list.splice(idx, 1);
      Store.set('notes', list);
      closeModal();
      toast('已删除该股票的笔记', 'ok');
    } else {
      toast('请先写点内容', 'err');
    }
    return;
  }
  const old = idx >= 0 ? list[idx] : null;
  const item = {
    ...(old || {}),
    id: old?.id || ('stock_' + c),
    title: old?.title || `${name || c} · 个股笔记`,
    code: c,
    tags: old?.tags || '个股笔记',
    date: fmtDate(),
    content,
    updated: new Date().toISOString(),
  };
  if (idx >= 0) list[idx] = item; else list.unshift(item);
  Store.set('notes', list);
  closeModal();
  toast('个股笔记已保存', 'ok');
}

/* ---------------- UI ---------------- */
function toast(msg, type = '') {
  const root = $('#toastRoot');
  if (!root) return;
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .25s'; setTimeout(() => el.remove(), 260); }, 2600);
}
function loadingHtml(text = '正在加载数据…') { return `<div class="loading">${esc(text)}</div>`; }
function emptyHtml(text = '暂无数据') { return `<div class="empty">${esc(text)}</div>`; }
function errHtml(msg, view) {
  return `<div class="empty">加载失败：${esc(msg)}<br><button class="btn" onclick="go('${view}')">重新加载</button></div>`;
}
function openModal(inner, extraClass = '') {
  $('#modalRoot').innerHTML = `<div class="modal-mask" onclick="if(event.target===this)closeModal()"><div class="modal ${extraClass}">${inner}</div></div>`;
}
function closeModal() { $('#modalRoot').innerHTML = ''; }
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    const fs = document.querySelector('.kline-panel.kline-fullscreen');
    if (fs) {
      e.preventDefault();
      toggleKlineFullscreen(fs.id, fs.querySelector('.kline-chart')?.id || '');
      return;
    }
    closeModal(); hideSearch();
    return;
  }
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  if (e.altKey || e.ctrlKey || e.metaKey || isTypingTarget(e.target)) return;
  const ctx = activeKlineContext();
  if (!ctx || ctx.period === 'trend') return;
  e.preventDefault();
  panKline(ctx, e.key === 'ArrowLeft' ? -1 : 1);
});

/* ---------------- 自选 ---------------- */
function watchList() { return Store.get('watchlist', []); }
function isWatched(code) { return watchList().some(x => x.code === code); }
function watchToggle(item) {
  const list = watchList();
  const idx = list.findIndex(x => x.code === item.code);
  let added = false;
  if (idx >= 0) list.splice(idx, 1); else { list.unshift({ code: item.code, name: item.name, secid: item.secid }); added = true; }
  Store.set('watchlist', list.slice(0, 200));
  $$('[data-watch-code="' + item.code + '"]').forEach(b => {
    b.textContent = added ? '★ 已自选' : '☆ 加自选';
    b.classList.toggle('primary', added);
  });
  toast(added ? `已加入自选：${item.name}` : `已移出自选：${item.name}`, added ? 'ok' : '');
  return added;
}

/* ---------------- 搜索 ---------------- */
let _searchSeq = 0;
function hideSearch() { const p = $('#searchPop'); if (p) p.classList.remove('show'); }
function initSearch() {
  const input = $('#globalSearch');
  const pop = $('#searchPop');
  if (!input || !pop) return;
  const run = debounce(async () => {
    const kw = input.value.trim();
    if (!kw) { pop.classList.remove('show'); return; }
    const seq = ++_searchSeq;
    try {
      const rows = await API.search(kw);
      if (seq !== _searchSeq) return;
      if (!rows.length) { pop.innerHTML = '<div class="empty-mini">没有找到匹配结果</div>'; pop.classList.add('show'); return; }
      pop.innerHTML = rows.map((r, i) => {
        const secid = r.quoteId || secidOf(r.code);
        return `<div class="search-item" data-i="${i}" data-code="${esc(r.code)}" data-name="${esc(r.name)}" data-secid="${esc(secid)}" data-classify="${esc(r.classify)}">
          <strong>${esc(r.name)}</strong><span>${esc(r.typeName || r.classify || '')}</span><span class="si-code">${esc(r.code)}</span>
        </div>`;
      }).join('');
      pop.classList.add('show');
      $$('.search-item', pop).forEach(el => el.onclick = () => {
        hideSearch();
        const code = el.dataset.code, name = el.dataset.name, secid = el.dataset.secid;
        const cl = el.dataset.classify || '';
        if (cl === 'Index' || /^1\.000|^0\.399/.test(secid)) { go('market', { secid }); return; }
        if (String(code).startsWith('BK')) { go('heatmap', { board: code, name }); return; }
        openStock({ code, name, secid, price: null, chg: null });
      });
    } catch (e) {
      if (seq === _searchSeq) { pop.innerHTML = `<div class="empty-mini">搜索失败：${esc(e.message)}</div>`; pop.classList.add('show'); }
    }
  }, 280);
  input.addEventListener('input', run);
  input.addEventListener('focus', () => { if (input.value.trim()) pop.classList.add('show'); });
  document.addEventListener('click', e => { if (!e.target.closest('.search-wrap')) hideSearch(); });
}

/* ---------------- 个股详情 ---------------- */
async function openStock(q) {
  const secid = q.secid || secidOf(q.code, q.market);
  const name = q.name || ('股票 ' + q.code);
  openModal(`
    <div class="modal-head">
      <div><div class="mname">${esc(name)}</div><div class="mcode">${esc(q.code)} · ${esc(secid)}</div></div>
      <span class="mprice" id="smPrice">--</span><span class="mchg" id="smChg">--</span>
      <span class="spacer"></span>
      <button class="btn" onclick="openStockNote('${esc(q.code)}','${esc(name)}')">✎ 笔记</button>
      <button class="btn" data-watch-code="${esc(q.code)}" id="smWatch" onclick="watchToggle({code:'${esc(q.code)}',name:'${esc(name)}',secid:'${esc(secid)}'})">${isWatched(q.code) ? '★ 已自选' : '☆ 加自选'}</button>
      <button class="btn" onclick="openPositionEditor({code:'${esc(q.code)}',name:'${esc(name)}',secid:'${esc(secid)}'})">＋ 记录持仓</button>
      <button class="modal-close" onclick="closeModal()">×</button>
    </div>
    <div class="modal-body">
      <div class="modal-stats" id="smStats"><span class="dim">加载行情…</span></div>
      <div class="modal-tabs">
        <div class="seg" id="smTabs">
          <button class="active" data-t="trend">分时</button><button data-t="5d">5日</button><button data-t="day">日K</button><button data-t="week">周K</button><button data-t="month">月K</button><button data-t="quarter">季K</button><button data-t="year">年K</button>
          <select class="period-more" id="smMore" title="更多周期"><option value="">更多⌄</option><option value="60m">60分</option><option value="30m">30分</option><option value="15m">15分</option><option value="5m">5分</option><option value="1m">1分</option></select>
        </div>
        <span class="spacer"></span><span class="dim" style="font-size:10px">数据：东方财富公开接口</span>
      </div>
      <div class="kline-panel" id="stockKlinePanel">
        <div class="kline-toolbar">
          <span class="kline-status" id="stockKlineStatus">← / → 平移 · 滚轮缩放</span>
          <span class="kline-ind-tag">BOLL 20,2</span><span class="kline-ind-tag">MACD 12,26,9</span>
          <span class="spacer"></span>
          <button class="btn small ghost kline-trade-btn" onclick="toggleKlineTradeMarks('stockModalChart')">买卖点</button>
          ${klineDrawToolsHTML('stockModalChart')}
          <button class="btn small ghost kline-draw-btn" onclick="toggleKlineDraw('stockModalChart')" disabled>✎ 划线</button>
          <button class="btn small ghost kline-undo-btn" onclick="undoKlineDrawing('stockModalChart')" disabled>撤销</button>
          <button class="btn small ghost kline-clear-btn" onclick="clearKlineDrawings('stockModalChart')" disabled>清除</button>
          <button class="btn small ghost kline-fs-btn" onclick="toggleKlineFullscreen('stockKlinePanel','stockModalChart')">⛶ 霸屏</button>
        </div>
        <div class="kline-readout" id="stockKlineReadout"><span class="kl-empty">移动鼠标查看 K 线 OHLC · BOLL · MACD</span></div>
        <div class="kline-legend" aria-label="K线线条含义">
          <span class="lg" title="5 日收盘价简单移动平均，图中的黄色线"><i style="background:#f0b429"></i>MA5 · 5日均线</span>
          <span class="lg" title="10 日收盘价简单移动平均，图中的橙色线"><i style="background:#ff8a65"></i>MA10 · 10日均线</span>
          <span class="lg" title="20 日收盘价简单移动平均，图中的蓝色线"><i style="background:#4c8dff"></i>MA20 · 20日均线</span>
          <span class="lg" title="60 日收盘价简单移动平均，图中的紫色线"><i style="background:#a78bfa"></i>MA60 · 60日均线</span>
          <span class="lg" title="BOLL 上轨/下轨：20 日均线 ± 2 倍标准差，图中半透明黄色带"><i class="boll-band"></i>BOLL 上/下轨</span>
          <span class="lg" title="BOLL 中轨：20 日收盘均线，图中灰白色线"><i class="boll-mid"></i>BOLL 中轨</span>
          <span class="lg" title="MACD 的 9 日 EMA 信号线，副图中的黄色线"><i class="dea"></i>DEA · MACD信号线</span>
        </div>
        <div id="stockModalChart" class="kline-chart"></div>
      </div>
    </div>`);
  if (isWatched(q.code)) $('#smWatch')?.classList.add('primary');

  let stats = null;
  try { stats = await API.stock(secid); } catch (e) { }
  if (stats) {
    if (!$('#smPrice')) return;
    $('#smPrice').textContent = fmt(stats.price);
    $('#smPrice').className = 'mprice ' + cls(stats.chg);
    $('#smChg').textContent = `${fmtSigned(stats.chgAmt)}  ${fmtPct(stats.chg)}`;
    $('#smChg').className = 'mchg ' + cls(stats.chg);
    const items = [
      ['今开', fmt(stats.open), cls(stats.open - stats.prevClose)],
      ['最高', fmt(stats.high), cls(stats.high - stats.prevClose)],
      ['最低', fmt(stats.low), cls(stats.low - stats.prevClose)],
      ['昨收', fmt(stats.prevClose), ''],
      ['成交额', fmtAmt(stats.amount), ''],
      ['成交量', fmtVol(stats.vol), ''],
      ['换手率', fmt(stats.turnover) + '%', ''],
      ['量比', fmt(stats.volRatio), ''],
      ['振幅', fmt(stats.amp) + '%', ''],
      ['市盈率', fmt(stats.pe), ''],
      ['总市值', fmtAmt(stats.mktCap), ''],
      ['流通市值', fmtAmt(stats.floatCap), ''],
    ];
    $('#smStats').innerHTML = items.map(([l, v, c]) => `<div class="modal-stat"><label>${l}</label><b class="${c}">${v}</b></div>`).join('');
  }
  const tabs = $('#smTabs');
  if (tabs) {
    $$('button', tabs).forEach(b => b.onclick = () => {
      $$('button', tabs).forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      drawStockChart(secid, b.dataset.t);
    });
  }
  const more = $('#smMore');
  if (more) more.onchange = () => {
    if (!more.value) return;
    $$('button', tabs).forEach(x => x.classList.remove('active'));
    drawStockChart(secid, more.value);
    more.value = '';
  };
  drawStockChart(secid, 'trend');
}

async function drawStockChart(secid, type) {
  try {
    if (type === 'trend' || type === '5d') {
      const ndays = type === '5d' ? 5 : 1;
      const t = await API.trends(secid, ndays);
      if (!t.points.length) { setChart('stockModalChart', baseOption({ title: { text: `暂无${type === '5d' ? '5日' : '分时'}数据`, left: 'center', top: 'middle', textStyle: { color: '#6f7b8e', fontSize: 12 } } })); registerKlineChart('stockModalChart', { secid, period: type, rows: [], panelId: 'stockKlinePanel' }); return; }
      const pre = t.prevClose;
      const hasAvg = t.points.some(p => +p.avg > 0);
      const interval = type === '5d' ? Math.max(1, Math.floor(t.points.length / 8)) : 59;
      setChart('stockModalChart', baseOption({
        tooltip: Object.assign({}, TOOLTIP, { formatter: p => `${p[0].axisValue}<br>价格 ${fmt(p[0].data)}${p[1] ? `<br>均价 ${fmt(p[1].data)}` : ''}` }),
        grid: { left: 10, right: 12, top: 20, bottom: 24, containLabel: true },
        xAxis: { type: 'category', data: t.points.map(p => p.time), boundaryGap: false, axisLabel: { color: '#7f8b9f', fontSize: 9, interval }, axisLine: { lineStyle: { color: '#263043' } }, splitLine: { show: false } },
        yAxis: { type: 'value', scale: true, axisLabel: { color: '#7f8b9f', fontSize: 10 }, splitLine: { lineStyle: { color: '#18202d' } } },
        series: [
          { name: '价格', type: 'line', data: t.points.map(p => p.price), showSymbol: false, lineStyle: { color: '#ef4d4d', width: 1.4 }, areaStyle: { color: 'rgba(239,77,77,.08)' }, markLine: pre ? { silent: true, symbol: 'none', data: [{ yAxis: pre }], lineStyle: { color: '#4a5568', type: 'dashed' }, label: { color: '#7f8b9f', formatter: '昨收 ' + fmt(pre), fontSize: 9, position: 'insideEndTop' } } : undefined },
          ...(hasAvg ? [{ name: '均价', type: 'line', data: t.points.map(p => p.avg), showSymbol: false, lineStyle: { color: '#f0b429', width: 1, opacity: .8 } }] : []),
        ],
      }));
      registerKlineChart('stockModalChart', { secid, period: type, rows: [], baseSeries: [], panelId: 'stockKlinePanel' });
    } else {
      const rows = await klineRowsForPeriod(secid, type, klineTradeHistoryLimit(secid, 260, type), false);
      if (!rows.length) { toast('暂无K线数据', 'err'); return; }
      const pack = klineChartPack(rows, { start: rows.length < 80 ? 0 : 40, secid, period: type });
      pack.option.series = pack.baseSeries.concat(klineDrawingSeries({ secid, period: type, rows }));
      setChart('stockModalChart', pack.option);
      registerKlineChart('stockModalChart', { secid, period: type, rows, baseSeries: pack.baseSeries, ind: pack.ind, readoutId: 'stockKlineReadout', panelId: 'stockKlinePanel' });
    }
  } catch (e) { toast('图表加载失败：' + e.message, 'err'); }
}

