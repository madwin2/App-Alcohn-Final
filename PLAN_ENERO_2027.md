# Plan general — Alcohn como Responsable Inscripto desde el 2 de enero de 2027

**Estado (2026-12-21, rev. 2)**: plan para revisar. **Sin código.** Junta en un solo lugar todo lo que cambia: facturación, precios con IVA, Economía, Gastos e impuestos.

> **Cambio 2026-12-23**: las ventas llevan IVA **10,5 %**, no 21 % (tipo de producto). Donde este plan dice «× 1,21», «÷ 1,21» o «21 %» para **ventas**, vale 10,5 %. Compras, gastos y comisiones siguen en 21 %. Alcance por producto y envío: Q-FAC-016.
**Documentos de detalle**:
- [`PLAN_FACTURACION_ARCA.md`](PLAN_FACTURACION_ARCA.md): conexión técnica con ARCA.
- [`PLAN_IVA_ECONOMIA.md`](PLAN_IVA_ECONOMIA.md): números, simulación de noviembre y fórmula de precio.
- [Preguntas de facturación](docs/14-open-questions/facturacion.md).

Si este plan y los de detalle dicen cosas distintas, **vale este**.

---

## 0. En una página: qué cambia para cada uno el 2 de enero

| Quién | Qué cambia |
|---|---|
| **Cliente** | Ve precios con "IVA incluido". Se le pide CUIT o DNI junto con el mail. Recibe su factura por WhatsApp cuando se le manda el seguimiento. |
| **Vendedores** | Nada en la forma de vender: cargan pedidos y cobran igual. La lista de precios que ven ya es la final. Le piden CUIT o DNI al cliente cuando le piden el mail. |
| **Julián** | Todos los días le llega la tanda de facturas para aprobar en **Facturas** (desde la compu). Economía pasa a mostrar la venta neta, los impuestos y el IVA del mes aparte. |
| **Contador** | Toma las facturas de ARCA, como hoy. Recibe de la app el detalle de gastos con y sin IVA, si lo pide. |

---

## 1. Decisiones ya tomadas

| # | Decisión | Fecha |
|---|---|---|
| D1 | Alcohn = **CUIT personal de Julián**, Responsable Inscripto. Se cobra IVA desde el **2027-01-02**. Diciembre se factura por el monotributo de la hermana. | 12-17 |
| D2 | Precios **finales con IVA incluido**. El vendedor ve y cobra el precio final, sin cuentas. | 12-17 |
| D3 | Costos de compra con Factura A a la CUIT de Alcohn se cargan **sin IVA**. Bronce nuevo desde 2026-12-22. | 12-17 |
| D4 | Se factura **cada venta**: **una factura por venta**, **de a tandas**, cuando la venta pasa a **Seguimiento Enviado**. | 12-21 |
| D5 | Los vendedores registran las ventas como siempre. El sistema mira las **conversaciones de WhatsApp** del cliente para ver **a qué cuenta transfirió**. Solo se factura lo que entró en la cuenta de Alcohn. Lo transferido a la cuenta de la hermana **no se factura**. | 12-21 |
| D6 | **Todos los clientes se identifican** con CUIT, o DNI si no tiene. Se pide junto con el mail. Si falta al facturar, el bot se lo pide. | 12-21 |
| D7 | La factura se manda **por WhatsApp**, con el bot, automática. | 12-21 |
| D8 | **Al principio Julián aprueba cada tanda** antes de emitir. Más adelante se puede pasar a automático. | 12-21 |
| D9 | **Cyprea no factura.** Los sellos de lacre cargados en la app **sí** se facturan, porque son de Alcohn. | 12-21 |
| D10 | Prueba, Regalo y Garantía **no llevan comprobante**. | 12-02 |
| D11 | El contador toma todo **de ARCA**. Conexión directa con ARCA, sin sistemas intermedios. | 12-21 |
| D13 | **Economía y Gastos con IVA quedan listos antes del viaje**, con todos los gastos completos: con eso se sacan los precios nuevos y se sigue la proyección. | 12-21 |
| D14 | Recargo de link (Openpay): **se mantiene en +15 %**, sobre el precio final con IVA. Cubre la comisión real (6,99 % + 3 % a 10 días, + IVA = 13,8 % de recargo para quedar igual) con ~1 % de margen. | 12-21 |
| D15 | Cuentas: lo transferido a **Julián Moreno** es Alcohn (se factura); lo transferido a **Catalina Moreno** es de la hermana (no se factura). | 12-21 |
| D16 | **Se facturan solo las ventas hechas desde el 2-ene** (fecha de la venta). Una venta de diciembre que se despacha en enero **no** la factura Alcohn: es del monotributo de la hermana. | 12-21 |
| D17 | El **envío por Correo** que cobra Alcohn **se factura** (línea aparte en la misma factura) y **lleva IVA**: el precio que se cobra pasa a ser el valor actual + 21 % (sucursal $7.000 → $8.470; domicilio $9.000 → $10.890). Andreani lo paga el cliente aparte: no se factura. | 12-21 |
| D18 | Ventas cobradas a la CUIT de Catalina: sin IVA y se suman normal. Desde el 2-ene no se hacen ventas nuevas por esa CUIT; solo entran restantes de ventas viejas y algún cliente viejo suelto. | 12-21 |
| D19 | Openpay y Mercado Pago (casi no se usa) entran a la cuenta de Julián = Alcohn: se facturan sin buscar comprobante. | 12-21 |
| D20 | **Retiro en persona** (efectivo o transferencia): no entra en la tanda; queda como pendiente para facturar a mano desde Facturas. | 12-21 |
| D21 | Si el cliente no manda CUIT/DNI: **se espera** y queda pendiente. Si hace falta, se carga a mano después en Facturas. | 12-21 |
| D22 | La fila de Sueldos a nombre de Julián es su **sueldo**, como el de todos. | 12-21 |
| D23 | La **calculadora de precio** se ve en la app y el precio cambia en vivo al mover los parámetros. | 12-21 |
| D12 | **No se paga tasa municipal.** Comisiones de Mercado Pago y Openpay: se tienen en cuenta, y llevan IVA. Economía muestra una **proyección de Ganancias**. | 12-17 |

