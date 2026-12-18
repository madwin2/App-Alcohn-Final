// @vitest-environment jsdom
/**
 * Logos reales (`../__fixtures__/*.svg`): el chequeo por píxeles, sobre el
 * logo rasterizado, tiene que encontrar casi los mismos lugares graves y «se nota»
 * que el chequeo de vectores, a varias medidas. Diferencia tolerada: 2 lugares
 * o 15 % (casos al límite por la grilla: una unión finísima que la imagen no
 * dibuja, un rincón justo en el corte de profundidad). Las rendijas cerradas de
 * 0,35–0,45 mm en píxeles son «se nota» (en vectores, graves).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyzeBlackRegion, buildBlackRegion } from '../analyze';
import { groupZones } from '../engine';
import { geometryBox, parseSvgShapes } from '../svgShapes';
import { UM, type Paths64 } from '../geometry';
import { analyzeRaster } from './analyzeRaster';

/** Relleno por barrido (par/impar) con 4×4 muestras por píxel, umbral 50 %. */
function rasterizePaths(black: Paths64, mmPerPx: number) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of black) for (const q of p) {
    minX = Math.min(minX, q.x);
    minY = Math.min(minY, q.y);
    maxX = Math.max(maxX, q.x);
    maxY = Math.max(maxY, q.y);
  }
  const pxUm = mmPerPx * UM;
  const marginPx = 10;
  const ox = minX - marginPx * pxUm;
  const oy = minY - marginPx * pxUm;
  const width = Math.ceil((maxX - minX) / pxUm) + 2 * marginPx;
  const height = Math.ceil((maxY - minY) / pxUm) + 2 * marginPx;
  const N = 4;
  const cov = new Uint8Array(width * height);
  const edges: Array<[number, number, number, number]> = [];
  for (const p of black) {
    for (let i = 0; i < p.length; i++) {
      const a = p[i];
      const b = p[(i + 1) % p.length];
      if (a.y !== b.y) edges.push([(a.x - ox) / pxUm, (a.y - oy) / pxUm, (b.x - ox) / pxUm, (b.y - oy) / pxUm]);
    }
  }
  const xs: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let sy = 0; sy < N; sy++) {
      const yy = y + (sy + 0.5) / N;
      xs.length = 0;
      for (const [x1, y1, x2, y2] of edges) {
        if (y1 > yy !== y2 > yy) xs.push(x1 + ((yy - y1) * (x2 - x1)) / (y2 - y1));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        // Muestras en x: (x + (sx + 0.5) / N).
        const from = Math.max(0, Math.ceil(xs[k] * N - 0.5));
        const to = Math.min(width * N - 1, Math.floor(xs[k + 1] * N - 0.5));
        for (let sxAll = from; sxAll <= to; sxAll++) cov[y * width + (sxAll >> 2)]++;
      }
    }
  }
  const ink = new Uint8Array(width * height);
  for (let i = 0; i < ink.length; i++) ink[i] = cov[i] * 2 >= N * N ? 1 : 0;
  return { ink, width, height };
}

const FIXTURES = ['4708', 'la-maria-toro', 'magui-lucero'];

describe('chequeo por píxeles contra vectores en logos reales', () => {
  for (const name of FIXTURES) {
    it(`${name}: casi los mismos lugares graves y «se nota»`, () => {
      const svg = readFileSync(`src/lib/fresa/__fixtures__/${name}.svg`, 'utf8');
      const parsed = parseSvgShapes(svg);
      const box = geometryBox(parsed)!;
      for (const largoMm of [25, 40]) {
        const mmPerUnit = largoMm / Math.max(box.maxX - box.minX, box.maxY - box.minY);
        const black = buildBlackRegion(parsed.shapes, mmPerUnit);
        const vec = groupZones(analyzeBlackRegion(black).zones);
        const r = rasterizePaths(black, 0.02);
        const ras = groupZones(analyzeRaster({ ...r, mmPerPx: 0.02 }).zones);
        const c = (g: Array<{ severity: string }>, s: string) => g.filter((x) => x.severity === s).length;
        console.info(
          `${name} @ ${largoMm} mm: vectores ${c(vec, 'alta')} graves / ${c(vec, 'media')} se nota · píxeles ${c(ras, 'alta')} / ${c(ras, 'media')}`,
        );
        // Las rendijas cerradas de 0,35–0,45 mm son «se nota» en píxeles y graves en
        // vectores (a propósito, ADR-032): pueden pasar de grave a «se nota», no al revés.
        const tol = (n: number) => Math.max(2, 0.15 * n);
        expect(c(ras, 'alta') - c(vec, 'alta')).toBeLessThanOrEqual(tol(c(vec, 'alta')));
        const total = (g: Array<{ severity: string }>) => c(g, 'alta') + c(g, 'media');
        expect(Math.abs(total(ras) - total(vec))).toBeLessThanOrEqual(tol(total(vec)));
      }
    }, 120_000);
  }
});
