/**
 * El chequeo por píxeles tiene que decir lo mismo que el de vectores.
 * Cada caso se dibuja como polígonos, se analiza con `analyzeBlackRegion`
 * (vectores) y, rasterizado, con `analyzeRaster` (píxeles).
 */
import { describe, expect, it } from 'vitest';
import { analyzeBlackRegion } from '../analyze';
import { difference, toPath64, union, type Paths64 } from '../geometry';
import type { Pt } from '../pathData';
import { analyzeRaster } from './analyzeRaster';

type Poly = Pt[];
/** Una figura: polígonos que suman y polígonos que restan (agujeros). */
interface Figure {
  add: Poly[];
  sub?: Poly[];
}

const rect = (x: number, y: number, w: number, h: number): Poly => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];
const circle = (cx: number, cy: number, r: number, n = 160): Poly =>
  Array.from({ length: n }, (_, k) => ({ x: cx + r * Math.cos((2 * Math.PI * k) / n), y: cy + r * Math.sin((2 * Math.PI * k) / n) }));

function pointInPoly(p: Pt, poly: Poly): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function vectorBlack(fig: Figure): Paths64 {
  const add = union(fig.add.map((p) => toPath64(p, 1)));
  return fig.sub?.length ? difference(add, union(fig.sub.map((p) => toPath64(p, 1)))) : add;
}

/** Rasteriza con 4×4 muestras por píxel (como el antialias de una imagen) y umbral 50 %. */
function rasterize(fig: Figure, mmPerPx: number) {
  const pts = fig.add.flat();
  const maxX = Math.max(...pts.map((p) => p.x)) + 0.5;
  const maxY = Math.max(...pts.map((p) => p.y)) + 0.5;
  const width = Math.ceil(maxX / mmPerPx);
  const height = Math.ceil(maxY / mmPerPx);
  const ink = new Uint8Array(width * height);
  const N = 4;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let hits = 0;
      for (let sy = 0; sy < N; sy++) {
        for (let sx = 0; sx < N; sx++) {
          const p = { x: (x + (sx + 0.5) / N) * mmPerPx, y: (y + (sy + 0.5) / N) * mmPerPx };
          const inAdd = fig.add.some((poly) => pointInPoly(p, poly));
          const inSub = fig.sub?.some((poly) => pointInPoly(p, poly)) ?? false;
          if (inAdd && !inSub) hits++;
        }
      }
      ink[y * width + x] = hits * 2 >= N * N ? 1 : 0;
    }
  }
  return { ink, width, height };
}

function counts(zones: Array<{ severity: string }>) {
  return {
    alta: zones.filter((z) => z.severity === 'alta').length,
    media: zones.filter((z) => z.severity === 'media').length,
  };
}

function both(fig: Figure, mmPerPx = 0.02) {
  const vec = analyzeBlackRegion(vectorBlack(fig));
  const r = rasterize(fig, mmPerPx);
  const ras = analyzeRaster({ ...r, mmPerPx });
  return { vec, ras, vecCounts: counts(vec.zones), rasCounts: counts(ras.zones) };
}

/** Dos barras de 1 × 3 mm separadas `gap` mm. */
const bars = (gap: number): Figure => ({ add: [rect(0.5, 0.5, 1, 3), rect(1.5 + gap, 0.5, 1, 3)] });
/** Una O: aro de radio exterior 1,2 mm con un ojo de diámetro `eye`. */
const letterO = (eye: number): Figure => ({ add: [circle(1.7, 1.7, 1.2)], sub: [circle(1.7, 1.7, eye / 2)] });

