# Bot de WhatsApp

> ⚠️ El bot **no está en este repositorio**: corre en el VPS de Hetzner y envía usando **plantillas de Meta** (utilidad y marketing) cargadas por Julián. Hoy solo envía lo que dispara la app; hay un agente conversacional ("Francisco") **desactivado**. La conexión con Meta funciona aunque la app de Meta la muestre como no vinculada. Alcohn AI solo le envía webhooks. Edge: `supabase/functions/webhook-bot/index.ts` (producción ~v42+, `verify_jwt=true` en el listado actual). SQL: `enviar_webhook_pedido`, `confirmar_webhooks_pendientes`, `reintentar_webhooks_fallidos`. Docs previas (raíz): `webhook.md`, `webhook_implementation_guide.md`, `bot_webhook_implementation.md`, `SOLUCION_WEBHOOKS_COMPLETA.md`.

## Para qué existe

✅ Enviar mensajes de WhatsApp a clientes en momentos clave: pedido registrado/actualizado, sello listo (foto + monto), pedido enviado (seguimiento), rehacer, mockups, contacto comercial, recompra. Catálogo en [04-business-rules/mensajes-al-cliente.md](../04-business-rules/mensajes-al-cliente.md).

## Flujo

```mermaid
flowchart LR
  subgraph Origenes
    T["Triggers SQL<br/>(foto, despachado)"]
    C["pg_cron<br/>(contacto, recompra)"]
    UI["Alcohn AI (navegador)<br/>supabase.functions.invoke"]
    CWO["Edge confirm-web-order"]
  end
  T -->|"enviar_webhook_pedido → pg_net + webhook_logs"| EF
  C -->|idem| EF
  UI --> EF
  CWO --> EF
  EF["Edge webhook-bot<br/>enriquece payload"] -->|"POST + x-webhook-token"| BOT["Bot (VPS)<br/>BOT_WEBHOOK_URL"]
  BOT --> WA(("WhatsApp del cliente"))
  CR["cron confirmar_webhooks_pendientes"] -. "lee respuesta pg_net" .-> T
  RT["cron reintentar_webhooks_fallidos"] -. "POST directo, sin enriquecer" .-> BOT
```

## Entrada (contrato hacia la edge)

`{ numero_telefono, nombre, tipo_actualizacion, datos }`. Si `datos.numero_pedido` existe, la edge **enriquece**: ítems (nombre, tipo, medidas, valor, seña, saldo), totales de la orden, cliente, tipo de envío con etiqueta legible, imagen del ítem actual, ítems sin foto, reglas de cobro (ver abajo).

Ítems `ABECEDARIO` (desde 2026-11-10): `diseno` llega como `ABC`, `ABC + set de números`, `ABC + N sets de números` o `Set de números` (solo números), y se suma `abecedario: { mayusculas, minusculas, numeros, incluye_numeros, tipografia, altura_mm, letras_extra }` leído de `item_config`. Las plantillas del bot que ya usan `diseno` muestran el set sin cambios en el bot.

## Reglas de cobro (`pedido_listo`)