---

## 2. Calendario

| Cuándo | Qué tiene que estar |
|---|---|
| **Antes del 24-dic** (viaje) | Lo de §2.1 funcionando y probado en el ambiente de prueba de ARCA. |
| **Durante el viaje** | Julián revisa y aprueba facturas desde la compu. Si algo falla, la factura queda en espera; nunca se emite sola. |
| **2-ene** | Arranca: lista nueva visible, ventas con IVA, tandas de facturas. |
| **Enero** | Ajustar las tasas de impuestos cuando responda el contador (la app ya tiene dónde cargarlas). |
| **Más adelante** | Aprobación automática de facturas, proyección de Ganancias completa, notas de crédito desde la app. |

### 2.1 Qué tiene que quedar listo antes del 24
**Economía, Gastos y precios** (primero, porque de acá salen los precios nuevos):
1. Gastos con todos los rubros completos y cada uno marcado con o sin IVA (§5.3 y §5.4).
2. Tabla de impuestos y comisiones con vigencia (§6), con valores supuestos donde todavía falte el dato del contador, marcados como supuestos.
3. Economía sobre venta neta, con el recuadro «IVA del mes» y la proyección de Ganancias (§5.2).
4. Calculadora de precio por medida (§4.3) → Julián define la **lista nueva**.
5. Lista nueva cargada con vigencia 2-ene (§4.2).

**Facturación**:

6. Tablas de facturación, ajustadas a una factura por venta y con aprobación (§3.7).
7. El proceso diario que arma la tanda y lee los comprobantes (§3.2 y §3.3).
8. La pantalla **Facturas** (§3.5).
9. La emisión al aprobar: ARCA, PDF, guardado y envío por WhatsApp (§3.6).
10. El pedido de CUIT/DNI agregado donde hoy se pide el mail (§3.4).

Las **2 plantillas de WhatsApp** se cargan en Meta cuando se necesiten; suelen aprobarse en unas 24 h. Si no están, las facturas se emiten y guardan igual, y el envío sale cuando Meta apruebe.

---

## 3. Facturación

### 3.1 El recorrido de una venta

