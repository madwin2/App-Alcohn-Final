/**
 * Manda la factura emitida al cliente por WhatsApp a través del bot (aviso automático `factura_emitida`,
 * igual que `pedido_enviado`; Francisco no interviene). Contrato en INSTRUCCIONES_BOT_ENERO_2027.md §1.
 * Apagado hasta que el bot y la plantilla de Meta estén listos: ENVIAR_FACTURAS_WHATSAPP=true.
 */
import { log, type ServicioConfig } from './servicio.js';

const SIETE_DIAS = 7 * 24 * 3600;

type FacturaParaEnviar = {
  id: string;
  tipo_comprobante: number;
  punto_venta: number;
  numero: number;
  importe_total: number;
  pdf_path: string;
  cliente_id: string | null;
};

export function envioHabilitado(): boolean {
  return process.env.ENVIAR_FACTURAS_WHATSAPP === 'true' && !!process.env.BOT_WEBHOOK_TOKEN?.trim();
}

/** Manda una factura. Devuelve true si el bot confirmó el envío. */
export async function enviarFactura(s: ServicioConfig, facturaId: string): Promise<boolean> {
  if (!envioHabilitado()) return false;
  const { data: f, error } = await s.app
    .from('facturas')
    .select('id, tipo_comprobante, punto_venta, numero, importe_total, pdf_path, cliente_id')
    .eq('id', facturaId)
    .maybeSingle();
  if (error) throw error;
  if (!f || !f.pdf_path || !f.numero) return false;
  const fac = f as FacturaParaEnviar;

  const { data: cliente } = fac.cliente_id
    ? await s.app.from('clientes').select('nombre, telefono').eq('id', fac.cliente_id).maybeSingle()
    : { data: null };
  const telefono = String(cliente?.telefono ?? '').replace(/\D/g, '');
  if (telefono.length < 10) {
    await s.app.from('facturas').update({ envio_error: 'El cliente no tiene teléfono cargado' }).eq('id', fac.id);
    return false;
  }

  const { data: firmada, error: eU } = await s.app.storage.from('facturas').createSignedUrl(fac.pdf_path, SIETE_DIAS);
  if (eU || !firmada) {
    await s.app.from('facturas').update({ envio_error: `No se pudo firmar el PDF: ${eU?.message ?? ''}` }).eq('id', fac.id);
    return false;
  }

  const letra = fac.tipo_comprobante === 1 ? 'A' : 'B';
  const numero = `${String(fac.punto_venta).padStart(5, '0')}-${String(fac.numero).padStart(8, '0')}`;
  const url = process.env.BOT_WEBHOOK_URL?.trim() || 'http://127.0.0.1:3000/webhook/pedido';
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-webhook-token': process.env.BOT_WEBHOOK_TOKEN!.trim() },
      body: JSON.stringify({
        numero_telefono: telefono,
        nombre: (cliente?.nombre ?? '').trim() || 'cliente',
        tipo_actualizacion: 'factura_emitida',
        datos: {
          factura_id: fac.id,
          comprobante: `Factura ${letra} ${numero}`,
          total: Number(fac.importe_total),
          pdf_url: firmada.signedUrl,
          pdf_nombre: `Factura-${letra}-${numero}.pdf`,
        },
      }),
      signal: AbortSignal.timeout(120_000),
    });
    const cuerpo = (await res.json().catch(() => ({}))) as { success?: boolean; mensaje_id?: string; error?: string };
    if (res.ok && (cuerpo.success === true || cuerpo.mensaje_id)) {
      await s.app.from('facturas').update({ enviada_at: new Date().toISOString(), envio_error: null }).eq('id', fac.id);
      log(`factura ${fac.id} enviada por WhatsApp`);
      return true;
    }
    await s.app.from('facturas').update({ envio_error: `Bot ${res.status}: ${cuerpo.error ?? JSON.stringify(cuerpo).slice(0, 200)}` }).eq('id', fac.id);
    return false;
  } catch (err) {
    await s.app.from('facturas').update({ envio_error: err instanceof Error ? err.message : String(err) }).eq('id', fac.id);
    return false;
  }
}

/** Reintenta las emitidas de los últimos 14 días que todavía no salieron por WhatsApp. */
export async function enviarPendientes(s: ServicioConfig): Promise<number> {
  if (!envioHabilitado()) return 0;
  const desde = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const { data, error } = await s.app
    .from('facturas')
    .select('id')
    .eq('ambiente', s.ambiente)
    .eq('estado', 'emitida')
    .is('enviada_at', null)
    .not('pdf_path', 'is', null)
    .gte('emitida_at', desde)
    .limit(100);
  if (error) throw error;
  let n = 0;
  for (const f of data ?? []) if (await enviarFactura(s, f.id)) n++;
  return n;
}
