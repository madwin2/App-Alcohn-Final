'use client';

/**
 * Lienzo del editor de muestras: dibuja el documento con zoom y desplazamiento,
 * las zonas del chequeo de fresa encima y maneja pincel, goma, selección y
 * mover. El estado de la vista vive en refs (no en React) para que pintar y
 * hacer zoom no re-rendericen la página.
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import { SEVERITY_FILL } from '@/lib/fresa/textos';
import { mmToDocPx, type ImageCheckResult } from '@/lib/fresa/raster/checkImage';
import type { InkDoc } from './inkDoc';
import { pointInPolygon } from './inkOps';
import { drawObjeto, moverObjeto, objetoHit, objetoVacio, plumaPath, type Objeto, type ObjetoKind } from './objetos';
import type { Capa } from './capas';

export type Tool = 'mover' | 'rect' | 'lazo' | 'pincel' | 'goma' | 'mano' | 'texto' | 'forma' | 'pluma';

export interface MuestraCanvasHandle {
  fit: () => void;
  zoomToDocRect: (r: { minX: number; minY: number; maxX: number; maxY: number }) => void;
  zoomBy: (factor: number) => void;
  actualSize: () => void;
}

interface Props {
  doc: InkDoc;
  tool: Tool;
  /** Radio del pincel en píxeles del documento. */
  brushRadiusPx: number;
  /** Espacio apretado: mano temporal. */
  panHeld: boolean;
  showProblems: boolean;
  originalImg: HTMLImageElement | null;
  showOriginal: boolean;
  check: ImageCheckResult | null;
  highlightGroupId: string | null;
  onPickGroup: (id: string | null) => void;
  /** Se pidió alternar la goma con Alt mientras se pinta. */
  altHeld: boolean;
  /** Ver el original en colores (sin la tinta ni el chequeo). */
  vistaColor: boolean;
  /** Capas (vector) encima del dibujo. */
  capas: Capa[];
  /** Capa elegida (la que se edita, en azul). */
  capaSel: string | null;
  onSelectCapa: (id: string) => void;
  /** Objeto de la capa elegida. */
  objeto: Objeto | null;
  /** Píxeles del documento por mm del sello a la medida marcada. */
  pxPerMm: number;
  onObjeto: (o: Objeto | null) => void;
  /** Pasa el objeto actual a la tinta. */
  onCommitObjeto: () => void;
  nuevoObjeto: (kind: ObjetoKind, pt: { x: number; y: number }) => Objeto;
}

interface View {
  scale: number;
  tx: number;
  ty: number;
}

const MIN_SCALE = 0.02;
const MAX_SCALE = 32;
const PAPER = '#ffffff';
const DESK = '#1b1b1f';

