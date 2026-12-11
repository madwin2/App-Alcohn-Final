import { describe, expect, it } from 'vitest';
import { describeAndreaniAutoSync } from './andreaniWorkerJob';

describe('describeAndreaniAutoSync', () => {
  const now = new Date('2026-12-11T13:00:00Z'); // 10:00 AR
  const base = { hours: [8, 14, 18], nextAt: '2026-12-11T17:00:00Z', retryAt: null, running: false, last: null };

  it('apagado o sin worker: no muestra nada', () => {
    expect(describeAndreaniAutoSync(null, now)).toBeNull();
    expect(describeAndreaniAutoSync({ ...base, hours: [] }, now)).toBeNull();
  });

  it('muestra horario, próxima y última corrida', () => {
    expect(
      describeAndreaniAutoSync({ ...base, last: { at: '2026-12-11T11:02:00Z', ok: true, message: 'x' } }, now),
    ).toBe('Automático 8, 14 y 18 h · próxima 14:00 · última 08:02 ✓');
  });

  it('reintento y corrida de ayer', () => {
    expect(
      describeAndreaniAutoSync(
        { ...base, retryAt: '2026-12-11T11:22:00Z', last: { at: '2026-12-10T21:01:00Z', ok: false, message: 'x' } },
        now,
      ),
    ).toBe('Automático 8, 14 y 18 h · reintenta 08:22 · última 10/12 18:01 ✗');
  });
});
