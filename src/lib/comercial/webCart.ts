import type { Database } from '@/lib/supabase/types';

type MockupRow = Database['public']['Tables']['mockup_solicitudes']['Row'];
type SelloInsert = Database['public']['Tables']['sellos']['Insert'];

export type WebCartItem = {
  id?: string;
  qty?: number;
  price?: number;
  precio_transferencia_ars?: number;
  precio_link_ars?: number;
  title?: string;
  designSlug?: string;
  variantSize?: string;
  collection?: string;
  material?: string;
  process?: string;
  /** La web lo anota en cada línea de `carrito_json` (enrichCartItemsWithItemType). */
  item_type?: string;
  /** Muestra propia de la línea (logo y medida que subió el cliente en el generador). */
  mockupSolicitudId?: string;
  /** 'subido' si el cliente subió logo en la web; 'pendiente' si lo manda después. */
  logoStatus?: string;
};

/** Nota en el sello cuando la web dice que hay logo pero no se pudo cargar. */
export const NOTA_SELLO_SIN_LOGO =
  'Sin logo: el cliente subió uno en la web pero no se encontró su muestra. Revisar en Mockups antes de vectorizar.';

/** Ids de muestra que traen las líneas del carrito (`item.mockupSolicitudId`), sin repetir. */
export function lineMockupIdsFromCart(raw: unknown): string[] {
  const ids = asCartItems(raw)
    .map((i) => (typeof i.mockupSolicitudId === 'string' ? i.mockupSolicitudId.trim() : ''))
    .filter(Boolean);
  return Array.from(new Set(ids));
}

export type WebItemType = NonNullable<SelloInsert['item_type']>;

const VALID_WEB_ITEM_TYPES = new Set<WebItemType>([
  'SELLO',
  'ABECEDARIO',
  'SOLDADOR',
  'MANGO_GOLPE',
  'BASE_REMACHADORA',
]);

type WebAccessoryItemType = 'SOLDADOR' | 'MANGO_GOLPE' | 'BASE_REMACHADORA';

/**
 * Catálogo de accesorios de la web (copia de `Alcohn Web/src/data/accessories.ts`;
 * no se importa entre repos). Mantener sincronizado con
 * `supabase/functions/confirm-web-order/index.ts`.
 */
const WEB_ACCESSORIES: Record<WebAccessoryItemType, { slug: string; code: string; title: string }> = {
  SOLDADOR: { slug: 'calentador-electrico', code: 'soldador', title: 'Calentador Eléctrico' },
  MANGO_GOLPE: { slug: 'mango-de-golpe', code: 'mango_golpe', title: 'Mango Metálico' },
  BASE_REMACHADORA: {
    slug: 'base-aluminio-remachadora',
    code: 'base_remachadora',
    title: 'Base de Aluminio para Remachadora',
  },
};

/** Potencia del soldador que vende la web (igual que sellosFromCart de la web). */
export const WEB_SOLDADOR_POWER = '200W' as const;

export function isWebAccessoryItemType(itemType: WebItemType): itemType is WebAccessoryItemType {
  return itemType === 'SOLDADOR' || itemType === 'MANGO_GOLPE' || itemType === 'BASE_REMACHADORA';
}

function accessoryItemTypeBySlug(slug: string): WebAccessoryItemType | null {
  for (const [itemType, accessory] of Object.entries(WEB_ACCESSORIES) as Array<
    [WebAccessoryItemType, (typeof WEB_ACCESSORIES)[WebAccessoryItemType]]
  >) {
    if (accessory.slug === slug) return itemType;
  }
  return null;
}

/**
 * Clasifica una línea del carrito web al `item_type` de `sellos`
 * (misma regla que `resolveItemType` de la web): primero `item.item_type` válido,
 * luego catálogo de accesorios por slug, luego heurísticas por colección/título.
 */
