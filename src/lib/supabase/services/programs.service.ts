import { supabase } from '../client';
import { readMecanizado } from '@/lib/pedidos/mecanizadoPersonalizado';
import {
  FabricationState,
  PlanchuelaSize,
  Program,
  ProgramLifecycleState,
  ProgramMachineType,
  ProgramStamp,
  StampSize,
} from '../../types/index';
import { Database } from '../types';
import { todayArgentinaDateKey } from '../../utils/argentinaDate';
import {
  accumulateDesignByPlanchuela,
  accumulateLengthByPlanchuela,
  stampDesignLengthMm,
  validatePlanchuelaDesignFit,
  DEFAULT_PERDIDA_CORTE_CM,
  getMaxLengthMmForMachine,
  LARGO_MAXIMO_PLANCHUELA_MM,
  resolvePlanchuelaRef,
  stampLengthAlongMm,
  type StampDimsForMaterial,
} from '../../programas/material';
import { deriveLifecycleFromStamps } from '../../programas/lifecycle';
import { groupRehacer, type StampStateAssignment } from '../../programas/motivos';
import { registrarRehacer } from './rehacer.service';
import { nextAutoProgramName } from '../../programas/programName';
import {
  ELIGIBLE_FAB_STATES,
  canAutoTransferRehacerFromOtherProgram,
  isAvailableForNewProgram,
  isEligibleStampForMachine,
} from '../../programas/eligibility';
import { fetchLatestFabricacionParams } from './fabricacionParametros.service';
import { getOrderItemDisplayName } from '../../utils/itemDisplayName';
import { notifySellosHechos, notifySellosNoImportados } from '@/lib/notificaciones/events';
import { Crv3dInfo, Crv3dParseError, parseCrv3d } from '../../programas/crv3d';
import JSZip from 'jszip';

type ProgramaRow = Database['public']['Tables']['programa']['Row'];
type SelloRow = Database['public']['Tables']['sellos']['Row'];

export class ProgramServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProgramServiceError';
  }
}

async function assertLegacyPreparationFlow(programId: string): Promise<void> {
  const { data, error } = await supabase.from('programa_preparacion').select('programa_id').eq('programa_id', programId).maybeSingle();
  if (error && !['42P01', 'PGRST205'].includes(error.code)) throw error;
  if (data) throw new ProgramServiceError('Este programa usa preparación visual. Sincronizalo desde el gadget actualizado de Aspire para validar su revisión y subir el archivo.');
}

const mapFabricationState = (estado: string | null | undefined): FabricationState => {
  const mapping: Record<string, FabricationState> = {
    'Sin Hacer': 'SIN_HACER',
    Haciendo: 'HACIENDO',
    Hecho: 'HECHO',
    Verificado: 'VERIFICAR',
    Verificar: 'VERIFICAR',
    Rehacer: 'REHACER',
    Retocar: 'RETOCAR',
    Programado: 'PROGRAMADO',
    Prioridad: 'SIN_HACER',
  };
  return estado ? mapping[estado] || 'SIN_HACER' : 'SIN_HACER';
};

const mapFabricationStateToDB = (estado: FabricationState): string => {
  const mapping: Record<FabricationState, string> = {
    SIN_HACER: 'Sin Hacer',
    HACIENDO: 'Haciendo',
    HECHO: 'Hecho',
    VERIFICAR: 'Verificar',
    REHACER: 'Rehacer',
    RETOCAR: 'Retocar',
    PROGRAMADO: 'Programado',
  };
  return mapping[estado] || 'Sin Hacer';
};

const mapStampType = (tipo: string | null): ProgramStamp['stampType'] => {
  const mapping: Record<string, ProgramStamp['stampType']> = {
    Clasico: 'CLASICO',
    '3mm': '3MM',
    Lacre: 'LACRE',
    Alimento: 'ALIMENTO',
    ABC: 'ABC',
    Personalizado: 'PERSONALIZADO',
  };
  return tipo ? mapping[tipo] || 'CLASICO' : 'CLASICO';
};

const mapMachine = (maquina: string | null | undefined): ProgramMachineType => {
  const mapping: Record<string, ProgramMachineType> = {
    C: 'C',
    G: 'G',
    XL: 'XL',
    ABC: 'ABC',
    Circular: 'C',
  };
  return maquina ? mapping[maquina] || 'C' : 'C';
};

const aspireForMachine = (
  machine: ProgramMachineType,
): 'Aspire C' | 'Aspire G' | 'Aspire XL' | null => {
  if (machine === 'C') return 'Aspire C';
  if (machine === 'G') return 'Aspire G';
  if (machine === 'XL') return 'Aspire XL';
  return null;
};

const aspireCheckForMachine = (
  machine: ProgramMachineType,
): 'Aspire C Check' | 'Aspire G Check' | 'Aspire XL Check' | null => {
  if (machine === 'C') return 'Aspire C Check';
  if (machine === 'G') return 'Aspire G Check';
  if (machine === 'XL') return 'Aspire XL Check';
  return null;
};

/** Actualiza estado_aspire de todos los sellos del programa (p. ej. al verificar / desverificar). */
async function setAspireStateForProgramStamps(
  programId: string,
  estadoAspire: string | null,
): Promise<void> {
  const { error } = await supabase
    .from('sellos')
    .update({
      estado_aspire: estadoAspire,
      updated_at: new Date().toISOString(),
    } as any)
    .eq('programa_id', programId);

  if (error) throw error;
}

async function loadMaterialParams(): Promise<{
  perdidaCorteCm: number;
  maxMm: Partial<Record<'C' | 'G' | 'XL', number>>;
}> {
  try {
    const latest = await fetchLatestFabricacionParams();
    const raw = (latest?.params || {}) as Record<string, number>;
    return {
      perdidaCorteCm:
        typeof raw.selloPerdidaCorteCm === 'number' ? raw.selloPerdidaCorteCm : DEFAULT_PERDIDA_CORTE_CM,
      maxMm: {
        C:
          typeof (raw as any).largoMaximoPlanchuelaMm_C === 'number'
            ? (raw as any).largoMaximoPlanchuelaMm_C
            : LARGO_MAXIMO_PLANCHUELA_MM.C,
        G:
          typeof (raw as any).largoMaximoPlanchuelaMm_G === 'number'
            ? (raw as any).largoMaximoPlanchuelaMm_G
            : LARGO_MAXIMO_PLANCHUELA_MM.G,
        XL:
          typeof (raw as any).largoMaximoPlanchuelaMm_XL === 'number'
            ? (raw as any).largoMaximoPlanchuelaMm_XL
            : LARGO_MAXIMO_PLANCHUELA_MM.XL,
      },
    };
  } catch {
    return { perdidaCorteCm: DEFAULT_PERDIDA_CORTE_CM, maxMm: { ...LARGO_MAXIMO_PLANCHUELA_MM } };
  }
}

function stampDimsFromSello(sello: {
  ancho_real?: number | string | null;
  largo_real?: number | string | null;
  ancho_fabricacion_mm?: number | string | null;
  largo_fabricacion_mm?: number | string | null;
  tipo_planchuela?: number | string | null;
}): StampDimsForMaterial {
  return {
    anchoRealCm: sello.ancho_real != null ? Number(sello.ancho_real) : null,
    largoRealCm: sello.largo_real != null ? Number(sello.largo_real) : null,
    anchoFabricacionMm: sello.ancho_fabricacion_mm != null ? Number(sello.ancho_fabricacion_mm) : null,
    largoFabricacionMm: sello.largo_fabricacion_mm != null ? Number(sello.largo_fabricacion_mm) : null,
    tipoPlanchuela: sello.tipo_planchuela != null ? (Number(sello.tipo_planchuela) as PlanchuelaSize) : null,
  };
}

function mapSelloToProgramStamp(sello: SelloRow, perdidaCorteCm: number): ProgramStamp {
  const anchoCm = sello.ancho_real != null ? Number(sello.ancho_real) : null;
  const largoCm = sello.largo_real != null ? Number(sello.largo_real) : null;
  const anchoFabricacionMm = sello.ancho_fabricacion_mm != null ? Number(sello.ancho_fabricacion_mm) : null;
  const largoFabricacionMm = sello.largo_fabricacion_mm != null ? Number(sello.largo_fabricacion_mm) : null;
  const dims = stampDimsFromSello(sello);

  return {
    id: sello.id,
    designName: sello.diseno || 'Sin diseño',
    widthMm: anchoFabricacionMm ?? (anchoCm != null ? anchoCm * 10 : 50),
    heightMm: largoFabricacionMm ?? (largoCm != null ? largoCm * 10 : 30),
    fabricationWidthMm: anchoFabricacionMm,
    fabricationHeightMm: largoFabricacionMm,
    stampType: mapStampType(sello.tipo),
    ...(sello.tipo === 'Personalizado'
      ? { mecanizado: readMecanizado((sello.item_config as Record<string, unknown> | null)?.mecanizado) }
      : {}),
    previewUrl: sello.archivo_vector_preview || sello.foto_sello || undefined,
    vectorPreviewUrl: sello.archivo_vector_preview || undefined,
    photoUrl: sello.foto_sello || undefined,
    notes: sello.nota || null,
    isPriority: Boolean((sello as any).es_prioritario) || sello.estado_fabricacion === 'Prioridad',
    orderDate: sello.fecha
      ? typeof sello.fecha === 'string'
        ? sello.fecha.slice(0, 10)
        : (sello.fecha as any)?.toISOString?.()?.slice(0, 10)
      : undefined,
    deadlineAt: sello.fecha_limite || undefined,
    createdAt: sello.created_at || undefined,
    tipoPlanchuela: resolvePlanchuelaRef(dims),
    anchoRealCm: anchoCm,
    largoRealCm: largoCm,
    fabricationState: mapFabricationState(sello.estado_fabricacion),
    previousFabricationState: (sello as any).estado_fabricacion_previo
      ? mapFabricationState((sello as any).estado_fabricacion_previo)
      : null,
    machine: sello.maquina ? mapMachine(sello.maquina) : null,
    lengthAlongMm: stampLengthAlongMm(dims, perdidaCorteCm),
  };
}

