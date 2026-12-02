"""山楂卷终端 · 本地数据服务

只做三件事：
1. 托管前端静态文件（index.html / css / js / assets）
2. 代理东方财富、腾讯的公开行情接口，绕开浏览器 CORS 与 Referer 限制
3. 做短 TTL 缓存、单 host 限速与失败重试，降低被行情源限流的概率

启动：源码模式 `python -m server.main --host 127.0.0.1 --port 8765`；打包模式由 `desktop.py` 启动。
"""
from __future__ import annotations

import asyncio
import ctypes
import datetime as dt
import json
import logging
import os
import re
import shutil
import sqlite3
import sys
import threading
import time
from contextlib import asynccontextmanager, contextmanager
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any, Iterator
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

import httpx
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

APP_VERSION = "1.4.7"

# 必须在创建任何窗口前声明 DPI 感知，否则 150% 缩放下 GetSystemMetrics 只返回逻辑尺寸。
if os.name == "nt":
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
    except Exception:
        try:
            ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
        except Exception:
            pass


_IMMERSED_LOCK = threading.Lock()
_IMMERSED_WINDOWS: dict[int, tuple[tuple[int, int, int, int], int, int, bool]] = {}


def _win_title(hwnd: int) -> str:
    """读取 Win32 顶层窗口标题。"""
    user32 = ctypes.windll.user32
    length = int(user32.GetWindowTextLengthW(hwnd))
    buf = ctypes.create_unicode_buffer(length + 1)
    user32.GetWindowTextW(hwnd, buf, length + 1)
    return buf.value


def _find_app_window() -> int:
    """优先取前台窗口，其次取面积最大的“山楂卷”窗口。"""
    user32 = ctypes.windll.user32
    fg = int(user32.GetForegroundWindow())
    if fg and "山楂卷" in _win_title(fg):
        return fg
    candidates: list[tuple[int, int]] = []

    @ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
    def enum_proc(hwnd: int, _lparam: int) -> bool:
        hwnd = int(hwnd)
        if user32.IsWindowVisible(hwnd) and "山楂卷" in _win_title(hwnd):
            rect = ctypes.create_string_buffer(16)
            user32.GetWindowRect(hwnd, rect)
            r = ctypes.cast(rect, ctypes.POINTER(ctypes.c_long))
            candidates.append((abs(int(r[2] - r[0])) * abs(int(r[3] - r[1])), hwnd))
        return True

    user32.EnumWindows(enum_proc, 0)
    return max(candidates)[1] if candidates else 0


def _set_app_immersion(on: bool) -> tuple[bool, int]:
    """用 Win32 把 Edge 应用窗口铺满屏幕并置顶，覆盖 Windows 任务栏。

    进入时保存窗口位置和样式，退出时原样恢复；只操作标题含“山楂卷”的窗口。
    """
    if os.name != "nt":
        return False, 0
    # 尽量让 GetSystemMetrics 返回物理像素；失败时仍按系统当前 DPI 处理。
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
    except Exception:
        try:
            ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
        except Exception:
            pass
    user32 = ctypes.windll.user32
    user32.SetWindowPos.argtypes = [
        ctypes.c_void_p, ctypes.c_void_p, ctypes.c_int, ctypes.c_int,
        ctypes.c_int, ctypes.c_int, ctypes.c_uint,
    ]
    user32.SetWindowPos.restype = ctypes.c_bool
    with _IMMERSED_LOCK:
        hwnd = _find_app_window()
        if not hwnd:
            return False, 0
        if on:
            if hwnd in _IMMERSED_WINDOWS:
                return True, hwnd
            user32.ShowWindow(hwnd, 9)  # SW_RESTORE：最大化窗口不响应 SetWindowPos
            rect = ctypes.create_string_buffer(16)
            user32.GetWindowRect(hwnd, rect)
            r = ctypes.cast(rect, ctypes.POINTER(ctypes.c_long))
            saved_rect = (int(r[0]), int(r[1]), int(r[2]), int(r[3]))
            style = int(user32.GetWindowLongPtrW(hwnd, -16))
            exstyle = int(user32.GetWindowLongPtrW(hwnd, -20))
            maximized = bool(style & 0x01000000)
            _IMMERSED_WINDOWS[hwnd] = (saved_rect, style, exstyle, maximized)
            try:
                scale = float(user32.GetDpiForWindow(hwnd)) / 96.0
            except Exception:
                scale = 1.0
            # Edge --app 自绘标题栏约 25 DIP；把窗口向上移出这段，页面内容从屏幕顶端开始。
            titlebar = max(0, int(round(25 * scale)))
            # 去掉标题栏、边框和最大化标志，并改为 WS_POPUP，避免被工作区高度限制。
            borderless = (style & ~(
                0x00C00000 | 0x00040000 | 0x00080000 | 0x00020000 | 0x00010000 | 0x01000000
            )) | 0x80000000
            user32.SetWindowLongPtrW(hwnd, -16, borderless)
            user32.ShowWindow(hwnd, 9)
            width = int(user32.GetSystemMetrics(0))
            height = int(user32.GetSystemMetrics(1))
            user32.SetWindowPos(
                hwnd, ctypes.c_void_p(-1), 0, -titlebar, width, height + titlebar, 0x0020 | 0x0040
            )
            user32.SetForegroundWindow(hwnd)
            return True, hwnd

        saved = _IMMERSED_WINDOWS.pop(hwnd, None)
        if saved is None and _IMMERSED_WINDOWS:
            hwnd, saved = next(iter(_IMMERSED_WINDOWS.items()))
            _IMMERSED_WINDOWS.pop(hwnd, None)
        if saved is None:
            return True, hwnd
        left, top, right, bottom = saved[0]
        user32.SetWindowLongPtrW(hwnd, -16, saved[1])
        user32.SetWindowLongPtrW(hwnd, -20, saved[2])
        user32.SetWindowPos(hwnd, ctypes.c_void_p(-2), left, top, max(1, right - left), max(1, bottom - top), 0x0020 | 0x0040)
        user32.ShowWindow(hwnd, 3 if saved[3] else 9)  # 原来最大化就恢复最大化，否则普通窗口
        return True, hwnd


def _asset_dir() -> Path:
    """只读资源目录：源码目录，或 PyInstaller 的 _MEIPASS。"""
    if getattr(sys, "frozen", False):
        return Path(getattr(sys, "_MEIPASS", Path(sys.executable).resolve().parent))
    return Path(__file__).resolve().parent.parent


def _data_dir() -> Path:
    """可写数据目录：源码模式仍在 server/，打包后使用 %LOCALAPPDATA%。"""
    explicit = os.environ.get("SZJ_DATA_DIR")
    if explicit:
        return Path(explicit).expanduser().resolve()
    if getattr(sys, "frozen", False):
        base = os.environ.get("LOCALAPPDATA") or os.environ.get("APPDATA")
        if base:
            return (Path(base) / "山楂卷终端").resolve()
    return Path(__file__).resolve().parent


ROOT = _asset_dir()
DATA_DIR = _data_dir()
DATA_DIR.mkdir(parents=True, exist_ok=True)
LOG_DIR = DATA_DIR / "logs"
LOG_DIR.mkdir(parents=True, exist_ok=True)
BOARD_CACHE_FILE = DATA_DIR / "board_kline_cache.json"
MARKET_DB = DATA_DIR / "market_cache.db"
PID_FILE = DATA_DIR / "server.pid"
SEED_DIR = ROOT / "seed"


