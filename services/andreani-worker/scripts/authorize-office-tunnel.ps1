# Autoriza en el VPS la clave del túnel de una PC de la oficina.
# Correr desde una PC que ya tenga acceso root al VPS (clave en ~/.ssh/id_rsa).
#
#   powershell -ExecutionPolicy Bypass -File authorize-office-tunnel.ps1 -KeyLineFile \\PC-X\...\autorizar-en-vps.txt
#   powershell -ExecutionPolicy Bypass -File authorize-office-tunnel.ps1 -List
#   powershell -ExecutionPolicy Bypass -File authorize-office-tunnel.ps1 -Revoke alcohn-tunel-PC-X
#
# La línea (la arma install-office-tunnel.ps1) limita la clave a abrir el túnel:
# no da consola ni permite otro puerto.

param(
  [string]$KeyLineFile = "",
  [string]$KeyLine = "",
  [switch]$List,
  [string]$Revoke = "",
  [string]$HetznerHost = "188.245.218.22",
  [string]$User = "root",
  [string]$IdentityFile = "$env:USERPROFILE\.ssh\id_rsa"
)

$ErrorActionPreference = "Stop"
$target = "${User}@${HetznerHost}"
$base = @("-o", "BatchMode=yes", "-o", "ConnectTimeout=15", "-i", $IdentityFile, $target)

if ($List) {
  & ssh @base "grep -o 'alcohn-tunel-[^ ]*' ~/.ssh/authorized_keys || echo '(ninguna clave de túnel)'"
  exit $LASTEXITCODE
}

if ($Revoke) {
  if ($Revoke -notmatch '^alcohn-tunel-[A-Za-z0-9_.-]+$') { throw "Nombre inválido: $Revoke" }
  & ssh @base "cp ~/.ssh/authorized_keys ~/.ssh/authorized_keys.bak && grep -v ' $Revoke`$' ~/.ssh/authorized_keys.bak > ~/.ssh/authorized_keys; grep -c . ~/.ssh/authorized_keys"
  if ($LASTEXITCODE -ne 0) { throw "Falló (exit $LASTEXITCODE): no se revocó nada." }
  Write-Host "Revocada $Revoke (backup en ~/.ssh/authorized_keys.bak)."
  exit 0
}

if ($KeyLineFile) { $KeyLine = (Get-Content $KeyLineFile -Raw) }
$KeyLine = ($KeyLine -replace "[\r\n]", "").Trim()
if ($KeyLine -notmatch '^restrict,port-forwarding,permitlisten="127\.0\.0\.1:\d+",permitopen="127\.0\.0\.1:1",command="/bin/false" ssh-ed25519 [A-Za-z0-9+/=]+ alcohn-tunel-[A-Za-z0-9_.-]+$') {
  throw "La línea no tiene el formato esperado (debe venir de install-office-tunnel.ps1)."
}
$blob = ($KeyLine -split ' ')[2]
$name = ($KeyLine -split ' ')[3]

# Va en base64: PowerShell 5.1 come las comillas de los argumentos de ssh.
$b64 = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes($KeyLine))
$remote = "set -e; grep -qF '$blob' ~/.ssh/authorized_keys && { echo 'Ya estaba autorizada.'; exit 0; }; " +
  "cp ~/.ssh/authorized_keys ~/.ssh/authorized_keys.bak; " +
  "{ echo $b64 | base64 -d; printf '\n'; } >> ~/.ssh/authorized_keys; echo 'Autorizada.'"
& ssh @base $remote
if ($LASTEXITCODE -ne 0) { throw "Falló (exit $LASTEXITCODE)." }
Write-Host "$name lista. El servicio de esa PC se conecta solo en el próximo reintento."
