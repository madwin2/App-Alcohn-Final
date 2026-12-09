# ADR-030 · Venta por WhatsApp con muestra web

**Fecha:** 2026-12-09 · **Estado:** implementada el 2026-12-09 (`migration_ordenes_muestra_web.sql` aplicada en producción + `meta-conversion` v30 desplegada).

## 1. Contexto

Mucha gente arma una muestra en el generador de la web (a veces entrando por un anuncio) y después compra por WhatsApp. Ese pedido se cargaba sin rastro de la muestra:

- Nosotros no sabíamos qué anuncio había traído la venta (caso "Fusta", 3/12/2026: vino por un anuncio de la campaña web, se cerró por WhatsApp y a Meta le llegó como venta "en local" sin anuncio).
- Meta recibía el Purchase en **Ventas WhatsApp** (`physical_store`) solo con mail/teléfono/nombre, sin el clic del anuncio.

Desde el 4/12 la web guarda en `mockup_solicitudes.metadata_web` las UTM y el clic del anuncio (`meta_fbc`, `meta_fbp`) al crear la muestra, respetando el rechazo de cookies de marketing.

## 2. Decisión

1. **Vincular** en la base: al insertar un pedido que no es del checkout web (tipo Venta), un trigger busca la muestra web de los 30 días previos del mismo cliente (por `cliente_id`, últimos 10 dígitos del teléfono o mail) y la guarda en `ordenes.muestra_web_id`. Si hay varias, la más reciente.
2. **Mandar el clic a Meta** (opción 3 del análisis de atribución): si la muestra vinculada es de los **7 días previos** a la compra, el Purchase `physical_store` a Ventas WhatsApp suma `fbc` y `fbp` de la muestra. No se mandan IP ni navegador (son del momento de la muestra).

## 3. Alternativas descartadas

- **Reusar `ordenes.mockup_solicitud_id`**: esa columna define el logo del sello y la usa el contacto comercial de la web. Mezclarla con atribución podía cambiar la producción.
- **Mandar esas ventas también al píxel web como `website`** (opción 4): contradice "un solo dataset por venta" (v26) y la contaría dos veces. Queda para revisar con datos.
- **No mandar nada** (opción 5): Meta seguiría sin ver que la campaña web vende por WhatsApp.

## 4. Consecuencias

- `ordenes`: columnas nuevas `muestra_web_id`, `muestra_web_vinculo`, `muestra_web_vinculada_at`; trigger `trigger_ordenes_vincular_muestra_web` (BEFORE INSERT; nunca bloquea el pedido).
- `meta-conversion` v30: lee la muestra con una consulta aparte y tolerante a errores; deja el detalle en `meta_conversion_log.meta_response._debug.muestra_web` (vínculo, días, si viajó `fbc`, UTM).
- No cambia: dataset, `event_id`, deduplicación, CTWA, GA4, logo, contactos comerciales, WhatsApp.
- Sin backfill: el historial lo mide `v_comercial_ventas_origen_web` y, en la web, `reportes/sql/atribucion_ventas.sql`.
- Las campañas web ya reportan compras de Ventas WhatsApp (`offline_conversion_purchase` en Ventas Web y en Test home vs buy), así que estas ventas se van a ver ahí. Ninguna campaña optimiza sobre Ventas WhatsApp: el cambio mejora la atribución, no el evento de optimización.
- Además del fbc, se conserva una red de seguridad: si Meta rechaza el evento con el clic, se reenvía sin `fbc`/`fbp` (`_debug.muestra_web.error`).
- Prueba 2026-12-09 en modo test: pedido por WhatsApp con muestra de la campaña Ventas Web → Meta respondió 200, `events_received: 1`, `user_data` con `fbc`, destino Ventas WhatsApp (`physical_store`). Pedido web pagado → sin cambios (Alcohn Web Sale, `website`).

## 5. Fuente

Análisis de atribución de Meta Ads (Alcohn Web, `reportes/Atribucion_ventas_escenarios_2026-12.md`, opciones 1 y 3). Meta recomienda mandar `fbc` en todos los eventos de la API de Conversiones (guía "fbp and fbc", consultada 2026-12-09).
