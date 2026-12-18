# ARCA — Facturación electrónica

**Estado (2026-12-01)**: Fase 1 en curso. El cliente de ARCA existe (`services/facturacion-worker`) y se probó contra **homologación**; **la app todavía no factura**. Plan completo: [`PLAN_FACTURACION_ARCA.md`](../../PLAN_FACTURACION_ARCA.md). Preguntas de negocio: [Q-FAC](../14-open-questions/facturacion.md).

## Qué es

Alcohn es **Responsable Inscripto** desde 2026-12-01. Para emitir Factura A/B y notas de crédito desde un sistema propio, ARCA ofrece dos web services SOAP:

| Servicio | Uso | Detalle |
|---|---|---|
| **WSAA** | Autenticación | Se firma un *TRA* con el certificado de la CUIT (CMS/PKCS#7) y ARCA devuelve token + sign por **12 h**. No da otro mientras haya uno vigente → se guarda en `.ta/`. |
| **WSFEv1** | Emisión | `FECompUltimoAutorizado` → `FECAESolicitar` (devuelve **CAE**) → `FECompConsultar`. Parámetros con `FEParamGet*`. |

Ambientes: **homologación** (`wsaahomo` / `wswhomo`, certificado desde WSASS) y **producción** (`wsaa` / `servicios1`, certificado desde *Administración de Certificados Digitales*).

## Mecanismo

✅ `services/facturacion-worker` (Node + TypeScript), mismo patrón que `micorreo-api-worker`: CLIs, sin servidor. Destino previsto: VPS (PM2) junto a los demás workers, porque ahí quedan el certificado y la clave, se puede ajustar el TLS de ARCA y un solo proceso garantiza la numeración secuencial.

Garantías ya implementadas:
- **No duplicar**: `emitir()` procesa de a un comprobante; si la conexión se corta después de enviar, consulta ese número en ARCA antes de hacer nada (resultados `emitida` / `no_emitida` / `incierta`).
- **Producción bloqueada** salvo `ARCA_ALLOW_EMIT_PRODUCCION=true` + `--confirmar`.
- **Importes**: neto e IVA se calculan desde el precio final y siempre suman el total al centavo.
- **QR** (RG 4892) generado desde los datos del comprobante.

## Verificado (2026-12-01)

- ✅ `FEDummy` en homologación: AppServer/DbServer/AuthServer OK.
- ✅ WSAA homologación recibe y valida la firma CMS (con un certificado de prueba no emitido por ARCA responde `cms.cert.untrusted`, que es lo esperado).
- ✅ Certificado de homologación real (alias `alcohnfacturacion`, vence 2028-11-30) creado en WSASS y autorizado para `wsfe`. Clave y certificado solo en `services/facturacion-worker/certs/` de la PC de desarrollo. En WSASS queda además un certificado viejo `Prueba1` que no usamos.
- ✅ Login WSAA real, parámetros, y emisión en homologación (PV 1): **Factura B** N° 27 ($30.000, CAE OK), **Factura A** N° 1 a un CUIT RI ($50.000, CAE OK), **Nota de crédito B** N° 1 asociada a la B 27, y `FECompConsultar` devuelve los datos y el CAE.
- 🔶 En la Factura A, ARCA agregó la observación **10217**: el crédito fiscal discriminado "solo podrá ser computado a efectos del Procedimiento permanente de transición al Régimen General". Probablemente es por el paso reciente de Monotributo a RI → consultar al contador ([Q-FAC-011](../14-open-questions/facturacion.md#q-fac-011)).
- En homologación ARCA no lista puntos de venta: acepta cualquier número.

## Producción (2026-12-02)

- ✅ Punto de venta **4** ("CAE – RI IVA", sistema *RECE para aplicativo y web services*, domicilio Alberti 1254). Existe además el **PV 3 "CAE – Monotributo"** de antes (no se usa).
- ✅ Worker instalado en el VPS `188.245.218.22` en **`/opt/facturacion-worker`** (solo `dist/` + dependencias de producción; sin PM2 todavía: se usa por CLI con `node dist/scripts/cli-*.js`).
- ✅ Clave privada generada **en el VPS** (`certs/produccion.key`, 600, nunca salió de ahí). Certificado `alcohnfacturacion` emitido por ARCA (serie 6e6494d17e4b2d67, vence **2028-12-01**), autorizado para `wsfe` en el Administrador de Relaciones.
- ✅ Probado: login WSAA, puntos de venta, último número (0 en todos). **No se emitió ningún comprobante real.**
- `.env` del VPS: `ARCA_ENV=produccion`, `ARCA_PUNTO_VENTA=4`, **`ARCA_ALLOW_EMIT_PRODUCCION=false`** (bloqueado hasta la primera factura real acordada).
- En *Administración de Certificados Digitales* hay otros certificados viejos de la CUIT (`Automatizacion 2025`, `n8n`, `afipsdk`) que no usa este sistema → ver Q-FAC-014.
- Actualizar el worker: `npm run build` local, empaquetar `dist assets package*.json`, copiar y `npm ci --omit=dev` en el VPS (el `.env` y `certs/` del VPS no se pisan).

## PDF

✅ `src/pdf/factura-pdf.ts` (pdf-lib + qrcode): A4, blanco y negro con acento bronce, logo de `assets/logo-alcohn.png`. Incluye emisor, letra y código, número, receptor, detalle (A: precios netos + IVA por línea; B: precios finales), totales, leyenda Ley 27.743 en B, comprobante asociado en NC, QR, CAE y vencimiento. En homologación lleva marca de agua "SIN VALIDEZ FISCAL". Muestras: `npm run pdf:muestra`. `arca:emitir-prueba` genera el PDF de cada comprobante emitido. Verificado: el QR impreso decodifica a los datos correctos del comprobante.

Datos del emisor faltantes (`[COMPLETAR]` en el PDF): domicilio, Ingresos Brutos, inicio de actividades → [Q-FAC-013](../14-open-questions/facturacion.md#q-fac-013).

## Variables (en `services/facturacion-worker/.env`, nunca en el repo)

`ARCA_ENV`, `ARCA_CUIT`, `ARCA_CERT_PATH`, `ARCA_KEY_PATH`, `ARCA_PUNTO_VENTA`, `ARCA_ALLOW_EMIT_PRODUCCION`, `ARCA_TLS_SECLEVEL`, `ARCA_TIMEOUT_MS`, `EMISOR_*` (datos impresos en el PDF).

## Pendiente (fases siguientes)

- Tabla `facturas` y `clientes_fiscales`: diseñadas en `migration_facturacion.sql`, **sin aplicar** ([entidad](../05-data/entidades/factura.md)).
- Que el worker tome las facturas `pendiente` de la tabla, las emita, suba el PDF y actualice el estado (necesita la tabla aplicada).
- Pantalla en la app: cargar datos fiscales, botón "Facturar", ver/descargar PDF.
- Más adelante: emisión automática (bloqueada por Q-FAC-012), conciliación con el banco, envío por WhatsApp o mail.