export function resolveWebItemType(item: WebCartItem): WebItemType {
  const explicit = typeof item.item_type === 'string' ? item.item_type.trim().toUpperCase() : '';
  if (explicit && VALID_WEB_ITEM_TYPES.has(explicit as WebItemType)) {
    return explicit as WebItemType;
  }

  const slug = (item.designSlug ?? '').toLowerCase();
  const collection = (item.collection ?? '').toLowerCase();
  const title = (item.title ?? '').toLowerCase();

  if (slug.includes('abecedario') || collection.includes('abecedario')) return 'ABECEDARIO';

  const bySlug = accessoryItemTypeBySlug(slug);
  if (bySlug) return bySlug;

  if (collection.includes('accesorio') || (item.material ?? '').toLowerCase().includes('accesorio')) {
    if (
      slug.includes('calentador') ||
      slug.includes('soldador') ||
      title.includes('calentador') ||
      title.includes('soldador')
    ) {
      return 'SOLDADOR';
    }
    if (slug.includes('mango') || title.includes('mango')) return 'MANGO_GOLPE';
    if (
      slug.includes('base') ||
      slug.includes('remachadora') ||
      title.includes('remachadora') ||
      title.includes('base de aluminio')
    ) {
      return 'BASE_REMACHADORA';
    }
  }

  return 'SELLO';
}

/** Mismo markup que la web: precio_link = redondear(precio_transferencia × 1.15) */
export const WEB_PRECIO_LINK_MARKUP = 1.15;

export const DEFAULT_WEB_SENIA = 20_000;

export function linkPriceToTransferencia(linkPrice: number): number {
  return Math.round(linkPrice / WEB_PRECIO_LINK_MARKUP);
}

export function resolveWebCartItemPrice(
  item: WebCartItem,
  metodoPago: string | null | undefined,
): number {
  const transferenciaExplicita =
    typeof item.precio_transferencia_ars === 'number' && Number.isFinite(item.precio_transferencia_ars)
      ? item.precio_transferencia_ars
      : null;

  const linkExplicito =
    typeof item.precio_link_ars === 'number' && Number.isFinite(item.precio_link_ars)
      ? item.precio_link_ars
      : null;

  const priceFallback =
    typeof item.price === 'number' && Number.isFinite(item.price) ? item.price : null;

  if (metodoPago === 'Transferencia') {
    if (transferenciaExplicita != null) return transferenciaExplicita;
    if (linkExplicito != null) return linkPriceToTransferencia(linkExplicito);
    // En checkout por transferencia la web suele guardar `price` ya como precio transferencia.
    if (priceFallback != null && priceFallback > 0) return priceFallback;
    return 0;
  }

  if (linkExplicito != null) return linkExplicito;
  if (priceFallback != null && priceFallback > 0) return priceFallback;
  if (transferenciaExplicita != null) {
    return Math.round(transferenciaExplicita * WEB_PRECIO_LINK_MARKUP);
  }
  return 0;
}

function asCartItems(raw: unknown): WebCartItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is WebCartItem => item != null && typeof item === 'object');
}

export function parseVariantSizeCm(
  variantSize: string | null | undefined,
): { ancho: number; largo: number } | null {
  if (!variantSize?.trim()) return null;
  const normalized = variantSize.trim().replace(/,/g, '.');
  const match = normalized.match(/(\d+(?:\.\d+)?)\s*[×x]\s*(\d+(?:\.\d+)?)\s*(mm|cm)?/i);
  if (!match) return null;

  let ancho = Number.parseFloat(match[1]);
  let largo = Number.parseFloat(match[2]);
  if (!Number.isFinite(ancho) || !Number.isFinite(largo)) return null;

  const unit = (match[3] ?? 'cm').toLowerCase();
  if (unit === 'mm') {
    ancho /= 10;
    largo /= 10;
  }

  return { ancho, largo };
}

/**
 * Medida pedida por el cliente según la muestra de la web.
 * `medidas_cotizacion_json` llega como objeto (`customSize` en mm, `medidaExacta`)
 * y en pedidos viejos como lista.
 */