```mermaid
flowchart TD
  A["Venta cargada como siempre<br/>(vendedor o web)"] --> B["Pasa a Seguimiento Enviado"]
  B --> C["Tanda diaria (noche)"]
  C --> D{"¿Se factura?<br/>Prueba/Regalo/Garantía, Cyprea,<br/>No facturar → no"}
  D -->|no| X["Fuera de la tanda"]
  D -->|sí| E["Buscar pagos del cliente<br/>en sus chats de WhatsApp"]
  E --> F{"¿A qué cuenta?"}
  F -->|"todo a la hermana"| Y["No se factura<br/>(queda registrado)"]
  F -->|"Alcohn / web"| G{"¿Tiene CUIT o DNI?"}
  F -->|"no se encontró"| H["Propuesta: cuenta sin confirmar"]
  G -->|no| I["Bot le pide CUIT/DNI<br/>→ En espera de datos"]
  I -->|"responde"| J
  G -->|sí| J["Propuesta lista"]
  H --> K["Julián revisa en Facturas"]
  J --> K
  K -->|Aprobar| L["Emitir en ARCA → PDF → guardar → WhatsApp"]
  K -->|No facturar| Y
```

### 3.2 Qué entra en la tanda
- Ventas **hechas desde el 2-ene** (fecha de la venta, D16) que pasaron a **Seguimiento Enviado** desde el último corte. Una venta de diciembre que se despacha en enero **nunca** entra.
- Quedan fuera:
  - Prueba, Regalo y Garantía.
  - Lo marcado **No facturar**.
  - Lo de Cyprea.
  - Lo que ya tiene factura emitida.
- **Retiro en persona**: no entra en la tanda. Aparece en Facturas como **pendiente manual** y se factura a mano, con el monto y la forma de pago (D20).
- **Pedidos web**:
  - Los pagados con **Openpay** o Mercado Pago entran a la cuenta de Alcohn (D19): no hace falta buscar comprobante.
  - Los web por **transferencia** se tratan igual que los demás.
- **Pedidos internacionales**: con un cliente del exterior la factura sería otra (Factura E, de exportación). ❓ C7 (contador). Mientras tanto, quedan fuera de la tanda y aparecen como aviso.

### 3.3 Cómo se sabe a qué cuenta transfirió
- El bot guarda **todos** los chats de WhatsApp de Alcohn, también los que atienden los vendedores. Están en la tabla `mensajes_wa` de la base del bot, con las imágenes y PDF que manda el cliente. En los últimos 30 días hubo 1.699 imágenes y 169 documentos de clientes.
- Para cada venta de la tanda:
  1. Se buscan los chats del cliente por su teléfono.
  2. Se toman las imágenes y PDF que mandó desde que se creó el pedido hasta el despacho.
  3. Una IA mira cada uno y dice:
     - si es un comprobante de pago;
     - el **titular de la cuenta destino**;
     - el banco o billetera;
     - el monto y la fecha.
- Con eso se suma cuánto fue a la cuenta de Alcohn y cuánto a la de la hermana, y se compara con el total del pedido.
- **Cómo queda la propuesta**:

  | Caso | Estado |
  |---|---|
  | Todo a Alcohn y los montos cierran | **Lista** |
  | Todo a la hermana | **No se factura**. Igual queda en la pantalla, con el comprobante, para que se pueda ver por qué. |
  | Faltan comprobantes, los montos no cierran o la IA no está segura | **Cuenta sin confirmar**. Julián mira la foto y decide. |
  | Parte a cada cuenta | **Mixto** (ver C8) |

- Las cuentas se reconocen por el **titular**: **Julián Moreno** = Alcohn (se factura); **Catalina Moreno** = la hermana (no se factura). Otro titular → «sin confirmar».
- Los comprobantes que se leen quedan guardados, asociados a la venta. Así, si un cliente manda dos veces el mismo comprobante, no se cuenta dos veces.

❓ **C8 — Pago mixto**: con D16 el caso diciembre/enero desaparece (esas ventas no se facturan). Queda el caso raro de una venta de enero con parte pagada a cada cuenta: ¿se factura **solo lo que entró a Alcohn**? Es lo que sigue la regla; conviene que el contador lo confirme. Mientras tanto va como «sin confirmar».

### 3.4 Datos del cliente (CUIT o DNI)
- **Dónde se piden**: en el mismo paso en que hoy se pide el mail. Hay que identificar dónde pasa eso en cada canal, y agregar el campo:
  - al cargar un pedido o el cliente en la app;
  - en el checkout de la web;
  - en el bot.
