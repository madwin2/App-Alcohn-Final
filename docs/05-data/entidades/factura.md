# Factura (`facturas`) y datos fiscales (`clientes_fiscales`)

**Estado (2026-12-02)**: 🔶 **diseñadas, no aplicadas** — se aplican al final, junto con la app (POL-103). La migración es [`migration_facturacion.sql`](../../../migration_facturacion.sql) y no se aplica sin permiso del dueño. Contexto: [integración ARCA](../../07-integrations/arca.md), [plan](../../../PLAN_FACTURACION_ARCA.md).

## `clientes_fiscales`

Datos para facturar a un cliente. **Tabla aparte de `clientes`** por dos motivos:
- `clientes` **no tiene RLS** y la tienda web la lee con la clave pública ([seguridad](../../audits/seguridad.md)); CUIT y razón social no se suman a esa exposición.
- Una persona puede facturar a su nombre o al de su empresa: un cliente puede tener varios datos fiscales, con uno **predeterminado**.

| Campo | Notas |
|---|---|
| `cliente_id` | FK a `clientes` (cascada) |
| `doc_tipo`, `doc_numero` | 80 CUIT · 86 CUIL · 96 DNI |
| `razon_social` | Como figura en ARCA |
| `condicion_iva_id` | Tabla de ARCA: 1 RI · 4 Exento · 5 Consumidor final · 6 Monotributo · … |
| `domicilio` | Obligatorio en la práctica para Factura A |
| `es_predeterminado` | Uno solo por cliente (índice único parcial) |

RLS: el equipo (`authenticated`) lee y edita; `anon` (web) no ve nada.

## `ordenes_no_facturar`

Pedidos marcados **"No facturar"** (POL-102). Tabla aparte para no tocar `ordenes` (la comparte la web).

| Campo | Notas |
|---|---|
| `orden_id` | PK y FK a `ordenes` |
| `motivo` | `facturada_por_fuera` (se mandó una factura antes, p. ej. por el total) · `no_corresponde` · `efectivo` · `otro` |
| `detalle` | Obligatorio con `otro` |
| `comprobante_externo` | Si ya se facturó por fuera: tipo y número |

⚠️ Qué motivos son válidos fiscalmente lo confirma el contador (Q-FAC-001).

## `facturas`

Un comprobante por fila (Factura A/B, Nota de crédito/débito A/B) y su estado frente a ARCA.

| Grupo | Campos | Notas |
|---|---|---|
| Vínculos | `orden_id`, `cliente_id`, `comprobante_asociado_id` | `orden_id` con **ON DELETE RESTRICT**: un pedido facturado no se puede borrar (se anula con nota de crédito). |
| Idempotencia | `clave_idempotencia` (única), `parte_pedido` | `parte_pedido`: `senia` · `restante` · `total` · `ajuste` · `otro`. Una sola factura activa por pedido y parte (índice único): no se factura dos veces la seña ni el restante. ⚠️ Desde 2026-12-21 es **una factura por venta** (POL-101): la parte normal pasa a ser `total`; revisar este diseño antes de aplicar la migración. |
| Comprobante | `ambiente`, `tipo_comprobante`, `punto_venta`, `numero`, `fecha`, `concepto` | `numero` lo asigna el worker al emitir. Único por ambiente/PV/tipo. |
| Receptor (copia) | `receptor_doc_tipo`, `receptor_doc_numero`, `receptor_nombre`, `receptor_condicion_iva_id`, `receptor_domicilio`, `condicion_venta` | Copia al momento de facturar: si el cliente cambia después, la factura no. |
| Ítems (copia) | `items` (jsonb), `importe_neto`, `importe_iva`, `importe_total`, `detalle_iva` | CHECK: neto + IVA = total. |
| ARCA | `estado`, `cae`, `cae_vencimiento`, `arca_observaciones`, `error_mensaje`, `intentos`, `emitida_at` | Estados abajo. |
| Archivo | `pdf_path` | Bucket privado `facturas` |

### Estados

```mermaid
stateDiagram-v2
  [*] --> pendiente: equipo o automático (INSERT)
  pendiente --> emitiendo: worker toma la fila
  emitiendo --> emitida: ARCA devuelve CAE
  emitiendo --> rechazada: ARCA rechaza (error visible)
  emitiendo --> incierta: se cortó la conexión y no se pudo confirmar
  incierta --> emitida: el worker consulta ARCA y la encuentra
  incierta --> pendiente: ARCA confirma que no existe
  rechazada --> [*]: se corrige y se crea otra
```

### Reglas en la base (no se pueden saltear)

- Una factura `emitida` **no se modifica** (solo `pdf_path` y `notas`) y **no se borra** (tampoco `emitiendo`/`incierta`). Trigger `facturas_proteger_emitidas`.
- Factura/NC/ND **A** exige CUIT del receptor. NC/ND exige `comprobante_asociado_id`.
- RLS: el equipo **lee** todo, **crea** solo filas `pendiente` sin número ni CAE y **borra** solo `pendiente`/`rechazada`. Nadie desde la app hace UPDATE: emitir lo hace el worker con la service role.
- Bucket `facturas` privado: el equipo lee; sube solo el worker.
