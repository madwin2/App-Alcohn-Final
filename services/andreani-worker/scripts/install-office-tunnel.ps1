# Instala el túnel de la oficina como tarea de Windows en ESTA PC:
#  - arranca al prender la PC (sin que nadie inicie sesión) y sin ventana,
#  - se reconecta solo si se cae, y Windows lo relanza si el script muere,
#  - si otra PC ya tiene el túnel, esta queda en espera (no se pisan).
#
# Solo para PCs FIJAS de la oficina (el túnel sale por la IP de donde esté la PC).
#
# Dos modos de clave:
#  - CLAVE COMPARTIDA (lo normal): si junto a este script hay un archivo
#    "tunel_ed25519", se usa ese. Es lo que trae InstalarTunelAlcohn.exe
#    (ver build-tunnel-installer.ps1): la clave ya está autorizada en el VPS,
#    así que la PC queda andando sin más pasos.
#  - CLAVE PROPIA: si no hay clave al lado, genera una para esta PC y hay que
#    autorizarla en el VPS (authorize-office-tunnel.ps1).
#
# Uso: doble clic en InstalarTunelAlcohn.exe, o
#   powershell -ExecutionPolicy Bypass -File install-office-tunnel.ps1 [-Uninstall | -Status]
# Si no se corre como Administrador, pide permiso a Windows (aviso de UAC).

param(
  [switch]$Uninstall,
  [switch]$Status,
  [switch]$Gui,          # avisos en ventanas (lo usa el .exe, que no tiene consola)
  [string]$HetznerHost = "188.245.218.22",
  [int]$RemoteSocksPort = 11080
)

$ErrorActionPreference = "Stop"
$TaskName = "Alcohn - Tunel oficina"
$Dir = Join-Path $env:ProgramData "AlcohnTunel"
$Key = Join-Path $Dir "tunel_ed25519"
$KnownHosts = Join-Path $Dir "known_hosts"
$Log = Join-Path $Dir "tunel.log"
$Estado = Join-Path $Dir "estado.txt"
$Script = Join-Path $Dir "office-tunnel.ps1"
$AuthLine = Join-Path $Dir "autorizar-en-vps.txt"
$BundledKey = Join-Path $PSScriptRoot "tunel_ed25519"

# Registro de la instalación (para diagnosticar si algo falla): %TEMP%\AlcohnTunel-instalacion.log
try { Start-Transcript -Path (Join-Path $env:TEMP "AlcohnTunel-instalacion.log") -Append -Force | Out-Null } catch { }
Write-Host ("Inicio: admin={0} gui={1} carpeta={2} clave_incluida={3}" -f `
  ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator), `
  [bool]$Gui, $PSScriptRoot, (Test-Path $BundledKey))

function Show-Msg([string]$text, [string]$kind = "Information") {
  if ($Gui) {
    Add-Type -AssemblyName System.Windows.Forms
    [void][System.Windows.Forms.MessageBox]::Show($text, "Túnel Alcohn", "OK", $kind)
  } else {
    Write-Host $text
  }
}

if ($Status) {
  $t = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  if (-not $t) { Write-Host "No instalado en esta PC."; exit 0 }
  Write-Host ("Tarea: {0}" -f $t.State)
  if (Test-Path $Estado) { Write-Host ("Estado: {0}" -f (Get-Content $Estado -Raw).Trim()) }
  if (Test-Path $Log) { Write-Host "--- últimas líneas de $Log"; Get-Content $Log -Tail 10 }
  exit 0
}

# --- Pedir permisos de administrador si hace falta (aviso de UAC) ---
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  $a = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$PSCommandPath`" -HetznerHost $HetznerHost -RemoteSocksPort $RemoteSocksPort"
  if ($Uninstall) { $a += " -Uninstall" }
  if ($Gui) { $a += " -Gui" }
  try {
    $p = Start-Process powershell.exe -Verb RunAs -ArgumentList $a -PassThru -Wait
    exit $p.ExitCode
  } catch {
    Show-Msg "No se instaló: hace falta aceptar el aviso de Windows (permisos de administrador)." "Warning"
    exit 1
  }
}

function Stop-TunnelProcesses {
  # Corta instancias que hayan quedado corriendo desde la carpeta del servicio
  # (nunca este mismo proceso).
  Get-CimInstance Win32_Process -Filter "Name='powershell.exe' OR Name='ssh.exe'" |
    Where-Object { $_.ProcessId -ne $PID -and (
      ($_.Name -eq 'powershell.exe' -and $_.CommandLine -like "*-File `"$Script`"*") -or
      ($_.Name -eq 'ssh.exe' -and $_.CommandLine -like "*$Key*")) } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

