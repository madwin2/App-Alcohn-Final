import type { ArcaConfig } from '../config.js';
import { calcularImportes, type ComprobanteInput } from '../domain/comprobante.js';
import { ArcaNetworkError } from './soap.js';
import { consultarComprobante, solicitarCae, ultimoAutorizado, type ResultadoCae } from './wsfe.js';

export type EmitirInput = Omit<ComprobanteInput, 'numero'>;

export type ResultadoEmision =
  | { estado: 'emitida'; numero: number; cae: string; caeVencimiento: string; observaciones: ResultadoCae['observaciones']; recuperada: boolean }
  | { estado: 'rechazada'; numero: number; errores: ResultadoCae['errores']; observaciones: ResultadoCae['observaciones'] }
  /** La llamada se cortó y ARCA confirma que ese número NO existe: se puede reintentar. */
  | { estado: 'no_emitida'; numero: number; motivo: string }
  | { estado: 'incierta'; numero: number; motivo: string };

/** Cola en memoria: un solo comprobante a la vez por proceso (la numeración es secuencial). */
let cola: Promise<unknown> = Promise.resolve();
function enSerie<T>(fn: () => Promise<T>): Promise<T> {
  const next = cola.then(fn, fn);
  cola = next.catch(() => undefined);
  return next;
}

const mismoImporte = (a: number, b: number) => Math.abs(a - b) < 0.005;

/**
 * Emite un comprobante sin riesgo de duplicarlo:
 *  1. pide el último número autorizado y usa el siguiente;
 *  2. si la llamada se corta sin saber si ARCA la procesó, consulta ese número
 *     antes de hacer nada más: si existe con el mismo importe y receptor, es nuestra.
 *  3. si no se puede confirmar, devuelve "incierta" (NO reintenta a ciegas).
 *
 * Quien llama (más adelante, la tabla `facturas`) debe guardar el número ANTES de llamar
 * y resolver las "inciertas" consultando de nuevo.
 */
export function emitir(cfg: ArcaConfig, input: EmitirInput): Promise<ResultadoEmision> {
  return enSerie(async () => {
    if (cfg.env === 'produccion' && !cfg.allowEmitProduccion) {
      throw new Error('Emisión en PRODUCCIÓN bloqueada: falta ARCA_ALLOW_EMIT_PRODUCCION=true');
    }
    const numero = (await ultimoAutorizado(cfg, input.puntoVenta, input.tipo)) + 1;
    const comprobante: ComprobanteInput = { ...input, numero };

    let r: ResultadoCae;
    try {
      r = await solicitarCae(cfg, comprobante);
    } catch (err) {
      if (!(err instanceof ArcaNetworkError) || !err.resultadoIncierto) throw err;
      return verificarDespuesDeCorte(cfg, comprobante, err.message);
    }

    if (r.resultado === 'A' && r.cae) {
      return { estado: 'emitida', numero, cae: r.cae, caeVencimiento: r.caeVencimiento ?? '', observaciones: r.observaciones, recuperada: false };
    }
    return { estado: 'rechazada', numero, errores: r.errores, observaciones: r.observaciones };
  });
}

async function verificarDespuesDeCorte(cfg: ArcaConfig, c: ComprobanteInput, motivo: string): Promise<ResultadoEmision> {
  const total = calcularImportes(c.lineas).impTotal;
  for (let intento = 0; intento < 3; intento++) {
    try {
      const encontrado = await consultarComprobante(cfg, c.puntoVenta, c.tipo, c.numero);
      if (!encontrado) {
        // ARCA no lo registró: es seguro volver a intentar (con número recalculado) más tarde.
        return { estado: 'no_emitida', numero: c.numero, motivo: `No quedó registrado en ARCA (${motivo}). Se puede reintentar.` };
      }
      if (mismoImporte(encontrado.impTotal, total) && encontrado.docNro === c.docNro && encontrado.cae) {
        return { estado: 'emitida', numero: c.numero, cae: encontrado.cae, caeVencimiento: encontrado.caeVencimiento, observaciones: [], recuperada: true };
      }
      return { estado: 'incierta', numero: c.numero, motivo: `El número ${c.numero} existe en ARCA pero con otros datos (total ${encontrado.impTotal}). Revisar a mano.` };
    } catch {
      await new Promise((res) => setTimeout(res, 2000 * (intento + 1)));
    }
  }
  return { estado: 'incierta', numero: c.numero, motivo: `${motivo}; no se pudo consultar ARCA para confirmar` };
}
