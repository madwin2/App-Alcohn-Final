# ADR-031 · Andreani en automático: etiquetas, seguimientos y links

Fecha: 2026-12-11. Estado: **implementada**; worker desplegado en `/opt/andreani-worker` el 2026-12-11 (solo los archivos de este cambio: el VPS tiene diferencias propias en etiquetas/PDF que no están en el repo; respaldo en `/opt/andreani-worker-backup-20261211-1320`). El panel (línea "Automático …") sale con el próximo deploy de la app.

## Problema

"Traer etiquetas" y "Actualizar seguimientos" eran solo botones porque el túnel de la oficina se abría a mano y a veces se caía ([Q-AND-005](../14-open-questions/envios.md#q-and-005)). Desde el 2026-12-11 el túnel corre como **servicio de Windows** en las PCs fijas de la oficina y queda siempre activo (`InstalarTunelAlcohn.exe`, ver `services/andreani-worker/README.md`). Si nadie toca los botones, los pedidos que Andreani ya recibió tardan en pasar a `Despachado` y el cliente recibe el seguimiento tarde.

## Decisión (pedido del dueño, 2026-12-11)

- El **andreani-worker** (VPS) corre solo, a las **8, 14 y 18 h (hora Argentina), todos los días**: "Traer etiquetas" (que primero revisa los links, [ADR-029](ADR-029-revision-de-links-andreani.md)) y después "Actualizar seguimientos". Código: `services/andreani-worker/src/auto-sync.ts`.
- **Links según lo que se está fabricando** (pedido del dueño, 2026-12-11: "si hay 10 sellos haciéndose y tenemos 5 links, traer 5 más; si además hay 2 hechos sin foto, 12"): al final de cada corrida, un link por **pedido** Andreani sin link asignado cuyos sellos/abecedarios están todos en máquina o terminados (Haciendo, Retocar, Verificar, Hecho) y al menos uno todavía no tiene foto; se genera la diferencia con los disponibles de menos de 30 h (tope 30 por corrida). Se cuenta por pedido porque el link es por envío (un pedido con 2 sellos usa 1 link). Código: `link-demand.ts`, `runLinksForDemandJob`.
- Además, **cada hora de 9 a 19 h** (salvo 14 y 18) se revisa solo eso: consulta la base y entra al portal únicamente si faltan links (`ANDREANI_LINKS_HOURS`). Así un sello que pasa a Haciendo a las 9 tiene link antes de la foto: si el pool está vacío al mandar la foto, el mensaje del link no sale (WF-07 paso 2).
- Horario configurable con `ANDREANI_AUTO_SYNC_HOURS`; sin configurar = `8,14,18`; `off` = apagado.
- Usa la misma **cola serial** que los botones: si alguien toca un botón mientras corre, espera su turno.
- Si "Traer etiquetas" falla (casi siempre túnel caído), no intenta seguimientos y **reintenta una vez a los 20 min**. Una nueva hora programada cancela el reintento pendiente.
- A las horas automáticas no corre además la revisión de links suelta (`ANDREANI_CHECK_LINKS_HOURS`): ya va adentro.
- El panel de etiquetas muestra "Automático 8, 14 y 18 h · próxima … · última … ✓/✗" (de `GET /jobs` → `autoSync`) y recarga la lista cuando termina una corrida.

## Alternativas descartadas

- **pg_cron / Vercel cron llamando a los endpoints**: suma una pieza más y un secreto más; el worker ya tenía un reloj (`check-links-schedule.ts`) y la cola.
- **Correr todo cada hora**: más carga sobre el portal (login + Playwright) sin necesidad; tres veces cubren la mañana, el mediodía y el cierre. Los links sí se revisan cada hora porque la cuenta es en la base y solo entra al portal si faltan.
- **Contar por sello** (como se planteó el ejemplo): sobraría un link por cada sello extra del mismo pedido.
- **Pool fijo** (`/refill` a 15): no sigue a la producción; sobran links que vencen a las 30 h o faltan en días cargados.

## Consecuencias

- Un pedido puede pasar a `Despachado` sin que nadie toque nada → WhatsApp de seguimiento al cliente por el trigger de siempre, a esas horas (también sábados y domingos si hubiera cambios).
- Si un pedido queda más de 30 h en máquina, su link de pool vence y se genera otro (los vencidos se purgan solos).
- El estado de la última corrida vive en memoria del worker: si se reinicia, el panel no muestra la última hasta la próxima corrida.
- Actualizados: [WF-07](../03-workflows/WF-07-envio-andreani.md), [andreani](../07-integrations/andreani.md), [cron](../08-automations/cron.md), [manual ch. 7](../manual/07-envios.md), changelog #91.
