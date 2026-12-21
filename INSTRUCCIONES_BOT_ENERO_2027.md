# Cambios en el bot para el 2 de enero de 2027 (IVA, facturas y cuenta nueva)

**Contexto**: desde el **2027-01-02** Alcohn pasa a ser Responsable Inscripto con la CUIT de Julián Ignacio Moreno. Los precios pasan a ser **finales con IVA incluido**, cada venta se factura y se cobra en una **cuenta nueva a nombre de Julián**. Las ventas anteriores al 2 de enero siguen como hasta ahora (cuenta de Catalina Moreno, sin factura de Alcohn).

Base de la app (Alcohn AI) = `ALCOHN_SUPABASE_URL` / `ALCOHN_SUPABASE_SERVICE_KEY` (ya están en el `.env` del bot).

Son 5 cambios. **No se toca nada más** del bot.

---

## 1. Factura emitida → mandarla automática, como el número de seguimiento

La factura **no la manda Francisco**: es una automatización, igual que `pedido_enviado`. Francisco no interviene ni "piensa" nada.

**Quién avisa**: el servicio de facturación (mismo VPS, `/opt/facturacion-worker`), cada vez que se emite una factura.

**Cómo llega** (mismo endpoint y token que los otros avisos):

```
POST http://127.0.0.1:3000/webhook/pedido
x-webhook-token: <WEBHOOK_TOKEN del bot>
Content-Type: application/json

{
  "numero_telefono": "5492235551234",
  "nombre": "María",
  "tipo_actualizacion": "factura_emitida",
  "datos": {
    "factura_id": "uuid",
    "comprobante": "Factura B 00004-00000123",
    "total": 85000,
    "pdf_url": "https://…supabase.co/storage/v1/object/sign/facturas/pdf/…pdf?token=…",   // válida 7 días
    "pdf_nombre": "Factura-B-00004-00000123.pdf"
  }
}
```

**Qué tiene que hacer el bot**:
1. Mandar la plantilla de Meta **`factura_emitida`** (ver abajo) con el PDF como documento del encabezado: `header` tipo `document`, `link = datos.pdf_url`, `filename = datos.pdf_nombre`.
2. Parámetros del cuerpo: `{{1}}` = `nombre`, `{{2}}` = `datos.comprobante`.
3. **No repetir**: si ya salió un aviso con el mismo `datos.factura_id`, no mandarlo de nuevo (igual que hoy con los avisos repetidos) y responder OK.
4. Responder como los demás avisos: `{ "success": true, "mensaje_id": "wamid…" }` si salió; si falla, `success: false` con el error. El servicio de facturación marca la factura como enviada solo con `success: true` y reintenta las que no salieron.
5. No pasar por la edge `webhook-bot` ni por Francisco; registrar el outbound como los otros (`webhook_factura_emitida`).

### Plantilla de Meta `factura_emitida` (la carga Julián)

- **Nombre**: `factura_emitida`
- **Categoría**: Utilidad · **Idioma**: Español (Argentina)
- **Encabezado**: Documento
- **Cuerpo**:
  > Hola {{1}}, te enviamos la factura de tu compra en Alcohn ({{2}}). ¡Gracias por elegirnos!
- **Pie** (opcional): `Alcohn · Sellos para profesionales`
- Ejemplos para la revisión de Meta: {{1}} = `María`, {{2}} = `Factura B 00004-00000123`, documento = cualquier PDF.

---

## 2. Pedir CUIT o DNI junto con el mail

Simple: en el mismo paso en que Francisco pide el **mail** (hoy en `agente-ventas/envio_datos.js`, datos del cliente), pedir también **CUIT o DNI** para la factura.

- Texto sugerido: *"Pasame también tu CUIT o tu DNI, que lo usamos para hacerte la factura."*
- **No preguntar** si necesita factura A ni su condición de IVA, y **no consultar ARCA**: el servicio de facturación chequea el CUIT en ARCA y de ahí saca el nombre, el domicilio y si corresponde Factura A (Responsable Inscripto) o B (monotributista, exento, consumidor final).
- Validar: DNI = 7 u 8 dígitos; CUIT = 11 dígitos con dígito verificador correcto (si no cierra, pedir que lo revise).
- **Guardarlo** en la base de la app, tabla `clientes_fiscales` (el cliente ya existe en `clientes`; buscarlo por teléfono como hoy):

```js
// si había otro predeterminado para ese cliente, pasarlo a false primero
await alcohn.from('clientes_fiscales').update({ es_predeterminado: false }).eq('cliente_id', clienteId);
await alcohn.from('clientes_fiscales').upsert({
  cliente_id: clienteId,
  doc_tipo: esCuit ? 80 : 96,            // 80 CUIT · 96 DNI
  doc_numero: soloDigitos,                // sin guiones ni puntos
  razon_social: nombreYApellido,          // o la razón social si la dio
  condicion_iva_id: 5,                    // siempre 5: con CUIT, ARCA la corrige sola
  domicilio: domicilioSiLoTenes ?? null,
  fuente: 'bot',
  es_predeterminado: true,
}, { onConflict: 'cliente_id,doc_numero' });
```