export type ProgramEventTipo =
  | 'CREADO'
  | 'BLOQUEADO'
  | 'DESBLOQUEADO'
  | 'VERIFICADO'
  | 'DESVERIFICADO'
  | 'DESCARGADO'
  | 'ESTADO_CAMBIADO'
  | 'SELLO_AGREGADO'
  | 'SELLO_QUITADO'
  | 'ASPIRE_SUBIDO'
  | 'SINCRONIZADO'
  | 'SELLO_NO_IMPORTADO'
  | 'SELLO_BORRADO_EN_MAQUINA'
  | 'TRAYECTORIAS_SUBIDAS';

export type ProgramEvent = {
  id: string;
  programaId: string;
  tipo: ProgramEventTipo;
  detalle: Record<string, unknown> | null;
  usuarioEmail: string | null;
  createdAt: string;
};

async function currentUserEmail(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getUser();
    return data.user?.email ?? null;
  } catch {
    return null;
  }
}

async function logProgramEvent(
  programId: string,
  tipo: ProgramEventTipo,
  detalle?: Record<string, unknown> | null,
): Promise<void> {
  try {
    const usuario_email = await currentUserEmail();
    const { error } = await supabase.from('programa_eventos').insert({
      programa_id: programId,
      tipo,
      detalle: detalle ?? null,
      usuario_email,
    } as any);
    if (error) {
      console.error('[programa_eventos] no se pudo registrar', { programId, tipo, error });
    }
  } catch (e) {
    console.error('[programa_eventos] no se pudo registrar', { programId, tipo, e });
  }
}

async function maybeRenameProgram(
  programId: string,
  nombre: string | null | undefined,
  fecha: string | null | undefined,
  maquina: string | null | undefined,
  stampCount: number,
): Promise<void> {
  if (!fecha) return;
  const next = nextAutoProgramName(nombre, {
    date: fecha,
    machine: mapMachine(maquina),
    stampCount,
  });
  if (!next || next === nombre) return;
  const { error } = await supabase.from('programa').update({ nombre: next } as any).eq('id', programId);
  if (error) console.error('[programas] no se pudo actualizar el nombre', { programId, error });
}

export const getProgramEvents = async (programId: string): Promise<ProgramEvent[]> => {
  const { data, error } = await supabase
    .from('programa_eventos')
    .select('id, programa_id, tipo, detalle, usuario_email, created_at')
    .eq('programa_id', programId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('[programa_eventos] no se pudo leer', { programId, error });
    return [];
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    programaId: row.programa_id,
    tipo: row.tipo as ProgramEventTipo,
    detalle: (row.detalle as Record<string, unknown> | null) ?? null,
    usuarioEmail: row.usuario_email ?? null,
    createdAt: row.created_at,
  }));
};

function pickPrimaryLength(lengths: Program['lengthByPlanchuela']): StampSize {
  const order: StampSize[] = [63, 38, 25, 19, 12];
  for (const ref of order) {
    if ((lengths[ref] || 0) > 0) return ref;
  }
  return 63;
}

function lengthsToDbColumns(lengths: Program['lengthByPlanchuela']) {
  return {
    largo_usado_63: lengths[63] ?? null,
    largo_usado_38: lengths[38] ?? null,
    largo_usado_25: lengths[25] ?? null,
    largo_usado_19: lengths[19] ?? null,
    largo_usado_12: lengths[12] ?? null,
  };
}

function mapProgramaToProgram(
  programa: ProgramaRow,
  sellos: SelloRow[],
  perdidaCorteCm: number,
): Program {
  const stamps = sellos.map((s) => mapSelloToProgramStamp(s, perdidaCorteCm));
  const lengthByPlanchuela = accumulateLengthByPlanchuela(
    stamps.map((s) => ({
      anchoRealCm: s.anchoRealCm,
      largoRealCm: s.largoRealCm,
      fabricationWidthMm: s.fabricationWidthMm,
      fabricationHeightMm: s.fabricationHeightMm,
      tipoPlanchuela: s.tipoPlanchuela,
    })),
    perdidaCorteCm,
  );

  const bloqueado = Boolean((programa as any).bloqueado);
  const baseEstado = ((programa as any).estado_programa || 'BORRADOR') as ProgramLifecycleState;
  const estadoPrograma = deriveLifecycleFromStamps(baseEstado, bloqueado, stamps);

  return {
    id: programa.id,
    name: programa.nombre,
    description: (programa as any).descripcion || '',
    version: '1.0.0',
    status: 'active',
    category: 'PRODUCTION',
    machine: mapMachine(programa.maquina),
    stampCount: programa.cantidad_sellos || stamps.length,
    productionDate: programa.fecha || todayArgentinaDateKey(),
    notes: (programa as any).descripcion || undefined,
    fabricationState: mapFabricationState(programa.estado_fabricacion),
    isVerified: programa.verificado || false,
    stamps,
    lengthUsed: pickPrimaryLength(lengthByPlanchuela),
    lengthByPlanchuela,
    estadoPrograma,
    bloqueado,
    dirty: Boolean((programa as any).dirty ?? true),
    archivoZipUrl: (programa as any).archivo_zip_url ?? null,
    archivoZipGeneradoAt: (programa as any).archivo_zip_generado_at ?? null,
    archivoAspireUrl: (programa as any).archivo_aspire_url ?? null,
    archivoAspireNombre: (programa as any).archivo_aspire_nombre ?? null,
    archivoAspireSubidoAt: (programa as any).archivo_aspire_subido_at ?? null,
    previewUrl: (programa as any).preview_url ?? null,
    syncAt: (programa as any).sync_at ?? null,
    syncOrigen: (programa as any).sync_origen ?? null,
    syncPayload: ((programa as any).sync_payload as Record<string, unknown> | null) ?? null,
    createdAt: programa.created_at || new Date().toISOString(),
    lastUpdated: programa.updated_at || new Date().toISOString(),
    createdBy: 'system',
    tags: [],
    settings: {},
  };
}

async function assertProgramEditable(programId: string): Promise<ProgramaRow> {
  const { data, error } = await supabase.from('programa').select('*').eq('id', programId).single();
  if (error || !data) throw new ProgramServiceError('Programa no encontrado');

  const bloqueado = Boolean((data as any).bloqueado);

  if (bloqueado) {
    throw new ProgramServiceError(
      'El programa está bloqueado. Desbloquealo antes de editarlo.',
    );
  }

  return data;
}

async function markProgramDirtyAfterEdit(programId: string, hadZip: boolean): Promise<void> {
  const update: Record<string, unknown> = {
    dirty: true,
    updated_at: new Date().toISOString(),
  };
  if (hadZip) {
    update.estado_programa = 'BORRADOR';
  } else {
    const { data } = await supabase
      .from('programa')
      .select('estado_programa')
      .eq('id', programId)
      .maybeSingle();
    if ((data as any)?.estado_programa === 'LISTO') {
      update.estado_programa = 'BORRADOR';
    }
  }
  await supabase.from('programa').update(update as any).eq('id', programId);
}

async function recalculateAndPersistLengths(programId: string, perdidaCorteCm: number): Promise<void> {
  const { data: sellos } = await supabase.from('sellos').select('*').eq('programa_id', programId);
  const lengths = accumulateLengthByPlanchuela(
    (sellos || []).map((s) => stampDimsFromSello(s)),
    perdidaCorteCm,
  );

  await supabase
    .from('programa')
    .update({
      ...lengthsToDbColumns(lengths),
      cantidad_sellos: sellos?.length ?? 0,
      updated_at: new Date().toISOString(),
    } as any)
    .eq('id', programId);
}

/** Los filtros `.in()` viajan en la URL: se parten para no pasar su largo máximo. */
const IN_CHUNK = 120;
const chunks = <T,>(list: T[]) => Array.from({ length: Math.ceil(list.length / IN_CHUNK) }, (_, i) => list.slice(i * IN_CHUNK, (i + 1) * IN_CHUNK));

/**
 * Programas terminados que siguen llegando con la lista de trabajo. Los más
 * viejos quedan en el historial (`getFinishedProgramsPage`) para que la
 * pantalla no cargue todos los programas de la historia.
 */
export const FINISHED_PROGRAMS_WINDOW_DAYS = 14;

/** Arma los programas con sus sellos y las fechas de inicio/fin de fabricación. */
async function hydratePrograms(programas: ProgramaRow[]): Promise<Program[]> {
  const validPrograms = programas.filter((p) => p.nombre && p.nombre.trim() !== '');
  if (!validPrograms.length) return [];
  const { perdidaCorteCm } = await loadMaterialParams();

  const sellos: SelloRow[] = [];
  for (const ids of chunks(validPrograms.map((p) => p.id))) {
    const { data, error } = await supabase.from('sellos').select('*').in('programa_id', ids);
    if (error) throw error;
    sellos.push(...(data ?? []));
  }

  const sellosPorPrograma = new Map<string, SelloRow[]>();
  sellos.forEach((sello) => {
    if (!sello.programa_id) return;
    const lista = sellosPorPrograma.get(sello.programa_id) || [];
    lista.push(sello);
    sellosPorPrograma.set(sello.programa_id, lista);
  });

  const programs = validPrograms.map((programa) =>
    mapProgramaToProgram(programa, sellosPorPrograma.get(programa.id) || [], perdidaCorteCm),
  );

  // Inicio y fin de fabricación desde el historial de estados (solo de los que fabricaron algo).
  const started = new Map<string, string>(), finished = new Map<string, string>();
  const fabIds = programs.filter((p) => p.estadoPrograma === 'EN_FABRICACION' || p.estadoPrograma === 'FINALIZADO').flatMap((p) => p.stamps.map((s) => s.id));
  for (const ids of chunks(fabIds)) {
    const { data, error } = await supabase
      .from('estado_historial')
      .select('sello_id, estado_nuevo, changed_at')
      .eq('campo', 'estado_fabricacion')
      .in('estado_nuevo', ['Haciendo', 'Hecho', 'Verificar'])
      .in('sello_id', ids);
    if (error) { console.error('[programas] no se pudo leer el historial de fabricación', error); break; }
    for (const h of data ?? []) {
      const target = h.estado_nuevo === 'Haciendo' ? started : finished;
      const prev = target.get(h.sello_id as string);
      if (!prev || prev < (h.changed_at as string)) target.set(h.sello_id as string, h.changed_at as string);
    }
  }
  const latest = (p: Program, m: Map<string, string>) => p.stamps.reduce<string | null>((max, s) => {
    const at = m.get(s.id);
    return at && (!max || at > max) ? at : max;
  }, null);
  for (const p of programs) {
    p.fabricationStartedAt = latest(p, started);
    p.finishedAt = p.estadoPrograma === 'FINALIZADO' ? latest(p, finished) ?? p.lastUpdated : null;
  }
  return programs;
}

