<#
.SYNOPSIS
  Entrada única de Community Manager Spread en Windows: arrancar, instalar, actualizar, diagnosticar y cualquier comando de la CLI.

.DESCRIPTION
  .\scripts\cmspread.ps1 [accion] [opciones]

  Sin acción (o con `dev`) hace lo de siempre: comprueba .env y dependencias, aplica las migraciones y lanza `cms dev`
  (API + workers con logs legibles en UNA terminal y un asistente). Letras del asistente: n noticia real, f catálogo de
  feeds, m mis feeds, t texto propio, e entorno (.env), d demo, a panel /admin, l pendientes, q salir. Ctrl+C también para todo.
  Letras del asistente, en el orden del menú: n, f, m, t, d, a, l, e, q.

  Acciones: dev, install, update, uninstall, demo, doctor, sync-env, start, stop, status, logs, panel, help.
  install, update, uninstall, demo, doctor, sync-env y start delegan en el script hermano del mismo nombre
  (scripts\install.ps1, ...) y le pasan TODOS sus parámetros tal cual; esos scripts siguen funcionando solos.
  Cualquier comando de la CLI (accounts:list, review:approve 123, feeds:subscribe --grade A, migrate, news:search "tema"...)
  se pasa tal cual a la CLI. `help` muestra la ayuda de las acciones y `help:cli` la lista de comandos de la CLI.

.PARAMETER Accion
  Qué hacer (ver arriba). Sin valor equivale a `dev`.
.PARAMETER Resto
  Todo lo demás se reenvía a la acción: -Demo y -VerboseLogs (dev), -Build (start), -DryRun, -Model, -Only... (scripts
  hermanos) o los argumentos del comando de la CLI. No hace falta escribirlo: basta con ponerlo a continuación.

.EXAMPLE
  .\scripts\cmspread.ps1                       # arranque interactivo (menú n, f, m, t, d, a, l, e, q)
.EXAMPLE
  .\scripts\cmspread.ps1 dev -Demo             # arranca y ejecuta la demo nada más empezar (también: cmspread.ps1 -Demo)
.EXAMPLE
  .\scripts\cmspread.ps1 install -Model qwen3 -InstallMissing
.EXAMPLE
  .\scripts\cmspread.ps1 uninstall -RemoveVolumes -DryRun
.EXAMPLE
  .\scripts\cmspread.ps1 start -Build          # stack de Docker, reconstruyendo las imágenes
.EXAMPLE
  .\scripts\cmspread.ps1 review:approve 123    # cualquier comando de la CLI
#>
[CmdletBinding()]
param(
  [Parameter(Position = 0)][string]$Accion = '',
  [Parameter(ValueFromRemainingArguments = $true)][string[]]$Resto = @()
)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false); $OutputEncoding = [Console]::OutputEncoding } catch { }
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
if ($null -eq $Resto) { $Resto = @() }

# Se invoca Node directamente (sin npm ni '--'): Windows PowerShell 5.1 pierde los argumentos tras '--' al usar @args.
$tsxCli = Join-Path $root 'node_modules/tsx/dist/cli.mjs'
$main = Join-Path $root 'apps/cli/src/main.ts'

# Comandos de la CLI que no llevan ':' en el nombre.
$bareCli = @('migrate', 'init')
$siblings = @('install', 'update', 'uninstall', 'demo', 'doctor', 'sync-env')

function Write-Err([string]$m) { Write-Host $m -ForegroundColor Red }

