import { supabase } from '@/lib/supabase/client';

export type EstadoFactura =
  | 'propuesta'
  | 'esperando_datos'
  | 'aprobada'
  | 'emitiendo'
  | 'emitida'
  | 'error'
  | 'incierta'
  | 'descartada';

export type CuentaDestino = 'alcohn' | 'hermana' | 'mixta' | 'sin_confirmar' | 'web';

export type LineaFactura = { descripcion: string; totalConIva: number; cantidad?: number };

export type Factura = {
  id: string;
  ordenId: string | null;
  clienteId: string | null;
  clienteNombre: string;
  clienteTelefono: string | null;
  tipoComprobante: number;
  puntoVenta: number;
  numero: number | null;
  fecha: string | null;
  receptorDocTipo: number | null;
  receptorDocNumero: string | null;
  receptorNombre: string | null;
  receptorCondicionIvaId: number | null;
  receptorDomicilio: string | null;
  items: LineaFactura[];
  importeNeto: number;
  importeIva: number;
  importeTotal: number;
  cuentaDestino: CuentaDestino;
  cuentaDetalle: string | null;
  estado: EstadoFactura;
  descartadaMotivo: string | null;
  cae: string | null;
  errorMensaje: string | null;
  /** Lo que verificó el servicio (p. ej. CUIT en ARCA). */
  notas: string | null;
  pdfPath: string | null;
  enviadaAt: string | null;
  createdAt: string;
  ventaCreatedAt: string | null;
};

export type ComprobanteFactura = {
  id: string;
  fuente: 'whatsapp' | 'web';
  archivoPath: string | null;
  recibidoAt: string | null;
  titularDestino: string | null;
  bancoDestino: string | null;
  monto: number | null;
  fechaPago: string | null;
  cuenta: 'alcohn' | 'hermana' | 'otra' | 'desconocida' | null;
  confianza: number | null;
};

function esTablaFaltante(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === '42P01' || error.code === 'PGRST205' || /does not exist|could not find the table/i.test(error.message ?? '');
}

function mapFactura(r: Record<string, any>): Factura {
  const c = r.clientes as { nombre?: string; apellido?: string; telefono?: string } | null;
  return {
    id: r.id,
    ordenId: r.orden_id,
    clienteId: r.cliente_id,
    clienteNombre: [c?.nombre, c?.apellido].filter(Boolean).join(' ') || r.receptor_nombre || 'Sin nombre',
    clienteTelefono: c?.telefono ?? null,
    tipoComprobante: r.tipo_comprobante,
    puntoVenta: r.punto_venta,
    numero: r.numero,
    fecha: r.fecha,
    receptorDocTipo: r.receptor_doc_tipo,
    receptorDocNumero: r.receptor_doc_numero,
    receptorNombre: r.receptor_nombre,
    receptorCondicionIvaId: r.receptor_condicion_iva_id,
    receptorDomicilio: r.receptor_domicilio,
    items: Array.isArray(r.items) ? r.items : [],
    importeNeto: Number(r.importe_neto) || 0,
    importeIva: Number(r.importe_iva) || 0,
    importeTotal: Number(r.importe_total) || 0,
    cuentaDestino: r.cuenta_destino,
    cuentaDetalle: r.cuenta_detalle,
    estado: r.estado,
    descartadaMotivo: r.descartada_motivo,
    cae: r.cae,
    errorMensaje: r.error_mensaje,
    notas: r.notas ?? null,
    pdfPath: r.pdf_path,
    enviadaAt: r.enviada_at,
    createdAt: r.created_at,
    ventaCreatedAt: (r.ordenes as { created_at?: string } | null)?.created_at ?? null,
  };
}