def _bootstrap_data() -> None:
    """首次运行时把安装包里的种子库复制到可写目录；不复制正在使用的源库。"""
    if MARKET_DB.exists() and BOARD_CACHE_FILE.exists():
        return
    candidates = [
        SEED_DIR / "market_cache.db",
        ROOT / "server" / "market_cache.db",
    ]
    for src in candidates:
        try:
            if not src.is_file() or src.resolve() == MARKET_DB.resolve():
                continue
            if not MARKET_DB.exists():
                MARKET_DB.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src, MARKET_DB)
            break
        except OSError:
            continue
    json_candidates = [
        SEED_DIR / "board_kline_cache.json",
        ROOT / "server" / "board_kline_cache.json",
    ]
    for src in json_candidates:
        try:
            if not src.is_file() or src.resolve() == BOARD_CACHE_FILE.resolve():
                continue
            if not BOARD_CACHE_FILE.exists():
                shutil.copy2(src, BOARD_CACHE_FILE)
            break
        except OSError:
            continue


def _setup_logging() -> None:
    handlers: list[logging.Handler] = []
    try:
        handlers.append(
            RotatingFileHandler(
                LOG_DIR / "server.log",
                maxBytes=5 * 1024 * 1024,
                backupCount=3,
                encoding="utf-8",
            )
        )
    except OSError:
        pass
    if sys.stderr is not None:
        handlers.append(logging.StreamHandler())
    if not handlers:
        handlers.append(logging.NullHandler())
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
        handlers=handlers,
        force=True,
    )


_bootstrap_data()
_setup_logging()
log = logging.getLogger("szj")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await _startup()
    try:
        yield
    finally:
        await _shutdown()