- **Si es CUIT**, se consulta el **padrón de ARCA** y se completan solos:
  - el nombre o razón social;
  - el domicilio;
  - si es Responsable Inscripto (**Factura A**) o monotributista, exento o consumidor final (**Factura B**).
- **Si es DNI**: Factura B a consumidor final, con su nombre.
- Los datos quedan guardados en el cliente, en `clientes_fiscales`, y sirven para las próximas compras.
- **Si al facturar falta**: el bot le manda «para hacerte la factura necesitamos tu CUIT o DNI». La propuesta queda **En espera de datos** y, cuando el cliente responde, se completa sola.
  - Si no responde, **queda en espera** (D21). Se puede cargar el dato a mano en Facturas en cualquier momento.
- **Factura A o B**: la elige el sistema según lo que diga ARCA, no el vendedor.

### 3.5 Pantalla «Facturas» (en la compu)

```
┌───────────────────────────────────────┐
│ Facturas                    Hoy ▾      │
│ [Por aprobar 7] [En espera 2] [Emitidas] [No se facturan] │
├───────────────────────────────────────┤
│ #1234 · María Pérez · DNI 30.123.456  │
│ Factura B · $70.000 (IVA $12.149)     │
│ Pagó a: Alcohn ✓  [ver comprobante]   │
│ [Aprobar]  [No facturar ▾]  [Editar]  │
├───────────────────────────────────────┤
│ #1236 · Taller SRL · CUIT 30-…        │
│ Factura A · $140.000                  │
│ Pagó a: ⚠ sin confirmar [ver 2 fotos] │
│ [Es Alcohn] [Es la hermana] [Editar]  │
├───────────────────────────────────────┤
│        [Aprobar las 5 listas]         │
└───────────────────────────────────────┘
```

- **Pestañas**:
  - **Por aprobar**.
  - **En espera de datos**: esperando el CUIT o DNI del cliente.
  - **Emitidas**: con el PDF, si se mandó por WhatsApp, y el número y CAE.
  - **No se facturan**: con el motivo.
  - **Con error**: ARCA rechazó o no respondió.
- **Editar**: datos del cliente (CUIT o DNI, nombre, condición de IVA), el monto a facturar y la cuenta. Todo cambio queda registrado con quién lo hizo.
- **Quién la ve**: solo Julián, por ahora.
- **Aviso diario**: una notificación en la app, y opcionalmente un WhatsApp a Julián: "Hay 7 facturas para aprobar".

### 3.6 Emitir y enviar
- **Al aprobar**, el worker de facturación del servidor (ya probado contra ARCA):
  1. emite en el punto de venta 4;
  2. arma el PDF con QR;
  3. lo guarda en la app;
  4. lo manda por WhatsApp con la plantilla «tu factura».
- **Montos**: neto = precio ÷ 1,21 e IVA = precio − neto, redondeado a centavos. La factura lleva una línea por ítem.
  - El **envío por Correo** cobrado por Alcohn va como **una línea más** en la misma factura, con IVA (D17).
- **Fecha**: la del día en que se emite. Para bienes, ARCA acepta una fecha de hasta 5 días antes o después del día de emisión (confirmar el plazo con el contador), y la tanda es diaria.
- **Si ARCA falla** (los fines de mes suele estar caído):
  - la factura queda **Con error** o **Incierta**;
  - el sistema consulta a ARCA antes de reintentar, así nunca se duplica;
  - Julián ve el aviso.
- **Anular** una factura emitida: solo con una **nota de crédito**. El worker ya sabe hacerla. Desde la app, en una etapa posterior; mientras tanto, a mano.
- **Plantillas de WhatsApp nuevas** (las tiene que aprobar Meta):
  1. `factura_emitida`: "Hola {nombre}, te enviamos la factura de tu pedido #{n}." + el PDF adjunto.
  2. `pedir_datos_factura`: "Para hacerte la factura necesitamos tu CUIT o DNI. Respondé este mensaje con el número."
- **Cambios del lado del bot** (en el servidor, otro repositorio):
  - mandar esas dos plantillas;
  - leer la respuesta con el CUIT o DNI y guardarla.

