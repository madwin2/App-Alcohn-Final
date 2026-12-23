/**
 * Emite en ARCA las facturas que Julián aprobó, arma el PDF y lo guarda en el bucket `facturas`.
 * De a una (la numeración es secuencial). Nunca emite dos veces: marca `emitiendo` antes de llamar a ARCA
 * y, si la conexión se corta, deja la factura `incierta` (emision.ts consulta antes de reintentar).
 */
import type { ArcaConfig } from '../config.js';
import { requirePuntoVenta } from '../config.js';
import { emitir } from '../arca/emision.js';
import { calcularImportes, hoyArgentina, type Linea } from '../domain/comprobante.js';
import { urlQr } from '../domain/qr.js';
import { generarFacturaPdf } from '../pdf/factura-pdf.js';
import { log, type ServicioConfig } from './servicio.js';
import { enviarFactura } from './enviar-factura.js';
import { consultarCuit } from '../arca/padron.js';
import { CBTE_TIPO, DOC_TIPO } from '../domain/comprobante.js';
import { tipoComprobante } from './reglas.js';

type FacturaAprobada = {
  id: string;
  tipo_comprobante: number;
  receptor_doc_tipo: number;
  receptor_doc_numero: string;
  receptor_nombre: string;
  receptor_condicion_iva_id: number;
  receptor_domicilio: string | null;
  condicion_venta: string | null;
  items: Linea[];
  intentos: number;
};

const aFecha = (v: string) => (/^\d{8}$/.test(v) ? `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}` : v);

let corriendo = false;

export async function emitirAprobadas(s: ServicioConfig, cfg: ArcaConfig): Promise<number> {
  if (corriendo) return 0;
  corriendo = true;
  let emitidas = 0;
  try {
    const { data, error } = await s.app
      .from('facturas')
      .select('id, tipo_comprobante, receptor_doc_tipo, receptor_doc_numero, receptor_nombre, receptor_condicion_iva_id, receptor_domicilio, condicion_venta, items, intentos')
      .eq('ambiente', s.ambiente)
      .eq('estado', 'aprobada')
      .order('aprobada_at', { ascending: true })
      .limit(50);
    if (error) throw error;
    for (const f of (data ?? []) as FacturaAprobada[]) {
      if (await emitirUna(s, cfg, f)) emitidas++;
    }
  } finally {
    corriendo = false;
  }
  return emitidas;
}

/**
 * Último control antes de emitir una factura con CUIT (por si Julián lo cargó a mano en la pantalla):
 * ARCA define nombre y condición de IVA. Devuelve false si el CUIT no sirve (queda en error).
 */
async function controlarCuit(s: ServicioConfig, cfg: ArcaConfig, f: FacturaAprobada): Promise<boolean> {
  if (f.receptor_doc_tipo !== DOC_TIPO.CUIT) return true;
  let c;
  try {
    c = await consultarCuit(cfg, f.receptor_doc_numero);
  } catch (err) {
    log(`factura ${f.id}: no se pudo verificar el CUIT en ARCA, se emite con los datos cargados:`, err instanceof Error ? err.message.split('\n')[0] : err);
    return true;
  }
  if (c.estado === 'invalido') {
    await s.app.from('facturas').update({ estado: 'error', error_mensaje: `CUIT ${c.cuit}: ${c.motivo}. Corregí el dato y volvé a aprobar.` }).eq('id', f.id);
    return false;
  }
  // ARCA no informa la condición: vale la que aprobó Julián.
  if (c.estado === 'sin_constancia') return true;
  const tipo = tipoComprobante({ docTipo: DOC_TIPO.CUIT, docNumero: c.cuit, nombre: c.nombre, condicionIvaId: c.condicionIvaId, domicilio: c.domicilio });
  if (tipo !== f.tipo_comprobante || c.condicionIvaId !== f.receptor_condicion_iva_id || c.nombre !== f.receptor_nombre) {
    const domicilio = c.domicilio ?? f.receptor_domicilio;
    await s.app
      .from('facturas')
      .update({ tipo_comprobante: tipo, receptor_condicion_iva_id: c.condicionIvaId, receptor_nombre: c.nombre, receptor_domicilio: domicilio })
      .eq('id', f.id)
      .eq('estado', 'aprobada');
    log(`factura ${f.id}: datos corregidos según ARCA (${c.condicionTexto}, Factura ${tipo === CBTE_TIPO.FACTURA_A ? 'A' : 'B'})`);
    Object.assign(f, { tipo_comprobante: tipo, receptor_condicion_iva_id: c.condicionIvaId, receptor_nombre: c.nombre, receptor_domicilio: domicilio });
  }
  return true;
}

