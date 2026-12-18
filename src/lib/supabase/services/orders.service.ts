import { supabase } from '../client';
import { Order, OrderItem, Customer, NewOrderFormData, Task, ShippingCarrier, ShippingServiceDest, ShippingState, ReworkCharge, AndreaniLinkRevision } from '../../types/index';
import { pedirConfirmacionWhatsappActualizado } from '@/lib/state/whatsappActualizadoConfirm.store';
import { 
  mapOrdenToOrder, 
  mapSelloToOrderItem, 
  mapClienteToCustomer, 
  mapCustomerToCliente, 
  mapOrderItemToSello, 
  mapOrderToOrden,
  mapShippingCarrier,
  mapShippingCarrierToDB,
  mapShippingServiceToDB,
  mapSaleStateToDB,
  mapFabricationStateToDB,
  mapStampTypeToDB,
  mapShippingStateToDB,
} from '../mappers';
import { Database } from '../types';
import { uploadFile, generateFilePath, uploadVectorFileWithPreview } from './storage.service';
import { runMigrations } from '../migrations';
import { itemConfigFromForm } from '@/lib/abecedario/abecedarioConfig';
import { PAISES_INTERNACIONALES } from '@/lib/internacional';
import { getSixMonthsCutoffDate } from '../../utils/orderLifecycle';
import { todayArgentinaDateKey } from '../../utils/argentinaDate';
import { isVectorAutoEnabled, vectorizationStateAfterBaseUpload } from '../../config/vectorAuto';
import { enqueueVectorization } from '../../utils/vectorizeWorker';
import { getOrderItemDisplayName } from '../../utils/itemDisplayName';
import { selloEnCurso, valuesEqual } from '@/lib/notificaciones/format';
import {
  notifyItemAgregadoPedidoPagado,
  notifyPrioridad,
  notifySelloModificado,
  notifySellosHechos,
} from '@/lib/notificaciones/events';
import {
  normalizeEmailCliente,
  normalizePhoneDigitsCliente,
  phoneSearchVariants,
} from '../../utils/phoneNormalization';
import {
  getAndreaniLinksInfoByOrdenIds,
  liberarLinkAndreani,
} from './andreani.service';
import { fetchReworkChargesForOrders } from './rehacer.service';
import { invokeBotWebhook } from './botWebhook.service';
import { formatDimensions } from '@/lib/utils/format';
import {
  CLIENTE_PRUEBAS_APELLIDO,
  CLIENTE_PRUEBAS_NOMBRE,
  esPruebaCerrada,
  ORDER_TYPE_DB,
  type OrderType,
} from '@/lib/pedidos/tipoPedido';

/** Flag temporal: plantillas Meta de regalo aún no listas. Apagado = no envía regalo_*. */
const REGALO_WHATSAPP_HABILITADO =
  import.meta.env?.VITE_REGALO_WHATSAPP_HABILITADO === 'true';

type ClienteRow = Database['public']['Tables']['clientes']['Row'];
type OrdenRow = Database['public']['Tables']['ordenes']['Row'];
type SelloRow = Database['public']['Tables']['sellos']['Row'];
const ORDERS_IN_QUERY_CHUNK_SIZE = 150;
/** PostgREST suele devolver como máximo 1000 filas por request; sin paginar la app “pierde” pedidos. */
const ORDENES_PAGE_SIZE = 1000;

export type GetOrdersScope = 'operational' | 'full';

/** Filtro PostgREST: ocultar pedidos web no pagados (misma regla que isWebOrderHiddenFromInternalApp). */
export const INTERNAL_ORDERS_VISIBILITY_OR =
  'origen.is.null,origen.neq.Web,estado_pago_web.eq.pagado';

const applyInternalOrdersVisibility = <T extends { or: (filters: string) => T }>(query: T): T =>
  query.or(INTERNAL_ORDERS_VISIBILITY_OR);

/**
 * Pedidos generados desde la web pasan por checkout y crean la `ordenes` antes de pagar.
 * Mientras el pago no esté confirmado no queremos que aparezcan en la app interna (ni en
 * Pedidos ni en Producción), porque todavía no son ventas reales.
 *
 * Reglas:
 *  - `origen` NULL o distinto de 'Web' → es un pedido de la app, se muestra siempre.
 *  - `origen` = 'Web' → solo se muestra cuando `estado_pago_web` = 'pagado'.
 *
 * Se filtra en JS para que la app siga funcionando aunque la migración web todavía no
 * esté aplicada (en ese caso las columnas son `undefined` y se comporta igual que antes).
 */
export const isWebOrderHiddenFromInternalApp = (
  orden: Pick<OrdenRow, 'id'> & { origen?: string | null; estado_pago_web?: string | null } & Record<string, any>
): boolean => {
  const origen = (orden as any).origen as string | null | undefined;
  if (!origen || origen !== 'Web') return false;
  const estadoPago = (orden as any).estado_pago_web as string | null | undefined;
  return estadoPago !== 'pagado';
};

export type AddStampOptions = {
  /** Si es false, no se reenvía el WhatsApp de pedido actualizado. Default: true. */
  notifyCustomer?: boolean;
};

/** Coincide con mapSaleState: NULL/vacío se muestra como Señado; al subir foto hay que pasar a Foto en BD. */
const isVentaEquivalentToSenadoForPhoto = (estado: string | null | undefined): boolean =>
  estado == null || estado === '' || estado === 'Señado';

/**
 * Valor/seña: NULL en BD se muestra como 0 (mapSelloToOrderItem). Las celdas de
 * archivos reenvían el ítem entero; sin esto, subir una base o un vector a un
 * sello sin seña contaba como «cambió la seña» y le mandaba WhatsApp al cliente.
 */
const montoIgual = (db: unknown, ui: unknown): boolean => valuesEqual(db ?? 0, ui ?? 0);

/** Igual que montoIgual: `diseno` NULL se muestra como «Sin diseño». */
const disenoIgual = (db: unknown, ui: unknown): boolean =>
  valuesEqual(db || 'Sin diseño', ui || 'Sin diseño');

const enqueueVectorizationSafely = async (input: {
  selloId: string;
  orderId: string;
  baseUrl: string;
  reason: 'BASE_UPLOADED' | 'BASE_REPLACED';
}): Promise<void> => {
  if (!isVectorAutoEnabled()) return;
  try {
    await enqueueVectorization(input);
  } catch (error) {
    // No bloquear guardado de pedido si falla la cola del worker.
    console.warn('No se pudo encolar vectorización automática:', error);
  }
};

const orderWebhookNombre = (order: Order): string =>
  `${order.customer.firstName || ''} ${order.customer.lastName || ''}`.trim() ||
  order.customer.firstName ||
  'Cliente';

/** Resumen de ítems para plantillas de WhatsApp (pedido_registrado / pedido_actualizado). */
const orderWebhookItems = (order: Order): Record<string, unknown>[] =>
  order.items.map((item) => {
    const itemType = item.itemType || 'SELLO';
    const isGift = item.isGift === true;
    const entry: Record<string, unknown> = {
      item_type: itemType,
      valor_item: isGift ? 0 : Number(item.itemValue ?? 0),
      saldo_item: isGift ? 0 : Number(item.balanceItemCached ?? 0),
      es_regalo: isGift,
    };
    if (isGift) {
      entry.etiqueta = 'Regalo – sin cargo';
    }
    if (itemType === 'SELLO' || itemType === 'ABECEDARIO') {
      entry.diseno = item.designName || '';
      const w = Number(item.requestedWidthMm || 0);
      const h = Number(item.requestedHeightMm || 0);
      if (w > 0 && h > 0) {
        entry.medida = formatDimensions(w, h);
      }
    }
    return entry;
  });

const orderWebhookDatos = (order: Order): Record<string, unknown> => {
  const datos: Record<string, unknown> = {
    numero_pedido: order.id,
    tipo_pedido:
      order.orderType === 'PRUEBA'
        ? 'Prueba'
        : order.orderType === 'REGALO'
          ? 'Regalo'
          : order.orderType === 'GARANTIA'
            ? 'Garantía'
            : 'Venta',
    senia_total: Number(order.depositValueOrder ?? 0),
    items: orderWebhookItems(order),
  };
  if (order.shipping?.carrier === 'ANDREANI' && order.andreaniLinkUrl) {
    datos.link_andreani = order.andreaniLinkUrl;
    datos.empresa_envio = 'Andreani';
  }
  return datos;
};

export const notifyOrderRegistered = async (order: Order): Promise<void> => {
  try {
    if (order.orderType === 'PRUEBA' || order.customer.isInternal) return;
    if (!order.customer.phoneE164?.trim()) return;

    const isRegalo = order.orderType === 'REGALO';
    if (isRegalo && !REGALO_WHATSAPP_HABILITADO) {
      console.info('Regalo registrado: WhatsApp omitido (REGALO_WHATSAPP_HABILITADO=false)');
      return;
    }

    await invokeBotWebhook({
      numeroTelefono: order.customer.phoneE164,
      tipo: isRegalo ? 'regalo_registrado' : 'pedido_registrado',
      nombre: orderWebhookNombre(order),
      datos: orderWebhookDatos(order),
    });
  } catch (error) {
    // No bloquear el alta del pedido por fallo de webhook
    console.error('Error invoking webhook function for order registration:', error);
  }
};

/** true si notifyOrderUpdated le mandaría el WhatsApp a este cliente. */
export const seMandariaWhatsappActualizado = (order: Order): boolean =>
  order.orderType !== 'PRUEBA' &&
  !order.autoMessagesMuted &&
  !order.customer.isInternal &&
  !!order.customer.phoneE164?.trim();

/**
 * Al editar un pedido no se manda directo: sale un cartel «¿Enviar WhatsApp?» y
 * solo se manda con «Sí» (ConfirmarWhatsappActualizadoHost).
 */
export const requestNotifyOrderUpdated = (order: Order): void => {
  if (!seMandariaWhatsappActualizado(order)) return;
  pedirConfirmacionWhatsappActualizado(order);
};

export const notifyOrderUpdated = async (order: Order): Promise<void> => {
  try {
    if (!seMandariaWhatsappActualizado(order)) return;

    await invokeBotWebhook({
      numeroTelefono: order.customer.phoneE164,
      tipo: 'pedido_actualizado',
      nombre: orderWebhookNombre(order),
      datos: {
        ...orderWebhookDatos(order),
        es_actualizacion: true,
      },
    });
  } catch (error) {
    console.error('Error invoking webhook function for order update:', error);
  }
};

