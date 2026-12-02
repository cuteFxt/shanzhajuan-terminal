"""山楂卷终端 · Windows 桌面启动器

职责：
1. 固定 127.0.0.1:8765，单实例、端口冲突检查、健康检查；
2. 在同一个进程内启动 uvicorn，关闭时优雅停止；
3. 用 Edge --app 打开应用窗口，并提供托盘退出/打开数据目录；
4. 打包后使用 %LOCALAPPDATA%\\山楂卷终端 作为可写数据目录。

开发模式：
    .venv\\Scripts\\python.exe desktop.py --server
打包后：
    山楂卷终端.exe --server        # 前台服务，供排障/冒烟测试
    山楂卷终端.exe                 # 托盘 + Edge 应用窗口
"""
from __future__ import annotations

import argparse
import ctypes
import json
import logging
import os
import socket
import subprocess
import sys
import threading
import time
import traceback
import urllib.error
import urllib.request
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any

APP_NAME = "山楂卷终端"
DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8765
SERVICE_NAME = "山楂卷终端本地数据服务"


def _asset_root() -> Path:
    if getattr(sys, "frozen", False):
        return Path(getattr(sys, "_MEIPASS", Path(sys.executable).resolve().parent))
    return Path(__file__).resolve().parent


ROOT = _asset_root()


def _default_data_dir() -> Path:
    explicit = os.environ.get("SZJ_DATA_DIR")
    if explicit:
        return Path(explicit).expanduser().resolve()
    if getattr(sys, "frozen", False):
        base = os.environ.get("LOCALAPPDATA") or os.environ.get("APPDATA")
        if base:
            return (Path(base) / APP_NAME).resolve()
    return Path(__file__).resolve().parent / "server"


def _ensure_data_dir(path: Path) -> None:
    path.mkdir(parents=True, exist_ok=True)
    probe = path / ".write-test"
    probe.write_text("ok", encoding="utf-8")
    probe.unlink(missing_ok=True)


def _setup_logging(data_dir: Path) -> logging.Logger:
    log_dir = data_dir / "logs"
    log_dir.mkdir(parents=True, exist_ok=True)
    handlers: list[logging.Handler] = [
        RotatingFileHandler(
            log_dir / "launcher.log",
            maxBytes=2 * 1024 * 1024,
            backupCount=2,
            encoding="utf-8",
        )
    ]
    if sys.stderr is not None:
        handlers.append(logging.StreamHandler())
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
        handlers=handlers,
        force=True,
    )
    return logging.getLogger("szj.launcher")


def _show_error(title: str, text: str) -> None:
    try:
        ctypes.windll.user32.MessageBoxW(None, text, title, 0x00000010)
    except Exception:
        pass


