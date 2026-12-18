/**
 * Chequeo de fresa de una imagen a una medida: arma la grilla de trabajo a
 * partir de la cobertura de tinta del editor y corre `analyzeRaster`.
 *
 * La imagen se lleva a una resolución de trabajo fija en mm (0,02 mm por
 * píxel, o menos fina en sellos grandes para no pasar de ~2400 px), así el
 * chequeo mide igual sin importar el tamaño del archivo que subieron.
 */
import { FRESA_FINA } from '../config';
import { groupZones, type FresaGroup } from '../engine';
import type { FresaZone } from '../analyze';
import { analyzeRaster } from './analyzeRaster';

/** Resolución de trabajo más fina (mm por píxel). */
export const WORK_MIN_MM_PER_PX = 0.02;
/** Lado largo máximo de la grilla de trabajo (px). */
export const WORK_MAX_SIDE_PX = 2400;
/**
 * Si la imagen original tiene menos detalle que esto (mm por píxel a la medida
 * del sello), el chequeo avisa que es aproximado: un espacio de 0,45 mm queda
 * en menos de ~6 píxeles.
 */
export const LOW_RES_MM_PER_PX = 0.075;
/** Cobertura (0–255) desde la que un píxel cuenta como negro. */
export const INK_THRESHOLD = 128;

export interface InkBox {
  minX: number;
  minY: number;
  /** Exclusivos. */
  maxX: number;
  maxY: number;
}

/** Caja de la tinta (cobertura ≥ 50 %), en píxeles del documento. */
export function inkBox(cov: Uint8Array, width: number, height: number): InkBox | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (cov[row + x] < INK_THRESHOLD) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return maxX < 0 ? null : { minX, minY, maxX: maxX + 1, maxY: maxY + 1 };
}

export interface ImageCheckRequest {
  /** Cobertura de tinta por píxel del documento (0 blanco – 255 negro). */
  cov: Uint8Array;
  width: number;
  height: number;
  /** Lado largo del sello (del dibujo, no del archivo), en mm. */
  longSideMm: number;
}

export interface ImageCheckResult {
  longSideMm: number;
  /** mm por píxel del documento a esta medida. */
  docMmPerPx: number;
  /** mm por píxel de la grilla de trabajo. */
  workMmPerPx: number;
  /** Esquina de la grilla de trabajo en píxeles del documento. */
  originX: number;
  originY: number;
  workWidth: number;
  workHeight: number;
  /** 0 nada · 1 se nota · 2 grave, por píxel de trabajo. */
  overlay: Uint8Array;
  /** Zonas en mm desde el origen de la grilla. */
  zones: FresaZone[];
  /** Lugares (zonas cercanas agrupadas, como en vectores), sin los «OK». */
  groups: FresaGroup[];
  counts: { alta: number; media: number };
  /**
   * Qué parte del dibujo cambia al mecanizar (en % de la tinta): el blanco al
   * que la fresa no llega. Baja con la medida (los lugares pueden subir: a
   * medida chica muchos detalles se juntan en una sola mancha).
   */
  rellenoPct: { alta: number; media: number; total: number };
  /** Por píxel de trabajo: 1 = blanco que la fresa no saca (se rellena). */
  unreached: Uint8Array;
  /** La imagen tiene poco detalle para esta medida: el chequeo es aproximado. */
  lowResolution: boolean;
  /** Medida del dibujo en mm (ancho × alto). */
  designMm: { width: number; height: number };
  durationMs: number;
}

/** Muestra bilineal de la cobertura en coordenadas continuas del documento (centros en .5). */
function sample(cov: Uint8Array, width: number, height: number, x: number, y: number): number {
  const fx = x - 0.5;
  const fy = y - 0.5;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const at = (xx: number, yy: number) =>
    xx < 0 || yy < 0 || xx >= width || yy >= height ? 0 : cov[yy * width + xx];
  const a = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
  const b = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
  return a * (1 - ty) + b * ty;
}