type OrdenRowWithCliente = OrdenRow & { clientes?: ClienteRow | null };

const paginateOrdenesRows = async (
  buildQuery: (from: number, to: number) => Promise<{ data: OrdenRowWithCliente[] | null; error: unknown }>,
  maxPages = 50,
): Promise<OrdenRowWithCliente[]> => {
  const ordenes: OrdenRowWithCliente[] = [];
  let rangeStart = 0;
  let pageNum = 0;
  for (;;) {
    pageNum += 1;
    if (pageNum > maxPages) {
      console.error(
        `[getOrders] Se alcanzó el tope de ${maxPages} páginas (${maxPages * ORDENES_PAGE_SIZE} filas). Revisá el total en Supabase.`,
      );
      break;
    }
    const { data: page, error } = await buildQuery(rangeStart, rangeStart + ORDENES_PAGE_SIZE - 1);
    if (error) throw error;
    if (!page?.length) break;
    const visibles = page.filter((o) => !isWebOrderHiddenFromInternalApp(o));
    ordenes.push(...visibles);
    if (page.length < ORDENES_PAGE_SIZE) break;
    rangeStart += ORDENES_PAGE_SIZE;
  }
  return ordenes;
};

const OPEN_SHIPPING_OR =
  'estado_envio.is.null,estado_envio.eq.Sin envio,estado_envio.eq.Hacer Etiqueta,estado_envio.eq.Error de Etiqueta,estado_envio.eq.Etiqueta Lista';

/** Últimos 6 meses con cliente (una pasada paginada, sin re-leer por ID). */
const fetchRecentOrdenesSince = async (cutoff: string): Promise<OrdenRowWithCliente[]> =>
  paginateOrdenesRows(async (from, to) => {
    const q = applyInternalOrdersVisibility(
      supabase
        .from('ordenes')
        .select(`*, clientes (*)`)
        .gte('fecha', cutoff)
        .order('fecha', { ascending: false })
        .order('id', { ascending: false }),
    );
    return q.range(from, to);
  });

/** Pedidos viejos (>6 meses) aún abiertos; consultas acotadas (no barrido completo de sellos). */
const fetchOlderOpenOrdenes = async (
  cutoff: string,
  recentIds: Set<string>,
  maxOrders = 400,
): Promise<OrdenRowWithCliente[]> => {
  const ids = new Set<string>();

  const { data: oldEnvio, error: envioErr } = await applyInternalOrdersVisibility(
    supabase
      .from('ordenes')
      .select('id')
      .lt('fecha', cutoff)
      .or(OPEN_SHIPPING_OR)
      .order('fecha', { ascending: false })
      .limit(maxOrders),
  );
  if (envioErr) throw envioErr;
  for (const row of oldEnvio ?? []) {
    if (!recentIds.has(row.id)) ids.add(row.id);
  }

  if (!ids.size) return [];
  return fetchOrdenesWithClientsByIds([...ids]);
};

const fetchOrdenesWithClientsByIds = async (orderIds: string[]): Promise<OrdenRowWithCliente[]> => {
  if (!orderIds.length) return [];
  const byId = new Map<string, OrdenRowWithCliente>();
  for (let i = 0; i < orderIds.length; i += ORDERS_IN_QUERY_CHUNK_SIZE) {
    const chunk = orderIds.slice(i, i + ORDERS_IN_QUERY_CHUNK_SIZE);
    const { data, error } = await applyInternalOrdersVisibility(
      supabase
        .from('ordenes')
        .select(`*, clientes (*)`)
        .in('id', chunk),
    );
    if (error) throw error;
    for (const row of data || []) {
      if (!isWebOrderHiddenFromInternalApp(row as OrdenRow)) {
        byId.set(row.id, row as OrdenRowWithCliente);
      }
    }
  }
  return [...byId.values()].sort((a, b) => {
    const fa = a.fecha || '';
    const fb = b.fecha || '';
    if (fa !== fb) return fb.localeCompare(fa);
    return (b.id || '').localeCompare(a.id || '');
  });
};

const buildOrdersFromOrdenes = async (ordenes: OrdenRowWithCliente[]): Promise<Order[]> => {
  if (!ordenes.length) return [];

  const ordenIds = ordenes
    .map((o) => (typeof o.id === 'string' ? o.id.trim() : ''))
    .filter((id): id is string => Boolean(id));
  if (!ordenIds.length) return [];

  const sellos: SelloRow[] = [];
  const tareas: any[] = [];

  const chunkStarts = Array.from(
    { length: Math.ceil(ordenIds.length / ORDERS_IN_QUERY_CHUNK_SIZE) },
    (_, i) => i * ORDERS_IN_QUERY_CHUNK_SIZE,
  );

  const chunkResults = await Promise.all(
    chunkStarts.map(async (start) => {
      const idsChunk = ordenIds.slice(start, start + ORDERS_IN_QUERY_CHUNK_SIZE);
      const [sellosRes, tareasRes] = await Promise.all([
        supabase.from('sellos').select('*').in('orden_id', idsChunk),
        supabase
          .from('tareas')
          .select('*')
          .eq('contexto', 'PEDIDOS')
          .in('orden_id', idsChunk),
      ]);
      if (sellosRes.error) throw sellosRes.error;
      if (tareasRes.error) throw tareasRes.error;
      return { sellos: sellosRes.data ?? [], tareas: tareasRes.data ?? [] };
    }),
  );

  for (const chunk of chunkResults) {
    if (chunk.sellos.length) sellos.push(...chunk.sellos);
    if (chunk.tareas.length) tareas.push(...chunk.tareas);
  }

  const takenByUserIds = [...new Set(ordenes.map((o) => (o as any).taken_by).filter(Boolean))];
  const shippingLoadedByUserIds = [
    ...new Set(ordenes.map((o) => (o as any).envio_datos_cargado_por).filter(Boolean)),
  ];
  const allUserIds = [...new Set([...takenByUserIds, ...shippingLoadedByUserIds])];
  const usersMap = new Map<string, { id: string; name: string }>();

  if (allUserIds.length > 0) {
    try {
      const { data: usuarios, error: usuariosError } = await supabase
        .from('solicitudes_registro')
        .select('user_id, nombre, apellido, email')
        .in('user_id', allUserIds)
        .eq('estado', 'APROBADO');

      if (!usuariosError && usuarios) {
        usuarios.forEach((user) => {
          const name =
            user.nombre && user.apellido
              ? `${user.nombre} ${user.apellido}`
              : user.nombre || user.apellido || user.email || 'Usuario';
          usersMap.set(user.user_id, { id: user.user_id, name });
        });
      }
    } catch (error) {
      console.warn('Error fetching user information:', error);
    }
  }

  const sellosPorOrden = new Map<string, SelloRow[]>();
  sellos.forEach((sello) => {
    const lista = sellosPorOrden.get(sello.orden_id) || [];
    lista.push(sello);
    sellosPorOrden.set(sello.orden_id, lista);
  });

  const tareasPorOrden = new Map<string, any[]>();
  tareas.forEach((tarea) => {
    const lista = tareasPorOrden.get(tarea.orden_id) || [];
    lista.push(tarea);
    tareasPorOrden.set(tarea.orden_id, lista);
  });

  let andreaniUrlsByOrden = new Map<string, string>();
  let andreaniTuvoLink = new Set<string>();
  let andreaniRevisiones = new Map<string, AndreaniLinkRevision>();
  try {
    const info = await getAndreaniLinksInfoByOrdenIds(ordenIds);
    andreaniUrlsByOrden = info.urlsAsignadas;
    andreaniTuvoLink = info.tuvoLink;
    andreaniRevisiones = info.revisiones;
  } catch (error) {
    // Tabla/migración aún no aplicada: no bloquear listado de pedidos
    console.warn('Error fetching Andreani links:', error);
  }

  let reworkChargesByOrden = new Map<string, ReworkCharge[]>();
  try {
    reworkChargesByOrden = await fetchReworkChargesForOrders(ordenIds);
  } catch (error) {
    console.warn('Error fetching rework charges:', error);
  }

  return ordenes.map((orden) => {
    const cliente = orden.clientes as unknown as ClienteRow;
    const sellosDeOrden = sellosPorOrden.get(orden.id) || [];
    const tareasDeOrden = tareasPorOrden.get(orden.id) || [];
    const takenByUserId = (orden as any).taken_by;
    const takenBy =
      takenByUserId && usersMap.has(takenByUserId) ? usersMap.get(takenByUserId)! : null;
    const shippingLoadedByUserId = (orden as any).envio_datos_cargado_por;
    const shippingDataLoadedBy =
      shippingLoadedByUserId && usersMap.has(shippingLoadedByUserId)
        ? usersMap.get(shippingLoadedByUserId)!
        : null;
    const order = mapOrdenToOrder(orden, cliente, sellosDeOrden, tareasDeOrden, takenBy, shippingDataLoadedBy);
    order.andreaniLinkUrl = andreaniUrlsByOrden.get(orden.id) ?? null;
    order.andreaniLinkRevision = andreaniRevisiones.get(orden.id) ?? null;
    order.andreaniTuvoLink = andreaniTuvoLink.has(orden.id);
    order.reworkCharges = reworkChargesByOrden.get(orden.id) ?? [];
    return order;
  });
};

export interface GetOrdersOptions {
  scope?: GetOrdersScope;
  /**
   * Solo últimos 6 meses. En `OrdersProvider` la operativa pide recent y después
   * completa con `getOrdersOlderOpenOperational` (BR-PED-008).
   */
  recentOnly?: boolean;
}

/** Carga rápida: últimos 6 meses. */
export const getOrdersRecentOperational = async (): Promise<Order[]> => {
  await runMigrations();
  const cutoff = getSixMonthsCutoffDate();
  const ordenes = await fetchRecentOrdenesSince(cutoff);
  if (import.meta.env.DEV) {
    console.info(`[getOrders:operational:recent] ${ordenes.length} órdenes.`);
  }
  return buildOrdersFromOrdenes(ordenes);
};

