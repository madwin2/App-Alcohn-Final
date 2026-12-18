/**
 * Capas del editor: texto, formas y trazados que quedan como vector (editables)
 * encima del dibujo de píxeles. El chequeo de fresa, la muestra y lo que se
 * guarda usan el dibujo «compuesto»: el de píxeles más cada capa visible, en
 * orden (las que pintan suman tinta, las que borran la sacan).
 */
import { aplicarMascara, rasterizarObjeto, type Objeto } from './objetos';

export interface Capa {
  id: string;
  visible: boolean;
  objeto: Objeto;
}

export const nuevaCapaId = () => crypto.randomUUID();

/** Dibujo compuesto. Sin capas visibles devuelve la misma cobertura (sin copiar). */
export function componer(cov: Uint8Array, width: number, height: number, capas: Capa[], pxPerMm: number): Uint8Array {
  const visibles = capas.filter((c) => c.visible);
  if (!visibles.length) return cov;
  const out = new Uint8Array(cov);
  for (const c of visibles) {
    const r = rasterizarObjeto(c.objeto, width, height, pxPerMm);
    if (r) aplicarMascara(out, width, r.mask, r.rect, c.objeto.borrar);
  }
  return out;
}
