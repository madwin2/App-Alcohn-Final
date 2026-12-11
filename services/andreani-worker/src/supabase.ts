import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { loadConfig } from './config.js';
import type { DemandItem } from './link-demand.js';

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (client) return client;
  const config = loadConfig();
  if (!config.supabaseUrl || !config.supabaseServiceRoleKey) {
    throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY no configurados');
  }
  client = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}

export async function insertDisponibleLinks(urls: string[]): Promise<string[]> {
  const unique = [...new Set(urls.map((u) => u.trim()).filter(Boolean))];
  if (!unique.length) return [];

  const supabase = getSupabase();
  const rows = unique.map((url) => ({ url, estado: 'disponible' as const }));
  const { data, error } = await supabase
    .from('envios_andreani_links')
    .insert(rows)
    .select('url');

  if (error) throw error;
  return (data ?? []).map((r) => r.url as string);
}

export async function countDisponibles(): Promise<number> {
  const supabase = getSupabase();
  const { count, error } = await supabase
    .from('envios_andreani_links')
    .select('id', { count: 'exact', head: true })
    .eq('estado', 'disponible');
  if (error) throw error;
  return count ?? 0;
}

export async function listKnownTrackings(): Promise<Set<string>> {
  const supabase = getSupabase();
  const { data, error } = await supabase.from('envios_andreani_etiquetas').select('tracking');
  if (error) throw error;
  return new Set((data ?? []).map((r) => r.tracking as string).filter(Boolean));
}

/** Tracking → orden_id de etiquetas asignadas (para marcar Despachado al sincronizar). */
export async function listAssignedTrackingOrdenIds(): Promise<Map<string, string>> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('envios_andreani_etiquetas')
    .select('tracking, orden_id')
    .eq('estado', 'asignada')
    .not('orden_id', 'is', null);
  if (error) throw error;
  const map = new Map<string, string>();
  for (const row of data ?? []) {
    const tracking = typeof row.tracking === 'string' ? row.tracking : '';
    const ordenId = typeof row.orden_id === 'string' ? row.orden_id : '';
    if (tracking && ordenId) map.set(tracking, ordenId);
  }
  return map;
}

/** Trackings en DB pero sin PDF guardado — hay que reintentar descarga. */
export async function listTrackingsMissingPdf(): Promise<Set<string>> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('envios_andreani_etiquetas')
    .select('tracking')
    .is('pdf_path', null);
  if (error) throw error;
  return new Set((data ?? []).map((r) => r.tracking as string).filter(Boolean));
}

export type LabelMatchCandidate = {
  ordenId: string;
  customerName: string;
  shippingName: string | null;
  /** Nombre y seguimiento leídos del link completado (check-links). */
  linkName: string | null;
  linkTracking: string | null;
  designNames: string[];
  caption: string;
  imageUrls: string[][];
};

type SelloLite = {
  diseno: string | null;
  archivo_base: string | null;
  archivo_vector_preview: string | null;
  item_type: string | null;
};

function captionFromSellos(sellos: SelloLite[]): string {
  const bits: string[] = [];
  const seen = new Set<string>();
  const push = (raw: string) => {
    const t = raw.trim();
    if (!t) return;
    const k = t.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    bits.push(t);
  };
  for (const s of sellos) {
    switch (s.item_type) {
      case 'MANGO_GOLPE':
        push('+ mango de golpe');
        break;
      case 'SOLDADOR':
        push('+ soldador');
        break;
      case 'BASE_REMACHADORA':
        push('+ base remachadora');
        break;
      case 'ABECEDARIO':
        push('abecedario');
        break;
      case 'SELLO':
        push(s.diseno?.trim() ? s.diseno.trim().slice(0, 48) : 'sello');
        break;
      default:
        if (s.diseno?.trim()) push(s.diseno.trim().slice(0, 48));
        break;
    }
  }
  return bits.join(' · ');
}

