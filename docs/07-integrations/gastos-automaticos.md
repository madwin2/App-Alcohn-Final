# Gastos automáticos (Meta Ads, Google Ads, OpenAI, Claude, WhatsApp, dólar blue)

> Etapa 1 de [`PLAN_CONTROL_GASTOS.md`](../../PLAN_CONTROL_GASTOS.md). Módulo: [economia-gastos](../02-modules/economia-gastos/README.md).

| Fuente | Cómo llega | Secretos (Supabase → Edge Functions) |
|---|---|---|
| Dólar blue / oficial | Edge `gastos-sync` → `https://dolarapi.com/v1/dolares/blue` y `/oficial` → `cotizaciones_usd` | — |
| Recurrentes | Edge `gastos-sync` → RPC `generar_gastos_recurrentes(p_hoy)` | — |
| Meta Ads | Edge `gastos-sync` → Graph API `act_{id}/insights` (`level=campaign`, `time_increment=1`, `spend`), moneda de la cuenta | `META_ADS_ACCOUNT_ID`, `META_ADS_TOKEN` (usuario del sistema con `ads_read`), opcional `META_API_VERSION` |
| OpenAI | Edge `gastos-sync` → `GET /v1/organization/costs` agrupado por `project_id` (nombres de `/v1/organization/projects` o `control_gastos_config.openai_proyectos`) | `OPENAI_ADMIN_KEY` (clave **admin**) |
| Claude (API de Anthropic) | Edge `gastos-sync` → `GET /v1/organizations/cost_report` (Admin API, `bucket_width=1d`, `group_by[]=workspace_id` y `description`; montos en **centavos** de USD; días en UTC). Un concepto por workspace × modelo (nombres de `/v1/organizations/workspaces`). Proveedor `anthropic` (migración `migration_gastos_proveedor_anthropic.sql`, 2026-10-07). Solo uso de API: las suscripciones (Pro/Max/Team) no aparecen, van en Recurrentes. | `ANTHROPIC_ADMIN_KEY` (clave **admin** `sk-ant-admin…` de una organización) |
| WhatsApp (mensajes de Meta) | Edge `gastos-sync` lee `meta_costos_diarios` de la **base del bot** (WhatsApp Hetnez), que el bot llena cada 2 h con `pricing_analytics` de la cuenta de WhatsApp Business (migración 054 del bot). Un concepto por categoría (marketing, utilidad, respuestas pasado el cupo gratis) y país; en ARS, se pasa a USD con el oficial como Meta Ads. Proveedor `whatsapp` (`migration_gastos_proveedor_whatsapp.sql`, 2026-12-03) | `META_ATTR_SUPABASE_URL`, `META_ATTR_SUPABASE_KEY` (los mismos de `meta-conversion`) |
| Google Ads | Script dentro de la cuenta de Google Ads ([`scripts/google-ads/enviar-gastos.js`](../../scripts/google-ads/enviar-gastos.js)) → `POST` edge `gastos-ingest-google` (sin JWT, header `x-ingest-secret`) | `GOOGLE_ADS_INGEST_SECRET` |

- La cuenta de Meta factura en **ARS** pero a la tarjeta llega en **USD**: al leer, `publicidadArsAUsd` pasa Meta/Google en pesos a USD con el **oficial** del día (tabla `cotizaciones_usd`; sin dato de ese día, el anterior más cercano). Desde ahí siguen el circuito de dólares.
- Cada sync re-trae los **últimos 7 días** (la primera vez, desde `fecha_inicio`) y **reemplaza** los registros de ese proveedor en el rango (upsert + borrado de lo que ya no viene). Idempotente.
- **Carga histórica (2026-10-07):** `fecha_inicio` = 2025-09-01. Meta: `POST gastos-sync { "meta_desde": "2025-09-01" }` (de a un mes; el borrado por rango lleva los IDs en la URL y no escala a un año de una vez). Google: `scripts/google-ads/enviar-gastos-historico.js`, se corre una vez desde Google Ads (también de a un mes). OpenAI nunca se trae antes de 2026-09-29 (`OPENAI_DESDE`). Después de cada carga histórica, correr `scripts/sql/pagos-usd-retroactivos.sql` (pago de cada mes = blue del día 10 del mes siguiente). Ver [economía y gastos](../02-modules/economia-gastos/README.md#publicidad-real-retroactiva-2026-10-07).
- Cada paso deja una fila en `gastos_sync_log`; si falta un secreto el paso queda «sin configurar».
- Disparadores: cron `gastos-sync-diario` (07:00 AR) y botón «Actualizar ahora» en Gastos. El script de Google se programa dentro de Google Ads (diario, ~06:00).
- WhatsApp (2026-12-03): Meta da **1.000 respuestas de servicio gratis por mes**; pasado el cupo se cobran (noviembre 2026: del 17 al 30). Las plantillas de marketing y utilidad se cobran siempre. Ver [Q-ECO-006](../14-open-questions/economia.md#q-eco-006).

## Por destino (2026-12-03)

La tarjeta de Gastos automáticos tiene un selector **Por proveedor / Por destino**. «Por destino» agrupa los mismos montos (pesos con IVA) según a qué parte del negocio sirven (`destinoDeConcepto` en `src/lib/gastos/gastosAuto.ts`):

| Destino | Qué entra |
|---|---|
| Francisco | WhatsApp (mensajes de Meta), Claude (todo: el 17–30/11 lo facturado coincidió con el uso que registra el bot en `uso_ia`), proyectos de OpenAI con «Francisco» en el nombre (y el viejo «analizador imagenes»), Hetzner |
| Web | Proyectos de OpenAI con «Web» en el nombre |
| App interna | Proyectos de OpenAI con «App» en el nombre |
| Publicidad | Meta Ads, Google Ads |
| General | Supabase, Vercel, suscripciones y otros proyectos de OpenAI |

Si se crea un proyecto nuevo de OpenAI, ponerle «Francisco», «Web» o «App» en el nombre para que caiga en su destino. Claude no se puede separar por API: todo está en el workspace Default; si algún día la web o la app usan Claude, conviene darles su propio workspace.

OpenAI: del 03/11 al 03/12 cada sincronización falló con un 429 «30 request(s) every 1 minute(s)» (`invalid_request_error`). La causa: `organization/costs` responde así a toda consulta que lleve `end_time`; sin él anda. Desde el 03/12 (`gastos-sync` v19) no se manda `end_time`, se deja de paginar al pasar el último día del rango, y noviembre se recargó con `automatizaciones_desde: 2026-11-01`.
