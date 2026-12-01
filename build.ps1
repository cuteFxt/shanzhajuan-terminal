param(
    [switch]$SkipZip
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

$py = Join-Path $root '.venv-build\Scripts\python.exe'
if (-not (Test-Path $py)) {
    Write-Host '创建干净构建环境 .venv-build ...'
    if (Get-Command py -ErrorAction SilentlyContinue) {
        & py -3.12 -m venv .venv-build
    }
    else {
        & python -m venv .venv-build
    }
    if ($LASTEXITCODE -ne 0) { throw '构建环境创建失败' }
}

Write-Host '安装固定版本构建依赖 ...'
& $py -m pip install --upgrade pip
& $py -m pip install -r (Join-Path $root 'requirements-build.txt')
if ($LASTEXITCODE -ne 0) { throw '依赖安装失败' }

Write-Host '开始 PyInstaller onedir 构建 ...'
& $py -m PyInstaller --noconfirm --clean --log-level=INFO `
    --distpath (Join-Path $root 'dist') `
    --workpath (Join-Path $root 'build\pyinstaller') `
    (Join-Path $root '山楂卷终端.spec')
if ($LASTEXITCODE -ne 0) { throw 'PyInstaller 构建失败' }

$appDir = Join-Path $root 'dist\山楂卷终端'
$appExe = Join-Path $appDir '山楂卷终端.exe'
if (-not (Test-Path $appExe)) { throw "构建产物缺失: $appExe" }

if (-not $SkipZip) {
    $zip = Join-Path $root 'dist\山楂卷终端_win64_便携版.zip'
    if (Test-Path $zip) { Remove-Item -LiteralPath $zip -Force }
    Compress-Archive -LiteralPath $appDir -DestinationPath $zip -CompressionLevel Optimal
    $hash = Get-FileHash -LiteralPath $zip -Algorithm SHA256
    "$($hash.Hash)  $([IO.Path]::GetFileName($zip))" | Set-Content -LiteralPath (Join-Path $root 'dist\SHA256.txt') -Encoding UTF8
    Write-Host "便携包: $zip"
    Write-Host "SHA256: $($hash.Hash)"
}

Write-Host "构建完成: $appExe"