function Show-Help {
  Write-Host ''
  Write-Host 'Community Manager Spread · entrada única' -ForegroundColor Cyan
  Write-Host '  .\scripts\cmspread.ps1 [accion] [opciones]     (o  cmspread.cmd [accion] ...  si PowerShell bloquea scripts)'
  Write-Host ''
  Write-Host 'Acciones' -ForegroundColor Cyan
  $rows = @(
    @('dev (por defecto)', 'Comprueba .env y dependencias, migra y lanza API + workers + asistente. -Demo, -VerboseLogs'),
    @('install', 'Instala y prepara todo (install.ps1). -DataRoot -Model -InstallMissing -NoNative -DryRun'),
    @('update', 'Actualiza el código y las dependencias (update.ps1). -NoBackup -NoNative -DryRun'),
    @('uninstall', 'Desinstala; solo borra datos con opt-in (uninstall.ps1). -RemoveVolumes -RemoveData -RemoveEnv -DryRun'),
    @('demo', 'Flujo de demostración de principio a fin (demo.ps1). -Yes -NoOpen'),
    @('doctor', 'Diagnóstico completo, solo lectura (doctor.ps1)'),
    @('sync-env', 'Añade a .env y docker.env las variables nuevas (sync-env.ps1). -Only env|docker -WhatIf'),
    @('start', 'Arranca el stack de Docker y abre el modelo (start-system.ps1). -Build reconstruye las imágenes'),
    @('stop', 'Para el stack de Docker (docker compose down); no borra volúmenes'),
    @('status', 'Estado de los contenedores (docker compose ps) y diagnóstico de la CLI'),
    @('logs [servicio]', 'Sigue los logs del stack (docker compose logs -f --tail 100)'),
    @('panel', 'Abre el panel /admin en el navegador (puerto API_PORT de .env)'),
    @('help', 'Esta ayuda (también -h y -?)')
  )
  foreach ($r in $rows) { Write-Host ('  {0,-18} {1}' -f $r[0], $r[1]) }
  Write-Host ''
  Write-Host 'Comandos de la CLI' -ForegroundColor Cyan
  Write-Host '  Cualquier comando de la CLI se pasa tal cual: accounts:list, review:approve <id>, feeds:subscribe --grade A, migrate...'
  Write-Host '  Lista completa:  .\scripts\cmspread.ps1 help:cli     (ejecuta `cms help`)'
  Write-Host ''
  Write-Host 'Ejemplos' -ForegroundColor Cyan
  Write-Host '  .\scripts\cmspread.ps1                                 # menú interactivo: n f m t e d a l q'
  Write-Host '  .\scripts\cmspread.ps1 dev -Demo                       # demo nada más arrancar (igual: cmspread.ps1 -Demo)'
  Write-Host '  .\scripts\cmspread.ps1 install -Model qwen3 -InstallMissing'
  Write-Host '  .\scripts\cmspread.ps1 uninstall -RemoveVolumes -DryRun'
  Write-Host '  .\scripts\cmspread.ps1 start -Build'
  Write-Host '  .\scripts\cmspread.ps1 logs workers'
  Write-Host '  .\scripts\cmspread.ps1 review:approve 123'
  Write-Host '  .\scripts\cmspread.ps1 news:search "carril bici Valencia"'
  Write-Host ''
}

# Convierte los argumentos sobrantes en dos grupos para el reenvío por «splatting»: posicionales (lista) y con nombre
# (hashtable). Un array con '-Switch' se pasaría como texto posicional, no como parámetro; con la hashtable sí se
# enlaza. Se consulta el script hijo para saber qué parámetros son [switch] y no se traguen el valor siguiente.
function ConvertTo-ChildArgs([string]$Script, [string[]]$Tokens) {
  $known = $null
  try { $known = (Get-Command $Script -ErrorAction Stop).Parameters } catch { $known = $null }
  $pos = New-Object System.Collections.Generic.List[string]
  $named = @{}
  $i = 0
  while ($i -lt $Tokens.Count) {
    $t = $Tokens[$i]
    if ($t -match '^-([A-Za-z][A-Za-z0-9_]*)(:(.*))?$') {
      $name = $Matches[1]
      $hasInline = [bool]$Matches[2]
      $inline = $Matches[3]
      # «-Nombre:valor» puede llegar partido en dos («-Nombre:» y «valor»): el valor es el token siguiente
      if ($hasInline -and $inline -eq '' -and ($i + 1) -lt $Tokens.Count) { $i++; $inline = $Tokens[$i] }
      $isSwitch = $false
      if ($known) {
        $hit = @($known.Keys | Where-Object { $_ -ieq $name })
        if ($hit.Count -eq 0) { $hit = @($known.Keys | Where-Object { $_ -like "$name*" }) }
        if ($hit.Count -eq 1) { $isSwitch = [bool]$known[$hit[0]].SwitchParameter }
      }
      if ($isSwitch) {
        if ($hasInline -and ($inline -match '^\$?(false|0)$')) { $named[$name] = $false } else { $named[$name] = $true }
      } elseif ($hasInline) {
        $named[$name] = $inline
      } elseif (($i + 1) -lt $Tokens.Count -and $Tokens[$i + 1] -notmatch '^-[A-Za-z]') {
        $i++
        $named[$name] = $Tokens[$i]
      } else {
        $named[$name] = $true
      }
    } else {
      $pos.Add($t)
    }
    $i++
  }
  return @{ Pos = $pos.ToArray(); Named = $named }
}

function Invoke-Sibling([string]$Name, [string[]]$Tokens) {
  $script = Join-Path $PSScriptRoot "$Name.ps1"
  if (-not (Test-Path -LiteralPath $script)) { Write-Err "Falta scripts\$Name.ps1."; exit 1 }
  $conv = ConvertTo-ChildArgs $script $Tokens
  $positional = $conv.Pos
  $named = $conv.Named
  $global:LASTEXITCODE = 0
  & $script @positional @named
  exit $LASTEXITCODE
}

function Test-Deps {
  if (-not (Test-Path -LiteralPath $tsxCli)) { Write-Err 'Faltan las dependencias. Ejecuta: npm install'; exit 1 }
}

