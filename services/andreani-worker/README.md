# andreani-worker

Genera links de pago de **Andreani Pymes** con Playwright y los inserta en el pool `envios_andreani_links` (Supabase).

Misma arquitectura que `micorreo-worker`: HTTP + cola serial + artifacts en disco. Diferencias clave: **storageState persistido** y **Supabase service role** para el pool.

## Endpoints

| Método | Ruta | Auth | Body | Respuesta |
|--------|------|------|------|-----------|
| `GET` | `/health` | no | — | `{ ok, poolDisponibles, … }` |
| `POST` | `/generate` | Bearer / `x-api-key` | `{ count }` | `{ generated, urls, status }` |
| `POST` | `/refill` | Bearer / `x-api-key` | `{ min? }` (default 15) | genera la diferencia si faltan |
| `POST` | `/sync-labels` | Bearer / `x-api-key` | — | baja etiquetas Zebra nuevas, las enriquece y las guarda |

### Traer etiquetas (botón en Envíos)

```bash
$env:ANDREANI_HEADLESS="false"; npm run sync-labels:test
```

Hace falta correr `migration_envios_andreani_etiquetas.sql` en Supabase. Deduplica por tracking; no hay cron.

## Setup

```bash
cd services/andreani-worker
cp .env.example .env   # completar credenciales + Supabase
npm install
npm run playwright:install
```

### Probar 1 link (navegador visible)

```bash
# Windows PowerShell
$env:ANDREANI_HEADLESS="false"; npm run generate:test -- --count 1
```

Si el login tiene captcha/2FA: dejá la sesión abierta una vez; se guarda en `data/storage-state.json`.

### Servidor

```bash
npm run dev
# GET  http://localhost:8788/health
# POST http://localhost:8788/generate  -H "Authorization: Bearer …" -d "{\"count\":3}"
```

## Integración app

En la página Envíos, el botón **Generar más** llama a `VITE_ANDREANI_WORKER_URL` (ej. `http://127.0.0.1:8788`).

Cron sugerido (cada 6–12 h): `POST /refill { "min": 15 }`.

## Flujo UI

Ver `fixtures/FLOW.md`.

## Automático: etiquetas y seguimientos (8, 14 y 18 h)

`src/auto-sync.ts` corre `sync-labels` y después `sync-tracking` a las horas de
`ANDREANI_AUTO_SYNC_HOURS` (hora Argentina; sin configurar = `8,14,18`, `off` = apagado),
en la misma cola que los botones. Si falla (túnel caído) reintenta una vez a los 20 min.
Al final genera los links que hagan falta (`link-demand.ts`: un link por pedido Andreani sin link con sellos
en máquina o Hecho sin foto, menos los disponibles < 30 h; tope 30) y además revisa solo eso cada hora de
9 a 19 h (`ANDREANI_LINKS_HOURS`). El estado sale en `GET /jobs` y `GET /health` → `autoSync` (lo muestra el panel). ADR-031.

## Túnel oficina (sin pagar proxy)

Andreani bloquea la IP de Hetzner. Solución simple: desde la PC de la oficina
correr un túnel SSH que crea un SOCKS en el VPS saliendo por el WiFi de la oficina.

1. En Hetzner `.env`:
   ```env
   ANDREANI_PROXY_SERVER=socks5://127.0.0.1:11080
   ANDREANI_HEADLESS=false
   ```
2. En la PC de la oficina (Windows), doble click o:
   ```bat
   services\andreani-worker\scripts\office-tunnel.bat
   ```
   Dejar la ventana abierta. El mismo túnel lo usa el worker de Correo Argentino
   (`MICORREO_PROXY_SERVER`).
3. Probar:
   ```bash
   # en el VPS
   npm run probe:net
   curl -X POST http://127.0.0.1:8788/generate -H "Authorization: Bearer …" -d '{"count":1}'
   ```

El worker sigue en Hetzner; la oficina solo presta la IP.

### Varias PCs sin pisarse

El puerto `11080` del VPS lo puede tener **una sola conexión**. `office-tunnel.ps1`
ya no corta el túnel ajeno al arrancar: si otra PC lo tiene, queda **en espera**
reintentando cada 10 s y lo toma sola cuando la activa se apaga o se cae.
(`-Force` recupera el comportamiento viejo de cortar el túnel ajeno; necesita
una clave con consola en el VPS.)

Para que una PC caída de golpe no deje el puerto tomado, el VPS tiene que
cortar conexiones muertas (`/etc/ssh/sshd_config.d/60-alcohn-tunel.conf`):

