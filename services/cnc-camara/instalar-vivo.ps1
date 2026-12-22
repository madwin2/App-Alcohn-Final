# Instala el video en vivo de la cámara como tarea de Windows en ESTA PC:
# arranca al prender la PC (sin iniciar sesión), sin ventana, y se relanza si se cae.
#
#   powershell -ExecutionPolicy Bypass -File instalar-vivo.ps1 [-Uninstall]
#
# Pide permisos de administrador (aviso de Windows) solo para registrar la tarea;
# el servicio corre con el usuario común, sin privilegios.

param([switch]$Uninstall, [string]$Usuario = "$env:USERDOMAIN\$env:USERNAME")

$ErrorActionPreference = "Stop"
$TaskName = "Alcohn - Camara CNC en vivo"
$Python = Join-Path $PSScriptRoot ".venv\Scripts\python.exe"
$Script = Join-Path $PSScriptRoot "vivo.py"

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  $a = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$PSCommandPath`" -Usuario `"$Usuario`""
  if ($Uninstall) { $a += " -Uninstall" }
  $p = Start-Process powershell.exe -Verb RunAs -ArgumentList $a -PassThru -Wait
  exit $p.ExitCode
}

if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
  Stop-ScheduledTask -TaskName $TaskName
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
}
if ($Uninstall) { exit 0 }

if (-not (Test-Path $Python)) { throw "Falta $Python (ver README.md)" }

$action = New-ScheduledTaskAction -Execute $Python -Argument "`"$Script`"" -WorkingDirectory $PSScriptRoot
$triggers = @(
  (New-ScheduledTaskTrigger -AtStartup),
  # Respaldo: si no está corriendo, cada 5 min se vuelve a lanzar (IgnoreNew evita duplicados).
  (New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5))
)
$principal = New-ScheduledTaskPrincipal -UserId $Usuario -LogonType S4U -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
  -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $triggers -Principal $principal -Settings $settings `
  -Description "Video en vivo de la CNC para la app (services/cnc-camara/README.md)" | Out-Null
Start-ScheduledTask -TaskName $TaskName
