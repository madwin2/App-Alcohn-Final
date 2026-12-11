import { describe, expect, it } from 'vitest';
import { linksAGenerar, ordenesQueNecesitanLink, type DemandItem } from './link-demand.js';

const it_ = (ordenId: string, estado: string, tieneFoto = false, itemType = 'SELLO'): DemandItem => ({
  ordenId,
  itemType,
  estadoFabricacion: estado,
  tieneFoto,
});

describe('links por pedidos en máquina', () => {
  it('un link por pedido, no por sello', () => {
    const items = [it_('a', 'Haciendo'), it_('a', 'Haciendo'), it_('b', 'Haciendo')];
    expect(ordenesQueNecesitanLink(items, new Set()).sort()).toEqual(['a', 'b']);
  });

  it('cuenta Hecho sin foto; no cuenta Hecho con foto ni pedidos con link', () => {
    const items = [it_('a', 'Hecho'), it_('b', 'Hecho', true), it_('c', 'Haciendo')];
    expect(ordenesQueNecesitanLink(items, new Set(['c']))).toEqual(['a']);
  });

  it('no cuenta si queda algún sello sin empezar; los accesorios no importan', () => {
    const items = [
      it_('a', 'Haciendo'),
      it_('a', 'Sin Hacer'),
      it_('b', 'Haciendo'),
      it_('b', 'Sin Hacer', false, 'MANGO_GOLPE'),
      it_('c', 'Hecho', true, 'ABECEDARIO'),
      it_('c', 'Verificar', false, 'ABECEDARIO'),
    ];
    expect(ordenesQueNecesitanLink(items, new Set()).sort()).toEqual(['b', 'c']);
  });

  it('genera la diferencia con el pool, con tope', () => {
    expect(linksAGenerar(10, 5)).toBe(5);
    expect(linksAGenerar(12, 5)).toBe(7);
    expect(linksAGenerar(3, 5)).toBe(0);
    expect(linksAGenerar(80, 0)).toBe(30);
  });
});