def _health(port: int, timeout: float = 2.0) -> dict[str, Any] | None:
    url = f"http://127.0.0.1:{port}/api/health"
    try:
        with urllib.request.urlopen(url, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        if isinstance(data, dict) and data.get("service") == SERVICE_NAME:
            return data
    except (urllib.error.URLError, TimeoutError, ValueError, OSError):
        return None
    return None


def _port_in_use(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.5)
        return sock.connect_ex((DEFAULT_HOST, port)) == 0


def _wait_health(port: int, timeout: float = 20.0) -> dict[str, Any] | None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        data = _health(port, timeout=1.5)
        if data:
            return data
        time.sleep(0.5)
    return None


def _edge_path() -> Path | None:
    candidates: list[Path] = []
    for env_name in ("ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"):
        base = os.environ.get(env_name)
        if base:
            candidates.append(Path(base) / "Microsoft" / "Edge" / "Application" / "msedge.exe")
    for path in candidates:
        if path.is_file():
            return path
    return None


def open_app_window(url: str) -> bool:
    edge = _edge_path()
    if edge:
        try:
            subprocess.Popen(
                [str(edge), f"--app={url}", "--window-size=1600,1000"],
                close_fds=True,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            return True
        except OSError:
            pass
    import webbrowser

    return webbrowser.open(url)


def _make_tray_image():
    from PIL import Image

    icon = ROOT / "assets" / "icon-256.png"
    try:
        with Image.open(icon) as image:
            return image.copy().convert("RGBA")
    except Exception:
        return Image.new("RGBA", (64, 64), (176, 58, 58, 255))


def _run_tray(
    log: logging.Logger,
    url: str,
    data_dir: Path,
    server,
    server_thread: threading.Thread,
    server_done: threading.Event,
) -> None:
    try:
        import pystray
    except Exception as exc:  # noqa: BLE001
        log.exception("托盘组件不可用: %s", exc)
        _show_error("托盘组件不可用", f"服务已在后台运行，但无法创建托盘。\n\n{exc}")
        while server_thread.is_alive():
            time.sleep(1)
        server_done.set()
        return

    image = _make_tray_image()

    def open_ui(_icon, _item) -> None:
        open_app_window(url)

    def open_data(_icon, _item) -> None:
        os.startfile(str(data_dir))  # noqa: S606

    def quit_app(icon, _item) -> None:
        log.info("用户从托盘退出")
        server.should_exit = True
        icon.stop()

    icon = pystray.Icon(
        "shanzhajuan-terminal",
        image,
        APP_NAME,
        pystray.Menu(
            pystray.MenuItem("打开界面", open_ui, default=True),
            pystray.MenuItem("打开数据目录", open_data),
            pystray.MenuItem("退出", quit_app),
        ),
    )
    log.info("托盘已启动")

    def watch_server() -> None:
        log.info("托盘监控线程启动")
        server_thread.join()
        server_done.set()
        log.info("数据服务线程已结束，关闭托盘")
        try:
            icon.stop()
        except Exception:
            log.exception("关闭托盘失败")
        log.info("托盘 stop 已调用")

    threading.Thread(target=watch_server, name="szj-tray-watch", daemon=True).start()
    icon.run()
    log.info("托盘消息循环结束")


def _acquire_mutex(port: int):
    if os.name != "nt":
        return None
    name = f"Local\\ShanZhaJuanTerminal_{port}"
    kernel32 = ctypes.windll.kernel32
    handle = kernel32.CreateMutexW(None, False, name)
    if not handle:
        return None
    if kernel32.GetLastError() == 183:  # ERROR_ALREADY_EXISTS
        kernel32.CloseHandle(handle)
        return None
    return handle


def _release_mutex(handle) -> None:
    if handle and os.name == "nt":
        try:
            ctypes.windll.kernel32.CloseHandle(handle)
        except Exception:
            pass


def _load_server_app(log: logging.Logger):
    # server.main 在导入时读取 SZJ_DATA_DIR，因此必须先设置环境变量再导入。
    project_root = str(ROOT)
    if project_root not in sys.path:
        sys.path.insert(0, project_root)
    try:
        from server.main import APP_VERSION, app
    except Exception:
        log.exception("加载服务端模块失败")
        _show_error(
            "山楂卷终端启动失败",
            "服务端模块加载失败。\n\n"
            f"日志目录：{Path(os.environ.get('SZJ_DATA_DIR', '')) / 'logs'}\n"
            "请把 launcher.log / server.log 发给开发者。",
        )
        raise
    return app, APP_VERSION


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=APP_NAME)
    parser.add_argument("--host", default=DEFAULT_HOST)
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--data-dir", default="", help="覆盖可写数据目录，默认 %LOCALAPPDATA%\\山楂卷终端")
    parser.add_argument("--server", action="store_true", help="前台运行数据服务，不打开浏览器/托盘")
    parser.add_argument("--no-browser", action="store_true", help="启动服务但不打开应用窗口")
    parser.add_argument("--version", action="store_true", help="打印版本后退出")
    return parser


def main() -> int:
    args = build_parser().parse_args()

    if args.data_dir:
        os.environ["SZJ_DATA_DIR"] = str(Path(args.data_dir).expanduser().resolve())
    data_dir = _default_data_dir()
    try:
        _ensure_data_dir(data_dir)
    except OSError as exc:
        _show_error("山楂卷终端启动失败", f"数据目录不可写：{data_dir}\n\n{exc}")
        return 1
    os.environ["SZJ_DATA_DIR"] = str(data_dir)
    log = _setup_logging(data_dir)
    log.info("启动器启动 data_dir=%s frozen=%s", data_dir, getattr(sys, "frozen", False))

    def excepthook(exc_type, exc, tb) -> None:
        log.critical("未捕获异常", exc_info=(exc_type, exc, tb))
        _show_error("山楂卷终端异常", "程序遇到未捕获异常，详情已写入日志。\n\n" + "".join(traceback.format_exception(exc_type, exc, tb)[-3:]))

    sys.excepthook = excepthook

    try:
        app, version = _load_server_app(log)
    except Exception:
        return 1
    if args.version:
        print(f"{APP_NAME} {version}")
        return 0

    host = args.host
    port = int(args.port)
    url = f"http://127.0.0.1:{port}/index.html?view=home&v={version}"

    existing = _health(port)
    if existing:
        log.info("检测到已运行实例，直接打开界面")
        if not args.server:
            open_app_window(url)
        return 0
    if _port_in_use(port):
        message = (
            f"端口 {port} 已被其他程序占用，山楂卷终端没有启动。\n\n"
            "请关闭占用该端口的程序后重试。"
        )
        log.error(message.replace("\n", " "))
        _show_error("端口被占用", message)
        return 1

    mutex = _acquire_mutex(port)
    if mutex is None:
        existing = _health(port)
        if existing:
            if not args.server:
                open_app_window(url)
            return 0
        _show_error("已有实例", "已经有一个山楂卷终端实例在运行，但服务暂时没有响应。请稍后重试。")
        return 1

    import uvicorn

    config = uvicorn.Config(
        app,
        host=host,
        port=port,
        log_config=None,
        access_log=False,
        timeout_graceful_shutdown=3,
    )
    server = uvicorn.Server(config)
    app.state.quit_callback = lambda: setattr(server, "should_exit", True)
    try:
        if args.server:
            log.info("前台服务模式启动 %s:%s", host, port)
            server.run()
            return 0

        server_thread = threading.Thread(target=server.run, name="szj-uvicorn", daemon=True)
        server_thread.start()
        health = _wait_health(port)
        if not health:
            server.should_exit = True
            server_thread.join(timeout=5)
            _show_error(
                "山楂卷终端启动失败",
                f"数据服务在 20 秒内没有通过健康检查。\n\n日志：{data_dir / 'logs' / 'server.log'}",
            )
            return 1
        log.info("服务已就绪 version=%s uptime=%s", health.get("version"), health.get("uptime"))
        if not args.no_browser:
            if not open_app_window(url):
                _show_error("无法打开界面", "没有找到 Edge，也没有成功调用默认浏览器。\n请手动打开：\n" + url)
        server_done = threading.Event()
        _run_tray(log, url, data_dir, server, server_thread, server_done)
        server.should_exit = True
        if not server_done.wait(timeout=8):
            log.warning("服务未在 8 秒内退出，强制结束")
            server.force_exit = True
            server_thread.join(timeout=2)
        return 0
    finally:
        _release_mutex(mutex)


if __name__ == "__main__":
    raise SystemExit(main())
