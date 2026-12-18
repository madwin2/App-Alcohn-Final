/**
 * Documento del editor de muestras: la cobertura de tinta, su lienzo para
 * dibujar, deshacer/rehacer y la selección flotante (para mover partes).
 */
import {
  clampRect,
  coverageToRgba,
  cropArray,
  invertInk,
  offsetInk,
  pasteArray,
  polygonMask,
  strokeSegment,
  unionRect,
  type Rect,
} from './inkOps';
import { imageToCoverage } from './inkImport';

/** Lado largo mínimo y máximo del documento (px): detalle suficiente sin trabar el navegador. */
export const DOC_MIN_SIDE = 2000;
export const DOC_MAX_SIDE = 4000;
/** Margen alrededor del logo (parte del lado largo), para poder mover cosas. */
const DOC_MARGIN = 0.06;
const MAX_UNDO = 60;
/** Lo que se está moviendo se suelta solo después de este rato sin moverlo (ms). */
const MOVE_SETTLE_MS = 900;

interface Patch {
  rect: Rect;
  before: Uint8Array;
  after: Uint8Array;
}

export interface Floating {
  /** Dónde estaba (px del documento). */
  rect: Rect;
  /** Cobertura levantada (rect.w × rect.h). */
  data: Uint8Array;
  /** Máscara de la selección (rect.w × rect.h, 0/255). */
  mask: Uint8Array;
  dx: number;
  dy: number;
  canvas: HTMLCanvasElement;
}

export interface Selection {
  polygon: Array<{ x: number; y: number }>;
  rect: Rect;
  mask: Uint8Array;
}

/** Dónde quedó la imagen original dentro del documento (para «ver original» y la IA). */
export interface Placement {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Listener = () => void;

let versionSeq = 0;
/** Números de versión únicos en toda la página (dibujo y capas). */
export const nextVersion = () => ++versionSeq;

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo leer la imagen'));
    };
    img.src = url;
  });
}

/** Tamaño del documento y lugar de la imagen para un logo de `iw × ih`. */
export function layoutFor(iw: number, ih: number): { width: number; height: number; placement: Placement } {
  const long = Math.max(iw, ih);
  const scale = Math.min(DOC_MAX_SIDE, Math.max(DOC_MIN_SIDE, long)) / long;
  const w = Math.round(iw * scale);
  const h = Math.round(ih * scale);
  const m = Math.round(Math.max(w, h) * DOC_MARGIN);
  return { width: w + 2 * m, height: h + 2 * m, placement: { x: m, y: m, w, h } };
}

/** Rasteriza una imagen en un rectángulo del documento y devuelve su cobertura (tamaño del documento). */
export function coverageFromImage(
  img: CanvasImageSource,
  width: number,
  height: number,
  placement: Placement,
): Uint8Array {
  const c = makeCanvas(width, height);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('No se pudo preparar el lienzo');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // Primero la imagen sola en su rectángulo (el resto queda transparente).
  ctx.drawImage(img, placement.x, placement.y, placement.w, placement.h);
  // El análisis de fondo mira solo la parte de la imagen, no el margen vacío.
  const part = ctx.getImageData(placement.x, placement.y, placement.w, placement.h);
  const partCov = imageToCoverage({ data: part.data, width: placement.w, height: placement.h });
  const cov = new Uint8Array(width * height);
  pasteArray(cov, width, { x: placement.x, y: placement.y, w: placement.w, h: placement.h }, partCov);
  return cov;
}

export class InkDoc {
  readonly width: number;
  readonly height: number;
  readonly cov: Uint8Array;
  readonly placement: Placement;
  /** Lienzo con la tinta en negro (lo que se ve). */
  readonly canvas: HTMLCanvasElement;
  /** Cambia con cada cambio de la tinta; único entre documentos (no se repite al cambiar el logo). */
  version = nextVersion();
  selection: Selection | null = null;
  floating: Floating | null = null;

  private undoStack: Patch[] = [];
  private redoStack: Patch[] = [];
  private strokeBefore: Uint8Array | null = null;
  private strokeDirty: Rect | null = null;
  private floatBefore: Uint8Array | null = null;
  private settleTimer: ReturnType<typeof setTimeout> | undefined;
  private listeners = new Set<Listener>();
  private ctx: CanvasRenderingContext2D;

  constructor(width: number, height: number, cov: Uint8Array, placement: Placement) {
    this.width = width;
    this.height = height;
    this.cov = cov;
    this.placement = placement;
    this.canvas = makeCanvas(width, height);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo crear el lienzo');
    this.ctx = ctx;
    this.refresh({ x: 0, y: 0, w: width, h: height });
  }

