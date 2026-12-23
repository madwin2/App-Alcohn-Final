# Preguntas abiertas — Facturación (ARCA, Responsable Inscripto)

Plan general (2026-12-21): [`PLAN_ENERO_2027.md`](../../PLAN_ENERO_2027.md); preguntas nuevas P1–P10 en su §7. Plan técnico: [`PLAN_FACTURACION_ARCA.md`](../../PLAN_FACTURACION_ARCA.md). Contexto: desde 2026-12-01 Alcohn es Responsable Inscripto (antes Factura C a pedido, [Q-EMP-005](empresa.md)).

<a id="q-fac-001"></a>
### Q-FAC-001
- **Módulo**: Facturación · **Estado**: parcial (2026-12-02)
- **Pregunta**: ¿Se factura **toda** venta o se sigue facturando solo a quien la pide? (Para el contador.)
- **Por qué importa**: define si la emisión es automática para todos los pedidos (cientos por mes) o un botón ocasional.
- **Impacto**: alto.
- **Respuesta (dueño, 2026-12-02)**: se factura cada venta **salvo** que en el pedido se marque **"No facturar"** con un motivo (ver Q-FAC-002 y POL-101). Falta que el contador confirme qué motivos son válidos fiscalmente (p. ej. ventas en efectivo).

<a id="q-fac-002"></a>
### Q-FAC-002
- **Módulo**: Facturación / Venta · **Estado**: reemplazada (2026-12-21) → ver Q-FAC-012
- **Pregunta**: Con el cobro en **seña + restante**, ¿se emite una factura al cobrar el total (`Transferido` / pago web confirmado) o una por la seña y otra por el restante? (Para el contador.)
- **Por qué importa**: decide qué estado de la venta dispara la factura y si un pedido tiene una o dos.
- **Impacto**: alto.
- **Respuesta (dueño, 2026-12-02)**: **una factura por la seña** (al cobrarla) **y otra por el restante** (al cobrarlo). Cada pedido puede marcarse **"No facturar"** con motivo: ya se le mandó una factura por fuera (p. ej. por el total antes de cargar el pedido), no corresponde facturar, se paga en efectivo, u otro. → POL-101, POL-102 y [entidad factura](../05-data/entidades/factura.md).

<a id="q-fac-003"></a>
### Q-FAC-003
- **Módulo**: Facturación · **Estado**: parcial (2026-12-02)
- **Pregunta**: ¿Los pedidos `Prueba`, `Regalo` y `Garantía` llevan algún comprobante? ¿El envío por Correo cobrado por Alcohn va en la misma factura? ¿Qué pasa con un pedido cancelado que ya tenía seña?
- **Impacto**: medio.
- **Respuesta (dueño, 2026-12-02)**: los pedidos **Prueba, Regalo y Garantía no llevan ningún comprobante** → POL-104. (Envío por Correo y pedido cancelado con seña: siguen abiertos.)

<a id="q-fac-004"></a>
### Q-FAC-004
- **Módulo**: Precios · **Estado**: parcial (2026-12-17)
- **Pregunta**: ¿Los precios de lista actuales pasan a ser **finales con IVA incluido** (se absorbe el 21 %) o se suben? ¿Cambia el recargo de tarjeta +15 % (POL-003)?
- **Por qué importa**: la factura separa neto e IVA desde el precio; además afecta márgenes en Economía.
- **Impacto**: alto.
- **Respuesta (dueño, 2026-12-17)**: desde el **2027-01-02** hay **lista nueva** con precios **finales, IVA incluido**; la app muestra el precio final para que el vendedor no haga cuentas (POL-110). Diciembre 2026 se factura por el monotributo de la hermana. Falta: los valores de la lista nueva. **Recargo de tarjeta (2026-12-21): se mantiene +15 %** sobre el precio final con IVA.

<a id="q-fac-005"></a>
### Q-FAC-005
- **Módulo**: Facturación / Clientes · **Estado**: parcial (2026-12-21)
- **Pregunta**: ¿Cómo se pide el CUIT para Factura A: lo pide el vendedor por WhatsApp, lo carga el cliente en la web, ambos? ¿Quién lo carga en la app?
- **Impacto**: medio.
- **Respuesta (dueño, 2026-12-21)**: en el mismo paso en que hoy se le pide el **mail** al cliente para registrarlo, se le pide también **CUIT** (o **DNI** si no tiene). Eso queda guardado como sus datos de facturación. Falta: en qué pantalla o mensaje exacto ocurre ese paso (bot, vendedor o web) y cómo se distingue si el CUIT es de un Responsable Inscripto (Factura A) o de un monotributista/consumidor final (Factura B) → se puede consultar el padrón de ARCA con el CUIT.

<a id="q-fac-006"></a>
### Q-FAC-006
- **Módulo**: Facturación · **Estado**: pendiente
- **Pregunta**: ¿Desde qué monto una Factura B a consumidor final tiene que identificar al comprador (DNI)? (Para el contador; el monto cambia por resolución.)
- **Por qué importa**: hoy casi ningún cliente tiene DNI cargado.
- **Impacto**: medio.
- **Respuesta (dueño, 2026-12-21)**: desde ahora **todos los clientes se identifican** (CUIT o DNI), sin importar el monto. Si falta, el bot se lo pide antes de facturar (ver Q-FAC-012). El monto límite ya no condiciona el diseño.

