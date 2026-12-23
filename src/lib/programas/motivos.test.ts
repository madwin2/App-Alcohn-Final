import { describe, expect, it } from 'vitest';
import { groupRehacer, motivoCompleto } from './motivos';

describe('motivos', () => {
  it('exige motivo, y contar qué pasó si es Otro', () => {
    expect(motivoCompleto(undefined)).toBe(false);
    expect(motivoCompleto({ motivo: '', descripcion: 'algo' })).toBe(false);
    expect(motivoCompleto({ motivo: 'FALTA_MATERIAL', descripcion: '' })).toBe(true);
    expect(motivoCompleto({ motivo: 'OTRO', descripcion: '  ' })).toBe(false);
    expect(motivoCompleto({ motivo: 'OTRO', descripcion: 'se cortó la luz' })).toBe(true);
  });

  it('agrupa solo los Rehacer con motivo, por motivo y detalle', () => {
    expect(groupRehacer([
      { stampId: 'a', state: 'REHACER', motivo: 'ERROR_EN_EL_VECTOR' },
      { stampId: 'b', state: 'REHACER', motivo: 'ERROR_EN_EL_VECTOR', descripcion: ' ' },
      { stampId: 'c', state: 'REHACER', motivo: 'OTRO', descripcion: 'fresa rota' },
      { stampId: 'd', state: 'RETOCAR', motivo: 'OTRO', descripcion: 'fresa rota' },
      { stampId: 'e', state: 'HECHO' },
    ])).toEqual([
      { motivo: 'ERROR_EN_EL_VECTOR', descripcion: '', selloIds: ['a', 'b'] },
      { motivo: 'OTRO', descripcion: 'fresa rota', selloIds: ['c'] },
    ]);
  });
});
