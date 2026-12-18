/**
 * Objetos del editor que se arman antes de pasar al dibujo: texto (recto o en
 * arco), formas y trazados de pluma. Mientras se editan se ven en azul encima
 * del logo; al «Aplicar» se pintan (o borran) en la cobertura de tinta y desde
 * ahí son píxeles como todo lo demás (se deshace con Ctrl+Z).
 *
 * Coordenadas en píxeles del documento; medidas del usuario en mm del sello
 * (`pxPerMm` las pasa a píxeles a la medida marcada).
 */
import type { Rect } from './inkOps';

export type CurvaTexto = 'recta' | 'arriba' | 'abajo';

export interface TextoObj {
  kind: 'texto';
  /**
   * Píxeles del documento por mm con los que se armó: la capa queda fija en el
   * dibujo aunque después cambie la medida (es un vector dentro del dibujo).
   */
  ppm?: number;
  text: string;
  font: string;
  bold: boolean;
  italic: boolean;
  /** Alto de las mayúsculas (mm del sello). */
  altoMm: number;
  /** Espacio extra entre letras (mm). */
  espacioMm: number;
  curva: CurvaTexto;
  /** Radio del arco hasta el medio de las letras (mm). */
  radioMm: number;
  /** Recta: centro del texto. Arco: centro del círculo. */
  x: number;
  y: number;
  /** Giro (grados). */
  giro: number;
  borrar: boolean;
}

export type FormaTipo = 'rect' | 'elipse' | 'linea';

export interface FormaObj {
  kind: 'forma';
  ppm?: number;
  shape: FormaTipo;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  relleno: boolean;
  trazoMm: number;
  esquinaMm: number;
  borrar: boolean;
}

export interface PuntoPluma {
  x: number;
  y: number;
  /** Manija de salida (relativa); la de entrada es la opuesta. */
  hx: number;
  hy: number;
}

export interface PlumaObj {
  kind: 'pluma';
  ppm?: number;
  puntos: PuntoPluma[];
  cerrado: boolean;
  relleno: boolean;
  trazoMm: number;
  borrar: boolean;
}

export type Objeto = TextoObj | FormaObj | PlumaObj;
export type ObjetoKind = Objeto['kind'];

/** Lo que se elige en la barra antes de tocar el lienzo. */
export interface ObjetoDefaults {
  texto: Omit<TextoObj, 'x' | 'y' | 'text'>;
  forma: Omit<FormaObj, 'x0' | 'y0' | 'x1' | 'y1'>;
  pluma: Omit<PlumaObj, 'puntos' | 'cerrado'>;
}

export const DEFAULTS: ObjetoDefaults = {
  texto: {
    kind: 'texto',
    font: 'Montserrat',
    bold: true,
    italic: false,
    altoMm: 3,
    espacioMm: 0,
    curva: 'recta',
    radioMm: 12,
    giro: 0,
    borrar: false,
  },
  forma: { kind: 'forma', shape: 'rect', relleno: false, trazoMm: 0.8, esquinaMm: 0, borrar: false },
  pluma: { kind: 'pluma', relleno: true, trazoMm: 0.8, borrar: false },
};

/** Proporción alto de mayúscula / tamaño de la fuente (aprox. para casi todas). */
const CAP = 0.7;

export function fontCss(o: Pick<TextoObj, 'font' | 'bold' | 'italic'>, sizePx: number) {
  return `${o.italic ? 'italic ' : ''}${o.bold ? '700' : '400'} ${Math.max(1, sizePx)}px "${o.font}"`;
}

/** Dibuja el objeto relleno con `color` en coordenadas del documento. */
export function drawObjeto(ctx: CanvasRenderingContext2D, o: Objeto, pxPerMmActual: number, color: string) {
  const pxPerMm = o.ppm ?? pxPerMmActual;
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (o.kind === 'texto') drawTexto(ctx, o, pxPerMm);
  else if (o.kind === 'forma') drawForma(ctx, o, pxPerMm);
  else drawPluma(ctx, o, pxPerMm);
  ctx.restore();
}