### 3.7 Datos nuevos (diseño; se crean recién con el OK de Julián)
| Tabla | Para qué | Cambio respecto de lo diseñado en diciembre |
|---|---|---|
| `facturas` | Cada comprobante y su estado | Una por venta, **sin** seña/restante. Estados nuevos: `propuesta` → `esperando_datos` → `aprobada` → `emitiendo` → `emitida` / `error` / `incierta`; más `descartada` (no se factura). Guarda quién aprobó y cuándo. |
| `facturas_pagos` | Los comprobantes encontrados para cada venta: cuenta, monto, fecha, foto, confianza de la IA | Nueva |
| `clientes_fiscales` | CUIT/DNI, nombre, condición de IVA del cliente | Igual que en diciembre |
| `ordenes_no_facturar` | Ventas marcadas "No facturar" con motivo | Se agrega el motivo **cuenta de la hermana** |
| `cuentas_cobro` | Las cuentas donde se cobra (titular, banco o billetera, si se factura o no) | Nueva. La IA compara contra esta lista. |

Ninguna toca `ordenes` ni `sellos`, porque esas tablas las comparte la web.

---

## 4. Precios con IVA

### 4.1 Cómo se muestran
- En `/precios`, el alta de pedidos, los mockups, la web y el bot: **el precio final**, con la leyenda **"IVA incluido"**.
- En la factura: neto + IVA.
- Precio link (tarjeta) = transferencia × 1,15, sobre el precio final (D14, decidido).
- **Cuánto tiene que ser el recargo para cubrir Openpay.** La comisión se cobra sobre todo lo cobrado, IVA incluido. El IVA de la comisión se recupera, y el recargo también lleva IVA de venta.

  | Acreditación | Comisión neta | Recargo para quedar igual que transferencia | Con +2 % extra |
  |---|---|---|---|
  | 10 días (la actual) | 6,99 % + 3 % = 9,99 % | **13,8 %** | **≈ 16 %** |
  | Sin el cargo de acreditación (si hubiera un plazo sin costo) | 6,99 % | 9,2 % | ≈ 11,4 % |

  Con el 15 % de hoy y acreditación a 10 días, el margen extra es ~1 %. Para bajar el recargo hay que bajar el costo de acreditación.
- **Verificado** con una liquidación real: cobrado $112.225, llegaron $98.672 → se descontó 12,08 %, que es exactamente 9,99 % + IVA. No hubo retenciones. Como RI puede empezar a haber retenciones: revisarlo con el contador.
- **Factura A**: el precio es el mismo; la factura discrimina el IVA. Un cliente RI no paga distinto.

### 4.2 Lista nueva con vigencia
- Hoy las tablas `precios_*` no tienen fecha de vigencia: un cambio vale en el acto. Hace falta:
  - poder **cargar la lista nueva antes** y que **se active sola el 2-ene a las 00:00**;
  - **que los pedidos ya cargados conserven su precio**: un pedido señado en diciembre se termina de cobrar al precio pactado.
- **Valores**: los decide Julián. La simulación de noviembre dice que, con los precios de hoy y el IVA adentro, el mes pasaría de ganar ~1,35 M a perder ~1,2 M. Para quedar igual, los precios tendrían que subir **~17 %** (ver `PLAN_IVA_ECONOMIA.md` §8–9).
- **Cómo se arma**: con la calculadora (§4.3). Julián mueve los parámetros, ve el precio de cada medida y, cuando le cierra, lo pasa a la lista nueva con un botón.
- **Envío Correo**: también con vigencia 2-ene y con IVA (D17). ⚠️ Hoy `costos_de_envio` se usa para dos cosas: lo que se le cobra al cliente y el costo en Economía. Desde el 2-ene tienen que separarse: el cliente paga $8.470 / $10.890 (con IVA), y el costo para Economía es lo que Correo le factura a Alcohn, sin IVA.

### 4.3 Calculadora de precio (antes del viaje)
```
precio neto  = (fabricación sin IVA + parte de los fijos + ganancia buscada)
               ÷ (1 − Ingresos Brutos − cheque − comisión del medio de cobro)
precio final = precio neto × 1,21
```
- Pantalla en la app (D23). Todo se recalcula en vivo al mover un parámetro:
  - **volumen de sellos del mes** (arranca en el promedio de los últimos 3 meses);
  - **ganancia buscada** (% o $ por mes);
  - **gastos fijos del mes** (vienen de Gastos; se pueden probar otros valores sin guardarlos);
  - **costo de fabricación** por medida (viene de los parámetros vigentes: bronce, mango, etc.);
  - **impuestos y comisiones**: IIBB, cheque, Openpay, % de ventas por link;
  - **reparto de los fijos**: igual por sello, o según el tamaño.
