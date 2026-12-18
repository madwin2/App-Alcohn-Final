/**
 * Operaciones puras sobre la cobertura de tinta (Uint8Array, 0–255, fila por
 * fila). Las usa el editor de muestras; no tocan el DOM, así se prueban solas.
 */
import { distanceTransform, labelComponents } from '@/lib/fresa/raster/grid';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function clampRect(r: Rect, width: number, height: number): Rect | null {
  const x0 = Math.max(0, Math.floor(r.x));
  const y0 = Math.max(0, Math.floor(r.y));
  const x1 = Math.min(width, Math.ceil(r.x + r.w));
  const y1 = Math.min(height, Math.ceil(r.y + r.h));
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

export function unionRect(a: Rect | null, b: Rect | null): Rect | null {
  if (!a) return b;
  if (!b) return a;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

export function cropArray(src: Uint8Array, width: number, r: Rect): Uint8Array {
  const out = new Uint8Array(r.w * r.h);
  for (let y = 0; y < r.h; y++) out.set(src.subarray((r.y + y) * width + r.x, (r.y + y) * width + r.x + r.w), y * r.w);
  return out;
}

export function pasteArray(dst: Uint8Array, width: number, r: Rect, data: Uint8Array): void {
  for (let y = 0; y < r.h; y++) dst.set(data.subarray(y * r.w, (y + 1) * r.w), (r.y + y) * width + r.x);
}

/**
 * Un toque de pincel o goma: disco suavizado de radio `radius` (px) centrado
 * en (cx, cy). Devuelve el rectángulo tocado.
 */
export function dab(
  cov: Uint8Array,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radius: number,
  mode: 'paint' | 'erase',
): Rect | null {
  const r = clampRect({ x: cx - radius - 1, y: cy - radius - 1, w: 2 * radius + 3, h: 2 * radius + 3 }, width, height);
  if (!r) return null;
  for (let y = r.y; y < r.y + r.h; y++) {
    for (let x = r.x; x < r.x + r.w; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const a = Math.min(1, Math.max(0, radius + 0.5 - d));
      if (a <= 0) continue;
      const i = y * width + x;
      const v = Math.round(a * 255);
      if (mode === 'paint') {
        if (cov[i] < v) cov[i] = v;
      } else if (cov[i] > 255 - v) cov[i] = 255 - v;
    }
  }
  return r;
}

/** Trazo entre dos puntos: toques cada cuarto de radio. */
export function strokeSegment(
  cov: Uint8Array,
  width: number,
  height: number,
  from: { x: number; y: number },
  to: { x: number; y: number },
  radius: number,
  mode: 'paint' | 'erase',
): Rect | null {
  const len = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(1, Math.ceil(len / Math.max(0.5, radius * 0.25)));
  let dirty: Rect | null = null;
  for (let k = 1; k <= steps; k++) {
    const t = k / steps;
    dirty = unionRect(dirty, dab(cov, width, height, from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t, radius, mode));
  }
  return dirty;
}

/**
 * Engrosa (`deltaPx` > 0) o afina (< 0) la tinta, como un offset paralelo, con
 * borde suave. Si hay `mask` (0–255, del tamaño del documento), solo cambia
 * adentro de la máscara. Trabaja en la caja de la tinta con margen.
 *
 * Al afinar con `minHalfPx`, los trazos de menos de `2 × (afinado + minHalfPx)`
 * que están lejos de una parte gruesa no se tocan (como la corrección de
 * vectores, que no afina trazos por debajo de 0,4 mm). Donde un trazo fino nace
 * de uno grueso, se afina un poco junto con el grueso.
 */
export function offsetInk(
  cov: Uint8Array,
  width: number,
  height: number,
  deltaPx: number,
  mask?: Uint8Array | null,
  minHalfPx = 0,
): Rect | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (cov[y * width + x] < 128) continue;
      if (mask && !mask[y * width + x]) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return null;
  const pad = Math.ceil(Math.abs(deltaPx)) + 3;
  const r = clampRect({ x: minX - pad, y: minY - pad, w: maxX - minX + 1 + 2 * pad, h: maxY - minY + 1 + 2 * pad }, width, height);
  if (!r) return null;
  const local = cropArray(cov, width, r);
  const dIn = distanceTransform(r.w, r.h, (i) => local[i] < 128); // tinta → papel
  const dOut = distanceTransform(r.w, r.h, (i) => local[i] >= 128); // papel → tinta
  // Al afinar se protegen los trazos finos enteros. Fino = lo que no cubre
  // un círculo de radio (afinado + mínimo) metido en la tinta. De eso, lo largo
  // es un trazo (se deja igual, con su unión al trazo grueso); lo corto es una
  // esquina de un trazo grueso (se afina con él, así no quedan puntitos).
  const keepMask = deltaPx < 0 && minHalfPx > 0 ? thinStrokesMask(local, dIn, r.w, r.h, -deltaPx, -deltaPx + minHalfPx) : null;
  for (let ly = 0; ly < r.h; ly++) {
    for (let lx = 0; lx < r.w; lx++) {
      const li = ly * r.w + lx;
      const gi = (r.y + ly) * width + r.x + lx;
      if (mask && !mask[gi]) continue;
      // Distancia con signo al borde (negativa adentro de la tinta).
      const sd = local[li] >= 128 ? -(dIn[li] - 0.5) : dOut[li] - 0.5;
      // Solo el borde que se va a afinar; lo fino queda como estaba.
      if (keepMask?.[li]) continue;
      const v = Math.min(1, Math.max(0, 0.5 - (sd - deltaPx)));
      const m = mask ? mask[gi] / 255 : 1;
      cov[gi] = Math.round(cov[gi] * (1 - m) + v * 255 * m);
    }
  }
  return r;
}

/**
 * Invierte (para logos en negativo): lo blanco pasa a tinta, y el fondo que
 * queda tocando el borde de la imagen se borra, así no aparece un rectángulo
 * negro alrededor.
 */
export function invertInk(cov: Uint8Array, width: number, height: number): void {
  for (let i = 0; i < cov.length; i++) cov[i] = 255 - cov[i];
  const seen = new Uint8Array(cov.length);
  const stack: number[] = [];
  const push = (i: number) => {
    if (!seen[i] && cov[i] >= 64) {
      seen[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < width; x++) {
    push(x);
    push((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    push(y * width);
    push(y * width + width - 1);
  }
  while (stack.length) {
    const i = stack.pop()!;
    cov[i] = 0;
    const x = i % width;
    const y = (i - x) / width;
    if (x > 0) push(i - 1);
    if (x < width - 1) push(i + 1);
    if (y > 0) push(i - width);
    if (y < height - 1) push(i + width);
  }
}

/**
 * Píxeles (de una ventana) que hay que dejar igual al afinar: los trazos más
 * finos que `2 × rho` y largos (no las esquinas de un trazo grueso), más lo
 * que los une al resto de la tinta (hasta `delta + 1` alrededor).
 */
function thinStrokesMask(local: Uint8Array, dIn: Float32Array, w: number, h: number, delta: number, rho: number): Uint8Array {
  const ink = (i: number) => local[i] >= 128;
  const dCenters = distanceTransform(w, h, (i) => ink(i) && dIn[i] - 0.5 >= rho);
  const thin = (i: number) => ink(i) && dCenters[i] > rho + 0.5;
  const lab = labelComponents(w, h, thin, true);
  const keepLabel = new Uint8Array(lab.count + 1);
  const maxR = new Float32Array(lab.count + 1);
  for (let i = 0; i < w * h; i++) {
    const l = lab.labels[i];
    if (l) maxR[l] = Math.max(maxR[l], dIn[i] - 0.5);
  }
  for (let l = 1; l <= lab.count; l++) {
    // Largo ≈ área / ancho: una esquina da menos de ~1,2 rho; un trazo, su largo.
    const length = lab.stats[l].area / (2 * Math.max(0.5, maxR[l]));
    keepLabel[l] = length >= 1.5 * rho ? 1 : 0;
  }
  const dKeep = distanceTransform(w, h, (i) => keepLabel[lab.labels[i]] === 1 && lab.labels[i] > 0);
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) if (dKeep[i] <= delta + 1) out[i] = 1;
  return out;
}

/** Píxel adentro de un polígono (par/impar). */
export function pointInPolygon(px: number, py: number, poly: Array<{ x: number; y: number }>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > py !== b.y > py && px < ((b.x - a.x) * (py - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Máscara (0/255) de un polígono, recortada a su caja. */
export function polygonMask(
  poly: Array<{ x: number; y: number }>,
  width: number,
  height: number,
): { rect: Rect; mask: Uint8Array } | null {
  if (poly.length < 3) return null;
  const xs = poly.map((p) => p.x);
  const ys = poly.map((p) => p.y);
  const rect = clampRect(
    { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs) + 1, h: Math.max(...ys) - Math.min(...ys) + 1 },
    width,
    height,
  );
  if (!rect) return null;
  const mask = new Uint8Array(rect.w * rect.h);
  // Barrido por fila: cruces con los lados.
  const xsCross: number[] = [];
  for (let ly = 0; ly < rect.h; ly++) {
    const py = rect.y + ly + 0.5;
    xsCross.length = 0;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i];
      const b = poly[j];
      if (a.y > py !== b.y > py) xsCross.push(a.x + ((py - a.y) * (b.x - a.x)) / (b.y - a.y));
    }
    xsCross.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xsCross.length; k += 2) {
      const from = Math.max(rect.x, Math.ceil(xsCross[k] - 0.5));
      const to = Math.min(rect.x + rect.w - 1, Math.floor(xsCross[k + 1] - 0.5));
      for (let x = from; x <= to; x++) mask[ly * rect.w + (x - rect.x)] = 255;
    }
  }
  return { rect, mask };
}

/** Cobertura de tinta → RGBA negro con transparencia (para dibujar). */
export function coverageToRgba(cov: Uint8Array, out: Uint8ClampedArray): void {
  for (let i = 0, p = 0; i < cov.length; i++, p += 4) {
    out[p] = 0;
    out[p + 1] = 0;
    out[p + 2] = 0;
    out[p + 3] = cov[i];
  }
}