export function sizeFromMockupMedidas(raw: unknown): { ancho: number; largo: number } | null {
  const medidas = (Array.isArray(raw) ? raw[0] : raw) as Record<string, unknown> | null | undefined;
  if (!medidas || typeof medidas !== 'object') return null;

  const custom = medidas.customSize as { width?: unknown; height?: unknown } | undefined;
  const w = Number(custom?.width);
  const h = Number(custom?.height);
  if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
    return { ancho: w / 10, largo: h / 10 };
  }

  for (const key of ['medidaExacta', 'size', 'variantSize'] as const) {
    const value = medidas[key];
    if (typeof value === 'string') {
      const parsed = parseVariantSizeCm(value);
      if (parsed) return parsed;
    }
  }
  return null;
}

function readEnvioCosto(notasWeb: Record<string, unknown> | null | undefined): number {
  if (!notasWeb || typeof notasWeb !== 'object') return 0;
  const envio = notasWeb.envio_costo;
  return typeof envio === 'number' && Number.isFinite(envio) ? envio : 0;
}

export function estimateWebOrdenTotal(params: {
  notasWeb?: Record<string, unknown> | null;
  carritoJson?: unknown;
  metodoPago?: string | null;
  /** En transferencia el envío se cobra aparte; en comercial mostramos solo sellos. */
  includeEnvio?: boolean;
}): number | null {
  const items = asCartItems(params.carritoJson);
  const envio = readEnvioCosto(params.notasWeb);
  const addEnvio = params.includeEnvio !== false && params.metodoPago !== 'Transferencia';

  if (items.length > 0) {
    let subtotal = 0;
    for (const item of items) {
      const qty = typeof item.qty === 'number' && item.qty > 0 ? Math.floor(item.qty) : 1;
      const unitPrice = resolveWebCartItemPrice(item, params.metodoPago);
      if (unitPrice <= 0) return null;
      subtotal += unitPrice * qty;
    }
    return subtotal + (addEnvio ? envio : 0);
  }

  if (!params.notasWeb || typeof params.notasWeb !== 'object') return null;
  const rawSubtotalTransferencia = params.notasWeb.subtotal_carrito_transferencia;
  const rawSubtotal = params.notasWeb.subtotal_carrito;
  let sub = 0;
  if (typeof rawSubtotalTransferencia === 'number' && Number.isFinite(rawSubtotalTransferencia)) {
    sub = rawSubtotalTransferencia;
  } else if (typeof rawSubtotal === 'number' && Number.isFinite(rawSubtotal)) {
    sub = rawSubtotal;
  }
  if (sub <= 0 && (!addEnvio || envio <= 0)) return null;
  return sub + (addEnvio ? envio : 0);
}

/** @deprecated Usar estimateWebOrdenTotal */
export function estimateOrdenTotalFromNotas(
  notasWeb: Record<string, unknown> | null | undefined,
): number | null {
  return estimateWebOrdenTotal({ notasWeb, metodoPago: null });
}

export function resolveWebOrderSenia(
  notasWeb: Record<string, unknown> | null | undefined,
  metodoPago?: string | null,
  carritoJson?: unknown,
): number {
  if (notasWeb && typeof notasWeb === 'object') {
    for (const key of [
      'senia_monto',
      'monto_senia',
      'senia_esperada',
      'monto_pagado',
      'total_pagado',
      'monto_cobrado',
      'monto_openpay',
    ] as const) {
      const raw = notasWeb[key];
      if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) return raw;
    }
  }

  // Tarjeta / link: lo cobrado en checkout suele ser seña + envío (no va al valor del sello).
  if (metodoPago && metodoPago !== 'Transferencia') {
    const totalCobrado = estimateWebOrdenTotal({
      notasWeb,
      carritoJson,
      metodoPago,
      includeEnvio: true,
    });
    if (totalCobrado != null && totalCobrado > 0) return totalCobrado;
  }

  return DEFAULT_WEB_SENIA;
}

function allocateSeniaAcrossItems(valores: number[], totalSenia: number): number[] {
  let remaining = totalSenia;
  return valores.map((valor) => {
    if (remaining <= 0) return 0;
    const assigned = Math.min(remaining, valor);
    remaining -= assigned;
    return assigned;
  });
}

