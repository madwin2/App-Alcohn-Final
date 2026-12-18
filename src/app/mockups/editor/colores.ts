/**
 * «Colores»: separa los colores del logo original (k-medias sobre una copia
 * chica) y arma la tinta eligiendo cuáles pasan a negro y cuáles a blanco.
 * El borde entre un color negro y uno blanco queda suave (antialias) según qué
 * tan cerca está cada píxel de uno y otro.
 */
import type { Placement } from './inkDoc';

export interface ColorLogo {
  r: number;
  g: number;
  b: number;
  /** Fracción de los píxeles visibles del logo con este color. */
  share: number;
  negro: boolean;
}

const MAX_COLORS = 8;
/** Colores más parecidos que esto (distancia RGB) se juntan. */
const MERGE_DIST = 38;
/** Colores con menos de esta fracción se descartan (bordes, ruido). */
const MIN_SHARE = 0.004;

type RGB = [number, number, number];

const lum = (c: { r: number; g: number; b: number }) => 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
const dist2 = (a: RGB, b: RGB) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

function pixelsOf(img: CanvasImageSource, w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('No se pudo leer la imagen');
  ctx.drawImage(img, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}

/** Colores del logo, del más usado al menos usado. Lo oscuro arranca en negro. */
export function extraerColores(img: HTMLImageElement): ColorLogo[] {
  const k = Math.min(1, 220 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * k));
  const h = Math.max(1, Math.round(img.naturalHeight * k));
  const data = pixelsOf(img, w, h);
  const px: RGB[] = [];
  for (let i = 0; i < w * h; i++) {
    if (data[i * 4 + 3] < 128) continue;
    px.push([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]);
  }
  if (!px.length) return [];
  // k-medias con arranque k-means++ determinista (el más lejano cada vez).
  const centers: RGB[] = [px[0]];
  while (centers.length < MAX_COLORS) {
    let best = -1;
    let bestD = 0;
    for (let i = 0; i < px.length; i += 3) {
      let d = Infinity;
      for (const c of centers) d = Math.min(d, dist2(px[i], c));
      if (d > bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best < 0 || bestD < MERGE_DIST ** 2) break;
    centers.push(px[best]);
  }
  const assign = new Int32Array(px.length);
  for (let it = 0; it < 10; it++) {
    const sum = centers.map(() => [0, 0, 0, 0]);
    px.forEach((p, i) => {
      let bi = 0;
      let bd = Infinity;
      centers.forEach((c, j) => {
        const d = dist2(p, c);
        if (d < bd) {
          bd = d;
          bi = j;
        }
      });
      assign[i] = bi;
      const s = sum[bi];
      s[0] += p[0];
      s[1] += p[1];
      s[2] += p[2];
      s[3]++;
    });
    centers.forEach((_c, j) => {
      const s = sum[j];
      if (s[3]) centers[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
    });
  }
  const counts = centers.map(() => 0);
  for (let i = 0; i < px.length; i++) counts[assign[i]]++;
  // Juntar parecidos.
  const out: Array<{ c: RGB; n: number }> = [];
  centers
    .map((c, j) => ({ c, n: counts[j] }))
    .sort((a, b) => b.n - a.n)
    .forEach((e) => {
      const near = out.find((o) => dist2(o.c, e.c) < MERGE_DIST ** 2);
      if (near) near.n += e.n;
      else out.push({ ...e });
    });
  return out
    .filter((e) => e.n / px.length >= MIN_SHARE)
    .map((e) => {
      const col = { r: Math.round(e.c[0]), g: Math.round(e.c[1]), b: Math.round(e.c[2]) };
      return { ...col, share: e.n / px.length, negro: lum(col) < 128 };
    });
}

/**
 * Cobertura del documento a partir del original y de qué colores van a negro.
 * Lo transparente es papel. Si todos van a negro (o ninguno), queda todo igual.
 */
export function coberturaDesdeColores(
  img: HTMLImageElement,
  width: number,
  height: number,
  placement: Placement,
  colores: ColorLogo[],
): Uint8Array {
  const cov = new Uint8Array(width * height);
  const negros: RGB[] = colores.filter((c) => c.negro).map((c) => [c.r, c.g, c.b]);
  const blancos: RGB[] = colores.filter((c) => !c.negro).map((c) => [c.r, c.g, c.b]);
  if (!negros.length) return cov;
  const data = pixelsOf(img, placement.w, placement.h);
  for (let y = 0; y < placement.h; y++) {
    for (let x = 0; x < placement.w; x++) {
      const i = (y * placement.w + x) * 4;
      const a = data[i + 3];
      if (!a) continue;
      const p: RGB = [data[i], data[i + 1], data[i + 2]];
      let db = Infinity;
      for (const n of negros) db = Math.min(db, dist2(p, n));
      let dw = Infinity;
      for (const w of blancos) dw = Math.min(dw, dist2(p, w));
      let t: number;
      if (!blancos.length) t = 1;
      else {
        const sb = Math.sqrt(db);
        const sw = Math.sqrt(dw);
        // 0,5 en el medio; borde suave en un tramo corto.
        t = Math.min(1, Math.max(0, (sw / (sb + sw + 1e-6) - 0.5) * 3 + 0.5));
      }
      const v = Math.round(t * a);
      const gx = placement.x + x;
      const gy = placement.y + y;
      if (gx >= 0 && gy >= 0 && gx < width && gy < height) cov[gy * width + gx] = v;
    }
  }
  return cov;
}