/** Complemento en background: viejos abiertos no incluidos en `recent`. */
export const getOrdersOlderOpenOperational = async (recentOrders: Order[]): Promise<Order[]> => {
  const cutoff = getSixMonthsCutoffDate();
  const recentIds = new Set(recentOrders.map((o) => o.id));
  const olderRows = await fetchOlderOpenOrdenes(cutoff, recentIds);
  if (!olderRows.length) return [];
  if (import.meta.env.DEV) {
    console.info(`[getOrders:operational:older-open] +${olderRows.length} órdenes.`);
  }
  const built = await buildOrdersFromOrdenes(olderRows);
  // Pruebas cerradas nunca se envían: no cargarlas como "envío abierto" eterno.
  return built.filter((o) => !esPruebaCerrada(o));
};

const mergeOrdersById = (base: Order[], extra: Order[]): Order[] => {
  const byId = new Map<string, Order>();
  for (const o of base) byId.set(o.id, o);
  for (const o of extra) {
    if (!byId.has(o.id)) byId.set(o.id, o);
  }
  return [...byId.values()].sort((a, b) => {
    const da = a.orderDate || '';
    const db = b.orderDate || '';
    if (da !== db) return db.localeCompare(da);
    return b.id.localeCompare(a.id);
  });
};

/** Órdenes con relaciones. `operational` = recientes ∪ abiertos; `full` = histórico visible. */
export const getOrders = async (options?: GetOrdersOptions): Promise<Order[]> => {
  try {
    const scope = options?.scope ?? 'operational';

    if (scope === 'full') {
      await runMigrations();
      const ordenes = await paginateOrdenesRows(async (from, to) => {
        const q = applyInternalOrdersVisibility(
          supabase
            .from('ordenes')
            .select(`*, clientes (*)`)
            .order('fecha', { ascending: false })
            .order('id', { ascending: false }),
        );
        return q.range(from, to);
      });
      if (import.meta.env.DEV && ordenes.length > 0) {
        console.info(`[getOrders:full] ${ordenes.length} órdenes.`);
      }
      return buildOrdersFromOrdenes(ordenes);
    }

    const recentOnly = options?.recentOnly !== false;
    const recent = await getOrdersRecentOperational();
    if (recentOnly) return recent;

    const older = await getOrdersOlderOpenOperational(recent);
    return mergeOrdersById(recent, older);
  } catch (error) {
    console.error('Error fetching orders:', error);
    throw error;
  }
};

export const getOrdersFull = (): Promise<Order[]> => getOrders({ scope: 'full' });

// Obtener una orden por ID
export const getOrderById = async (orderId: string): Promise<Order | null> => {
  try {
    const { data: orden, error: ordenError } = await supabase
      .from('ordenes')
      .select(`
        *,
        clientes (*)
      `)
      .eq('id', orderId)
      .single();

    if (ordenError) throw ordenError;
    if (!orden) return null;
    if (isWebOrderHiddenFromInternalApp(orden as OrdenRow)) {
      return null;
    }

    const { data: sellos, error: sellosError } = await supabase
      .from('sellos')
      .select('*')
      .eq('orden_id', orderId);

    if (sellosError) throw sellosError;

    const { data: tareas, error: tareasError } = await supabase
      .from('tareas')
      .select('*')
      .eq('orden_id', orderId)
      .eq('contexto', 'PEDIDOS');

    if (tareasError) throw tareasError;

    const cliente = orden.clientes as unknown as ClienteRow;
    // Obtener información de usuarios vinculados a la orden.
    let takenBy: { id: string; name: string } | null = null;
    let shippingDataLoadedBy: { id: string; name: string } | null = null;
    const userIds = [
      (orden as any).taken_by,
      (orden as any).envio_datos_cargado_por,
    ].filter(Boolean);
    const usersMap = new Map<string, { id: string; name: string }>();
    if (userIds.length > 0) {
      try {
        const { data: usuarios } = await supabase
          .from('solicitudes_registro')
          .select('user_id, nombre, apellido, email')
          .in('user_id', [...new Set(userIds)])
          .eq('estado', 'APROBADO');

        (usuarios ?? []).forEach((usuario) => {
          const name = usuario.nombre && usuario.apellido
            ? `${usuario.nombre} ${usuario.apellido}`
            : usuario.nombre || usuario.apellido || usuario.email || 'Usuario';
          usersMap.set(usuario.user_id, { id: usuario.user_id, name });
        });
        const takenByUserId = (orden as any).taken_by;
        const shippingLoadedByUserId = (orden as any).envio_datos_cargado_por;
        takenBy = takenByUserId ? usersMap.get(takenByUserId) ?? null : null;
        shippingDataLoadedBy = shippingLoadedByUserId ? usersMap.get(shippingLoadedByUserId) ?? null : null;
      } catch (error) {
        console.warn('Error fetching user information:', error);
      }
    }
    const order = mapOrdenToOrder(orden, cliente, sellos || [], tareas || [], takenBy, shippingDataLoadedBy);
    try {
      const info = await getAndreaniLinksInfoByOrdenIds([orderId]);
      order.andreaniLinkUrl = info.urlsAsignadas.get(orderId) ?? null;
      order.andreaniLinkRevision = info.revisiones.get(orderId) ?? null;
      order.andreaniTuvoLink = info.tuvoLink.has(orderId);
    } catch (linkError) {
      console.warn('Error fetching Andreani link for order:', linkError);
      order.andreaniLinkUrl = null;
      order.andreaniTuvoLink = false;
    }
    try {
      const charges = await fetchReworkChargesForOrders([orderId]);
      order.reworkCharges = charges.get(orderId) ?? [];
    } catch (reworkError) {
      console.warn('Error fetching rework charges for order:', reworkError);
      order.reworkCharges = [];
    }
    return order;
  } catch (error) {
    console.error('Error fetching order:', error);
    throw error;
  }
};

// Buscar cliente por teléfono (tolera +54, 549, 9… según cómo lo guardó la web o la app)
export const findCustomerByPhone = async (phone: string): Promise<Customer | null> => {
  try {
    const variants = phoneSearchVariants(phone);
    if (!variants.length) return null;

    const orFilter = variants.map((v) => `telefono.eq.${v}`).join(',');
    const { data, error } = await supabase
      .from('clientes')
      .select('*')
      .or(orFilter)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    if (!data) return null;

    return mapClienteToCustomer(data);
  } catch (error) {
    console.error('Error finding customer:', error);
    throw error;
  }
};

// Buscar cliente por email (p. ej. contacto del generador de muestras web)
export const findCustomerByEmail = async (email: string): Promise<Customer | null> => {
  try {
    const normalized = normalizeEmailCliente(email);
    if (!normalized) return null;

    const { data, error } = await supabase
      .from('clientes')
      .select('*')
      .ilike('mail', normalized)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    if (!data) return null;

    return mapClienteToCustomer(data);
  } catch (error) {
    console.error('Error finding customer by email:', error);
    throw error;
  }
};

/** Busca cliente existente por teléfono y, si no hay match, por email. */
export const findCustomer = async (phone: string, email?: string): Promise<Customer | null> => {
  const byPhone = await findCustomerByPhone(phone);
  if (byPhone) return byPhone;
  if (email?.trim()) return findCustomerByEmail(email);
  return null;
};

// Crear cliente
export const createCustomer = async (customer: Customer): Promise<Customer> => {
  try {
    const clienteData = mapCustomerToCliente(customer);
    const { data, error } = await supabase
      .from('clientes')
      .insert(clienteData)
      .select()
      .single();

    if (error) throw error;
    return mapClienteToCustomer(data);
  } catch (error) {
    console.error('Error creating customer:', error);
    throw error;
  }
};

/** Cliente interno fijo para pruebas (sin teléfono / WhatsApp). */
export const getOrCreateInternalTestCustomer = async (): Promise<Customer> => {
  const { data: existing, error } = await supabase
    .from('clientes')
    .select('*')
    .eq('es_interno', true)
    .eq('nombre', CLIENTE_PRUEBAS_NOMBRE)
    .eq('apellido', CLIENTE_PRUEBAS_APELLIDO)
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  if (existing) return mapClienteToCustomer(existing);

  const { data: created, error: insertError } = await supabase
    .from('clientes')
    .insert({
      nombre: CLIENTE_PRUEBAS_NOMBRE,
      apellido: CLIENTE_PRUEBAS_APELLIDO,
      telefono: '',
      medio_contacto: null,
      es_interno: true,
    })
    .select()
    .single();

  if (insertError) throw insertError;
  return mapClienteToCustomer(created);
};

