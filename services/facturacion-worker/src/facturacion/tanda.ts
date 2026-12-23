/**
 * Tanda diaria: arma una factura PROPUESTA por cada venta hecha desde FACTURAR_DESDE que ya pasó a
 * Seguimiento Enviado y todavía no tiene factura. Nunca emite: eso pasa recién cuando Julián aprueba.
 */
import { calcularImportes, CONDICION_IVA_RECEPTOR, DOC_TIPO } from '../domain/comprobante.js';
import { leerComprobante, mimePorBytes, mimePorRuta, type LecturaComprobante } from './leer-comprobante.js';
import {
  armarLineas,
  cuentaPorTitular,
  decidirCuenta,
  esPagoDeEnvio,
  receptorDesdeEnvio,
  telefonoClave,
  tipoComprobante,
  type ComprobanteLeido,
  type CuentaCobro,
  type DatosFiscales,
} from './reglas.js';
import { log, type ServicioConfig } from './servicio.js';
import { verificarReceptor } from './verificar-cuit.js';
import { buscarDocumentoEnChat } from './documento-chat.js';
import { loadConfig } from '../config.js';

type Orden = {
  id: string;
  cliente_id: string | null;
  direccion_id: string | null;
  empresa_envio: string | null;
  tipo_envio: string | null;
  senia_total: number | null;
  valor_total: number | null;
  restante: number | null;
  origen: string | null;
  metodo_pago: string | null;
  tipo_pedido: string | null;
  notas_web: Record<string, unknown> | null;
  comprobante_path: string | null;
  created_at: string;
  seguimiento_enviado_at: string;
};

const MAX_ARCHIVOS_POR_VENTA = 15;
const n = (v: unknown) => Number(v) || 0;

export type ResultadoTanda = { revisadas: number; propuestas: number; esperandoDatos: number; noSeFacturan: number; errores: number };

export async function correrTanda(s: ServicioConfig): Promise<ResultadoTanda> {
  const r: ResultadoTanda = { revisadas: 0, propuestas: 0, esperandoDatos: 0, noSeFacturan: 0, errores: 0 };

  const { data: cuentasRaw, error: eC } = await s.app.from('cuentas_cobro').select('titular, patrones, se_factura').eq('activa', true);
  if (eC) throw eC;
  const cuentas: CuentaCobro[] = (cuentasRaw ?? []).map((c) => ({ titular: c.titular, patrones: c.patrones ?? [], seFactura: c.se_factura }));

  const { data: ordenesRaw, error: eO } = await s.app
    .from('ordenes')
    .select('id, cliente_id, direccion_id, empresa_envio, tipo_envio, senia_total, valor_total, restante, origen, metodo_pago, tipo_pedido, notas_web, comprobante_path, created_at, seguimiento_enviado_at')
    .gte('created_at', new Date(s.facturarDesde).toISOString())
    .not('seguimiento_enviado_at', 'is', null)
    .order('seguimiento_enviado_at', { ascending: true })
    .limit(500);
  if (eO) throw eO;
  const ordenes = (ordenesRaw ?? []) as Orden[];
  if (!ordenes.length) return r;

  // Ventas que ya tienen factura (cualquier estado, también descartada: ya se decidió).
  const { data: yaRaw, error: eY } = await s.app
    .from('facturas')
    .select('orden_id')
    .eq('ambiente', s.ambiente)
    .in('orden_id', ordenes.map((o) => o.id));
  if (eY) throw eY;
  const ya = new Set((yaRaw ?? []).map((f) => f.orden_id as string));

  for (const o of ordenes) {
    if (ya.has(o.id)) continue;
    if (s.tandaMaxVentas && r.revisadas >= s.tandaMaxVentas) break;
    if (o.tipo_pedido && o.tipo_pedido !== 'Venta') continue; // Prueba, Regalo, Garantía: sin comprobante (POL-104)
    if (o.notas_web && (o.notas_web as { international?: unknown }).international) {
      log(`venta ${o.id} internacional: queda afuera de la tanda (Factura E a definir con el contador)`);
      continue;
    }
    r.revisadas++;
    try {
      const estado = await proponerFactura(s, o, cuentas);
      if (estado === 'propuesta') r.propuestas++;
      else if (estado === 'esperando_datos') r.esperandoDatos++;
      else r.noSeFacturan++;
    } catch (err) {
      r.errores++;
      log(`error armando la factura de ${o.id}:`, err instanceof Error ? err.message : err);
    }
  }
  return r;
}