app = FastAPI(
    title="山楂卷终端本地数据服务",
    version=APP_VERSION,
    lifespan=lifespan,
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"^https?://(127\.0\.0\.1|localhost)(:\d+)?$",
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

ALLOWED_HOSTS = {
    "push2.eastmoney.com",
    "push2his.eastmoney.com",
    "push2delay.eastmoney.com",
    "push2ex.eastmoney.com",
    "datacenter-web.eastmoney.com",
    "np-listapi.eastmoney.com",
    "reportapi.eastmoney.com",
    "searchadapter.eastmoney.com",
    "web.ifzq.gtimg.cn",
    "qt.gtimg.cn",
    "hq.sinajs.cn",
    "vip.stock.finance.sina.com.cn",
    "proxy.finance.qq.com",
    "market.ft.tech",
}

DROP_PARAMS = {"cb", "callback", "_var", "_"}

_cache: dict[str, tuple[float, Any]] = {}
_cache_lock = asyncio.Lock()
_board_sem = asyncio.Semaphore(2)
_board_refresh_tasks: set[str] = set()
_board_refresh_jobs: set[asyncio.Task] = set()
_board_refresh_at: dict[str, float] = {}
_warm_task: asyncio.Task | None = None
_board_warm_task: asyncio.Task | None = None
WARM_BOARD_CODES = [
    "BK1201", "BK1205", "BK1207", "BK1215", "BK1216", "BK1200", "BK1206",
    "BK1211", "BK0478", "BK0486", "BK1204", "BK1283", "BK0456", "BK0438",
    "BK0427", "BK1203", "BK0433", "BK1209", "BK1210", "BK1208", "BK1212",
    "BK1202", "BK1213", "BK0728", "BK0464", "BK0436", "BK0437", "BK1214",
    "BK0479", "BK1035",
]
_host_locks: dict[str, asyncio.Semaphore] = {}
_host_fail: dict[str, tuple[int, float]] = {}
_client: httpx.AsyncClient | None = None

STARTED_AT = time.time()


def _normalize(url: str) -> str:
    p = urlparse(url)
    if p.scheme not in ("http", "https") or not p.hostname:
        raise HTTPException(400, "url 必须是 http/https 绝对地址")
    if p.hostname not in ALLOWED_HOSTS:
        raise HTTPException(400, f"不允许的域名: {p.hostname}")
    q = [(k, v) for k, v in parse_qsl(p.query, keep_blank_values=True) if k not in DROP_PARAMS]
    return urlunparse(p._replace(query=urlencode(q, doseq=True), fragment=""))


def _headers_for(host: str) -> dict[str, str]:
    if host in ("web.ifzq.gtimg.cn", "qt.gtimg.cn", "hq.sinajs.cn", "proxy.finance.qq.com"):
        referer = "https://gu.qq.com/"
    elif host == "vip.stock.finance.sina.com.cn":
        referer = "https://finance.sina.com.cn/"
    elif host == "reportapi.eastmoney.com":
        referer = "https://data.eastmoney.com/report/"
    elif host == "np-listapi.eastmoney.com":
        referer = "https://kuaixun.eastmoney.com/"
    else:
        referer = "https://quote.eastmoney.com/"
    return {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Referer": referer,
        "Accept": "application/json, text/plain, */*",
        "Accept-Language": "zh-CN,zh;q=0.9",
    }


def _parse_payload(text: str) -> Any:
    s = (text or "").strip().lstrip("\ufeff").strip()
    if not s:
        raise ValueError("空响应")
    if s.startswith("{") or s.startswith("["):
        return json.loads(s)
    # cb({...});  / cbT({...});
    m = re.match(r"^[A-Za-z_$][\w$\.]*\s*\(", s)
    if m:
        inner = s[m.end():].strip()
        if inner.endswith(");"):
            inner = inner[:-2]
        elif inner.endswith(")"):
            inner = inner[:-1]
        return json.loads(inner)
    # var_name={...};  / kline_dayqfq={...};
    m = re.match(r"^[A-Za-z_$][\w$]*\s*=\s*", s)
    if m:
        return json.loads(s[m.end():].strip().rstrip(";"))
    raise ValueError("响应不是 JSON/JSONP")


def _ttl_for(url: str) -> int:
    p = urlparse(url)
    path = p.path
    if "kline" in path:
        return 300
    if "trends2" in path:
        return 30
    if "getTopicZTPool" in path or "getTopicDTPool" in path:
        return 60
    if "RPT_DAILYBILLBOARD" in p.query or "datacenter-web" in (p.hostname or ""):
        return 120
    if "report/list" in path:
        return 600
    if "getFastNewsList" in path:
        return 30
    if "suggest/get" in path:
        return 60
    if "stock/get" in path:
        return 10
    if "ulist" in path:
        return 10
    if "clist" in path:
        q = dict(parse_qsl(p.query))
        return 120 if q.get("pz") == "100" else 10
    return 30


def _host_limit(host: str) -> asyncio.Semaphore:
    # 新浪全市场快照是 57 个短请求，允许 6 并发；东财仍保守 3 并发；板块日线网关允许 4 并发。
    limit = 6 if host == "vip.stock.finance.sina.com.cn" else (2 if host == "market.ft.tech" else 3)
    lock = _host_locks.get(host)
    if lock is None:
        lock = asyncio.Semaphore(limit)
        _host_locks[host] = lock
    return lock


def _circuit_open(host: str) -> bool:
    fails, until = _host_fail.get(host, (0, 0.0))
    return fails >= 3 and time.time() < until


def _mark_fail(host: str) -> None:
    fails, until = _host_fail.get(host, (0, 0.0))
    fails += 1
    if fails >= 3:
        until = time.time() + 90
        log.warning("熔断 host=%s fails=%s", host, fails)
    _host_fail[host] = (fails, until)


def _mark_ok(host: str) -> None:
    _host_fail.pop(host, None)


async def _fetch_one(url: str, timeout: float | None = None) -> tuple[Any, str]:
    assert _client is not None
    host = urlparse(url).hostname or ""
    lock = _host_limit(host)
    async with lock:
        r = await _client.get(url, headers=_headers_for(host), timeout=timeout)
        r.raise_for_status()
        return _parse_payload(r.text), str(r.url)


async def _fetch_fast(url: str, timeout: float = 2.5, retries: int = 0) -> Any:
    """关键报价走快速通道：短超时、最多一次重试、连续失败熔断。"""
    host = urlparse(url).hostname or ""
    if _circuit_open(host):
        raise RuntimeError(f"{host} 连续失败，已熔断")
    last_err: Exception | None = None
    for attempt in range(retries + 1):
        try:
            data, _ = await _fetch_one(url, timeout=timeout)
            _mark_ok(host)
            return data
        except Exception as e:  # noqa: BLE001
            last_err = e
            _mark_fail(host)
            if attempt < retries:
                await asyncio.sleep(0.2)
    raise last_err or RuntimeError("未知抓取错误")


async def _fetch_text_fast(url: str, timeout: float = 2.5) -> str:
    """腾讯 qt.gtimg.cn 返回 GBK 文本，不是 JSON。"""
    assert _client is not None
    host = urlparse(url).hostname or ""
    if _circuit_open(host):
        raise RuntimeError(f"{host} 连续失败，已熔断")
    try:
        async with _host_limit(host):
            r = await _client.get(url, headers=_headers_for(host), timeout=timeout)
            r.raise_for_status()
            _mark_ok(host)
            return r.content.decode("gbk", errors="ignore")
    except Exception:  # noqa: BLE001
        _mark_fail(host)
        raise


async def _fetch(url: str) -> tuple[Any, str]:
    candidates = [url]
    host = urlparse(url).hostname or ""
    if host == "push2.eastmoney.com":
        candidates.append(url.replace("push2.eastmoney.com", "push2delay.eastmoney.com"))
    elif host == "push2his.eastmoney.com":
        candidates.append(url.replace("push2his.eastmoney.com", "push2delay.eastmoney.com"))

    last_err: Exception | None = None
    for cand in candidates:
        for attempt in range(2):
            try:
                return await _fetch_one(cand)
            except Exception as e:  # noqa: BLE001
                last_err = e
                log.warning("fetch失败 host=%s attempt=%s err=%s", cand, attempt + 1, e)
                await asyncio.sleep(0.35 * (attempt + 1))
    raise last_err or RuntimeError("未知抓取错误")


def _f(v: Any) -> float | None:
    try:
        if v is None or v == "" or v == "-":
            return None
        return float(v)
    except (TypeError, ValueError):
        return None


def _sina_row(it: dict[str, Any]) -> dict[str, Any]:
    sym = str(it.get("symbol") or "")
    code = str(it.get("code") or "")
    return {
        "f2": _f(it.get("trade")),
        "f3": _f(it.get("changepercent")),
        "f4": _f(it.get("pricechange")),
        "f5": _f(it.get("volume")),
        "f6": _f(it.get("amount")),
        "f8": _f(it.get("turnoverratio")),
        "f9": _f(it.get("per")),
        "f12": code,
        "f13": 1 if sym.startswith("sh") else 0,
        "f14": it.get("name"),
        "f20": (lambda x: x * 10000 if x is not None else None)(_f(it.get("mktcap"))),
        "f21": (lambda x: x * 10000 if x is not None else None)(_f(it.get("nmc"))),
        "f62": None,
        "f100": None,
    }


def _sina_payload(items: list[dict[str, Any]]) -> dict[str, Any]:
    return {"data": {"total": len(items), "diff": [_sina_row(x) for x in items] }}


def _tx_board_payload(items: list[dict[str, Any]], kind: str, sort: str) -> dict[str, Any]:
    key = {
        "f3": lambda x: _f(x.get("zdf")) if _f(x.get("zdf")) is not None else -999,
        "f62": lambda x: _f(x.get("zljlr")) if _f(x.get("zljlr")) is not None else -999,
        "f6": lambda x: _f(x.get("turnover")) if _f(x.get("turnover")) is not None else -999,
    }.get(sort, lambda x: _f(x.get("zdf")) if _f(x.get("zdf")) is not None else -999)
    items = sorted(items, key=key, reverse=True)
    diff = []
    for it in items:
        up = down = 0
        zgb = str(it.get("zgb") or "")
        if "/" in zgb:
            a, b = zgb.split("/", 1)
            up, down = int(_f(a) or 0), int(_f(b) or 0)
        lzg = it.get("lzg") or {}
        diff.append({
            "f2": _f(it.get("zxj")),
            "f3": _f(it.get("zdf")),
            "f4": _f(it.get("zd")),
            "f6": (lambda x: x * 10000 if x is not None else None)(_f(it.get("turnover"))),
            "f8": _f(it.get("hsl")),
            "f12": it.get("code"),
            "f13": 90,
            "f14": it.get("name"),
            "f20": (lambda x: x * 10000 * 10000 if x is not None else None)(_f(it.get("zsz"))),
            "f21": (lambda x: x * 10000 * 10000 if x is not None else None)(_f(it.get("ltsz"))),
            "f62": (lambda x: x * 10000 if x is not None else None)(_f(it.get("zljlr"))),
            "f100": "二级行业" if kind == "industry2" else ("行业板块" if kind == "industry" else "概念板块"),
            "f104": up,
            "f105": down,
            "f106": 0,
            "f128": lzg.get("name"),
            "f140": lzg.get("code"),
        })
    return {"data": {"total": len(diff), "diff": diff}}


A_FS = "m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23"
QUOTE_FIELDS = (
    "f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f12,f13,f14,f15,f16,f17,f18,"
    "f20,f21,f62,f100,f104,f105,f106,f128,f140,f184"
)
INDEX_SECIDS = [
    "1.000001", "0.399001", "0.399006", "1.000688", "1.000985",
    "1.000300", "1.000016", "1.000905", "1.000852", "0.899050",
]


def _tencent_symbol(secid: str) -> str | None:
    parts = str(secid or "").split(".")
    if len(parts) != 2:
        return None
    market, code = parts
    # 东财国际现货：122.XAU（伦敦金/现货黄金）。腾讯外盘代码是 hf_XAU，
    # 不支持 sh/sz/bj 前缀，单独映射，否则自选批量报价会整行丢失。
    if code.upper() == "XAU" and market in ("122", "0", ""):
        return "hf_XAU"
    if market == "1":
        return "sh" + code
    if market == "0":
        if re.match(r"^(399|000|001|002|003|300|301)", code):
            return "sz" + code
        return "bj" + code
    return None


def _quote_from_f(o: Any) -> dict[str, Any] | None:
    """把东财/新浪/腾讯板块的 f 字段统一成前端 mapQuote 的结构。"""
    if not isinstance(o, dict) or not o.get("f12"):
        return None
    code = str(o.get("f12"))
    market = o.get("f13")
    if market in (None, "", "-"):
        market = 1 if code.startswith(("6", "9")) else 0
    try:
        market_i = int(market)
    except (TypeError, ValueError):
        market_i = 0
    return {
        "code": code,
        "name": o.get("f14"),
        "market": market_i,
        "price": _f(o.get("f2")),
        "chg": _f(o.get("f3")),
        "chgAmt": _f(o.get("f4")),
        "vol": _f(o.get("f5")),
        "amount": _f(o.get("f6")),
        "amp": _f(o.get("f7")),
        "turnover": _f(o.get("f8")),
        "pe": _f(o.get("f9")),
        "volRatio": _f(o.get("f10")),
        "high": _f(o.get("f15")),
        "low": _f(o.get("f16")),
        "open": _f(o.get("f17")),
        "prevClose": _f(o.get("f18")),
        "mktCap": _f(o.get("f20")),
        "floatCap": _f(o.get("f21")),
        "mainIn": _f(o.get("f62")),
        "mainPct": _f(o.get("f184")),
        "upCount": _f(o.get("f104")),
        "downCount": _f(o.get("f105")),
        "flatCount": _f(o.get("f106")),
        "leadStock": o.get("f128"),
        "leadCode": o.get("f140"),
        "industry": o.get("f100"),
        "secid": f"{market_i}.{code}",
    }


def _quote_from_tencent(sym: str, payload: str) -> dict[str, Any] | None:
    a = str(payload or "").split("~")
    if len(a) < 40 or not a[1]:
        return None
    market = 1 if sym.startswith("sh") else 0
    code = a[2] or sym[2:]
    amount = _f(a[37])
    return {
        "code": code,
        "name": a[1],
        "market": market,
        "price": _f(a[3]),
        "chg": _f(a[32]),
        "chgAmt": _f(a[31]),
        "vol": _f(a[6]),
        "amount": amount * 10000 if amount is not None else None,
        "amp": None,
        "turnover": _f(a[38]),
        "pe": _f(a[39]),
        "volRatio": None,
        "high": _f(a[33]),
        "low": _f(a[34]),
        "open": _f(a[5]),
        "prevClose": _f(a[4]),
        "mktCap": None,
        "floatCap": None,
        "mainIn": None,
        "mainPct": None,
        "upCount": None,
        "downCount": None,
        "flatCount": None,
        "leadStock": None,
        "leadCode": None,
        "industry": None,
        # 腾讯快照第 30 字段是行情时间（YYYYMMDDHHMMSS），用于判断当日盈亏是否属于今天
        "quoteDate": a[30][:8] if len(a) > 30 and a[30][:8].isdigit() else None,
        "secid": f"{market}.{code}",
    }


def _quote_from_tencent_hf(sym: str, payload: str) -> dict[str, Any] | None:
    """腾讯外盘 hf_ 行情（伦敦金 hf_XAU），字段是逗号分隔而非 A 股 ~ 分隔。"""
    a = str(payload or "").split(",")
    if len(a) < 14 or not a[0]:
        return None
    price = _f(a[0])
    prev_close = _f(a[7])
    chg_pct = _f(a[1])
    chg_amt = None
    if price is not None and prev_close is not None:
        chg_amt = round(price - prev_close, 2)
    return {
        "code": "XAU",
        "name": a[13] or "伦敦金",
        "market": 122,
        "price": price,
        "chg": chg_pct,
        "chgAmt": chg_amt,
        "vol": 0,
        "amount": None,
        "amp": None,
        "turnover": None,
        "pe": None,
        "volRatio": None,
        "high": _f(a[4]),
        "low": _f(a[5]),
        "open": _f(a[8]),
        "prevClose": prev_close,
        "mktCap": None,
        "floatCap": None,
        "mainIn": None,
        "mainPct": None,
        "upCount": None,
        "downCount": None,
        "flatCount": None,
        "leadStock": None,
        "leadCode": None,
        "industry": None,
        "quoteDate": str(a[12]).replace("-", "") if len(a) > 12 else None,
        "secid": "122.XAU",
    }


async def _eastmoney_quote_by_secid(secid: str) -> dict[str, Any] | None:
    """腾讯批量不认识的国际现货（如 123.HLAU 港伦敦金）走东财单票快照。"""
    fields = "f43,f44,f45,f46,f47,f48,f57,f58,f60,f169,f170,f168,f162,f167,f116,f117,f184,f100"
    url = (
        "https://push2.eastmoney.com/api/qt/stock/get"
        f"?secid={secid}&fltt=2&invt=2&fields={fields}"
    )
    try:
        payload = await _fetch_fast(url, timeout=4.0, retries=1)
    except Exception:  # noqa: BLE001
        return None
    d = (payload or {}).get("data") or {}
    if not d or not d.get("f57"):
        return None
    try:
        market = int(str(secid).split(".")[0])
    except (TypeError, ValueError):
        market = 0
    return {
        "code": d.get("f57"),
        "name": d.get("f58"),
        "market": market,
        "price": _f(d.get("f43")),
        "chg": _f(d.get("f170")),
        "chgAmt": _f(d.get("f169")),
        "vol": _f(d.get("f47")),
        "amount": _f(d.get("f48")),
        "amp": None,
        "turnover": _f(d.get("f168")),
        "pe": _f(d.get("f162")),
        "volRatio": None,
        "high": _f(d.get("f44")),
        "low": _f(d.get("f45")),
        "open": _f(d.get("f46")),
        "prevClose": _f(d.get("f60")),
        "mktCap": _f(d.get("f116")),
        "floatCap": _f(d.get("f117")),
        "mainIn": None,
        "mainPct": _f(d.get("f184")),
        "upCount": None,
        "downCount": None,
        "flatCount": None,
        "leadStock": None,
        "leadCode": None,
        "industry": d.get("f100") or None,
        "quoteDate": None,
        "secid": secid,
    }


async def _tencent_batch(secids: list[str], timeout: float = 2.5) -> list[dict[str, Any]]:
    requested = [str(s or "").strip() for s in secids if str(s or "").strip()]
    syms = [_tencent_symbol(s) for s in requested]
    syms = [s for s in syms if s]
    out: list[dict[str, Any]] = []
    # qt.gtimg.cn 单 URL 不宜过长，60 个一批足够覆盖指数和自选。
    for i in range(0, len(syms), 60):
        chunk = syms[i:i + 60]
        text = await _fetch_text_fast(
            "https://qt.gtimg.cn/q=" + ",".join(chunk),
            timeout=timeout,
        )
        for line in text.split(";"):
            mhf = re.search(r'v_(hf_[A-Za-z0-9_]+)="([^"]*)"', line.strip(), re.I)
            if mhf:
                if mhf.group(1).lower() == "hf_xau":
                    q = _quote_from_tencent_hf(mhf.group(1).lower(), mhf.group(2))
                    if q:
                        out.append(q)
                continue
            m = re.search(r'v_([a-z]{2}\d{6})="([^"]*)"', line.strip(), re.I)
            if not m:
                continue
            q = _quote_from_tencent(m.group(1).lower(), m.group(2))
            if q:
                out.append(q)
    # 腾讯不覆盖的国际现货（如 123.HLAU）补东财单票；失败时前端仍保留占位行。
    seen = {str(q.get("secid") or "") for q in out}
    for secid in requested:
        if not secid.startswith(("122.", "123.")) or secid in seen:
            continue
        q = await _eastmoney_quote_by_secid(secid)
        if q:
            out.append(q)
    return out


async def _sina_rank_list(sort: str, asc: int, num: int) -> list[dict[str, Any]]:
    url = (
        "https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/"
        f"Market_Center.getHQNodeData?page=1&num={max(1, min(num, 99))}"
        f"&sort={sort}&asc={1 if asc else 0}&node=hs_a&symbol=&_s_r_a=page"
    )
    data = await _fetch_fast(url, timeout=3.0)
    rows = data if isinstance(data, list) else []
    out = []
    for x in rows:
        q = _quote_from_f(_sina_row(x))
        if q:
            out.append(q)
    return out


async def _tx_board_list(kind: str, count: int, sort: str) -> list[dict[str, Any]]:
    board_type = {"industry": "hy", "industry2": "hy2", "concept": "gn", "region": "dy"}.get(kind, "hy")
    url = (
        "https://proxy.finance.qq.com/cgi/cgi-bin/rank/pt/getRank"
        f"?board_type={board_type}&sort_type=turnover&direct=down&offset=0&count={max(1, min(count, 200))}"
    )
    data = await _fetch_fast(url, timeout=2.5)
    raw = (data.get("data") or {}).get("rank_list") or []
    payload = _tx_board_payload(raw, kind, sort)
    out = []
    for x in payload.get("data", {}).get("diff", []):
        q = _quote_from_f(x)
        if q:
            out.append(q)
    return out


async def _east_rank_list(fid: str, pz: int) -> list[dict[str, Any]]:
    url = (
        "https://push2.eastmoney.com/api/qt/clist/get?"
        f"pn=1&pz={max(1, min(pz, 100))}&po=1&np=1&fltt=2&invt=2&fid={fid}"
        f"&fs={A_FS}&fields={QUOTE_FIELDS}"
    )
    data = await _fetch_fast(url, timeout=2.5)
    rows = (data.get("data") or {}).get("diff") or []
    out = []
    for x in rows:
        q = _quote_from_f(x)
        if q:
            out.append(q)
    return out


async def _zt_data(date: str) -> dict[str, Any]:
    day = str(date or "").replace("-", "")
    url = (
        "https://push2ex.eastmoney.com/getTopicZTPool?"
        "ut=7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt&Pageindex=0"
        f"&pagesize=300&sort=fbt:asc&date={day}"
    )
    data = await _fetch_fast(url, timeout=3.0)
    d = data.get("data") or {}
    return {"count": d.get("tc") or len(d.get("pool") or []), "list": d.get("pool") or []}


async def _dt_data(date: str) -> dict[str, Any]:
    day = str(date or "").replace("-", "")
    url = (
        "https://push2ex.eastmoney.com/getTopicDTPool?"
        "ut=7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt&Pageindex=0"
        f"&pagesize=100&sort=fund:asc&date={day}"
    )
    data = await _fetch_fast(url, timeout=3.0)
    d = data.get("data") or {}
    return {"count": d.get("tc") or len(d.get("pool") or []), "list": d.get("pool") or []}


async def _funds_list(pz: int = 8) -> tuple[list[dict[str, Any]], str]:
    try:
        rows = await _east_rank_list("f62", pz)
        if rows:
            return rows, "stock"
    except Exception:  # noqa: BLE001
        pass
    rows = await _tx_board_list("industry", pz, "f62")
    return rows, "industry"


def _trade_date() -> str:
    """与服务端无关的简单交易日：盘前回退一天，周末回退。"""
    from datetime import datetime, timedelta
    d = datetime.now()
    if d.hour * 60 + d.minute < 9 * 60 + 30:
        d -= timedelta(days=1)
    while d.weekday() >= 5:
        d -= timedelta(days=1)
    return d.strftime("%Y-%m-%d")


def _safe_result(value: Any, default: Any) -> Any:
    return default if isinstance(value, Exception) else value


_home_snap: dict[str, Any] = {"ts": 0.0, "data": None, "task": None}
_home_snap_lock = asyncio.Lock()
_market_snap: dict[str, Any] = {"ts": 0.0, "data": None, "task": None}
_market_snap_lock = asyncio.Lock()


async def _build_home_snapshot() -> dict[str, Any]:
    date = _trade_date()
    results = await asyncio.gather(
        _tencent_batch(INDEX_SECIDS),
        _sina_rank_list("changepercent", 0, 10),
        _sina_rank_list("changepercent", 1, 10),
        _tx_board_list("industry", 12, "f3"),
        _funds_list(8),
        _zt_data(date),
        _dt_data(date),
        return_exceptions=True,
    )
    indices = _safe_result(results[0], [])
    gainers = _safe_result(results[1], [])
    losers = _safe_result(results[2], [])
    sectors = _safe_result(results[3], [])
    funds_res = _safe_result(results[4], ([], "stock"))
    funds, fund_source = funds_res if isinstance(funds_res, tuple) else ([], "stock")
    zt = _safe_result(results[5], {"count": None, "list": []})
    dt = _safe_result(results[6], {"count": None, "list": []})
    return {
        "ts": int(time.time()),
        "indices": indices,
        "gainers": gainers,
        "losers": losers,
        "sectors": sectors,
        "funds": funds,
        "fundSource": fund_source,
        "zt": zt,
        "dt": dt,
        "source": "tencent+sina+tx",
    }


async def _refresh_home_snapshot() -> dict[str, Any]:
    async with _home_snap_lock:
        data = await _build_home_snapshot()
        _home_snap["ts"] = time.time()
        _home_snap["data"] = data
        return data


async def _home_snapshot() -> dict[str, Any]:
    now = time.time()
    data = _home_snap.get("data")
    age = now - float(_home_snap.get("ts") or 0)
    if data and age < 5:
        return data
    if data and age < 90:
        task = _home_snap.get("task")
        if task is None or task.done():
            _home_snap["task"] = asyncio.create_task(_refresh_home_snapshot())
        return data
    return await _refresh_home_snapshot()


async def _build_market_snapshot() -> dict[str, Any]:
    date = _trade_date()
    results = await asyncio.gather(
        _tencent_batch(INDEX_SECIDS),
        _breadth_data(),
        _zt_data(date),
        _dt_data(date),
        return_exceptions=True,
    )
    return {
        "ts": int(time.time()),
        "indices": _safe_result(results[0], []),
        "breadth": _safe_result(results[1], None),
        "zt": _safe_result(results[2], {"count": None}),
        "dt": _safe_result(results[3], {"count": None}),
    }


async def _refresh_market_snapshot() -> dict[str, Any]:
    async with _market_snap_lock:
        data = await _build_market_snapshot()
        _market_snap["ts"] = time.time()
        _market_snap["data"] = data
        return data


async def _market_snapshot() -> dict[str, Any]:
    now = time.time()
    data = _market_snap.get("data")
    age = now - float(_market_snap.get("ts") or 0)
    if data and age < 5:
        return data
    if data and age < 90:
        task = _market_snap.get("task")
        if task is None or task.done():
            _market_snap["task"] = asyncio.create_task(_refresh_market_snapshot())
        return data
    return await _refresh_market_snapshot()


async def _warm_caches() -> None:
    """启动后预热新浪全市场快照，首页/筛选器首屏不再等 8 秒。"""
    global _board_warm_task
    try:
        await _get_sina_all()
        await _breadth_data()
        await _home_snapshot()
        await _market_snapshot()
        log.info("缓存预热完成")
        _board_warm_task = asyncio.create_task(_warm_board_klines())
    except Exception as e:  # noqa: BLE001
        log.warning("缓存预热失败: %s", e)


async def _warm_board_klines() -> None:
    """后台预热轮动页 30 个板块日线；数据写入 SQLite，重启后直接读库。"""
    try:
        await asyncio.gather(*(_board_kline_one(c, 80) for c in WARM_BOARD_CODES))
        log.info("板块日线预热完成（SQLite）")
    except Exception as e:  # noqa: BLE001
        log.warning("板块日线预热失败: %s", e)


async def _breadth_data() -> dict[str, Any]:
    key = "breadth"
    now = time.time()
    async with _cache_lock:
        hit = _cache.get(key)
        if hit and now - hit[0] < 60:
            return hit[1]
    payload = await _get_sina_all()
    diff = (payload.get("data") or {}).get("diff") or []
    diff = [x for x in diff if not str(x.get("f12") or "").startswith(("920", "8", "4"))]
    up = sum(1 for x in diff if (_f(x.get("f3")) or 0) > 0)
    down = sum(1 for x in diff if (_f(x.get("f3")) or 0) < 0)
    flat = sum(1 for x in diff if (_f(x.get("f3")) or 0) == 0)
    amount = sum((_f(x.get("f6")) or 0) for x in diff)
    data = {"up": up, "down": down, "flat": flat, "total": len(diff), "amount": amount}
    async with _cache_lock:
        _cache[key] = (time.time(), data)
    return data


async def _serve_cached(key: str, url: str, ttl: int, transform=None) -> JSONResponse:
    now = time.time()
    async with _cache_lock:
        hit = _cache.get(key)
        if hit and now - hit[0] < ttl:
            return JSONResponse(hit[1], headers={"X-SZJ-Cache": "HIT"})
    try:
        data, _ = await _fetch(url)
        if transform:
            data = transform(data)
        async with _cache_lock:
            _cache[key] = (time.time(), data)
            if len(_cache) > 600:
                oldest = sorted(_cache.items(), key=lambda kv: kv[1][0])[:120]
                for k, _ in oldest:
                    _cache.pop(k, None)
        return JSONResponse(data, headers={"X-SZJ-Cache": "MISS"})
    except Exception as e:  # noqa: BLE001
        async with _cache_lock:
            stale = _cache.get(key)
        if stale and time.time() - stale[0] <= 900:
            return JSONResponse(stale[1], headers={"X-SZJ-Cache": "STALE"})
        raise HTTPException(502, f"备用行情源请求失败: {type(e).__name__}: {e}") from e



async def _startup() -> None:
    global _client, _warm_task
    _client = httpx.AsyncClient(
        timeout=httpx.Timeout(6.0, connect=3.0, read=6.0, write=3.0, pool=3.0),
        follow_redirects=True,
        limits=httpx.Limits(max_connections=20, max_keepalive_connections=10),
    )
    _db_init()
    _db_seed_from_json()
    try:
        PID_FILE.write_text(str(os.getpid()), encoding="utf-8")
    except OSError as e:
        log.warning("写 pid 文件失败: %s", e)
    log.info("本地数据服务启动 data_dir=%s", DATA_DIR)
    _warm_task = asyncio.create_task(_warm_caches())


async def _shutdown() -> None:
    global _client
    tasks: list[asyncio.Task] = []
    for task in (_warm_task, _board_warm_task, *_board_refresh_jobs):
        if task is not None and not task.done():
            task.cancel()
            tasks.append(task)
    for key in ("_home_snap", "_market_snap"):
        snap = globals().get(key)
        if isinstance(snap, dict):
            task = snap.get("task")
            if isinstance(task, asyncio.Task) and not task.done():
                task.cancel()
                tasks.append(task)
    if tasks:
        await asyncio.gather(*tasks, return_exceptions=True)
    if _client is not None:
        await _client.aclose()
        _client = None
    try:
        await asyncio.to_thread(_db_checkpoint)
    except Exception as e:  # noqa: BLE001
        log.warning("SQLite checkpoint 失败: %s", e)
    try:
        if PID_FILE.exists() and PID_FILE.read_text(encoding="utf-8").strip() == str(os.getpid()):
            PID_FILE.unlink()
    except OSError:
        pass
    log.info("本地数据服务已停止")


@app.get("/api/health")
async def health() -> dict[str, Any]:
    return {
        "ok": True,
        "service": "山楂卷终端本地数据服务",
        "version": app.version,
        "uptime": round(time.time() - STARTED_AT, 1),
        "cache": len(_cache),
    }


@app.post("/api/window/immerse")
async def window_immerse(payload: dict[str, Any]) -> dict[str, Any]:
    """进入/退出操作系统级霸屏；只对标题含“山楂卷”的窗口生效。"""
    on = bool(payload.get("on", True))
    try:
        ok, hwnd = await asyncio.to_thread(_set_app_immersion, on)
    except Exception as exc:
        log.warning("窗口霸屏失败: %s", exc)
        raise HTTPException(500, f"窗口霸屏失败: {exc}") from exc
    if not ok:
        raise HTTPException(404, "未找到山楂卷窗口")
    screen = [int(ctypes.windll.user32.GetSystemMetrics(0)), int(ctypes.windll.user32.GetSystemMetrics(1))] if os.name == "nt" else [0, 0]
    return {"ok": True, "on": on, "hwnd": hwnd, "screen": screen}


@app.post("/api/app/quit")
async def app_quit() -> dict[str, Any]:
    """桌面模式下的退出入口；普通 uvicorn 模式没有回调。"""
    callback = getattr(app.state, "quit_callback", None)
    if callback is None:
        raise HTTPException(404, "当前不是桌面模式")
    callback()
    return {"ok": True, "message": "正在退出"}


@app.get("/api/proxy")
async def proxy(url: str = Query(..., min_length=8)) -> JSONResponse:
    normalized = _normalize(url)
    now = time.time()
    ttl = _ttl_for(normalized)
    async with _cache_lock:
        hit = _cache.get(normalized)
        if hit and now - hit[0] < ttl:
            return JSONResponse(hit[1], headers={"X-SZJ-Cache": "HIT", "X-SZJ-TTL": str(ttl)})
    try:
        data, final_url = await _fetch(normalized)
    except HTTPException:
        raise
    except Exception as e:  # noqa: BLE001
        async with _cache_lock:
            stale = _cache.get(normalized)
        if stale:
            age = int(time.time() - stale[0])
            if age <= 900:
                log.warning("返回缓存数据 url=%s age=%ss err=%s", normalized, age, e)
                return JSONResponse(
                    stale[1],
                    headers={"X-SZJ-Cache": "STALE", "X-SZJ-Age": str(age), "X-SZJ-TTL": str(ttl)},
                )
        log.error("proxy失败 url=%s err=%s", normalized, e)
        raise HTTPException(502, f"行情源请求失败: {type(e).__name__}: {e}") from e
    async with _cache_lock:
        _cache[normalized] = (time.time(), data)
        if len(_cache) > 600:
            oldest = sorted(_cache.items(), key=lambda kv: kv[1][0])[:120]
            for k, _ in oldest:
                _cache.pop(k, None)
    return JSONResponse(data, headers={"X-SZJ-Cache": "MISS", "X-SZJ-TTL": str(ttl), "X-SZJ-Source": final_url})


@app.get("/api/sina/rank")
async def sina_rank(
    sort: str = "changepercent",
    asc: int = 0,
    page: int = 1,
    num: int = 20,
) -> JSONResponse:
    """新浪全市场榜单兜底：涨幅/跌幅/成交额/换手。"""
    sort = sort if sort in {"changepercent", "amount", "turnoverratio", "volume"} else "changepercent"
    asc = 1 if int(asc) else 0
    page = max(1, min(int(page), 80))
    num = max(1, min(int(num), 99))
    url = (
        "https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/"
        f"Market_Center.getHQNodeData?page={page}&num={num}&sort={sort}&asc={asc}"
        "&node=hs_a&symbol=&_s_r_a=page"
    )
    key = f"sina:rank:{sort}:{asc}:{page}:{num}"
    return await _serve_cached(
        key, url, 15,
        lambda d: _sina_payload(d if isinstance(d, list) else []),
    )


async def _get_sina_all() -> dict[str, Any]:
    """新浪全市场快照（约 57 页 × 99 条），带 180 秒缓存。"""
    key = "sina:all"
    now = time.time()
    async with _cache_lock:
        hit = _cache.get(key)
        if hit and now - hit[0] < 180:
            return hit[1]
    base = (
        "https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/"
        "Market_Center.getHQNodeData?page={p}&num=99&sort=changepercent&asc=0"
        "&node=hs_a&symbol=&_s_r_a=page"
    )
    urls = [base.format(p=p) for p in range(1, 58)]
    results = await asyncio.gather(
        *[_fetch_one(u) for u in urls], return_exceptions=True
    )
    items: list[dict[str, Any]] = []
    for res in results:
        if isinstance(res, Exception):
            continue
        data, _ = res
        if isinstance(data, list):
            items.extend(data)
    if len(items) < 100:
        raise HTTPException(502, "新浪全市场快照为空或页数不足")
    payload = _sina_payload(items)
    async with _cache_lock:
        _cache[key] = (time.time(), payload)
    return payload


@app.get("/api/sina/all")
async def sina_all() -> JSONResponse:
    """新浪全市场快照兜底，给筛选器用。"""
    payload = await _get_sina_all()
    return JSONResponse(payload)


@app.get("/api/breadth")
async def breadth() -> JSONResponse:
    """用新浪全市场快照补涨跌家数，东财 ulist 缺 f104/f105 时用。"""
    return JSONResponse(await _breadth_data())


@app.get("/api/tx/board")
async def tx_board(
    kind: str = "industry",
    count: int = 100,
    sort: str = "f3",
) -> JSONResponse:
    """腾讯板块榜单兜底：行业/概念，含涨跌幅、成交额、主力净流入。"""
    board_type = {"industry": "hy", "industry2": "hy2", "concept": "gn", "region": "dy"}.get(kind, "hy")
    count = max(1, min(int(count), 200))
    sort = sort if sort in {"f3", "f62", "f6"} else "f3"
    url = (
        "https://proxy.finance.qq.com/cgi/cgi-bin/rank/pt/getRank"
        f"?board_type={board_type}&sort_type=turnover&direct=down&offset=0&count={count}"
    )
    key = f"tx:board:{board_type}:{count}:{sort}"
    return await _serve_cached(
        key, url, 60,
        lambda d: _tx_board_payload(
            (d.get("data") or {}).get("rank_list") or [], kind, sort
        ),
    )


@app.get("/api/quote/batch")
async def quote_batch(secids: str = Query(..., min_length=3)) -> JSONResponse:
    """腾讯批量快照，10 个指数或 50 只自选只发 1 个上游请求。"""
    codes = [x.strip() for x in secids.split(",") if x.strip()]
    if not codes:
        raise HTTPException(400, "secids 不能为空")
    if len(codes) > 120:
        raise HTTPException(400, "一次最多 120 个代码")
    key = "batch:" + ",".join(codes)
    now = time.time()
    async with _cache_lock:
        hit = _cache.get(key)
        if hit and now - hit[0] < 2:
            return JSONResponse({"data": hit[1], "source": "tencent", "cache": "HIT"})
    rows = await _tencent_batch(codes)
    if not rows:
        raise HTTPException(502, "腾讯批量报价为空")
    async with _cache_lock:
        _cache[key] = (time.time(), rows)
    return JSONResponse({"data": rows, "source": "tencent", "cache": "MISS", "ts": int(time.time())})


@contextmanager
def _db_connect() -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(MARKET_DB, timeout=15)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA synchronous=NORMAL")
        yield conn
        conn.commit()
    except BaseException:
        conn.rollback()
        raise
    finally:
        conn.close()


def _db_checkpoint() -> None:
    if not MARKET_DB.exists():
        return
    conn = sqlite3.connect(MARKET_DB, timeout=10)
    try:
        conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        conn.commit()
    finally:
        conn.close()


def _db_init() -> None:
    with _db_connect() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS board_daily (
                code TEXT NOT NULL,
                date TEXT NOT NULL,
                open REAL, close REAL, high REAL, low REAL,
                vol REAL, amount REAL,
                source TEXT DEFAULT 'market.ft.tech',
                PRIMARY KEY (code, date)
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_board_daily_date ON board_daily(date)")


def _db_load_board(code: str, lmt: int) -> list[dict[str, Any]]:
    with _db_connect() as conn:
        rows = conn.execute(
            "SELECT date, open, close, high, low, vol, amount FROM board_daily "
            "WHERE code = ? ORDER BY date DESC LIMIT ?",
            (code, max(1, int(lmt))),
        ).fetchall()
    return [dict(r) for r in reversed(rows)]


def _db_save_board(code: str, rows: list[dict[str, Any]]) -> None:
    params = [
        (code, r.get("date"), r.get("open"), r.get("close"), r.get("high"),
         r.get("low"), r.get("vol"), r.get("amount"))
        for r in rows if r.get("date")
    ]
    if not params:
        return
    with _db_connect() as conn:
        conn.executemany(
            """
            INSERT INTO board_daily (code, date, open, close, high, low, vol, amount, source)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'market.ft.tech')
            ON CONFLICT(code, date) DO UPDATE SET
                open = excluded.open, close = excluded.close, high = excluded.high,
                low = excluded.low, vol = excluded.vol, amount = excluded.amount,
                source = excluded.source
            """,
            params,
        )


def _db_seed_from_json() -> None:
    """把旧的 JSON 板块缓存迁入 SQLite，避免升级后第一次冷启动重新抓 30 个板块。"""
    if not BOARD_CACHE_FILE.exists():
        return
    try:
        with _db_connect() as conn:
            count = conn.execute("SELECT COUNT(*) FROM board_daily").fetchone()[0]
        if count > 0:
            return
        raw = json.loads(BOARD_CACHE_FILE.read_text(encoding="utf-8"))
        data = raw.get("data") or {}
        for code, rows in data.items():
            if rows:
                _db_save_board(code, rows)
        log.info("旧 JSON 板块缓存已迁入 SQLite boards=%s", len(data))
    except Exception as e:  # noqa: BLE001
        log.warning("旧 JSON 板块缓存迁移失败 err=%s", e)


def _expected_trade_date() -> str:
    """按工作日估算最近应存在的日线日期；节假日可能多抓一次，不影响正确性。"""
    now = dt.datetime.now()
    d = now.date()
    if now.hour < 9 or (now.hour == 9 and now.minute < 30):
        d -= dt.timedelta(days=1)
    while d.weekday() >= 5:
        d -= dt.timedelta(days=1)
    return d.isoformat()


def _db_rows_fresh(rows: list[dict[str, Any]], lmt: int) -> bool:
    if len(rows) < min(lmt, 60) or not rows:
        return False
    return str(rows[-1].get("date") or "") >= _expected_trade_date()


async def _board_kline_one(code: str, lmt: int, force: bool = False) -> list[dict[str, Any]]:
    """板块日线：优先 SQLite 日线库；库不新鲜时先用旧数据秒回，再后台增量刷新。"""
    key = f"boardk:{code}:{lmt}"
    now = time.time()
    if not force:
        async with _cache_lock:
            hit = _cache.get(key)
            if hit and now - hit[0] < 900:
                return hit[1]

    db_rows = await asyncio.to_thread(_db_load_board, code, lmt)
    if not force and len(db_rows) >= min(lmt, 60):
        async with _cache_lock:
            _cache[key] = (time.time(), db_rows)
        if not _db_rows_fresh(db_rows, lmt):
            _schedule_board_refresh(code, lmt)
        return db_rows

    start = time.strftime("%Y%m%d", time.localtime(now - 260 * 86400))
    url = (
        "https://market.ft.tech/gateway/api/v1/market/data/eastmoney-board-daily-ohlc"
        f"?board_code={code}&start_date={start}&page=1&page_size=200"
    )
    payload = None
    for attempt in range(2):
        try:
            async with _board_sem:
                payload, _ = await _fetch_one(url, timeout=6.0)
            break
        except Exception as e:  # noqa: BLE001
            log.warning("板块日线失败 code=%s attempt=%s err=%s", code, attempt + 1, e)
            if attempt == 0:
                await asyncio.sleep(0.2)
    try:
        records = ((payload.get("data") or {}).get("records") or []) if isinstance(payload, dict) else []
    except Exception:  # noqa: BLE001
        records = []
    if not records:
        if db_rows:
            async with _cache_lock:
                _cache[key] = (time.time(), db_rows)
            return db_rows
        async with _cache_lock:
            stale = _cache.get(key)
        return stale[1] if stale else []

    all_rows = [
        {
            "date": r.get("date"),
            "open": _f(r.get("open")),
            "close": _f(r.get("close")),
            "high": _f(r.get("high")),
            "low": _f(r.get("low")),
            "vol": _f(r.get("volume")) or 0,
            "amount": _f(r.get("turnover")) or 0,
        }
        for r in records
    ]
    await asyncio.to_thread(_db_save_board, code, all_rows)
    rows = all_rows[-lmt:]
    async with _cache_lock:
        _cache[key] = (time.time(), rows)
    return rows


def _schedule_board_refresh(code: str, lmt: int) -> None:
    """DB 有旧数据时先让页面秒开，再单飞刷新该板块，避免每次点击都等上游。"""
    if code in _board_refresh_tasks:
        return
    now = time.time()
    if now - _board_refresh_at.get(code, 0) < 600:
        return
    _board_refresh_at[code] = now
    _board_refresh_tasks.add(code)

    async def run() -> None:
        try:
            await _board_kline_one(code, lmt, force=True)
        except Exception as e:  # noqa: BLE001
            log.warning("板块后台刷新失败 code=%s err=%s", code, e)
        finally:
            _board_refresh_tasks.discard(code)

    task = asyncio.create_task(run())
    _board_refresh_jobs.add(task)
    task.add_done_callback(_board_refresh_jobs.discard)


@app.get("/api/board/kline/batch")
async def board_kline_batch(codes: str = Query(..., min_length=3), lmt: int = 80) -> JSONResponse:
    """批量板块日线，轮动页一次请求拿回 30 个板块，避免前端 30 次串行/并发请求。"""
    code_list = [x.strip() for x in codes.split(",") if x.strip()]
    if not code_list:
        raise HTTPException(400, "codes 不能为空")
    if len(code_list) > 40:
        raise HTTPException(400, "一次最多 40 个板块")
    lmt = max(20, min(250, int(lmt)))
    results = await asyncio.gather(*(_board_kline_one(c, lmt) for c in code_list))
    data = {c: rows for c, rows in zip(code_list, results)}
    if not any(data.values()):
        raise HTTPException(502, "板块日线备用源无数据")
    return JSONResponse({"data": data, "ts": int(time.time()), "source": "market.ft.tech"})


@app.get("/api/snapshot/home")
async def snapshot_home() -> JSONResponse:
    """首页聚合：指数、涨跌幅榜、行业、资金、涨停/跌停，一次返回。"""
    return JSONResponse(await _home_snapshot())


@app.get("/api/snapshot/marketbar")
async def snapshot_marketbar() -> JSONResponse:
    """顶栏聚合：指数 + 涨跌家数 + 涨停/跌停，减少串行等待。"""
    return JSONResponse(await _market_snapshot())


async def _sse_quote_stream(request: Request, loader, interval: float):
    while True:
        if await request.is_disconnected():
            break
        try:
            data = await loader()
            payload = {"ts": int(time.time()), "data": data}
            yield "data: " + json.dumps(payload, ensure_ascii=False) + "\n\n"
        except Exception as e:  # noqa: BLE001
            payload = {"ts": int(time.time()), "error": f"{type(e).__name__}: {str(e)[:120]}"}
            yield "data: " + json.dumps(payload, ensure_ascii=False) + "\n\n"
        await asyncio.sleep(interval)


@app.get("/api/stream/indices")
async def stream_indices(request: Request) -> StreamingResponse:
    """SSE：指数条 2 秒推送，浏览器不再自己轮询。"""
    return StreamingResponse(
        _sse_quote_stream(request, lambda: _tencent_batch(INDEX_SECIDS), 2.0),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/api/stream/watch")
async def stream_watch(request: Request, secids: str = Query(..., min_length=3)) -> StreamingResponse:
    """SSE：自选股 2 秒推送，最多 80 只。"""
    codes = [x.strip() for x in secids.split(",") if x.strip()][:80]
    if not codes:
        raise HTTPException(400, "secids 不能为空")
    return StreamingResponse(
        _sse_quote_stream(request, lambda: _tencent_batch(codes), 2.0),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/")
async def index_page() -> FileResponse:
    return FileResponse(ROOT / "index.html", media_type="text/html")


@app.get("/index.html")
async def index_page_2() -> FileResponse:
    return FileResponse(ROOT / "index.html", media_type="text/html")


for _name in ("css", "js", "assets"):
    _dir = ROOT / _name
    if _dir.is_dir():
        app.mount(f"/{_name}", StaticFiles(directory=str(_dir)), name=_name)
_screenshots = ROOT / "screenshots"
if _screenshots.is_dir():
    app.mount("/screenshots", StaticFiles(directory=str(_screenshots)), name="screenshots")


def _main() -> None:
    """源码/开发模式入口；打包后的桌面入口见根目录 desktop.py。"""
    import argparse

    import uvicorn

    parser = argparse.ArgumentParser(description="山楂卷终端本地数据服务")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--data-dir", default="", help="覆盖数据目录；桌面入口会先设置 SZJ_DATA_DIR")
    args = parser.parse_args()
    if args.data_dir:
        raise SystemExit("请通过桌面入口或环境变量 SZJ_DATA_DIR 指定数据目录，服务启动后不能切换数据目录。")
    uvicorn.run(app, host=args.host, port=args.port, log_config=None, access_log=False)


if __name__ == "__main__":
    _main()





