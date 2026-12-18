/**
 * Herramientas de grilla para el chequeo de fresa por píxeles: transformada de
 * distancia euclídea exacta y etiquetado de componentes conexas.
 *
 * Todo trabaja sobre arreglos planos (fila por fila, `i = y * w + x`).
 */

const INF = 1e20;

/** Transformada 1D (Felzenszwalb–Huttenlocher) de distancias al cuadrado. */
function edt1d(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dq = q - v[k];
    d[q] = dq * dq + f[v[k]];
  }
}

/**
 * Distancia (en píxeles, de centro a centro) desde cada píxel al píxel más
 * cercano donde `isFeature` da verdadero. Sin ningún píxel así, devuelve
 * `Infinity` en todos.
 */
export function distanceTransform(w: number, h: number, isFeature: (i: number) => boolean): Float32Array {
  const n = Math.max(w, h);
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  const grid = new Float64Array(w * h);
  let any = false;
  for (let i = 0; i < w * h; i++) {
    if (isFeature(i)) {
      grid[i] = 0;
      any = true;
    } else grid[i] = INF;
  }
  const out = new Float32Array(w * h);
  if (!any) {
    out.fill(Infinity);
    return out;
  }
  // Columnas.
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
    edt1d(f, h, d, v, z);
    for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
  }
  // Filas.
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) f[x] = grid[row + x];
    edt1d(f, w, d, v, z);
    for (let x = 0; x < w; x++) out[row + x] = Math.sqrt(d[x]);
  }
  return out;
}

export interface LabelStats {
  /** Cantidad de píxeles. */
  area: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface Labeling {
  /** 0 = fuera del conjunto; 1..count = componente. */
  labels: Int32Array;
  count: number;
  /** Índice = etiqueta (la posición 0 queda vacía). */
  stats: LabelStats[];
}

/**
 * Componentes conexas de los píxeles donde `member` da verdadero.
 * `eight`: conectividad 8 (si no, 4).
 */
export function labelComponents(w: number, h: number, member: (i: number) => boolean, eight: boolean): Labeling {
  const labels = new Int32Array(w * h);
  const stats: LabelStats[] = [{ area: 0, minX: 0, minY: 0, maxX: 0, maxY: 0 }];
  const stack = new Int32Array(w * h);
  let count = 0;
  for (let start = 0; start < w * h; start++) {
    if (labels[start] || !member(start)) continue;
    count++;
    const st: LabelStats = { area: 0, minX: w, minY: h, maxX: -1, maxY: -1 };
    let sp = 0;
    stack[sp++] = start;
    labels[start] = count;
    while (sp > 0) {
      const i = stack[--sp];
      const x = i % w;
      const y = (i - x) / w;
      st.area++;
      if (x < st.minX) st.minX = x;
      if (x > st.maxX) st.maxX = x;
      if (y < st.minY) st.minY = y;
      if (y > st.maxY) st.maxY = y;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          if (!eight && dx && dy) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          const j = ny * w + nx;
          if (labels[j] || !member(j)) continue;
          labels[j] = count;
          stack[sp++] = j;
        }
      }
    }
    stats.push(st);
  }
  return { labels, count, stats };
}

/** Píxeles de cada componente (índices de la grilla), agrupados por etiqueta. */
export function pixelsByLabel(labeling: Labeling): Int32Array[] {
  const { labels, count, stats } = labeling;
  const out: Int32Array[] = [new Int32Array(0)];
  const fill = new Int32Array(count + 1);
  for (let k = 1; k <= count; k++) out.push(new Int32Array(stats[k].area));
  for (let i = 0; i < labels.length; i++) {
    const l = labels[i];
    if (l) out[l][fill[l]++] = i;
  }
  return out;
}

/** Ventana rectangular dentro de una grilla. */
export interface Win {
  x0: number;
  y0: number;
  /** Ancho y alto de la ventana. */
  w: number;
  h: number;
}

export function windowAround(
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  pad: number,
  gridW: number,
  gridH: number,
): Win {
  const x0 = Math.max(0, minX - pad);
  const y0 = Math.max(0, minY - pad);
  const x1 = Math.min(gridW - 1, maxX + pad);
  const y1 = Math.min(gridH - 1, maxY + pad);
  return { x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Distancia dentro de una ventana a los píxeles (en coordenadas de la grilla) que cumplen `isFeature`. */
export function windowDistance(win: Win, gridW: number, isFeature: (gi: number) => boolean): Float32Array {
  return distanceTransform(win.w, win.h, (li) => {
    const lx = li % win.w;
    const ly = (li - lx) / win.w;
    return isFeature((win.y0 + ly) * gridW + win.x0 + lx);
  });
}