<a id="q-fac-007"></a>
### Q-FAC-007
- **Módulo**: Facturación · **Estado**: pendiente
- **Pregunta**: ¿Qué puntos de venta tiene hoy la CUIT y de qué tipo? ¿Quién tiene la clave fiscal para crear el punto de venta "Web Services" y el certificado?
- **Impacto**: alto (bloquea la conexión).
- **Respuesta (2026-12-21)**: resuelta. El dueño tiene la clave fiscal. Ya existe el **punto de venta 4** (web services), el certificado de producción está en el VPS (vigente hasta 2028-12-01) y la conexión se probó en homologación y en producción el 2026-12-01/02 (ver estado en `PLAN_FACTURACION_ARCA.md`).

<a id="q-fac-008"></a>
### Q-FAC-008
- **Módulo**: Facturación · **Estado**: pendiente
- **Pregunta**: ¿Cómo se entrega la factura: WhatsApp (bot), mail, ambos? ¿Quién la emite mientras no sea automática?
- **Impacto**: bajo-medio.
- **Respuesta (dueño, 2026-12-21)**: se envía **por WhatsApp, con el bot, automática**. Lo que el cliente transfiere a la **cuenta de la hermana (Catalina Moreno)** **no se factura** por Alcohn.

<a id="q-fac-009"></a>
### Q-FAC-009
- **Módulo**: Facturación / Empresa · **Estado**: pendiente
- **Pregunta**: ¿Cyprea (sellos de lacre) y MercadoLibre facturan con la misma CUIT y el mismo punto de venta?
- **Impacto**: bajo-medio.
- **Respuesta (dueño, 2026-12-21)**: **Cyprea no factura**. Los **sellos de lacre que se cargan en la app sí se facturan**, porque son de Alcohn. (MercadoLibre: sigue abierto.)

<a id="q-fac-010"></a>
### Q-FAC-010
- **Módulo**: Facturación / Economía · **Estado**: pendiente
- **Pregunta**: ¿Qué sistema usa el contador (Xubio, Colppy, Tango, otro)? ¿Necesita que le exportemos algo (libro IVA ventas) o lo toma de ARCA?
- **Por qué importa**: si el contador ya factura por API desde su sistema, conviene conectarse a ese en vez de a ARCA directo.
- **Impacto**: medio.
- **Respuesta (dueño, 2026-12-21)**: el contador **lo toma de ARCA**. No hace falta exportarle nada; se mantiene la conexión directa (opción A del plan).

<a id="q-fac-011"></a>
### Q-FAC-011
- **Módulo**: Facturación · **Estado**: pendiente
- **Pregunta**: Al emitir una Factura A de prueba (homologación, 2026-12-01), ARCA devolvió la observación 10217: "El crédito fiscal discriminado en el presente comprobante solo podrá ser computado a efectos del Procedimiento permanente de transición al Régimen General". ¿Aplica a Alcohn por el paso de Monotributo a RI? ¿Hay que mostrar alguna leyenda en la factura? (Para el contador.)
- **Por qué importa**: puede afectar lo que se imprime en la Factura A y cómo la toma el cliente RI.
- **Impacto**: medio.
- **Nota (2026-12-21)**: el dueño no sabe qué significa; queda **para el contador**. Explicación simple: es un aviso (no un rechazo; la factura se autorizó) ligado al régimen de quienes pasan de Monotributo a Responsable Inscripto. Probablemente salió porque en homologación la CUIT todavía figura como monotributista. Se revisa en la **primera Factura A real**: si el aviso no aparece, no hay nada que hacer.

<a id="q-fac-012"></a>
### Q-FAC-012
- **Módulo**: Facturación / Cobros · **Estado**: pendiente
- **Pregunta**: Parte de los cobros entra en la **cuenta de la hermana** del dueño. ¿Qué ventas pasan por esa cuenta, cómo se facturan (¿las factura Alcohn igual? ¿otra CUIT?) y cómo se distingue en la app a qué cuenta entró cada pago?
- **Por qué importa**: el dueño quiere facturación **automática** (2026-12-01), pero no se puede automatizar sin saber qué pagos corresponden a la CUIT de Alcohn. También condiciona la futura conciliación con el banco.
- **Impacto**: alto (bloquea la emisión automática).
- **Respuesta (dueño, 2026-12-21)**: los vendedores registran las ventas **como siempre**. Cuando la venta ya está consumada (**Despachado** o **Seguimiento Enviado**), el bot revisa **a qué cuenta transfirió cada cliente** y factura **de a tandas** solo lo que entró en la cuenta de Alcohn (p. ej. "hoy se enviaron 10 ventas, 7 transfirieron a Julián → se facturan esas 7"). Lo transferido a la cuenta de la hermana no se factura (Q-FAC-008). Si al cliente le falta CUIT o DNI, el bot se lo pide antes de facturar.
- **Cómo sabe a qué cuenta transfirió (dueño, 2026-12-21)**: lo revisa **el bot**, en la conversación del cliente. Mira los comprobantes de transferencia que mandó el cliente y a qué cuenta fueron. Después carga los datos de facturación, emite la factura, la guarda y la envía. Los vendedores no marcan nada.
- **Decisión (dueño, 2026-12-21)**: se factura **por tandas, una factura por venta**, cuando pasa a Seguimiento Enviado. Reemplaza "una factura por la seña y otra por el restante" (Q-FAC-002 / POL-101).