export const getPrograms = async (): Promise<Program[]> => {
  const since = new Date(Date.now() - FINISHED_PROGRAMS_WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
  const { data: programas, error: programasError } = await supabase
    .from('programa')
    .select('*')
    .not('nombre', 'is', null)
    .neq('nombre', '')
    // Todo lo que no terminó + lo terminado de las últimas semanas.
    .or(`estado_programa.is.null,estado_programa.neq.FINALIZADO,fecha.gte.${since}`)
    .order('fecha', { ascending: false });

  if (programasError) throw programasError;
  if (!programas?.length) return [];

  const programs = await hydratePrograms(programas);
  const validPrograms = programas.filter((p) => p.nombre && p.nombre.trim() !== '');

  const persistTasks = programs.flatMap((program, index) => {
    const stored = ((validPrograms[index] as any).estado_programa || 'BORRADOR') as ProgramLifecycleState;
    if (
      program.estadoPrograma !== stored
      && (program.estadoPrograma === 'EN_FABRICACION' || program.estadoPrograma === 'FINALIZADO')
      && stored !== 'BLOQUEADO'
    ) {
      return [
        supabase
          .from('programa')
          .update({ estado_programa: program.estadoPrograma } as any)
          .eq('id', program.id)
          .then(({ error }) => {
            if (error) {
              console.error('[programas] no se pudo persistir estado_programa', {
                id: program.id,
                estado: program.estadoPrograma,
                error,
              });
            }
          }),
      ];
    }
    return [];
  });

  await Promise.allSettled(persistTasks);
  return programs;
};

export interface FinishedProgramsPage {
  programs: Program[];
  /** Total de terminados que cumplen el filtro (para «Cargar más»). */
  total: number;
}

/**
 * Historial de programas terminados, de a una página y del más nuevo al más
 * viejo. Los programas nunca se borran: quedan para saber en qué corrida se
 * hizo (o falló) cada sello (Q-PROG-009).
 */
export const getFinishedProgramsPage = async (opts: {
  machine?: ProgramMachineType | null;
  search?: string;
  offset?: number;
  limit?: number;
} = {}): Promise<FinishedProgramsPage> => {
  const offset = opts.offset ?? 0, limit = opts.limit ?? 30;
  let query = supabase
    .from('programa')
    .select('*', { count: 'exact' })
    .eq('estado_programa', 'FINALIZADO')
    .not('nombre', 'is', null)
    .neq('nombre', '');
  if (opts.machine) query = query.eq('maquina', opts.machine);
  const q = opts.search?.trim().replace(/[%,()]/g, ' ');
  if (q) query = query.ilike('nombre', `%${q}%`);
  const { data, error, count } = await query
    .order('fecha', { ascending: false })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) throw error;
  return { programs: await hydratePrograms(data ?? []), total: count ?? 0 };
};

export const getProgramById = async (programId: string): Promise<Program | null> => {
  const { perdidaCorteCm } = await loadMaterialParams();

  const { data: programa, error } = await supabase
    .from('programa')
    .select('*')
    .eq('id', programId)
    .single();

  if (error) throw error;
  if (!programa) return null;

  const { data: sellos } = await supabase.from('sellos').select('*').eq('programa_id', programId);
  return mapProgramaToProgram(programa, sellos || [], perdidaCorteCm);
};

export const createProgram = async (program: Partial<Program>): Promise<Program> => {
  const { perdidaCorteCm, maxMm } = await loadMaterialParams();
  const machine = (program.machine || 'C') as ProgramMachineType;
  const stampIds = (program.stamps || []).map((s) => s.id).filter(Boolean);

  if (stampIds.length > 0) {
    const { data: sellosCheck, error: checkErr } = await supabase
      .from('sellos')
      .select('*')
      .in('id', stampIds);
    if (checkErr) throw checkErr;

    const dimsList = (sellosCheck || []).map((s) => stampDimsFromSello(s));
    // Alta inicial: ir sumando de a uno con el mismo criterio que la mesa (POL-097).
    const running = accumulateDesignByPlanchuela([]);
    for (const dims of dimsList) {
      const ref = resolvePlanchuelaRef(dims);
      const extra = stampDesignLengthMm(dims);
      if (!ref || extra <= 0) continue;
      const errMsg = validatePlanchuelaDesignFit({
        machine,
        tipoPlanchuela: ref,
        currentDesignMm: running.lengths[ref] || 0,
        currentCount: running.counts[ref] || 0,
        extraDesignMm: extra,
        maxOverrides: maxMm,
      });
      if (errMsg) throw new ProgramServiceError(errMsg);
      running.lengths[ref] = (running.lengths[ref] || 0) + extra;
      running.counts[ref] = (running.counts[ref] || 0) + 1;
    }
  }

  const programaData: Record<string, unknown> = {
    nombre: program.name || 'Nuevo Programa',
    fecha: program.productionDate || todayArgentinaDateKey(),
    maquina: machine,
    estado_fabricacion: 'Sin Hacer',
    verificado: program.isVerified || false,
    descripcion: program.description || null,
    bloqueado: false,
    dirty: true,
    estado_programa: 'BORRADOR',
    ...lengthsToDbColumns({}),
  };

  const { data: nuevoPrograma, error } = await supabase
    .from('programa')
    .insert(programaData as any)
    .select()
    .single();

  if (error) throw error;

  await logProgramEvent(nuevoPrograma.id, 'CREADO', {
    nombre: nuevoPrograma.nombre,
    maquina: machine,
    sellos: stampIds.length,
  });

  if (stampIds.length > 0) {
    await addStampsToProgram(nuevoPrograma.id, stampIds, { skipEditableCheck: true });
  }

  const created = await getProgramById(nuevoPrograma.id);
  if (!created) throw new ProgramServiceError('No se pudo leer el programa creado');
  return created;
};

export const updateProgram = async (
  programId: string,
  updates: Partial<Program>,
): Promise<Program> => {
  const updateData: Record<string, unknown> = { updated_at: new Date().toISOString() };

  if (updates.name !== undefined) updateData.nombre = updates.name;
  if (updates.productionDate !== undefined) updateData.fecha = updates.productionDate;
  if (updates.machine !== undefined) updateData.maquina = updates.machine;
  if (updates.description !== undefined) updateData.descripcion = updates.description || null;
  if (updates.isVerified !== undefined) updateData.verificado = updates.isVerified;
  if (updates.fabricationState !== undefined) {
    updateData.estado_fabricacion = mapFabricationStateToDB(updates.fabricationState);
  }

  const { error } = await supabase.from('programa').update(updateData as any).eq('id', programId);
  if (error) throw error;

  if (updates.isVerified !== undefined) {
    const { data: progForAspire } = await supabase
      .from('programa')
      .select('maquina')
      .eq('id', programId)
      .maybeSingle();
    const machine = mapMachine((progForAspire as any)?.maquina) as ProgramMachineType;
    const nextAspire = updates.isVerified
      ? aspireCheckForMachine(machine)
      : aspireForMachine(machine);
    if (nextAspire) {
      await setAspireStateForProgramStamps(programId, nextAspire);
    }
    await logProgramEvent(programId, updates.isVerified ? 'VERIFICADO' : 'DESVERIFICADO');
  }

  if (updates.productionDate !== undefined) {
    const { data: prog } = await supabase
      .from('programa')
      .select('nombre, fecha, maquina, cantidad_sellos, archivo_zip_url')
      .eq('id', programId)
      .maybeSingle();

    if (prog) {
      await maybeRenameProgram(
        programId,
        prog.nombre,
        (prog as any).fecha,
        (prog as any).maquina,
        prog.cantidad_sellos || 0,
      );
      await markProgramDirtyAfterEdit(programId, Boolean((prog as any).archivo_zip_url));
    }
  }

  const result = await getProgramById(programId);
  if (!result) throw new ProgramServiceError('Programa no encontrado tras actualizar');
  return result;
};

/** Cambia el estado de fabricación de todos los sellos del programa (cascada). Disponible aunque el programa esté bloqueado o en fabricación. */
export const setFabricationStateForProgram = async (
  programId: string,
  state: FabricationState,
): Promise<Program> => {
  let pendingHechoIds: string[] = [];
  if (state === 'HECHO') {
    const { data: prev } = await supabase
      .from('sellos')
      .select('id, estado_fabricacion')
      .eq('programa_id', programId);
    pendingHechoIds = (prev ?? [])
      .filter((s) => s.estado_fabricacion !== 'Hecho')
      .map((s) => s.id as string);
  }

  // Aspire solo aplica en "Programado": al pasar a Haciendo/Hecho/Rehacer hay que limpiarlo
  // (igual que en Producción). Si no, el chip Aspire en Producción tapa el estado nuevo.
  const { data: updatedRows, error } = await supabase
    .from('sellos')
    .update({
      estado_fabricacion: mapFabricationStateToDB(state),
      estado_aspire: null,
      ...(state === 'REHACER' ? { es_prioritario: true } : {}),
      updated_at: new Date().toISOString(),
    } as any)
    .eq('programa_id', programId)
    .select('id');

  if (error) throw error;
  if (!updatedRows?.length) {
    throw new ProgramServiceError('No se pudieron actualizar los sellos del programa');
  }

  const { error: programError } = await supabase
    .from('programa')
    .update({
      estado_fabricacion: mapFabricationStateToDB(state),
      updated_at: new Date().toISOString(),
    } as any)
    .eq('id', programId);
  if (programError) throw programError;

  if (state === 'HECHO' && pendingHechoIds.length > 0) {
    if (pendingHechoIds.length === 1) {
      const { data: row } = await supabase
        .from('sellos')
        .select('id, diseno, item_type, item_config, orden_id, ordenes ( clientes ( nombre, apellido ) )')
        .eq('id', pendingHechoIds[0])
        .maybeSingle();
      if (row) {
        const orden = Array.isArray(row.ordenes) ? row.ordenes[0] : row.ordenes;
        const clientes = orden && typeof orden === 'object' ? (orden as { clientes?: unknown }).clientes : null;
        const cliente = Array.isArray(clientes) ? clientes[0] : clientes;
        const c = cliente as { nombre?: string | null; apellido?: string | null } | null;
        notifySellosHechos({
          count: 1,
          ordenId: row.orden_id as string,
          selloId: row.id as string,
          clienteNombre: `${c?.nombre ?? ''} ${c?.apellido ?? ''}`.trim(),
          diseno: getOrderItemDisplayName({
            designName: (row.diseno as string) || '',
            itemType: (row.item_type as 'SELLO') || 'SELLO',
            itemConfig: (row.item_config as Record<string, unknown> | null) ?? undefined,
          }),
        });
      }
    } else {
      notifySellosHechos({ count: pendingHechoIds.length });
    }
  }

  await logProgramEvent(programId, 'ESTADO_CAMBIADO', { estado: state });

  const result = await getProgramById(programId);
  if (!result) throw new ProgramServiceError('Programa no encontrado');
  return result;
};

