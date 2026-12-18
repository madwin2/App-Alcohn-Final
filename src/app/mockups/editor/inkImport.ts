/**
 * Lleva una imagen (logo del cliente) a «cobertura de tinta»: 0 = papel,
 * 255 = lo que marca. Es lo que edita el editor de muestras y lo que chequea
 * la fresa.
 *
 * - Con fondo transparente (lo que exportan de Photoshop): manda la
 *   transparencia. El color no importa; el blanco opaco adentro del logo
 *   (letras caladas en blanco) cuenta como papel, salvo que todo el logo sea
 *   blanco.
 * - Sin transparencia: el fondo es el color que más se repite en el borde, y
 *   la tinta es lo que se aleja de ese color (umbral de Otsu). Así funciona
 *   igual con un logo de color sobre blanco que con uno claro sobre negro.
 */

export interface RgbaImage {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** 0 = no es blanco, 1 = blanco (claro y poco saturado). */
function whiteness(r: number, g: number, b: number): number {
  const L = lum(r, g, b);
  const sat = Math.max(r, g, b) - Math.min(r, g, b);
  if (sat > 40) return 0;
  return Math.min(1, Math.max(0, (L - 215) / 25));
}

/** Umbral de Otsu sobre un histograma de 256 casilleros. */
export function otsu(hist: Float64Array | number[]): number {
  let total = 0;
  let sum = 0;
  for (let i = 0; i < 256; i++) {
    total += hist[i];
    sum += i * hist[i];
  }
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let bestT = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) {
      best = between;
      bestT = t;
    }
  }
  return bestT;
}

function medianOf(values: number[]): number {
  if (!values.length) return 255;
  const s = [...values].sort((a, b) => a - b);
  return s[s.length >> 1];
}

export function imageToCoverage(img: RgbaImage): Uint8Array {
  const { data, width, height } = img;
  const n = width * height;
  const cov = new Uint8Array(n);

  let transparent = 0;
  for (let i = 0; i < n; i++) if (data[i * 4 + 3] < 128) transparent++;
  const hasAlpha = transparent >= n * 0.01;

  if (hasAlpha) {
    // ¿El logo entero es blanco? Entonces el blanco es la tinta.
    let opaque = 0;
    let white = 0;
    for (let i = 0; i < n; i++) {
      const p = i * 4;
      if (data[p + 3] < 128) continue;
      opaque++;
      if (whiteness(data[p], data[p + 1], data[p + 2]) > 0.5) white++;
    }
    const allWhite = opaque > 0 && white > opaque * 0.9;
    for (let i = 0; i < n; i++) {
      const p = i * 4;
      const a = data[p + 3];
      const paper = allWhite ? 0 : whiteness(data[p], data[p + 1], data[p + 2]);
      cov[i] = Math.round(a * (1 - paper));
    }
    return cov;
  }

  // Fondo: mediana del borde, por canal.
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  const step = Math.max(1, Math.floor((width + height) / 800));
  const push = (x: number, y: number) => {
    const p = (y * width + x) * 4;
    rs.push(data[p]);
    gs.push(data[p + 1]);
    bs.push(data[p + 2]);
  };
  for (let x = 0; x < width; x += step) {
    push(x, 0);
    push(x, height - 1);
  }
  for (let y = 0; y < height; y += step) {
    push(0, y);
    push(width - 1, y);
  }
  const bg = [medianOf(rs), medianOf(gs), medianOf(bs)];

  // Distancia al color del fondo, en 0–255.
  const dist = new Uint8Array(n);
  const hist = new Float64Array(256);
  const MAX = Math.sqrt(3) * 255;
  for (let i = 0; i < n; i++) {
    const p = i * 4;
    const d = Math.hypot(data[p] - bg[0], data[p + 1] - bg[1], data[p + 2] - bg[2]);
    const v = Math.min(255, Math.round((d / MAX) * 255 * 1.6));
    dist[i] = v;
    hist[v]++;
  }
  const t = Math.max(12, otsu(hist));
  const band = Math.max(6, t * 0.35);
  for (let i = 0; i < n; i++) {
    const v = (dist[i] - (t - band)) / (2 * band);
    cov[i] = Math.round(Math.min(1, Math.max(0, v)) * 255);
  }
  return cov;
}
