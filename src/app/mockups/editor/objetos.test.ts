import { describe, expect, it } from 'vitest';
import { aplicarMascara, DEFAULTS, moverObjeto, objetoBounds, objetoHit, objetoVacio, type Objeto } from './objetos';

const texto = (o: Partial<Extract<Objeto, { kind: 'texto' }>> = {}): Objeto => ({ ...DEFAULTS.texto, x: 100, y: 100, text: 'HOLA', ...o });

describe('objetos del editor', () => {
  it('texto vacío no se aplica; forma de un punto tampoco', () => {
    expect(objetoVacio(texto({ text: '  ' }))).toBe(true);
    expect(objetoVacio(texto())).toBe(false);
    expect(objetoVacio({ ...DEFAULTS.forma, x0: 5, y0: 5, x1: 6, y1: 6 })).toBe(true);
  });

  it('el texto en arco se toma sobre el anillo o desde el centro', () => {
    const o = texto({ curva: 'arriba', radioMm: 10, altoMm: 2 });
    // 10 px por mm: radio 100 px, letras de 20 px.
    expect(objetoHit(o, { x: 100, y: 0 }, 10, 4)).toBe(true);
    expect(objetoHit(o, { x: 100, y: 100 }, 10, 4)).toBe(true);
    expect(objetoHit(o, { x: 100, y: 60 }, 10, 4)).toBe(false);
  });

  it('mover desplaza todo el objeto', () => {
    const f = moverObjeto({ ...DEFAULTS.forma, x0: 0, y0: 0, x1: 10, y1: 20 }, 5, -5);
    expect(f).toMatchObject({ x0: 5, y0: -5, x1: 15, y1: 15 });
    const p = moverObjeto({ ...DEFAULTS.pluma, puntos: [{ x: 1, y: 1, hx: 2, hy: 0 }], cerrado: false }, 1, 1);
    expect(p.kind === 'pluma' && p.puntos[0]).toEqual({ x: 2, y: 2, hx: 2, hy: 0 });
    expect(objetoBounds(f, 10)).toEqual({ x: 5, y: -5, w: 10, h: 20 });
  });

  it('pintar suma tinta y borrar la saca, solo donde toca la máscara', () => {
    const w = 4;
    const cov = new Uint8Array([0, 100, 255, 255, 0, 0, 0, 0]);
    const mask = new Uint8Array([255, 200, 0, 128, 0, 0, 0, 0]);
    const rect = { x: 0, y: 0, w: 4, h: 1 };
    const pint = cov.slice();
    aplicarMascara(pint, w, mask, rect, false);
    expect([...pint.slice(0, 4)]).toEqual([255, 200, 255, 255]);
    const borr = cov.slice();
    aplicarMascara(borr, w, mask, rect, true);
    expect([...borr.slice(0, 4)]).toEqual([0, 55, 255, 127]);
  });
});