export interface SelloNoSeHace {
  selloId: string;
  motivo: string;
  descripcion: string;
}

/**
 * Botón HACIENDO: pasa los sellos a Haciendo aunque el programa no haya pasado
 * por Aspire. Los que no se hacen salen del programa con su motivo. Todo o
 * nada, en la base (`programa_marcar_haciendo`).
 */
export const startProgram = async (
  programId: string,
  haciendo: string[],
  noSeHacen: SelloNoSeHace[],
): Promise<Program> => {
  const { error } = await supabase.rpc('programa_marcar_haciendo' as any, {
    p_programa_id: programId,
    p_haciendo: haciendo,
    p_no_se_hacen: noSeHacen,
  } as any);
  if (error) throw new ProgramServiceError(error.message);

  if (noSeHacen.length) {
    const { perdidaCorteCm } = await loadMaterialParams();
    await recalculateAndPersistLengths(programId, perdidaCorteCm);
    const { data } = await supabase.from('programa').select('nombre, fecha, maquina').eq('id', programId).maybeSingle();
    await maybeRenameProgram(programId, data?.nombre, (data as any)?.fecha, (data as any)?.maquina, haciendo.length);
  }

  const result = await getProgramById(programId);
  if (!result) throw new ProgramServiceError('Programa no encontrado');
  return result;
};

/**
 * Asigna estado de fabricación por sello (p.ej. Hecho + algunos Rehacer/Retocar).
 * Rehacer con motivo va por `registrarRehacer`, como en Pedidos y Producción:
 * queda en Errores y se le avisa al cliente. El motivo de Retocar queda en el
 * historial del programa.
 */
export const setStampFabricationStates = async (
  programId: string,
  assignments: StampStateAssignment[],
): Promise<Program> => {
  if (!assignments.length) {
    const p = await getProgramById(programId);
    if (!p) throw new ProgramServiceError('Programa no encontrado');
    return p;
  }

  const now = new Date().toISOString();
  const rehacer = groupRehacer(assignments);
  const registrados = new Set(rehacer.flatMap((g) => g.selloIds));
  for (const { motivo, descripcion, selloIds } of rehacer) {
    await registrarRehacer({ selloIds, motivo, descripcion });
  }
  for (const { stampId, state } of assignments) {
    if (registrados.has(stampId)) continue;
    const { error } = await supabase
      .from('sellos')
      .update({
        estado_fabricacion: mapFabricationStateToDB(state),
        // Aspire solo aplica en Programado; al cambiar fabricación a mano por sello, limpiarlo.
        ...(state !== 'PROGRAMADO' ? { estado_aspire: null } : {}),
        ...(state === 'REHACER' ? { es_prioritario: true } : {}),
        updated_at: now,
      } as any)
      .eq('id', stampId)
      .eq('programa_id', programId);

    if (error) throw error;
  }

  const hechos = assignments.filter((a) => a.state === 'HECHO');
  if (hechos.length === 1) {
    const { data: row } = await supabase
      .from('sellos')
      .select('id, diseno, item_type, item_config, orden_id, ordenes ( clientes ( nombre, apellido ) )')
      .eq('id', hechos[0].stampId)
      .maybeSingle();
    if (row) {
      const orden = Array.isArray(row.ordenes) ? row.ordenes[0] : row.ordenes;
      const clientes = orden && typeof orden === 'object' ? (orden as { clientes?: unknown }).clientes : null;
      const cliente = Array.isArray(clientes) ? clientes[0] : clientes;
      const c = cliente as { nombre?: string | null; apellido?: string | null } | null;
      notifySellosHechos({
        count: 1,
        ordenId: row.orden_id as string,
        selloId: row.id as string,
        clienteNombre: `${c?.nombre ?? ''} ${c?.apellido ?? ''}`.trim(),
        diseno: getOrderItemDisplayName({
          designName: (row.diseno as string) || '',
          itemType: (row.item_type as 'SELLO') || 'SELLO',
          itemConfig: (row.item_config as Record<string, unknown> | null) ?? undefined,
        }),
      });
    }
  } else if (hechos.length > 1) {
    notifySellosHechos({ count: hechos.length });
  }

  await logProgramEvent(programId, 'ESTADO_CAMBIADO', {
    porSello: assignments.map((a) => ({
      stampId: a.stampId,
      estado: a.state,
      ...(a.motivo ? { motivo: a.motivo, descripcion: a.descripcion?.trim() || null } : {}),
    })),
  });

  const result = await getProgramById(programId);
  if (!result) throw new ProgramServiceError('Programa no encontrado');
  return result;
};

export type RemoveStampRestoreMode = 'PREVIOUS' | 'NEW';

export const deleteProgram = async (
  programId: string,
  options?: {
    restoreMode?: RemoveStampRestoreMode;
    newFabricationState?: FabricationState;
  },
): Promise<void> => {
  const program = await getProgramById(programId);
  if (!program) throw new ProgramServiceError('Programa no encontrado');

  if (program.bloqueado) {
    throw new ProgramServiceError('Desbloqueá el programa antes de borrarlo.');
  }

  const restoreMode = options?.restoreMode || 'PREVIOUS';
  const releasedStampIds: string[] = [];

  for (const stamp of program.stamps) {
    await removeStampFromProgram(programId, stamp.id, {
      restoreMode,
      newFabricationState: options?.newFabricationState,
      skipEditableCheck: true,
      skipDirty: true,
    });
    releasedStampIds.push(stamp.id);
  }

  // Cascada: ningún sello liberado debe conservar la máquina del programa (C/G/XL).
  if (releasedStampIds.length > 0) {
    const { error: clearMachineErr } = await supabase
      .from('sellos')
      .update({
        maquina: null,
        updated_at: new Date().toISOString(),
      } as any)
      .in('id', releasedStampIds)
      .is('programa_id', null);

    if (clearMachineErr) {
      console.warn('No se pudo forzar limpieza de máquina al borrar programa:', clearMachineErr);
    }
  }

  // Por si quedó algún vínculo (carrera / fallo parcial)
  const { error: leftoverErr } = await supabase
    .from('sellos')
    .update({
      programa_id: null,
      maquina: null,
      estado_aspire: null,
      updated_at: new Date().toISOString(),
    } as any)
    .eq('programa_id', programId);

  if (leftoverErr) {
    console.warn('No se pudieron liberar sellos residuales del programa:', leftoverErr);
  }

  if (program.archivoZipUrl) {
    try {
      const pathMatch = program.archivoZipUrl.match(/programas-zip\/(.+)$/);
      if (pathMatch?.[1]) {
        await supabase.storage.from('programas-zip').remove([decodeURIComponent(pathMatch[1])]);
      }
    } catch (e) {
      console.warn('No se pudo borrar ZIP del storage:', e);
    }
  }

  const { error } = await supabase.from('programa').delete().eq('id', programId);
  if (error) throw error;
};

export const getEligibleStamps = async (opts: {
  machine: ProgramMachineType;
  excludeStampIds?: string[];
}): Promise<ProgramStamp[]> => {
  const { perdidaCorteCm } = await loadMaterialParams();

  // Sin programa, o Rehacer aún atado al programa donde falló (POL-017 / Q-PROG-009).
  const { data, error } = await supabase
    .from('sellos')
    .select('*')
    .eq('item_type', 'SELLO')
    .eq('estado_vectorizacion', 'VECTORIZADO')
    .not('archivo_vector_preview', 'is', null)
    .in('estado_fabricacion', ['Sin Hacer', 'Prioridad', 'Rehacer'])
    .or('programa_id.is.null,estado_fabricacion.eq.Rehacer');

  if (error) throw error;

  const exclude = new Set(opts.excludeStampIds || []);

  const rows = (data || []).filter(
    (s) => isAvailableForNewProgram(s) && isEligibleStampForMachine(s, opts.machine, exclude),
  );

  const failedProgramIds = [
    ...new Set(
      rows
        .filter((s) => s.estado_fabricacion === 'Rehacer' && s.programa_id)
        .map((s) => s.programa_id as string),
    ),
  ];

  const failedProgramNames = new Map<string, string>();
  if (failedProgramIds.length > 0) {
    const { data: programas } = await supabase
      .from('programa')
      .select('id, nombre')
      .in('id', failedProgramIds);
    for (const p of programas || []) {
      if (p.nombre) failedProgramNames.set(p.id, p.nombre);
    }
  }

  const filtered = rows.map((s) => {
    const stamp = mapSelloToProgramStamp(s, perdidaCorteCm);
    if (s.estado_fabricacion === 'Rehacer' && s.programa_id) {
      stamp.failedInProgramId = s.programa_id;
      stamp.failedInProgramName = failedProgramNames.get(s.programa_id) ?? null;
      stamp.isPriority = true;
    }
    return stamp;
  });

  filtered.sort((a, b) => {
    if (Boolean(a.isPriority) !== Boolean(b.isPriority)) return a.isPriority ? -1 : 1;
    // Más viejos primero (fecha de pedido ascendente)
    const oa = a.orderDate ? new Date(a.orderDate).getTime() : Number.POSITIVE_INFINITY;
    const ob = b.orderDate ? new Date(b.orderDate).getTime() : Number.POSITIVE_INFINITY;
    if (oa !== ob) return oa - ob;
    const ca = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const cb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return ca - cb;
  });

  return filtered;
};

