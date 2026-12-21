# Diseño — IVA, impuestos, Economía y precio de los sellos (Responsable Inscripto)

**Estado (2026-12-17)**: borrador para pensar. **No se programa nada** hasta que el dueño y el contador lo revisen (pedido del dueño: "pensarlo a fondo, no hacerlo a medias").
**Plan general (vale por encima de este)**: [`PLAN_ENERO_2027.md`](PLAN_ENERO_2027.md).
**Relacionado**: [`PLAN_FACTURACION_ARCA.md`](PLAN_FACTURACION_ARCA.md) (cómo se emiten las facturas) · [preguntas de facturación](docs/14-open-questions/facturacion.md) · POL-109, POL-110.

> ⚠️ Los porcentajes de impuestos marcados **(supuesto)** son para que la cuenta se entienda. Los reales los da el contador.

---

## 1. Lo que ya está decidido

| Tema | Decisión | Fuente |
|---|---|---|
| Quién vende | **Alcohn = CUIT personal del dueño**, Responsable Inscripto desde 2026-12-01 | Dueño 2026-12-17 |
| Desde cuándo se cobra IVA | **2027-01-02**. Diciembre 2026 se factura por el monotributo de la hermana | POL-110 |
| Cómo se muestran los precios | **Finales, IVA incluido** ("$70.000 IVA incluido"). El vendedor ve y cobra el precio final, sin cuentas | POL-110 |
| Costos de compra | Con **Factura A a la CUIT de Alcohn** → se cargan **sin IVA** | POL-109 |
| Tasa municipal | **No** se paga (no inscripto) | Dueño 2026-12-17 |
| Comisiones de cobro | Mercado Pago y Openpay **hay que tenerlas en cuenta** (y llevan IVA) | Dueño 2026-12-17 |
| Ganancias | Que Economía muestre una **proyección aproximada** | Dueño 2026-12-17 |
| Ingresos Brutos | El dueño **lo está averiguando** (tasa, Provincia o Convenio Multilateral) | Pendiente |

---

## 2. La idea central: de cada venta, qué plata es tuya

Hoy (monotributo) todo lo que paga el cliente es "venta". Desde enero, **no**:

```
Cliente paga                         $70.000   ← lo que ve el vendedor
  − IVA (21/121 del precio)          −$12.149   ← es de ARCA, no tuyo
= Venta neta                         $57.851   ← esto es lo que vendiste de verdad
  − Ingresos Brutos (3,5 % supuesto)  −$2.025
  − Comisión de cobro (si pagó con MP/Openpay)
  − Impuesto al cheque (≈ 0,6 % al entrar)
= Lo que queda para costos y ganancia
```

**Regla para toda la app**: Economía, márgenes y precios se calculan sobre la **venta neta**. El precio final solo se usa para cobrar y facturar.

---

## 3. Cómo funciona hoy (lo que habría que cambiar)

| Pieza | Hoy | Problema desde enero |
|---|---|---|
| **Ventas brutas** (Economía) | Suma `valor` de los pedidos (precio final) | Incluiría el IVA → ganancia inflada un 17 % de la venta |
| **Costo de fabricación** por ítem | Trigger con `fabricacion_parametros` (material, mango, tubo, amortización…) | Desde 2026-12-22 el bronce va sin IVA; el resto de los insumos todavía con el precio que se cargó (¿con o sin IVA?) |
| **Fijos** (Gastos) | Sueldos, monotributos, contador, luz, agua, internet, alquiler, seguro, crédito — montos totales | No distingue si tienen IVA recuperable |
| **Extras** (Gastos) | Publicidad, envíos, varios, automatizaciones, remodelaciones, **impuestos** (casi siempre 0) | Igual; y "impuestos" no separa IIBB, cheque, Ganancias |
| **Gastos automáticos** (Meta, Google, OpenAI, Claude) | Se suma **IVA 21 %** al gasto (`control_gastos_config.iva_pct`) + 2 % de otros impuestos en USD | Si como RI ese IVA se recupera, el gasto está **sobreestimado** |
| **Comisiones** Mercado Pago / Openpay | **No se registran** en ningún lado | Es un costo real que hoy no se ve |
| **Recargo de tarjeta** | Link = transferencia **+15 %** (POL-003) | ¿Sigue? ¿Cubre la comisión + su IVA? |
| **Objetivo de rentabilidad** | 25 % (`control_gastos_config`) sobre ventas | ¿Sobre venta final o neta? |

