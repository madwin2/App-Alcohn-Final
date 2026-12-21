import { Order, OrderItem, Customer, FabricationState, SaleState, ShippingState, ShippingCarrier, ShippingServiceDest, ShippingOriginMethod, StampType, ProgressStep, Task, ItemType } from '../types/index';
import { paisDesdeNotasWeb } from '@/lib/internacional';
import { Database } from './types';
import { todayArgentinaDateKey } from '../utils/argentinaDate';
import { vectorUrlFromPreview } from '../utils/vectorUrlFromPreview';
import { baseFileUtil } from '@/lib/vectorizacion/baseFile';
import { ordenMedidaLargoCortoMm } from '@/lib/utils/medidaOrientacion';

type ClienteRow = Database['public']['Tables']['clientes']['Row'];
type OrdenRow = Database['public']['Tables']['ordenes']['Row'];
type SelloRow = Database['public']['Tables']['sellos']['Row'];

// Mapeo de estados de fabricación
const mapFabricationState = (estado: string | null): FabricationState => {
  const mapping: Record<string, FabricationState> = {
    'Sin Hacer': 'SIN_HACER',
    'Haciendo': 'HACIENDO',
    'Verificar': 'VERIFICAR',
    'Hecho': 'HECHO',
    'Rehacer': 'REHACER',
    'Retocar': 'RETOCAR',
    'Programado': 'PROGRAMADO',
    'Prioridad': 'SIN_HACER', // Mapear Prioridad a SIN_HACER por ahora
  };
  return estado ? (mapping[estado] || 'SIN_HACER') : 'SIN_HACER';
};

export const mapFabricationStateToDB = (estado: FabricationState): string => {
  const mapping: Record<FabricationState, string> = {
    'SIN_HACER': 'Sin Hacer',
    'HACIENDO': 'Haciendo',
    'VERIFICAR': 'Verificar',
    'HECHO': 'Hecho',
    'REHACER': 'Rehacer',
    'RETOCAR': 'Retocar',
    'PROGRAMADO': 'Programado',
  };
  return mapping[estado];
};

// Mapeo de estados de venta
const mapSaleState = (estado: string | null): SaleState => {
  const mapping: Record<string, SaleState> = {
    'Señado': 'SEÑADO',
    'Foto': 'FOTO_ENVIADA',
    'Transferido': 'TRANSFERIDO',
    'Deudor': 'DEUDOR',
  };
  return estado ? (mapping[estado] || 'SEÑADO') : 'SEÑADO';
};

export const mapSaleStateToDB = (estado: SaleState): string => {
  const mapping: Record<SaleState, string> = {
    'SEÑADO': 'Señado',
    'FOTO_ENVIADA': 'Foto',
    'TRANSFERIDO': 'Transferido',
    'DEUDOR': 'Deudor', // Mapear DEUDOR a Deudor en la BD
  };
  return mapping[estado];
};

// Mapeo de estados de envío
const mapShippingState = (estado: string | null): ShippingState => {
  const mapping: Record<string, ShippingState> = {
    'Sin envio': 'SIN_ENVIO',
    'Hacer Etiqueta': 'HACER_ETIQUETA',
    'Error de Etiqueta': 'ERROR_ETIQUETA',
    'Etiqueta Lista': 'ETIQUETA_LISTA',
    'Despachado': 'DESPACHADO',
    'Seguimiento Enviado': 'SEGUIMIENTO_ENVIADO',
  };
  return estado ? (mapping[estado] || 'SIN_ENVIO') : 'SIN_ENVIO';
};

export const mapShippingStateToDB = (estado: ShippingState): string => {
  const mapping: Record<ShippingState, string> = {
    'SIN_ENVIO': 'Sin envio',
    'HACER_ETIQUETA': 'Hacer Etiqueta',
    'ERROR_ETIQUETA': 'Error de Etiqueta',
    'ETIQUETA_LISTA': 'Etiqueta Lista',
    'DESPACHADO': 'Despachado',
    'SEGUIMIENTO_ENVIADO': 'Seguimiento Enviado',
  };
  return mapping[estado];
};