function drawTexto(ctx: CanvasRenderingContext2D, o: TextoObj, pxPerMm: number) {
  const capPx = o.altoMm * pxPerMm;
  const sizePx = capPx / CAP;
  ctx.font = fontCss(o, sizePx);
  ctx.textBaseline = 'alphabetic';
  const spacing = o.espacioMm * pxPerMm;
  if (o.curva === 'recta') {
    const lines = o.text.split('\n');
    const lineH = sizePx * 1.2;
    ctx.translate(o.x, o.y);
    ctx.rotate((o.giro * Math.PI) / 180);
    const top = -((lines.length - 1) * lineH) / 2 + capPx / 2;
    lines.forEach((line, i) => {
      const chars = [...line];
      const widths = chars.map((c) => ctx.measureText(c).width + spacing);
      const total = widths.reduce((a, b) => a + b, 0) - (chars.length ? spacing : 0);
      let x = -total / 2;
      chars.forEach((c, k) => {
        ctx.fillText(c, x, top + i * lineH);
        x += widths[k];
      });
    });
    return;
  }
  // Arco: cada letra se gira sobre el círculo; el radio es al medio de las letras.
  const text = o.text.replace(/\n/g, ' ');
  const chars = [...text];
  const R = Math.max(1, o.radioMm * pxPerMm);
  const widths = chars.map((c) => ctx.measureText(c).width + spacing);
  const total = widths.reduce((a, b) => a + b, 0) - (chars.length ? spacing : 0);
  const span = total / R;
  ctx.textAlign = 'center';
  let acc = 0;
  chars.forEach((c, k) => {
    const mid = acc + (widths[k] - spacing) / 2;
    acc += widths[k];
    const a = o.curva === 'arriba' ? -Math.PI / 2 - span / 2 + mid / R : Math.PI / 2 + span / 2 - mid / R;
    ctx.save();
    ctx.translate(o.x + R * Math.cos(a), o.y + R * Math.sin(a));
    ctx.rotate(o.curva === 'arriba' ? a + Math.PI / 2 : a - Math.PI / 2);
    ctx.fillText(c, 0, capPx / 2);
    ctx.restore();
  });
}

