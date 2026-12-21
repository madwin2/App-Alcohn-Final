# Plan — Facturación electrónica con ARCA (Responsable Inscripto)

**Plan general (2026-12-21, vale por encima de este)**: [`PLAN_ENERO_2027.md`](PLAN_ENERO_2027.md).

**Estado (2026-12-02)**: conexión técnica lista en homologación y **en producción** (VPS, PV 4, certificado vigente hasta 2028-12-01; emisión real bloqueada hasta la primera factura acordada). PDF diseñado. Tablas diseñadas sin aplicar; la app va al final (POL-103).
**Contexto**: desde el 2026-12-01 Alcohn es **Responsable Inscripto**. Antes emitía Factura C a mano y solo cuando el cliente la pedía ([Q-EMP-005](docs/14-open-questions/empresa.md)). Las preguntas que faltan responder están en [`docs/14-open-questions/facturacion.md`](docs/14-open-questions/facturacion.md) (Q-FAC-001…).

> ⚠️ Lo fiscal (qué se factura, cuándo, a quién, con qué alícuota) lo define el **contador**, no este plan. Acá se marca con ❓ todo lo que hay que confirmar con él antes de programar.

---

## 1. Qué cambia con Responsable Inscripto

| Antes (Monotributo) | Ahora (RI) | Efecto en la app |
|---|---|---|
| Factura C, sin IVA | **Factura A** a otro RI / monotributista (IVA discriminado) y **Factura B** a consumidor final (IVA contenido) | Hay que saber la **condición frente al IVA** de cada cliente |
| Factura solo si la piden | 🔶 En general, **toda venta necesita comprobante** (❓ Q-FAC-001) | Pasa de ~ocasional a **cientos por mes**: a mano no escala |
| Precio único | El precio pasa a tener **neto + IVA 21 %** | ❓ ¿Se mantienen los precios finales o suben? (Q-FAC-004) |
| — | Correcciones = **Nota de crédito** (no se borra una factura) | Cancelaciones y descuentos posteriores necesitan NC |

## 2. Cómo se conecta la app con ARCA

ARCA expone **web services SOAP** para sistemas propios. Se necesitan dos:

| Servicio | Para qué |
|---|---|
| **WSAA** (autenticación) | Con un **certificado digital** de la CUIT se firma un pedido y ARCA devuelve un *token + sign* válido **12 h** |
| **WSFEv1** (factura electrónica) | `FECompUltimoAutorizado` (último número), `FECAESolicitar` (pedir el **CAE** = la factura queda emitida), `FECompConsultar` (verificar), `FEParamGet*` (tablas) |
| *Opcional*: **Padrón / constancia de inscripción** | Con un CUIT trae razón social, domicilio y condición de IVA → evita que el equipo los tipee para Factura A |

Hay dos ambientes: **homologación** (pruebas, certificado propio y gratis) y **producción**.

### Pasos en la cuenta de ARCA (los hace el dueño con su clave fiscal)

1. **Crear un punto de venta nuevo tipo "Factura Electrónica – Web Services"** (*Administración de puntos de venta y domicilios*). El que se usa hoy en "Comprobantes en línea" no sirve para web services. ❓ Q-FAC-007
2. **Generar la clave privada y el pedido de certificado (CSR)** — lo hacemos nosotros en el VPS; la clave privada **nunca sale del servidor**.
3. **Subir el CSR** en *Administración de Certificados Digitales* → descargar el certificado.
4. **Asociar el certificado al servicio `wsfe`** en *Administrador de Relaciones de Clave Fiscal* (y `ws_sr_constancia_inscripcion` si usamos padrón).
5. Lo mismo en **homologación** (vía *WSASS*) para probar sin emitir facturas reales.

### Alternativa: proveedor intermediario

| Opción | A favor | En contra |
|---|---|---|
| **A. Conexión directa** (recomendada) | Sin costo mensual; control total; ya tenemos VPS con workers (andreani, micorreo) donde corre igual | Hay que programar WSAA/WSFE, el PDF y el QR; SOAP + certificados |
| **B. Proveedor con API REST** (TusFacturasAPP, Facturante, Afip SDK, etc.) | Más rápido de arrancar; PDF y envío por mail incluidos | Pago mensual por volumen; el certificado/clave quedan en un tercero; dependemos de su disponibilidad |