try {
  if ($Uninstall) {
    Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    Stop-TunnelProcesses
    Remove-Item $Dir -Recurse -Force -ErrorAction SilentlyContinue
    Show-Msg "Túnel desinstalado de $env:COMPUTERNAME."
    exit 0
  }

  # --- OpenSSH Client (viene con Windows 10/11; si falta, se instala) ---
  if (-not (Get-Command ssh -ErrorAction SilentlyContinue)) {
    $cap = Get-WindowsCapability -Online -Name "OpenSSH.Client*" | Select-Object -First 1
    if ($cap) { Add-WindowsCapability -Online -Name $cap.Name | Out-Null }
    $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine")
    if (-not (Get-Command ssh -ErrorAction SilentlyContinue)) {
      throw "Falta OpenSSH Client y no se pudo instalar solo. Configuración → Aplicaciones → Características opcionales → OpenSSH Client."
    }
  }

  New-Item -ItemType Directory -Force $Dir | Out-Null
  Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  Stop-TunnelProcesses
  Copy-Item (Join-Path $PSScriptRoot "office-tunnel.ps1") $Script -Force

  $shared = Test-Path $BundledKey
  if ($shared) {
    # Clave compartida que trae el instalador (ya autorizada en el VPS).
    if (Test-Path $Key) { & icacls $Key /reset | Out-Null }
    Copy-Item $BundledKey $Key -Force
    Remove-Item "$Key.pub", $AuthLine -Force -ErrorAction SilentlyContinue
  } elseif (-not (Test-Path $Key)) {
    # Clave propia de esta PC. PS 5.1 descarta argumentos vacíos: '""' = sin passphrase.
    & ssh-keygen -q -t ed25519 -N '""' -C "alcohn-tunel-$env:COMPUTERNAME" -f $Key
    if (-not (Test-Path $Key)) { throw "No se pudo generar la clave en $Key" }
  }

  # OpenSSH de Windows rechaza claves privadas que otros usuarios pueden leer.
  # La tarea corre como SYSTEM: dueño SYSTEM, acceso solo SYSTEM y Administradores.
  # /reset borra permisos explícitos (ssh-keygen deja uno para quien la creó).
  & icacls $Key /reset | Out-Null
  & icacls $Key /inheritance:r /grant:r "*S-1-5-18:F" "*S-1-5-32-544:F" | Out-Null
  & icacls $Key /setowner "*S-1-5-18" | Out-Null

  if (-not $shared) {
    # Clave que quedó de una instalación anterior sin su .pub: se reconstruye.
    if (-not (Test-Path "$Key.pub")) {
      $derived = (& ssh-keygen -y -f $Key) -join ''
      if (-not $derived) { throw "No se pudo leer la clave $Key (borrala y volvé a instalar)." }
      Set-Content -Path "$Key.pub" -Value "$derived alcohn-tunel-$env:COMPUTERNAME" -Encoding ASCII
    }
    $pub = (Get-Content "$Key.pub" -Raw).Trim()
    $line = "restrict,port-forwarding,permitlisten=`"127.0.0.1:$RemoteSocksPort`",permitopen=`"127.0.0.1:1`",command=`"/bin/false`" $pub"
    Set-Content -Path $AuthLine -Value $line -Encoding ASCII
  }

  $taskArgs = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Script`"" +
    " -HetznerHost $HetznerHost -RemoteSocksPort $RemoteSocksPort" +
    " -IdentityFile `"$Key`" -KnownHostsFile `"$KnownHosts`" -LogFile `"$Log`""
  $action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $taskArgs
  $triggers = @(
    (New-ScheduledTaskTrigger -AtStartup),
    # Respaldo: si por algo no está corriendo, cada 5 min la vuelve a lanzar
    # (MultipleInstances IgnoreNew evita duplicados).
    (New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5))
  )
  $principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest
  $settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
    -ExecutionTimeLimit ([TimeSpan]::Zero) `
    -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
    -MultipleInstances IgnoreNew

  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
  Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $triggers -Principal $principal `
    -Settings $settings -Description "Túnel SOCKS de la oficina para Andreani y Correo Argentino (ver services/andreani-worker/README.md)" | Out-Null
  Remove-Item $Estado -Force -ErrorAction SilentlyContinue
  Start-ScheduledTask -TaskName $TaskName

  if (-not $shared) {
    Show-Msg ("Túnel instalado en $env:COMPUTERNAME, pero FALTA autorizar su clave en el VPS.`n" +
      "La línea está en $AuthLine (ver authorize-office-tunnel.ps1). Mientras tanto reintenta solo.") "Warning"
    exit 0
  }

  # Esperar el primer intento para contar cómo quedó.
  $deadline = (Get-Date).AddSeconds(30)
  while ((Get-Date) -lt $deadline -and -not (Test-Path $Estado)) { Start-Sleep -Seconds 1 }
  $est = if (Test-Path $Estado) { ((Get-Content $Estado -Raw).Trim() -split ' ')[2] } else { "" }
  switch ($est) {
    "activo" { Show-Msg "Listo. El túnel quedó ACTIVO en esta PC ($env:COMPUTERNAME).`nArranca solo cada vez que se prende la PC." }
    "espera" { Show-Msg "Listo. Otra PC de la oficina ya tiene el túnel: esta quedó EN ESPERA y lo toma sola si aquella se apaga.`nArranca solo cada vez que se prende la PC." }
    default  { Show-Msg ("Quedó instalado, pero todavía no se pudo conectar con el servidor (¿hay internet?). Sigue reintentando solo.`n" +
                         "Detalle en $Log") "Warning" }
  }
  exit 0
} catch {
  Show-Msg ("No se pudo instalar el túnel:`n" + $_.Exception.Message) "Error"
  exit 1
}