export function checkImage(req: ImageCheckRequest): ImageCheckResult | null {
  const t0 = performance.now();
  const box = inkBox(req.cov, req.width, req.height);
  if (!box || !(req.longSideMm > 0)) return null;
  const boxW = box.maxX - box.minX;
  const boxH = box.maxY - box.minY;
  const docMmPerPx = req.longSideMm / Math.max(boxW, boxH);
  const workMmPerPx = Math.max(WORK_MIN_MM_PER_PX, req.longSideMm / WORK_MAX_SIDE_PX);

  // Recorte: la tinta con un margen chico (el análisis agrega el suyo).
  const marginDoc = Math.ceil(0.2 / docMmPerPx) + 1;
  const originX = box.minX - marginDoc;
  const originY = box.minY - marginDoc;
  const spanW = boxW + 2 * marginDoc;
  const spanH = boxH + 2 * marginDoc;
  const k = workMmPerPx / docMmPerPx; // píxeles del documento por píxel de trabajo
  const workWidth = Math.max(1, Math.ceil(spanW / k));
  const workHeight = Math.max(1, Math.ceil(spanH / k));
  // Al bajar resolución se promedian varias muestras; al subirla, una bilineal.
  const n = Math.max(1, Math.ceil(k));
  const ink = new Uint8Array(workWidth * workHeight);
  const limit = INK_THRESHOLD * n * n;
  for (let wy = 0; wy < workHeight; wy++) {
    for (let wx = 0; wx < workWidth; wx++) {
      let sum = 0;
      for (let sy = 0; sy < n; sy++) {
        const y = originY + (wy + (sy + 0.5) / n) * k;
        for (let sx = 0; sx < n; sx++) {
          const x = originX + (wx + (sx + 0.5) / n) * k;
          sum += sample(req.cov, req.width, req.height, x, y);
        }
      }
      ink[wy * workWidth + wx] = sum >= limit ? 1 : 0;
    }
  }

  const res = analyzeRaster({ ink, width: workWidth, height: workHeight, mmPerPx: workMmPerPx, profile: FRESA_FINA });
  const groups = groupZones(res.zones).filter((g) => g.severity !== 'baja');
  let inkPx = 0;
  for (let i = 0; i < ink.length; i++) inkPx += ink[i];
  let altaPx = 0;
  let mediaPx = 0;
  let missPx = 0;
  for (let i = 0; i < res.overlay.length; i++) {
    if (res.overlay[i] === 2) altaPx++;
    else if (res.overlay[i] === 1) mediaPx++;
    missPx += res.unreached[i];
  }
  const pct = (v: number) => (inkPx > 0 ? (100 * v) / inkPx : 0);
  return {
    longSideMm: req.longSideMm,
    docMmPerPx,
    workMmPerPx,
    originX,
    originY,
    workWidth,
    workHeight,
    overlay: res.overlay,
    zones: res.zones,
    groups,
    counts: {
      alta: groups.filter((g) => g.severity === 'alta').length,
      media: groups.filter((g) => g.severity === 'media').length,
    },
    rellenoPct: { alta: pct(altaPx), media: pct(mediaPx), total: pct(missPx) },
    unreached: res.unreached,
    lowResolution: docMmPerPx > LOW_RES_MM_PER_PX,
    designMm: { width: boxW * docMmPerPx, height: boxH * docMmPerPx },
    durationMs: Math.round(performance.now() - t0),
  };
}

/** Punto en mm de la grilla → píxel del documento. */
export function mmToDocPx(r: Pick<ImageCheckResult, 'docMmPerPx' | 'originX' | 'originY'>, p: { x: number; y: number }) {
  return { x: r.originX + p.x / r.docMmPerPx, y: r.originY + p.y / r.docMmPerPx };
}

/**
 * Cobertura del documento «como sale»: lo que la fresa no saca queda negro.
 * Se pinta a la resolución del documento con la grilla de trabajo más cercana.
 */
export function machinedCoverage(
  cov: Uint8Array,
  width: number,
  height: number,
  r: Pick<ImageCheckResult, 'docMmPerPx' | 'workMmPerPx' | 'originX' | 'originY' | 'workWidth' | 'workHeight' | 'unreached'>,
): Uint8Array {
  const out = new Uint8Array(cov);
  const k = r.workMmPerPx / r.docMmPerPx;
  const x0 = Math.max(0, Math.floor(r.originX));
  const y0 = Math.max(0, Math.floor(r.originY));
  const x1 = Math.min(width, Math.ceil(r.originX + r.workWidth * k));
  const y1 = Math.min(height, Math.ceil(r.originY + r.workHeight * k));
  for (let y = y0; y < y1; y++) {
    const wy = Math.floor((y + 0.5 - r.originY) / k);
    if (wy < 0 || wy >= r.workHeight) continue;
    for (let x = x0; x < x1; x++) {
      const wx = Math.floor((x + 0.5 - r.originX) / k);
      if (wx < 0 || wx >= r.workWidth) continue;
      if (r.unreached[wy * r.workWidth + wx]) out[y * width + x] = 255;
    }
  }
  return out;
}