function mockupDesignName(mockup: MockupRow | null): string | null {
  if (!mockup) return null;
  return mockup.nombre_muestra?.trim() || mockup.nombre_slug?.trim() || null;
}

function isGenericWebCartTitle(title: string | null | undefined): boolean {
  if (!title?.trim()) return true;
  const normalized = title.trim().toLowerCase();
  return normalized === 'sello personalizado' || normalized === 'sello web' || normalized === 'sello';
}

function resolveWebSelloDesignName(params: {
  disenoNombre?: string | null;
  item: WebCartItem;
  mockup: MockupRow | null;
}): string {
  const manual = params.disenoNombre?.trim();
  if (manual) return manual;

  const title = params.item.title?.trim();
  if (title && !isGenericWebCartTitle(title)) return title;

  return (
    mockupDesignName(params.mockup) ||
    params.item.designSlug?.trim() ||
    'Sello web'
  );
}

function mockupBaseUrl(mockup: MockupRow | null): string | null {
  if (!mockup) return null;
  // En pedidos web guardamos el optimizado (el que se usó para el mockup), no el original.
  const url = mockup.imagen_optimizada_url || mockup.archivo_base_url || null;
  if (url) return url;
  const path = mockup.imagen_optimizada_path || mockup.archivo_base_path || null;
  return path?.trim() || null;
}

/** Tipo de sello según `process` del carrito web (Alimento / Lacre / Clasico). */
export function resolveWebSelloTipo(item: WebCartItem): NonNullable<SelloInsert['tipo']> {
  const p = (item.process ?? '').toLowerCase();
  if (p.includes('alimento')) return 'Alimento';
  if (p.includes('lacre')) return 'Lacre';
  if (p.includes('3mm')) return '3mm';
  return 'Clasico';
}

