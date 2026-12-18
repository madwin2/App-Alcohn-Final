/**
 * Chequeo de fresa sobre una imagen (píxeles), sin vectorizar.
 *
 * Es el mismo criterio que `analyzeBlackRegion` (`../analyze.ts`), que trabaja
 * con polígonos, llevado a una grilla:
 *
 * 1. Lo que la fresa alcanza es la «apertura» del blanco con un círculo del
 *    ancho mínimo (`gapOkMm`): todo el blanco por donde puede pasar ese
 *    círculo entero. Lo que queda afuera son las zonas a revisar.
 * 2. Ojos (huecos encerrados compactos): se juzgan por el círculo más grande
 *    que entra (`eyeOkMm` / `eyeGraveMm`).
 * 3. Cada zona se clasifica igual que en vectores: esquina (se ignora),
 *    ángulo (OK), espacio entre dos piezas (`paso_angosto`, gravedad por cómo
 *    marca) o rincón/ranura dentro de una pieza (solo se avisa si la fresa
 *    casi no entra).
 *
 * Unidades internas: píxeles. `mmPerPx` convierte. Lo negro de la imagen es el
 * relieve (lo que marca); lo blanco es lo que se saca.
 */
import {
  DEFAULT_ANALYSIS_OPTIONS,
  EYE_MAX_COMPACTNESS,
  FRESA_FINA,
  MARK_CONTACT_MAX_RATIO,
  MARK_MIN_LETTER_HEIGHT_MM,
  depthForRadius,
  type FresaAnalysisOptions,
  type FresaProfile,
  type MarkLimits,
} from '../config';
import type { FresaZone, ZoneKind, ZoneSeverity } from '../analyze';
import {
  distanceTransform,
  labelComponents,
  pixelsByLabel,
  windowAround,
  windowDistance,
  type Win,
} from './grid';

export interface RasterCheckInput {
  /** 1 = negro (relieve), 0 = blanco. */
  ink: Uint8Array;
  width: number;
  height: number;
  /** Milímetros por píxel, ya a la medida del sello. */
  mmPerPx: number;
  profile?: FresaProfile;
  options?: FresaAnalysisOptions;
}

export interface RasterCheckResult {
  /** Zonas en mm, con origen en la esquina superior izquierda de la imagen. */
  zones: FresaZone[];
  /** Por píxel de la imagen: 0 nada, 1 «se nota», 2 grave. */
  overlay: Uint8Array;
  /** Esquinas descartadas (como en vectores, para depurar). */
  ignoredCorners: number;
  /**
   * Por píxel de la imagen: 1 = blanco al que la fresa no llega (queda en
   * relieve al mecanizar, aunque sea un rincón chico que no se avisa).
   */
  unreached: Uint8Array;
}

/** Media pixel de tolerancia: la grilla redondea los bordes a centros de píxel. */
const HALF = 0.5;
/**
 * El máximo de una distancia medida en centros de píxel queda, en promedio, un
 * cuarto de píxel por debajo del real (el punto más lejano cae entre centros).
 */
const SUBPX = 0.25;
/** Partes más chicas que esto (mm²) son pedacitos, no partes del diseño. */
export const FRAGMENTO_AREA_MM2 = 0.03;
/** Partes que en ningún lado llegan a este grosor (mm) son pedacitos de una línea finita. */
export const FRAGMENTO_GROSOR_MM = 0.1;

function gapSeverity(ml: MarkLimits, gapMm: number, contactMm: number, pieceHeight: number): ZoneSeverity | null {
  if (gapMm >= ml.gapOkMm) return null;
  if (gapMm >= ml.gapGraveMm) return 'media';
  const shortContact = contactMm <= MARK_CONTACT_MAX_RATIO * pieceHeight;
  return shortContact && pieceHeight >= MARK_MIN_LETTER_HEIGHT_MM ? 'media' : 'alta';
}