/**
 * Saca un sello en Rehacer del programa donde falló para poder asignarlo a otro.
 * No exige que el programa viejo sea editable (puede estar bloqueado o "finalizado"
 * en UI); deja el evento SELLO_QUITADO con reason=transfer_rehacer (POL-017).
 */
async function detachRehacerStampFromOldProgram(opts: {
  stampId: string;
  fromProgramId: string;
  toProgramId: string;
  designName?: string | null;
}): Promise<void> {
  const { stampId, fromProgramId, toProgramId, designName } = opts;

  const { error } = await supabase
    .from('sellos')
    .update({
      programa_id: null,
      maquina: null,
      estado_aspire: null,
      updated_at: new Date().toISOString(),
    } as any)
    .eq('id', stampId)
    .eq('programa_id', fromProgramId)
    .eq('estado_fabricacion', 'Rehacer');

  if (error) throw error;

  const { perdidaCorteCm } = await loadMaterialParams();
  await recalculateAndPersistLengths(fromProgramId, perdidaCorteCm);

  const { data: programa } = await supabase
    .from('programa')
    .select('archivo_zip_url, nombre, cantidad_sellos, fecha, maquina, estado_programa')
    .eq('id', fromProgramId)
    .maybeSingle();

  if (programa) {
    const estado = (programa as any).estado_programa as ProgramLifecycleState;
    const update: Record<string, unknown> = {
      dirty: true,
      updated_at: new Date().toISOString(),
    };
    // Igual que releaseStampFromAnyProgram: no bajar BLOQUEADO/FINALIZADO a BORRADOR.
    if (estado === 'LISTO') update.estado_programa = 'BORRADOR';
    await supabase.from('programa').update(update as any).eq('id', fromProgramId);

    const remaining = Math.max(0, (programa.cantidad_sellos || 1) - 1);
    await maybeRenameProgram(
      fromProgramId,
      programa.nombre,
      (programa as any).fecha,
      (programa as any).maquina,
      remaining,
    );
  }

  await logProgramEvent(fromProgramId, 'SELLO_QUITADO', {
    stampId,
    reason: 'transfer_rehacer',
    toProgramId,
    designName: designName ?? null,
  });
}

export const addStampsToProgram = async (
  programId: string,
  stampIds: string[],
  options?: { skipEditableCheck?: boolean },
): Promise<Program> => {
  if (!stampIds.length) {
    const p = await getProgramById(programId);
    if (!p) throw new ProgramServiceError('Programa no encontrado');
    return p;
  }

  const programa = options?.skipEditableCheck
    ? (await supabase.from('programa').select('*').eq('id', programId).single()).data
    : await assertProgramEditable(programId);

  if (!programa) throw new ProgramServiceError('Programa no encontrado');

  const machine = mapMachine(programa.maquina);
  const { perdidaCorteCm, maxMm } = await loadMaterialParams();

  const { data: existingSellos } = await supabase.from('sellos').select('*').eq('programa_id', programId);
  const running = accumulateDesignByPlanchuela((existingSellos || []).map((s) => stampDimsFromSello(s)));

  const { data: newSellos, error: sellosErr } = await supabase
    .from('sellos')
    .select('*')
    .in('id', stampIds);

  if (sellosErr) throw sellosErr;
  if (!newSellos?.length) throw new ProgramServiceError('No se encontraron los sellos');

  const transferredFrom: { stampId: string; fromProgramId: string }[] = [];

  for (const sello of newSellos) {
    if (sello.programa_id && sello.programa_id !== programId) {
      if (canAutoTransferRehacerFromOtherProgram(sello, programId)) {
        const fromProgramId = sello.programa_id as string;
        await detachRehacerStampFromOldProgram({
          stampId: sello.id,
          fromProgramId,
          toProgramId: programId,
          designName: sello.diseno,
        });
        sello.programa_id = null;
        transferredFrom.push({ stampId: sello.id, fromProgramId });
      } else {
        throw new ProgramServiceError(
          `El sello "${sello.diseno || sello.id}" ya está en otro programa. Quitarlo primero.`,
        );
      }
    }
    if (sello.estado_vectorizacion !== 'VECTORIZADO' || !sello.archivo_vector_preview) {
      throw new ProgramServiceError(`Sello sin vectorizar: ${sello.diseno || sello.id}`);
    }
    if (!ELIGIBLE_FAB_STATES.has(sello.estado_fabricacion || '')) {
      throw new ProgramServiceError(
        `El sello "${sello.diseno || sello.id}" no está en un estado elegible (Sin Hacer / Rehacer).`,
      );
    }
    if (!isEligibleStampForMachine(sello, machine)) {
      throw new ProgramServiceError(
        `El sello "${sello.diseno || sello.id}" no entra en la máquina ${machine} por tamaño.`,
      );
    }

    const dims = stampDimsFromSello(sello);
    const ref = resolvePlanchuelaRef(dims);
    const extraMm = stampDesignLengthMm(dims);
    if (ref && extraMm > 0) {
      const errMsg = validatePlanchuelaDesignFit({
        machine,
        tipoPlanchuela: ref,
        currentDesignMm: running.lengths[ref] || 0,
        currentCount: running.counts[ref] || 0,
        extraDesignMm: extraMm,
        maxOverrides: maxMm,
      });
      if (errMsg) throw new ProgramServiceError(errMsg);
      running.lengths[ref] = (running.lengths[ref] || 0) + extraMm;
      running.counts[ref] = (running.counts[ref] || 0) + 1;
    }
  }

  const aspire = aspireForMachine(machine);

  for (const sello of newSellos) {
    const updatePayload: Record<string, unknown> = {
      programa_id: programId,
      estado_fabricacion_previo: sello.estado_fabricacion,
      estado_fabricacion: 'Programado',
      maquina: machine === 'ABC' ? null : machine,
      updated_at: new Date().toISOString(),
    };
    if (aspire) updatePayload.estado_aspire = aspire;

    const { error } = await supabase.from('sellos').update(updatePayload as any).eq('id', sello.id);
    if (error) throw error;
  }

  await recalculateAndPersistLengths(programId, perdidaCorteCm);
  await markProgramDirtyAfterEdit(programId, Boolean((programa as any).archivo_zip_url));

  const total = (existingSellos?.length || 0) + newSellos.length;
  await maybeRenameProgram(programId, programa.nombre, programa.fecha, programa.maquina, total);
  await logProgramEvent(programId, 'SELLO_AGREGADO', {
    count: newSellos.length,
    stampIds,
    ...(transferredFrom.length ? { transferredFrom } : {}),
  });

  const result = await getProgramById(programId);
  if (!result) throw new ProgramServiceError('Programa no encontrado');
  return result;
};

export const removeStampFromProgram = async (
  programId: string,
  stampId: string,
  options: {
    restoreMode: RemoveStampRestoreMode;
    newFabricationState?: FabricationState;
    skipEditableCheck?: boolean;
    skipDirty?: boolean;
  },
): Promise<Program | null> => {
  if (!options.skipEditableCheck) {
    await assertProgramEditable(programId);
  }

  const { data: sello, error } = await supabase.from('sellos').select('*').eq('id', stampId).single();
  if (error || !sello) throw new ProgramServiceError('Sello no encontrado');
  if (sello.programa_id !== programId) {
    throw new ProgramServiceError('El sello no pertenece a este programa');
  }

  let nextState: string;
  if (options.restoreMode === 'PREVIOUS') {
    nextState = (sello as any).estado_fabricacion_previo || 'Sin Hacer';
  } else {
    if (!options.newFabricationState) {
      throw new ProgramServiceError('Debés elegir un estado de fabricación nuevo');
    }
    nextState = mapFabricationStateToDB(options.newFabricationState);
  }

  const { error: updErr } = await supabase
    .from('sellos')
    .update({
      programa_id: null,
      estado_fabricacion_previo: null,
      estado_fabricacion: nextState,
      estado_aspire: null,
      maquina: null,
      updated_at: new Date().toISOString(),
    } as any)
    .eq('id', stampId);

  if (updErr) throw updErr;

  const { perdidaCorteCm } = await loadMaterialParams();
  await recalculateAndPersistLengths(programId, perdidaCorteCm);

  if (!options.skipDirty) {
    const { data: programa } = await supabase
      .from('programa')
      .select('archivo_zip_url, nombre, cantidad_sellos, fecha, maquina')
      .eq('id', programId)
      .maybeSingle();
    await markProgramDirtyAfterEdit(programId, Boolean((programa as any)?.archivo_zip_url));

    const remaining = Math.max(0, (programa?.cantidad_sellos || 1) - 1);
    await maybeRenameProgram(
      programId,
      programa?.nombre,
      (programa as any)?.fecha,
      (programa as any)?.maquina,
      remaining,
    );
    await logProgramEvent(programId, 'SELLO_QUITADO', { stampId });
  }

  return getProgramById(programId);
};

export const lockProgram = async (programId: string, userId?: string): Promise<Program> => {
  const { error } = await supabase
    .from('programa')
    .update({
      bloqueado: true,
      bloqueado_at: new Date().toISOString(),
      bloqueado_por: userId || null,
      estado_programa: 'BLOQUEADO',
      updated_at: new Date().toISOString(),
    } as any)
    .eq('id', programId);

  if (error) throw error;
  await logProgramEvent(programId, 'BLOQUEADO');
  const result = await getProgramById(programId);
  if (!result) throw new ProgramServiceError('Programa no encontrado');
  return result;
};

export const unlockProgram = async (programId: string): Promise<Program> => {
  const { error } = await supabase
    .from('programa')
    .update({
      bloqueado: false,
      bloqueado_at: null,
      bloqueado_por: null,
      estado_programa: 'BORRADOR',
      dirty: true,
      updated_at: new Date().toISOString(),
    } as any)
    .eq('id', programId);

  if (error) throw error;
  await logProgramEvent(programId, 'DESBLOQUEADO');
  const result = await getProgramById(programId);
  if (!result) throw new ProgramServiceError('Programa no encontrado');
  return result;
};

function safeAspireFilename(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return cleaned || 'programa-verificado.crv3d';
}

export type ProgramReconciliation = {
  enAmbos: string[];
  soloEnApp: string[];
  soloEnArchivo: string[];
  noIdentificados: number;
  avisos: string[];
};

export type SyncProgramFromFileResult = {
  program: Program;
  reconciliation: ProgramReconciliation;
  /** id → nombre de diseño (para la UI de conciliación). */
  stampLabels: Record<string, string>;
  parseError: string | null;
  needsAttention: boolean;
};