---

## 4. Clasificación de cada gasto

Cada gasto se carga de una de tres formas. La app tendría que pedir **cuál es** al cargarlo (o tenerlo fijo por rubro).

| Tipo | Qué significa | Cómo se carga | IVA |
|---|---|---|---|
| **A — Con Factura A a Alcohn** | El proveedor es RI y te factura a tu CUIT | **Neto** (sin IVA) | El IVA va a **crédito fiscal** (a favor) |
| **B — Sin IVA recuperable** | Sueldos, monotributistas (Factura C), sin factura, Factura B | **Total pagado** | No hay |
| **C — Impuesto** | IIBB, cheque, autónomos, Ganancias | Aparte, en su renglón | No |

Rubros actuales, para que el dueño y el contador los marquen:

| Rubro | Tipo probable | A confirmar |
|---|---|---|
| Bronce (planchuela) | **A** (ya decidido) | — |
| Otros insumos de fabricación (mango, tubo, varilla, prisionero, caja, soporte, fresas) | ¿A o B? | ¿Los proveedores dan Factura A? |
| Sueldos | **B** | ¿Están en relación de dependencia o facturan? (cambia cargas sociales) |
| Monotributos | **B** | ¿De quiénes son? El del dueño **desaparece** y aparece **autónomos** |
| Contador | ¿A o B? | Si es RI y factura A, es A |
| Alquiler | ¿A o B? | Depende del dueño del local |
| Luz, agua, internet | ¿A? | Que las facturas salgan a la CUIT de Alcohn como RI |
| Seguro | ¿A? | Ídem |
| Envíos Correo Argentino | ¿A? | Factura de Correo a la CUIT |
| Publicidad Meta / Google | ❓ | IVA de servicios digitales: ¿se computa como crédito? (contador) |
| Automatizaciones (OpenAI, Claude, etc.) | ❓ | Ídem |
| Comisiones Mercado Pago / Openpay | **A** (la comisión lleva IVA y te la facturan) | Confirmar que facturen a la CUIT de Alcohn |

---

## 5. Impuestos nuevos

| Impuesto | Se calcula sobre | Tasa | Dónde va | Entra en el precio | Estado |
|---|---|---|---|---|---|
| **IVA** | Venta neta (débito) − compras tipo A (crédito) | 21 % | Recuadro "IVA del mes" (no es gasto) | Sí, se suma al final | Decidido |
| **Ingresos Brutos** | Venta neta | ❓ ~1,5 a 5 % | Gasto del mes, renglón propio | **Sí** | Dueño averiguando |
| **Impuesto al cheque** | Cada peso que **entra y sale** del banco (Mercado Pago incluido) | 0,6 % + 0,6 % | Gasto del mes; parte se descuenta de Ganancias | **Sí** | A confirmar alcance |
| **Comisiones MP / Openpay** | Lo cobrado por ese medio | Según contrato, **+ IVA** | Gasto del mes (neto); el IVA a crédito | **Sí** (o lo cubre el recargo) | Hay que cargar tasas |
| **Autónomos** | Fijo por mes | Según categoría | Fijo | Vía fijos | Reemplaza al monotributo del dueño |
| **Ganancias** | Ganancia del año | Escala persona humana (5 % a 35 %) | Proyección aparte | No por sello; define cuánto te queda | Proyección aproximada |
| **Tasa municipal** | — | — | — | — | No aplica (decisión) |

### Retenciones y percepciones (no son gasto, pero sacan plata antes)
Mercado Pago, bancos y algunos proveedores te **descuentan por adelantado** IIBB e IVA. Después se restan de lo que hay que pagar. La app debería mostrar el **saldo a favor acumulado** para que nadie se olvide de usarlo. Hace falta saber de dónde sacar ese dato (¿resumen de MP? ¿lo carga el contador?).

---

## 6. Boceto de la hoja de Economía (mensual)

