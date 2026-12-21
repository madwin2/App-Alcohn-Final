# facturacion-worker — Facturación electrónica con ARCA

Cliente de los web services de ARCA (**WSAA** para autenticar, **WSFEv1** para emitir) + CLIs para probar la conexión.
Plan general: [`PLAN_FACTURACION_ARCA.md`](../../PLAN_FACTURACION_ARCA.md) · Doc: [`docs/07-integrations/arca.md`](../../docs/07-integrations/arca.md).

**Fase 1**: sin servidor HTTP, sin tablas, sin conexión con la app. Solo la conexión con ARCA.

---

## ⚠️ Seguridad

- `.env.example` apunta a **homologación** (pruebas). En **producción** cada comprobante es real y **no se puede borrar** (solo anular con nota de crédito).
- Emitir en producción exige **las dos** cosas: `ARCA_ALLOW_EMIT_PRODUCCION=true` y `--confirmar`.
- La **clave privada** (`certs/*.key`) no sale de la máquina donde se generó: no se manda por WhatsApp/mail ni se sube al repo (`certs/` está en `.gitignore`).
- `.ta/` guarda el ticket de WSAA (vale 12 h). No borrarlo: ARCA no da otro mientras el anterior siga vigente.
- `artifacts/` guarda cada request/response con token y firma **tachados**, para diagnosticar.

## Setup

```bash
cd services/facturacion-worker
cp .env.example .env      # completar ARCA_CUIT
npm install
npm run arca:dummy        # prueba de conexión (no necesita certificado)
```

## Certificado de homologación (una vez)

1. `npm run cert:csr -- --alias alcohnfacturacion --razon-social "<como figura en ARCA>"`
   → crea `certs/homologacion.key` (secreta) y `certs/homologacion.csr`.
2. En ARCA con clave fiscal: adherir el servicio **"WSASS – Autogestión Certificados Homologación"** (Administrador de Relaciones de Clave Fiscal → Adherir servicio).
3. En WSASS: **Nuevo certificado** → alias `alcohnfacturacion` → pegar el contenido del `.csr` → guardar el certificado que devuelve como `certs/homologacion.crt`.
4. En WSASS: **Crear autorización a servicio** → elegir el alias, servicio **wsfe** (Facturación Electrónica).
5. `npm run arca:login` → tiene que decir "Ticket WSAA válido hasta …".
6. `npm run arca:parametros` → muestra los puntos de venta. En homologación se puede usar cualquier número (p. ej. `ARCA_PUNTO_VENTA=1`).
7. `npm run arca:emitir-prueba -- --total 1210` (muestra) y luego con `--confirmar` (emite una Factura B de prueba).

## Certificado de producción

Igual, con `ARCA_ENV=produccion`, `ARCA_CERT_PATH=certs/produccion.crt`, `ARCA_KEY_PATH=certs/produccion.key`, pero:
- el `.csr` se sube en **Administración de Certificados Digitales** (no WSASS);
- el certificado se asocia a **"Facturación Electrónica" (wsfe)** en el **Administrador de Relaciones de Clave Fiscal**;
- hay que crear el **punto de venta tipo "Factura Electrónica – Web Services"** en *Administración de puntos de venta y domicilios*.
- Generar el `.csr` **en el VPS** donde va a correr el worker, así la clave nunca viaja.

## Comandos

| Comando | Qué hace | Necesita |
|---|---|---|
| `arca:dummy` | Estado de los servidores de ARCA | Nada |
| `cert:csr` | Genera clave privada + CSR | `ARCA_CUIT` |
| `arca:login` | Ticket WSAA (reutiliza el de `.ta/`; `--forzar` pide otro) | Certificado |
| `arca:parametros` | Puntos de venta WS, tipos de comprobante, condiciones de IVA del receptor | Certificado |
| `arca:ultimo [-- --tipo 6]` | Último número autorizado | + punto de venta |
| `arca:consultar -- --tipo 6 --numero 1` | Datos y CAE de un comprobante | + punto de venta |
| `arca:emitir-prueba` | Emite 1 comprobante (B por defecto; `--tipo 1 --cuit … --condicion 1` para A; `--tipo 8 --asoc-tipo 6 --asoc-numero N` para NC) | + `--confirmar` |
| `test` / `typecheck` | Tests de la lógica pura | — |

