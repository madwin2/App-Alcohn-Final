import { describe, expect, it } from 'vitest';
import { checkImage, machinedCoverage } from './checkImage';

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

  it('como sale: los huecos a los que no llega la fresa quedan negros', () => {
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
});