// Crear orden completa (cliente, orden, sellos)
export const createOrder = async (formData: NewOrderFormData): Promise<Order> => {
  try {
    const orderType: OrderType = formData.orderType ?? 'VENTA';
    const isGiftItem =
      orderType === 'REGALO' || formData.order.isGift === true;
    const forceZeroValues = orderType === 'PRUEBA' || orderType === 'REGALO' || isGiftItem;
    const itemValue = forceZeroValues ? 0 : formData.values.totalValue;
    const depositValue = forceZeroValues ? 0 : formData.values.depositValue;
    const saleStateForItem =
      orderType === 'REGALO' ? 'TRANSFERIDO' : formData.states.sale;

    // Regalo sumado a un pedido abierto existente
    if (orderType === 'REGALO' && formData.attachGiftToOrderId) {
      await addStampToOrder(
        formData.attachGiftToOrderId,
        {
          designName: formData.order.designName,
          requestedWidthMm: formData.order.requestedWidthMm,
          requestedHeightMm: formData.order.requestedHeightMm,
          itemType: formData.order.itemType || 'SELLO',
          stampType: formData.order.stampType,
          itemConfig: itemConfigFromForm(formData.order.itemType, formData.order),
          notes: formData.order.notes,
          isGift: true,
          itemValue: 0,
          fabricationState: formData.states.fabrication,
          isPriority: formData.states.isPriority,
          saleState: 'TRANSFERIDO',
          shippingState: formData.states.shipping || 'SIN_ENVIO',
          depositValueItem: 0,
          restPaidAmountItem: 0,
          paidAmountItemCached: 0,
          balanceItemCached: 0,
          files: {},
          contact: {
            channel: formData.customer.channel,
            phoneE164: formData.customer.phoneE164,
          },
        },
        formData.files,
        { notifyCustomer: false },
      );
      const attached = await getOrderById(formData.attachGiftToOrderId);
      if (!attached) throw new Error('No se pudo obtener el pedido al que se sumó el regalo');
      return attached;
    }

    // 1. Cliente
    let cliente: Customer;
    if (orderType === 'PRUEBA') {
      cliente = await getOrCreateInternalTestCustomer();
    } else {
      const phoneNormalized =
        normalizePhoneDigitsCliente(formData.customer.phoneE164) || formData.customer.phoneE164;
      const emailNormalized = normalizeEmailCliente(formData.customer.email) ?? undefined;
      const existingCliente = await findCustomer(phoneNormalized, emailNormalized);

      if (existingCliente) {
        cliente = existingCliente;
        const customerForMapping: Customer = {
          id: cliente.id,
          firstName: formData.customer.firstName,
          lastName: formData.customer.lastName,
          phoneE164: phoneNormalized,
          email: emailNormalized ?? cliente.email,
        };
        const clienteData = mapCustomerToCliente(customerForMapping);
        await supabase.from('clientes').update(clienteData).eq('id', cliente.id);
      } else {
        cliente = await createCustomer({
          id: '',
          firstName: formData.customer.firstName,
          lastName: formData.customer.lastName,
          phoneE164: phoneNormalized,
          email: emailNormalized,
          dni: undefined,
        });
      }
    }

    // 2. Obtener usuario actual para taken_by
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const takenByUserId = user?.id || null;

    // 3. Crear orden
    const shippingForOrden =
      orderType === 'PRUEBA'
        ? { carrier: null as any, service: null as any, origin: 'ENTREGA_EN_SUCURSAL' as const }
        : formData.internationalCountryIso2 && !formData.shipping?.carrier
          ? {
              ...formData.shipping,
              carrier: 'DHL' as const,
              service: formData.shipping?.service ?? ('DOMICILIO' as const),
            }
          : formData.shipping;

    const ordenData = mapOrderToOrden(
      {
        shipping: shippingForOrden,
        saleStateOrder: orderType === 'REGALO' ? 'TRANSFERIDO' : 'SEÑADO',
        orderDate: todayArgentinaDateKey(),
        orderType,
        testReason: orderType === 'PRUEBA' ? formData.testReason : undefined,
        autoMessagesMuted:
          orderType !== 'PRUEBA' && formData.skipConfirmationWebhook === true && formData.muteAutoMessages === true,
      },
      cliente.id,
    );

    if (takenByUserId) {
      (ordenData as any).taken_by = takenByUserId;
    }

    const iso = orderType === 'VENTA' ? formData.internationalCountryIso2 : null;
    if (iso && iso in PAISES_INTERNACIONALES) {
      (ordenData as { notas_web?: Record<string, unknown> }).notas_web = {
        international: {
          countryIso2: iso,
          currency: PAISES_INTERNACIONALES[iso].moneda,
        },
      };
      if (!(ordenData as { empresa_envio?: string | null }).empresa_envio) {
        (ordenData as { empresa_envio?: string | null }).empresa_envio = 'DHL';
        (ordenData as { tipo_envio?: string | null }).tipo_envio =
          (ordenData as { tipo_envio?: string | null }).tipo_envio ?? 'Domicilio';
      }
    }

    const { data: orden, error: ordenError } = await supabase
      .from('ordenes')
      .insert(ordenData)
      .select()
      .single();

    if (ordenError) throw ordenError;

    // 3. Crear sello primero (sin archivos aún)
    // Calcular fecha límite (si viene del formulario de creación)
    const fechaLimite =
      (formData.states as any).deadline instanceof Date
        ? (formData.states as any).deadline.toISOString().split('T')[0]
        : null;
    const selloDataSinArchivos = {
      ...mapOrderItemToSello(
        {
          id: '',
          orderId: orden.id,
          designName: formData.order.designName,
          requestedWidthMm: formData.order.requestedWidthMm,
          requestedHeightMm: formData.order.requestedHeightMm,
          itemType: formData.order.itemType || 'SELLO',
          stampType: formData.order.stampType,
          itemConfig: itemConfigFromForm(formData.order.itemType, formData.order),
          notes: formData.order.notes,
          isGift: isGiftItem,
          itemValue,
          fabricationState: formData.states.fabrication,
          isPriority: formData.states.isPriority,
          saleState: saleStateForItem,
          shippingState: formData.states.shipping,
          depositValueItem: depositValue,
          restPaidAmountItem: itemValue - depositValue,
          paidAmountItemCached: depositValue,
          balanceItemCached: itemValue - depositValue,
          files: {}, // Sin archivos aún
          contact: formData.customer,
        },
        orden.id,
        {
          id: cliente.id,
          nombre: cliente.firstName,
          apellido: cliente.lastName,
          telefono: cliente.phoneE164,
          mail: cliente.email || null,
          dni: cliente.dni || null,
          medio_contacto:
            formData.customer.channel === 'WHATSAPP'
              ? 'Whatsapp'
              : formData.customer.channel === 'INSTAGRAM'
                ? 'Instagram'
                : formData.customer.channel === 'FACEBOOK'
                  ? 'Facebook'
                  : formData.customer.channel === 'MAIL'
                    ? 'Mail'
                    : formData.customer.channel === 'WEB'
                      ? 'Web'
                      : 'Whatsapp',
          created_at: null,
          updated_at: null,
        },
      ),
      // Sobrescribir campos específicos al crear el sello
      ...{
        // Fecha de negocio en zona Argentina (evita CURRENT_DATE UTC del servidor)
        fecha: todayArgentinaDateKey(),
        // Guardar prioridad en la nueva columna es_prioritario (independiente del estado de fabricación)
        es_prioritario: formData.states.isPriority ?? false,
        // Guardar fecha límite si se especificó al crear el pedido
        fecha_limite: fechaLimite,
      },
    };

    const { data: sello, error: selloError } = await supabase
      .from('sellos')
      .insert(selloDataSinArchivos)
      .select()
      .single();

    if (selloError) throw selloError;

    // 4. Subir archivos a Storage si existen (ahora que tenemos el ID del sello)
    const fileUrls: { baseUrl?: string; vectorUrl?: string; vectorPreviewUrl?: string; photoUrl?: string } = {};
    
    if (formData.files?.base) {
      try {
        const filePath = generateFilePath(orden.id, 'base', formData.files.base.name, sello.id);
        fileUrls.baseUrl = await uploadFile('base', formData.files.base, filePath);
      } catch (error) {
        console.error('Error uploading base file:', error);
        // Continuar sin el archivo base si falla
      }
    }
    
    if (formData.files?.vector) {
      try {
        const filePath = generateFilePath(orden.id, 'vector', formData.files.vector.name, sello.id);
        const isEps = formData.files.vector.name.toLowerCase().endsWith('.eps');
        
        if (isEps) {
          // Si es EPS, usar la función que genera preview
          const result = await uploadVectorFileWithPreview('vector', formData.files.vector, filePath);
          fileUrls.vectorUrl = result.originalUrl;
          fileUrls.vectorPreviewUrl = result.previewUrl;
        } else {
          // SVG/PDF/AI: la URL del archivo se guarda en archivo_vector_preview
          fileUrls.vectorUrl = await uploadFile('vector', formData.files.vector, filePath);
          fileUrls.vectorPreviewUrl = fileUrls.vectorUrl;
        }
      } catch (error) {
        console.error('Error uploading vector file:', error);
        // Continuar sin el archivo vector si falla
      }
    }
    
    if (formData.files?.photo) {
      try {
        const filePath = generateFilePath(orden.id, 'foto', formData.files.photo.name, sello.id);
        fileUrls.photoUrl = await uploadFile('foto', formData.files.photo, filePath);
      } catch (error) {
        console.error('Error uploading photo file:', error);
        // Continuar sin el archivo foto si falla
      }
    }

    // 5. Actualizar el sello con las URLs de los archivos si se subieron
    if (Object.keys(fileUrls).length > 0) {
      const updateData: any = {};
      if (fileUrls.baseUrl) updateData.archivo_base = fileUrls.baseUrl;
      if (fileUrls.photoUrl) updateData.foto_sello = fileUrls.photoUrl;
      if (fileUrls.vectorPreviewUrl || fileUrls.vectorUrl) {
        updateData.archivo_vector_preview = fileUrls.vectorPreviewUrl || fileUrls.vectorUrl;
      }
      
      // Si se subió un vector, setear estado_vectorizacion = 'VECTORIZADO'
      // Si solo hay base: EN_PROCESO solo si la vectorización automática está activa.
      if (fileUrls.vectorUrl || fileUrls.vectorPreviewUrl) {
        updateData.estado_vectorizacion = 'VECTORIZADO';
      } else {
        updateData.estado_vectorizacion = fileUrls.baseUrl
          ? vectorizationStateAfterBaseUpload()
          : 'BASE';
      }

      await supabase
        .from('sellos')
        .update(updateData)
        .eq('id', sello.id);

      if (fileUrls.baseUrl && !fileUrls.vectorUrl && !fileUrls.vectorPreviewUrl) {
        await enqueueVectorizationSafely({
          selloId: sello.id,
          orderId: orden.id,
          baseUrl: fileUrls.baseUrl,
          reason: 'BASE_UPLOADED',
        });
      }
    } else {
      // Si no se subieron archivos, setear estado_vectorizacion = 'BASE' por defecto
      await supabase
        .from('sellos')
        .update({ estado_vectorizacion: 'BASE' })
        .eq('id', sello.id);
    }

    // Link Andreani: se asigna al enviar la foto (webhook pedido_listo), no al crear.
    return (await getOrderById(orden.id)) || (orden as unknown as Order);
  } catch (error) {
    console.error('Error creating order:', error);
    throw error;
  }
};