- Para cada grupo y medida muestra: costo, parte de fijos, impuestos, precio neto, **precio final con IVA**, precio link (+15 %), precio de hoy y la diferencia.
- Arriba, el resumen del mes: "con estos precios y este volumen, el mes da tanto de ganancia antes de Ganancias, y tanto después".
- Los parámetros que se prueban **no cambian nada** hasta que se toca «Pasar a la lista nueva».
- Los fijos pesan mucho más que el bronce: unos $63.000 por sello contra $12.000. Por eso el volumen cambia mucho el resultado.

---

## 5. Economía y Gastos (antes del viaje)

### 5.1 Regla única
**Todo se mide sobre la venta neta** (precio ÷ 1,21). El precio final solo sirve para cobrar y facturar. Los meses anteriores al 2-ene quedan como están, porque no tenían IVA, y así los gráficos se pueden comparar. Se decide **por la fecha de la venta**, igual que la facturación (D16): una venta de diciembre cobrada o despachada en enero sigue sin IVA.

### 5.2 La hoja del mes
```
VENTAS
  Cobrado a clientes (final)
  − IVA de las ventas
  = VENTA NETA                                ← cifra principal
  · de la cual facturada: $X  (sale de las facturas emitidas)
  · no facturada (cuenta de la hermana, sin factura): $Y

COSTOS DIRECTOS (sin IVA)
  − Fabricación · Comisiones de cobro · Envíos que paga Alcohn
IMPUESTOS SOBRE LA VENTA
  − Ingresos Brutos · Impuesto al cheque
  = MARGEN DE CONTRIBUCIÓN
GASTOS DE ESTRUCTURA (sin IVA)
  − Sueldos · Autónomos · Alquiler · Servicios · Contador · Seguro · Publicidad · Automatizaciones · Varios
  = RESULTADO ANTES DE GANANCIAS
  − Ganancias proyectado
  = RESULTADO FINAL

RECUADRO «IVA DEL MES» (no es gasto ni ganancia)
  IVA de las facturas emitidas (débito) − IVA de compras con Factura A (crédito)
  − retenciones y percepciones = a pagar a ARCA (vence el mes siguiente)
RECUADRO «PLATA PARA APARTAR»
  IVA a pagar + IIBB + anticipo de Ganancias acumulados en el mes
```

Venta cobrada a la CUIT de la hermana: sin IVA, se suma normal (D18). Desde el 2-ene son casi todas restantes de ventas de diciembre.

### 5.3 Gastos
Cada gasto se carga de una de estas tres formas. Para cada rubro queda fijo de qué tipo es, y se puede cambiar en un gasto puntual.

| Tipo | Ejemplo | Cómo se carga |
|---|---|---|
| **A — Con Factura A a Alcohn** | Bronce, Correo, servicios, contador si es RI | **Neto**. El IVA va al recuadro como crédito. |
| **B — Sin IVA recuperable** | Sueldos, monotributistas, sin factura | **Total** |
| **C — Impuesto** | IIBB, cheque, autónomos, Ganancias | Renglón propio |

- **Gastos automáticos** (Meta, Google, OpenAI, Claude): hoy se les suma el 21 % de IVA. Si el contador confirma que ese IVA se recupera, se deja de sumar.
- **Comisiones** de Mercado Pago y Openpay: hoy no se registran en ningún lado. Se calculan a partir de lo cobrado por cada medio y la tasa de cada uno.
- El detalle de la tabla por rubro está en `PLAN_IVA_ECONOMIA.md` §4.

### 5.4 Todos los gastos, para que la proyección sea correcta
Lo que hoy está en la app y lo que falta. **Lo que falta, falta en la proyección**: por eso hay que completarlo.

