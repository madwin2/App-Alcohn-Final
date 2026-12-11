# Arma InstalarTunelAlcohn.exe: instalador de doble clic para las PCs fijas de la oficina.
# Lleva adentro la CLAVE COMPARTIDA del túnel (ya autorizada en el VPS), así que
# la PC queda andando sin autorizar nada: doble clic → "Sí" en el aviso de Windows.
# Se compila con csc.exe de .NET Framework (viene con Windows): tunnel-installer\InstalarTunel.cs
#
# ⚠️ El .exe y la clave NO van al repositorio: contienen la clave privada.
#    Guardarlos en un lugar privado del equipo.
#
# Uso:
#   powershell -ExecutionPolicy Bypass -File build-tunnel-installer.ps1 `
#     -KeyFile C:\ruta\privada\tunel_ed25519 -OutDir C:\ruta\privada
#
# La clave compartida se crea una sola vez:
#   ssh-keygen -t ed25519 -N '""' -C alcohn-tunel-compartida -f C:\ruta\privada\tunel_ed25519
# y se autoriza con authorize-office-tunnel.ps1, con la misma línea que arma
# install-office-tunnel.ps1 (restrict, solo permitlisten 127.0.0.1:11080, sin consola).

param(
  [Parameter(Mandatory = $true)][string]$KeyFile,
  [Parameter(Mandatory = $true)][string]$OutDir,
  [string]$Name = "InstalarTunelAlcohn.exe"
)

$ErrorActionPreference = "Stop"
if (-not (Test-Path $KeyFile)) { throw "No existe la clave: $KeyFile" }
$repo = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..")).Path
$outFull = [IO.Path]::GetFullPath($OutDir)
if ($outFull.StartsWith($repo, [StringComparison]::OrdinalIgnoreCase)) {
  throw "OutDir está dentro del repositorio ($repo). El .exe lleva la clave privada: ponelo afuera."
}
New-Item -ItemType Directory -Force $outFull | Out-Null

$csc = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) { $csc = Join-Path $env:WINDIR "Microsoft.NET\Framework\v4.0.30319\csc.exe" }
if (-not (Test-Path $csc)) { throw "No se encontró csc.exe (.NET Framework 4)." }

$src = Join-Path $PSScriptRoot "tunnel-installer"
$target = Join-Path $outFull $Name
$keyFull = (Resolve-Path $KeyFile).Path
$cscArgs = @(
  "/nologo", "/target:winexe", "/optimize+",
  "/out:$target",
  "/win32manifest:$(Join-Path $src 'app.manifest')",
  "/reference:System.Windows.Forms.dll",
  "/resource:$(Join-Path $PSScriptRoot 'install-office-tunnel.ps1'),install-office-tunnel.ps1",
  "/resource:$(Join-Path $PSScriptRoot 'office-tunnel.ps1'),office-tunnel.ps1",
  "/resource:$keyFull,tunel_ed25519",
  (Join-Path $src "InstalarTunel.cs")
)
if (Test-Path $target) { Remove-Item $target -Force }
& $csc @cscArgs
if ($LASTEXITCODE -ne 0 -or -not (Test-Path $target)) { throw "csc falló (exit $LASTEXITCODE)." }
Write-Host "Listo: $target"