// Mapeo de transportistas
export const mapShippingCarrier = (empresa: string | null): ShippingCarrier | null => {
  if (!empresa) return null;
  const mapping: Record<string, ShippingCarrier> = {
    'Andreani': 'ANDREANI',
    'Correo Argentino': 'CORREO_ARGENTINO',
    'Via Cargo': 'VIA_CARGO',
    'Retiro': 'OTRO',
    'Retiro en Persona': 'RETIRO_EN_PERSONA',
    'DHL': 'DHL',
  };
  return mapping[empresa] || 'OTRO';
};

export const mapShippingCarrierToDB = (carrier: ShippingCarrier): string => {
  const mapping: Record<ShippingCarrier, string> = {
    'ANDREANI': 'Andreani',
    'CORREO_ARGENTINO': 'Correo Argentino',
    'VIA_CARGO': 'Via Cargo',
    'OTRO': 'Retiro',
    'RETIRO_EN_PERSONA': 'Retiro en Persona',
    'DHL': 'DHL',
  };
  return mapping[carrier];
};

// Mapeo de tipo de servicio
const mapShippingService = (tipo: string | null): ShippingServiceDest => {
  const mapping: Record<string, ShippingServiceDest> = {
    'Domicilio': 'DOMICILIO',
    'Sucursal': 'SUCURSAL',
  };
  return tipo ? (mapping[tipo] || 'DOMICILIO') : 'DOMICILIO';
};

export const mapShippingServiceToDB = (service: ShippingServiceDest): string => {
  const mapping: Record<ShippingServiceDest, string> = {
    'DOMICILIO': 'Domicilio',
    'SUCURSAL': 'Sucursal',
  };
  return mapping[service];
};

// Mapeo de tipo de sello
const mapStampType = (tipo: string | null): StampType => {
  const mapping: Record<string, StampType> = {
    'Clasico': 'CLASICO',
    '3mm': '3MM',
    'Lacre': 'LACRE',
    'Alimento': 'ALIMENTO',
    'ABC': 'ABC',
    'Personalizado': 'PERSONALIZADO',
  };
  return tipo ? (mapping[tipo] || 'CLASICO') : 'CLASICO';
};

const mapItemType = (itemType: string | null): ItemType => {
  const mapping: Record<string, ItemType> = {
    'SELLO': 'SELLO',
    'ABECEDARIO': 'ABECEDARIO',
    'SOLDADOR': 'SOLDADOR',
    'MANGO_GOLPE': 'MANGO_GOLPE',
    'BASE_REMACHADORA': 'BASE_REMACHADORA',
  };
  return itemType ? (mapping[itemType] || 'SELLO') : 'SELLO';
};

export const mapStampTypeToDB = (tipo: StampType): string => {
  const mapping: Record<StampType, string> = {
    'CLASICO': 'Clasico',
    '3MM': '3mm',
    'LACRE': 'Lacre',
    'ALIMENTO': 'Alimento',
    'ABC': 'ABC',
    'PERSONALIZADO': 'Personalizado',
  };
  return mapping[tipo];
};

// Mapeo de canal de contacto
const mapContactChannel = (medio: string | null): 'WHATSAPP' | 'INSTAGRAM' | 'FACEBOOK' | 'MAIL' | 'WEB' | 'OTRO' => {
  const mapping: Record<string, 'WHATSAPP' | 'INSTAGRAM' | 'FACEBOOK' | 'MAIL' | 'WEB' | 'OTRO'> = {
    'Whatsapp': 'WHATSAPP',
    'Instagram': 'INSTAGRAM',
    'Facebook': 'FACEBOOK',
    'Mail': 'MAIL',
    'Web': 'WEB',
  };
  return medio ? (mapping[medio] || 'OTRO') : 'OTRO';
};

const mapContactChannelToDB = (channel: 'WHATSAPP' | 'INSTAGRAM' | 'FACEBOOK' | 'MAIL' | 'WEB' | 'OTRO'): string => {
  const mapping: Record<string, string> = {
    'WHATSAPP': 'Whatsapp',
    'INSTAGRAM': 'Instagram',
    'FACEBOOK': 'Facebook',
    'MAIL': 'Mail',
    'WEB': 'Web',
    'OTRO': 'Whatsapp', // Default
  };
  return mapping[channel] || 'Whatsapp';
};