describe('chequeo de fresa por píxeles', () => {
  it.each([
    [0.25, 'alta'],
    [0.32, 'alta'],
    [0.4, 'media'],
    [0.5, null],
    [0.7, null],
  ] as const)('espacio de %s mm entre dos letras → %s (igual que vectores)', (gap, expected) => {
    const { vec, ras, vecCounts, rasCounts } = both(bars(gap));
    expect(rasCounts).toEqual(vecCounts);
    const worst = ras.zones[0]?.severity ?? null;
    expect(worst).toBe(expected);
    if (expected) {
      expect(ras.zones[0].kind).toBe('paso_angosto');
      expect(ras.zones[0].markWidthMm).toBeCloseTo(vec.zones[0].markWidthMm!, 1);
    }
  });

  it.each([
    [0.3, 'alta'],
    [0.55, 'media'],
    [0.9, null],
  ] as const)('ojo de %s mm → %s (igual que vectores)', (eye, expected) => {
    const { ras, vecCounts, rasCounts } = both(letterO(eye));
    expect(rasCounts).toEqual(vecCounts);
    expect(ras.zones.find((z) => z.severity !== 'baja')?.severity ?? null).toBe(expected);
    if (expected) expect(ras.zones[0].kind).toBe('hueco_cerrado');
  });

  it('mide el ojo con error menor a 0,05 mm', () => {
    const { ras } = both(letterO(0.55));
    expect(ras.zones[0].markWidthMm!).toBeGreaterThan(0.5);
    expect(ras.zones[0].markWidthMm!).toBeLessThan(0.6);
  });

  it('dos círculos que se tocan en un punto: se nota, no es grave', () => {
    const fig: Figure = { add: [circle(1.5, 1.5, 1), circle(3.7, 1.5, 1)] };
    const { vecCounts, rasCounts, ras } = both(fig);
    expect(rasCounts).toEqual(vecCounts);
    expect(ras.zones[0]?.severity).toBe('media');
  });

  it('una V (ángulo cerrado) no da aviso', () => {
    // Dos trazos que se juntan abajo en punta.
    const fig: Figure = {
      add: [
        [{ x: 0.5, y: 0.5 }, { x: 1.1, y: 0.5 }, { x: 2.2, y: 3.5 }, { x: 1.7, y: 3.5 }],
        [{ x: 3.3, y: 0.5 }, { x: 3.9, y: 0.5 }, { x: 2.8, y: 3.5 }, { x: 1.7, y: 3.5 }],
      ],
    };
    const { vecCounts, rasCounts } = both(fig);
    expect(rasCounts).toEqual(vecCounts);
    expect(rasCounts).toEqual({ alta: 0, media: 0 });
  });

  it('ranura angosta dentro de una pieza: igual que vectores', () => {
    const fig: Figure = { add: [rect(0.5, 0.5, 2, 3)], sub: [rect(1.4, 0.4, 0.2, 1.6)] };
    const { vecCounts, rasCounts } = both(fig);
    expect(rasCounts).toEqual(vecCounts);
  });

  it('da lo mismo con otra resolución (0,035 mm por píxel)', () => {
    for (const gap of [0.3, 0.4, 0.55]) {
      const { vecCounts, rasCounts } = both(bars(gap), 0.035);
      expect(rasCounts).toEqual(vecCounts);
    }
  });

  it('el mapa marca los píxeles del problema', () => {
    const { ras } = both(bars(0.3));
    expect(ras.overlay.some((v) => v === 2)).toBe(true);
    const clean = both(bars(0.6)).ras;
    expect(clean.overlay.every((v) => v === 0)).toBe(true);
  });

  it('una línea finita cortada en pedacitos no da «partes que se pegan»; dos partes de verdad sí', () => {
    const w = 400;
    const h = 120;
    const ink = new Uint8Array(w * h);
    // Línea de 2 px (0,04 mm) cortada cada 12 px con espacios de 3 px (0,06 mm).
    for (let x = 20; x < 380; x++) if ((x - 20) % 15 < 12) for (let y = 30; y < 32; y++) ink[y * w + x] = 1;
    // Dos barras gruesas (0,6 mm) separadas por 5 px (0,10 mm).
    for (let y = 70; y < 100; y++) {
      for (let x = 20; x < 190; x++) ink[y * w + x] = 1;
      for (let x = 195; x < 380; x++) ink[y * w + x] = 1;
    }
    const r = analyzeRaster({ ink, width: w, height: h, mmPerPx: 0.02 });
    const pasos = r.zones.filter((z) => z.kind === 'paso_angosto' && z.severity !== 'baja');
    expect(pasos.length).toBe(1);
    expect(pasos[0].center.y).toBeGreaterThan(70 * 0.02);
  });
});
