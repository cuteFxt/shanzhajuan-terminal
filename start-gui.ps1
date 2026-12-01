$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

$py = Join-Path $root '.venv\Scripts\python.exe'
$healthUrl = 'http://127.0.0.1:8765/api/health'
$service = '山楂卷终端本地数据服务'

function Get-Health {
    try {
        $data = Invoke-RestMethod $healthUrl -TimeoutSec 2
        if ($data.ok -and $data.service -eq $service) { return $data }
    } catch { }
    return $null
}

$depsOk = $false
if (Test-Path $py) {
    & $py -c "import fastapi, uvicorn, httpx" 2>$null
    if ($LASTEXITCODE -eq 0) { $depsOk = $true }
}

if (-not $depsOk) {
    Write-Host '首次运行：创建 .venv 并安装依赖...'
    if (-not (Test-Path $py)) { python -m venv .venv }
    & $py -m pip install -q -r (Join-Path $root 'server\requirements.txt')
}

$health = Get-Health
if (-not $health) {
    Write-Host '正在启动本地数据服务...'
    Start-Process -FilePath $py `
        -ArgumentList @('-m', 'server.main', '--host', '127.0.0.1', '--port', '8765') `
        -WorkingDirectory $root -WindowStyle Minimized
    $deadline = (Get-Date).AddSeconds(20)
    do {
        Start-Sleep -Milliseconds 500
        $health = Get-Health
    } while (-not $health -and (Get-Date) -lt $deadline)
}

if (-not $health) {
    Write-Host '服务未通过健康检查，请查看 server\logs\server.log'
    exit 1
}

$url = 'http://127.0.0.1:8765/index.html?view=home'
$edgeCandidates = @()
foreach ($base in @($env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:LOCALAPPDATA)) {
    if (-not $base) { continue }
    $candidate = Join-Path $base 'Microsoft\Edge\Application\msedge.exe'
    if (Test-Path $candidate) { $edgeCandidates += $candidate }
}

if ($edgeCandidates.Count -gt 0) {
    Start-Process -FilePath $edgeCandidates[0] -ArgumentList "--app=$url", '--window-size=1600,1000'
} else {
    Start-Process $url
}