async function proponerFactura(s: ServicioConfig, o: Orden, cuentas: CuentaCobro[]): Promise<string> {
  const [{ data: sellos, error: eS }, { data: cliente }, { data: fiscal }, { data: dir }] = await Promise.all([
    s.app.from('sellos').select('id, item_type, tipo, diseno, valor, es_regalo, ancho_real, largo_real').eq('orden_id', o.id),
    o.cliente_id
      ? s.app.from('clientes').select('id, nombre, apellido, telefono').eq('id', o.cliente_id).maybeSingle()
      : Promise.resolve({ data: null }),
    o.cliente_id
      ? s.app
          .from('clientes_fiscales')
          .select('doc_tipo, doc_numero, razon_social, condicion_iva_id, domicilio, fuente, updated_at')
          .eq('cliente_id', o.cliente_id)
          .eq('es_predeterminado', true)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    o.direccion_id
      ? s.app.from('direcciones').select('dni, nombre, apellido, domicilio, localidad').eq('id', o.direccion_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  if (eS) throw eS;

  // Envío cobrado por Alcohn = restante + seña − valor de los productos (0 con Andreani o envío gratis).
  const envio = Math.max(0, Math.round((n(o.restante) + n(o.senia_total) - n(o.valor_total)) * 100) / 100);
  const lineas = armarLineas(
    (sellos ?? []).map((x) => ({
      itemType: x.item_type,
      tipo: x.tipo,
      diseno: x.diseno,
      valor: n(x.valor),
      esRegalo: x.es_regalo === true,
      anchoCm: x.ancho_real == null ? null : n(x.ancho_real),
      largoCm: x.largo_real == null ? null : n(x.largo_real),
    })),
    { monto: envio, empresa: o.empresa_envio, servicio: o.tipo_envio },
  );
  if (!lineas.length) {
    log(`venta ${o.id} sin importes: no se propone factura`);
    return 'sin_importe';
  }
  const importes = calcularImportes(lineas);

  // Comprobantes: web (lo subió el cliente) + chats de WhatsApp entre el alta y el envío del seguimiento.
  const metodo = String(o.metodo_pago ?? '').toLowerCase();
  const pagoWebLink = o.origen === 'Web' && (metodo.includes('openpay') || metodo.includes('mercado'));
  const leidos: Array<ComprobanteLeido & { fila: Record<string, unknown> }> = [];
  if (!pagoWebLink) {
    for (const c of await buscarYLeerComprobantes(s, o, cliente?.telefono ?? null, cuentas)) leidos.push(c);
  }
  const decision = decidirCuenta(leidos, importes.impTotal, pagoWebLink);

  // Receptor: lo que cargó Julián → CUIT (cargado o del chat) → DNI (cargado o del chat) → DNI del envío → falta.
  let receptor: DatosFiscales | null = fiscal
    ? {
        docTipo: fiscal.doc_tipo,
        docNumero: fiscal.doc_numero,
        nombre: fiscal.razon_social,
        condicionIvaId: fiscal.condicion_iva_id,
        domicilio: fiscal.domicilio,
      }
    : null;
  let avisoChat: string | null = null;
  let vieneDelChat = false;
  if (decision.cuenta !== 'hermana' && fiscal?.fuente !== 'dueno' && receptor?.docTipo !== DOC_TIPO.CUIT) {
    const doc = await buscarDocumentoEnChat(s, o, cliente?.telefono ?? null, loadConfig().cuit);
    const nombre = [cliente?.nombre, cliente?.apellido].filter(Boolean).join(' ').trim();
    const numero = doc?.estado === 'encontrado' ? doc.docNumero : (doc?.dni ?? null);
    const docTipo = doc?.estado === 'encontrado' ? doc.docTipo : DOC_TIPO.DNI;
    if (numero && nombre && (docTipo === DOC_TIPO.CUIT || !receptor)) {
      receptor = { docTipo, docNumero: numero, nombre, condicionIvaId: CONDICION_IVA_RECEPTOR.CONSUMIDOR_FINAL, domicilio: null };
      vieneDelChat = true;
      avisoChat = `${docTipo === DOC_TIPO.CUIT ? 'CUIT' : 'DNI'} tomado del chat`;
    }
    if (doc?.estado === 'encontrado' && doc.varios) avisoChat = 'Revisar: dio más de un CUIT en el chat, se tomó el último';
    if (doc?.estado === 'cuit_mal') avisoChat = `Revisar: en el chat dio un CUIT mal escrito (${doc.texto})`;
  }
  if (!receptor && dir) receptor = receptorDesdeEnvio(dir);
  if (receptor && receptor.docTipo !== DOC_TIPO.CUIT && receptor.condicionIvaId === CONDICION_IVA_RECEPTOR.RESPONSABLE_INSCRIPTO) {
    receptor = { ...receptor, condicionIvaId: CONDICION_IVA_RECEPTOR.CONSUMIDOR_FINAL };
  }
  // Con CUIT: ARCA dice el nombre y la condición de IVA (A o B). No se confía en lo que declaró el cliente.
  let notaReceptor: string | null = null;
  if (decision.cuenta !== 'hermana') {
    const v = await verificarReceptor(s, o.cliente_id, receptor, fiscal?.fuente === 'padron' ? fiscal.updated_at : null);
    receptor = v.receptor;
    notaReceptor = [avisoChat, v.nota].filter(Boolean).join(' · ') || null;
    // Queda en el cliente para la próxima compra (si ARCA lo verificó, ya lo guardó verificarReceptor).
    if (vieneDelChat && receptor && !v.guardar && o.cliente_id) await guardarDelChat(s, o.cliente_id, receptor);
  }

  const estado = decision.cuenta === 'hermana' ? 'descartada' : receptor ? 'propuesta' : 'esperando_datos';
  const { data: factura, error: eF } = await s.app
    .from('facturas')
    .insert({
      ambiente: s.ambiente,
      orden_id: o.id,
      cliente_id: o.cliente_id,
      origen: 'tanda',
      tipo_comprobante: tipoComprobante(receptor),
      receptor_doc_tipo: receptor?.docTipo ?? null,
      receptor_doc_numero: receptor?.docNumero ?? null,
      receptor_nombre: receptor?.nombre ?? null,
      receptor_condicion_iva_id: receptor?.condicionIvaId ?? null,
      receptor_domicilio: receptor?.domicilio ?? null,
      condicion_venta: pagoWebLink ? 'Link de pago' : 'Transferencia',
      items: lineas,
      importe_neto: importes.impNeto,
      importe_iva: importes.impIva,
      importe_total: importes.impTotal,
      detalle_iva: importes.alicuotas,
      cuenta_destino: decision.cuenta,
      cuenta_detalle: decision.detalle,
      estado,
      descartada_motivo: estado === 'descartada' ? 'Pagó a la cuenta de Catalina Moreno (no se factura)' : null,
      notas: notaReceptor,
    })
    .select('id')
    .single();
  if (eF) throw eF;

  if (leidos.length) {
    const { error } = await s.app
      .from('facturas_comprobantes')
      .upsert(leidos.map((l) => ({ ...l.fila, factura_id: factura.id })), { onConflict: 'orden_id,fuente,mensaje_id' });
    if (error) log(`no se pudieron guardar los comprobantes de ${o.id}:`, error.message);
  }
  return estado;
}

async function guardarDelChat(s: ServicioConfig, clienteId: string, d: DatosFiscales): Promise<void> {
  await s.app.from('clientes_fiscales').update({ es_predeterminado: false }).eq('cliente_id', clienteId).neq('doc_numero', d.docNumero);
  const { error } = await s.app.from('clientes_fiscales').upsert(
    {
      cliente_id: clienteId,
      doc_tipo: d.docTipo,
      doc_numero: d.docNumero,
      razon_social: d.nombre,
      condicion_iva_id: d.condicionIvaId,
      domicilio: d.domicilio,
      fuente: 'bot',
      es_predeterminado: true,
    },
    { onConflict: 'cliente_id,doc_numero' },
  );
  if (error) log(`no se pudo guardar el documento del chat del cliente ${clienteId}:`, error.message);
}

async function buscarYLeerComprobantes(
  s: ServicioConfig,
  o: Orden,
  telefono: string | null,
  cuentas: CuentaCobro[],
): Promise<Array<ComprobanteLeido & { fila: Record<string, unknown> }>> {
  if (!s.openaiKey) {
    log('sin OPENAI_API_KEY: no se leen comprobantes (todas las ventas quedan «sin confirmar»)');
    return [];
  }
  const archivos: Array<{ fuente: 'web' | 'whatsapp'; mensajeId: string; recibido: string | null; bytes: Uint8Array; mime: string; ext: string }> = [];

  if (o.comprobante_path) {
    const { data } = await s.app.storage.from('comprobantes').download(o.comprobante_path);
    if (data) {
      const bytes = new Uint8Array(await data.arrayBuffer());
      const mime = mimePorBytes(bytes) ?? mimePorRuta(o.comprobante_path) ?? 'image/jpeg';
      archivos.push({ fuente: 'web', mensajeId: o.comprobante_path, recibido: null, bytes, mime, ext: extDe(mime) });
    }
  }

  const clave = telefonoClave(telefono);
  if (s.bot && clave) {
    const desde = new Date(new Date(o.created_at).getTime() - 2 * 86_400_000).toISOString();
    const hasta = new Date(new Date(o.seguimiento_enviado_at).getTime() + 86_400_000).toISOString();
    const { data: msgs, error } = await s.bot
      .from('mensajes_wa')
      .select('message_id, wa_id, message_type, media_path, message_timestamp')
      .eq('direction', 'in')
      .in('message_type', ['image', 'document'])
      .not('media_path', 'is', null)
      .like('wa_id', `%${clave}`)
      .gte('message_timestamp', desde)
      .lte('message_timestamp', hasta)
      .order('message_timestamp', { ascending: true })
      .limit(MAX_ARCHIVOS_POR_VENTA * 2);
    if (error) throw error;
    for (const m of msgs ?? []) {
      if (archivos.length >= MAX_ARCHIVOS_POR_VENTA) break;
      const { data } = await s.bot.storage.from('mensajes-wa-media').download(m.media_path);
      if (!data) continue;
      const bytes = new Uint8Array(await data.arrayBuffer());
      const mime = mimePorBytes(bytes) ?? mimePorRuta(m.media_path);
      if (!mime) continue; // .ai, .svg, audios mal etiquetados…: no son comprobantes
      archivos.push({ fuente: 'whatsapp', mensajeId: m.message_id, recibido: m.message_timestamp, bytes, mime, ext: extDe(mime) });
    }
  }

  const out: Array<ComprobanteLeido & { fila: Record<string, unknown> }> = [];
  for (const a of archivos) {
    let lectura: LecturaComprobante;
    try {
      lectura = await leerComprobante({ base64: Buffer.from(a.bytes).toString('base64'), mime: a.mime }, { apiKey: s.openaiKey, model: s.openaiModel });
    } catch (err) {
      log(`no se pudo leer un archivo de ${o.id}:`, err instanceof Error ? err.message : err);
      continue;
    }
    if (!lectura.esComprobante) continue; // logos, fotos y diseños no se guardan
    if (esPagoDeEnvio(lectura.titularDestino)) continue; // pago del link de Andreani / Correo: no es la venta
    const cuenta = cuentaPorTitular(lectura.titularDestino, cuentas);
    const ruta = `comprobantes/${o.id}/${a.fuente}-${a.mensajeId.replace(/[^a-zA-Z0-9_-]/g, '').slice(-40)}.${a.ext}`;
    const { error: eU } = await s.app.storage.from('facturas').upload(ruta, a.bytes, { contentType: a.mime, upsert: true });
    out.push({
      esComprobante: true,
      cuenta,
      monto: lectura.monto,
      confianza: lectura.confianza,
      fila: {
        orden_id: o.id,
        fuente: a.fuente,
        mensaje_id: a.mensajeId,
        archivo_path: eU ? null : ruta,
        recibido_at: a.recibido,
        es_comprobante: true,
        titular_destino: lectura.titularDestino,
        banco_destino: lectura.bancoDestino,
        monto: lectura.monto,
        fecha_pago: lectura.fecha,
        cuenta,
        confianza: lectura.confianza,
        analisis: lectura,
      },
    });
  }
  return out;
}

function extDe(mime: string): string {
  if (mime === 'application/pdf') return 'pdf';
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'jpg';
}