// Actualizar orden
export const updateOrder = async (orderId: string, updates: Partial<Order>): Promise<Order> => {
  try {
    const p1Items: Array<{ selloId: string; campos: string[]; estadoFabricacion: string }> = [];
    const p3SelloIds: string[] = [];
    const v3SelloIds: string[] = [];
    /** Cambio de ítems/seña/diseño → WhatsApp pedido_actualizado con resumen. */
    let shouldNotifyPedidoActualizado = false;
    // Solo cargar la orden existente si realmente se va a actualizar cliente.
    // Esto evita una lectura completa extra para updates simples de estados.
    let existingOrder: Order | null = null;
    if (updates.customer) {
      existingOrder = await getOrderById(orderId);
      if (!existingOrder) {
        throw new Error('Order not found');
      }
      const clienteData = mapCustomerToCliente(updates.customer);
      const { error: clienteError } = await supabase
        .from('clientes')
        .update(clienteData)
        .eq('id', existingOrder.customer.id);

      if (clienteError) throw clienteError;
    }

    // Preparar datos de orden para actualizar
    const ordenData: any = {};

    // Si el estado de envío viene en algún item, usarlo para actualizar estado_envio de la orden
    // (el estado de envío es un campo a nivel orden, no por sello)
    let newShippingStateFromItems: ShippingState | undefined;
    if (updates.items && updates.items.length > 0) {
      for (const item of updates.items) {
        if (item.shippingState !== undefined) {
          newShippingStateFromItems = item.shippingState as ShippingState;
          break;
        }
      }
    }

    let previousCarrier: ShippingCarrier | null | undefined;
    let nextCarrier: ShippingCarrier | null | undefined;
    if (updates.shipping && 'carrier' in updates.shipping) {
      nextCarrier = updates.shipping.carrier ?? null;
      const { data: prevOrden, error: prevError } = await supabase
        .from('ordenes')
        .select('empresa_envio')
        .eq('id', orderId)
        .single();
      if (prevError) throw prevError;
      previousCarrier = mapShippingCarrier(prevOrden?.empresa_envio ?? null);
    }

    if (updates.shipping) {
      // OTRO histórico se guarda sin empresa; RETIRO_EN_PERSONA sí persiste en DB
      if (updates.shipping.carrier && updates.shipping.carrier !== 'OTRO') {
        ordenData.empresa_envio = mapShippingCarrierToDB(updates.shipping.carrier);
        ordenData.tipo_envio = updates.shipping.service ? mapShippingServiceToDB(updates.shipping.service) : null;
      } else {
        ordenData.empresa_envio = null;
        ordenData.tipo_envio = null;
      }
      ordenData.seguimiento = updates.shipping.trackingNumber || null;
    }
    
    if (updates.saleStateOrder) {
      ordenData.estado_orden = mapSaleStateToDB(updates.saleStateOrder);
    }

    // Actualizar estado_envio si vino desde los items
    if (newShippingStateFromItems) {
      ordenData.estado_envio = mapShippingStateToDB(newShippingStateFromItems);
    }
    
    if (updates.orderDate) {
      ordenData.fecha = updates.orderDate.split('T')[0];
    }

    // Actualizar fecha límite en todos los sellos de la orden si se proporciona
    if (updates.deadlineAt !== undefined) {
      const fechaLimite = updates.deadlineAt ? updates.deadlineAt.split('T')[0] : null;
      const { error: fechaLimiteError } = await supabase
        .from('sellos')
        .update({ fecha_limite: fechaLimite })
        .eq('orden_id', orderId);

      if (fechaLimiteError) throw fechaLimiteError;
    }

    // Actualizar orden solo si hay datos para actualizar
    if (Object.keys(ordenData).length > 0) {
      const { error: ordenError } = await supabase
        .from('ordenes')
        .update(ordenData)
        .eq('id', orderId);

      if (ordenError) throw ordenError;
    }

    // Si hay actualizaciones en los items, actualizar los sellos
    if (updates.items && updates.items.length > 0) {
      // Obtener todos los sellos de la orden de una vez para calcular restantes correctamente
      // e inspeccionar el estado de fabricación actual (para manejar prioridad)
      const { data: allSellos } = await supabase
        .from('sellos')
        .select('id, valor, senia, estado_fabricacion, es_prioritario, estado_venta, tipo, archivo_base, archivo_vector_preview, ancho_real, largo_real, ancho_fabricacion_mm, largo_fabricacion_mm, diseno, item_type, item_config')
        .eq('orden_id', orderId);

      const sellosMap = new Map(allSellos?.map(s => [s.id, s]) || []);
      const vectorizationQueue: Array<{ selloId: string; baseUrl: string }> = [];

      for (const item of updates.items) {
        // Solo actualizar si el item tiene un ID (item específico)
        if (!item.id) {
          console.warn('Item update sin ID, saltando...');
          continue;
        }

        const selloData: any = {};
        const currentSello = sellosMap.get(item.id);
        
        if (item.stampType !== undefined) {
          selloData.tipo = mapStampTypeToDB(item.stampType);
        }
        // Se combina con lo guardado: item_config también trae datos de la tienda web y del abecedario.
        if (item.itemConfig !== undefined) {
          selloData.item_config = { ...((currentSello?.item_config as Record<string, unknown> | null) ?? {}), ...item.itemConfig };
        }
        if (item.designName !== undefined) {
          selloData.diseno = item.designName;
          if (currentSello && !disenoIgual(currentSello.diseno, item.designName)) {
            shouldNotifyPedidoActualizado = true;
          }
        }
        if (item.notes !== undefined) {
          selloData.nota = item.notes || null;
        }
        if (item.itemValue !== undefined) {
          selloData.valor = item.itemValue;
          if (currentSello && !montoIgual(currentSello.valor, item.itemValue)) {
            shouldNotifyPedidoActualizado = true;
          }
        }
        if (item.depositValueItem !== undefined) {
          selloData.senia = item.depositValueItem;
          if (currentSello && !montoIgual(currentSello.senia, item.depositValueItem)) {
            shouldNotifyPedidoActualizado = true;
          }
        }
        
        // El restante se calcula automáticamente por el trigger de la base de datos
        // No es necesario calcularlo manualmente aquí
        if (item.fabricationState !== undefined) {
          const isCurrentlyPriority = currentSello?.estado_fabricacion === 'Prioridad';
          const priorityExplicitlyChanged = item.isPriority !== undefined;

          // Regla:
          // - Si el sello está en 'Prioridad' y NO se está cambiando explícitamente isPriority,
          //   NO pisar estado_fabricacion para que la prioridad se mantenga.
          // - En cualquier otro caso, sí actualizar estado_fabricacion según fabricationState.
          if (!(isCurrentlyPriority && !priorityExplicitlyChanged)) {
            selloData.estado_fabricacion = mapFabricationStateToDB(item.fabricationState);
            if (
              selloData.estado_fabricacion === 'Rehacer' &&
              currentSello?.estado_fabricacion !== 'Rehacer' &&
              item.isPriority === undefined
            ) {
              selloData.es_prioritario = true;
            }
          }
        }
        // Manejar isPriority: guardar en la columna es_prioritario (separada del estado de fabricación)
        if (item.isPriority !== undefined) {
          selloData.es_prioritario = item.isPriority;
        }
        if (item.saleState !== undefined) {
          selloData.estado_venta = mapSaleStateToDB(item.saleState);
        }
        // Manejar eliminación de archivos: si files existe y el campo está presente (incluso si es undefined), actualizar
        if (item.files && 'baseUrl' in item.files) {
          selloData.archivo_base = item.files.baseUrl || null;
          if (item.files.baseUrl) {
            selloData.archivo_vector_preview = null;
            selloData.error_vectorizacion_mensaje = null;
            selloData.estado_vectorizacion = vectorizationStateAfterBaseUpload();
            if (isVectorAutoEnabled()) {
              vectorizationQueue.push({ selloId: item.id, baseUrl: item.files.baseUrl });
            }
          }
        }
        if (item.files && 'photoUrl' in item.files) {
          selloData.foto_sello = item.files.photoUrl || null;
          // Si se está subiendo una foto (photoUrl no es null/undefined) y el estado de venta actual es "Señado",
          // cambiar automáticamente a "Foto Enviada"
          if (
            item.files.photoUrl &&
            isVentaEquivalentToSenadoForPhoto(currentSello?.estado_venta) &&
            item.saleState === undefined
          ) {
            selloData.estado_venta = 'Foto';
          }
        }
        // El vector se persiste en archivo_vector_preview (preview PNG de EPS, o el propio SVG/PDF/AI)
        if (item.files && ('vectorUrl' in item.files || 'vectorPreviewUrl' in item.files)) {
          const storedUrl =
            item.files.vectorPreviewUrl || item.files.vectorUrl || null;
          selloData.archivo_vector_preview = storedUrl;
          selloData.estado_vectorizacion = storedUrl ? 'VECTORIZADO' : 'BASE';
        }
        if (item.requestedWidthMm !== undefined || item.requestedHeightMm !== undefined) {
          const w = item.requestedWidthMm ?? (currentSello?.ancho_real != null ? Number(currentSello.ancho_real) * 10 : null);
          const h = item.requestedHeightMm ?? (currentSello?.largo_real != null ? Number(currentSello.largo_real) * 10 : null);
          if (w && h) {
            const ordered = { widthMm: Math.max(w, h), heightMm: Math.min(w, h) };
            selloData.ancho_real = (ordered.widthMm / 10).toString();
            selloData.largo_real = (ordered.heightMm / 10).toString();
          } else {
            if (item.requestedWidthMm !== undefined) {
              selloData.ancho_real = item.requestedWidthMm ? (item.requestedWidthMm / 10).toString() : null;
            }
            if (item.requestedHeightMm !== undefined) {
              selloData.largo_real = item.requestedHeightMm ? (item.requestedHeightMm / 10).toString() : null;
            }
          }
        }
        if (item.fabricationWidthMm !== undefined || item.fabricationHeightMm !== undefined) {
          const w = item.fabricationWidthMm !== undefined ? item.fabricationWidthMm : currentSello?.ancho_fabricacion_mm;
          const h = item.fabricationHeightMm !== undefined ? item.fabricationHeightMm : currentSello?.largo_fabricacion_mm;
          if (w != null && h != null) {
            selloData.ancho_fabricacion_mm = Math.max(Number(w), Number(h));
            selloData.largo_fabricacion_mm = Math.min(Number(w), Number(h));
          } else {
            if (item.fabricationWidthMm !== undefined) {
              selloData.ancho_fabricacion_mm = item.fabricationWidthMm ?? null;
            }
            if (item.fabricationHeightMm !== undefined) {
              selloData.largo_fabricacion_mm = item.fabricationHeightMm ?? null;
            }
          }
        }

        // Actualizar fecha_limite si viene en el item (aunque normalmente viene en deadlineAt de la orden)
        // Esto permite actualizar fecha_limite por item si es necesario

        if (currentSello && Object.keys(selloData).length > 0) {
          if (selloEnCurso(currentSello.estado_fabricacion as string | null)) {
            const campos: string[] = [];
            if (selloData.tipo !== undefined && !valuesEqual(currentSello.tipo, selloData.tipo)) {
              campos.push('tipo');
            }
            if (selloData.archivo_base !== undefined && !valuesEqual(currentSello.archivo_base, selloData.archivo_base)) {
              campos.push('archivo base');
            }
            if (
              selloData.archivo_vector_preview !== undefined &&
              !valuesEqual(currentSello.archivo_vector_preview, selloData.archivo_vector_preview)
            ) {
              campos.push('vector');
            }
            const medidaChanged =
              (selloData.ancho_real !== undefined && !valuesEqual(currentSello.ancho_real, selloData.ancho_real)) ||
              (selloData.largo_real !== undefined && !valuesEqual(currentSello.largo_real, selloData.largo_real)) ||
              (selloData.ancho_fabricacion_mm !== undefined &&
                !valuesEqual(currentSello.ancho_fabricacion_mm, selloData.ancho_fabricacion_mm)) ||
              (selloData.largo_fabricacion_mm !== undefined &&
                !valuesEqual(currentSello.largo_fabricacion_mm, selloData.largo_fabricacion_mm));
            if (medidaChanged) campos.push('medida');
            if (campos.length) {
              p1Items.push({
                selloId: item.id,
                campos,
                estadoFabricacion: (currentSello.estado_fabricacion as string) || 'Sin Hacer',
              });
            }
          }
          if (selloData.es_prioritario === true && !currentSello.es_prioritario) {
            p3SelloIds.push(item.id);
          } else if (
            selloData.estado_fabricacion === 'Prioridad' &&
            currentSello.estado_fabricacion !== 'Prioridad'
          ) {
            p3SelloIds.push(item.id);
          }
          if (selloData.estado_fabricacion === 'Hecho' && currentSello.estado_fabricacion !== 'Hecho') {
            v3SelloIds.push(item.id);
          }
        }

        // Solo actualizar si hay datos para actualizar
        if (Object.keys(selloData).length > 0) {
          // Si es_prioritario está en selloData pero la columna no existe, intentar sin ella
          const hasPriorityUpdate = 'es_prioritario' in selloData;
          const selloDataWithoutPriority = { ...selloData };
          if (hasPriorityUpdate) {
            delete selloDataWithoutPriority.es_prioritario;
          }

          const { error: selloError } = await supabase
            .from('sellos')
            .update(selloData)
            .eq('id', item.id)
            .eq('orden_id', orderId); // Asegurar que el sello pertenece a la orden

          // Si el error es por columna no encontrada (es_prioritario), intentar sin ella
          if (selloError && hasPriorityUpdate && (
            selloError.message?.includes('column "es_prioritario"') ||
            selloError.message?.includes('does not exist') ||
            selloError.code === '42703' // PostgreSQL error code for undefined column
          )) {
            console.warn('Columna es_prioritario no existe aún. Ejecuta la migración migration_add_es_prioritario.sql. Continuando sin actualizar prioridad...');
            // Intentar actualizar sin es_prioritario
            const { error: retryError } = await supabase
              .from('sellos')
              .update(selloDataWithoutPriority)
              .eq('id', item.id)
              .eq('orden_id', orderId);
            
            if (retryError) {
              console.error('Error updating stamp:', retryError);
              throw retryError;
            }
          } else if (selloError) {
            console.error('Error updating stamp:', selloError);
            throw selloError;
          }
        }
      }

      for (const entry of vectorizationQueue) {
        await enqueueVectorizationSafely({
          selloId: entry.selloId,
          orderId,
          baseUrl: entry.baseUrl,
          reason: 'BASE_REPLACED',
        });
      }

      // Los valores totales (valor_total, senia_total, restante) se calculan automáticamente
      // por los triggers de la base de datos, no es necesario calcularlos manualmente aquí
      
      // Actualizar estado general de la orden sin hacer getOrderById intermedio.
      // Reutilizamos sellos ya leídos y aplicamos los cambios del patch en memoria.
      // Ítems regalo acompañan la venta de los cobrados; el sync de estado_orden
      // se calcula solo sobre ítems no regalo (BR-PED-003 / plan §5.2).
      if (allSellos && allSellos.length > 0) {
        const saleStateBySello = new Map<string, string | null>(
          allSellos.map((s) => [s.id, s.estado_venta ?? null]),
        );
        const isGiftBySello = new Map<string, boolean>(
          allSellos.map((s) => [s.id, (s as { es_regalo?: boolean | null }).es_regalo === true]),
        );

        for (const item of updates.items) {
          if (!item.id) continue;
          if (item.saleState !== undefined) {
            saleStateBySello.set(item.id, mapSaleStateToDB(item.saleState));
          } else if (item.files?.photoUrl) {
            const current = saleStateBySello.get(item.id);
            if (isVentaEquivalentToSenadoForPhoto(current)) {
              saleStateBySello.set(item.id, 'Foto');
            }
          }
        }

        // Si se actualizó la venta de ítems cobrados, los regalos de la misma orden
        // toman el mismo estado (salvo órdenes Regalo/Prueba que no usan este circuito).
        const paidSaleStates = [...saleStateBySello.entries()]
          .filter(([id]) => !isGiftBySello.get(id))
          .map(([, st]) => st)
          .filter(Boolean);
        const uniquePaid = [...new Set(paidSaleStates)];
        if (uniquePaid.length === 1 && uniquePaid[0]) {
          for (const [id, isGift] of isGiftBySello) {
            if (isGift) saleStateBySello.set(id, uniquePaid[0]);
          }
          // Persistir venta de regalos si cambió
          const giftIdsToSync = [...isGiftBySello.entries()]
            .filter(([id, isGift]) => isGift && saleStateBySello.get(id) !== allSellos.find((s) => s.id === id)?.estado_venta)
            .map(([id]) => id);
          if (giftIdsToSync.length) {
            await supabase
              .from('sellos')
              .update({ estado_venta: uniquePaid[0] })
              .in('id', giftIdsToSync);
          }

          const { error: ordenUpdateError } = await supabase
            .from('ordenes')
            .update({ estado_orden: uniquePaid[0] })
            .eq('id', orderId);

          if (ordenUpdateError) {
            console.error('Error updating order state:', ordenUpdateError);
            throw ordenUpdateError;
          }
        } else if (paidSaleStates.length === 0) {
          // Orden solo de regalos (o sin ítems cobrados): no forzar sync desde regalos
        }
      }
    }

    // Pool Andreani: liberar al salir de Andreani (la asignación ocurre al enviar la foto)
    if (previousCarrier !== undefined && nextCarrier !== undefined) {
      const wasAndreani = previousCarrier === 'ANDREANI';
      const isAndreani = nextCarrier === 'ANDREANI';
      if (wasAndreani && !isAndreani) {
        try {
          await liberarLinkAndreani(orderId, false);
        } catch (linkError) {
          console.warn('Error liberando link Andreani:', linkError);
        }
      }
    }

    // Obtener la orden actualizada
    const finalOrder = await getOrderById(orderId);
    if (!finalOrder) {
      throw new Error('No se pudo obtener la orden actualizada');
    }

    const clienteNombre = `${finalOrder.customer.firstName} ${finalOrder.customer.lastName}`.trim();
    const disenoDe = (selloId: string) => {
      const found = finalOrder.items.find((i) => i.id === selloId);
      return found ? getOrderItemDisplayName(found) : 'Sello';
    };
    if (p1Items.length) {
      notifySelloModificado({
        ordenId: orderId,
        clienteNombre,
        items: p1Items.map((row) => ({ ...row, diseno: disenoDe(row.selloId) })),
      });
    }
    for (const selloId of p3SelloIds) {
      notifyPrioridad({
        ordenId: orderId,
        clienteNombre,
        diseno: disenoDe(selloId),
        selloId,
      });
    }
    if (v3SelloIds.length && finalOrder.orderType !== 'PRUEBA') {
      notifySellosHechos({
        count: v3SelloIds.length,
        ordenId: orderId,
        selloId: v3SelloIds.length === 1 ? v3SelloIds[0] : undefined,
        clienteNombre,
        diseno: v3SelloIds.length === 1 ? disenoDe(v3SelloIds[0]) : undefined,
      });
    }

    if (shouldNotifyPedidoActualizado) {
      requestNotifyOrderUpdated(finalOrder);
    }

    return finalOrder;
  } catch (error) {
    console.error('Error updating order:', error);
    throw error;
  }
};

