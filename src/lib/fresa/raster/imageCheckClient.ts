/**
 * Cliente del chequeo de fresa por píxeles: un worker propio y una cola de a
 * uno. Si mientras corre llega un pedido nuevo con la misma clave, el viejo
 * se descarta (solo importa la última versión del dibujo).
 */
import { checkImage, type ImageCheckRequest, type ImageCheckResult } from './checkImage';
import type { ImageCheckWorkerRequest, ImageCheckWorkerResponse } from './imageCheck.worker';

let worker: Worker | null = null;
let workerBroken = false;
let seq = 0;
const pending = new Map<number, (r: ImageCheckWorkerResponse) => void>();

function getWorker(): Worker | null {
  if (workerBroken || typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./imageCheck.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (ev: MessageEvent<ImageCheckWorkerResponse>) => {
      const done = pending.get(ev.data.id);
      if (done) {
        pending.delete(ev.data.id);
        done(ev.data);
      }
    };
    worker.onerror = () => {
      workerBroken = true;
      worker?.terminate();
      worker = null;
      for (const [id, done] of pending) done({ id, ok: false, error: '__worker_failed__' });
      pending.clear();
    };
    return worker;
  } catch {
    workerBroken = true;
    return null;
  }
}

async function runOnce(req: ImageCheckRequest): Promise<ImageCheckResult | null> {
  const w = getWorker();
  if (!w) return checkImage(req);
  const id = ++seq;
  const res = await new Promise<ImageCheckWorkerResponse>((resolve) => {
    pending.set(id, resolve);
    // La cobertura se copia: el editor sigue usando la suya.
    const msg: ImageCheckWorkerRequest = { id, ...req, cov: req.cov.slice() };
    w.postMessage(msg, [msg.cov.buffer]);
  });
  if (res.ok) return res.result;
  if (res.error === '__worker_failed__') return checkImage(req);
  throw new Error(res.error);
}

/** Error de un pedido reemplazado por otro más nuevo. */
export const CHEQUEO_REEMPLAZADO = 'reemplazado';

type Job = {
  req: () => ImageCheckRequest;
  resolve: (r: ImageCheckResult | null) => void;
  reject: (e: Error) => void;
};

let running = false;
const queue = new Map<string, Job>();

async function pump(): Promise<void> {
  if (running) return;
  const next = queue.entries().next();
  if (next.done) return;
  const [key, job] = next.value;
  queue.delete(key);
  running = true;
  try {
    job.resolve(await runOnce(job.req()));
  } catch (e) {
    job.reject(e instanceof Error ? e : new Error(String(e)));
  } finally {
    running = false;
    void pump();
  }
}

/**
 * Pide un chequeo. `key` agrupa pedidos equivalentes (documento + medida):
 * uno nuevo con la misma clave reemplaza al que todavía no empezó. `req` se
 * evalúa recién al arrancar, así toma el dibujo más reciente.
 */
export function requestImageCheck(key: string, req: () => ImageCheckRequest): Promise<ImageCheckResult | null> {
  return new Promise((resolve, reject) => {
    queue.get(key)?.reject(new Error(CHEQUEO_REEMPLAZADO));
    queue.set(key, { req, resolve, reject });
    void pump();
  });
}

/** Saca de la cola los pedidos de un documento (por prefijo de clave). */
export function dropImageChecks(prefix: string): void {
  for (const [key, job] of queue) {
    if (key.startsWith(prefix)) {
      queue.delete(key);
      job.reject(new Error(CHEQUEO_REEMPLAZADO));
    }
  }
}
