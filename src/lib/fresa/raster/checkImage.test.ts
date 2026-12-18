import { describe, expect, it } from 'vitest';
import { checkImage, inkFromCoverage, machinedCoverage } from './checkImage';

/** Un bloque negro con puntitos blancos (como los brillos de una ilustración) y una ranura. */
function dibujo() {
  const w = 1200;
  const h = 800;
  const cov = new Uint8Array(w * h);
  for (let y = 100; y < 700; y++) for (let x = 100; x < 1100; x++) cov[y * w + x] = 255;
  // Huequitos blancos de 16 px cada 60 px.
  for (let cy = 160; cy < 660; cy += 60)
    for (let cx = 160; cx < 1060; cx += 60)
      for (let y = cy - 8; y < cy + 8; y++) for (let x = cx - 8; x < cx + 8; x++) cov[y * w + x] = 0;
  return { cov, w, h };
}

describe('checkImage', () => {
  it('lo que se rellena baja al agrandar la medida (aunque los lugares suban)', () => {
    const { cov, w, h } = dibujo();
    const pcts = [20, 40, 80].map((mm) => checkImage({ cov, width: w, height: h, longSideMm: mm })!.rellenoPct.total);
    expect(pcts[0]).toBeGreaterThan(0);
    expect(pcts[1]).toBeLessThanOrEqual(pcts[0]);
    expect(pcts[2]).toBeLessThanOrEqual(pcts[1]);
  });

  it('muestra: los huecos graves quedan negros, lo que se nota no', () => {
    const { cov, w, h } = dibujo();
    const r = checkImage({ cov, width: w, height: h, longSideMm: 20 })!;
    expect(r.counts.alta).toBeGreaterThan(0);
    const out = machinedCoverage(cov, w, h, r);
    // El centro de un puntito queda negro; el blanco de afuera sigue blanco.
    expect(out[160 * w + 160]).toBe(255);
    expect(out[20 * w + 20]).toBe(0);
    // Lo que ya era negro no cambia.
    expect(out[400 * w + 120]).toBe(255);
    // A una medida donde la fresa entra, el dibujo queda igual.
    const grande = checkImage({ cov, width: w, height: h, longSideMm: 400 })!;
    const igual = machinedCoverage(cov, w, h, grande);
    expect(igual[160 * w + 160]).toBe(0);
  });

  it('lo naranja (se nota) no se rellena en la muestra', () => {
    // Dos barras separadas por 0,40 mm: «se nota», no grave.
    const w = 800;
    const h = 400;
    const cov = new Uint8Array(w * h);
    for (let y = 100; y < 300; y++) {
      for (let x = 100; x < 380; x++) cov[y * w + x] = 255;
      for (let x = 400; x < 700; x++) cov[y * w + x] = 255;
    }
    // 600 px de ancho de tinta = 12 mm → 0,02 mm/px; el espacio de 20 px = 0,40 mm.
    const r = checkImage({ cov, width: w, height: h, longSideMm: 12 })!;
    expect(r.counts.alta).toBe(0);
    expect(r.counts.media).toBeGreaterThan(0);
    const out = machinedCoverage(cov, w, h, r);
    expect(out[200 * w + 390]).toBe(0);
  });

  it('una línea gris borrosa cortada se lee entera; un espacio blanco no se cierra', () => {
    const w = 40;
    const h = 5;
    const val = new Float32Array(w * h);
    // Fila 1: línea gris alternando 140 / 100 (cortada si se mira solo el 50 %).
    for (let x = 0; x < w; x++) val[1 * w + x] = x % 3 === 0 ? 100 : 140;
    // Fila 3: dos negros con un espacio casi blanco de 2 píxeles (con borde gris).
    for (let x = 0; x < w; x++) val[3 * w + x] = x < 18 ? 255 : x === 18 || x === 21 ? 90 : x < 21 ? 10 : 255;
    const ink = inkFromCoverage(val, w, h);
    expect([...ink.slice(w, 2 * w)].every((v) => v === 1)).toBe(true);
    expect(ink[3 * w + 19]).toBe(0);
    expect(ink[3 * w + 20]).toBe(0);
  });
});