async function emitirUna(s: ServicioConfig, cfg: ArcaConfig, f: FacturaAprobada): Promise<boolean> {
  if (!(await controlarCuit(s, cfg, f))) return false;
  // Tomar la factura: solo si sigue aprobada (evita emitir dos veces si corren dos procesos).
  const { data: tomada, error: eT } = await s.app
    .from('facturas')
    .update({ estado: 'emitiendo', intentos: f.intentos + 1, error_mensaje: null })
    .eq('id', f.id)
    .eq('estado', 'aprobada')
    .select('id');
  if (eT) throw eT;
  if (!tomada?.length) return false;

  const pv = requirePuntoVenta(cfg);
  const fecha = hoyArgentina();
  const importes = calcularImportes(f.items);
  try {
    const r = await emitir(cfg, {
      tipo: f.tipo_comprobante,
      puntoVenta: pv,
      fecha,
      docTipo: f.receptor_doc_tipo,
      docNro: f.receptor_doc_numero,
      condicionIvaReceptorId: f.receptor_condicion_iva_id,
      lineas: f.items,
    });

    if (r.estado === 'emitida') {
      const caeVto = aFecha(r.caeVencimiento);
      const { error } = await s.app
        .from('facturas')
        .update({
          estado: 'emitida',
          punto_venta: pv,
          numero: r.numero,
          fecha,
          cae: r.cae,
          cae_vencimiento: caeVto,
          arca_observaciones: r.observaciones,
          emitida_at: new Date().toISOString(),
          importe_neto: importes.impNeto,
          importe_iva: importes.impIva,
          importe_total: importes.impTotal,
          detalle_iva: importes.alicuotas,
        })
        .eq('id', f.id);
      if (error) log(`⚠ factura ${f.id} EMITIDA (N° ${r.numero}, CAE ${r.cae}) pero no se pudo guardar:`, error.message);
      log(`factura ${f.id} emitida: tipo ${f.tipo_comprobante} N° ${pv}-${r.numero}`);
      await guardarPdf(s, cfg, f, { numero: r.numero, cae: r.cae, caeVto, fecha, pv, importes });
      await enviarFactura(s, f.id).catch((e) => log(`factura ${f.id}: no se pudo enviar por WhatsApp:`, e instanceof Error ? e.message : e));
      return true;
    }

    if (r.estado === 'rechazada') {
      const msg = [...r.errores, ...r.observaciones].map((e) => `[${e.code}] ${e.msg}`).join(' · ');
      await s.app.from('facturas').update({ estado: 'error', error_mensaje: `ARCA la rechazó: ${msg}` }).eq('id', f.id);
      log(`factura ${f.id} rechazada:`, msg);
      return false;
    }
    if (r.estado === 'no_emitida') {
      await s.app.from('facturas').update({ estado: 'aprobada', error_mensaje: `No se pudo emitir: ${r.motivo}` }).eq('id', f.id);
      return false;
    }
    await s.app
      .from('facturas')
      .update({ estado: 'incierta', numero: r.numero, error_mensaje: `No se sabe si ARCA la emitió: ${r.motivo}` })
      .eq('id', f.id);
    return false;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await s.app.from('facturas').update({ estado: 'error', error_mensaje: msg }).eq('id', f.id);
    log(`factura ${f.id} con error:`, msg);
    return false;
  }
}

async function guardarPdf(
  s: ServicioConfig,
  cfg: ArcaConfig,
  f: FacturaAprobada,
  d: { numero: number; cae: string; caeVto: string; fecha: string; pv: number; importes: ReturnType<typeof calcularImportes> },
): Promise<void> {
  try {
    const qr = urlQr({
      fecha: d.fecha,
      cuit: cfg.cuit,
      puntoVenta: d.pv,
      tipoComprobante: f.tipo_comprobante,
      numero: d.numero,
      importe: d.importes.impTotal,
      docTipoReceptor: f.receptor_doc_tipo,
      docNroReceptor: f.receptor_doc_numero,
      cae: d.cae,
    });
    const pdf = await generarFacturaPdf({
      ambiente: cfg.env,
      emisor: cfg.emisor,
      tipo: f.tipo_comprobante,
      puntoVenta: d.pv,
      numero: d.numero,
      fecha: d.fecha,
      receptor: {
        nombre: f.receptor_nombre,
        docTipo: f.receptor_doc_tipo,
        docNumero: f.receptor_doc_numero,
        condicionIvaId: f.receptor_condicion_iva_id,
        domicilio: f.receptor_domicilio ?? undefined,
      },
      condicionVenta: f.condicion_venta ?? undefined,
      items: f.items,
      importes: d.importes,
      cae: d.cae,
      caeVencimiento: d.caeVto,
      qrUrl: qr,
    });
    const letra = f.tipo_comprobante === 1 ? 'A' : 'B';
    const ruta = `pdf/${d.fecha.slice(0, 7)}/Factura-${letra}-${String(d.pv).padStart(5, '0')}-${String(d.numero).padStart(8, '0')}.pdf`;
    const { error } = await s.app.storage.from('facturas').upload(ruta, pdf, { contentType: 'application/pdf', upsert: true });
    if (error) throw error;
    await s.app.from('facturas').update({ pdf_path: ruta }).eq('id', f.id);
  } catch (err) {
    log(`factura ${f.id} emitida, pero falló el PDF:`, err instanceof Error ? err.message : err);
  }
}