export type SoloEnAppDecision =
  | { selloId: string; action: 'KEEP' }
  | {
      selloId: string;
      action: 'REMOVE';
      restoreMode: RemoveStampRestoreMode;
      newFabricationState?: FabricationState;
    };

export type SoloEnArchivoDecision =
  | { selloId: string; action: 'ADD' }
  | { selloId: string; action: 'IGNORE' };

function fileSelloIdsFromInfo(info: Crv3dInfo): { ids: string[]; avisos: string[] } {
  const avisos: string[] = [];
  const fromLayers = info.selloIds.map((id) => id.toLowerCase());
  const raw = info.parameters.ALCOHN_PROGRAMA_V1;
  if (!raw) return { ids: fromLayers, avisos };

  try {
    const parsed = JSON.parse(raw) as { sellos_presentes?: unknown };
    if (!Array.isArray(parsed.sellos_presentes)) {
      return { ids: fromLayers, avisos };
    }
    const fromReport = parsed.sellos_presentes
      .map((x) => String(x).toLowerCase())
      .filter(Boolean);
    const setReport = new Set(fromReport);
    const setLayers = new Set(fromLayers);
    if (
      setReport.size !== setLayers.size
      || [...setReport].some((id) => !setLayers.has(id))
    ) {
      avisos.push(
        `El reporte del gadget dice ${fromReport.length} sello(s); las capas del archivo muestran ${fromLayers.length}.`,
      );
    }
    return { ids: fromReport, avisos };
  } catch {
    avisos.push('No se pudo leer ALCOHN_PROGRAMA_V1 del archivo.');
    return { ids: fromLayers, avisos };
  }
}

export const reconcileProgramWithFile = async (
  programId: string,
  info: Crv3dInfo,
): Promise<ProgramReconciliation> => {
  const { data: sellos, error } = await supabase
    .from('sellos')
    .select('id')
    .eq('programa_id', programId);

  if (error) throw error;

  const appIds = new Set((sellos || []).map((s) => String(s.id).toLowerCase()));
  const { ids: fileIds, avisos } = fileSelloIdsFromInfo(info);
  const fileSet = new Set(fileIds);

  const enAmbos: string[] = [];
  const soloEnApp: string[] = [];
  const soloEnArchivo: string[] = [];

  for (const id of appIds) {
    if (fileSet.has(id)) enAmbos.push(id);
    else soloEnApp.push(id);
  }
  for (const id of fileSet) {
    if (!appIds.has(id)) soloEnArchivo.push(id);
  }

  const noIdentificados =
    info.piezasEnCorte != null ? Math.max(0, info.piezasEnCorte - fileIds.length) : 0;

  if (noIdentificados > 0) {
    avisos.push(
      `Hay ${noIdentificados} pieza(s) en la capa Corte sin sello identificable.`,
    );
  }

  return { enAmbos, soloEnApp, soloEnArchivo, noIdentificados, avisos };
};

function reconciliationNeedsAttention(r: ProgramReconciliation): boolean {
  return (
    r.soloEnApp.length > 0
    || r.soloEnArchivo.length > 0
    || r.noIdentificados > 0
    || r.avisos.length > 0
  );
}

async function loadStampLabels(ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {};
  const { data } = await supabase.from('sellos').select('id, diseno').in('id', ids);
  const labels: Record<string, string> = {};
  for (const row of data || []) {
    labels[String(row.id).toLowerCase()] = (row.diseno as string) || String(row.id);
  }
  return labels;
}

async function uploadPreviewGif(
  programId: string,
  gif: Uint8Array,
): Promise<string | null> {
  const path = `${programId}/${Date.now()}-preview.gif`;
  const copy = new Uint8Array(gif.byteLength);
  copy.set(gif);
  const blob = new Blob([copy.buffer], { type: 'image/gif' });
  const { error } = await supabase.storage.from('programas-preview').upload(path, blob, {
    contentType: 'image/gif',
    upsert: true,
  });
  if (error) {
    console.warn('[programas] no se pudo subir preview:', error);
    return null;
  }
  const { data } = supabase.storage.from('programas-preview').getPublicUrl(path);
  return data.publicUrl;
}

const OLE2_MAGIC_0 = 0xd0;
const isZipBuffer = (bytes: Uint8Array): boolean =>
  bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;

const isOle2Buffer = (bytes: Uint8Array): boolean =>
  bytes.length >= 4 && bytes[0] === OLE2_MAGIC_0 && bytes[1] === 0xcf;

/** Si el Aspire subido es .zip, saca el .crv3d de adentro. */
async function bytesToCrv3dArrayBuffer(bytes: Uint8Array): Promise<ArrayBuffer> {
  if (isOle2Buffer(bytes)) {
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  }
  if (!isZipBuffer(bytes)) {
    throw new ProgramServiceError('El archivo Aspire no es .crv3d ni ZIP.');
  }
  const zip = await JSZip.loadAsync(bytes);
  const entryName = Object.keys(zip.files).find((n) =>
    n.toLowerCase().endsWith('.crv3d'),
  );
  if (!entryName) {
    throw new ProgramServiceError('El ZIP no contiene un .crv3d.');
  }
  const crv = await zip.files[entryName].async('uint8array');
  return crv.buffer.slice(crv.byteOffset, crv.byteOffset + crv.byteLength);
}

/**
 * Si hay archivo Aspire pero no preview (p. ej. subida grande desde el gadget),
 * lo baja en el navegador, extrae el GIF y lo guarda. Evita OOM en la edge.
 */
export const ensureProgramAspirePreview = async (
  programId: string,
): Promise<Program | null> => {
  const program = await getProgramById(programId);
  if (!program) return null;
  if (program.previewUrl || !program.archivoAspireUrl) return program;

  try {
    const res = await fetch(program.archivoAspireUrl);
    if (!res.ok) {
      console.warn('[programas] no se pudo bajar Aspire para preview:', res.status);
      return program;
    }
    const raw = new Uint8Array(await res.arrayBuffer());
    const crvBuf = await bytesToCrv3dArrayBuffer(raw);
    const info = parseCrv3d(crvBuf);
    if (!info.previewGif || info.previewGif.length === 0) return program;

    const uploaded = await uploadPreviewGif(programId, info.previewGif);
    if (!uploaded) return program;

    if (program.previewUrl) {
      try {
        const prevMatch = program.previewUrl.match(/programas-preview\/(.+)$/);
        if (prevMatch?.[1]) {
          await supabase.storage
            .from('programas-preview')
            .remove([decodeURIComponent(prevMatch[1])]);
        }
      } catch {
        /* best effort */
      }
    }

    const { error } = await supabase
      .from('programa')
      .update({
        preview_url: uploaded,
        updated_at: new Date().toISOString(),
      } as any)
      .eq('id', programId);
    if (error) {
      console.warn('[programas] no se pudo guardar preview_url:', error);
      return program;
    }
    return (await getProgramById(programId)) ?? program;
  } catch (e) {
    console.warn('[programas] ensureProgramAspirePreview:', e);
    return program;
  }
};

export type SelloNoImportadoItem = {
  sello_id: string;
  motivo: string;
  diseno?: string;
};

/** Extrae sellos_no_importados del blob ALCOHN_PROGRAMA_V1 o del sync_payload. */
export function parseSellosNoImportados(
  source: Record<string, unknown> | null | undefined,
): SelloNoImportadoItem[] {
  if (!source) return [];
  const raw = source.sellos_no_importados;
  if (!Array.isArray(raw)) return [];
  const out: SelloNoImportadoItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    const sello_id = String(row.sello_id ?? row.selloId ?? '').trim();
    const motivo = String(row.motivo ?? '').trim();
    if (!sello_id) continue;
    const disenoRaw = row.diseno ?? row.designName;
    out.push({
      sello_id,
      motivo: motivo || 'sin motivo',
      diseno: disenoRaw != null ? String(disenoRaw) : undefined,
    });
  }
  return out;
}

export type SelloEnOtraPlanchuelaItem = {
  sello_id: string;
  diseno?: string;
  planificada: number;
  real: number;
};

/** Extrae sellos_en_otra_planchuela del sync_payload (gadget avisó columna ≠ planificada). */
export function parseSellosEnOtraPlanchuela(
  source: Record<string, unknown> | null | undefined,
): SelloEnOtraPlanchuelaItem[] {
  if (!source) return [];
  const raw = source.sellos_en_otra_planchuela;
  if (!Array.isArray(raw)) return [];
  const out: SelloEnOtraPlanchuelaItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    const sello_id = String(row.sello_id ?? row.selloId ?? '').trim();
    if (!sello_id) continue;
    const planificada = Number(row.planificada);
    const real = Number(row.real);
    if (!Number.isFinite(planificada) || !Number.isFinite(real)) continue;
    const disenoRaw = row.diseno ?? row.designName;
    out.push({
      sello_id,
      planificada,
      real,
      diseno: disenoRaw != null ? String(disenoRaw) : undefined,
    });
  }
  return out;
}

/**
 * Sellos que el gadget reportó presentes en el .crv3d (sync_payload.sellos_presentes)
 * pero que ya no están en el programa de la app: se sacaron después de armar el
 * Aspire y siguen en la planchuela hasta correr "Actualizar" en el gadget.
 */