| Rubro | Hoy en la app | Con o sin IVA recuperable | Qué falta |
|---|---|---|---|
| Sueldos | ✅ Fijos (una fila por persona) | Sin IVA | Incluye el sueldo de Julián (D22). En Economía se ve como gasto, igual que hoy. ⚠️ Para la **proyección de Ganancias** el sueldo de Julián se suma de vuelta, porque Alcohn es su CUIT personal y ARCA no deja descontar el sueldo propio. |
| Cargas sociales | No corresponde | — | **Los chicos son monotributistas**: no hay cargas sociales. Alcohn les paga el monotributo (~$50.000 c/u), que va en «Monotributos». |
| Monotributos | ✅ Fijos | Sin IVA | Los de los chicos (~$50.000 c/u). El tuyo deja de pagarse y lo reemplaza **autónomos**. |
| Autónomos | ❌ | Sin IVA | La categoría la define el contador. Desde 15-dic-2026: Cat. I $81.513 · II $114.117 · III $163.026 · IV $260.841 · V $358.655 por mes. **Supuesto hasta que responda: Cat. I.** |
| Alquiler | ✅ Fijos | **Sin IVA** (hoy no dan factura) | Si más adelante dan Factura A, se cambia el rubro. |
| Luz | ✅ Fijos | **Con IVA recuperable** (Factura A) | — |
| Agua | ✅ Fijos | **Sin IVA** | — |
| Internet | ✅ Fijos | **Con IVA recuperable** (Factura A) | — |
| Seguro | ✅ Fijos | **Con IVA recuperable** (va a dar Factura A) | — |
| Contador | ✅ Fijos | ❓ | ¿Cambia el honorario como RI? |
| Crédito | ✅ Fijos (hoy 0) | Sin IVA | — |
| Bronce | ✅ Costo por ítem | **Con IVA recuperable** (POL-109) | — |
| Otros insumos (mango, tubo, varilla, prisionero, caja, soporte) | ✅ Costo por ítem | ❓ | ¿Los proveedores dan Factura A? |
| Fresas | ✅ Amortización por ítem | ❓ | Ídem |
| Envíos Correo Argentino | ✅ Extras | ❓ A si Correo factura a tu CUIT | — |
| Publicidad Meta | ✅ Automático | ❓ (contador) | — |
| Publicidad Google | ✅ Automático (nov sin registros) | ❓ (contador) | ¿Se usa? |
| WhatsApp (mensajes de Meta) | ✅ Automático | ❓ (contador) | — |
| OpenAI, Claude, ChatGPT, Supabase, Vercel, Hetzner | ✅ Automático y recurrentes | ❓ (contador) | — |
| Comisiones Openpay | ❌ | Con IVA recuperable | **Confirmado por Julián**: 3 cuotas sin interés **6,99 % + IVA** + acreditación a 10 días **3 % + IVA** = 9,99 % + IVA (12,09 % con IVA) sobre lo cobrado. Mercado Pago casi no se usa: 0. Verificado con una liquidación real: cobrado $112.225, llegó $98.672 (−12,08 %, sin retenciones). |
| Impuesto al cheque | ❌ | Impuesto | 0,6 % de cada peso que **entra** a una cuenta bancaria (transferencias, liquidaciones de Openpay) y 0,6 % de cada peso que **sale** (pagos, sueldos por transferencia). **Supuesto: 1,2 % de la venta.** Una parte se descuenta de Ganancias; cuánto depende de si sos PyME (contador). |
| Ingresos Brutos | ❌ (renglón "impuestos" en 0) | Impuesto | **1,5 % sobre la venta neta** (lo que creés; confirmar con el contador, y preguntar si hay exención para industria en Provincia). |
| Ganancias | ❌ | Impuesto | No hay un número fijo: depende de lo que ganes en el año. Por eso la app lo **calcula** con la escala de ARCA sobre la ganancia acumulada y la proyectada (§6). |
| Mantenimiento de máquinas, herramientas, repuestos | ❓ | Según la factura | Se carga como **compra** (ver abajo). |
| Packaging | ✅ En el costo por ítem | Según la factura | — |
| Insumos de oficina y limpieza | ❓ | Según la factura | Se carga como **compra**. |
| Cuentas bancarias | — | — | **BBVA bonificada**: sin costo. |
| Dominio y hosting de la web | ❓ | ❓ | — |
| Adobe | No va | — | Lo pagás para vos, no es gasto de la empresa. |

**Compras e insumos que se cargan en la app** (pedido de Julián): una sección **Compras** donde se carga cada compra al hacerla. Cada compra tiene:
- fecha, proveedor y rubro (bronce, insumos, mantenimiento, oficina, etc.);
- si vino con **Factura A**: se carga el neto y el IVA, y el IVA va al recuadro «IVA del mes»;
- si no vino con Factura A: se carga el total;
- foto o PDF de la factura (opcional).

