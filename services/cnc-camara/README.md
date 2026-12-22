# cnc-camara — Cámara de la CNC Chica

## Video en vivo en la app (`/camara`)

```
cámara (RTSP H.265) → vivo.py en la PC del taller (H.264/HLS, 127.0.0.1:8795)
  → túnel de la oficina (SOCKS 11081) → relay en el VPS (127.0.0.1:8791, valida usuario)
  → https://webhook.alcohncnc.com/camara/ → pantalla Cámara
```

- Entre la PC y el VPS hay **una sola conexión continua** (`/camara/flujo`): por el túnel cada pedido nuevo tarda ~2 s, y pidiendo segmento por segmento el video se cortaba. El relay guarda los últimos ~20 s en memoria y arma la lista HLS.
- Convierte **solo mientras alguien mira** (se apaga a los 30 s). Gasta ~100 KB/s del túnel que comparten Andreani y MiCorreo; varios espectadores no lo multiplican.
- La cámara no queda expuesta: la PC solo escucha en `127.0.0.1` y el relay exige sesión de la app con cuenta `APROBADO`.
- Si la cámara cambia de IP, `vivo.py` la ubica por MAC.

### PC del taller

1. `camara.env` (no va al repo): `CAM_IP`, `CAM_USER`, `CAM_PASS`, `CAM_MAC`. Opcionales: `VIVO_PUERTO` (8795), `VIVO_KBPS` (800), `VIVO_ALTO` (720).
2. `python -m venv .venv` y `.venv\Scripts\pip install -r requirements.txt`
3. `powershell -ExecutionPolicy Bypass -File instalar-vivo.ps1` → tarea "Alcohn - Camara CNC en vivo" (arranca con Windows). `-Uninstall` la saca. Registro: `vivo.log`.

El relay usa el túnel **11081**, el de la PC con prioridad (DESKTOP-CAHF1EA): el servicio tiene que correr en esa misma PC.

### VPS (`/opt/camara-relay`, pm2 `camara-relay`)

`relay/index.js`, sin dependencias. Variables: `SUPABASE_URL`, `SUPABASE_ANON_KEY`; opcionales `RELAY_PORT` (8791), `RELAY_SOCKS_PORT` (11081; 0 = sin túnel, para probar local), `RELAY_CAM_PORT` (8795).

nginx, dentro del `server` 443 de `webhook.alcohncnc.com`:

```nginx
location /camara/ {
    proxy_pass http://127.0.0.1:8791;
    proxy_read_timeout 40s;
}
```

La app usa esa URL; `VITE_CAMARA_URL` la cambia para probar local.

## Detección (en prueba, no conectada a la app)

`detector2.py` y las herramientas de análisis de video. No tocan Supabase ni estados de sellos.
