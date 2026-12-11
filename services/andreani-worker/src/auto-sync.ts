/**
 * Corrida automática de "Traer etiquetas" + "Actualizar seguimientos" + links para los pedidos
 * en máquina (hora Argentina).
 *
 * `ANDREANI_AUTO_SYNC_HOURS`: horas separadas por coma. Sin configurar = 8, 14 y 18 h
 * (pedido del equipo, 2026-12-11, con el túnel de oficina como servicio siempre activo).
 * `off` = apagada. Si una corrida falla (p. ej. túnel caído) se reintenta una vez a los
 * `RETRY_DELAY_MS`. Los jobs van a la misma cola serial que los botones del panel.
 */
import { parseScheduleHours, scheduleSlot } from './check-links-schedule.js';
import type { GenerateResult, SyncLabelsResult, SyncTrackingResult } from './types.js';

export const DEFAULT_AUTO_SYNC_HOURS = [8, 14, 18];
const RETRY_DELAY_MS = 20 * 60_000;
const HOUR_MS = 3_600_000;

export function parseAutoSyncHours(raw: string | undefined): number[] {
  if (raw === undefined || !raw.trim()) return [...DEFAULT_AUTO_SYNC_HOURS];
  return parseScheduleHours(raw);
}

/** Próxima hora en punto (estrictamente después de `now`) que cae en `hours` (hora AR). */
export function nextScheduledAt(now: Date, hours: number[]): Date | null {
  if (!hours.length) return null;
  const startOfHour = Math.floor(now.getTime() / HOUR_MS) * HOUR_MS;
  for (let k = 1; k <= 48; k++) {
    const t = new Date(startOfHour + k * HOUR_MS);
    if (scheduleSlot(t, hours)) return t;
  }
  return null;
}

export type AutoSyncSnapshot = {
  hours: number[];
  nextAt: string | null;
  retryAt: string | null;
  running: boolean;
  last: { at: string; ok: boolean; message: string } | null;
};

export type AutoSyncDeps = {
  syncLabels: () => Promise<SyncLabelsResult>;
  syncTracking: () => Promise<SyncTrackingResult>;
  /** Links para los pedidos en máquina / sin foto (opcional). */
  generateLinks?: () => Promise<GenerateResult>;
};

const state: {
  hours: number[];
  running: boolean;
  retryAt: number | null;
  last: AutoSyncSnapshot['last'];
} = { hours: [], running: false, retryAt: null, last: null };

export function getAutoSyncSnapshot(now = new Date()): AutoSyncSnapshot {
  const next = nextScheduledAt(now, state.hours);
  return {
    hours: state.hours,
    nextAt: next ? next.toISOString() : null,
    retryAt: state.retryAt ? new Date(state.retryAt).toISOString() : null,
    running: state.running,
    last: state.last,
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Corre etiquetas y después seguimientos. Devuelve si las dos terminaron bien. */
export async function runAutoSync(deps: AutoSyncDeps): Promise<{ ok: boolean; message: string }> {
  const parts: string[] = [];
  let ok = true;

  try {
    const labels = await deps.syncLabels();
    parts.push(`Etiquetas: ${labels.message}`);
    if (labels.status !== 'ok') ok = false;
  } catch (error) {
    ok = false;
    parts.push(`Etiquetas: ${errorMessage(error)}`);
  }

  // Si el portal no respondió para etiquetas, seguimientos va a fallar igual: no insistir.
  if (ok) {
    try {
      const tracking = await deps.syncTracking();
      parts.push(`Seguimientos: ${tracking.message}`);
      if (tracking.status !== 'ok') ok = false;
    } catch (error) {
      ok = false;
      parts.push(`Seguimientos: ${errorMessage(error)}`);
    }
  }

  // Links al final: es lo que más tarda y no depende de lo anterior más que del túnel.
  if (ok && deps.generateLinks) {
    try {
      const links = await deps.generateLinks();
      parts.push(links.message);
      if (links.status !== 'ok') ok = false;
    } catch (error) {
      ok = false;
      parts.push(`Links: ${errorMessage(error)}`);
    }
  }

  return { ok, message: parts.join(' · ') };
}

export function startAutoSyncSchedule(hours: number[], deps: AutoSyncDeps): void {
  state.hours = hours;
  if (!hours.length) {
    console.log('[andreani-worker] etiquetas + seguimientos automáticos: apagado');
    return;
  }

  let lastSlot: string | null = null;
  let retryTimer: NodeJS.Timeout | null = null;

  const execute = async (label: string, isRetry: boolean) => {
    if (state.running) return;
    state.running = true;
    console.log(`[andreani-worker] automático ${label}: traer etiquetas + actualizar seguimientos + links`);
    try {
      const result = await runAutoSync(deps);
      state.last = { at: new Date().toISOString(), ok: result.ok, message: result.message };
      console.log(`[andreani-worker] automático ${label} ${result.ok ? 'OK' : 'con error'}: ${result.message}`);
      if (!result.ok && !isRetry) {
        state.retryAt = Date.now() + RETRY_DELAY_MS;
        retryTimer = setTimeout(() => {
          retryTimer = null;
          state.retryAt = null;
          void execute(`${label} (reintento)`, true);
        }, RETRY_DELAY_MS);
        retryTimer.unref();
      }
    } finally {
      state.running = false;
    }
  };

  const tick = () => {
    const slot = scheduleSlot(new Date(), hours);
    if (!slot || slot === lastSlot) return;
    lastSlot = slot;
    // Una corrida nueva reemplaza al reintento pendiente de la anterior.
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
      state.retryAt = null;
    }
    void execute(`${slot} AR`, false);
  };

  setInterval(tick, 60_000).unref();
  console.log(
    `[andreani-worker] etiquetas + seguimientos automáticos: ${hours.map((h) => `${h} h`).join(', ')} (AR)`,
  );
}

/** Horas para revisar solo los links (DB; entra al portal únicamente si faltan). Default 9 a 19 h. */
export const DEFAULT_LINKS_HOURS = [9, 10, 11, 12, 13, 15, 16, 17, 19];

export function parseLinksHours(raw: string | undefined, autoSyncHours: number[]): number[] {
  const base = raw === undefined || !raw.trim() ? DEFAULT_LINKS_HOURS : parseScheduleHours(raw);
  return base.filter((h) => !autoSyncHours.includes(h));
}

/** Entre corridas completas: si entraron sellos a máquina, generar los links que falten. */
export function startLinksSchedule(hours: number[], run: () => Promise<GenerateResult>): void {
  if (!hours.length) return;
  let lastSlot: string | null = null;
  setInterval(() => {
    const slot = scheduleSlot(new Date(), hours);
    if (!slot || slot === lastSlot || state.running) return;
    lastSlot = slot;
    void run()
      .then((r) => console.log(`[andreani-worker] links ${slot} AR: ${r.message}`))
      .catch((error) => console.error(`[andreani-worker] links ${slot} AR error:`, errorMessage(error)));
  }, 60_000).unref();
  console.log(`[andreani-worker] links por demanda además a: ${hours.map((h) => `${h} h`).join(', ')} (AR)`);
}