function drawForma(ctx: CanvasRenderingContext2D, o: FormaObj, pxPerMm: number) {
  const x = Math.min(o.x0, o.x1);
  const y = Math.min(o.y0, o.y1);
  const w = Math.abs(o.x1 - o.x0);
  const h = Math.abs(o.y1 - o.y0);
  const lw = Math.max(1, o.trazoMm * pxPerMm);
  ctx.lineWidth = lw;
  ctx.beginPath();
  if (o.shape === 'linea') {
    ctx.moveTo(o.x0, o.y0);
    ctx.lineTo(o.x1, o.y1);
    ctx.stroke();
    return;
  }
  if (o.shape === 'elipse') {
    // Contorno hacia adentro: el borde de afuera queda donde se dibujó.
    const inset = o.relleno ? 0 : lw / 2;
    ctx.ellipse(x + w / 2, y + h / 2, Math.max(0.5, w / 2 - inset), Math.max(0.5, h / 2 - inset), 0, 0, Math.PI * 2);
  } else {
    const inset = o.relleno ? 0 : lw / 2;
    const r = Math.max(0, Math.min(o.esquinaMm * pxPerMm, Math.min(w, h) / 2) - inset);
    roundRect(ctx, x + inset, y + inset, Math.max(0.5, w - 2 * inset), Math.max(0.5, h - 2 * inset), r);
  }
  if (o.relleno) ctx.fill();
  else ctx.stroke();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

export function plumaPath(ctx: CanvasRenderingContext2D, o: Pick<PlumaObj, 'puntos' | 'cerrado'>) {
  const p = o.puntos;
  if (!p.length) return;
  ctx.moveTo(p[0].x, p[0].y);
  const seg = (a: PuntoPluma, b: PuntoPluma) =>
    ctx.bezierCurveTo(a.x + a.hx, a.y + a.hy, b.x - b.hx, b.y - b.hy, b.x, b.y);
  for (let i = 1; i < p.length; i++) seg(p[i - 1], p[i]);
  if (o.cerrado && p.length > 2) {
    seg(p[p.length - 1], p[0]);
    ctx.closePath();
  }
}

function drawPluma(ctx: CanvasRenderingContext2D, o: PlumaObj, pxPerMm: number) {
  if (o.puntos.length < 2) return;
  ctx.beginPath();
  plumaPath(ctx, o);
  if (o.relleno && o.cerrado && o.puntos.length > 2) ctx.fill();
  else {
    ctx.lineWidth = Math.max(1, o.trazoMm * pxPerMm);
    ctx.stroke();
  }
}

/** Caja aproximada del objeto (px del documento), para tocarlo y moverlo. */
export function objetoBounds(o: Objeto, pxPerMmActual: number, measure?: CanvasRenderingContext2D): Rect {
  const pxPerMm = o.ppm ?? pxPerMmActual;
  if (o.kind === 'forma') {
    const x = Math.min(o.x0, o.x1);
    const y = Math.min(o.y0, o.y1);
    return { x, y, w: Math.abs(o.x1 - o.x0), h: Math.abs(o.y1 - o.y0) };
  }
  if (o.kind === 'pluma') {
    const xs = o.puntos.map((p) => p.x);
    const ys = o.puntos.map((p) => p.y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }
  const capPx = o.altoMm * pxPerMm;
  if (o.curva !== 'recta') {
    const R = o.radioMm * pxPerMm + capPx;
    return { x: o.x - R, y: o.y - R, w: 2 * R, h: 2 * R };
  }
  let w = capPx * 0.7 * Math.max(1, ...o.text.split('\n').map((l) => l.length));
  if (measure) {
    measure.font = fontCss(o, capPx / CAP);
    w = Math.max(...o.text.split('\n').map((l) => measure.measureText(l).width + o.espacioMm * pxPerMm * l.length), capPx);
  }
  const h = (o.text.split('\n').length - 1) * (capPx / CAP) * 1.2 + capPx;
  const r = Math.hypot(w, h) / 2;
  return { x: o.x - r, y: o.y - r, w: 2 * r, h: 2 * r };
}

/** ¿El punto (px del documento) toca el objeto, para arrastrarlo? */
export function objetoHit(o: Objeto, pt: { x: number; y: number }, pxPerMmActual: number, tolPx: number, measure?: CanvasRenderingContext2D) {
  const pxPerMm = o.ppm ?? pxPerMmActual;
  if (o.kind === 'texto' && o.curva !== 'recta') {
    const d = Math.hypot(pt.x - o.x, pt.y - o.y);
    const R = o.radioMm * pxPerMm;
    const cap = o.altoMm * pxPerMm;
    return Math.abs(d - R) <= cap + tolPx || d <= R * 0.35;
  }
  const b = objetoBounds(o, pxPerMm, measure);
  return pt.x >= b.x - tolPx && pt.x <= b.x + b.w + tolPx && pt.y >= b.y - tolPx && pt.y <= b.y + b.h + tolPx;
}

export function moverObjeto(o: Objeto, dx: number, dy: number): Objeto {
  if (o.kind === 'texto') return { ...o, x: o.x + dx, y: o.y + dy };
  if (o.kind === 'forma') return { ...o, x0: o.x0 + dx, y0: o.y0 + dy, x1: o.x1 + dx, y1: o.y1 + dy };
  return { ...o, puntos: o.puntos.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) };
}

export function objetoVacio(o: Objeto): boolean {
  if (o.kind === 'texto') return !o.text.trim();
  if (o.kind === 'forma') return Math.abs(o.x1 - o.x0) < 2 && Math.abs(o.y1 - o.y0) < 2;
  return o.puntos.length < 2;
}

/**
 * Pinta el objeto en una máscara del tamaño del documento: devuelve la
 * cobertura (0–255) y el rectángulo tocado, o null si no dejó nada.
 */
export function rasterizarObjeto(o: Objeto, width: number, height: number, pxPerMm: number): { mask: Uint8Array; rect: Rect } | null {
  // Solo se dibuja la caja del objeto (con margen por el grosor y las letras).
  const ppm = o.ppm ?? pxPerMm;
  const measure = document.createElement('canvas').getContext('2d') ?? undefined;
  const bb = objetoBounds(o, ppm, measure);
  const pad = Math.ceil(
    (o.kind === 'texto' ? o.altoMm * 1.5 : o.kind === 'forma' ? o.trazoMm : o.trazoMm) * ppm +
      (o.kind === 'pluma' ? Math.max(0, ...o.puntos.map((p) => Math.hypot(p.hx, p.hy))) : 0) +
      4,
  );
  const x0 = Math.max(0, Math.floor(bb.x - pad));
  const y0 = Math.max(0, Math.floor(bb.y - pad));
  const x1 = Math.min(width, Math.ceil(bb.x + bb.w + pad));
  const y1 = Math.min(height, Math.ceil(bb.y + bb.h + pad));
  const cw = x1 - x0;
  const ch = y1 - y0;
  if (cw <= 0 || ch <= 0) return null;
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.translate(-x0, -y0);
  drawObjeto(ctx, o, ppm, '#000');
  const data = ctx.getImageData(0, 0, cw, ch).data;
  const mask = new Uint8Array(width * height);
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const a = data[(y * cw + x) * 4 + 3];
      if (!a) continue;
      const gx = x + x0;
      const gy = y + y0;
      mask[gy * width + gx] = a;
      if (gx < minX) minX = gx;
      if (gx > maxX) maxX = gx;
      if (gy < minY) minY = gy;
      if (gy > maxY) maxY = gy;
    }
  }
  if (maxX < 0) return null;
  return { mask, rect: { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 } };
}

/** Nombre corto para la lista de capas. */
export function nombreObjeto(o: Objeto): string {
  if (o.kind === 'texto') return o.text.trim().replace(/\s+/g, ' ').slice(0, 24) || 'Texto';
  if (o.kind === 'forma') return o.shape === 'rect' ? 'Rectángulo' : o.shape === 'elipse' ? 'Círculo' : 'Línea';
  return o.cerrado ? 'Forma de pluma' : 'Trazo de pluma';
}

/** Aplica la máscara a la cobertura: pinta (máximo) o borra (blanco). */
export function aplicarMascara(cov: Uint8Array, width: number, mask: Uint8Array, rect: Rect, borrar: boolean) {
  for (let y = rect.y; y < rect.y + rect.h; y++) {
    for (let x = rect.x; x < rect.x + rect.w; x++) {
      const i = y * width + x;
      const a = mask[i];
      if (!a) continue;
      cov[i] = borrar ? Math.min(cov[i], 255 - a) : Math.max(cov[i], a);
    }
  }
}
