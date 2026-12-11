import { describe, expect, it, vi } from 'vitest';
import { nextScheduledAt, parseAutoSyncHours, runAutoSync } from './auto-sync.js';
import type { SyncLabelsResult, SyncTrackingResult } from './types.js';

const labelsOk: SyncLabelsResult = {
  status: 'ok',
  message: '2 nuevas',
  httpStatus: 200,
  skipped: 0,
  downloaded: 2,
  assigned: 2,
  orphans: 0,
};
const trackingOk: SyncTrackingResult = {
  status: 'ok',
  message: '1 despachado',
  httpStatus: 200,
  checked: 3,
  updated: 1,
  dispatched: 1,
  pending: 2,
  notFound: 0,
};

describe('etiquetas + seguimientos automáticos', () => {
  it('horas: 8, 14 y 18 por defecto; off la apaga', () => {
    expect(parseAutoSyncHours(undefined)).toEqual([8, 14, 18]);
    expect(parseAutoSyncHours('  ')).toEqual([8, 14, 18]);
    expect(parseAutoSyncHours('off')).toEqual([]);
    expect(parseAutoSyncHours('18,9')).toEqual([9, 18]);
  });

  it('próxima corrida en hora Argentina', () => {
    // 12:30 UTC = 9:30 AR → próxima 14 h AR = 17:00 UTC
    expect(nextScheduledAt(new Date('2026-12-11T12:30:00Z'), [8, 14, 18])?.toISOString()).toBe(
      '2026-12-11T17:00:00.000Z',
    );
    // 22:00 UTC = 19 h AR → mañana 8 h AR = 11:00 UTC
    expect(nextScheduledAt(new Date('2026-12-11T22:00:00Z'), [8, 14, 18])?.toISOString()).toBe(
      '2026-12-12T11:00:00.000Z',
    );
    expect(nextScheduledAt(new Date(), [])).toBeNull();
  });

  it('corre etiquetas y después seguimientos', async () => {
    const order: string[] = [];
    const result = await runAutoSync({
      syncLabels: async () => (order.push('labels'), labelsOk),
      syncTracking: async () => (order.push('tracking'), trackingOk),
    });
    expect(order).toEqual(['labels', 'tracking']);
    expect(result).toEqual({ ok: true, message: 'Etiquetas: 2 nuevas · Seguimientos: 1 despachado' });
  });

  it('después genera los links que hagan falta', async () => {
    const result = await runAutoSync({
      syncLabels: async () => labelsOk,
      syncTracking: async () => trackingOk,
      generateLinks: async () => ({ status: 'ok', message: 'Links: 7 generados', httpStatus: 200, generated: 7, urls: [] }),
    });
    expect(result.message).toBe('Etiquetas: 2 nuevas · Seguimientos: 1 despachado · Links: 7 generados');
  });

  it('si etiquetas falla (túnel caído) no intenta seguimientos', async () => {
    const syncTracking = vi.fn(async () => trackingOk);
    const result = await runAutoSync({
      syncLabels: async () => {
        throw new Error('net::ERR_PROXY_CONNECTION_FAILED');
      },
      syncTracking,
    });
    expect(syncTracking).not.toHaveBeenCalled();
    expect(result.ok).toBe(false);
    expect(result.message).toContain('ERR_PROXY');
  });
});