- Con eso alcanza: la factura toma esos datos sola (si es CUIT, los completa con lo que dice ARCA). **No hace falta** ningún mensaje aparte para pedir datos después.
- Si el cliente no lo quiere dar, seguir igual (no trabar la venta).

---

## 3. Precios: leerlos de la base de la app (no más lista escrita a mano)

Hoy `agente-ventas/obtenerprecio.js` tiene los precios escritos en el código ("actualizada abril 2026", `PRECIOS[LISTA_ACTUAL]`). El 2 de enero la lista de la app cambia sola (precios con IVA), así que Francisco tiene que **leerla de la base** para cotizar siempre lo mismo que la app y la web.

Tablas (base de la app), todas filtradas por el dueño del catálogo: `user_id = (select precios_catalog_owner_user_id())` (o `rpc('precios_catalog_owner_user_id')` y filtrar con ese id):

| Qué | Tabla | Campos |
|---|---|---|
| Grupos de sellos (chicos, medianos, grandes, xl) | `precios_sello_grupo` | `codigo`, `titulo`, `precio_transferencia` |
| Qué medida va en qué grupo | `precios_sello_medida_grupo` | `ancho`, `largo` (cm), `grupo_codigo` |
| Medidas con precio propio (pisan al grupo) | `precios_sello_medida_fija` | `ancho`, `largo`, `etiqueta`, `precio_transferencia` |
| Sellos redondos | `precios_sello_redondo` | `rango`, `precio_simple`, `precio_intermedio`, `precio_complejo` |
| Abecedarios | `precios_abecedario` | `categoria`, `detalle`, `precio_transferencia` |
| Accesorios | `precios_accesorio` | `codigo` (`soldador`, `base_remachadora`, `mango_golpe`), `precio_transferencia` |

- **Resolución de un sello rectangular**: medida fija si existe → si no, el grupo de esa medida → si no hay, cotizar a mano (como hoy).
- **Precio por link (3 cuotas)** = `round(precio_transferencia × 1,15)` (mismo cálculo que la app y la web).
- **Envío Correo**: `costos_de_envio` (ya lo usa el bot). Desde el 2 de enero también sube solo ($8.470 sucursal / $10.890 domicilio).
- Leer fresco o con caché de **10 minutos como máximo**, así el cambio de las 00:00 del 2 de enero se ve enseguida.
- Dejar la lista escrita a mano **solo como respaldo** si la base no responde.
- **Desde el 2 de enero**, al pasar precios agregar **"IVA incluido"** (ej.: *"El sello de 4×2 sale $85.000 (IVA incluido)"*).

---

## 4. Datos para transferir: cuenta nueva desde el 2 de enero

Hoy `messages.json` → `cierre_venta_2` tiene los datos de **Catalina Moreno** (BBVA, alias SELLOS.ALCOHN).

Regla, por **fecha de la venta** (fecha en que se cargó el pedido, `ordenes.created_at` en la base de la app):

- **Venta hecha antes del 2027-01-02** (seña o restante de un pedido viejo): seguir mandando los datos de **Catalina Moreno**, como hoy.
- **Venta hecha desde el 2027-01-02** (todas las ventas nuevas): mandar los datos **nuevos**:

```
Julián Ignacio Moreno
CBU: [COMPLETAR]
Alias: [COMPLETAR]
CUIT: 20-41306528-4
Banco: [COMPLETAR]
```

- Revisar también cualquier **plantilla de Meta** o mensaje que tenga escritos los datos de Catalina (cobro del restante, sello listo, etc.): necesita la versión nueva para pedidos desde el 2 de enero.
- Desde el 2 de enero Francisco **nunca** ofrece la cuenta de Catalina para una venta nueva.

---

## 5. Qué no cambia

- Andreani: el cliente sigue pagando el envío en el link de Andreani (no se factura).
- Recargo por link de pago: sigue **+15 %**.
- Los vendedores siguen registrando las ventas igual; la factura la arma el sistema y Julián la aprueba en la app.

---

## Cómo probarlo

1. **Factura**: con la plantilla aprobada, desde el VPS:
   ```bash
   curl -s -X POST http://127.0.0.1:3000/webhook/pedido \
     -H "x-webhook-token: $WEBHOOK_TOKEN" -H "Content-Type: application/json" \
     -d '{"numero_telefono":"<TU NÚMERO>","nombre":"Julián","tipo_actualizacion":"factura_emitida","datos":{"factura_id":"prueba-1","comprobante":"Factura B 00001-00000029","total":66000,"pdf_url":"<URL DE UN PDF>","pdf_nombre":"Factura-prueba.pdf"}}'
   ```
   Tiene que llegar la plantilla con el PDF adjunto; mandarlo dos veces con el mismo `factura_id` no lo repite.
2. **CUIT/DNI**: en una conversación de prueba, dar mail + DNI → ver la fila en `clientes_fiscales` con `fuente = 'bot'`.
3. **Precios**: pedir cotización de 4×2 → tiene que coincidir con la app (Precios). Después del 2 de enero, con "IVA incluido".
4. **Cuenta**: venta nueva → datos de Julián; restante de un pedido de diciembre → datos de Catalina.