// Mapeo de ProgressStep desde estado_orden
const mapProgressStep = (estadoOrden: string | null, estadoEnvio: string | null): ProgressStep | undefined => {
  if (estadoEnvio === 'Seguimiento Enviado') return 'SEGUIMIENTO_ENVIADO';
  if (estadoEnvio === 'Despachado') return 'DESPACHADO';
  if (estadoEnvio === 'Etiqueta Lista') return 'ETIQUETA_LISTA';
  if (estadoEnvio === 'Error de Etiqueta') return 'ERROR_ETIQUETA';
  if (estadoEnvio === 'Hacer Etiqueta') return 'HACER_ETIQUETA';
  if (estadoOrden === 'Transferido') return 'TRANSFERIDO';
  if (estadoOrden === 'Foto') return 'FOTO';
  if (estadoOrden === 'Hecho') return 'HECHO';
  return undefined;
};

// Mapear Cliente a Customer
export const mapClienteToCustomer = (cliente: ClienteRow): Customer => ({
  id: cliente.id,
  firstName: cliente.nombre,
  lastName: cliente.apellido,
  phoneE164: cliente.telefono,
  email: cliente.mail || undefined,
  dni: cliente.dni || undefined,
  isInternal: (cliente as { es_interno?: boolean | null }).es_interno === true,
});

// Mapear Sello a OrderItem
export const mapSelloToOrderItem = (sello: SelloRow, cliente: ClienteRow): OrderItem => {
  // Calcular medidas desde largo_real y ancho_real, o usar valores por defecto.
  // Convención Alcohn: siempre lado largo × lado corto (independiente de la orientación del archivo).
  const rawW = sello.ancho_real ? Number(sello.ancho_real) * 10 : 50; // cm → mm
  const rawH = sello.largo_real ? Number(sello.largo_real) * 10 : 30;
  const requested = ordenMedidaLargoCortoMm(rawW, rawH);
  const fabRawW = sello.ancho_fabricacion_mm != null ? Number(sello.ancho_fabricacion_mm) : null;
  const fabRawH = sello.largo_fabricacion_mm != null ? Number(sello.largo_fabricacion_mm) : null;
  const fabrication =
    fabRawW != null && fabRawH != null ? ordenMedidaLargoCortoMm(fabRawW, fabRawH) : null;

  return {
    id: sello.id,
    orderId: sello.orden_id,
    designName: sello.diseno || 'Sin diseño',
    requestedWidthMm: requested.widthMm,
    requestedHeightMm: requested.heightMm,
    fabricationWidthMm: fabrication?.widthMm ?? null,
    fabricationHeightMm: fabrication?.heightMm ?? null,
    itemType: mapItemType((sello as any).item_type),
    stampType: mapStampType(sello.tipo),
    itemConfig: ((sello as any).item_config as Record<string, any> | null) || undefined,
    isGift: (sello as { es_regalo?: boolean | null }).es_regalo === true,
    itemValue: sello.valor ? Number(sello.valor) : 0,
    fabricationCostItem: (sello as any).costo_fabricacion != null ? Number((sello as any).costo_fabricacion) : null,
    fabricationMarginItem: (sello as any).margen_fabricacion != null ? Number((sello as any).margen_fabricacion) : null,
    fabricationState: mapFabricationState(sello.estado_fabricacion),
    // Leer prioridad desde la columna es_prioritario (independiente del estado de fabricación)
    isPriority: (sello as any).es_prioritario === true || (sello as any).es_prioritario === 'true',
    saleState: mapSaleState(sello.estado_venta),
    // El estado de envío real se asigna en mapOrdenToOrder usando orden.estado_envio
    // Aquí usamos un valor por defecto temporal
    shippingState: mapShippingState(null),
    depositValueItem: sello.senia ? Number(sello.senia) : 0,
    restPaidAmountItem: sello.restante ? Number(sello.restante) : 0,
    paidAmountItemCached: sello.senia ? Number(sello.senia) : 0,
    balanceItemCached: sello.restante ? Number(sello.restante) : 0,
    notes: sello.nota || undefined,
    program: (sello as any).programa_nombre || undefined,
    mockupSolicitudId: (sello as any).mockup_solicitud_id ?? null,
    files: {
      baseUrl: baseFileUtil({
        archivoBase: sello.archivo_base || '',
        archivoBaseMejorado: (sello as { archivo_base_mejorado?: string | null }).archivo_base_mejorado,
      }) || undefined,
      vectorUrl: vectorUrlFromPreview((sello as any).archivo_vector_preview),
      vectorPreviewUrl: (sello as any).archivo_vector_preview || undefined,
      photoUrl: sello.foto_sello || undefined,
    },
    contact: {
      channel: mapContactChannel(cliente.medio_contacto),
      phoneE164: cliente.telefono,
    },
  };
};

