/**
 * Borradores del editor de muestras en el navegador (IndexedDB): si se recarga
 * la página o se cierra la pestaña, las muestras abiertas vuelven como estaban.
 * Solo en esta computadora; lo que va a la base es la muestra generada.
 */
import type { Placement } from './inkDoc';
import type { Capa } from './capas';

/** De qué muestra guardada viene (para que «Guardar» haga la versión siguiente). */
export interface OrigenMuestra {
  /** Id de la primera versión (agrupa todas). */
  muestraId: string;
  /** Versión de la que se partió. */
  version: number;
  /** Solicitud (fila) de esa versión. */
  solicitudId: string;
}

export type MaterialChoice = 'cuero' | 'madera' | 'ambos';

/** Una imagen de la muestra: un material o un producto. */
export interface MuestraGenerada {
  tipo: 'material' | 'producto';
  /** Id de la web (`cuero`, `cuero-billetera`, …). */
  id: string;
  label: string;
  url: string;
  /** Productos: detalle de la marca de cerca. */
  zoomUrl?: string | null;
  /** Productos: el logo a esa medida no entra en el lugar del producto. */
  noEntra?: boolean;
}

export interface MuestraResultado {
  solicitudId: string;
  mockupCueroUrl: string | null;
  mockupMaderaUrl: string | null;
  /** Todas las imágenes (materiales y productos). Vacío en muestras viejas. */
  muestras?: MuestraGenerada[];
  /** Medida a la que se armó («como sale» con la fresa). */
  medidaLabel?: string;
  /** Número de versión de la muestra (1, 2, 3…). */
  version?: number;
  at: string;
  whatsappAviso: 'enviado' | 'error' | 'sin_whatsapp';
}

export interface MuestraMeta {
  nombre: string;
  whatsapp: string;
  /** Solo en borradores viejos: se pasa a `materiales`. */
  material?: MaterialChoice;
  /** Materiales de la muestra (ids del generador de la web). */
  materiales: string[];
  /** Productos de la muestra (ids del generador de la web). */
  productos: string[];
  /** Medidas a cotizar: 4/6/8 cm de lado largo, o un ancho a medida (±1 cm). */
  medidaModo: 'estandar' | 'ancho';
  anchoCm: string;
  /** Qué medidas van en el mensaje (por índice). */
  enviar: boolean[];
  /** Medida que se está chequeando (índice). */
  medidaActiva: number;
  /** Si se usó IA sobre el logo (se guarda en la solicitud). */
  usoIa: 'ninguna' | 'limpiar' | 'simplificar';
  resultado: MuestraResultado | null;
}

export interface MuestraRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  originalName: string;
  original: Blob;
  inkPng: Blob;
  placement: Placement;
  meta: MuestraMeta;
  /** Capas de texto, formas y pluma (vector). */
  capas?: Capa[];
  origen?: OrigenMuestra | null;
}

export const defaultMeta = (): MuestraMeta => ({
  nombre: '',
  whatsapp: '',
  materiales: ['cuero', 'madera'],
  productos: [],
  medidaModo: 'estandar',
  anchoCm: '',
  enviar: [true, true, true],
  medidaActiva: 0,
  usoIa: 'ninguna',
  resultado: null,
});

/** Completa un borrador guardado con lo que falte (y pasa `material` a `materiales`). */
export function normalizeMeta(raw: Partial<MuestraMeta> | undefined): MuestraMeta {
  const meta = { ...defaultMeta(), ...raw };
  if (!Array.isArray(raw?.materiales)) {
    meta.materiales =
      raw?.material === 'cuero' ? ['cuero'] : raw?.material === 'madera' ? ['madera'] : ['cuero', 'madera'];
  }
  if (!Array.isArray(meta.productos)) meta.productos = [];
  delete meta.material;
  return meta;
}

const DB_NAME = 'alcohn-muestras';
const STORE = 'muestras';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Sin IndexedDB'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('No se pudo abrir IndexedDB'));
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Error de IndexedDB'));
    });
  } finally {
    db.close();
  }
}

export async function listMuestras(): Promise<MuestraRecord[]> {
  try {
    const all = await tx<MuestraRecord[]>('readonly', (s) => s.getAll() as IDBRequest<MuestraRecord[]>);
    return all
      .map((r) => ({ ...r, meta: normalizeMeta(r.meta) }))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch {
    return [];
  }
}

export async function saveMuestra(rec: MuestraRecord): Promise<void> {
  try {
    await tx('readwrite', (s) => s.put(rec));
  } catch {
    // Sin lugar o sin IndexedDB: el editor sigue andando, solo no se recupera al recargar.
  }
}

export async function deleteMuestra(id: string): Promise<void> {
  try {
    await tx('readwrite', (s) => s.delete(id));
  } catch {
    // ignore
  }
}
