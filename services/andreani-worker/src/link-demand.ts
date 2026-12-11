/**
 * Cuántos links de Andreani van a hacer falta pronto (ADR-031).
 *
 * Un link por **pedido** (un envío), no por sello. Cuenta un pedido Andreani sin link asignado
 * cuando todos sus ítems fabricables (SELLO / ABECEDARIO) ya están en máquina o terminados
 * (Haciendo, Retocar, Verificar, Hecho) y al menos uno está Haciendo/Retocar/Verificar o
 * Hecho sin foto: es el que va a pedir link al mandar la foto. Los accesorios no cuentan.
 */

export const FABRICABLES = new Set(['SELLO', 'ABECEDARIO']);
const EN_CAMINO = new Set(['Haciendo', 'Retocar', 'Verificar']);
const CERCA = new Set([...EN_CAMINO, 'Hecho']);

/** Tope por corrida: generar un link lleva tiempo en el portal y vencen a las 30 h. */
export const MAX_LINKS_POR_CORRIDA = 30;

export type DemandItem = {
  ordenId: string;
  itemType: string | null;
  estadoFabricacion: string | null;
  tieneFoto: boolean;
};

export function ordenesQueNecesitanLink(items: DemandItem[], ordenesConLink: Set<string>): string[] {
  const porOrden = new Map<string, DemandItem[]>();
  for (const item of items) {
    if (ordenesConLink.has(item.ordenId)) continue;
    if (!FABRICABLES.has((item.itemType ?? '').toUpperCase())) continue;
    const list = porOrden.get(item.ordenId) ?? [];
    list.push(item);
    porOrden.set(item.ordenId, list);
  }
  const out: string[] = [];
  for (const [ordenId, list] of porOrden) {
    const todosCerca = list.every((i) => CERCA.has(i.estadoFabricacion ?? ''));
    const faltaFoto = list.some(
      (i) => EN_CAMINO.has(i.estadoFabricacion ?? '') || (i.estadoFabricacion === 'Hecho' && !i.tieneFoto),
    );
    if (todosCerca && faltaFoto) out.push(ordenId);
  }
  return out;
}

/** Links a generar: lo que falta para cubrir la demanda con el pool fresco, con tope. */
export function linksAGenerar(demanda: number, disponiblesFrescos: number): number {
  return Math.max(0, Math.min(demanda - disponiblesFrescos, MAX_LINKS_POR_CORRIDA));
}
