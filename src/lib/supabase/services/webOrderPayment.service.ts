import { buildSellosFromWebCheckout, lineMockupIdsFromCart } from '@/lib/comercial/webCart';
import { supabase } from '../client';
import type { Database } from '../types';
import { getOrderById } from './orders.service';
import type { Order } from '@/lib/types/index';

type OrdenRow = Database['public']['Tables']['ordenes']['Row'];
type MockupRow = Database['public']['Tables']['mockup_solicitudes']['Row'];

const PAGO_PENDIENTE = ['pendiente', 'pago_fallido', 'esperando_comprobante', 'abandonado'] as const;

export type ConfirmWebOrderPaymentParams = {
  ordenId: string;
  validatedBy?: string | null;
  skipWebhook?: boolean;
  /** Monto de seña recibido (transferencia). Si no se indica, se usa el del checkout o $20.000. */
  seniaMonto?: number | null;
  /** Nombre del diseño para los sellos del pedido. */
  disenoNombre?: string | null;
};

export async function confirmWebOrderPayment(
  params: ConfirmWebOrderPaymentParams,
): Promise<Order> {
  const { ordenId, validatedBy, skipWebhook, seniaMonto, disenoNombre } = params;

  const { data: orden, error: ordenError } = await supabase
    .from('ordenes')
    .select('*')
    .eq('id', ordenId)
    .maybeSingle();

  if (ordenError) throw new Error(ordenError.message);
  if (!orden) throw new Error('Pedido no encontrado.');
  if (orden.origen !== 'Web') {
    throw new Error('Solo se pueden confirmar pagos de pedidos web.');
  }
  if (orden.estado_pago_web === 'pagado') {
    throw new Error('Este pedido ya tiene el pago confirmado.');
  }
  if (
    orden.estado_pago_web &&
    !PAGO_PENDIENTE.includes(orden.estado_pago_web as (typeof PAGO_PENDIENTE)[number])
  ) {
    throw new Error(`Estado de pago no confirmable: ${orden.estado_pago_web}`);
  }

  const { data: existingSellos, error: sellosCheckError } = await supabase
    .from('sellos')
    .select('id')
    .eq('orden_id', ordenId);

  if (sellosCheckError) throw new Error(sellosCheckError.message);
  if (existingSellos?.length) {
    if (orden.estado_pago_web === 'pagado') {
      throw new Error('Este pedido ya tiene el pago confirmado.');
    }
    // Recuperación: sellos creados pero la orden no llegó a pagado (p. ej. fallo en update).
    const { error: deleteError } = await supabase.from('sellos').delete().eq('orden_id', ordenId);
    if (deleteError) throw new Error(deleteError.message);
  }

  // La muestra puede venir en el pedido o solo en la línea del carrito
  // (`item.mockupSolicitudId`): si la sesión del generador se perdió, la web
  // crea la orden sin mockup_solicitud_id y el sello quedaba sin logo.
  const lineMockupIds = lineMockupIdsFromCart(orden.carrito_json);
  const mockupId = orden.mockup_solicitud_id ?? (lineMockupIds.length === 1 ? lineMockupIds[0] : null);
  const idsABuscar = Array.from(new Set([mockupId, ...lineMockupIds].filter((id): id is string => Boolean(id))));

  const mockupsById = new Map<string, MockupRow>();
  if (idsABuscar.length > 0) {
    const { data, error } = await supabase
      .from('mockup_solicitudes')
      .select('*')
      .in('id', idsABuscar);
    if (error) throw new Error(error.message);
    for (const m of (data ?? []) as MockupRow[]) mockupsById.set(m.id, m);
  }
  const mockup: MockupRow | null = mockupId ? mockupsById.get(mockupId) ?? null : null;

  const carritoJson =
    orden.carrito_json ??
    mockup?.carrito_json ??
    null;

  const sellosPayload = buildSellosFromWebCheckout({
    ordenId,
    carritoJson,
    notasWeb: (orden.notas_web as Record<string, unknown> | null) ?? null,
    metodoPago: orden.metodo_pago ?? null,
    mockup,
    mockupSolicitudId: mockup ? mockupId : null,
    mockupsById,
    seniaMonto,
    disenoNombre,
  });

  const { error: insertError } = await supabase.from('sellos').insert(sellosPayload);
  if (insertError) throw new Error(insertError.message);

  const now = new Date().toISOString();
  const hasComprobante = Boolean(orden.comprobante_subido_at || orden.comprobante_url);
  const notasWeb = (orden.notas_web as Record<string, unknown> | null) ?? {};

  const ordenUpdate: Partial<OrdenRow> = {
    estado_pago_web: 'pagado',
    estado_orden: 'Señado',
    pago_confirmado_at: now,
    estado_envio: orden.estado_envio ?? 'Sin envio',
    ...(!orden.mockup_solicitud_id && mockup ? { mockup_solicitud_id: mockup.id } : {}),
    notas_web: {
      ...notasWeb,
      ...(skipWebhook ? { skip_pedido_registrado: true } : {}),
      ...(typeof seniaMonto === 'number' && Number.isFinite(seniaMonto)
        ? { senia_confirmada: seniaMonto }
        : {}),
      ...(disenoNombre?.trim() ? { diseno_confirmado: disenoNombre.trim() } : {}),
    },
  };

  if (hasComprobante) {
    ordenUpdate.comprobante_validado_at = now;
    ordenUpdate.comprobante_validado_por = validatedBy ?? null;
  }

  const { error: updateError } = await supabase.from('ordenes').update(ordenUpdate).eq('id', ordenId);
  if (updateError) throw new Error(updateError.message);

  const order = await getOrderById(ordenId);
  if (!order) {
    throw new Error('El pedido se confirmó pero no se pudo cargar para mostrar.');
  }

  // WhatsApp + normalización final: trigger SQL → confirm-web-order (migration_web_pedido_confirmado.sql).
  // skipWebhook reservado por si hace falta confirmar sin notificar.

  return order;
}