## Cómo está armado

| Archivo | Qué |
|---|---|
| `src/arca/wsaa.ts` | TRA → firma CMS (node-forge, SHA-256) → `loginCms` → ticket cacheado en `.ta/` |
| `src/arca/wsfe.ts` | `FEDummy`, `FECompUltimoAutorizado`, `FECAESolicitar`, `FECompConsultar`, `FEParamGet*` |
| `src/arca/emision.ts` | `emitir()`: de a uno, número = último + 1; si la conexión se corta **consulta antes de reintentar** (nunca duplica) |
| `src/arca/soap.ts` | HTTP/SOAP, TLS compatible con ARCA, dumps tachados |
| `src/domain/comprobante.ts` | Neto/IVA desde precio final, validaciones, XML del detalle en el orden del WSDL |
| `src/domain/qr.ts` | URL del QR obligatorio (RG 4892) |
| `src/domain/cuit.ts` | Dígito verificador de CUIT |

## Problemas conocidos

- **"dh key too small"**: los servidores de ARCA usan claves DH viejas. Se resuelve con `ARCA_TLS_SECLEVEL=1` (default); si falla, probar `0`.
- **Reloj**: WSAA rechaza tickets si la hora de la máquina está mal. Mantener NTP activo en el VPS.
- **Fin de mes**: ARCA suele estar lento o caído; por eso la emisión devuelve `incierta`/`no_emitida` en vez de reintentar a ciegas.

## Servicio de facturación (desde 2026-12-21)

`src/facturacion/`: tanda diaria + emisión al aprobar (PLAN_ENERO_2027.md §3).

- **Tanda** (`tanda.ts`, una vez por día a `TANDA_HORA`, agendada con setTimeout): ventas hechas desde `FACTURAR_DESDE` con `seguimiento_enviado_at`, sin factura. Busca comprobantes (web `ordenes.comprobante_path` + `mensajes_wa` del bot entre el alta −2 días y el seguimiento +1 día), los lee con OpenAI (`leer-comprobante.ts`), decide la cuenta (`reglas.ts`: Julián = factura, Catalina = no, pagos a Andreani/Correo se ignoran) y crea la factura `propuesta`, `esperando_datos` o `descartada`. Nunca emite.
- **Emisión** (`emitir-aprobadas.ts`): escucha `facturas` por Realtime y emite apenas el dueño aprueba en la app; PDF a `facturas/pdf/AAAA-MM/`.
- Claves en `.env`: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (app), `BOT_SUPABASE_URL`, `BOT_SUPABASE_SERVICE_ROLE_KEY` (bot), `OPENAI_API_KEY`, `OPENAI_MODEL`, `FACTURAR_DESDE`, `TANDA_HORA`, `TANDA_MAX_VENTAS` (pruebas).
- Node 20 (VPS): Realtime usa el paquete `ws`.

**VPS** (`root@188.245.218.22`): `/opt/facturacion-worker` (producción, PV 4, pm2 `facturacion-worker`, `ARCA_ALLOW_EMIT_PRODUCCION=true`) y `/opt/facturacion-worker-prueba` (homologación, PV 1, `FACTURAR_DESDE=2026-12-14`, `TANDA_MAX_VENTAS=3`, sin pm2). Claves copiadas del `.env` del bot en el mismo servidor. Copia previa: `/opt/facturacion-worker-backup-20261221`.

Desplegar: `npm run build`, subir `dist` + `package.json` + `package-lock.json`, `npm install --omit=dev`, `pm2 restart facturacion-worker`. Tanda a mano: `node dist/facturacion/main.js --tanda`.

Prueba 2026-12-21 (homologación): 3 ventas de diciembre → comprobantes leídos bien (titular, banco, monto); emitidas B 1-29 y 1-30 al aprobar, con PDF.
