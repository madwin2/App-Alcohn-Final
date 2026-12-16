import { describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/supabase/client', () => ({ supabase: {} }));
import { applyArrangement } from './packageZip';
import type { ProgramStamp } from '@/lib/types/index';
import type { PreparationDocument } from './preparation';

const stamp = (id: string, w: number, h: number): ProgramStamp =>
  ({ id, designName: id, widthMm: w, heightMm: h, stampType: 'CLASICO', tipoPlanchuela: 25 }) as unknown as ProgramStamp;
const place = (selloId: string, columnId: string, topY: number, widthMm: number, heightMm: number, excluded = false) =>
  ({ instanceId: selloId, selloId, name: selloId, columnId, topY, widthMm, heightMm, centerX: 0, rotationDeg: 0, recipe: 'CLASICO',
    pinned: false, excluded, sourceUrl: '', sourceWidthMm: widthMm, sourceHeightMm: heightMm });

describe('ZIP del gadget anterior con lo armado en la mesa', () => {
  it('usa la medida y la planchuela de la mesa, en orden de columna y de arriba hacia abajo', () => {
    const doc = { columns: [{ id: 'p25', nominalMm: 25 }, { id: 'p19', nominalMm: 19 }],
      stamps: [place('b', 'p19', -40, 17.9, 17.9), place('a', 'p19', -9, 17.9, 30), place('c', 'p25', -9, 24, 24), place('x', 'p25', -60, 10, 10, true)] } as unknown as PreparationDocument;
    const out = applyArrangement([stamp('a', 20, 33), stamp('b', 20, 20), stamp('c', 24, 24), stamp('x', 10, 10), stamp('nuevo', 15, 15)], doc);
    expect(out.map((s) => s.id)).toEqual(['c', 'a', 'b', 'nuevo']);
    expect(out[2]).toMatchObject({ widthMm: 17.9, heightMm: 17.9, tipoPlanchuela: 19 });
  });
});