<a id="q-fac-013"></a>
### Q-FAC-013
- **Módulo**: Facturación · **Estado**: documentada (2026-12-02)
- **Pregunta**: Datos del emisor que van impresos en la factura: **domicilio comercial/fiscal** (¿Alberti 1254, Mar del Plata, u otro?), **número de Ingresos Brutos** (¿Convenio Multilateral o local?) y **fecha de inicio de actividades**.
- **Por qué importa**: hoy el PDF los muestra como `[COMPLETAR]`.
- **Impacto**: medio (bloquea la primera factura real).
- **Respuesta (dueño, 2026-12-02)**: domicilio **Alberti 1254, Oficina 2 – Mar del Plata, Buenos Aires** (el mismo del punto de venta 4). **Ingresos Brutos = número de CUIT**. Falta la **fecha de inicio de actividades**: es la que figura en la constancia de inscripción de ARCA para la CUIT (no cambia al pasar de Monotributo a RI) → confirmar ahí.
- **Respuesta (constancia de inscripción, 2026-12-02)**: inicio de actividades **12/2022** (ARCA informa solo el mes; actividad principal 259993 – fabricación de productos metálicos de tornería y/o matricería; secundaria 741000 – servicios de diseño especializado). Cargado como `EMISOR_INICIO_ACTIVIDADES=2022-12`; el PDF muestra "12/2022".

<a id="q-fac-014"></a>
### Q-FAC-014
- **Módulo**: Facturación / Seguridad · **Estado**: pendiente
- **Pregunta**: En ARCA (producción) la CUIT tiene otros certificados de web services: `Automatizacion 2025`, `n8n` y `afipsdk`, y un punto de venta 3 "CAE – Monotributo". ¿Se siguen usando? Si no, conviene **revocarlos** (y sacar sus autorizaciones en el Administrador de Relaciones): cualquiera que tenga esas claves privadas podría emitir comprobantes a nombre de la CUIT.
- **Impacto**: medio (seguridad).
- **Respuesta (dueño, 2026-12-21)**: **ya no se usan**; los hizo todos el dueño, así que no es urgente. Revocarlos queda como tarea de baja prioridad.


<a id="q-fac-015"></a>
### Q-FAC-015
- **Módulo**: Economía / Gastos / Precios · **Estado**: pendiente (2026-12-17)
- **Pregunta**: Cómo se leen Economía, Gastos y el precio de los sellos con IVA desde 2027-01-02: qué gastos tienen IVA recuperable, Ingresos Brutos (tasa; Provincia o Convenio Multilateral), impuesto al cheque, comisiones Mercado Pago / Openpay (con IVA), autónomos, retenciones/percepciones y proyección de Ganancias (CUIT personal del dueño).
- **Por qué importa**: con los precios actuales y el IVA adentro, noviembre 2026 pasaría de ganar ≈ 1,35 M a perder ≈ 1,2 M (simulación aproximada).
- **Impacto**: alto.
- **Detalle y lista de preguntas (contador / dueño)**: [`PLAN_IVA_ECONOMIA.md`](../../PLAN_IVA_ECONOMIA.md) §12. No se programa hasta revisarlo.
- **Nota (2026-12-21)**: el dueño aclara que esta es justamente la pregunta que planteó: hay que diseñarlo juntos. El punto de partida es el plan; lo que falta son las respuestas de §12 (contador y dueño), en especial la tasa de Ingresos Brutos.

<a id="q-fac-016"></a>
### Q-FAC-016
- **Módulo**: Facturación / Precios · **Estado**: parcial (2026-12-23)
- **Pregunta**: Las ventas van con IVA **10,5 %** por el tipo de producto (dueño, 2026-12-23). ¿Vale para **todo** lo que se factura, o el soldador, el mango de golpe, la base remachadora, los abecedarios y el **envío por Correo** van al 21 %? (Para el contador.)
- **Por qué importa**: la factura informa a ARCA una alícuota por línea; una mal puesta obliga a hacer nota de crédito. También cambia el precio sugerido de esos productos.
- **Impacto**: alto (antes de la primera factura de enero).
- **Mientras tanto**: Economía y la calculadora usan 10,5 % para todas las ventas (supuesto). `services/facturacion-worker` sigue usando 21 % en todas las líneas (`calcularImportes`, `IVA_21` por defecto) y la lista de precios programada para el 2027-01-02 se calculó con 21 %: hay que cambiar las dos cosas antes de esa fecha.
