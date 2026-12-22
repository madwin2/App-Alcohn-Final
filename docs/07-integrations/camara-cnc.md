# Cámara de la CNC en vivo

| | |
|---|---|
| Para qué | Ver la CNC Chica en vivo desde la app (`/camara`). **Solo ver**: no cambia estados ni avisa nada |
| Código | `src/components/camara/CamaraEnVivo.tsx`, `services/cnc-camara/vivo.py` (PC del taller), `services/cnc-camara/relay/` (VPS) |
| Acceso | Usuarios de la app con cuenta `APROBADO` |
| Depende de | PC del taller (DESKTOP-CAHF1EA) prendida, su túnel 11081 y la cámara en el WiFi |
| Instalación | [`services/cnc-camara/README.md`](../../services/cnc-camara/README.md) |

Decisión del dueño (2026-12-22): por ahora se usa la PC de la oficina que está siempre prendida, con arranque automático como el túnel; primero ver en vivo y después la detección (Haciendo/Hecho automáticos, POL-100).

Entre la PC y el VPS el video viaja por una sola conexión continua, no pedido por pedido: medido el 2026-12-22, cada pedido por el túnel tarda ~2 s y el video de a segmentos no llegaba a tiempo.

Se reusa el túnel existente, en vez de abrir puertos o contratar un servicio de video. Consecuencia: mientras alguien mira usa ~100 KB/s de esa conexión, por eso la conversión se apaga sola a los 30 s sin espectadores y al ocultar la pestaña.

| Mensaje en pantalla | Causa |
|---|---|
| No se puede llegar a la PC del taller | PC apagada, túnel caído o tarea "Alcohn - Camara CNC en vivo" detenida |
| La cámara no responde | Cámara desenchufada o sin WiFi |