function Invoke-Cli([string[]]$CliArgs) {
  Test-Deps
  $global:LASTEXITCODE = 0
  & node $tsxCli $main @CliArgs
  exit $LASTEXITCODE
}

function Start-Dev([string[]]$Tokens, [bool]$VerboseAsked) {
  $demoFlag = $false
  $verboseFlag = $VerboseAsked
  foreach ($t in $Tokens) {
    if ($t -ieq '-Demo') { $demoFlag = $true }
    elseif ($t -ieq '-VerboseLogs' -or $t -ieq '-Verbose') { $verboseFlag = $true }
    else { Write-Err "Opción desconocida para dev: $t (válidas: -Demo, -VerboseLogs)"; exit 1 }
  }
  if (-not (Test-Path -LiteralPath (Join-Path $root '.env'))) {
    Write-Err 'No existe .env. Ejecuta primero: .\scripts\cmspread.ps1 init'
    exit 1
  }
  Test-Deps
  Write-Host 'Aplicando migraciones...'
  & node $tsxCli $main migrate
  if ($LASTEXITCODE -ne 0) {
    Write-Err 'No se pudo conectar con la base de datos. ¿Está Docker Desktop en marcha? Prueba: docker compose up -d'
    exit 1
  }
  $flags = @('dev')
  if ($demoFlag) { $flags += '--demo' }
  if ($verboseFlag) { $flags += '--verbose' }
  & node $tsxCli $main @flags
  exit $LASTEXITCODE
}

# docker compose del stack completo: mismos ficheros y docker.env que scripts\start-system.ps1.
function Invoke-Compose([string[]]$ComposeArgs) {
  if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Write-Err 'No encuentro docker. Abre Docker Desktop o instálalo.'; return 1 }
  $base = @('compose', '-f', 'docker-compose.full.yml', '-f', 'docker-compose.gpu.yml')
  if (Test-Path -LiteralPath (Join-Path $root 'docker.env')) { $base += @('--env-file', 'docker.env') }
  else { Write-Host 'Aviso: no existe docker.env (cópialo de docker.env.example o ejecuta install).' -ForegroundColor Yellow }
  $global:LASTEXITCODE = 0
  & docker @base @ComposeArgs | Out-Host
  return $LASTEXITCODE
}

function Get-EnvValue([string]$Name, [string]$Default) {
  foreach ($f in @('.env', '.env.example')) {
    $p = Join-Path $root $f
    if (-not (Test-Path -LiteralPath $p)) { continue }
    $line = Get-Content -LiteralPath $p | Where-Object { $_ -match "^\s*$Name\s*=" } | Select-Object -First 1
    if ($line) {
      $v = (($line -replace "^\s*$Name\s*=", '').Trim()).Trim('"').Trim("'")
      if ($v) { return $v }
    }
  }
  return $Default
}

# --- Despacho ---------------------------------------------------------------------------------------------------
if ($Accion.StartsWith('-')) { $Resto = @($Accion) + $Resto; $Accion = '' }
$helpWords = @('help', '-h', '--help', '-?', '/?', '-help')
if ($Accion -eq '' -and @($Resto | Where-Object { $helpWords -contains $_.ToLowerInvariant() }).Count -gt 0) { Show-Help; exit 0 }
$act = $Accion.ToLowerInvariant()

if ($act -eq '' -or $act -eq 'dev') { Start-Dev $Resto ([bool]$PSBoundParameters['Verbose']) }
elseif ($helpWords -contains $act) { Show-Help; exit 0 }
elseif ($act -eq 'help:cli') { Invoke-Cli @('help') }
elseif ($act -eq 'start') { Invoke-Sibling 'start-system' $Resto }
elseif ($siblings -contains $act) { Invoke-Sibling $act $Resto }
elseif ($act -eq 'stop') { exit (Invoke-Compose @('down')) }
elseif ($act -eq 'logs') { exit (Invoke-Compose (@('logs', '-f', '--tail', '100') + $Resto)) }
elseif ($act -eq 'status') {
  $code = Invoke-Compose @('ps')
  if ((Test-Path -LiteralPath $tsxCli) -and (Test-Path -LiteralPath (Join-Path $root '.env'))) {
    Write-Host ''
    Write-Host 'Diagnóstico (cms doctor)' -ForegroundColor Cyan
    & node $tsxCli $main doctor
    if ($code -eq 0) { $code = $LASTEXITCODE }
  }
  exit $code
}
elseif ($act -eq 'panel') {
  $url = 'http://localhost:' + (Get-EnvValue 'API_PORT' '3100') + '/admin'
  Write-Host "Abriendo $url"
  Start-Process $url
  exit 0
}
elseif ($Accion.Contains(':') -or ($bareCli -contains $act)) { Invoke-Cli (@($Accion) + $Resto) }
else {
  Write-Err "Acción desconocida: $Accion"
  Show-Help
  exit 1
}
