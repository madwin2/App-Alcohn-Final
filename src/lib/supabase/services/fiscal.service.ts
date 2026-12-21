import { supabase } from '@/lib/supabase/client';
import {
  DEFAULT_PARAMETROS_FISCALES,
  mergeParametrosFiscales,
  type ParametrosFiscales,
} from '@/lib/fiscal/parametrosFiscales';

/** Tabla todavía no creada (migration_fiscal_parametros_y_compras.sql sin aplicar). */
function esTablaFaltante(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /does not exist|could not find the table/i.test(error.message ?? '')
  );
}

export type ParametrosFiscalesVigentes = {
  params: ParametrosFiscales;
  effectiveFrom: string | null;
  note: string | null;
  /** True si la tabla no existe todavía: se muestran los valores por defecto y no se puede guardar. */
  sinTabla: boolean;
};

export async function fetchParametrosFiscales(): Promise<ParametrosFiscalesVigentes> {
  const { data, error } = await supabase
    .from('fiscal_parametros')
    .select('effective_from, params, note')
    .lte('effective_from', new Date().toISOString())
    .order('effective_from', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (esTablaFaltante(error)) {
    return { params: mergeParametrosFiscales(DEFAULT_PARAMETROS_FISCALES), effectiveFrom: null, note: null, sinTabla: true };
  }
  if (error) throw error;
  return {
    params: mergeParametrosFiscales(data?.params),
    effectiveFrom: (data?.effective_from as string | undefined) ?? null,
    note: (data?.note as string | undefined) ?? null,
    sinTabla: false,
  };
}

export async function insertParametrosFiscales(params: ParametrosFiscales, note?: string): Promise<void> {
  const { error } = await supabase.from('fiscal_parametros').insert({
    effective_from: new Date().toISOString(),
    params,
    note: note ?? 'App Gastos',
  });
  if (error) throw error;
}

export const RUBROS_COMPRA = [
  { key: 'bronce', label: 'Bronce', enCosto: true },
  { key: 'insumos_fabricacion', label: 'Insumos de fabricación (mangos, tubos, varillas…)', enCosto: true },
  { key: 'packaging', label: 'Packaging', enCosto: true },
  { key: 'herramientas', label: 'Herramientas y fresas', enCosto: false },
  { key: 'mantenimiento', label: 'Mantenimiento y repuestos', enCosto: false },
  { key: 'oficina_limpieza', label: 'Oficina y limpieza', enCosto: false },
  { key: 'otro', label: 'Otro', enCosto: false },
] as const;

export type RubroCompra = (typeof RUBROS_COMPRA)[number]['key'];

export type Compra = {
  id: string;
  fecha: string;
  proveedor: string;
  rubro: RubroCompra;
  descripcion: string | null;
  total: number;
  facturaA: boolean;
  iva: number;
  enCostoPorItem: boolean;
};

export type NuevaCompra = Omit<Compra, 'id'>;

function mapCompra(r: Record<string, unknown>): Compra {
  return {
    id: String(r.id),
    fecha: String(r.fecha),
    proveedor: String(r.proveedor ?? ''),
    rubro: String(r.rubro) as RubroCompra,
    descripcion: (r.descripcion as string | null) ?? null,
    total: Number(r.total) || 0,
    facturaA: r.factura_a === true,
    iva: Number(r.iva) || 0,
    enCostoPorItem: r.en_costo_por_item === true,
  };
}

/** Compras entre dos fechas (YYYY-MM-DD, inclusive). `null` si la tabla no existe todavía. */
export async function fetchCompras(desde: string, hasta: string): Promise<Compra[] | null> {
  const { data, error } = await supabase
    .from('compras')
    .select('*')
    .gte('fecha', desde)
    .lte('fecha', hasta)
    .order('fecha', { ascending: false });
  if (esTablaFaltante(error)) return null;
  if (error) throw error;
  return (data ?? []).map((r) => mapCompra(r as Record<string, unknown>));
}

export async function insertCompra(c: NuevaCompra): Promise<Compra> {
  const { data, error } = await supabase
    .from('compras')
    .insert({
      fecha: c.fecha,
      proveedor: c.proveedor.trim(),
      rubro: c.rubro,
      descripcion: c.descripcion?.trim() || null,
      total: c.total,
      factura_a: c.facturaA,
      iva: c.facturaA ? c.iva : 0,
      en_costo_por_item: c.enCostoPorItem,
    })
    .select('*')
    .single();
  if (error) throw error;
  return mapCompra(data as Record<string, unknown>);
}

export async function deleteCompra(id: string): Promise<void> {
  const { error } = await supabase.from('compras').delete().eq('id', id);
  if (error) throw error;
}

/** Costo del bronce consumido por mes (YYYY-MM, hora de Argentina), desde `bronce_consumo`. */
export async function fetchBronceConsumoPorMes(desdeIso: string): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from('bronce_consumo')
      .select('consumed_at, costo_pesos')
      .gte('consumed_at', desdeIso)
      .order('consumed_at', { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw error;
    for (const r of data ?? []) {
      const mes = new Date(new Date(String(r.consumed_at)).getTime() - 3 * 3600 * 1000).toISOString().slice(0, 7);
      out[mes] = (out[mes] ?? 0) + (Number(r.costo_pesos) || 0);
    }
    if (!data || data.length < pageSize) break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Lista de precios programada (se aplica sola en la fecha, cron `aplicar_listas_programadas`)
// ---------------------------------------------------------------------------

export type ListaPreciosNueva = {
  grupos: Array<{ codigo: string; precio: number }>;
  medidasFijas: Array<{ ancho: number; largo: number; precio: number }>;
  accesorios: Array<{ codigo: string; precio: number }>;
  abecedarios: Array<{ id: string; precio: number }>;
  redondos: Array<{ id: string; simple: number; intermedio: number; complejo: number }>;
  envios: Array<{ empresa: string; servicio: string; costo: number }>;
};

export type ListaProgramada = {
  id: string;
  vigenteDesde: string;
  estado: 'programada' | 'aplicada' | 'cancelada' | 'error';
  lista: ListaPreciosNueva;
  createdAt: string;
  aplicadaAt: string | null;
  error: string | null;
};

function mapLista(r: Record<string, unknown>): ListaProgramada {
  return {
    id: String(r.id),
    vigenteDesde: String(r.vigente_desde),
    estado: r.estado as ListaProgramada['estado'],
    lista: r.lista as ListaPreciosNueva,
    createdAt: String(r.created_at),
    aplicadaAt: (r.aplicada_at as string | null) ?? null,
    error: (r.error as string | null) ?? null,
  };
}

/** Última lista programada o aplicada. `undefined` si la tabla no existe todavía. */
export async function fetchUltimaListaProgramada(): Promise<ListaProgramada | null | undefined> {
  const { data, error } = await supabase
    .from('precios_lista_programada')
    .select('*')
    .neq('estado', 'cancelada')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (esTablaFaltante(error)) return undefined;
  if (error) throw error;
  return data ? mapLista(data as Record<string, unknown>) : null;
}

/**
 * Programa la lista nueva (reemplaza la pendiente, si había). La función de la base agenda una sola
 * ejecución a la hora de inicio, que aplica la lista y se borra.
 */
export async function programarListaPrecios(lista: ListaPreciosNueva, vigenteDesdeIso: string): Promise<void> {
  const { error } = await supabase.rpc('programar_lista_precios', {
    p_lista: lista,
    p_vigente_desde: vigenteDesdeIso,
  });
  if (error) throw error;
}

export async function cancelarListaProgramada(id: string): Promise<void> {
  const { error } = await supabase.from('precios_lista_programada').update({ estado: 'cancelada' }).eq('id', id);
  if (error) throw error;
}

/** Costo de envío vigente por empresa/servicio (lo que se le cobra al cliente). */
export async function fetchCostosEnvioActivos(): Promise<Array<{ empresa: string; servicio: string; costo: number }>> {
  const { data, error } = await supabase
    .from('costos_de_envio')
    .select('empresa, servicio, costo, activo_desde')
    .eq('activo', true)
    .order('activo_desde', { ascending: false });
  if (error) throw error;
  const out = new Map<string, { empresa: string; servicio: string; costo: number }>();
  for (const r of data ?? []) {
    const k = `${r.empresa}|${r.servicio}`;
    if (!out.has(k)) out.set(k, { empresa: String(r.empresa), servicio: String(r.servicio), costo: Number(r.costo) || 0 });
  }
  return [...out.values()];
}