/** `null` si la tabla todavía no existe. */
export async function fetchFacturas(): Promise<Factura[] | null> {
  const { data, error } = await supabase
    .from('facturas')
    .select('*, clientes(nombre, apellido, telefono), ordenes(created_at)')
    .eq('ambiente', 'produccion')
    .order('created_at', { ascending: false })
    .limit(1000);
  if (esTablaFaltante(error)) return null;
  if (error) throw error;
  return (data ?? []).map((r) => mapFactura(r as Record<string, any>));
}

export async function fetchComprobantesFactura(facturaId: string): Promise<ComprobanteFactura[]> {
  const { data, error } = await supabase
    .from('facturas_comprobantes')
    .select('id, fuente, archivo_path, recibido_at, titular_destino, banco_destino, monto, fecha_pago, cuenta, confianza')
    .eq('factura_id', facturaId)
    .order('recibido_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id,
    fuente: r.fuente,
    archivoPath: r.archivo_path,
    recibidoAt: r.recibido_at,
    titularDestino: r.titular_destino,
    bancoDestino: r.banco_destino,
    monto: r.monto == null ? null : Number(r.monto),
    fechaPago: r.fecha_pago,
    cuenta: r.cuenta,
    confianza: r.confianza == null ? null : Number(r.confianza),
  }));
}

export async function urlArchivoFactura(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from('facturas').createSignedUrl(path, 60 * 10);
  if (error) throw error;
  return data.signedUrl;
}

async function actualizar(id: string, patch: Record<string, unknown>): Promise<void> {
  const { error } = await supabase.from('facturas').update(patch).eq('id', id);
  if (error) throw error;
}

export async function aprobarFacturas(ids: string[], userId: string | null): Promise<void> {
  if (!ids.length) return;
  const { error } = await supabase
    .from('facturas')
    .update({ estado: 'aprobada', aprobada_por: userId, aprobada_at: new Date().toISOString(), error_mensaje: null })
    .in('id', ids)
    .in('estado', ['propuesta', 'error']);
  if (error) throw error;
}

export const descartarFactura = (id: string, motivo: string) =>
  actualizar(id, { estado: 'descartada', descartada_motivo: motivo });

export const volverAProponer = (id: string, conDatos: boolean) =>
  actualizar(id, { estado: conDatos ? 'propuesta' : 'esperando_datos', descartada_motivo: null });

export const marcarCuenta = (id: string, cuenta: CuentaDestino, detalle: string) =>
  actualizar(id, { cuenta_destino: cuenta, cuenta_detalle: detalle });

export type DatosReceptor = {
  docTipo: 80 | 86 | 96;
  docNumero: string;
  nombre: string;
  condicionIvaId: number;
  domicilio: string | null;
};

/** Guarda los datos fiscales en la factura (y como predeterminados del cliente, para las próximas). */
export async function guardarReceptor(f: Factura, d: DatosReceptor): Promise<void> {
  const tipo = d.docTipo === 80 && d.condicionIvaId === 1 ? 1 : 6;
  await actualizar(f.id, {
    receptor_doc_tipo: d.docTipo,
    receptor_doc_numero: d.docNumero,
    receptor_nombre: d.nombre,
    receptor_condicion_iva_id: d.condicionIvaId,
    receptor_domicilio: d.domicilio,
    notas: null, // el aviso era sobre los datos anteriores
    tipo_comprobante: tipo,
    ...(f.estado === 'esperando_datos' ? { estado: 'propuesta' } : {}),
  });
  if (f.clienteId) {
    await supabase.from('clientes_fiscales').update({ es_predeterminado: false }).eq('cliente_id', f.clienteId);
    const { error } = await supabase.from('clientes_fiscales').upsert(
      {
        cliente_id: f.clienteId,
        doc_tipo: d.docTipo,
        doc_numero: d.docNumero,
        razon_social: d.nombre,
        condicion_iva_id: d.condicionIvaId,
        domicilio: d.domicilio,
        fuente: 'dueno',
        es_predeterminado: true,
      },
      { onConflict: 'cliente_id,doc_numero' },
    );
    if (error) throw error;
  }
}
