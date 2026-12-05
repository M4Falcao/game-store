param(
    [int]$Port = 8000,
    [string]$EnvName = "game-store"
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
Set-Location $ProjectRoot

Write-Host "=============================================" -ForegroundColor Cyan
Write-Host "  MANGUE // GAME STORE (AUTO-RELOAD ATIVO)   " -ForegroundColor Cyan
Write-Host "=============================================" -ForegroundColor Cyan
Write-Host "Ambiente Conda: $EnvName" -ForegroundColor Gray
Write-Host "Endereco local: http://localhost:$Port" -ForegroundColor Green
Write-Host "Qualquer alteracao no codigo reinicia o servidor automaticamente." -ForegroundColor DarkGray
Write-Host ""

conda run --no-capture-output -n $EnvName uvicorn backend.main:app --host 0.0.0.0 --port $Port --reload --reload-dir backend --reload-dir frontend