Las compras de insumos que ya están en el costo por ítem (bronce, packaging, mango, etc.) se cargan igual, para el IVA del mes y para controlar que el costo por ítem siga siendo real. Pero **no se restan dos veces** en Economía: ahí cuenta el costo por ítem.

**Cómo se arma en la app**: Gastos pasa de una lista fija de casilleros a **rubros configurables**. Cada rubro tiene: tipo (fijo, extra o costo directo), si tiene IVA recuperable, y si entra en el precio. Así, cuando aparece un gasto nuevo, se agrega un rubro y no hay que tocar código.

---

## 6. Impuestos

| Impuesto | Sobre qué | Tasa | Dónde se ve | Estado |
|---|---|---|---|---|
| IVA | Débito − crédito | 21 % | Recuadro aparte | Decidido |
| Ingresos Brutos | Venta neta | 1,5 % (supuesto de Julián) | Renglón del mes y en el precio | Confirmar con contador |
| Impuesto al cheque | Lo que entra y sale de las cuentas | 0,6 % + 0,6 % (supuesto: 1,2 % de la venta) | Renglón del mes; una parte se descuenta de Ganancias | Contador |
| Comisión Openpay | Lo cobrado por link | 6,99 % + 3 % (10 días), + IVA | Costo directo (el IVA se recupera) | Confirmado |
| Autónomos | Fijo mensual | Cat. I $81.513 (supuesto) | Fijos (reemplaza tu monotributo) | Contador |
| Ganancias | Ganancia del año | Escala de persona humana | Proyección y cuánto apartar por mes | Contador |

Las tasas se cargan en una tabla **con fecha de vigencia**, igual que el costo del bronce. Si cambian, no hay que tocar el código.

---

## 7. Preguntas pendientes

### Para Julián
Ninguna que trabe. La ganancia buscada y el volumen se prueban en la calculadora.

### Para el contador (no traban: hasta que responda se usan los supuestos marcados)
| # | Pregunta | Supuesto mientras tanto |
|---|---|---|
| C1 | Ingresos Brutos: ¿1,5 %? ¿Hay exención para industria en Provincia? ¿Provincia o Convenio Multilateral? | 1,5 % |
| C2 | Autónomos: ¿qué categoría? | Cat. I, $81.513 |
| C3 | Impuesto al cheque: ¿cuánto se descuenta de Ganancias (¿sos PyME?)? | 1,2 % de la venta; nada a cuenta |
| C4 | IVA de Meta, Google, OpenAI, Claude, Supabase, Vercel, Hetzner: ¿se recupera? | No se recupera (caso conservador) |
| C5 | Ganancias: deducciones que te corresponden | Mínimo no imponible + especial de autónomo |
| C6 | Retenciones y percepciones como RI (Openpay, bancos) | Ninguna |
| C7 | Pedidos internacionales: ¿Factura E? | Quedan fuera de la tanda, con aviso |
| C8 | Pago mixto (venta de enero con parte a cada cuenta): ¿se factura solo lo que entró a Alcohn? | Va como «sin confirmar» |
| C9 | Observación 10217 de ARCA (transición desde Monotributo) | Se revisa en la primera Factura A real |
| C10 | Plazo para la fecha de la factura (bienes): ¿hasta 5 días? | Se factura el mismo día de la tanda |
| C11 | A un cliente **monotributista** (según ARCA), ¿Factura A o B? | Sale B, informando "Monotributo" como condición del receptor |

---

## 8. Riesgos y cómo se cubren
| Riesgo | Cómo se cubre |
|---|---|
| Se emite una factura que no correspondía | Nada se emite sin aprobación de Julián. Si pasa, se anula con nota de crédito. |
| La IA lee mal la cuenta | Se muestra la foto del comprobante. Si no está segura, la propuesta va como "sin confirmar". |
| ARCA caído | La factura queda en espera, se consulta antes de reintentar y nunca se duplica. |
| Meta tarda en aprobar las plantillas | Las facturas se emiten y guardan igual; el envío sale después. |
| Julián sin conexión en el viaje | Las facturas esperan. Conviene no dejar pasar más de 4–5 días sin aprobar (plazo a confirmar con el contador). |
| Cambiar precios rompe pedidos viejos | La lista tiene vigencia, y los pedidos cargados conservan su precio. |