// Eliminar orden (cascada elimina sellos)
export const deleteOrder = async (orderId: string): Promise<void> => {
  try {
    // Devolver el link al pool antes del DELETE (el FK solo hace orden_id = null
    // y dejaría el link huérfano en estado "asignado").
    try {
      await liberarLinkAndreani(orderId, false);
    } catch (linkError) {
      console.warn('No se pudo liberar link Andreani al eliminar pedido:', linkError);
    }

    const { error } = await supabase
      .from('ordenes')
      .delete()
      .eq('id', orderId);

    if (error) throw error;
  } catch (error) {
    console.error('Error deleting order:', error);
    throw error;
  }
};

// Agregar sello a una orden existente
export const addStampToOrder = async (
  orderId: string,
  item: Partial<OrderItem>,
  files?: { base?: File; vector?: File; photo?: File },
  _options?: AddStampOptions,
): Promise<OrderItem> => {
  try {
    const orden = await getOrderById(orderId);
    if (!orden) throw new Error('Order not found');

    const orderType = orden.orderType ?? 'VENTA';
    const isGift =
      orderType === 'REGALO' || item.isGift === true;
    const forceZero = orderType === 'PRUEBA' || orderType === 'REGALO' || isGift;

    const itemForMap: OrderItem = {
      ...(item as OrderItem),
      isGift,
      itemValue: forceZero ? 0 : item.itemValue,
      depositValueItem: forceZero ? 0 : item.depositValueItem,
      saleState:
        orderType === 'REGALO'
          ? 'TRANSFERIDO'
          : isGift && orden.saleStateOrder
            ? orden.saleStateOrder
            : item.saleState || 'SEÑADO',
    };

    const selloData = mapOrderItemToSello(itemForMap, orderId, {
      id: orden.customer.id,
      nombre: orden.customer.firstName,
      apellido: orden.customer.lastName,
      telefono: orden.customer.phoneE164,
      mail: orden.customer.email || null,
      dni: orden.customer.dni || null,
      medio_contacto: null,
      created_at: null,
      updated_at: null,
    });

    const { data: sello, error } = await supabase
      .from('sellos')
      .insert(selloData)
      .select()
      .single();

    if (error) throw error;

    // Subir archivos si existen
    const fileUrls: { baseUrl?: string; vectorUrl?: string; vectorPreviewUrl?: string; photoUrl?: string } = {};
    
    if (files?.base) {
      try {
        const filePath = generateFilePath(orderId, 'base', files.base.name, sello.id);
        fileUrls.baseUrl = await uploadFile('base', files.base, filePath);
      } catch (error) {
        console.error('Error uploading base file:', error);
      }
    }
    
    if (files?.vector) {
      try {
        const filePath = generateFilePath(orderId, 'vector', files.vector.name, sello.id);
        const isEps = files.vector.name.toLowerCase().endsWith('.eps');
        
        if (isEps) {
          const result = await uploadVectorFileWithPreview('vector', files.vector, filePath);
          fileUrls.vectorUrl = result.originalUrl;
          fileUrls.vectorPreviewUrl = result.previewUrl;
        } else {
          // SVG/PDF/AI: la URL del archivo se guarda en archivo_vector_preview
          fileUrls.vectorUrl = await uploadFile('vector', files.vector, filePath);
          fileUrls.vectorPreviewUrl = fileUrls.vectorUrl;
        }
      } catch (error) {
        console.error('Error uploading vector file:', error);
      }
    }
    
    if (files?.photo) {
      try {
        const filePath = generateFilePath(orderId, 'foto', files.photo.name, sello.id);
        fileUrls.photoUrl = await uploadFile('foto', files.photo, filePath);
      } catch (error) {
        console.error('Error uploading photo file:', error);
      }
    }

    // Actualizar el sello con las URLs de los archivos si se subieron
    if (Object.keys(fileUrls).length > 0) {
      const updateData: any = {};
      if (fileUrls.baseUrl) updateData.archivo_base = fileUrls.baseUrl;
      if (fileUrls.photoUrl) updateData.foto_sello = fileUrls.photoUrl;
      if (fileUrls.vectorPreviewUrl || fileUrls.vectorUrl) {
        updateData.archivo_vector_preview = fileUrls.vectorPreviewUrl || fileUrls.vectorUrl;
      }
      
      // Si se subió un vector, setear estado_vectorizacion = 'VECTORIZADO'
      if (fileUrls.vectorUrl || fileUrls.vectorPreviewUrl) {
        updateData.estado_vectorizacion = 'VECTORIZADO';
      } else {
        updateData.estado_vectorizacion = fileUrls.baseUrl
          ? vectorizationStateAfterBaseUpload()
          : 'BASE';
      }

      await supabase
        .from('sellos')
        .update(updateData)
        .eq('id', sello.id);

      if (fileUrls.baseUrl && !fileUrls.vectorUrl && !fileUrls.vectorPreviewUrl) {
        await enqueueVectorizationSafely({
          selloId: sello.id,
          orderId,
          baseUrl: fileUrls.baseUrl,
          reason: 'BASE_UPLOADED',
        });
      }
    }

    const mapped = mapSelloToOrderItem(sello, {
      id: orden.customer.id,
      nombre: orden.customer.firstName,
      apellido: orden.customer.lastName,
      telefono: orden.customer.phoneE164,
      mail: orden.customer.email || null,
      dni: orden.customer.dni || null,
      medio_contacto: null,
      created_at: null,
      updated_at: null,
    });

    const yaPagado =
      orden.saleStateOrder === 'TRANSFERIDO' ||
      orden.items.some((i) => i.saleState === 'TRANSFERIDO');
    const yaFoto =
      orden.saleStateOrder === 'FOTO_ENVIADA' ||
      orden.items.some((i) => i.saleState === 'FOTO_ENVIADA');
    // Notificación v1: no emitir para Prueba
    if ((yaPagado || yaFoto) && orderType !== 'PRUEBA') {
      notifyItemAgregadoPedidoPagado({
        ordenId: orderId,
        clienteNombre: `${orden.customer.firstName} ${orden.customer.lastName}`.trim(),
        itemNombre: getOrderItemDisplayName(mapped),
        estado: yaPagado ? 'pagado' : 'con foto enviada',
      });
    }

    return mapped;
  } catch (error) {
    console.error('Error adding stamp to order:', error);
    throw error;
  }
};