export async function listAssignedLinkCandidates(): Promise<LabelMatchCandidate[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('envios_andreani_links')
    .select(
      `
      orden_id,
      tracking,
      destinatario,
      ordenes (
        id,
        seguimiento,
        estado_envio,
        direccion_id,
        clientes ( nombre, apellido ),
        sellos ( diseno, archivo_base, archivo_vector_preview, item_type )
      )
    `,
    )
    .eq('estado', 'asignado');
  if (error) throw error;

  const direccionIds = new Set<string>();
  type OrdenLite = {
    id: string;
    seguimiento: string | null;
    estado_envio: string | null;
    direccion_id: string | null;
    clientes: { nombre: string | null; apellido: string | null } | { nombre: string | null; apellido: string | null }[] | null;
    sellos: SelloLite[] | null;
  };

  const ordenes: OrdenLite[] = [];
  const linkByOrden = new Map<string, { name: string | null; tracking: string | null }>();
  for (const row of data ?? []) {
    const ordenRaw = (row as { ordenes?: unknown }).ordenes;
    const orden = (Array.isArray(ordenRaw) ? ordenRaw[0] : ordenRaw) as OrdenLite | null;
    if (!orden?.id) continue;
    const link = row as { tracking?: string | null; destinatario?: string | null };
    linkByOrden.set(orden.id, {
      name: link.destinatario?.trim() || null,
      tracking: link.tracking?.trim() || null,
    });
    // Ya avisados / cerrados: no volver a matchear etiquetas (aunque seguimiento esté vacío).
    if (orden.estado_envio === 'Seguimiento Enviado') continue;
    if (orden.seguimiento && orden.seguimiento.trim()) continue;
    ordenes.push(orden);
    if (orden.direccion_id) direccionIds.add(orden.direccion_id);
  }

  const addressById = new Map<string, { nombre: string | null; apellido: string | null }>();
  if (direccionIds.size) {
    const { data: dirs, error: dirError } = await supabase
      .from('direcciones')
      .select('id, nombre, apellido')
      .in('id', [...direccionIds]);
    if (dirError) throw dirError;
    for (const d of dirs ?? []) addressById.set(d.id, d);
  }

  const out: LabelMatchCandidate[] = [];
  for (const orden of ordenes) {
    const cliente = Array.isArray(orden.clientes) ? orden.clientes[0] : orden.clientes;
    const dir = orden.direccion_id ? addressById.get(orden.direccion_id) : undefined;
    const sellos = orden.sellos ?? [];
    const imageUrls: string[][] = [];
    for (const s of sellos) {
      const urls = [s.archivo_base, s.archivo_vector_preview].filter(
        (u): u is string =>
          typeof u === 'string' &&
          /^https?:\/\//i.test(u) &&
          !/\.svg(?:\?|#|$)/i.test(u),
      );
      if (urls.length) imageUrls.push(urls);
    }

    const link = linkByOrden.get(orden.id);
    out.push({
      ordenId: orden.id,
      customerName: `${cliente?.nombre ?? ''} ${cliente?.apellido ?? ''}`.trim(),
      shippingName: dir ? `${dir.nombre ?? ''} ${dir.apellido ?? ''}`.trim() : null,
      linkName: link?.name ?? null,
      linkTracking: link?.tracking ?? null,
      designNames: sellos.map((s) => s.diseno?.trim() || '').filter(Boolean),
      caption: captionFromSellos(sellos),
      imageUrls: imageUrls.slice(0, 3),
    });
  }
  return out;
}

export async function trackingAlreadyStored(tracking: string): Promise<boolean> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('envios_andreani_etiquetas')
    .select('id')
    .eq('tracking', tracking)
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

/** Datos de pie para re-enriquecer un PDF ya asociado a un pedido. */
export async function loadEnrichInputByTracking(tracking: string): Promise<LabelMatchCandidate | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('envios_andreani_etiquetas')
    .select(
      `
      orden_id,
      ordenes (
        id,
        direccion_id,
        clientes ( nombre, apellido ),
        sellos ( diseno, archivo_base, archivo_vector_preview, item_type )
      )
    `,
    )
    .eq('tracking', tracking)
    .maybeSingle();
  if (error) throw error;
  if (!data?.orden_id) return null;

  type OrdenLite = {
    id: string;
    direccion_id: string | null;
    clientes: { nombre: string | null; apellido: string | null } | { nombre: string | null; apellido: string | null }[] | null;
    sellos: SelloLite[] | null;
  };
  const ordenRaw = (data as { ordenes?: unknown }).ordenes;
  const orden = (Array.isArray(ordenRaw) ? ordenRaw[0] : ordenRaw) as OrdenLite | null;
  if (!orden?.id) return null;

  const cliente = Array.isArray(orden.clientes) ? orden.clientes[0] : orden.clientes;
  const sellos = orden.sellos ?? [];
  const imageUrls: string[][] = [];
  for (const s of sellos) {
    const urls = [s.archivo_base, s.archivo_vector_preview].filter(
      (u): u is string =>
        typeof u === 'string' &&
        /^https?:\/\//i.test(u) &&
        !/\.svg(?:\?|#|$)/i.test(u),
    );
    if (urls.length) imageUrls.push(urls);
  }

  return {
    ordenId: orden.id,
    customerName: `${cliente?.nombre ?? ''} ${cliente?.apellido ?? ''}`.trim(),
    shippingName: null,
    linkName: null,
    linkTracking: null,
    designNames: sellos.map((s) => s.diseno?.trim() || '').filter(Boolean),
    caption: captionFromSellos(sellos),
    imageUrls: imageUrls.slice(0, 3),
  };
}

export async function uploadEtiquetaPdf(tracking: string, bytes: Uint8Array): Promise<string> {
  const supabase = getSupabase();
  const pathName = `${tracking}.pdf`;
  const { error } = await supabase.storage.from('etiquetas-andreani').upload(pathName, bytes, {
    contentType: 'application/pdf',
    upsert: true,
  });
  if (error) throw error;
  return pathName;
}

/** Extrae bucket + path de una URL de Storage (public/sign/authenticated). */
export function parseSupabaseStorageRef(
  url: string,
): { bucket: string; path: string } | null {
  const match = url.match(
    /\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/(.+?)(?:\?|#|$)/i,
  );
  if (!match?.[1] || !match[2]) return null;
  return { bucket: match[1], path: decodeURIComponent(match[2]) };
}

function isSvgUrl(url: string): boolean {
  return /\.svg(?:\?|#|$)/i.test(url);
}

/**
 * URL usable para bajar una imagen al enriquecer la etiqueta.
 * - Omite SVG (pdf-lib no lo embebe).
 * - Re-firma buckets privados / links vencidos con service role.
 * - Públicos: URL pública estable sin token.
 */
export async function resolveImageUrlForEnrich(url: string): Promise<string | null> {
  const trimmed = url.trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return null;
  if (isSvgUrl(trimmed)) return null;

  const ref = parseSupabaseStorageRef(trimmed);
  if (!ref) return trimmed;

  const supabase = getSupabase();
  const { data, error } = await supabase.storage.from(ref.bucket).createSignedUrl(ref.path, 60 * 60);
  if (error || !data?.signedUrl) {
    console.warn(`[andreani] no se pudo re-firmar ${ref.bucket}/${ref.path}:`, error?.message ?? 'sin url');
    return null;
  }
  return data.signedUrl;
}

export async function refreshEnrichImageUrls(groups: string[][]): Promise<string[][]> {
  const out: string[][] = [];
  for (const group of groups) {
    const refreshed: string[] = [];
    for (const url of group) {
      const fresh = await resolveImageUrlForEnrich(url);
      if (fresh) refreshed.push(fresh);
    }
    if (refreshed.length) out.push(refreshed);
  }
  return out;
}

export async function updateEtiquetaPdfPath(tracking: string, pdfPath: string): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase
    .from('envios_andreani_etiquetas')
    .update({ pdf_path: pdfPath })
    .eq('tracking', tracking);
  if (error) throw error;
}

export async function insertEtiqueta(row: {
  tracking: string;
  nroOperacion: string | null;
  destinatario: string;
  destino: string;
  fechaPortal: string;
  estadoPortal: string;
  ordenId: string | null;
  estado: 'asignada' | 'huerfano';
  pdfPath: string | null;
  nota: string | null;
}): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.from('envios_andreani_etiquetas').insert({
    tracking: row.tracking,
    nro_operacion: row.nroOperacion,
    destinatario: row.destinatario,
    destino: row.destino,
    fecha_portal: row.fechaPortal,
    estado_portal: row.estadoPortal,
    orden_id: row.ordenId,
    estado: row.estado,
    pdf_path: row.pdfPath,
    nota: row.nota,
    asignado_en: row.ordenId ? new Date().toISOString() : null,
  });
  if (error) throw error;
}

export async function applyTrackingToOrder(ordenId: string, tracking: string): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase
    .from('ordenes')
    .update({
      seguimiento: tracking,
      estado_envio: 'Etiqueta Lista',
      empresa_envio: 'Andreani',
    })
    .eq('id', ordenId);
  if (error) throw error;
}