export const MuestraCanvas = forwardRef<MuestraCanvasHandle, Props>(function MuestraCanvas(props, ref) {
  const { doc } = props;
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const view = useRef<View>({ scale: 1, tx: 0, ty: 0 });
  const fitted = useRef<InkDoc | null>(null);
  const raf = useRef(0);
  const mouse = useRef<{ x: number; y: number } | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const overlayCache = useRef<{ result: ImageCheckResult; canvas: HTMLCanvasElement } | null>(null);
  const drag = useRef<
    | { kind: 'pan'; sx: number; sy: number; tx: number; ty: number }
    | { kind: 'stroke'; last: { x: number; y: number }; mode: 'paint' | 'erase' }
    | { kind: 'lazo'; points: Array<{ x: number; y: number }> }
    | { kind: 'rect'; from: { x: number; y: number }; to: { x: number; y: number } }
    | { kind: 'move'; start: { x: number; y: number }; applied: { x: number; y: number } }
    | { kind: 'objMove'; last: { x: number; y: number }; obj: Objeto }
    | { kind: 'objCreate'; obj: Objeto }
    | { kind: 'objPunto'; i: number; obj: Objeto; handle: boolean }
    | null
  >(null);

  const size = () => {
    const host = hostRef.current;
    return host ? { w: host.clientWidth, h: host.clientHeight } : { w: 1, h: 1 };
  };

  const toDoc = (sx: number, sy: number) => {
    const v = view.current;
    return { x: (sx - v.tx) / v.scale, y: (sy - v.ty) / v.scale };
  };

  const overlayCanvas = (r: ImageCheckResult): HTMLCanvasElement => {
    if (overlayCache.current?.result === r) return overlayCache.current.canvas;
    const c = document.createElement('canvas');
    c.width = r.workWidth;
    c.height = r.workHeight;
    const ctx = c.getContext('2d');
    if (ctx) {
      const img = ctx.createImageData(r.workWidth, r.workHeight);
      const grave = [225, 29, 72];
      const nota = [245, 158, 11];
      for (let i = 0; i < r.overlay.length; i++) {
        const v = r.overlay[i];
        if (!v) continue;
        const col = v === 2 ? grave : nota;
        img.data[i * 4] = col[0];
        img.data[i * 4 + 1] = col[1];
        img.data[i * 4 + 2] = col[2];
        img.data[i * 4 + 3] = 235;
      }
      ctx.putImageData(img, 0, 0);
    }
    overlayCache.current = { result: r, canvas: c };
    return c;
  };

  const draw = useCallback(() => {
    raf.current = 0;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const p = propsRef.current;
    const d = p.doc;
    const { w, h } = size();
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const v = view.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = DESK;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(v.tx, v.ty);
    ctx.scale(v.scale, v.scale);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, d.width, d.height);
    ctx.imageSmoothingEnabled = v.scale < 2;
    ctx.imageSmoothingQuality = 'high';
    const color = p.vistaColor && p.originalImg;
    if (color) {
      ctx.drawImage(p.originalImg!, d.placement.x, d.placement.y, d.placement.w, d.placement.h);
    } else if (p.showOriginal && p.originalImg) {
      ctx.globalAlpha = 0.3;
      ctx.drawImage(p.originalImg, d.placement.x, d.placement.y, d.placement.w, d.placement.h);
      ctx.globalAlpha = 1;
    }
    if (!color) ctx.drawImage(d.canvas, 0, 0);
    if (d.floating) {
      const f = d.floating;
      ctx.drawImage(f.canvas, f.rect.x + Math.round(f.dx), f.rect.y + Math.round(f.dy));
    }
    // Mientras se mueve algo, el chequeo está viejo: no se muestra.
    const r = d.floating || color ? null : p.check;
    if (p.showProblems && r) {
      const k = r.workMmPerPx / r.docMmPerPx;
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = 0.9;
      ctx.drawImage(overlayCanvas(r), r.originX, r.originY, r.workWidth * k, r.workHeight * k);
      ctx.globalAlpha = 1;
    }
    // Capas: las que no se editan, en negro (o blanco si borran), como van a quedar.
    if (!color) {
      for (const c of p.capas) {
        if (!c.visible || c.id === p.capaSel) continue;
        drawObjeto(ctx, c.objeto, p.pxPerMm, c.objeto.borrar ? PAPER : '#000');
      }
    }
    // Capa elegida: azul (pinta) o rojo (borra), encima de todo.
    if (p.objeto) {
      ctx.globalAlpha = 0.85;
      drawObjeto(ctx, p.objeto, p.pxPerMm, p.objeto.borrar ? '#e11d48' : '#2563eb');
      ctx.globalAlpha = 1;
      if (p.objeto.kind === 'pluma' && p.objeto.puntos.length) {
        ctx.beginPath();
        plumaPath(ctx, p.objeto);
        ctx.lineWidth = 1 / v.scale;
        ctx.strokeStyle = '#2563eb';
        ctx.stroke();
      }
    }
    // Selección (hormigas): sigue a lo que se mueve.
    if (d.selection) {
      const off = d.floating ? { x: Math.round(d.floating.dx), y: Math.round(d.floating.dy) } : { x: 0, y: 0 };
      ctx.beginPath();
      d.selection.polygon.forEach((pt, i) => (i ? ctx.lineTo(pt.x + off.x, pt.y + off.y) : ctx.moveTo(pt.x + off.x, pt.y + off.y)));
      ctx.closePath();
      ctx.lineWidth = 1.5 / v.scale;
      ctx.setLineDash([5 / v.scale, 4 / v.scale]);
      ctx.strokeStyle = '#000';
      ctx.stroke();
      ctx.lineDashOffset = 5 / v.scale;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineDashOffset = 0;
    }
    // Selección en curso.
    const dr = drag.current;
    if (dr && (dr.kind === 'lazo' || dr.kind === 'rect')) {
      ctx.beginPath();
      if (dr.kind === 'lazo') dr.points.forEach((pt, i) => (i ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)));
      else ctx.rect(dr.from.x, dr.from.y, dr.to.x - dr.from.x, dr.to.y - dr.from.y);
      ctx.lineWidth = 1.5 / v.scale;
      ctx.setLineDash([5 / v.scale, 4 / v.scale]);
      ctx.strokeStyle = '#2563eb';
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    // Solo el lugar elegido en la lista lleva un recuadro, para encontrarlo; el resto es la pintura.
    const hlGroup = p.showProblems && r && p.highlightGroupId ? r.groups.find((g) => g.id === p.highlightGroupId) : undefined;
    if (r && hlGroup) {
      const a = mmToDocPx(r, { x: hlGroup.bounds.minX, y: hlGroup.bounds.minY });
      const b = mmToDocPx(r, { x: hlGroup.bounds.maxX, y: hlGroup.bounds.maxY });
      const x0 = a.x * v.scale + v.tx - 6;
      const y0 = a.y * v.scale + v.ty - 6;
      const x1 = b.x * v.scale + v.tx + 6;
      const y1 = b.y * v.scale + v.ty + 6;
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = SEVERITY_FILL[hlGroup.severity];
      ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      ctx.setLineDash([]);
    }

    // Puntos y manijas de la pluma (en pantalla).
    if (p.objeto?.kind === 'pluma') {
      p.objeto.puntos.forEach((pt, i) => {
        const x = pt.x * v.scale + v.tx;
        const y = pt.y * v.scale + v.ty;
        if (pt.hx || pt.hy) {
          ctx.strokeStyle = '#60a5fa';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x - pt.hx * v.scale, y - pt.hy * v.scale);
          ctx.lineTo(x + pt.hx * v.scale, y + pt.hy * v.scale);
          ctx.stroke();
          for (const sgn of [-1, 1]) {
            ctx.beginPath();
            ctx.arc(x + sgn * pt.hx * v.scale, y + sgn * pt.hy * v.scale, 3, 0, Math.PI * 2);
            ctx.fillStyle = '#60a5fa';
            ctx.fill();
          }
        }
        ctx.fillStyle = i === 0 && !(p.objeto as { cerrado: boolean }).cerrado ? '#facc15' : '#fff';
        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 1.5;
        ctx.fillRect(x - 4, y - 4, 8, 8);
        ctx.strokeRect(x - 4, y - 4, 8, 8);
      });
    }

    // Cursor del pincel.
    const m = mouse.current;
    if (m && (p.tool === 'pincel' || p.tool === 'goma') && !p.panHeld) {
      ctx.beginPath();
      ctx.arc(m.x, m.y, Math.max(1, p.brushRadiusPx * v.scale), 0, Math.PI * 2);
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#000';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(m.x, m.y, Math.max(1, p.brushRadiusPx * v.scale) + 1, 0, Math.PI * 2);
      ctx.strokeStyle = '#fff';
      ctx.stroke();
    }
  }, []);

  const invalidate = useCallback(() => {
    if (!raf.current) raf.current = requestAnimationFrame(draw);
  }, [draw]);

  const fit = useCallback(() => {
    const d = propsRef.current.doc;
    const { w, h } = size();
    const scale = Math.min((w - 40) / d.width, (h - 40) / d.height);
    const s = Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale));
    view.current = { scale: s, tx: (w - d.width * s) / 2, ty: (h - d.height * s) / 2 };
    invalidate();
  }, [invalidate]);

  const zoomAt = useCallback(
    (sx: number, sy: number, factor: number) => {
      const v = view.current;
      const s = Math.max(MIN_SCALE, Math.min(MAX_SCALE, v.scale * factor));
      const f = s / v.scale;
      view.current = { scale: s, tx: sx - (sx - v.tx) * f, ty: sy - (sy - v.ty) * f };
      invalidate();
    },
    [invalidate],
  );

  useImperativeHandle(
    ref,
    () => ({
      fit,
      zoomBy: (factor) => {
        const { w, h } = size();
        zoomAt(w / 2, h / 2, factor);
      },
      actualSize: () => {
        const { w, h } = size();
        zoomAt(w / 2, h / 2, 1 / view.current.scale);
      },
      zoomToDocRect: (r) => {
        const { w, h } = size();
        const bw = Math.max(1, r.maxX - r.minX);
        const bh = Math.max(1, r.maxY - r.minY);
        const d = propsRef.current.doc;
        // Que se vea el lugar con contexto: al menos un 12 % del dibujo.
        const ctxSide = Math.max(bw, bh, 0.12 * Math.max(d.width, d.height));
        const s = Math.max(MIN_SCALE, Math.min(MAX_SCALE, Math.min(w, h) / (ctxSide * 1.6)));
        const cx = (r.minX + r.maxX) / 2;
        const cy = (r.minY + r.maxY) / 2;
        view.current = { scale: s, tx: w / 2 - cx * s, ty: h / 2 - cy * s };
        invalidate();
      },
    }),
    [fit, invalidate, zoomAt],
  );

  // Documento nuevo → encuadrar.
  useEffect(() => {
    if (fitted.current !== doc) {
      fitted.current = doc;
      fit();
    }
    return doc.subscribe(invalidate);
  }, [doc, fit, invalidate]);

  useEffect(() => {
    invalidate();
  });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let first = true;
    const ro = new ResizeObserver(() => {
      if (first) {
        first = false;
        fit();
      } else invalidate();
    });
    ro.observe(host);
    return () => ro.disconnect();
  }, [fit, invalidate]);

  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    },
    [],
  );

  // Zoom con la rueda (o pellizco del trackpad), centrado en el mouse.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = host.getBoundingClientRect();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      zoomAt(e.clientX - rect.left, e.clientY - rect.top, Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0018)));
    };
    host.addEventListener('wheel', onWheel, { passive: false });
    return () => host.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  const local = (e: React.PointerEvent) => {
    const rect = hostRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const insideSelection = (pt: { x: number; y: number }) => {
    const sel = doc.selection;
    if (!sel) return false;
    const off = doc.floating ? { x: Math.round(doc.floating.dx), y: Math.round(doc.floating.dy) } : { x: 0, y: 0 };
    return pointInPolygon(pt.x - off.x, pt.y - off.y, sel.polygon);
  };

  /** Lugar del chequeo bajo el mouse (para elegirlo con un clic). */
  const groupAt = (sx: number, sy: number): string | null => {
    const r = propsRef.current.check;
    if (!r || !propsRef.current.showProblems) return null;
    const v = view.current;
    for (const g of r.groups) {
      const a = mmToDocPx(r, { x: g.bounds.minX, y: g.bounds.minY });
      const b = mmToDocPx(r, { x: g.bounds.maxX, y: g.bounds.maxY });
      // Clic sobre lo pintado (o muy cerca) elige ese lugar.
      if (sx >= a.x * v.scale + v.tx - 6 && sx <= b.x * v.scale + v.tx + 6 && sy >= a.y * v.scale + v.ty - 6 && sy <= b.y * v.scale + v.ty + 6) return g.id;
    }
    return null;
  };

  const measureCtx = useRef<CanvasRenderingContext2D | null>(null);
  const measure = () => {
    if (!measureCtx.current) measureCtx.current = document.createElement('canvas').getContext('2d');
    return measureCtx.current ?? undefined;
  };

  /** Clic con texto, forma o pluma: tomar el objeto, crear uno nuevo o sumar un punto. */
  const objetoDown = (pt: { x: number; y: number }, shift: boolean) => {
    const p = propsRef.current;
    const tol = 8 / view.current.scale;
    const o = p.objeto;
    // Tocar otra capa del mismo tipo la elige (y se puede arrastrar).
    const enCurso = o?.kind === 'pluma' && !o.cerrado;
    const tocada = enCurso
      ? undefined
      : [...p.capas]
          .reverse()
          .find((c) => c.visible && c.id !== p.capaSel && c.objeto.kind === p.tool && objetoHit(c.objeto, pt, p.pxPerMm, tol, measure()));
    if (tocada && !(o && o.kind === p.tool && objetoHit(o, pt, p.pxPerMm, tol, measure()))) {
      p.onSelectCapa(tocada.id);
      drag.current = { kind: 'objMove', last: pt, obj: tocada.objeto };
      return;
    }
    if (p.tool === 'pluma') {
      if (o?.kind === 'pluma' && !o.cerrado) {
        const i = o.puntos.findIndex((q) => Math.hypot(q.x - pt.x, q.y - pt.y) <= tol);
        if (i === 0 && o.puntos.length >= 3) {
          p.onObjeto({ ...o, cerrado: true });
          return;
        }
        if (i >= 0) {
          drag.current = { kind: 'objPunto', i, obj: o, handle: false };
          return;
        }
        const next = { ...o, puntos: [...o.puntos, { x: pt.x, y: pt.y, hx: 0, hy: 0 }] };
        p.onObjeto(next);
        drag.current = { kind: 'objPunto', i: next.puntos.length - 1, obj: next, handle: true };
        return;
      }
      if (o?.kind === 'pluma') {
        const i = o.puntos.findIndex((q) => Math.hypot(q.x - pt.x, q.y - pt.y) <= tol);
        if (i >= 0) {
          drag.current = { kind: 'objPunto', i, obj: o, handle: false };
          return;
        }
      }
      if (o) p.onCommitObjeto();
      const nuevo = p.nuevoObjeto('pluma', pt);
      p.onObjeto(nuevo);
      drag.current = { kind: 'objPunto', i: 0, obj: nuevo, handle: true };
      return;
    }
    if (o && o.kind === p.tool && objetoHit(o, pt, p.pxPerMm, tol, measure())) {
      drag.current = { kind: 'objMove', last: pt, obj: o };
      return;
    }
    if (o) p.onCommitObjeto();
    const nuevo = p.nuevoObjeto(p.tool as ObjetoKind, pt);
    p.onObjeto(nuevo);
    drag.current = p.tool === 'forma' ? { kind: 'objCreate', obj: nuevo } : { kind: 'objMove', last: pt, obj: nuevo };
    void shift;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const p = propsRef.current;
    hostRef.current?.focus({ preventScroll: true });
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const s = local(e);
    const pt = toDoc(s.x, s.y);
    if (e.button === 1 || p.panHeld || p.tool === 'mano') {
      drag.current = { kind: 'pan', sx: s.x, sy: s.y, tx: view.current.tx, ty: view.current.ty };
      return;
    }
    if (e.button !== 0) return;
    if (p.tool === 'texto' || p.tool === 'forma' || p.tool === 'pluma') {
      objetoDown(pt, e.shiftKey);
      return;
    }
    if (p.tool === 'pincel' || p.tool === 'goma') {
      const mode = (p.tool === 'goma') !== p.altHeld ? 'erase' : 'paint';
      doc.beginStroke();
      doc.strokeTo(pt, pt, p.brushRadiusPx, mode);
      drag.current = { kind: 'stroke', last: pt, mode };
      return;
    }
    if ((p.tool === 'lazo' || p.tool === 'rect' || p.tool === 'mover') && insideSelection(pt)) {
      drag.current = { kind: 'move', start: pt, applied: { x: 0, y: 0 } };
      return;
    }
    if (p.tool === 'mover') {
      // Sin selección: un clic en un lugar del chequeo lo marca; si no, mueve la vista.
      const g = groupAt(s.x, s.y);
      if (g) {
        p.onPickGroup(g);
        return;
      }
      drag.current = { kind: 'pan', sx: s.x, sy: s.y, tx: view.current.tx, ty: view.current.ty };
      return;
    }
    if (p.tool === 'lazo') drag.current = { kind: 'lazo', points: [pt] };
    else if (p.tool === 'rect') drag.current = { kind: 'rect', from: pt, to: pt };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const s = local(e);
    mouse.current = s;
    const pt = toDoc(s.x, s.y);
    const dr = drag.current;
    if (dr?.kind === 'pan') {
      view.current = { ...view.current, tx: dr.tx + (s.x - dr.sx), ty: dr.ty + (s.y - dr.sy) };
    } else if (dr?.kind === 'stroke') {
      doc.strokeTo(dr.last, pt, propsRef.current.brushRadiusPx, dr.mode);
      dr.last = pt;
    } else if (dr?.kind === 'lazo') {
      const last = dr.points[dr.points.length - 1];
      if (Math.hypot(pt.x - last.x, pt.y - last.y) * view.current.scale > 2) dr.points.push(pt);
    } else if (dr?.kind === 'rect') {
      dr.to = pt;
    } else if (dr?.kind === 'objMove') {
      dr.obj = moverObjeto(dr.obj, pt.x - dr.last.x, pt.y - dr.last.y);
      dr.last = pt;
      propsRef.current.onObjeto(dr.obj);
    } else if (dr?.kind === 'objCreate' && dr.obj.kind === 'forma') {
      let x1 = pt.x;
      let y1 = pt.y;
      if (e.shiftKey && dr.obj.shape !== 'linea') {
        // Shift: cuadrado o círculo.
        const side = Math.max(Math.abs(x1 - dr.obj.x0), Math.abs(y1 - dr.obj.y0));
        x1 = dr.obj.x0 + Math.sign(x1 - dr.obj.x0 || 1) * side;
        y1 = dr.obj.y0 + Math.sign(y1 - dr.obj.y0 || 1) * side;
      }
      dr.obj = { ...dr.obj, x1, y1 };
      propsRef.current.onObjeto(dr.obj);
    } else if (dr?.kind === 'objPunto' && dr.obj.kind === 'pluma') {
      const puntos = dr.obj.puntos.slice();
      const q = puntos[dr.i];
      puntos[dr.i] = dr.handle ? { ...q, hx: pt.x - q.x, hy: pt.y - q.y } : { ...q, x: pt.x, y: pt.y };
      dr.obj = { ...dr.obj, puntos };
      propsRef.current.onObjeto(dr.obj);
    } else if (dr?.kind === 'move') {
      const tx = Math.round(pt.x - dr.start.x);
      const ty = Math.round(pt.y - dr.start.y);
      if (tx !== dr.applied.x || ty !== dr.applied.y) {
        doc.moveSelection(tx - dr.applied.x, ty - dr.applied.y);
        dr.applied = { x: tx, y: ty };
      }
    }
    invalidate();
  };

  const onPointerUp = () => {
    const dr = drag.current;
    drag.current = null;
    if (!dr) return;
    if (dr.kind === 'stroke') doc.endStroke();
    else if (dr.kind === 'objCreate' && objetoVacio(dr.obj)) propsRef.current.onObjeto(null);
    else if (dr.kind === 'lazo') {
      const pts = dr.points;
      let area = 0;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) area += (pts[j].x + pts[i].x) * (pts[j].y - pts[i].y);
      doc.setSelection(pts.length >= 3 && Math.abs(area / 2) * view.current.scale ** 2 > 30 ? pts : null);
    } else if (dr.kind === 'rect') {
      const x0 = Math.min(dr.from.x, dr.to.x);
      const x1 = Math.max(dr.from.x, dr.to.x);
      const y0 = Math.min(dr.from.y, dr.to.y);
      const y1 = Math.max(dr.from.y, dr.to.y);
      const big = (x1 - x0) * view.current.scale > 3 && (y1 - y0) * view.current.scale > 3;
      doc.setSelection(
        big
          ? [
              { x: x0, y: y0 },
              { x: x1, y: y0 },
              { x: x1, y: y1 },
              { x: x0, y: y1 },
            ]
          : null,
      );
    }
    invalidate();
  };

  const cursor =
    props.panHeld || props.tool === 'mano'
      ? 'grab'
      : props.tool === 'pincel' || props.tool === 'goma'
        ? 'none'
        : props.tool === 'texto'
          ? 'text'
        : props.tool === 'mover'
          ? 'move'
          : 'crosshair';

  return (
    <div
      ref={hostRef}
      tabIndex={-1}
      className="relative h-full w-full overflow-hidden outline-none"
      style={{ cursor, touchAction: 'none' }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={() => {
        mouse.current = null;
        invalidate();
      }}
      onDoubleClick={() => {
        if (props.tool === 'mover' || props.tool === 'mano') fit();
      }}
    >
      <canvas ref={canvasRef} className="block" />
    </div>
  );
});
