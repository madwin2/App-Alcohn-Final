/**
 * Borradores del editor de muestras en el navegador (IndexedDB): si se recarga
 * la página o se cierra la pestaña, las muestras abiertas vuelven como estaban.
 * Solo en esta computadora; lo que va a la base es la muestra generada.
 */
import type { Placement } from './inkDoc';

export type MaterialChoice = 'cuero' | 'madera' | 'ambos';

export interface MuestraResultado {
  solicitudId: string;
  mockupCueroUrl: string | null;
  mockupMaderaUrl: string | null;
  at: string;
  whatsappAviso: 'enviado' | 'error' | 'sin_whatsapp';
}

export interface MuestraMeta {
  nombre: string;
  whatsapp: string;
  material: MaterialChoice;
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
}

export const defaultMeta = (): MuestraMeta => ({
  nombre: '',
  whatsapp: '',
  material: 'ambos',
  medidaModo: 'estandar',
  anchoCm: '',
  enviar: [true, true, true],
  medidaActiva: 0,
  usoIa: 'ninguna',
  resultado: null,
});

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
      .map((r) => ({ ...r, meta: { ...defaultMeta(), ...r.meta } }))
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