// Crear tarea
export const createTask = async (orderId: string, title: string, description?: string, dueDate?: Date, contexto: 'PEDIDOS' | 'PRODUCCION' = 'PEDIDOS'): Promise<Task> => {
  try {
    const { data: tarea, error } = await supabase
      .from('tareas')
      .insert({
        orden_id: orderId,
        titulo: title,
        descripcion: description || null,
        fecha_limite: dueDate ? dueDate.toISOString().split('T')[0] : null,
        estado: 'PENDING',
        contexto: contexto,
      })
      .select()
      .single();

    if (error) throw error;

    return {
      id: tarea.id,
      orderId: tarea.orden_id,
      title: tarea.titulo,
      description: tarea.descripcion || undefined,
      status: tarea.estado as 'PENDING' | 'IN_PROGRESS' | 'COMPLETED',
      createdAt: tarea.created_at,
      completedAt: tarea.completada_at || undefined,
      dueDate: tarea.fecha_limite ? `${tarea.fecha_limite}T00:00:00Z` : undefined,
    };
  } catch (error) {
    console.error('Error creating task:', error);
    throw error;
  }
};

// Actualizar tarea
export const updateTask = async (taskId: string, updates: Partial<Task>): Promise<Task> => {
  try {
    const updateData: any = {};
    
    if (updates.title !== undefined) updateData.titulo = updates.title;
    if (updates.description !== undefined) updateData.descripcion = updates.description || null;
    if (updates.status !== undefined) {
      updateData.estado = updates.status;
      if (updates.status === 'COMPLETED' && !updates.completedAt) {
        updateData.completada_at = new Date().toISOString();
      } else if (updates.status !== 'COMPLETED') {
        updateData.completada_at = null;
      }
    }
    if (updates.dueDate !== undefined) {
      updateData.fecha_limite = updates.dueDate ? updates.dueDate.split('T')[0] : null;
    }
    if (updates.completedAt !== undefined) {
      updateData.completada_at = updates.completedAt || null;
    }

    const { data: tarea, error } = await supabase
      .from('tareas')
      .update(updateData)
      .eq('id', taskId)
      .select()
      .single();

    if (error) throw error;

    return {
      id: tarea.id,
      orderId: tarea.orden_id,
      title: tarea.titulo,
      description: tarea.descripcion || undefined,
      status: tarea.estado as 'PENDING' | 'IN_PROGRESS' | 'COMPLETED',
      createdAt: tarea.created_at,
      completedAt: tarea.completada_at || undefined,
      dueDate: tarea.fecha_limite ? `${tarea.fecha_limite}T00:00:00Z` : undefined,
    };
  } catch (error) {
    console.error('Error updating task:', error);
    throw error;
  }
};

// Eliminar tarea
export const deleteTask = async (taskId: string): Promise<void> => {
  try {
    const { error } = await supabase
      .from('tareas')
      .delete()
      .eq('id', taskId);

    if (error) throw error;
  } catch (error) {
    console.error('Error deleting task:', error);
    throw error;
  }
};

//
export const deleteStamp = async (stampId: string): Promise<void> => {
  try {
    // Liberar del programa antes del DELETE (el trigger marca dirty, pero
    // releaseStamp restaura estado previo de forma explícita).
    try {
      const { releaseStampFromAnyProgram } = await import('./programs.service');
      await releaseStampFromAnyProgram(stampId);
    } catch (e) {
      console.warn('No se pudo liberar sello del programa antes de eliminar:', e);
    }

    const { error } = await supabase
      .from('sellos')
      .delete()
      .eq('id', stampId);

    if (error) throw error;
  } catch (error) {
    console.error('Error deleting stamp:', error);
    throw error;
  }
};

// Obtener costo de envío según empresa y tipo de servicio
export const getShippingCost = async (
  carrier: ShippingCarrier | null | undefined,
  service: ShippingServiceDest | null | undefined
): Promise<number> => {
  // Si no hay empresa seleccionada, es retiro/otro/DHL, o no hay servicio, retornar 0
  if (!carrier || carrier === 'OTRO' || carrier === 'RETIRO_EN_PERSONA' || carrier === 'DHL' || !service) {
    return 0;
  }

  try {
    // Mapear el carrier del frontend al formato de la base de datos
    const empresaMap: Record<ShippingCarrier, string> = {
      'ANDREANI': 'Andreani',
      'CORREO_ARGENTINO': 'Correo Argentino',
      'VIA_CARGO': 'Via Cargo',
      'OTRO': 'Retiro',
      'RETIRO_EN_PERSONA': 'Retiro en Persona',
      'DHL': 'DHL',
    };

    // Mapear el service del frontend al formato de la base de datos
    const servicioMap: Record<ShippingServiceDest, string> = {
      'DOMICILIO': 'Domicilio',
      'SUCURSAL': 'Sucursal',
    };

    const empresa = empresaMap[carrier];
    const servicio = servicioMap[service];

    if (!empresa || !servicio) {
      return 0;
    }

    const { data, error } = await supabase
      .from('costos_de_envio')
      .select('costo')
      .eq('empresa', empresa)
      .eq('servicio', servicio)
      .eq('activo', true)
      .order('activo_desde', { ascending: false })
      .limit(1)
      .single();

    if (error) {
      console.warn('Error fetching shipping cost:', error);
      return 0;
    }

    return data?.costo ? Number(data.costo) : 0;
  } catch (error) {
    console.error('Error getting shipping cost:', error);
    return 0;
  }
};

// Obtener sellos disponibles para asignar fotos
// Criterios: estado_fabricacion = 'Hecho', foto_sello IS NULL, estado_venta = 'Señado'
export interface AvailableStampForPhoto {
  id: string;
  designName: string;
  orderId: string;
  orderDate: string;
  customerName: string;
}