export type TrackingStatusCandidate = {
  tracking: string;
  ordenId: string;
};

/** Etiquetas asignadas: venta Transferido + envío Etiqueta lista (candidatas a pasar a Despachado). */
export async function listTrackingsForStatusRefresh(): Promise<TrackingStatusCandidate[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('envios_andreani_etiquetas')
    .select(
      `
      tracking,
      orden_id,
      pdf_path,
      ordenes (
        id,
        estado_envio,
        estado_orden,
        sellos ( estado_venta )
      )
    `,
    )
    .eq('estado', 'asignada')
    .not('orden_id', 'is', null)
    .not('pdf_path', 'is', null);
  if (error) throw error;

  type Row = {
    tracking: string;
    orden_id: string | null;
    pdf_path: string | null;
    ordenes:
      | {
          id: string;
          estado_envio: string | null;
          estado_orden: string | null;
          sellos: { estado_venta: string | null }[] | null;
        }
      | {
          id: string;
          estado_envio: string | null;
          estado_orden: string | null;
          sellos: { estado_venta: string | null }[] | null;
        }[]
      | null;
  };

  const out: TrackingStatusCandidate[] = [];
  for (const row of (data ?? []) as Row[]) {
    if (!row.tracking || !row.orden_id || !row.pdf_path) continue;
    const ordenRaw = row.ordenes;
    const orden = Array.isArray(ordenRaw) ? ordenRaw[0] : ordenRaw;
    if (!orden?.id) continue;
    if (orden.estado_envio !== 'Etiqueta Lista') continue;

    const sellos = orden.sellos ?? [];
    const saleTransferred =
      sellos.length > 0
        ? sellos.every((s) => s.estado_venta === 'Transferido')
        : orden.estado_orden === 'Transferido';
    if (!saleTransferred) continue;

    out.push({ tracking: row.tracking, ordenId: orden.id });
  }
  return out;
}