export function analyzeRaster(input: RasterCheckInput): RasterCheckResult {
  const profile = input.profile ?? FRESA_FINA;
  const options = input.options ?? DEFAULT_ANALYSIS_OPTIONS;
  const ml = profile.markLimits;
  if (!ml) throw new Error('El chequeo por píxeles necesita un perfil con límites de marca.');
  const s = input.mmPerPx;
  const toPx = (mm: number) => mm / s;

  // Radio de la fresa a la profundidad mínima: el del espacio OK (como en vectores).
  const R = toPx(ml.gapOkMm / 2);

  // ---------------------------------------------------------------- grilla con margen
  // Afuera del diseño el blanco es amplio (lo desbasta la fresa grande): un
  // margen holgado evita avisos falsos en el borde de la imagen.
  const pad = Math.ceil(2 * R + toPx(0.3)) + 2;
  const W = input.width + 2 * pad;
  const H = input.height + 2 * pad;
  const ink = new Uint8Array(W * H);
  let inkMinX = W;
  let inkMinY = H;
  let inkMaxX = -1;
  let inkMaxY = -1;
  for (let y = 0; y < input.height; y++) {
    for (let x = 0; x < input.width; x++) {
      if (!input.ink[y * input.width + x]) continue;
      const gx = x + pad;
      const gy = y + pad;
      ink[gy * W + gx] = 1;
      if (gx < inkMinX) inkMinX = gx;
      if (gx > inkMaxX) inkMaxX = gx;
      if (gy < inkMinY) inkMinY = gy;
      if (gy > inkMaxY) inkMaxY = gy;
    }
  }
  const overlay = new Uint8Array(input.width * input.height);
  const unreached = new Uint8Array(input.width * input.height);
  if (inkMaxX < 0) return { zones: [], overlay, ignoredCorners: 0, unreached };

  // ---------------------------------------------------------------- qué alcanza la fresa
  // Radio libre de cada píxel blanco: distancia al borde del negro.
  const dInk = distanceTransform(W, H, (i) => ink[i] === 1);
  const free = (i: number) => dInk[i] - HALF;
  // Centros donde entra el círculo entero (erosión) y todo lo que barre (apertura).
  const dCenters = distanceTransform(W, H, (i) => !ink[i] && free(i) >= R - HALF / 2);
  const reached = new Uint8Array(W * H);
  const miss = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    if (ink[i]) continue;
    if (dCenters[i] <= R) reached[i] = 1;
    else miss[i] = 1;
  }
  for (let y = 0; y < input.height; y++) {
    const row = (y + pad) * W + pad;
    for (let x = 0; x < input.width; x++) if (miss[row + x]) unreached[y * input.width + x] = 1;
  }

  // ---------------------------------------------------------------- piezas y huecos
  const inkLab = labelComponents(W, H, (i) => ink[i] === 1, true);
  const whiteLab = labelComponents(W, H, (i) => ink[i] === 0, false);
  const isHole = new Uint8Array(whiteLab.count + 1);
  for (let k = 1; k <= whiteLab.count; k++) {
    const st = whiteLab.stats[k];
    isHole[k] = st.minX > 0 && st.minY > 0 && st.maxX < W - 1 && st.maxY < H - 1 ? 1 : 0;
  }
  const whitePixels = pixelsByLabel(whiteLab);
  const heightMm = (label: number) => (inkLab.stats[label].maxY - inkLab.stats[label].minY + 1) * s;

  // Pedacitos: partes de menos de FRAGMENTO_AREA_MM2 o que en ningún lado llegan a
  // FRAGMENTO_GROSOR_MM de grosor (una línea finita que se desvanece y queda en
  // pedazos). No son «partes» del diseño: la fresa no las deja en relieve, así que
  // no se avisa que se pegan a nada (2026-12-18).
  const dWhite = distanceTransform(W, H, (i) => ink[i] === 0);
  const maxHalf = new Float32Array(inkLab.count + 1);
  for (let i = 0; i < W * H; i++) {
    const l = inkLab.labels[i];
    if (l && dWhite[i] > maxHalf[l]) maxHalf[l] = dWhite[i];
  }
  const fragmento = new Uint8Array(inkLab.count + 1);
  for (let l = 1; l <= inkLab.count; l++) {
    const areaMm2 = inkLab.stats[l].area * s * s;
    const grosorMm = Math.max(0, 2 * maxHalf[l] - 1) * s;
    fragmento[l] = areaMm2 < FRAGMENTO_AREA_MM2 || grosorMm < FRAGMENTO_GROSOR_MM ? 1 : 0;
  }

  const minAreaPx = options.minZoneAreaMm2 / (s * s);
  const zones: FresaZone[] = [];
  const zonePixels: Int32Array[] = [];

  const bboxMm = (minX: number, minY: number, maxX: number, maxY: number) => ({
    minX: (minX - pad) * s,
    minY: (minY - pad) * s,
    maxX: (maxX - pad + 1) * s,
    maxY: (maxY - pad + 1) * s,
  });
  const pointMm = (i: number) => {
    const x = i % W;
    const y = (i - x) / W;
    return { x: (x - pad + 0.5) * s, y: (y - pad + 0.5) * s };
  };

  // ---------------------------------------------------------------- ojos
  const eyeHoles = new Set<number>();
  for (let k = 1; k <= whiteLab.count; k++) {
    if (!isHole[k]) continue;
    const st = whiteLab.stats[k];
    const minSideMm = Math.min(st.maxX - st.minX + 1, st.maxY - st.minY + 1) * s;
    if (minSideMm >= 1.3 * ml.eyeOkMm) continue;
    let best = -1;
    let bestR = -Infinity;
    for (const i of whitePixels[k]) {
      if (free(i) > bestR) {
        bestR = free(i);
        best = i;
      }
    }
    // El círculo más grande que entra en el hueco (su diámetro, en mm).
    const diamMm = Math.max(0, 2 * (bestR + SUBPX)) * s;
    const areaMm2 = st.area * s * s;
    if (areaMm2 > EYE_MAX_COMPACTNESS * diamMm * diamMm) continue;
    eyeHoles.add(k);
    if (diamMm >= ml.eyeOkMm || st.area < minAreaPx) continue;
    // Dueño del ojo: la pieza más chica cuya caja lo encierra.
    let owner = 0;
    for (let b = 1; b <= inkLab.count; b++) {
      const bs = inkLab.stats[b];
      if (bs.minX > st.minX || bs.minY > st.minY || bs.maxX < st.maxX || bs.maxY < st.maxY) continue;
      if (!owner || bs.area < inkLab.stats[owner].area) owner = b;
    }
    zones.push({
      id: '',
      kind: 'hueco_cerrado',
      severity: diamMm < ml.eyeGraveMm ? 'alta' : 'media',
      areaMm2,
      bounds: bboxMm(st.minX, st.minY, st.maxX, st.maxY),
      center: pointMm(best),
      gapWidthMm: diamMm,
      reachDepthMm: depthForRadius(profile, diamMm / 2),
      rings: [],
      markWidthMm: diamMm,
      ...(owner ? { pieceHeightMm: heightMm(owner) } : {}),
    });
    zonePixels.push(whitePixels[k]);
  }

  // ---------------------------------------------------------------- zonas que la fresa no alcanza
  const missLab = labelComponents(W, H, (i) => miss[i] === 1, true);
  const missPixels = pixelsByLabel(missLab);
  // Grosor de cada zona: el círculo más grande que entra en la zona misma.
  const dOut = distanceTransform(W, H, (i) => miss[i] === 0);

  const neighborsOf = (i: number, fn: (j: number) => void) => {
    const x = i % W;
    const y = (i - x) / W;
    for (let dy = -1; dy <= 1; dy++) {
      const ny = y + dy;
      if (ny < 0 || ny >= H) continue;
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx;
        if (nx >= 0 && nx < W) fn(ny * W + nx);
      }
    }
  };

  /** Piezas negras distintas que toca la zona (hasta 2, como en vectores), sin contar pedacitos. */
  const touchingPieces = (pix: Int32Array): number[] => {
    const out: number[] = [];
    for (const i of pix) {
      neighborsOf(i, (j) => {
        const l = inkLab.labels[j];
        if (l && !fragmento[l] && out.length < 2 && !out.includes(l)) out.push(l);
      });
      if (out.length >= 2) break;
    }
    return out;
  };

  /** Bocas: tramos donde la zona toca blanco alcanzado. */
  const mouthsOf = (pix: Int32Array, stats: { minX: number; minY: number; maxX: number; maxY: number }): number[][] => {
    const win = windowAround(stats.minX, stats.minY, stats.maxX, stats.maxY, 1, W, H);
    const local = new Uint8Array(win.w * win.h);
    for (const i of pix) {
      neighborsOf(i, (j) => {
        if (!reached[j]) return;
        const x = j % W;
        const y = (j - x) / W;
        local[(y - win.y0) * win.w + (x - win.x0)] = 1;
      });
    }
    const lab = labelComponents(win.w, win.h, (li) => local[li] === 1, true);
    const groups = pixelsByLabel(lab).slice(1);
    return groups
      .filter((g) => g.length >= 2)
      .map((g) => Array.from(g, (li) => {
        const lx = li % win.w;
        const ly = (li - lx) / win.w;
        return (win.y0 + ly) * W + win.x0 + lx;
      }));
  };

  /**
   * ¿La zona se angosta hasta una punta lejos de su boca? Se compara el grosor
   * de la mitad más alejada con el de toda la zona (igual que en vectores).
   */
  const isTapered = (
    pix: Int32Array,
    stats: { minX: number; minY: number; maxX: number; maxY: number },
    mouth: number[],
    thickness: number,
  ): boolean => {
    const win = windowAround(stats.minX, stats.minY, stats.maxX, stats.maxY, 2, W, H);
    const mouthSet = new Set(mouth);
    const dMouth = windowDistance(win, W, (gi) => mouthSet.has(gi));
    const localIdx = (gi: number) => {
      const x = gi % W;
      const y = (gi - x) / W;
      return (y - win.y0) * win.w + (x - win.x0);
    };
    let far = 0;
    for (const i of pix) far = Math.max(far, dMouth[localIdx(i)]);
    const farSet = new Uint8Array(win.w * win.h);
    let farCount = 0;
    for (const i of pix) {
      const li = localIdx(i);
      if (dMouth[li] > far / 2) {
        farSet[li] = 1;
        farCount++;
      }
    }
    if (farCount < 2) return true;
    const dFar = distanceTransform(win.w, win.h, (li) => farSet[li] === 0);
    let farThickness = 0;
    for (let li = 0; li < farSet.length; li++) if (farSet[li]) farThickness = Math.max(farThickness, dFar[li] - HALF);
    return farThickness < 0.6 * thickness;
  };

  /** Espacio más angosto entre dos piezas cerca de la zona y largo del tramo pegado (px). */
  const pairContact = (a: number, b: number, win: Win): { gapPx: number; contactPx: number } => {
    const dA = windowDistance(win, W, (gi) => inkLab.labels[gi] === a);
    const dB = windowDistance(win, W, (gi) => inkLab.labels[gi] === b);
    let gap = Infinity;
    for (let li = 0; li < dA.length; li++) gap = Math.min(gap, dA[li] + dB[li] - 1);
    // Largo del tramo pegado: caja de lo que queda a menos de la mitad del
    // corte de grave de las dos piezas a la vez (la «lente» de vectores).
    const halfGrave = toPx(ml.gapGraveMm) / 2;
    const edge = (d: number) => Math.max(0, d - HALF);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let li = 0; li < dA.length; li++) {
      if (edge(dA[li]) > halfGrave || edge(dB[li]) > halfGrave) continue;
      const lx = li % win.w;
      const ly = (li - lx) / win.w;
      if (lx < minX) minX = lx;
      if (lx > maxX) maxX = lx;
      if (ly < minY) minY = ly;
      if (ly > maxY) maxY = ly;
    }
    const contact = maxX >= minX ? Math.max(maxX - minX + 1, maxY - minY + 1) : 0;
    return { gapPx: Math.max(0, gap), contactPx: contact };
  };

  let ignoredCorners = 0;
  for (let k = 1; k <= missLab.count; k++) {
    const st = missLab.stats[k];
    const pix = missPixels[k];
    // Fuera del diseño (esquinas del margen) no es parte del sello.
    if (st.maxX < inkMinX || st.minX > inkMaxX || st.maxY < inkMinY || st.minY > inkMaxY) continue;

    let touching: number[] | undefined;
    if (st.area < minAreaPx) {
      // Un puente chico entre dos piezas (el pie de la R contra la a) no es una esquina.
      touching = touchingPieces(pix);
      if (touching.length < 2) {
        ignoredCorners++;
        continue;
      }
    }
    let thickness = 0;
    let center = pix[0];
    for (const i of pix) {
      const t = dOut[i] - HALF;
      if (t > thickness) {
        thickness = t;
        center = i;
      }
    }
    thickness = Math.max(thickness, 0.5);

    // ¿Es un blanco encerrado que entero no llega?
    let kind: ZoneKind | null = null;
    const wl = whiteLab.labels[pix[0]];
    if (wl && isHole[wl] && st.area >= 0.85 * whiteLab.stats[wl].area) {
      if (eyeHoles.has(wl)) continue; // Los ojos se informan aparte, por su ancho.
      kind = 'hueco_cerrado';
    }

    if (!kind) {
      // Esquinas: zonas cortas (área / ancho chica). Un canal real es largo.
      const lengthMm = (st.area / (2 * thickness)) * s;
      if (lengthMm < options.minChannelLengthMm) {
        touching ??= touchingPieces(pix);
        if (touching.length < 2) {
          ignoredCorners++;
          continue;
        }
      }
      if (!touching) {
        const mouths = mouthsOf(pix, st);
        if (mouths.length === 1 && isTapered(pix, st, mouths[0], thickness)) kind = 'angulo';
      }
    }

    let mark: { gapMm: number; contactMm: number; pieceHeight: number } | undefined;
    if (!kind) {
      touching ??= touchingPieces(pix);
      kind = touching.length >= 2 ? 'paso_angosto' : 'rincon';
      if (kind === 'paso_angosto') {
        const padPx = Math.ceil(toPx(ml.gapOkMm)) + 3;
        const win = windowAround(st.minX, st.minY, st.maxX, st.maxY, padPx, W, H);
        const c = pairContact(touching[0], touching[1], win);
        mark = {
          gapMm: c.gapPx * s,
          contactMm: c.contactPx * s,
          pieceHeight: Math.min(heightMm(touching[0]), heightMm(touching[1])),
        };
        // Las dos piezas no quedan cerca: es un canal angosto, no un puente.
        if (mark.gapMm >= ml.gapOkMm) kind = 'rincon';
      }
    }

    // Profundidad alcanzada: el círculo más grande (centrado en la zona) que entra en el blanco.
    let reachR = 0;
    for (const i of pix) reachR = Math.max(reachR, free(i) + SUBPX);
    const reachRadiusMm = Math.max(0, Math.min(reachR, R)) * s;
    const reachDepth = depthForRadius(profile, reachRadiusMm);
    const areaMm2 = st.area * s * s;

    const markSeverity = kind === 'paso_angosto' && mark ? gapSeverity(ml, mark.gapMm, mark.contactMm, mark.pieceHeight) : undefined;
    if (markSeverity === null) continue;
    // Rendija cerrada (no es un ojo, es larga): se juzga por su ancho, como un espacio
    // entre letras. Así una rendija al límite de la fresa no salta de «nada» a grave por
    // un píxel del borde, y queda igual que la misma forma abierta (Arte en Cuero, 2026-12-18).
    const slotMm = 2 * reachR * s;
    const slotSeverity: ZoneSeverity | undefined =
      kind === 'hueco_cerrado' ? (slotMm >= ml.gapGraveMm ? 'media' : 'alta') : undefined;
    const severity: ZoneSeverity =
      markSeverity ??
      slotSeverity ??
      (kind === 'paso_angosto'
        ? 'alta'
        : reachDepth < options.lostDetailDepthMm && areaMm2 >= options.notableCornerAreaMm2
          ? 'media'
          : 'baja');

    zones.push({
      id: '',
      kind,
      severity,
      areaMm2,
      bounds: bboxMm(st.minX, st.minY, st.maxX, st.maxY),
      center: pointMm(center),
      gapWidthMm: Math.max(2 * reachRadiusMm, 2 * thickness * s),
      reachDepthMm: Math.min(reachDepth, profile.minDepthMm),
      rings: [],
      ...(mark ? { markWidthMm: mark.gapMm, pieceHeightMm: mark.pieceHeight } : {}),
    });
    zonePixels.push(pix);
  }

  // Orden de lectura: graves primero, después de arriba a abajo, izquierda a derecha.
  const rank: Record<ZoneSeverity, number> = { alta: 0, media: 1, baja: 2 };
  const order = zones.map((_, i) => i);
  order.sort((ia, iz) => {
    const a = zones[ia];
    const z = zones[iz];
    return a.severity !== z.severity
      ? rank[a.severity] - rank[z.severity]
      : Math.abs(a.center.y - z.center.y) > 1
        ? a.center.y - z.center.y
        : a.center.x - z.center.x;
  });
  const sorted = order.map((i, k) => ({ ...zones[i], id: `z${k + 1}` }));

  // Mapa para dibujar: grave encima de «se nota».
  for (const i of order) {
    const sev = zones[i].severity;
    if (sev === 'baja') continue;
    const v = sev === 'alta' ? 2 : 1;
    for (const gi of zonePixels[i]) {
      const x = (gi % W) - pad;
      const y = Math.floor(gi / W) - pad;
      if (x < 0 || y < 0 || x >= input.width || y >= input.height) continue;
      const oi = y * input.width + x;
      if (overlay[oi] < v) overlay[oi] = v;
    }
  }

  return { zones: sorted, overlay, ignoredCorners, unreached };
}