```
VENTAS
  Cobrado a clientes (precio final)                 $18.437.134
  − IVA de las ventas                               −$3.199.834
  = VENTA NETA                                      $15.237.300   ← la cifra principal

COSTOS DIRECTOS (sin IVA)
  − Fabricación (material e insumos)
  − Comisiones de cobro (MP / Openpay)
  − Envíos que paga Alcohn

IMPUESTOS SOBRE LA VENTA
  − Ingresos Brutos
  − Impuesto al cheque
  = MARGEN DE CONTRIBUCIÓN                          (lo que deja vender)

GASTOS DE ESTRUCTURA (sin IVA)
  − Sueldos y cargas · Autónomos · Alquiler · Servicios · Contador · Seguro
  − Publicidad · Automatizaciones · Varios
  = RESULTADO ANTES DE GANANCIAS

  − Ganancias proyectado (aprox.)
  = RESULTADO FINAL

─────────────────────────────────────────────
RECUADRO «IVA DEL MES» (aparte, no es ganancia ni gasto)
  IVA cobrado en ventas                 (débito)
  − IVA de compras con Factura A        (crédito)
  − Retenciones / percepciones sufridas
  = A pagar a ARCA  (o saldo a favor)       vence el mes siguiente
```

Y en "Mes en curso": cuánto IVA y cuánto IIBB vas juntando, para **separar esa plata** y no gastarla.

---

## 7. Ganancias proyectado

Como Alcohn es la CUIT personal del dueño:

- Ganancias se paga **una vez por año** sobre la ganancia del año (con **anticipos** durante el año siguiente).
- Se calcula con la **escala de persona humana** (de 5 % a 35 %, por tramos) menos las **deducciones personales** (mínimo no imponible, especial por autónomo, cargas de familia). Los tramos los actualiza ARCA cada año: la app los tendría en una tabla que se actualiza, no escritos en el código.
- Se le resta lo pagado de **impuesto al cheque** que se puede computar.
- ⚠️ **Retiro del dueño**: si en "Sueldos" hay un monto que es el retiro del propio dueño, para Ganancias **no se descuenta** (no es un gasto de la empresa, es la ganancia). La proyección tiene que sumarlo de vuelta.

En la hoja: "Ganancia acumulada del año → impuesto estimado → **cuánto apartar por mes**".

---

## 8. Cómo sale el precio de un sello

```
precio neto  = (costo de fabricación + parte de los fijos + ganancia buscada)
               ÷ (1 − Ingresos Brutos − cheque − comisión del medio de cobro)
precio final = precio neto × 1,21          ← esto es lo que ve el vendedor
```

Con los promedios de **noviembre 2026** (209 sellos, venta promedio por sello $88.216):

| Componente por sello | $ |
|---|---|
| Fabricación (sin IVA) | 11.939 |
| Fijos + publicidad + automatizaciones + envíos (sin IVA, best case) | 63.031 |
| Ganancia igual a la de noviembre | 6.460 |
| Subtotal | 81.430 |
| ÷ (1 − 3,5 % IIBB − 0,7 % cheque) **(supuestos)** | 85.000 neto |
| **× 1,21 = precio final** | **≈ 102.900** (hoy promedio 88.216 → **+17 %**) |

Dos cosas que muestra esta cuenta:

1. **Lo que más pesa en el precio son los fijos, no el bronce**: ~63.000 por sello contra ~12.000 de fabricación. Por eso el precio depende mucho de **cuántos sellos se venden por mes**: con 250 sellos los fijos por sello bajan a ~52.700; con 170 suben a ~77.500.
2. Una **calculadora de precio por medida** en la app tendría que dejar mover el volumen del mes y la ganancia buscada, y mostrar: "con el precio de hoy te queda X; para ganar Y tiene que salir Z".

---

## 9. Simulación: noviembre 2026 con IVA

Datos reales de la app (pedidos de venta de noviembre + Gastos + gastos automáticos). Aguinaldo no incluido.

| | Hoy (como se ve en la app) | Mismos precios, como RI |
|---|---|---|
| Ventas | 18.437.134 | 15.237.300 (neto) |
| Fabricación | −3.019.320 | −2.495.306 |
| Fijos (sueldos, alquiler, servicios, monotributos…) | −8.975.000 | −8.975.000 |
| Envíos | −470.000 | −388.430 |
| Publicidad | −3.752.297 (con IVA) | −3.101.072 (si el IVA se recupera) |
| Automatizaciones | −870.886 | −710.148 |
| Ingresos Brutos (3,5 % supuesto) | — | −533.306 |
| Impuesto al cheque (~1,2 % supuesto) | — | −221.000 |
| **Resultado** | **≈ +1.350.000** | **≈ −1.190.000** |