export const getAvailableStampsForPhoto = async (): Promise<AvailableStampForPhoto[]> => {
  try {
    const stampSelect = 'id, diseno, orden_id, item_type, item_config';

    // Obtener sellos con estado_fabricacion = 'Hecho', estado_venta = 'Señado' (o NULL, que se mapea a 'Señado') y sin foto_sello
    // Primero los que tienen estado_venta = 'Señado' explícitamente
    const { data: sellosSeñado, error: sellosSeñadoError } = await supabase
      .from('sellos')
      .select(stampSelect)
      .eq('estado_fabricacion', 'Hecho')
      .eq('estado_venta', 'Señado')
      .is('foto_sello', null);
    
    // Los que tienen estado_venta = 'Señado' y foto_sello vacío
    const { data: sellosSeñadoVacio, error: sellosSeñadoVacioError } = await supabase
      .from('sellos')
      .select(stampSelect)
      .eq('estado_fabricacion', 'Hecho')
      .eq('estado_venta', 'Señado')
      .eq('foto_sello', '');
    
    // Los que tienen estado_venta IS NULL (que se mapean a 'Señado' por defecto)
    const { data: sellosNull, error: sellosNullError } = await supabase
      .from('sellos')
      .select(stampSelect)
      .eq('estado_fabricacion', 'Hecho')
      .is('estado_venta', null)
      .is('foto_sello', null);
    
    // Los que tienen estado_venta IS NULL y foto_sello vacío
    const { data: sellosNullVacio, error: sellosNullVacioError } = await supabase
      .from('sellos')
      .select(stampSelect)
      .eq('estado_fabricacion', 'Hecho')
      .is('estado_venta', null)
      .eq('foto_sello', '');
    
    // Combinar todos los resultados y eliminar duplicados
    const allSellos = [
      ...(sellosSeñado || []),
      ...(sellosSeñadoVacio || []),
      ...(sellosNull || []),
      ...(sellosNullVacio || [])
    ];
    
    const uniqueSellos = Array.from(
      new Map(allSellos.map((s: any) => [s.id, s])).values()
    );
    
    if (sellosSeñadoError || sellosSeñadoVacioError || sellosNullError || sellosNullVacioError) {
      throw sellosSeñadoError || sellosSeñadoVacioError || sellosNullError || sellosNullVacioError;
    }
    
    if (uniqueSellos.length === 0) return [];

    // Obtener los IDs de las órdenes únicas
    const ordenIds = [...new Set(uniqueSellos.map((s: any) => s.orden_id))];

    // Obtener las órdenes con sus clientes
    const { data: ordenes, error: ordenesError } = await supabase
      .from('ordenes')
      .select('id, fecha, cliente_id, tipo_pedido, clientes(id, nombre, apellido)')
      .in('id', ordenIds);

    if (ordenesError) throw ordenesError;

    // Crear un mapa de orden_id -> orden para acceso rápido
    const ordenesMap = new Map((ordenes || []).map((o: any) => [o.id, o]));

    // Combinar los datos. Las pruebas internas no llevan foto al cliente:
    // no se ofrecen para asignar.
    return uniqueSellos
      .filter((sello: any) => ordenesMap.get(sello.orden_id)?.tipo_pedido !== ORDER_TYPE_DB.PRUEBA)
      .map((sello: any) => {
      const orden = ordenesMap.get(sello.orden_id);
      const cliente = orden?.clientes;

      return {
        id: sello.id,
        designName: getOrderItemDisplayName({
          designName: sello.diseno || undefined,
          itemType: sello.item_type || 'SELLO',
          itemConfig: sello.item_config || undefined,
        }),
        orderId: sello.orden_id,
        orderDate: orden?.fecha || new Date().toISOString(),
        customerName: cliente 
          ? `${cliente.nombre || ''} ${cliente.apellido || ''}`.trim() || 'Sin nombre'
          : 'Sin nombre',
      };
    });
  } catch (error) {
    console.error('Error getting available stamps for photo:', error);
    throw error;
  }
};

// Asignar una foto a un sello
export const assignPhotoToStamp = async (stampId: string, photoFile: File): Promise<void> => {
  try {
    // Obtener información del sello para generar el path y verificar el estado de venta
    const { data: sello, error: selloError } = await supabase
      .from('sellos')
      .select('orden_id, estado_venta')
      .eq('id', stampId)
      .single();

    if (selloError) throw selloError;
    if (!sello) throw new Error('Sello no encontrado');

    // Generar el path para la foto
    const filePath = generateFilePath(sello.orden_id, 'foto', photoFile.name, stampId);
    
    // Subir la foto
    const photoUrl = await uploadFile('foto', photoFile, filePath);

    // Preparar los datos de actualización
    const updateData: { foto_sello: string; estado_venta?: string } = { foto_sello: photoUrl };
    
    // Si el estado equivale a Señado (incl. NULL en BD), pasar a Foto (Foto enviada en UI)
    if (isVentaEquivalentToSenadoForPhoto(sello.estado_venta)) {
      updateData.estado_venta = 'Foto';
    }

    // Actualizar el sello con la URL de la foto y el estado de venta si corresponde
    const { error: updateError } = await supabase
      .from('sellos')
      .update(updateData)
      .eq('id', stampId);

    if (updateError) throw updateError;

    // Si había una foto pendiente asignada a este sello, marcarla como asignada
    await supabase
      .from('fotos_pendientes')
      .update({ asignada: true, sello_id: stampId, updated_at: new Date().toISOString() })
      .eq('sello_id', stampId)
      .eq('asignada', false);
  } catch (error) {
    console.error('Error assigning photo to stamp:', error);
    throw error;
  }
};

// Guardar una foto pendiente de asignación
export interface PendingPhoto {
  id: string;
  url: string;
  nombreArchivo: string;
  fechaSubida: string;
  selloId?: string;
}

export const updatePendingPhotoStamp = async (
  pendingPhotoId: string,
  selloId: string | null,
): Promise<void> => {
  const { error } = await supabase
    .from('fotos_pendientes')
    .update({
      sello_id: selloId,
      updated_at: new Date().toISOString(),
    })
    .eq('id', pendingPhotoId)
    .eq('asignada', false);
  if (error) throw error;
};

export const savePendingPhoto = async (photoFile: File, selloId?: string): Promise<PendingPhoto> => {
  try {
    // Subir la foto a storage en una carpeta temporal
    const tempPath = `pendientes/${Date.now()}_${photoFile.name}`;
    const photoUrl = await uploadFile('foto', photoFile, tempPath);

    // Guardar en la tabla de fotos pendientes
    const { data, error } = await supabase
      .from('fotos_pendientes')
      .insert({
        url: photoUrl,
        nombre_archivo: photoFile.name,
        sello_id: selloId || null,
        asignada: false,
      })
      .select()
      .single();

    if (error) throw error;

    return {
      id: data.id,
      url: data.url,
      nombreArchivo: data.nombre_archivo,
      fechaSubida: data.fecha_subida,
      selloId: data.sello_id || undefined,
    };
  } catch (error) {
    console.error('Error saving pending photo:', error);
    throw error;
  }
};

// Obtener todas las fotos pendientes
export const getPendingPhotos = async (): Promise<PendingPhoto[]> => {
  try {
    const { data, error } = await supabase
      .from('fotos_pendientes')
      .select('*')
      .eq('asignada', false)
      .order('fecha_subida', { ascending: false });

    if (error) throw error;

    return (data || []).map((foto: any) => ({
      id: foto.id,
      url: foto.url,
      nombreArchivo: foto.nombre_archivo,
      fechaSubida: foto.fecha_subida,
      selloId: foto.sello_id || undefined,
    }));
  } catch (error) {
    console.error('Error getting pending photos:', error);
    throw error;
  }
};

// Asignar una foto pendiente a un sello
export const assignPendingPhotoToStamp = async (pendingPhotoId: string, stampId: string): Promise<void> => {
  try {
    // Obtener la foto pendiente
    const { data: pendingPhoto, error: getError } = await supabase
      .from('fotos_pendientes')
      .select('url, nombre_archivo')
      .eq('id', pendingPhotoId)
      .eq('asignada', false)
      .single();

    if (getError) throw getError;
    if (!pendingPhoto) throw new Error('Foto pendiente no encontrada');

    // Obtener información del sello para generar el path final y verificar el estado de venta
    const { data: sello, error: selloError } = await supabase
      .from('sellos')
      .select('orden_id, estado_venta')
      .eq('id', stampId)
      .single();

    if (selloError) throw selloError;
    if (!sello) throw new Error('Sello no encontrado');

    // Generar el path final para la foto
    const finalPath = generateFilePath(sello.orden_id, 'foto', pendingPhoto.nombre_archivo, stampId);
    
    // Copiar la foto del path temporal al path final
    // Primero necesitamos descargar la foto y subirla al nuevo path
    const response = await fetch(pendingPhoto.url);
    const blob = await response.blob();
    const file = new File([blob], pendingPhoto.nombre_archivo, { type: blob.type });
    
    const finalUrl = await uploadFile('foto', file, finalPath);

    // Preparar los datos de actualización
    const updateData: { foto_sello: string; estado_venta?: string } = { foto_sello: finalUrl };
    
    // Si el estado equivale a Señado (incl. NULL en BD), pasar a Foto
    if (isVentaEquivalentToSenadoForPhoto(sello.estado_venta)) {
      updateData.estado_venta = 'Foto';
    }

    // Actualizar el sello con la URL final y el estado de venta si corresponde
    const { error: updateError } = await supabase
      .from('sellos')
      .update(updateData)
      .eq('id', stampId);

    if (updateError) throw updateError;

    // Marcar la foto pendiente como asignada
    const { error: markError } = await supabase
      .from('fotos_pendientes')
      .update({ 
        asignada: true, 
        sello_id: stampId,
        updated_at: new Date().toISOString()
      })
      .eq('id', pendingPhotoId);

    if (markError) throw markError;
  } catch (error) {
    console.error('Error assigning pending photo to stamp:', error);
    throw error;
  }
};

// Eliminar una foto pendiente
export const deletePendingPhoto = async (pendingPhotoId: string): Promise<void> => {
  try {
    // Obtener la URL de la foto para eliminarla de storage
    const { data: pendingPhoto, error: getError } = await supabase
      .from('fotos_pendientes')
      .select('url')
      .eq('id', pendingPhotoId)
      .single();

    if (getError) throw getError;

    // Extraer el path de la URL
    const urlParts = pendingPhoto.url.split('/');
    const pathIndex = urlParts.findIndex((part: string) => part === 'foto');
    const path = urlParts.slice(pathIndex + 1).join('/');

    // Eliminar de storage
    await supabase.storage
      .from('foto')
      .remove([path])
      .catch(() => {
        // Ignorar errores si el archivo no existe
      });

    // Eliminar de la tabla
    const { error } = await supabase
      .from('fotos_pendientes')
      .delete()
      .eq('id', pendingPhotoId);

    if (error) throw error;
  } catch (error) {
    console.error('Error deleting pending photo:', error);
    throw error;
  }
};

