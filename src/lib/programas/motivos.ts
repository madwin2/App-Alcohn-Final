import type { FabricationState } from '@/lib/types/index';

/** Por qué un sello del programa no se hace en esta corrida. */
export const MOTIVOS_NO_SE_HACE: Record<string, string> = {
  FALTA_MATERIAL: 'Falta material',
  ERROR_EN_EL_VECTOR: 'Error en el vector',
  ERROR_EN_LA_MEDIDA: 'Error en la medida',
  ERROR_EN_PROGRAMACION_ASPIRE: 'Error en la programación de Aspire',
  OTRO: 'Otro',
};

/** Por qué un sello salió mal. Mismos códigos que `registrar_rehacer` (hoja de Errores), sin los reclamos del cliente. */
export const MOTIVOS_ERROR: Record<string, string> = {
  ERROR_DETECTADO_EN_MAQUINA: 'Error detectado en máquina',
  ERROR_EN_LA_MEDIDA: 'Error en la medida',
  ERROR_EN_EL_VECTOR: 'Error en el vector',
  ERROR_EN_PROGRAMACION_ASPIRE: 'Error en la programación de Aspire',
  OTRO: 'Otro',
};

export interface Motivo { motivo: string; descripcion: string }
export const SIN_MOTIVO: Motivo = { motivo: '', descripcion: '' };

/** «Otro» exige contar qué pasó. */
export const motivoCompleto = (m: Motivo | undefined) => !!m?.motivo && (m.motivo !== 'OTRO' || !!m.descripcion.trim());

export const labelMotivo = (motivo: string) => MOTIVOS_NO_SE_HACE[motivo] ?? MOTIVOS_ERROR[motivo] ?? motivo;

/** Estado de un sello del programa; con motivo si salió mal. */
export interface StampStateAssignment {
  stampId: string;
  state: FabricationState;
  motivo?: string;
  descripcion?: string;
}

/** Los sellos para rehacer con el mismo motivo se registran juntos (un solo aviso por pedido). */
export function groupRehacer(assignments: StampStateAssignment[]) {
  const groups = new Map<string, { motivo: string; descripcion: string; selloIds: string[] }>();
  for (const a of assignments) {
    if (a.state !== 'REHACER' || !a.motivo) continue;
    const descripcion = a.descripcion?.trim() ?? '';
    const key = `${a.motivo}|${descripcion}`;
    const g = groups.get(key) ?? { motivo: a.motivo, descripcion, selloIds: [] };
    g.selloIds.push(a.stampId);
    groups.set(key, g);
  }
  return [...groups.values()];
}