```
ClientAliveInterval 15
ClientAliveCountMax 3
```

### PC con prioridad (selector de túnel)

Desde 2026-12-18 los workers no usan `11080` directo sino el **selector**
(`tunnel-chooser/`, pm2 `tunnel-chooser` en `/opt/tunnel-chooser`), que escucha
en `127.0.0.1:11090` y por cada conexión usa el primer túnel que responde:

1. `11081` → túnel propio de la PC con prioridad (hoy `DESKTOP-CAHF1EA`, la de
   Julian: ~280 KB/s contra ~44–115 KB/s del túnel compartido).
2. `11080` → túnel compartido de las demás PCs (respaldo automático si la PC con
   prioridad está apagada).

```env
ANDREANI_PROXY_SERVER=socks5://127.0.0.1:11090
MICORREO_PROXY_SERVER=socks5://127.0.0.1:11090
```

La PC con prioridad se instala con **clave propia** (no la compartida, que solo
puede abrir `11080`):

```powershell
powershell -ExecutionPolicy Bypass -File services\andreani-worker\scripts\install-office-tunnel.ps1 -RemoteSocksPort 11081
```

y la línea de `C:\ProgramData\AlcohnTunel\autorizar-en-vps.txt` se agrega al
`~/.ssh/authorized_keys` del VPS (permite solo abrir `127.0.0.1:11081`).
Para cambiar de PC con prioridad: desinstalar en la vieja (`-Uninstall`), sacar su
línea del VPS e instalar en la nueva.

### Como servicio (PCs fijas de la oficina)

Solo en PCs **fijas de la oficina**: el túnel sale por la IP de donde esté la PC.

**Instalar en una PC:** doble clic en **`InstalarTunelAlcohn.exe`** → "Sí" en el
aviso de Windows → cartel con el resultado (`ACTIVO` o `EN ESPERA`). Nada más.
Si el usuario no es administrador, Windows pide la contraseña de un administrador.

El `.exe` registra la tarea **"Alcohn - Tunel oficina"**: corre como SYSTEM al
prender la PC (sin iniciar sesión), sin ventana, se reconecta sola y Windows la
relanza si el script muere. Archivos en `C:\ProgramData\AlcohnTunel`:
`tunel.log` (cambios de estado), `estado.txt` (`activo` desde esa hora, `espera`
o `sin-conexion` con la hora del último intento). Registro de la instalación en
`%TEMP%\AlcohnTunel-instalacion.log`. Correrlo de nuevo actualiza la instalación.

**Clave compartida.** El `.exe` trae adentro una clave del túnel
(`alcohn-tunel-compartida`) autorizada en el VPS solo para abrir el túnel en
`127.0.0.1:11080`: sin consola ni otros puertos. Por eso no hay que autorizar
cada PC. Contras aceptadas: quien copie el `.exe` puede ocupar el túnel cuando
ninguna PC de la oficina lo tiene, y revocar es para todas (clave nueva + reinstalar).

⚠️ **El `.exe` y la clave privada NO van al repositorio.** Se guardan en un lugar
privado del equipo. Para rearmarlo (por ejemplo, si cambian los scripts):

```powershell
powershell -ExecutionPolicy Bypass -File services\andreani-worker\scripts\build-tunnel-installer.ps1 -KeyFile <carpeta privada>\tunel_ed25519 -OutDir <carpeta privada>
```

Compila `scripts/tunnel-installer/InstalarTunel.cs` con el `csc.exe` de .NET
Framework (viene con Windows); se rehúsa a escribir dentro del repo.

**Rotar la clave** (si se filtra el `.exe`): generar una nueva con `ssh-keygen`
(ver `build-tunnel-installer.ps1`), autorizarla, rearmar el `.exe`, reinstalar en
las PCs y revocar la vieja:

```powershell
powershell -ExecutionPolicy Bypass -File services\andreani-worker\scripts\authorize-office-tunnel.ps1 -List
powershell -ExecutionPolicy Bypass -File services\andreani-worker\scripts\authorize-office-tunnel.ps1 -Revoke alcohn-tunel-compartida
```

Desinstalar en una PC: `install-office-tunnel.ps1 -Uninstall` (como admin).
`install-office-tunnel.ps1` sin clave al lado genera una clave propia de la PC,
que hay que autorizar con `authorize-office-tunnel.ps1 -KeyLineFile`.