**Lectura**: con los mismos precios y el IVA adentro, el mismo mes de noviembre pasa de ganar ~1,35 M a **perder ~1,2 M**. Para quedar igual, los precios finales tendrían que subir **≈ 17 %**, sin contar comisiones de cobro ni Ganancias. Y esto es el **mejor caso** (todo el IVA de compras recuperado): si el de publicidad no se recupera, es peor.

⚠️ Es una cuenta aproximada para dimensionar. No dice cuánto bajarían las ventas si sube el precio.

---

## 10. Transición diciembre → enero

- **Hasta 2027-01-01**: ventas por el monotributo de la hermana → en Economía venta neta = venta final (no hay IVA).
- **Desde 2027-01-02**: venta neta = final ÷ 1,21.
- Para comparar meses, los gráficos y la tabla anual usan **siempre venta neta**. Los meses viejos quedan igual (no tenían IVA).
- **Pedidos señados en diciembre y cobrados en enero**: **no los factura Alcohn** (dueño, 2026-12-21: solo se facturan las ventas hechas desde el 2-ene; ver `PLAN_ENERO_2027.md` D16).
- Los costos de compras de diciembre con Factura A ya son crédito fiscal (saldo a favor para enero).

---

## 11. Qué habría que hacer en la app (después de revisar esto)

| Fase | Qué | Depende de |
|---|---|---|
| 1. Datos | Clasificar cada rubro de Gastos (A / B / C); tabla de impuestos con vigencia (IIBB, cheque, comisiones, IVA) | §4 y §5 respondidas |
| 2. Economía | Venta neta, renglones de impuestos, recuadro "IVA del mes", comparativo con meses viejos | Fase 1 |
| 3. Gastos automáticos | No sumar IVA cuando se recupera; comisiones MP/Openpay | Contador (Meta/Google) |
| 4. Calculadora de precios | Precio por medida según volumen y ganancia buscada | Fase 2 |
| 5. Lista nueva | Cargar precios finales en `precios_*` con vigencia 2027-01-02; web y bot mostrando "IVA incluido" | Fase 4 + decisión del dueño |
| 6. Ganancias | Proyección anual con escala y deducciones | Datos del contador |

---

## 12. Preguntas

### Para el contador
1. **Ingresos Brutos**: ¿Provincia de Buenos Aires o Convenio Multilateral (vendemos a todo el país)? ¿Qué tasa para fabricación y venta a consumidor final?
2. **IVA de Meta, Google, OpenAI, Claude** (servicios digitales del exterior): ¿se computa como crédito fiscal?
3. **Observación 10217 de ARCA** (transición desde Monotributo): ¿limita el crédito fiscal de estos primeros meses? (Q-FAC-011)
4. **Impuesto al cheque**: ¿qué cuentas lo pagan (bancos, Mercado Pago)? ¿Cuánto se computa a Ganancias?
5. **Autónomos**: ¿categoría y monto mensual?
6. **Retenciones / percepciones**: ¿de dónde sale el dato mes a mes (MP, bancos, proveedores)? ¿Lo informa él?
7. **Ganancias**: deducciones que aplican al dueño; si conviene que la app muestre la proyección con la escala del año.
8. **Sueldos**: ¿cargas sociales nuevas si hay empleados registrados?
9. **Restante cobrado en enero de un pedido señado en diciembre**: ¿cómo se factura?

### Para el dueño
1. ¿Qué **gastos** vienen con Factura A a tu CUIT? (completar §4)
2. **Comisiones**: ¿qué porcentaje cobran Mercado Pago y Openpay, y qué parte de las ventas entra por cada uno?
3. **Recargo de tarjeta +15 %**: ¿se mantiene? ¿Sobre el precio con IVA?
4. ¿Alguno de los **sueldos** es tu retiro? (cambia la proyección de Ganancias)
5. **Ganancia buscada**: ¿el objetivo de 25 % es sobre la venta neta?
6. La **calculadora de precios**: ¿con qué volumen mensual querés calcular (el del último mes, un promedio, uno que elijas)?