  static async fromImage(img: HTMLImageElement): Promise<InkDoc> {
    const { width, height, placement } = layoutFor(img.naturalWidth, img.naturalHeight);
    return new InkDoc(width, height, coverageFromImage(img, width, height, placement), placement);
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(changedInk: boolean) {
    if (changedInk) this.version = nextVersion();
    for (const fn of this.listeners) fn();
  }

  private refresh(r: Rect) {
    const rr = clampRect(r, this.width, this.height);
    if (!rr) return;
    const img = this.ctx.createImageData(rr.w, rr.h);
    coverageToRgba(cropArray(this.cov, this.width, rr), img.data);
    this.ctx.putImageData(img, rr.x, rr.y);
  }

  /** Cuántos pasos hay para deshacer (para mezclar con el historial de capas). */
  get undoDepth() {
    return this.undoStack.length;
  }
  get canUndo() {
    return this.undoStack.length > 0;
  }
  get canRedo() {
    return this.redoStack.length > 0;
  }

  private pushPatch(rect: Rect, before: Uint8Array) {
    this.undoStack.push({ rect, before, after: cropArray(this.cov, this.width, rect) });
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    this.redoStack = [];
  }

  /** Cambio de una vez: `fn` modifica `cov` y devuelve el rectángulo tocado. */
  edit(fn: (cov: Uint8Array) => Rect | null | void): void {
    this.commitFloating();
    const before = this.cov.slice();
    const r = fn(this.cov) ?? { x: 0, y: 0, w: this.width, h: this.height };
    const rr = clampRect(r, this.width, this.height);
    if (!rr) return;
    this.pushPatch(rr, cropArray(before, this.width, rr));
    this.refresh(rr);
    this.emit(true);
  }

  undo() {
    this.commitFloating();
    const p = this.undoStack.pop();
    if (!p) return;
    this.selection = null;
    pasteArray(this.cov, this.width, p.rect, p.before);
    this.redoStack.push(p);
    this.refresh(p.rect);
    this.emit(true);
  }

  redo() {
    this.commitFloating();
    const p = this.redoStack.pop();
    if (!p) return;
    this.selection = null;
    pasteArray(this.cov, this.width, p.rect, p.after);
    this.undoStack.push(p);
    this.refresh(p.rect);
    this.emit(true);
  }

  // ------------------------------------------------------------------ pincel / goma

  beginStroke() {
    this.commitFloating();
    this.strokeBefore = this.cov.slice();
    this.strokeDirty = null;
  }

  strokeTo(from: { x: number; y: number }, to: { x: number; y: number }, radius: number, mode: 'paint' | 'erase') {
    if (!this.strokeBefore) this.beginStroke();
    // Con selección, el pincel solo pinta adentro (como en Photoshop).
    const sel = this.selection;
    const r = strokeSegment(this.cov, this.width, this.height, from, to, radius, mode);
    if (sel && r) this.restoreOutside(sel, r);
    if (!r) return;
    this.strokeDirty = unionRect(this.strokeDirty, r);
    this.refresh(r);
    this.emit(false);
  }

  /** Vuelve atrás lo pintado fuera de la selección. */
  private restoreOutside(sel: Selection, r: Rect) {
    const before = this.strokeBefore!;
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let x = r.x; x < r.x + r.w; x++) {
        const lx = x - sel.rect.x;
        const ly = y - sel.rect.y;
        const inside = lx >= 0 && ly >= 0 && lx < sel.rect.w && ly < sel.rect.h && sel.mask[ly * sel.rect.w + lx];
        if (!inside) this.cov[y * this.width + x] = before[y * this.width + x];
      }
    }
  }

  endStroke() {
    const before = this.strokeBefore;
    const dirty = this.strokeDirty;
    this.strokeBefore = null;
    this.strokeDirty = null;
    if (!before || !dirty) return;
    this.pushPatch(dirty, cropArray(before, this.width, dirty));
    this.emit(true);
  }

  // ------------------------------------------------------------------ selección

  setSelection(polygon: Array<{ x: number; y: number }> | null) {
    this.commitFloating();
    if (!polygon) {
      this.selection = null;
      this.emit(false);
      return;
    }
    const pm = polygonMask(polygon, this.width, this.height);
    this.selection = pm ? { polygon, rect: pm.rect, mask: pm.mask } : null;
    this.emit(false);
  }

  selectAll() {
    this.setSelection([
      { x: 0, y: 0 },
      { x: this.width, y: 0 },
      { x: this.width, y: this.height },
      { x: 0, y: this.height },
    ]);
  }

  /** Máscara de la selección del tamaño del documento (para engrosar/afinar adentro). */
  selectionMaskFull(): Uint8Array | null {
    const sel = this.selection;
    if (!sel) return null;
    const m = new Uint8Array(this.width * this.height);
    pasteArray(m, this.width, sel.rect, sel.mask);
    return m;
  }

  /** Levanta lo seleccionado para moverlo. */
  private lift(): Floating | null {
    if (this.floating) return this.floating;
    const sel = this.selection;
    if (!sel) return null;
    this.floatBefore = this.cov.slice();
    const data = cropArray(this.cov, this.width, sel.rect);
    for (let i = 0; i < data.length; i++) {
      const m = sel.mask[i] / 255;
      const gi = (sel.rect.y + Math.floor(i / sel.rect.w)) * this.width + sel.rect.x + (i % sel.rect.w);
      data[i] = Math.round(data[i] * m);
      this.cov[gi] = Math.round(this.cov[gi] * (1 - m));
    }
    const canvas = makeCanvas(sel.rect.w, sel.rect.h);
    const fctx = canvas.getContext('2d');
    if (fctx) {
      const img = fctx.createImageData(sel.rect.w, sel.rect.h);
      coverageToRgba(data, img.data);
      fctx.putImageData(img, 0, 0);
    }
    this.floating = { rect: { ...sel.rect }, data, mask: sel.mask, dx: 0, dy: 0, canvas };
    this.refresh(sel.rect);
    return this.floating;
  }

  moveSelection(dx: number, dy: number) {
    const f = this.lift();
    if (!f) return;
    f.dx += dx;
    f.dy += dy;
    // Quieto un rato: se suelta solo, así el chequeo mira la posición nueva.
    clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(() => this.commitFloating(), MOVE_SETTLE_MS);
    this.emit(false);
  }

  /** Suelta lo que se estaba moviendo (queda pegado en el lugar nuevo). */
  commitFloating() {
    clearTimeout(this.settleTimer);
    const f = this.floating;
    if (!f) return;
    this.floating = null;
    const dest = { x: f.rect.x + Math.round(f.dx), y: f.rect.y + Math.round(f.dy), w: f.rect.w, h: f.rect.h };
    for (let ly = 0; ly < f.rect.h; ly++) {
      const y = dest.y + ly;
      if (y < 0 || y >= this.height) continue;
      for (let lx = 0; lx < f.rect.w; lx++) {
        const x = dest.x + lx;
        if (x < 0 || x >= this.width) continue;
        const v = f.data[ly * f.rect.w + lx];
        const gi = y * this.width + x;
        if (v > this.cov[gi]) this.cov[gi] = v;
      }
    }
    const touched = clampRect(unionRect(f.rect, dest)!, this.width, this.height);
    if (this.selection) {
      // La selección acompaña a lo movido.
      const poly = this.selection.polygon.map((p) => ({ x: p.x + Math.round(f.dx), y: p.y + Math.round(f.dy) }));
      const pm = polygonMask(poly, this.width, this.height);
      this.selection = pm ? { polygon: poly, rect: pm.rect, mask: pm.mask } : null;
    }
    if (touched && this.floatBefore) {
      this.pushPatch(touched, cropArray(this.floatBefore, this.width, touched));
      this.refresh(touched);
    }
    this.floatBefore = null;
    this.emit(true);
  }

  /** Borra lo seleccionado. */
  deleteSelection() {
    const sel = this.selection;
    if (!sel) return;
    if (this.floating) {
      // Se descarta lo levantado: lo de abajo ya quedó borrado.
      const f = this.floating;
      this.floating = null;
      if (this.floatBefore) {
        this.pushPatch(f.rect, cropArray(this.floatBefore, this.width, f.rect));
        this.floatBefore = null;
      }
      this.refresh(f.rect);
      this.emit(true);
      return;
    }
    this.edit((cov) => {
      for (let i = 0; i < sel.mask.length; i++) {
        const m = sel.mask[i] / 255;
        if (!m) continue;
        const gi = (sel.rect.y + Math.floor(i / sel.rect.w)) * this.width + sel.rect.x + (i % sel.rect.w);
        cov[gi] = Math.round(cov[gi] * (1 - m));
      }
      return sel.rect;
    });
  }

  // ------------------------------------------------------------------ transformaciones

  /**
   * Engrosa (+) o afina (−) en píxeles; con selección, solo adentro. Al afinar,
   * ningún trazo queda más fino que `2 × minHalfPx`.
   */
  offset(deltaPx: number, minHalfPx = 0) {
    const mask = this.selectionMaskFull();
    this.edit((cov) => offsetInk(cov, this.width, this.height, deltaPx, mask, minHalfPx));
  }

  invert() {
    this.edit((cov) => {
      invertInk(cov, this.width, this.height);
      return null;
    });
  }

  /** Reemplaza toda la tinta (resultado de la IA, volver al original): se puede deshacer. */
  replaceAll(next: Uint8Array) {
    this.edit((cov) => {
      cov.set(next);
      return null;
    });
  }

  /** PNG del dibujo: negro sobre blanco (o transparente). */
  toPngBlob(background: 'white' | 'transparent' = 'white'): Promise<Blob> {
    this.commitFloating();
    const c = makeCanvas(this.width, this.height);
    const ctx = c.getContext('2d');
    if (!ctx) return Promise.reject(new Error('No se pudo exportar'));
    if (background === 'white') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, this.width, this.height);
    }
    ctx.drawImage(this.canvas, 0, 0);
    return new Promise((resolve, reject) =>
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo exportar'))), 'image/png'),
    );
  }

  /** Para guardar: la cobertura como PNG (en el canal alfa). */
  toStorageBlob(): Promise<Blob> {
    return this.toPngBlob('transparent');
  }

  static async fromStorage(blob: Blob, placement: Placement): Promise<InkDoc> {
    const img = await loadImageFromBlob(blob);
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const c = makeCanvas(w, h);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('No se pudo leer el borrador');
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, w, h).data;
    const cov = new Uint8Array(w * h);
    for (let i = 0; i < cov.length; i++) cov[i] = data[i * 4 + 3];
    return new InkDoc(w, h, cov, placement);
  }
}
