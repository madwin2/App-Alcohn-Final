/**
 * Web Worker del chequeo de fresa por píxeles (editor de muestras): corre
 * fuera del hilo de la interfaz para que pintar no se trabe.
 */
import { checkImage, type ImageCheckRequest, type ImageCheckResult } from './checkImage';

export type ImageCheckWorkerRequest = { id: number } & ImageCheckRequest;
export type ImageCheckWorkerResponse =
  | { id: number; ok: true; result: ImageCheckResult | null }
  | { id: number; ok: false; error: string };

const ctx = self as unknown as {
  onmessage: ((ev: MessageEvent<ImageCheckWorkerRequest>) => void) | null;
  postMessage: (msg: ImageCheckWorkerResponse, transfer?: Transferable[]) => void;
};

ctx.onmessage = (ev) => {
  const { id, ...req } = ev.data;
  try {
    const result = checkImage(req);
    ctx.postMessage({ id, ok: true, result }, result ? [result.overlay.buffer, result.unreached.buffer] : []);
  } catch (error) {
    ctx.postMessage({ id, ok: false, error: error instanceof Error ? error.message : String(error) });
  }
};