export function buildSellosFromWebCheckout(params: {
  ordenId: string;
  carritoJson: unknown;
  notasWeb?: Record<string, unknown> | null;
  metodoPago?: string | null;
  mockup?: MockupRow | null;
  mockupSolicitudId?: string | null;
  /**
   * Muestras de cada línea del carrito (`item.mockupSolicitudId`), por id.
   * Misma regla que confirm-web-order: la muestra de la línea manda sobre la del pedido.
   */
  mockupsById?: Map<string, MockupRow>;
  /** Monto de seña confirmado manualmente al validar transferencia. */
  seniaMonto?: number | null;
  /** Nombre del diseño en el pedido (p. ej. al confirmar pago en Comercial). */
  disenoNombre?: string | null;
}): SelloInsert[] {
  const items = asCartItems(params.carritoJson);
  if (items.length === 0) {
    throw new Error('El pedido no tiene ítems en carrito_json. No se pueden crear sellos.');
  }

  const expanded: Array<{ item: WebCartItem; unitPrice: number }> = [];
  for (const item of items) {
    const qty = typeof item.qty === 'number' && item.qty > 0 ? Math.floor(item.qty) : 1;
    const unitPrice = resolveWebCartItemPrice(item, params.metodoPago);
    if (unitPrice <= 0) {
      throw new Error(`Ítem sin precio válido: ${item.title ?? item.id ?? 'sin nombre'}`);
    }
    for (let i = 0; i < qty; i += 1) {
      expanded.push({ item, unitPrice });
    }
  }

  const valores = expanded.map((e) => e.unitPrice);
  const totalSenia =
    typeof params.seniaMonto === 'number' && Number.isFinite(params.seniaMonto) && params.seniaMonto >= 0
      ? params.seniaMonto
      : resolveWebOrderSenia(params.notasWeb, params.metodoPago, params.carritoJson);
  const senias = allocateSeniaAcrossItems(valores, totalSenia);
  const orderMockupId = params.mockupSolicitudId ?? params.mockup?.id ?? null;

  return expanded.map(({ item, unitPrice }, index) => {
    const itemType = resolveWebItemType(item);
    const baseConfig = {
      origen: 'web',
      item_type: itemType,
      design_slug: item.designSlug ?? null,
      collection: item.collection ?? null,
      variant_size: item.variantSize ?? null,
      material_web: item.material ?? null,
      process: item.process ?? null,
      cart_item_id: item.id ?? null,
    };

    if (isWebAccessoryItemType(itemType)) {
      // Accesorio: no es un sello personalizado (sin medidas, base ni mockup).
      const accessory = WEB_ACCESSORIES[itemType];
      return {
        orden_id: params.ordenId,
        item_type: itemType,
        // El check de la base exige un tipo; igual que la web y la carga manual.
        tipo: 'Clasico' as const,
        // Igual que la web: título del catálogo si el slug es del catálogo; si no, el del ítem.
        diseno:
          accessoryItemTypeBySlug((item.designSlug ?? '').toLowerCase()) === itemType
            ? accessory.title
            : item.title?.trim() || accessory.title,
        valor: unitPrice,
        senia: senias[index] ?? 0,
        estado_fabricacion: 'Sin Hacer' as const,
        estado_venta: 'Señado' as const,
        archivo_base: null,
        ancho_real: null,
        largo_real: null,
        mockup_solicitud_id: null,
        item_config: {
          ...baseConfig,
          accessory_code: accessory.code,
          accessory_slug: accessory.slug,
          ...(itemType === 'SOLDADOR' ? { soldadorPower: WEB_SOLDADOR_POWER } : {}),
        },
        nota: null,
      };
    }

    if (itemType === 'ABECEDARIO') {
      const abcSize = parseVariantSizeCm(item.variantSize);
      return {
        orden_id: params.ordenId,
        item_type: itemType,
        tipo: 'ABC' as const,
        diseno: item.title?.trim() || item.designSlug?.trim() || 'Abecedario',
        valor: unitPrice,
        senia: senias[index] ?? 0,
        estado_fabricacion: 'Sin Hacer' as const,
        estado_venta: 'Señado' as const,
        archivo_base: null,
        ancho_real: abcSize?.ancho ?? null,
        largo_real: abcSize?.largo ?? null,
        mockup_solicitud_id: null,
        item_config: baseConfig,
        nota: null,
      };
    }

    // 07/12/2026 (Walter, +54 2267 63-3379): la orden llegó sin
    // mockup_solicitud_id pero la línea traía su muestra; el sello quedó sin logo.
    const lineMockupId =
      typeof item.mockupSolicitudId === 'string' && item.mockupSolicitudId.trim()
        ? item.mockupSolicitudId.trim()
        : null;
    // Si la línea nombra su muestra, se usa SOLO esa: nunca el logo de otra
    // muestra del pedido. Si no se encuentra, el sello queda sin logo y con nota.
    const lineMockup = lineMockupId
      ? params.mockupsById?.get(lineMockupId) ?? (params.mockup?.id === lineMockupId ? params.mockup : null)
      : params.mockup ?? null;
    const mockupId = lineMockupId ? (lineMockup ? lineMockupId : null) : orderMockupId;
    const archivoBase = mockupBaseUrl(lineMockup);
    const faltaLogo = !archivoBase && String(item.logoStatus ?? '').toLowerCase() === 'subido';

    // Variante con medida > muestra del cliente > título ("… · 4 × 3,8 cm").
    const size =
      parseVariantSizeCm(item.variantSize) ??
      sizeFromMockupMedidas(lineMockup?.medidas_cotizacion_json) ??
      parseVariantSizeCm(item.title);

    const designName = resolveWebSelloDesignName({
      disenoNombre: params.disenoNombre,
      item,
      mockup: lineMockup,
    });

    return {
      orden_id: params.ordenId,
      item_type: 'SELLO' as const,
      tipo: resolveWebSelloTipo(item),
      diseno: designName,
      valor: unitPrice,
      senia: senias[index] ?? 0,
      estado_fabricacion: 'Sin Hacer',
      estado_venta: 'Señado',
      archivo_base: archivoBase,
      ancho_real: size?.ancho ?? null,
      largo_real: size?.largo ?? null,
      mockup_solicitud_id: mockupId,
      item_config: baseConfig,
      nota: faltaLogo ? NOTA_SELLO_SIN_LOGO : null,
    };
  });
}
