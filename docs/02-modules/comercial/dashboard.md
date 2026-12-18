# Comercial › Dashboard

> Ruta: `/comercial/dashboard` · Página: `src/app/comercial/dashboard.tsx` · Lógica: `src/lib/comercial/dashboard.ts` (+ tests) · Servicio: `comercialDashboard.service.ts` · Edge: `supabase/functions/comercial-dashboard` · UI: `src/components/comercial/dashboard/DashboardUi.tsx`, `ComercialNav.tsx`
> Creado 2026-12-03. Políticas: POL-105 (quién atendió), POL-106 (facturado), POL-107 (lo ve todo el equipo).

## Propósito

✅ Una sola hoja para entender y decidir sobre la parte comercial: pauta (gasto y resultado por campaña y anuncio), web (visitas → mockup → compra), conversaciones de WhatsApp (cómo terminan, quién las atiende, de dónde llegan) y el mes (facturado, gastos totales, gastos de Francisco).

## De dónde sale cada dato

| Bloque | Fuente | Cómo |
|---|---|---|
| Pauta: gasto, impresiones, mensajes, compras según Meta, estado del anuncio | Meta Marketing API (`act_…/insights`, `level=ad`; estado desde `act_…/ads`) | Edge, en vivo, con `META_ADS_ACCOUNT_ID` / `META_ADS_TOKEN` (los mismos de `gastos-sync`). Meta lo da sin IVA; el front le suma el IVA (ver abajo). |
| Pauta: chats y mockups por anuncio | Base del bot (`whatsapp_ad_referrals.source_id` = id del anuncio) | Chats **nuevos** del período cruzados con su anuncio (referral entre 1 h antes y 24 h después del primer mensaje). |
| Pauta: compras y vendido por anuncio | Base del bot + base de la app | `comprasPorAnuncio`: pedidos de venta **del período** cuyo cliente entró por un anuncio en los **28 días** previos a comprar (último anuncio antes de la compra, `VENTANA_ATRIBUCION_DIAS`). Cuenta a quien escribió antes del período y compró dentro. Se agregó el 2026-12-03 porque contar solo compras de chats nuevos subestimaba mucho (1 contra 12 de Meta a principio de mes). |
| Chats | Base del bot "Agente de Ventas": `mensajes_wa` (`direction`, `origen`: `cliente` / `bot` / `humano` / `automatizacion` / `interno`), `clientes`, `eventos_venta` | Edge con `META_ATTR_SUPABASE_URL` / `_KEY`. Datos desde 2026-10-19. |
| Mockup de un chat | Bot: `eventos_venta` `etapa → mockup_enviado` o `muestra` ok · App: `mockup_solicitudes` `completado` (mismo teléfono) | |
| Compra de un chat | App: `ordenes` de venta (`tipo_pedido` Venta/null; las web solo `estado_pago_web='pagado'`) con `clientes.telefono` = `wa_id` (forma 549…), desde 1 h antes del primer mensaje | Mismo normalizador que `meta-conversion`. |
| Web | `fetchComercialDashboard(rango, 'web')` (la misma de Tienda web) | Visitantes únicos, muestras, ventas web directas y derivadas. |
| Facturado del mes | Pedidos (`useOrders`) | `ventasDelMes`: igual que la tabla mensual de Economía (valor total + envío imputado, solo pedidos de venta). |
| Gastos del mes | `gastos_registros`, `gastos_pagos_usd`, `cotizaciones_usd`, `control_gastos_config`, `economia_gastos_mensuales` del dueño | RLS solo dueño → los lee la edge con service role y devuelve los **sueldos sumados**. El front aplica `publicidadArsAUsd`, `completarPagosAutomaticos`, `valuarMes`, `sumarGastosAutoAMeses` y `gastosOperativosParaEconomia` + regalos/pruebas/garantías (mismo total que Economía). |
| Gastos **a hoy** (mes en curso) | Ídem + `feriados` | Los fijos se prorratean por días hábiles transcurridos (`fraccionFijosAHoy`), igual que «Ganancia a hoy» de Economía. Diferencia conocida: Economía además estima los fijos que faltan cargar (`estimarFijos`); el dashboard usa los cargados. Mes cerrado → fijos completos. |
| Gastos de Francisco | `agruparPorDestino` del mes (destino `francisco`, ver [gastos automáticos](../../07-integrations/gastos-automaticos.md#por-destino-2026-12-03)) | |

## Diseño (2026-12-03)

Pedido del dueño: usar todo el ancho y que se vea **de un pantallazo, sin scroll** (1920×1080). Tres filas:

1. **Tira de 8 KPIs**: facturado (+ ticket y minigráfico por día), gastos a hoy, resultado, pauta Meta, **pauta por pedido** (gasto de Meta ÷ pedidos del mes), chats nuevos (+ % que compra y minigráfico), **Francisco** (gasto del mes y $ por chat en que participó), web visita → compra.
2. **En qué se va la plata** (torta + leyenda con monto y %; debajo Francisco por rubro) · **Pauta por campaña** (tabla con fila de total, la campaña que más gasta abierta, scroll propio) · **Para mirar** + **embudo web**.
3. **Chats según de dónde llegan** (dos barras por fuente a la vez: cómo terminan y quién atiende) · **Quién vende mejor** (tasa de compra por forma de atención).

Se sacó: texto de descripción, gastos automáticos de Web/App (montos ínfimos), la columna «Mensajes Meta» y el selector entre las dos barras de chats.

## Rentabilidad de la pauta (POL-108, 2026-12-04)

- `factorPauta` = pesos que Meta cuesta de verdad ÷ pesos que informa Meta (USD al blue + IVA + recargos sobre USD, igual que Gastos). Con el gasto mostrado con IVA se usa `factorPauta / (1 + IVA)`.
- **Aporte** (columna de la tabla, `rentabilidadDe(...).margen`) = vendido − fabricación de los pedidos atribuidos − pauta real. Es lo que deja el anuncio para pagar sueldos y fijos.
- **Color del retorno** (`nivelRetorno`): rojo debajo de `roasEquilibrioVariable` = factor ÷ (1 − fabricación %) (no deja aporte), verde arriba. Noviembre: ≈ 1,3× sobre el gasto con IVA.
- **Cierre del mes** (`cierreDelMes`, solo con período «Este mes» o «Mes anterior»): aporte de la pauta (fila Total) + aporte del resto de las ventas − sueldos y fijos (gastos − publicidad − fabricación) = facturado − gastos, el mismo resultado que Economía. El aporte del resto se calcula como lo que falta para el aporte total, así que también absorbe la otra publicidad (Google) y redondeos.
- **Por qué no se reparten los fijos por anuncio**: se probó (columna «Ganancia real» = aporte − fijos × % de lo vendido) y daba −$1,7 M en noviembre con el mes en +$0,7 M; los fijos no dependen de los anuncios, así que esa columna mostraba pérdidas que no existen. Se reemplazó por el cierre.
- **Mes de referencia** para el % de fabricación del equilibrio: en el mes en curso, el último mes cerrado (`gastosAnterior`).
- Noviembre 2026: pauta $3,75 M con IVA, retorno 2,5×, aporte $3,78 M; resto de ventas $8,07 M; sueldos y fijos $11,1 M; resultado $0,78 M. La pauta cubre ≈ 34 % de los fijos.

## Gasto de Meta con IVA (2026-12-04)

Pedido del dueño: Meta informa el gasto **sin IVA**; el dashboard lo muestra **con IVA** (`control_gastos_config.iva_pct`, hoy 21 %) en el KPI de pauta, la tabla, $/chat, $/compra, pauta por pedido y retorno (`anunciosConIva`). Margen y ganancia real no cambian: `rentabilidadSobreGastoConIva` divide el factor real (IVA + dólar + recargos) y los retornos de equilibrio/objetivo por (1 + IVA), para no contar el IVA dos veces. 

## Definiciones

- **Chat nuevo**: `wa_id` cuyo primer mensaje del cliente en el período es el primero de su vida (el bot no lo tenía en `clientes` antes del inicio del período). Se sigue hasta hoy: los mensajes y compras posteriores al período cuentan.
- **De dónde llega**: *Anuncios* (hay referral), *Desde la web* (primer mensaje empieza con «Hola Alcohn», texto del botón de la web), *Directo / orgánico* (el resto). 🔶 El texto de la web es el detector; si la web cambia el mensaje pre-armado, hay que actualizar `ES_WEB` en la edge.
- **Cómo termina** (uno por chat, el más avanzado): compró › mockup y nada más › charló (4+ mensajes del cliente) sin mockup › 2 o 3 mensajes › 1 solo mensaje.
- **Quién atendió** (POL-105): ≥ 80 % de nuestras respuestas `bot` → Francisco; ≥ 80 % `humano` → los chicos; en el medio → mitad y mitad; ninguna → sin respuesta. `automatizacion` e `interno` no cuentan.
- **Retorno** = vendido por los chats del anuncio ÷ gasto del anuncio.

## Arreglo de visitas web (2026-12-04)

`fetchAnalyticsRows` (`comercialWeb.service.ts`, compartido con Tienda web) pedía `limit(15000)` pero Supabase corta cada respuesta en **1.000 filas**: un mes (~21 mil eventos) solo traía el último día y medio y las visitas salían subcontadas (noviembre: 289 en vez de 6.594). Ahora pagina de a 1.000 hasta 60.000 eventos.

## Límites conocidos

- La compra se atribuye por teléfono: si el cliente compra con otro número (o por la web con otro teléfono) no se cuenta.
- El gasto de Meta se muestra con IVA, así que no coincide con Ads Manager (que lo muestra sin IVA): Ads Manager × 1,21.
- Anuncios que llevan a la **web**: sus compras no pasan por WhatsApp, así que la columna Compras muestra debajo las que **Meta** les atribuye (`comprasMeta`, píxel). «Para mirar» solo marca como «sin compras» un anuncio sin compras por chat **ni** según Meta.
- Mensajes Meta = `onsite_conversion.messaging_conversation_started_7d` (atribución de Meta); Chats = nuestros chats nuevos con referral. Pueden no coincidir.
- La edge pagina `mensajes_wa` desde el inicio del período: períodos largos tardan más (≈ 60 mil filas por mes y medio).