**Recomendación**: **A**. El alcance que necesitamos (A, B y notas de crédito de un solo punto de venta) es chico y estable, y el patrón worker-en-VPS ya existe. Si el contador usa un sistema contable que ya factura vía API (❓ Q-FAC-010), conviene reevaluar B para no tener dos fuentes de verdad.

## 3. Arquitectura propuesta

```
App (Pedidos / Envíos)        Tienda web (checkout)
        │  "Facturar"                │  datos fiscales opcionales
        ▼                            ▼
 Supabase: tabla `facturas` (estado = pendiente)  ◄── trigger / botón
        │
        ▼  (cola, una a la vez)
 facturacion-worker (VPS Hetzner, PM2)
   ├─ WSAA: certificado + clave (solo en el VPS) → token 12 h (cacheado)
   ├─ WSFEv1: último número → FECAESolicitar → CAE
   ├─ genera PDF (con QR obligatorio de ARCA) → Storage `facturas`
   └─ actualiza `facturas` (emitida / error)
        │
        ▼
 Envío al cliente: WhatsApp (bot actual) y/o mail
```

### ¿Por qué un worker en el VPS y no una edge function de Supabase?

- **Certificado y clave privada** quedan en una sola máquina controlada, no en secretos de Supabase compartidos con la web.
- Los servidores de ARCA usan **TLS viejo** (error conocido *"dh key too small"* en Node/OpenSSL modernos); en el VPS se puede ajustar, en Edge (Deno) no.
- La numeración es **secuencial por punto de venta y tipo**: un único proceso que emite de a una evita saltos y duplicados.

### Garantía de "nunca facturar dos veces"

1. La fila en `facturas` se crea **antes** de llamar a ARCA (con índice único por orden + tipo + motivo).
2. El worker la pasa a `emitiendo` con el número que va a pedir.
3. Si ARCA no responde (timeout), **antes de reintentar** consulta `FECompConsultar` con ese número: si existe, guarda el CAE; si no, reintenta.
4. Una factura emitida **no se borra ni se edita**: solo se anula con nota de crédito.

## 4. Datos (borrador)

**`facturas`** (nueva)
- `orden_id`, `tipo_comprobante` (1 Factura A · 6 Factura B · 3 NC A · 8 NC B), `punto_venta`, `numero`
- Receptor: `doc_tipo` (80 CUIT · 96 DNI · 99 sin identificar), `doc_numero`, `razon_social`, `condicion_iva_receptor`, `domicilio`
- Importes: `neto`, `iva`, `total`, `alicuota` (21 %), detalle de ítems (json)
- `cae`, `cae_vencimiento`, `fecha_emision`
- `estado`: `pendiente` · `emitiendo` · `emitida` · `error` · `anulada` (con NC)
- `comprobante_asociado_id` (para NC), `pdf_path`, `enviada_at`, `error_mensaje`, `request/response` de ARCA (auditoría), `creado_por`

**Datos fiscales del cliente** (en `clientes` o en tabla aparte, porque una persona puede facturar a nombre de su empresa)
- `cuit`, `razon_social`, `condicion_iva`, `domicilio_fiscal`
- Hoy `clientes.dni` casi nunca se completa → para Factura B a consumidor final alcanza "sin identificar" hasta cierto monto (❓ Q-FAC-006).

**Tienda web**: el checkout debería preguntar "¿Necesitás Factura A?" y pedir CUIT. Toca el otro repositorio (comparte la base).

## 5. Cuándo se emite (a definir con el contador)

El modelo de cobro de Alcohn es **seña + restante**, y eso es lo más delicado:

| Opción | Cómo sería | Nota |
|---|---|---|
| 1. Una factura al cobrar el total | Se emite al pasar a `Transferido` (o al confirmar el pago web) por el total del pedido | La más simple. ❓ ¿Es válido no facturar la seña al cobrarla? |
| 2. Factura de seña + factura del restante | Una al cobrar la seña (alta) y otra al pasar a `Transferido` | 🔶 La seña que congela precio suele generar IVA al cobrarse — confirmar |
| 3. Manual con botón | El equipo aprieta "Facturar" en Pedidos | Útil como primer paso, pero no automatiza |

Otros casos a definir: **envío** cobrado por Alcohn (Correo) se factura junto; **Andreani** lo paga el cliente aparte (no se factura); `Prueba` / `Regalo` / `Garantía` no se facturan como venta (❓); **recargo de tarjeta +15 %** forma parte del precio; **pedido cancelado** con seña → NC; **Cyprea** (sellos de lacre) ¿misma CUIT? (Q-FAC-009).

