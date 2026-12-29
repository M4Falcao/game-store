param(
    [int]$Port = 8000,
    [switch]$Quick,
    [switch]$NoPages
)

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$EnvFile = Join-Path $ProjectRoot ".env"

# Load variables from .env if present
if (Test-Path $EnvFile) {
    Get-Content $EnvFile | ForEach-Object {
        $line = $_.Trim()
        if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
            $parts = $line.Split("=", 2)
            $key = $parts[0].Trim()
            $val = $parts[1].Trim().Trim('"').Trim("'")
            if ($key -and $val) {
                [System.Environment]::SetEnvironmentVariable($key, $val, "Process")
            }
        }
    }
}

# Locate cloudflared in PATH or default Windows install locations
$CloudflaredBin = (Get-Command cloudflared -ErrorAction SilentlyContinue).Source
if (-not $CloudflaredBin) {
    $candidates = @(
        "C:\Program Files (x86)\cloudflared\cloudflared.exe",
        "C:\Program Files\cloudflared\cloudflared.exe",
        "$env:LOCALAPPDATA\Microsoft\WinGet\Links\cloudflared.exe"
    )
    $CloudflaredBin = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
}

if (-not $CloudflaredBin) {
    Write-Host "[ERRO] 'cloudflared' nao encontrado." -ForegroundColor Red
    Write-Host "Instale no Windows via winget:" -ForegroundColor Yellow
    Write-Host "  winget install --id Cloudflare.cloudflared" -ForegroundColor White
    exit 1
}

Write-Host "=============================================" -ForegroundColor Magenta
Write-Host "  MANGUE // CLOUDFLARE TUNNEL                " -ForegroundColor Magenta
Write-Host "=============================================" -ForegroundColor Magenta

if (-not $Quick -and $env:CLOUDFLARE_TUNNEL_TOKEN) {
    Write-Host "Modo: Tunel Fixo via Token (Zero Trust Dashboard)" -ForegroundColor Green
    & $CloudflaredBin tunnel run --token $env:CLOUDFLARE_TUNNEL_TOKEN
} elseif (-not $Quick -and $env:CLOUDFLARE_TUNNEL_ID -and (Test-Path "$env:USERPROFILE\.cloudflared\$($env:CLOUDFLARE_TUNNEL_ID).json")) {
    Write-Host "Modo: Tunel Fixo via Tunnel ID ($($env:CLOUDFLARE_TUNNEL_ID))" -ForegroundColor Green
    Write-Host "Apontando para http://localhost:$Port ..." -ForegroundColor Cyan
    & $CloudflaredBin tunnel run --url "http://localhost:$Port" $env:CLOUDFLARE_TUNNEL_ID
} else {
    Write-Host "Modo: Quick Tunnel (gerando URL publica + QR Code...)" -ForegroundColor Cyan
    $printedQr = $false
    & $CloudflaredBin tunnel --url "http://localhost:$Port" 2>&1 | ForEach-Object {
        $line = $_.ToString()
        Write-Host $line
        if (-not $printedQr -and $line -match "(https://[a-zA-Z0-9-]+\.trycloudflare\.com)") {
            $url = $Matches[1]
            $printedQr = $true
            $qrUrl = $url

            if (-not $NoPages) {
                Write-Host "`nAtualizando redirecionador fixo no GitHub Pages..." -ForegroundColor Yellow
                $ghOut = conda run --no-capture-output -n game-store python "$ProjectRoot\scripts\update_gh_pages.py" $url 2>&1
                $ghMatch = ($ghOut | Out-String) -match "GITHUB_PAGES_URL=(https://\S+)"
                if ($LASTEXITCODE -eq 0 -and $ghMatch) {
                    $qrUrl = $Matches[1]
                    Write-Host "LINK FIXO (GitHub Pages): $qrUrl" -ForegroundColor Green
                    Write-Host "LINK DIRETO (imediato):   $url" -ForegroundColor Cyan
                    Write-Host "(O GitHub Pages leva ~30s para atualizar o redirecionamento.)" -ForegroundColor Gray
                } else {
                    Write-Host $ghOut -ForegroundColor DarkYellow
                }
            }

            conda run --no-capture-output -n game-store python "$ProjectRoot\scripts\print_qr.py" $qrUrl
        }
    }
}
