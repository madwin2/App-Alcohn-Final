# Túnel oficina → Hetzner: crea un SOCKS en el VPS que sale por ESTE WiFi.
# Lo usan Andreani (ANDREANI_PROXY_SERVER) y Correo Argentino (MICORREO_PROXY_SERVER).
#
# Varias PCs pueden correrlo a la vez SIN pisarse: el puerto del VPS lo puede
# tener una sola conexión. La primera PC que llega lo toma; las demás quedan en
# espera reintentando y la toman solas cuando la activa se apaga o se cae.
#
# Uso manual (ventana abierta):
#   powershell -ExecutionPolicy Bypass -File scripts\office-tunnel.ps1
# Como servicio (arranca con Windows): ver install-office-tunnel.ps1
#
# -Force corta el túnel de otra PC y toma el turno (requiere una clave con shell
#  en el VPS; las claves de servicio solo pueden abrir el túnel).

param(
  [string]$HetznerHost = "188.245.218.22",
  [string]$User = "root",
  [int]$RemoteSocksPort = 11080,
  [string]$IdentityFile = "$env:USERPROFILE\.ssh\id_rsa",
  [string]$KnownHostsFile = "",
  [string]$LogFile = "",
  [int]$RetryBusySeconds = 10,
  [int]$RetryDownSeconds = 5,
  [switch]$Force
)

$ErrorActionPreference = "Continue"

function Write-Log([string]$msg, [string]$color = "Gray") {
  $line = "[{0}] {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $msg
  if ($LogFile) {
    try {
      # Rotación simple: si pasa 1 MB, se guarda como .old y arranca de cero.
      if ((Test-Path $LogFile) -and ((Get-Item $LogFile).Length -gt 1MB)) {
        Move-Item $LogFile "$LogFile.old" -Force
      }
      Add-Content -Path $LogFile -Value $line -Encoding UTF8
    } catch { }
  } else {
    Write-Host $line -ForegroundColor $color
  }
}

# estado.txt (junto al log): se reescribe en cada intento -> sirve para saber si está vivo.
function Write-Estado([string]$estado) {
  if (-not $LogFile) { return }
  try {
    $f = Join-Path (Split-Path $LogFile -Parent) "estado.txt"
    Set-Content -Path $f -Encoding UTF8 -Value ("{0} {1} {2}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $estado, $env:COMPUTERNAME)
  } catch { }
}

if (-not (Get-Command ssh -ErrorAction SilentlyContinue)) {
  Write-Log "No está instalado OpenSSH Client. En Windows: Configuración → Aplicaciones → Características opcionales → OpenSSH Client." "Red"
  exit 1
}

$common = @(
  "-o", "BatchMode=yes",
  "-o", "ConnectTimeout=15",
  "-o", "StrictHostKeyChecking=accept-new",
  "-i", $IdentityFile
)
if ($KnownHostsFile) { $common += @("-o", "UserKnownHostsFile=$KnownHostsFile") }

if (-not $LogFile) {
  Write-Host ""
  Write-Host "=== Túnel oficina (Andreani / Correo Argentino) ===" -ForegroundColor Cyan
  Write-Host "VPS:   ${User}@${HetznerHost}"
  Write-Host "SOCKS: 127.0.0.1:${RemoteSocksPort} en el VPS (sale por este WiFi)"
  Write-Host "Si otra PC ya tiene el túnel, esta queda en espera y lo toma si aquella se cae."
  Write-Host "Ctrl+C para cortar."
  Write-Host ""
}

if ($Force) {
  Write-Log "-Force: cortando el túnel que tenga el puerto $RemoteSocksPort en el VPS..." "DarkGray"
  & ssh @common "${User}@${HetznerHost}" "fuser -k ${RemoteSocksPort}/tcp 2>/dev/null; true" 2>$null | Out-Null
  Start-Sleep -Seconds 1
}

$sshExe = (Get-Command ssh).Source
$tunnelArgs = $common + @(
  "-N", "-n",
  "-o", "ExitOnForwardFailure=yes",
  "-o", "ServerAliveInterval=15",
  "-o", "ServerAliveCountMax=3",
  "-R", "127.0.0.1:${RemoteSocksPort}",
  "${User}@${HetznerHost}"
)

# Start-Process (PS 5.1) une los argumentos con espacios: citar los que los tengan.
$tunnelArgLine = ($tunnelArgs | ForEach-Object { if ($_ -match '\s') { '"' + $_ + '"' } else { $_ } }) -join ' '

$state = ""   # "", "activo", "espera", "caido"
while ($true) {
  $started = Get-Date
  $err = ""
  try {
    # Process directo (no Start-Process): como SYSTEM, sin consola, Start-Process se colgaba.
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $sshExe
    $psi.Arguments = $tunnelArgLine
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.RedirectStandardInput = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $p = [System.Diagnostics.Process]::Start($psi)
    $p.StandardInput.Close()
    $outTask = $p.StandardOutput.ReadToEndAsync()
    $errTask = $p.StandardError.ReadToEndAsync()
    # Si en 8 s sigue vivo, el puerto es nuestro: somos la PC activa.
    if (-not $p.WaitForExit(8000)) {
      if ($state -ne "activo") { Write-Log "Túnel ACTIVO en esta PC ($env:COMPUTERNAME)." "Green" }
      $state = "activo"
      Write-Estado "activo"
    }
    $p.WaitForExit()
    $code = $p.ExitCode
    $err = $errTask.Result
  } catch {
    $code = -1
    $err = $_.ToString()
  }
  if (-not $err) { $err = "" }
  $err = ($err -replace "\s+", " ").Trim()

  if ($err -match "remote port forwarding failed") {
    if ($state -ne "espera") {
      Write-Log "Otra PC tiene el túnel. Esta queda en ESPERA (reintenta cada ${RetryBusySeconds}s)." "DarkYellow"
    }
    $state = "espera"
    Write-Estado "espera"
    Start-Sleep -Seconds $RetryBusySeconds
    continue
  }

  $wasActive = ($state -eq "activo")
  $mins = [math]::Round(((Get-Date) - $started).TotalMinutes, 1)
  if ($wasActive) {
    Write-Log "Túnel caído tras $mins min (exit $code). $err Reintento en ${RetryDownSeconds}s..." "Red"
  } elseif ($state -ne "caido") {
    Write-Log "No se pudo conectar (exit $code). $err Reintento en ${RetryDownSeconds}s..." "Red"
  }
  $state = "caido"
  Write-Estado "sin-conexion"
  Start-Sleep -Seconds $RetryDownSeconds
}