export function parseSellosSobrantesEnAspire(
  source: Record<string, unknown> | null | undefined,
  programStampIds: readonly string[],
): string[] {
  if (!source) return [];
  const raw = source.sellos_presentes;
  if (!Array.isArray(raw)) return [];
  const enPrograma = new Set(programStampIds.map((id) => id.trim().toLowerCase()));
  const out: string[] = [];
  for (const entry of raw) {
    const id = String(entry ?? '').trim().toLowerCase();
    if (id && !enPrograma.has(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

function extractSellosNoImportadosFromCrv3d(info: Crv3dInfo): SelloNoImportadoItem[] {
  const raw = info.parameters.ALCOHN_PROGRAMA_V1;
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return parseSellosNoImportados(parsed);
  } catch {
    return [];
  }
}

async function recordSellosNoImportados(
  programId: string,
  programName: string,
  items: SelloNoImportadoItem[],
  stampLabels: Record<string, string>,
): Promise<void> {
  if (!items.length) return;

  const enriched = items.map((item) => ({
    selloId: item.sello_id,
    diseno:
      item.diseno
      || stampLabels[item.sello_id.toLowerCase()]
      || item.sello_id,
    motivo: item.motivo,
  }));

  for (const item of enriched) {
    await logProgramEvent(programId, 'SELLO_NO_IMPORTADO', {
      sello_id: item.selloId,
      diseno: item.diseno,
      motivo: item.motivo,
    });
  }

  notifySellosNoImportados({
    programId,
    programName,
    items: enriched,
  });
}

/**
 * Sube un .crv3d, lo parsea y sincroniza el estado del programa con el archivo.
 * No marca verificado ni bloquea: sincronizar no es terminar.
 */
export const syncProgramFromAspireFile = async (
  programId: string,
  file: File,
): Promise<SyncProgramFromFileResult> => {
  await assertLegacyPreparationFlow(programId);
  const program = await getProgramById(programId);
  if (!program) throw new ProgramServiceError('Programa no encontrado');

  const lower = file.name.toLowerCase();
  if (!lower.endsWith('.crv3d') && !lower.endsWith('.crv') && !lower.endsWith('.zip')) {
    throw new ProgramServiceError('Subí un archivo Aspire (.crv3d) o un ZIP.');
  }

  const safeName = safeAspireFilename(file.name);
  const path = `${programId}/${Date.now()}-${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from('programas-aspire')
    .upload(path, file, {
      contentType: file.type || 'application/octet-stream',
      upsert: true,
    });

  if (uploadError) {
    throw new ProgramServiceError(`No se pudo subir el Aspire: ${uploadError.message}`);
  }

  const { data: publicData } = supabase.storage.from('programas-aspire').getPublicUrl(path);
  const url = publicData.publicUrl;
  const now = new Date().toISOString();

  if (program.archivoAspireUrl) {
    try {
      const match = program.archivoAspireUrl.match(/programas-aspire\/(.+)$/);
      if (match?.[1]) {
        await supabase.storage.from('programas-aspire').remove([decodeURIComponent(match[1])]);
      }
    } catch (e) {
      console.warn('No se pudo borrar Aspire anterior:', e);
    }
  }

  let parseError: string | null = null;
  let info: Crv3dInfo | null = null;
  let reconciliation: ProgramReconciliation = {
    enAmbos: [],
    soloEnApp: [],
    soloEnArchivo: [],
    noIdentificados: 0,
    avisos: [],
  };
  let previewUrl: string | null = (program as any).previewUrl ?? null;
  let stampLabels: Record<string, string> = {};
  let sellosNoImportados: SelloNoImportadoItem[] = [];

  try {
    const bytes = await file.arrayBuffer();
    info = parseCrv3d(bytes);
    reconciliation = await reconcileProgramWithFile(programId, info);
    sellosNoImportados = extractSellosNoImportadosFromCrv3d(info);
    stampLabels = await loadStampLabels([
      ...reconciliation.enAmbos,
      ...reconciliation.soloEnApp,
      ...reconciliation.soloEnArchivo,
      ...sellosNoImportados.map((s) => s.sello_id),
    ]);

    if (info.previewGif) {
      const uploaded = await uploadPreviewGif(programId, info.previewGif);
      if (uploaded) {
        if (previewUrl) {
          try {
            const prevMatch = previewUrl.match(/programas-preview\/(.+)$/);
            if (prevMatch?.[1]) {
              await supabase.storage
                .from('programas-preview')
                .remove([decodeURIComponent(prevMatch[1])]);
            }
          } catch {
            /* best effort */
          }
        }
        previewUrl = uploaded;
      }
    }
  } catch (e) {
    parseError =
      e instanceof Crv3dParseError || e instanceof Error
        ? e.message
        : 'No se pudo leer el contenido del Aspire';
    console.warn('[programas] parseo .crv3d falló:', e);
  }

  const syncPayload = info
    ? {
        version: info.version,
        selloIds: info.selloIds,
        piezasEnCorte: info.piezasEnCorte,
        parameters: info.parameters,
        reconciliation,
        archivo: file.name,
        ...(sellosNoImportados.length > 0
          ? {
              sellos_no_importados: sellosNoImportados.map((s) => ({
                sello_id: s.sello_id,
                motivo: s.motivo,
                diseno:
                  s.diseno
                  || stampLabels[s.sello_id.toLowerCase()]
                  || undefined,
              })),
            }
          : {}),
      }
    : { archivo: file.name, parseError };

  const { error } = await supabase
    .from('programa')
    .update({
      archivo_aspire_url: url,
      archivo_aspire_nombre: file.name,
      archivo_aspire_subido_at: now,
      sync_at: now,
      sync_origen: 'ARCHIVO_SUBIDO',
      sync_payload: syncPayload,
      preview_url: previewUrl,
      updated_at: now,
    } as any)
    .eq('id', programId);

  if (error) throw error;

  await logProgramEvent(programId, 'SINCRONIZADO', {
    nombre: file.name,
    url,
    parseError,
    enAmbos: reconciliation.enAmbos.length,
    soloEnApp: reconciliation.soloEnApp.length,
    soloEnArchivo: reconciliation.soloEnArchivo.length,
  });

  if (sellosNoImportados.length > 0) {
    await recordSellosNoImportados(
      programId,
      program.name,
      sellosNoImportados,
      stampLabels,
    );
  }

  const result = await getProgramById(programId);
  if (!result) throw new ProgramServiceError('Programa no encontrado tras sincronizar Aspire');

  return {
    program: result,
    reconciliation,
    stampLabels,
    parseError,
    needsAttention: Boolean(parseError) || reconciliationNeedsAttention(reconciliation),
  };
};

/**
 * Aplica las decisiones del diálogo de conciliación (sacar / agregar sellos).
 */
export const applyProgramReconciliation = async (
  programId: string,
  decisions: {
    soloEnApp: SoloEnAppDecision[];
    soloEnArchivo: SoloEnArchivoDecision[];
  },
): Promise<Program> => {
  for (const d of decisions.soloEnApp) {
    if (d.action !== 'REMOVE') continue;
    await removeStampFromProgram(programId, d.selloId, {
      restoreMode: d.restoreMode,
      newFabricationState: d.newFabricationState,
    });
    await supabase
      .from('sellos')
      .update({ motivo_salida_programa: 'DECISION_OPERARIO' } as any)
      .eq('id', d.selloId);
  }

  const toAdd = decisions.soloEnArchivo
    .filter((d) => d.action === 'ADD')
    .map((d) => d.selloId);
  if (toAdd.length > 0) {
    await addStampsToProgram(programId, toAdd);
  }

  const result = await getProgramById(programId);
  if (!result) throw new ProgramServiceError('Programa no encontrado');
  return result;
};

/**
 * Sube el .crv3d Aspire ya chequeado: marca el programa como verificado y bloqueado.
 * @deprecated Preferí syncProgramFromAspireFile — sincronizar no debe bloquear ni verificar.
 */
export const uploadVerifiedAspire = async (
  programId: string,
  file: File,
  userId?: string,
): Promise<Program> => {
  await assertLegacyPreparationFlow(programId);
  const program = await getProgramById(programId);
  if (!program) throw new ProgramServiceError('Programa no encontrado');

  const lower = file.name.toLowerCase();
  if (!lower.endsWith('.crv3d') && !lower.endsWith('.crv') && !lower.endsWith('.zip')) {
    throw new ProgramServiceError('Subí un archivo Aspire (.crv3d) o un ZIP.');
  }

  const safeName = safeAspireFilename(file.name);
  const path = `${programId}/${Date.now()}-${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from('programas-aspire')
    .upload(path, file, {
      contentType: file.type || 'application/octet-stream',
      upsert: true,
    });

  if (uploadError) {
    throw new ProgramServiceError(`No se pudo subir el Aspire: ${uploadError.message}`);
  }

  const { data: publicData } = supabase.storage.from('programas-aspire').getPublicUrl(path);
  const url = publicData.publicUrl;
  const now = new Date().toISOString();

  // Borrar archivo anterior si existía (best effort)
  if (program.archivoAspireUrl) {
    try {
      const match = program.archivoAspireUrl.match(/programas-aspire\/(.+)$/);
      if (match?.[1]) {
        await supabase.storage.from('programas-aspire').remove([decodeURIComponent(match[1])]);
      }
    } catch (e) {
      console.warn('No se pudo borrar Aspire anterior:', e);
    }
  }

  const { error } = await supabase
    .from('programa')
    .update({
      archivo_aspire_url: url,
      archivo_aspire_nombre: file.name,
      archivo_aspire_subido_at: now,
      verificado: true,
      bloqueado: true,
      bloqueado_at: now,
      bloqueado_por: userId || null,
      estado_programa: 'BLOQUEADO',
      dirty: false,
      updated_at: now,
    } as any)
    .eq('id', programId);

  if (error) throw error;

  // Cascada: sellos pasan de Aspire C/G/XL → Aspire C/G/XL Check
  const aspireCheck = aspireCheckForMachine(program.machine);
  if (aspireCheck) {
    await setAspireStateForProgramStamps(programId, aspireCheck);
  }

  await logProgramEvent(programId, 'ASPIRE_SUBIDO', {
    nombre: file.name,
    url,
  });
  await logProgramEvent(programId, 'VERIFICADO');
  await logProgramEvent(programId, 'BLOQUEADO');

  const result = await getProgramById(programId);
  if (!result) throw new ProgramServiceError('Programa no encontrado tras subir Aspire');
  return result;
};

export type ProgramBaseMachine = 'C' | 'G' | 'XL';

export type ProgramBaseFileInfo = {
  maquina: ProgramBaseMachine;
  archivo_base_url: string;
  archivo_gadget_url?: string | null;
  updated_at: string;
};

/** Nombre del gadget .lua por máquina (archivos en aspire-gadgets/). */
export const PROGRAM_GADGET_FILENAME: Record<ProgramBaseMachine, string> = {
  C: 'ArmarPrograma_Chica.lua',
  G: 'ArmarPrograma_Grande.lua',
  XL: 'ArmarPrograma_XL.lua',
};

function publicProgramasBaseUrl(path: string): string {
  const { data } = supabase.storage.from('programas-base').getPublicUrl(path);
  return data.publicUrl;
}

function isCrv3dUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return /\.crv3d($|\?)/i.test(url) || /\.crv($|\?)/i.test(url);
}

export const getBaseFileUrl = async (machine: ProgramMachineType): Promise<string | null> => {
  if (machine === 'ABC') return null;
  const { data, error } = await supabase
    .from('programa_archivos_base')
    .select('archivo_base_url')
    .eq('maquina', machine)
    .maybeSingle();
  if (error) throw error;
  const url = data?.archivo_base_url || null;
  // Ignorar placeholders (p.ej. URL de gadget) que no son .crv3d
  return isCrv3dUrl(url) ? url : null;
};

export const getGadgetFileUrl = async (machine: ProgramMachineType): Promise<string | null> => {
  if (machine === 'ABC') return null;
  const code = machine as ProgramBaseMachine;
  const { data, error } = await supabase
    .from('programa_archivos_base')
    .select('archivo_gadget_url')
    .eq('maquina', code)
    .maybeSingle();
  if (error) throw error;
  if (data?.archivo_gadget_url) return data.archivo_gadget_url;
  // Fallback al path canónico en Storage (aunque la fila aún no tenga la columna)
  return publicProgramasBaseUrl(`${code}/${PROGRAM_GADGET_FILENAME[code]}`);
};

export const listProgramBaseFiles = async (): Promise<ProgramBaseFileInfo[]> => {
  const { data, error } = await supabase
    .from('programa_archivos_base')
    .select('maquina, archivo_base_url, archivo_gadget_url, updated_at')
    .order('maquina');
  if (error) throw error;
  return (data || []) as ProgramBaseFileInfo[];
};

/** Sube un .crv3d (u otro archivo Aspire) al bucket programas-base y lo registra en programa_archivos_base. */
export const uploadProgramBaseFile = async (
  machine: ProgramBaseMachine,
  file: File,
): Promise<ProgramBaseFileInfo> => {
  const ext = (file.name.split('.').pop() || 'crv3d').toLowerCase();
  const allowed = new Set(['crv3d', 'crv', 'zip']);
  if (!allowed.has(ext)) {
    throw new ProgramServiceError('Formato no válido. Usá un archivo .crv3d (o .crv).');
  }

  const path = `${machine}/programa-base.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from('programas-base')
    .upload(path, file, {
      cacheControl: '3600',
      upsert: true,
      contentType: 'application/octet-stream',
    });

  if (uploadError) {
    throw new ProgramServiceError(`No se pudo subir el archivo: ${uploadError.message}`);
  }

  const archivo_base_url = publicProgramasBaseUrl(path);
  const updated_at = new Date().toISOString();
  const gadgetFallback = publicProgramasBaseUrl(`${machine}/${PROGRAM_GADGET_FILENAME[machine]}`);

  const { data: existing } = await supabase
    .from('programa_archivos_base')
    .select('archivo_gadget_url')
    .eq('maquina', machine)
    .maybeSingle();

  const { data, error } = await supabase
    .from('programa_archivos_base')
    .upsert(
      {
        maquina: machine,
        archivo_base_url,
        archivo_gadget_url: (existing as any)?.archivo_gadget_url || gadgetFallback,
        updated_at,
      } as any,
      { onConflict: 'maquina' },
    )
    .select('maquina, archivo_base_url, archivo_gadget_url, updated_at')
    .single();

  if (error) {
    throw new ProgramServiceError(`Archivo subido pero no se pudo registrar: ${error.message}`);
  }

  return data as ProgramBaseFileInfo;
};

/** Sube/reemplaza el gadget .lua de una máquina y lo registra en programa_archivos_base. */
export const uploadProgramGadgetFile = async (
  machine: ProgramBaseMachine,
  file: File,
): Promise<ProgramBaseFileInfo> => {
  const ext = (file.name.split('.').pop() || 'lua').toLowerCase();
  if (ext !== 'lua') {
    throw new ProgramServiceError('Formato no válido. Usá un archivo .lua');
  }

  const filename = PROGRAM_GADGET_FILENAME[machine];
  const path = `${machine}/${filename}`;

  const { error: uploadError } = await supabase.storage
    .from('programas-base')
    .upload(path, file, {
      cacheControl: '3600',
      upsert: true,
      contentType: 'text/x-lua',
    });

  if (uploadError) {
    throw new ProgramServiceError(`No se pudo subir el gadget: ${uploadError.message}`);
  }

  const archivo_gadget_url = publicProgramasBaseUrl(path);
  const updated_at = new Date().toISOString();

  const { data: existing } = await supabase
    .from('programa_archivos_base')
    .select('archivo_base_url')
    .eq('maquina', machine)
    .maybeSingle();

  const archivo_base_url =
    isCrv3dUrl((existing as any)?.archivo_base_url)
      ? (existing as any).archivo_base_url
      : archivo_gadget_url;

  const { data, error } = await supabase
    .from('programa_archivos_base')
    .upsert(
      {
        maquina: machine,
        archivo_base_url,
        archivo_gadget_url,
        updated_at,
      } as any,
      { onConflict: 'maquina' },
    )
    .select('maquina, archivo_base_url, archivo_gadget_url, updated_at')
    .single();

  if (error) {
    throw new ProgramServiceError(`Gadget subido pero no se pudo registrar: ${error.message}`);
  }

  return data as ProgramBaseFileInfo;
};

const SYNC_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Token de sync para el manifest / gadget. Reusa el vigente o crea uno nuevo (30 días). */
export async function getOrCreateProgramSyncToken(programId: string): Promise<string> {
  const now = new Date();
  const { data: existing, error: readErr } = await supabase
    .from('programa_sync_token')
    .select('token, expires_at')
    .eq('programa_id', programId)
    .maybeSingle();

  if (readErr) {
    throw new ProgramServiceError(`No se pudo leer token de sync: ${readErr.message}`);
  }

  if (existing?.token) {
    const exp = new Date(existing.expires_at);
    if (exp > now) return existing.token;
  }

  const token = crypto.randomUUID();
  const expires_at = new Date(now.getTime() + SYNC_TOKEN_TTL_MS).toISOString();
  const { error: upsertErr } = await supabase.from('programa_sync_token').upsert(
    { programa_id: programId, token, expires_at } as any,
    { onConflict: 'programa_id' },
  );

  if (upsertErr) {
    throw new ProgramServiceError(`No se pudo guardar token de sync: ${upsertErr.message}`);
  }
  return token;
}

export const markProgramPackageReady = async (
  programId: string,
  zipUrl: string,
): Promise<Program> => {
  await assertLegacyPreparationFlow(programId);
  const { error } = await supabase
    .from('programa')
    .update({
      archivo_zip_url: zipUrl,
      archivo_zip_generado_at: new Date().toISOString(),
      dirty: false,
      estado_programa: 'LISTO',
      updated_at: new Date().toISOString(),
    } as any)
    .eq('id', programId);

  if (error) throw error;
  await logProgramEvent(programId, 'DESCARGADO', { zipUrl });
  const result = await getProgramById(programId);
  if (!result) throw new ProgramServiceError('Programa no encontrado');
  return result;
};

/** Descarga el .crv3d / .zip Aspire ya subido (gadget o sync manual). */
export async function downloadProgramAspireFile(
  program: Pick<Program, 'id' | 'name' | 'archivoAspireUrl' | 'archivoAspireNombre'>,
): Promise<void> {
  const url = program.archivoAspireUrl;
  if (!url) {
    throw new ProgramServiceError('Este programa no tiene archivo Aspire subido.');
  }

  const res = await fetch(url);
  if (!res.ok) {
    throw new ProgramServiceError(`No se pudo descargar el Aspire (HTTP ${res.status}).`);
  }
  const blob = await res.blob();
  const filename =
    program.archivoAspireNombre
    || `${(program.name || 'programa').replace(/[^\w.\-]+/g, '_').slice(0, 80)}.crv3d`;

  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);

  await logProgramEvent(program.id, 'ASPIRE_DESCARGADO', { nombre: filename, url });
}

export const releaseStampFromAnyProgram = async (stampId: string): Promise<void> => {
  const { data: sello } = await supabase
    .from('sellos')
    .select('id, programa_id, estado_fabricacion_previo, estado_fabricacion')
    .eq('id', stampId)
    .maybeSingle();

  if (!sello?.programa_id) return;

  const programId = sello.programa_id;
  const prev = (sello as any).estado_fabricacion_previo || 'Sin Hacer';

  await supabase
    .from('sellos')
    .update({
      programa_id: null,
      estado_fabricacion_previo: null,
      estado_fabricacion: prev,
      estado_aspire: null,
      maquina: null,
    } as any)
    .eq('id', stampId);

  const { perdidaCorteCm } = await loadMaterialParams();
  await recalculateAndPersistLengths(programId, perdidaCorteCm);

  const { data: programa } = await supabase
    .from('programa')
    .select('archivo_zip_url, estado_programa, bloqueado')
    .eq('id', programId)
    .maybeSingle();

  if (!programa) return;

  const estado = (programa as any).estado_programa as ProgramLifecycleState;
  const update: Record<string, unknown> = {
    dirty: true,
    updated_at: new Date().toISOString(),
  };
  if (estado === 'LISTO') update.estado_programa = 'BORRADOR';
  await supabase.from('programa').update(update as any).eq('id', programId);
  await logProgramEvent(programId, 'SELLO_QUITADO', { stampId, source: 'release' });
};

export const canDownloadPackage = (machine: ProgramMachineType): boolean => machine !== 'ABC';

export const getMachineMaxLengthMm = getMaxLengthMmForMachine;

/**
 * Medida de fabricación cambiada en la mesa (programas del gadget anterior):
 * es lo que el gadget trae desde Aspire. Como en el resto de la app, ancho =
 * lado largo y largo = lado corto. La medida vendida no se toca.
 */
export async function updateStampFabricationSize(selloId: string, widthMm: number, heightMm: number): Promise<void> {
  const major = Math.round(Math.max(widthMm, heightMm) * 10) / 10;
  const minor = Math.round(Math.min(widthMm, heightMm) * 10) / 10;
  if (!(major > 0 && minor > 0)) throw new ProgramServiceError('La medida de fabricación debe ser mayor que cero.');
  const { error } = await supabase.from('sellos')
    .update({ ancho_fabricacion_mm: major, largo_fabricacion_mm: minor })
    .eq('id', selloId);
  if (error) throw new ProgramServiceError(`No se pudo guardar la medida: ${error.message}`);
}
