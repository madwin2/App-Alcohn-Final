/**
 * Versiones de una muestra: cada «Guardar» del editor crea una fila nueva en
 * `mockup_solicitudes` (nunca pisa la anterior) con `validacion.muestra_id` =
 * id de la primera versión y `validacion.version` = 1, 2, 3… Junto a cada
 * versión se guarda el proyecto editable (`proyecto.json` + `base.png`: dibujo
 * de píxeles, capas y datos) para poder abrirla tal cual.
 */
import { supabase } from '@/lib/supabase/client';
import type { MockupSolicitudRow } from '@/lib/supabase/services/mockupSolicitudes.service';
import type { Capa } from './capas';
import type { Placement } from './inkDoc';
import type { MuestraMeta } from './muestrasStore';

export const FORMATO_PROYECTO = 1;

export interface ProyectoMuestra {
  formato: number;
  width: number;
  height: number;
  placement: Placement;
  originalName: string;
  capas: Capa[];
  meta: Pick<MuestraMeta, 'nombre' | 'whatsapp' | 'materiales' | 'productos' | 'medidaModo' | 'anchoCm' | 'medidaActiva' | 'enviar' | 'usoIa'>;
}

export interface ValidacionVersion {
  muestra_id?: string;
  version?: number;
  version_de?: string | null;
  proyecto?: { json_url: string; base_url: string; formato: number };
  muestras?: Array<{ label: string; url: string }>;
}

export const validacionDe = (row: Pick<MockupSolicitudRow, 'validacion'>) => (row.validacion ?? {}) as ValidacionVersion;

/** Id que agrupa las versiones (las muestras viejas son su propia versión 1). */
export const muestraIdDe = (row: Pick<MockupSolicitudRow, 'id' | 'validacion'>) => validacionDe(row).muestra_id ?? row.id;
export const versionDe = (row: Pick<MockupSolicitudRow, 'validacion'>) => validacionDe(row).version ?? 1;

export interface VersionMuestra {
  row: MockupSolicitudRow;
  version: number;
  autor: string | null;
  /** Imagen para mostrar (la primera muestra, o cuero/madera, o el dibujo). */
  thumb: string | null;
  editable: boolean;
}

async function nombresDe(ids: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return map;
  const { data } = await supabase.from('solicitudes_registro').select('user_id, nombre, apellido, email').in('user_id', unique);
  for (const u of data ?? []) {
    const name = u.nombre && u.apellido ? `${u.nombre} ${u.apellido}` : u.nombre || u.apellido || u.email || null;
    if (name && u.user_id) map.set(u.user_id as string, name);
  }
  return map;
}

/** Todas las versiones de una muestra, de la primera a la última. */
export async function listarVersiones(muestraId: string): Promise<VersionMuestra[]> {
  const { data, error } = await supabase
    .from('mockup_solicitudes')
    .select('*')
    .or(`id.eq.${muestraId},validacion->>muestra_id.eq.${muestraId}`)
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as MockupSolicitudRow[];
  const nombres = await nombresDe(rows.map((r) => r.creado_por ?? ''));
  return rows
    .map((row) => {
      const v = validacionDe(row);
      return {
        row,
        version: v.version ?? 1,
        autor: row.creado_por ? (nombres.get(row.creado_por) ?? null) : null,
        thumb: v.muestras?.[0]?.url ?? row.mockup_cuero_url ?? row.mockup_madera_url ?? row.imagen_optimizada_url ?? null,
        editable: Boolean(v.proyecto?.json_url),
      };
    })
    .sort((a, b) => a.version - b.version || a.row.created_at.localeCompare(b.row.created_at));
}

/** Número de la próxima versión de una muestra. */
export async function proximaVersion(muestraId: string): Promise<number> {
  const vs = await listarVersiones(muestraId);
  return vs.reduce((m, v) => Math.max(m, v.version), 0) + 1;
}