export async function updateEtiquetaPortalStatus(
  tracking: string,
  patch: { estadoPortal: string; fechaPortal?: string },
): Promise<void> {
  const supabase = getSupabase();
  const update: Record<string, string> = { estado_portal: patch.estadoPortal };
  if (patch.fechaPortal) update.fecha_portal = patch.fechaPortal;
  const { error } = await supabase.from('envios_andreani_etiquetas').update(update).eq('tracking', tracking);
  if (error) throw error;
}

/** Solo si el envío sigue en Etiqueta lista → Despachado. */
export async function markOrderDespachado(ordenId: string): Promise<boolean> {
  const supabase = getSupabase();
  const { data, error: readErr } = await supabase
    .from('ordenes')
    .select('estado_envio')
    .eq('id', ordenId)
    .maybeSingle();
  if (readErr) throw readErr;
  if (data?.estado_envio !== 'Etiqueta Lista') return false;

  const { error } = await supabase
    .from('ordenes')
    .update({ estado_envio: 'Despachado' })
    .eq('id', ordenId)
    .eq('estado_envio', 'Etiqueta Lista');
  if (error) throw error;
  return true;
}


export type LinkToCheck = {
  id: string;
  url: string;
  ordenId: string;
  usadoEn: string | null;
};

/**
 * Links asignados cuyo pedido todavía no tiene seguimiento (los que sirven para emparejar).
 * Los que ya mostraron su seguimiento no se vuelven a abrir.
 */
export async function listLinksToCheck(): Promise<LinkToCheck[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('envios_andreani_links')
    .select('id, url, orden_id, usado_en, ordenes ( seguimiento, estado_envio )')
    .eq('estado', 'asignado')
    .is('tracking', null)
    .not('orden_id', 'is', null)
    .order('asignado_en', { ascending: true });
  if (error) throw error;

  type OrdenLite = { seguimiento: string | null; estado_envio: string | null };
  const out: LinkToCheck[] = [];
  for (const row of data ?? []) {
    const ordenRaw = (row as { ordenes?: unknown }).ordenes;
    const orden = (Array.isArray(ordenRaw) ? ordenRaw[0] : ordenRaw) as OrdenLite | null;
    if (!orden || !row.orden_id || !row.url) continue;
    if (orden.estado_envio === 'Seguimiento Enviado') continue;
    if (orden.seguimiento && orden.seguimiento.trim()) continue;
    out.push({
      id: row.id as string,
      url: row.url as string,
      ordenId: row.orden_id as string,
      usadoEn: (row.usado_en as string | null) ?? null,
    });
  }
  return out;
}