// Mapear tarea de BD a Task
const mapTareaToTask = (tarea: any): Task => ({
  id: tarea.id,
  orderId: tarea.orden_id,
  title: tarea.titulo,
  description: tarea.descripcion || undefined,
  status: tarea.estado as 'PENDING' | 'IN_PROGRESS' | 'COMPLETED',
  createdAt: tarea.created_at,
  completedAt: tarea.completada_at || undefined,
  dueDate: tarea.fecha_limite ? `${tarea.fecha_limite}T00:00:00Z` : undefined,
});

// Mapear Orden completa a Order
export const mapOrdenToOrder = (
  orden: OrdenRow,
  cliente: ClienteRow,
  sellos: SelloRow[],
  tareas: any[] = [],
  takenBy: { id: string; name: string } | null = null,
  shippingDataLoadedBy: { id: string; name: string } | null = null,
): Order => {
  // Orden estable por fecha de creación: la UI usa items[0] como sello principal
  // (prioridad, envío, etc.) y Postgres no garantiza el orden de las filas.
  const sellosOrdenados = [...sellos].sort((a, b) => {
    const ca = (a as any).created_at || '';
    const cb = (b as any).created_at || '';
    if (ca !== cb) return ca < cb ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  // Primero mapear sellos a items básicos
  const baseItems = sellosOrdenados.map(sello => mapSelloToOrderItem(sello, cliente));

  // Asignar el estado de envío a nivel orden a todos los items
  const shippingStateFromOrder = mapShippingState(orden.estado_envio);
  const items = baseItems.map(item => ({
    ...item,
    shippingState: shippingStateFromOrder,
  }));

  // Determinar el estado de venta de la orden basado en los sellos o el estado_orden
  let saleStateOrder: SaleState = 'SEÑADO';
  const estadoOrden = orden.estado_orden as string;
  if (estadoOrden === 'Transferido') {
    saleStateOrder = 'TRANSFERIDO';
  } else if (estadoOrden === 'Foto') {
    saleStateOrder = 'FOTO_ENVIADA';
  } else if (estadoOrden === 'Deudor') {
    saleStateOrder = 'DEUDOR';
  } else if (estadoOrden === 'Señado') {
    saleStateOrder = 'SEÑADO';
  }

  // Determinar origin method basado en tipo_envio
  let origin: ShippingOriginMethod = 'ENTREGA_EN_SUCURSAL';
  if (orden.tipo_envio === 'Retiro') {
    origin = 'RETIRO_EN_ORIGEN';
  } else if (orden.tipo_envio === 'Sucursal') {
    origin = 'RETIRO_EN_ORIGEN';
  }

  return {
    id: orden.id,
    origen: (orden as { origen?: string | null }).origen ?? null,
    metodoPago: (orden as { metodo_pago?: string | null }).metodo_pago ?? null,
    direccionId: orden.direccion_id ?? null,
    shippingDataLoadedBy: shippingDataLoadedBy ?? null,
    shippingDataLoadedAt: (orden as { envio_datos_cargado_at?: string | null }).envio_datos_cargado_at ?? null,
    shippingDataEdited: (orden as { envio_datos_editado?: boolean | null }).envio_datos_editado === true,
    micorreoUploadingAt: (orden as { micorreo_subiendo_at?: string | null }).micorreo_subiendo_at ?? null,
    labelState: (orden as { etiqueta_estado?: Order['labelState'] }).etiqueta_estado ?? null,
    labelErrorCode: (orden as { etiqueta_error_codigo?: string | null }).etiqueta_error_codigo ?? null,
    labelErrorMessage: (orden as { etiqueta_error_mensaje?: string | null }).etiqueta_error_mensaje ?? null,
    labelGeneratedAt: (orden as { etiqueta_generada_at?: string | null }).etiqueta_generada_at ?? null,
    labelPaidAt: (orden as { etiqueta_pagada_at?: string | null }).etiqueta_pagada_at ?? null,
    shippingLabelError: (orden as { error_etiqueta_mensaje?: string | null }).error_etiqueta_mensaje ?? null,
    customer: mapClienteToCustomer(cliente),
    orderDate: orden.fecha || todayArgentinaDateKey(),
    createdAt: orden.created_at || undefined,
    seguimientoEnviadoAt: (orden as { seguimiento_enviado_at?: string | null }).seguimiento_enviado_at ?? null,
    orderType: (() => {
      const raw = (orden as { tipo_pedido?: string | null }).tipo_pedido;
      if (raw === 'Prueba') return 'PRUEBA' as const;
      if (raw === 'Regalo') return 'REGALO' as const;
      if (raw === 'Garantía') return 'GARANTIA' as const;
      return 'VENTA' as const;
    })(),
    testReason: (orden as { motivo_prueba?: string | null }).motivo_prueba ?? null,
    autoMessagesMuted: (orden as { sin_mensajes_automaticos?: boolean | null }).sin_mensajes_automaticos === true,
    originOrderId: (orden as { orden_origen_id?: string | null }).orden_origen_id ?? null,
    takenBy: takenBy || null,
    totalValue: orden.valor_total ? Number(orden.valor_total) : 0,
    fabricationCostTotal: (orden as any).costo_fabricacion_total != null ? Number((orden as any).costo_fabricacion_total) : null,
    fabricationMarginTotal: (orden as any).margen_fabricacion_total != null ? Number((orden as any).margen_fabricacion_total) : null,
    depositValueOrder: orden.senia_total ? Number(orden.senia_total) : 0,
    restPaidAmountOrder: orden.restante ? Number(orden.restante) : 0,
    saleStateOrder,
    saleStateOrderChangedAt: orden.updated_at || undefined,
    deadlineAt: sellos[0]?.fecha_limite ? `${sellos[0].fecha_limite}T00:00:00Z` : undefined,
    paidAmountCached: orden.senia_total ? Number(orden.senia_total) : 0,
    balanceAmountCached: orden.restante ? Number(orden.restante) : 0,
    shipping: {
      carrier: mapShippingCarrier(orden.empresa_envio),
      service: orden.tipo_envio ? mapShippingService(orden.tipo_envio) : null,
      origin,
      trackingNumber: orden.seguimiento || undefined,
    },
    international: paisDesdeNotasWeb(orden.notas_web),
    internationalShipping: Number((orden.notas_web as { international?: { shipping?: number } } | null)?.international?.shipping ?? 0) || null,
    shippingLoadedByBot: Boolean((orden.notas_web as { envio_francisco?: unknown } | null)?.envio_francisco),
    shippingPaid: (orden as { envio_pagado?: boolean | null }).envio_pagado === true,
    internationalAddress: ((orden.notas_web as { international?: { shippingForm?: Record<string, string> } } | null)?.international?.shippingForm as Record<string, string>) ?? null,
    items,
    tasks: tareas.map(mapTareaToTask),
    progressStep: mapProgressStep(orden.estado_orden, orden.estado_envio),
  };
};

// Funciones de mapeo inverso (de tipos TypeScript a BD)
export const mapCustomerToCliente = (customer: Customer) => ({
  nombre: customer.firstName,
  apellido: customer.lastName,
  telefono: customer.phoneE164,
  mail: customer.email || null,
  dni: customer.dni || null,
  medio_contacto: mapContactChannelToDB(customer.phoneE164 ? 'WHATSAPP' : 'OTRO') as 'Whatsapp' | 'Facebook' | 'Instagram' | 'Mail' | 'Web',
});

export const mapOrderItemToSello = (
  item: OrderItem,
  ordenId: string,
  cliente: ClienteRow
) => {
  const requested =
    item.requestedWidthMm && item.requestedHeightMm
      ? ordenMedidaLargoCortoMm(item.requestedWidthMm, item.requestedHeightMm)
      : null;
  const fabrication =
    item.fabricationWidthMm != null && item.fabricationHeightMm != null
      ? ordenMedidaLargoCortoMm(item.fabricationWidthMm, item.fabricationHeightMm)
      : null;

  return {
    orden_id: ordenId,
    item_type: item.itemType || 'SELLO',
    item_config: item.itemConfig || {},
    tipo: mapStampTypeToDB(item.stampType || 'CLASICO') as 'Clasico' | '3mm' | 'Lacre' | 'Alimento' | 'ABC',
    diseno: item.designName,
    nota: item.notes || null,
    valor: item.isGift ? 0 : (item.itemValue || 0),
    senia: item.isGift ? 0 : (item.depositValueItem || 0),
    es_regalo: item.isGift === true,
    estado_fabricacion: mapFabricationStateToDB(item.fabricationState) as 'Sin Hacer' | 'Haciendo' | 'Hecho' | 'Rehacer' | 'Retocar' | 'Prioridad' | 'Verificar',
    es_prioritario: item.isPriority === true,
    estado_venta: mapSaleStateToDB(item.saleState) as 'Señado' | 'Foto' | 'Transferido',
    archivo_base: item.files?.baseUrl || null,
    foto_sello: item.files?.photoUrl || null,
    // mm → cm; siempre largo × corto
    ancho_real: requested ? (requested.widthMm / 10).toString() : null,
    largo_real: requested ? (requested.heightMm / 10).toString() : null,
    ancho_fabricacion_mm: fabrication?.widthMm ?? item.fabricationWidthMm ?? null,
    largo_fabricacion_mm: fabrication?.heightMm ?? item.fabricationHeightMm ?? null,
    fecha_limite: null, // Se puede agregar después
  };
};

export const mapOrderToOrden = (
  order: Partial<Order>,
  clienteId: string,
  direccionId?: string | null
) => {
  const orderType = order.orderType ?? 'VENTA';
  const tipoPedidoDb =
    orderType === 'PRUEBA'
      ? 'Prueba'
      : orderType === 'REGALO'
        ? 'Regalo'
        : orderType === 'GARANTIA'
          ? 'Garantía'
          : 'Venta';

  return {
    cliente_id: clienteId,
    direccion_id: direccionId || null,
    empresa_envio: order.shipping?.carrier ? mapShippingCarrierToDB(order.shipping.carrier) as 'Andreani' | 'Correo Argentino' | 'Via Cargo' | 'Retiro' | 'Retiro en Persona' | 'DHL' : null,
    tipo_envio: order.shipping?.service ? mapShippingServiceToDB(order.shipping.service) as 'Domicilio' | 'Sucursal' | 'Retiro' : null,
    seguimiento: order.shipping?.trackingNumber || null,
    estado_orden: order.saleStateOrder ? mapSaleStateToDB(order.saleStateOrder) as 'Señado' | 'Hecho' | 'Foto' | 'Transferido' | 'Hacer Etiqueta' | 'Etiqueta Lista' | 'Despachado' | 'Seguimiento Enviado' : null,
    estado_envio: order.items?.[0]?.shippingState
      ? (mapShippingStateToDB(order.items[0].shippingState) as
          | 'Sin envio'
          | 'Hacer Etiqueta'
          | 'Etiqueta Lista'
          | 'Error de Etiqueta'
          | 'Despachado'
          | 'Seguimiento Enviado')
      : null,
    fecha: order.orderDate ? order.orderDate.split('T')[0] : todayArgentinaDateKey(),
    tipo_pedido: tipoPedidoDb as 'Venta' | 'Prueba' | 'Regalo' | 'Garantía',
    motivo_prueba: orderType === 'PRUEBA' ? (order.testReason || null) : null,
    orden_origen_id: orderType === 'GARANTIA' ? (order.originOrderId || null) : null,
    // Solo se manda si se marcó (así no hace falta la columna para el resto de los altas).
    ...(order.autoMessagesMuted ? { sin_mensajes_automaticos: true } : {}),
  };
};

