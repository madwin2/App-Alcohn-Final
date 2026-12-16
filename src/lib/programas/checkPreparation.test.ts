import { describe, expect, it, vi } from 'vitest';

const chequearSvg = vi.fn(async () => ({ status: 'ok', passes: { outcome: 'sin_repaso', repaso: { pieces: [], zones: [] } } }));
vi.mock('@/lib/fresa/chequeoFresa', () => ({ chequearSvg: (...a: unknown[]) => chequearSvg(...(a as [])) }));
vi.mock('@/lib/fresa/useFresaReport', () => ({ isSvgUrl: () => true, fetchSvgText: async (url: string) => `<svg data-src="${url}"/>` }));

import { checkPreparation } from './checkPreparation';
import { createPreparation, type PreparationSource } from './preparation';

const sources: PreparationSource[] = Array.from({ length: 10 }, (_, i) => ({ id: `s${i}`, designName: `Sello ${i}`, widthMm: 12, heightMm: 20,
  stampType: 'CLASICO', tipoPlanchuela: 19, vectorPreviewUrl: `https://example.test/s${i}.svg` }));

describe('chequeo al guardar', () => {
  it('solo vuelve a analizar los sellos que cambiaron', async () => {
    const first = await checkPreparation(createPreparation('p', 'C', sources));
    expect(chequearSvg).toHaveBeenCalledTimes(10);
    chequearSvg.mockClear();
    // Se cambia el vector de uno solo.
    const edited = { ...first, stamps: first.stamps.map((s, i) => i === 3 ? { ...s, vectorSvg: '<svg data-edit="1"/>' } : s) };
    const second = await checkPreparation(edited);
    expect(chequearSvg).toHaveBeenCalledTimes(1);
    expect(second.stamps.every((s) => s.fine?.outcome === 'sin_repaso')).toBe(true);
    chequearSvg.mockClear();
    // Cambiar la medida también obliga a analizar de nuevo.
    await checkPreparation({ ...second, stamps: second.stamps.map((s, i) => i === 5 ? { ...s, heightMm: s.heightMm + 2 } : s) });
    expect(chequearSvg).toHaveBeenCalledTimes(1);
  });
});
