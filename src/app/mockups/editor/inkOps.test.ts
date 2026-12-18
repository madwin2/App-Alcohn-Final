import { describe, expect, it } from 'vitest';
import { imageToCoverage, otsu } from './inkImport';
import { dab, invertInk, offsetInk, polygonMask, strokeSegment } from './inkOps';

const W = 60;
const H = 40;

function solidRect(cov: Uint8Array, x0: number, y0: number, w: number, h: number) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) cov[y * W + x] = 255;
}
const inkCount = (cov: Uint8Array) => cov.reduce((n, v) => n + (v >= 128 ? 1 : 0), 0);

describe('operaciones de tinta', () => {
  it('pincel y goma', () => {
    const cov = new Uint8Array(W * H);
    dab(cov, W, H, 20, 20, 5, 'paint');
    const painted = inkCount(cov);
    expect(painted).toBeGreaterThan(70); // ≈ π·5² = 78
    expect(painted).toBeLessThan(90);
    dab(cov, W, H, 20, 20, 3, 'erase');
    expect(inkCount(cov)).toBeLessThan(painted - 20);
  });

  it('un trazo pinta toda la línea', () => {
    const cov = new Uint8Array(W * H);
    strokeSegment(cov, W, H, { x: 5, y: 10 }, { x: 50, y: 10 }, 2, 'paint');
    for (let x = 6; x < 50; x++) expect(cov[10 * W + x]).toBe(255);
  });

  it('engrosar y afinar mueven el borde lo pedido', () => {
    const cov = new Uint8Array(W * H);
    solidRect(cov, 20, 10, 10, 20);
    offsetInk(cov, W, H, 2);
    expect(inkCount(cov)).toBe(14 * 24 - 4); // esquinas redondeadas
    offsetInk(cov, W, H, -4);
    expect(inkCount(cov)).toBe(6 * 16);
  });

  it('afinar con mínimo no rompe un trazo fino', () => {
    const cov = new Uint8Array(W * H);
    solidRect(cov, 5, 5, 3, 30); // trazo de 3 px
    solidRect(cov, 30, 5, 20, 30); // bloque grueso
    offsetInk(cov, W, H, -2, null, 4);
    for (let y = 6; y < 34; y++) expect(cov[y * W + 6]).toBe(255); // el fino sigue entero
    expect(cov[20 * W + 30]).toBe(0); // el grueso se afinó
    expect(cov[20 * W + 32]).toBe(255);
  });

  it('afinar con mínimo no corta una unión fina pegada a un trazo grueso', () => {
    const cov = new Uint8Array(W * H);
    solidRect(cov, 10, 5, 16, 30); // trazo grueso
    solidRect(cov, 26, 18, 20, 3); // unión fina de 3 px que sale del grueso
    offsetInk(cov, W, H, -1, null, 4);
    for (let x = 18; x < 45; x++) expect(cov[19 * W + x]).toBeGreaterThanOrEqual(128);
  });

  it('afinar con mínimo no deja puntitos en las esquinas', () => {
    const cov = new Uint8Array(W * H);
    solidRect(cov, 10, 5, 20, 30);
    offsetInk(cov, W, H, -2, null, 4);
    expect(cov[5 * W + 10]).toBe(0);
    expect(cov[34 * W + 29]).toBe(0);
    expect(inkCount(cov)).toBe(16 * 26);
  });

  it('afinar con mínimo no deja un halo gris del borde viejo', () => {
    const cov = new Uint8Array(W * H);
    solidRect(cov, 10, 5, 20, 30);
    for (let y = 5; y < 35; y++) cov[y * W + 30] = 100; // borde suave (antialias)
    offsetInk(cov, W, H, -2, null, 4);
    for (let y = 8; y < 32; y++) expect(cov[y * W + 30]).toBe(0);
  });

  it('engrosar con máscara solo cambia adentro', () => {
    const cov = new Uint8Array(W * H);
    solidRect(cov, 5, 10, 6, 10);
    solidRect(cov, 40, 10, 6, 10);
    const mask = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < 30; x++) mask[y * W + x] = 255;
    offsetInk(cov, W, H, 2, mask);
    expect(cov[15 * W + 3]).toBe(255); // creció la izquierda
    expect(cov[15 * W + 38]).toBe(0); // la derecha no
  });

  it('invertir no deja un rectángulo negro alrededor', () => {
    const cov = new Uint8Array(W * H).fill(255);
    solidRect(cov, 0, 0, W, H);
    // Letra blanca (un hueco) en un fondo negro.
    for (let y = 15; y < 25; y++) for (let x = 25; x < 35; x++) cov[y * W + x] = 0;
    invertInk(cov, W, H);
    expect(inkCount(cov)).toBe(100);
    expect(cov[0]).toBe(0);
  });

  it('máscara de un polígono', () => {
    const m = polygonMask(
      [
        { x: 10, y: 10 },
        { x: 20, y: 10 },
        { x: 20, y: 20 },
        { x: 10, y: 20 },
      ],
      W,
      H,
    )!;
    expect(m.mask.reduce((n, v) => n + (v ? 1 : 0), 0)).toBe(100);
  });
});

function rgba(w: number, h: number, fill: (x: number, y: number) => [number, number, number, number]) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [r, g, b, a] = fill(x, y);
      data.set([r, g, b, a], (y * w + x) * 4);
    }
  return { data, width: w, height: h };
}
const inLogo = (x: number, y: number) => x >= 10 && x < 30 && y >= 10 && y < 20;

describe('importar imagen a tinta', () => {
  it('logo de color sobre blanco', () => {
    const img = rgba(40, 30, (x, y) => (inLogo(x, y) ? [220, 40, 40, 255] : [255, 255, 255, 255]));
    expect(inkCount(imageToCoverage(img))).toBe(200);
  });

  it('logo claro sobre fondo negro', () => {
    const img = rgba(40, 30, (x, y) => (inLogo(x, y) ? [250, 240, 120, 255] : [10, 10, 10, 255]));
    expect(inkCount(imageToCoverage(img))).toBe(200);
  });

  it('capa con colores sobre transparente (Photoshop)', () => {
    const img = rgba(40, 30, (x, y) => (inLogo(x, y) ? [30, 90, 200, 255] : [0, 0, 0, 0]));
    expect(inkCount(imageToCoverage(img))).toBe(200);
  });

  it('blanco opaco adentro de un logo transparente cuenta como papel', () => {
    const img = rgba(40, 30, (x, y) =>
      inLogo(x, y) ? (x >= 18 && x < 22 ? [255, 255, 255, 255] : [0, 0, 0, 255]) : [0, 0, 0, 0],
    );
    expect(inkCount(imageToCoverage(img))).toBe(160);
  });

  it('otsu separa dos grupos', () => {
    const hist = new Array(256).fill(0);
    hist[20] = 100;
    hist[200] = 100;
    const t = otsu(hist);
    expect(t).toBeGreaterThanOrEqual(20);
    expect(t).toBeLessThan(200);
  });
});
