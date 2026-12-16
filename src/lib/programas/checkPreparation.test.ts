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

describe('repaso elegido a mano', () => {
  it('suma y saca partes, y guardar no lo pisa', async () => {
    const { toggleManualPiece } = await import('./repasoPieces');
    const { preparationFingerprint } = await import('./preparation');
    const doc = await checkPreparation(createPreparation('p', 'C', sources.slice(0, 2)));
    const s = doc.stamps[0];
    const hash = preparationFingerprint(`<svg data-src="${s.sourceUrl}"/>`);
    const a = { x0: 0, y0: 0, x1: 0.5, y1: 0.4 }, b = { x0: 0.5, y0: 0.4, x1: 1, y1: 1 };
    let fine = toggleManualPiece(s, a, [], hash, s.fine!.analysisVersion!);
    fine = toggleManualPiece(s, b, fine.pieces ?? [], hash, s.fine!.analysisVersion!);
    expect(fine).toMatchObject({ mode: 'auto', manual: true, needsFine: true, pieces: [a, b] });
    fine = toggleManualPiece(s, a, fine.pieces ?? [], hash, s.fine!.analysisVersion!);
    expect(fine.pieces).toEqual([b]);
    chequearSvg.mockClear();
    const saved = await checkPreparation({ ...doc, stamps: [{ ...s, fine }, doc.stamps[1]] });
    expect(chequearSvg).not.toHaveBeenCalled();
    expect(saved.stamps[0].fine).toMatchObject({ manual: true, pieces: [b] });
    // Sin partes elegidas: no pasa la 0,2.
    expect(toggleManualPiece(s, b, [b], hash, 1)).toMatchObject({ needsFine: false, outcome: 'sin_repaso' });
  });
});

describe('repaso a mano y cambio de medida', () => {
  it('si cambia la medida, se rechequea pero se conserva lo elegido a mano', async () => {
    const { toggleManualPiece } = await import('./repasoPieces');
    const { preparationFingerprint } = await import('./preparation');
    const doc = await checkPreparation(createPreparation('p', 'C', sources.slice(0, 1)));
    const s = doc.stamps[0];
    const piece = { x0: 0.1, y0: 0.1, x1: 0.4, y1: 0.3 };
    const fine = toggleManualPiece(s, piece, [], preparationFingerprint(`<svg data-src="${s.sourceUrl}"/>`), s.fine!.analysisVersion!);
    // Como hace la mesa al cambiar la medida: se borra el análisis, quedan las partes.
    const resized = { ...s, heightMm: s.heightMm + 3, fine: { ...fine, analysisVersion: undefined, inputHash: '', outcome: 'sin_analisis' } };
    chequearSvg.mockClear();
    const saved = await checkPreparation({ ...doc, stamps: [resized] });
    expect(chequearSvg).toHaveBeenCalledTimes(1);
    expect(saved.stamps[0].fine).toMatchObject({ manual: true, needsFine: true, pieces: [piece], heightMm: resized.heightMm });
  });
});