export async function saveLinkRevision(
  link: LinkToCheck,
  result:
    | { usado: false }
    | { usado: true; pedidoAndreaniId: string; destinatario: string | null; tracking: string | null },
): Promise<void> {
  const supabase = getSupabase();
  const now = new Date().toISOString();
  const patch: Record<string, string | null> = { revisado_en: now };
  if (result.usado) {
    patch.usado_en = link.usadoEn ?? now;
    patch.pedido_andreani_id = result.pedidoAndreaniId;
    if (result.destinatario) patch.destinatario = result.destinatario;
    if (result.tracking) patch.tracking = result.tracking;
  }
  const { error } = await supabase.from('envios_andreani_links').update(patch).eq('id', link.id);
  if (error) throw error;
}

export async function findEtiquetaByTracking(
  tracking: string,
): Promise<{ id: string; estado: string; ordenId: string | null } | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('envios_andreani_etiquetas')
    .select('id, estado, orden_id')
    .eq('tracking', tracking)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { id: data.id as string, estado: data.estado as string, ordenId: (data.orden_id as string | null) ?? null };
}

/** Mismas validaciones que "Asignar" en el panel (BR-AND-005). */
export async function assignEtiquetaToOrden(etiquetaId: string, ordenId: string): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.rpc('asignar_etiqueta_andreani', {
    p_etiqueta_id: etiquetaId,
    p_orden_id: ordenId,
  });
  if (error) throw error;
}

/** Links disponibles que todavía se pueden asignar (`asignar_link_andreani` usa < 30 h). */
export async function countFreshDisponibles(): Promise<number> {
  const supabase = getSupabase();
  const desde = new Date(Date.now() - 30 * 3_600_000).toISOString();
  const { count, error } = await supabase
    .from('envios_andreani_links')
    .select('id', { count: 'exact', head: true })
    .eq('estado', 'disponible')
    .gte('creado_en', desde);
  if (error) throw error;
  return count ?? 0;
}

/**
 * Ítems de pedidos Andreani abiertos de los últimos 60 días (sin despachar ni Deudor)
 * y los pedidos que ya tienen link asignado. Insumo de `ordenesQueNecesitanLink`.
 */
export async function loadLinkDemandInput(): Promise<{
  items: DemandItem[];
  ordenesConLink: Set<string>;
}> {
  const supabase = getSupabase();
  const desde = new Date(Date.now() - 60 * 86_400_000).toISOString();
  const { data: ordenes, error } = await supabase
    .from('ordenes')
    .select('id, estado_envio, estado_orden')
    .eq('empresa_envio', 'Andreani')
    .gte('created_at', desde);
  if (error) throw error;
  const abiertas = (ordenes ?? [])
    .filter(
      (o) =>
        !['Despachado', 'Seguimiento Enviado'].includes(String(o.estado_envio ?? '')) &&
        String(o.estado_orden ?? '') !== 'Deudor',
    )
    .map((o) => String(o.id));
  if (!abiertas.length) return { items: [], ordenesConLink: new Set() };

  const items: DemandItem[] = [];
  const ordenesConLink = new Set<string>();
  for (let i = 0; i < abiertas.length; i += 200) {
    const chunk = abiertas.slice(i, i + 200);
    const [sellos, links] = await Promise.all([
      supabase.from('sellos').select('orden_id, item_type, estado_fabricacion, foto_sello').in('orden_id', chunk),
      supabase.from('envios_andreani_links').select('orden_id').eq('estado', 'asignado').in('orden_id', chunk),
    ]);
    if (sellos.error) throw sellos.error;
    if (links.error) throw links.error;
    for (const s of sellos.data ?? []) {
      items.push({
        ordenId: String(s.orden_id),
        itemType: s.item_type ?? null,
        estadoFabricacion: s.estado_fabricacion ?? null,
        tieneFoto: Boolean(s.foto_sello),
      });
    }
    for (const l of links.data ?? []) if (l.orden_id) ordenesConLink.add(String(l.orden_id));
  }
  return { items, ordenesConLink };
}
