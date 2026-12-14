<#
.SYNOPSIS
  Arranca todo el sistema con un solo doble clic.

.DESCRIPTION
  1. Lee de docker.env dónde está el servidor del modelo (OLLAMA_BASE_URL; host.docker.internal = este equipo).
     Si ese puerto local no responde, abre Atomic Chat (o el programa de ATOMIC_CHAT_EXE) y espera a que acepte
     conexiones. Si sigue sin responder, avisa y continúa: el stack arranca igual y los trabajos que necesiten el
     modelo fallarán hasta que esté disponible (en Atomic Chat, activa su servidor de API local).
  2. Levanta el stack de Docker (api, workers, postgres, redis, n8n y, con COMPOSE_PROFILES=qwen, la voz).
     Con -Build además reconstruye las imágenes.

.EXAMPLE
  .\scripts\start-system.ps1            # arranque rápido (imágenes ya construidas)
  .\scripts\start-system.ps1 -Build     # tras cambiar código: reconstruye y arranca
#>
[CmdletBinding()]
param([switch]$Build)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }
$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root 'docker.env'

function Test-Port([int]$p) {
  try {
    $c = New-Object System.Net.Sockets.TcpClient
    $ok = $c.ConnectAsync('127.0.0.1', $p).Wait(700)
    $c.Close()
    return $ok
  } catch { return $false }
}

# 1) Servidor del modelo (Atomic Chat por defecto)
$url = $null
if (Test-Path -LiteralPath $envFile) {
  $line = Select-String -LiteralPath $envFile -Pattern '^\s*OLLAMA_BASE_URL\s*=\s*(\S+)' | Select-Object -First 1
  if ($line) { $url = $line.Matches[0].Groups[1].Value }
}
$port = $null
if ($url) {
  try {
    $u = [Uri]$url
    if ($u.Host -in @('host.docker.internal', '127.0.0.1', 'localhost')) { $port = $u.Port }
  } catch { }
}

if (-not $port) {
  Write-Host "El modelo no está en este equipo ($url); no compruebo nada." -ForegroundColor DarkGray
} elseif (Test-Port $port) {
  Write-Host "Modelo ya disponible en 127.0.0.1:$port." -ForegroundColor Green
} else {
  $exe = $null
  if ($env:ATOMIC_CHAT_EXE -and (Test-Path -LiteralPath $env:ATOMIC_CHAT_EXE)) { $exe = $env:ATOMIC_CHAT_EXE }
  if (-not $exe) {
    # atajo del menú inicio o del escritorio
    $lnk = Get-ChildItem "$env:APPDATA\Microsoft\Windows\Start Menu\Programs", "$env:USERPROFILE\Desktop" -Recurse -Filter '*tomic*hat*.lnk' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($lnk) { $exe = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk.FullName).TargetPath }
  }
  if ($exe -and (Test-Path -LiteralPath $exe)) {
    Write-Host "Abriendo Atomic Chat ($exe)…" -ForegroundColor Cyan
    Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe)
    $waited = 0
    while (-not (Test-Port $port) -and $waited -lt 120) { Start-Sleep -Seconds 2; $waited += 2 }
  }
  if (Test-Port $port) {
    Write-Host "Modelo listo en 127.0.0.1:$port." -ForegroundColor Green
  } else {
    Write-Host "Aviso: nada responde en 127.0.0.1:$port. Abre Atomic Chat y activa su servidor de API local (o define ATOMIC_CHAT_EXE). Sigo con Docker." -ForegroundColor Yellow
  }
}

# 2) Docker
$env:COMPOSE_FILE = 'docker-compose.full.yml,docker-compose.gpu.yml'
Set-Location $root
if ($Build) {
  Write-Host 'Reconstruyendo las imágenes y arrancando el stack…' -ForegroundColor Cyan
  docker compose --env-file docker.env up -d --build
} else {
  Write-Host 'Arrancando el stack…' -ForegroundColor Cyan
  docker compose --env-file docker.env up -d
}
if ($LASTEXITCODE -ne 0) { throw "docker compose falló (código $LASTEXITCODE)." }
Write-Host ''
$modelo = if ($port) { "modelo en :$port" } else { "modelo en $url" }
Write-Host "Listo. Panel: http://127.0.0.1:3100/admin  (API en :3100, $modelo)" -ForegroundColor Green