Ver [mensajes-al-cliente.md](../04-business-rules/mensajes-al-cliente.md#reglas-monto-pedido-listo). En `pedido_listo` la edge recalcula `es_ultimo_sello` desde la DB (sellos/ABC con foto **y** accesorios `Hecho`); si falta algo va en `false` y el bot usa la plantilla `pedido_listo_en_proceso`, sin cobro. Incluye la **asignación del link de Andreani** del pool (solo con **todos** los ítems `Hecho`). Si el que completa es un accesorio: la edge reescribe a `accesorio_pedido_completo` (cobro) y pone el link de Andreani en el mismo payload; el bot lo manda después del cobro con la plantilla `link_andreani` (la edge ya no hace un segundo envío; verificado contra lo desplegado 2026-11-16). Si aún faltan ítems, deja `accesorio_listo`. Si el envío ya está pago (seguimiento, o `Etiqueta Lista` / `Despachado` / `Seguimiento Enviado`) no pide ni manda link (BR-AND-010). También la regla de **envío gratis con ≥3 sellos**.

## Salida y efectos

- Respuesta OK del bot: `success===true` o `mensaje_id`.
- Si el tipo es `pedido_enviado` y OK → la edge pasa la orden de `Despachado` a `Seguimiento Enviado`.
- Timeout hacia el bot: `BOT_WEBHOOK_TIMEOUT_MS` (default 120 s).

## Autenticación

- Edge ← llamadores: sin verificación de JWT (`verify_jwt=false`); los SQL envían el anon key en el header.
- Edge → bot: header `x-webhook-token` = secreto `WEBHOOK_TOKEN` (obligatorio).
- **Reintentos SQL → bot**: POST **directo** a la URL del bot (hardcodeada en la función SQL, HTTP sin TLS), **sin** token ni enriquecimiento.

## Registro y reintentos

`webhook_logs` (94.943): `success` nulo → confirmado por cron cada 2 min (sin respuesta 15 min = fallo) → reintento cada 5 min hasta 3 veces, solo dentro de la primera hora.

## Configuración

Secretos de la edge: `BOT_WEBHOOK_URL`, `WEBHOOK_TOKEN`, `BOT_WEBHOOK_TIMEOUT_MS`, `COSTO_ENVIO_SUCURSAL`, `COSTO_ENVIO_DOMICILIO`, `SUPABASE_SERVICE_ROLE_KEY`. Frontend: `VITE_ORDER_WEBHOOK_FUNCTION_NAME` (default `webhook-bot`).

Desde el 02/12/2026 los montos de Correo del aviso de sello listo salen primero de `costos_de_envio` (Correo Argentino, activo); `COSTO_ENVIO_*` y el respaldo fijo ($7.000 / $9.000) solo si la tabla no responde.

## Cobro en el aviso de sello listo (02/12/2026)

- Andreani: restante del producto + link de Andreani.
- Correo Argentino o sin empresa: restante + opciones sucursal / domicilio (plantilla `pedido_listo_opciones`, cuyo texto dice "envío Correo Argentino").
- Retiro, Vía Cargo y DHL: solo el restante del producto, sin montos de envío (`envio_paga_aparte` = true para Vía Cargo y DHL). Antes Vía Cargo y DHL caían con Correo y recibían la plantilla de Correo.

## Datos de envío cargados por Francisco (18/11/2026)

- Solo Correo Argentino y Vía Cargo, en la etapa posterior a la foto del sello listo.
- El bot (`agente-ventas/envio_datos.js` en el repo del bot) normaliza y revisa los datos (provincia, DNI, CP, teléfono, mail, localidad contra georef), le manda al cliente un resumen con títulos y, cuando el cliente confirma, inserta una fila en `direcciones` y actualiza `ordenes.direccion_id`, `tipo_envio` y `notas_web.envio_francisco`. **No** completa `envio_datos_cargado_at`: en Envíos aparece «Francisco — sin confirmar» hasta que el equipo toca Confirmar.
- No pisa datos ya cargados o confirmados por el equipo ni pedidos con etiqueta; en esos casos deja un pendiente en Revisión del bot.
- Correo a sucursal: el código MiCorreo sale de `correo_sucursales`.
- Al confirmar desde la app se conserva el DNI de la dirección anterior.

## Riesgos observados

- Timeout de `pg_net` (15 s; 10 s en reintentos) vs edge que espera al bot hasta 120 s: un mensaje lento puede registrarse como fallido y **reintentarse** directo al bot → posibles duplicados. ✅ En los últimos 30 días, 30–50 % de los webhooks de cada tipo quedaron "fallidos", mayormente por timeout de 10 s. Hubo además un pico anómalo en junio–julio 2026 (~91.000 registros de contacto comercial). [AUD-UND-003](../audits/comportamientos-no-documentados.md#aud-und-003).
- URL del bot e IP del servidor escritas en código (edge default y SQL).
- El texto de cada mensaje vive en el bot y en las plantillas de Meta (Q-WA-002).