## 6. PDF y obligaciones de forma (verificar con el contador)

- **Código QR de ARCA** en cada factura (obligatorio).
- **Factura B**: mostrar el **IVA contenido** (Ley 27.743, "transparencia fiscal al consumidor").
- **Condición frente al IVA del receptor** informada en cada comprobante (campo `CondicionIVAReceptorId` de WSFEv1).
- Datos del emisor: razón social, CUIT, IIBB, inicio de actividades, domicilio.

## 7. Fases

| Fase | Qué | Resultado |
|---|---|---|
| **0. Definiciones** | Responder Q-FAC-001…010 con el contador; armar punto de venta y certificado de homologación | Reglas claras |
| **1. Conexión en homologación** | Worker con WSAA + WSFEv1; emitir Factura B y A de prueba; PDF con QR | Factura de prueba válida en homologación |
| **2. Botón "Facturar" en Pedidos** | Tabla `facturas`, datos fiscales del cliente, botón manual, ver/descargar PDF, mandar por WhatsApp | El equipo deja de usar "Comprobantes en línea" |
| **3. Automático** | Emisión al pasar al estado que se defina (Q-FAC-002) + desde la web; reintentos; alertas de error en Notificaciones | Cero facturas a mano |
| **4. Notas de crédito y reportes** | NC desde la factura; resumen mensual de IVA ventas en Economía (y para el contador) | Cierre de mes simple |

## 7.1 Decisiones del dueño (2026-12-01)

- **Fase 2 en curso**: tabla `facturas` + datos fiscales del cliente + PDF de Alcohn. Datos fiscales en **tabla aparte** (`clientes_fiscales`, con RLS) y no como columnas de `clientes`, que no tiene RLS → [entidad](docs/05-data/entidades/factura.md).
- **Facturación automática**: es el objetivo, pero **todavía no**: hay cobros que entran en la cuenta de la hermana (Q-FAC-012).
- **Flujo decidido (dueño, 2026-12-21)**: los vendedores registran como siempre; cuando la venta llega a **Despachado / Seguimiento Enviado**, un proceso por tandas toma esas ventas, separa las que se transfirieron a la cuenta de Alcohn (las de la cuenta de la hermana no se facturan), pide CUIT/DNI por WhatsApp a quien no lo tenga, emite y manda la factura por el bot. Todos los clientes se identifican (CUIT o DNI, pedido junto con el mail). Cyprea no factura; los sellos de lacre de la app sí. El contador toma todo de ARCA. El **bot revisa en la conversación** del cliente a qué cuenta fueron sus transferencias; después carga los datos de facturación, emite, guarda y envía la factura. **Una factura por venta** (reemplaza seña + restante de POL-101).
- **Conciliación con el banco**: más adelante.
- **Envío por WhatsApp o mail**: a definir cuál conviene; todavía no.

## 7.2 Decisiones del dueño (2026-12-02)

- **Una factura por la seña y otra por el restante** (POL-101). Responde la tabla de §5: es la opción 2.
- **"No facturar"** por pedido, con motivo: ya facturado por fuera, no corresponde, efectivo, otro (POL-102). Validez fiscal de los motivos: contador.
- Domicilio del emisor: Alberti 1254, Oficina 2 – Mar del Plata, Buenos Aires. Ingresos Brutos = CUIT. Punto de venta de la app: **4** (RECE para aplicativo y web services).
- **Prueba, Regalo y Garantía no se facturan** (POL-104).
- Inicio de actividades: **12/2022**.
- **La parte de la app va al final** (POL-103): primero se deja todo lo demás listo; las tablas se aplican junto con la app.

## 8. Riesgos

- **Facturar dos veces o saltear números** → cola única + consulta antes de reintentar (§3).
- **ARCA caído** (pasa seguido a fin de mes) → la factura queda `pendiente` y el worker reintenta; nunca bloquea el pedido.
- **Datos del cliente incompletos** para Factura A → la factura queda en error visible con qué falta.
- **Base compartida sin staging** (Q-ARQ-004) → migraciones con permiso explícito; homologación de ARCA sí es un ambiente de prueba real.
- **Seguridad**: muchas tablas sin RLS ([auditoría](docs/audits/seguridad.md)) → `facturas` y datos fiscales **con RLS desde el primer día**.
