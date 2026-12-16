import type { RepasoPiece } from '@/lib/fresa/passes';
import type { FinePiece, StampPlacement } from './preparation';

/**
 * Piezas elegidas para el repaso 0,2, en el marco donde el gadget ubica el
 * diseño: normalizadas a su caja (0 a 1), origen arriba a la izquierda.
 *
 * El gadget importa el vector como en el SVG (y hacia abajo = hacia abajo en
 * pantalla) y, si no está ya mecanizado, lo espeja en X y, si es apaisado, lo
 * gira 90° antihorario (RotationMatrix2D positivo). Espejo + giro = trasponer:
 * (u, v) del SVG pasa a (v, u). El gadget prueba también el giro opuesto y,
 * si nada coincide, repasa el sello completo.
 */
export function placedRepasoPieces(pieces: RepasoPiece[], machined: boolean): FinePiece[] {
  const chosen = pieces.filter((p) => p.selected);
  if (!chosen.length) return [];
  const minX = Math.min(...pieces.map((p) => p.bounds.minX)), maxX = Math.max(...pieces.map((p) => p.bounds.maxX));
  const minY = Math.min(...pieces.map((p) => p.bounds.minY)), maxY = Math.max(...pieces.map((p) => p.bounds.maxY));
  const w = maxX - minX, h = maxY - minY;
  if (!(w > 0 && h > 0)) return [];
  const rotate = !machined && w > h;
  const r = (n: number) => Math.round(n * 1e5) / 1e5;
  return chosen.map(({ bounds: b }) => {
    const u0 = (b.minX - minX) / w, u1 = (b.maxX - minX) / w, v0 = (b.minY - minY) / h, v1 = (b.maxY - minY) / h;
    const [x0, x1, y0, y1] = machined ? [u0, u1, v0, v1] : rotate ? [v0, v1, u0, u1] : [1 - u1, 1 - u0, v0, v1];
    return { x0: r(x0), y0: r(y0), x1: r(x1), y1: r(y1) };
  });
}

/** Todas las piezas del diseño (elegibles para el repaso), en el marco del gadget. */
export function candidateRepasoPieces(pieces: RepasoPiece[], machined: boolean): FinePiece[] {
  return placedRepasoPieces(pieces.map((p) => ({ ...p, selected: true })), machined);
}

/** Misma pieza (las cajas salen del mismo análisis; tolerancia por redondeo). */
export function sameFinePiece(a: FinePiece, b: FinePiece, tol = 0.002): boolean {
  return Math.abs(a.x0 - b.x0) < tol && Math.abs(a.x1 - b.x1) < tol && Math.abs(a.y0 - b.y0) < tol && Math.abs(a.y1 - b.y1) < tol;
}

/**
 * Suma o saca una pieza del repaso elegido a mano. Queda como «parcial» con
 * esas piezas (el gadget las ubica igual que las automáticas) y marcado como
 * análisis vigente del SVG `inputHash`, para que guardar no lo pise.
 */
export function toggleManualPiece(
  stamp: StampPlacement, piece: FinePiece, current: FinePiece[], inputHash: string, analysisVersion: number,
): NonNullable<StampPlacement['fine']> {
  const has = current.some((p) => sameFinePiece(p, piece));
  const pieces = has ? current.filter((p) => !sameFinePiece(p, piece)) : [...current, piece];
  return {
    mode: 'auto', manual: true, needsFine: pieces.length > 0, inputHash, analysisVersion,
    widthMm: stamp.widthMm, heightMm: stamp.heightMm, recipe: stamp.recipe,
    outcome: pieces.length ? 'repaso_sugerido' : 'sin_repaso', ...(pieces.length ? { pieces } : {}),
  };
}
