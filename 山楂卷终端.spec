# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller onedir 构建配置（山楂卷终端）。"""
from pathlib import Path

from PyInstaller.utils.hooks import collect_data_files, collect_submodules

ROOT = Path(SPECPATH)
NAME = "山楂卷终端"

datas = [
    (str(ROOT / "index.html"), "."),
    (str(ROOT / "css"), "css"),
    (str(ROOT / "js"), "js"),
    (str(ROOT / "assets"), "assets"),
]
seed_db = ROOT / "server" / "market_cache.db"
if seed_db.is_file():
    datas.append((str(seed_db), "seed"))

hiddenimports = ["server.main"]
for package in ("uvicorn", "fastapi", "starlette", "httpx", "anyio", "pystray"):
    hiddenimports += collect_submodules(package)
datas += collect_data_files("certifi")

a = Analysis(
    [str(ROOT / "desktop.py")],
    pathex=[str(ROOT)],
    binaries=[],
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=["playwright", "uvloop", "tkinter", "_tkinter", "pytest"],
    noarchive=False,
    optimize=0,
)
pyz = PYZ(a.pure)
exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name=NAME,
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
    icon=str(ROOT / "assets" / "icon.ico"),
    version=str(ROOT / "build" / "version_info.txt"),
    manifest=str(ROOT / "build" / "app.manifest"),
    uac_admin=False,
    uac_uiaccess=False,
)
coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    name=NAME,
)
