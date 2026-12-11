export type AndreaniWorkerJob = {
  phase: 'idle' | 'queued' | 'running' | 'done' | 'error';
  kind: 'generate' | 'refill' | 'sync-labels' | 'sync-tracking' | 'check-links' | null;
  detail: string;
  queueDepth: number;
  startedAt: string | null;
  finishedAt: string | null;
  lastMessage: string | null;
  lastOk: boolean | null;
  updatedAt: string;
};

/** Corrida automática de "Traer etiquetas" + "Actualizar seguimientos" (worker, hora AR). */
export type AndreaniAutoSync = {
  hours: number[];
  nextAt: string | null;
  retryAt: string | null;
  running: boolean;
  last: { at: string; ok: boolean; message: string } | null;
};

export async function fetchAndreaniWorkerStatus(): Promise<{
  job: AndreaniWorkerJob | null;
  autoSync: AndreaniAutoSync | null;
}> {
  try {
    const res = await fetch('/api/andreani-job-status');
    if (!res.ok) return { job: null, autoSync: null };
    const json = (await res.json().catch(() => null)) as {
      job?: AndreaniWorkerJob;
      autoSync?: AndreaniAutoSync;
    } | null;
    return { job: json?.job ?? null, autoSync: json?.autoSync ?? null };
  } catch {
    return { job: null, autoSync: null };
  }
}

export async function fetchAndreaniWorkerJob(): Promise<AndreaniWorkerJob | null> {
  return (await fetchAndreaniWorkerStatus()).job;
}

function horaAr(iso: string): string {
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}

function diaAr(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(iso));
}

/** "Automático 8, 14 y 18 h · próxima 14:00 · última 08:02 ✓" (null si está apagado). */
export function describeAndreaniAutoSync(auto: AndreaniAutoSync | null, now = new Date()): string | null {
  if (!auto || !auto.hours.length) return null;
  const hs = auto.hours.map(String);
  const horas = hs.length > 1 ? `${hs.slice(0, -1).join(', ')} y ${hs[hs.length - 1]} h` : `${hs[0]} h`;
  const parts = [`Automático ${horas}`];
  if (auto.running) parts.push('corriendo ahora');
  else if (auto.retryAt) parts.push(`reintenta ${horaAr(auto.retryAt)}`);
  else if (auto.nextAt) {
    const hoy = diaAr(now.toISOString()) === diaAr(auto.nextAt);
    parts.push(`próxima ${hoy ? '' : 'mañana '}${horaAr(auto.nextAt)}`);
  }
  if (auto.last) {
    const hoy = diaAr(now.toISOString()) === diaAr(auto.last.at);
    parts.push(`última ${hoy ? '' : `${diaAr(auto.last.at).slice(8, 10)}/${diaAr(auto.last.at).slice(5, 7)} `}${horaAr(auto.last.at)} ${auto.last.ok ? '✓' : '✗'}`);
  }
  return parts.join(' · ');
}

export function isAndreaniJobActive(job: AndreaniWorkerJob | null | undefined): boolean {
  return Boolean(job && (job.phase === 'queued' || job.phase === 'running' || job.queueDepth > 0));
}

export function andreaniJobKindLabel(kind: AndreaniWorkerJob['kind']): string {
  switch (kind) {
    case 'generate':
      return 'Generar links';
    case 'refill':
      return 'Refill pool';
    case 'sync-labels':
      return 'Traer etiquetas';
    case 'sync-tracking':
      return 'Actualizar seguimientos';
    case 'check-links':
      return 'Revisar links de clientes';
    default:
      return 'Worker';
  }
}

/** Espera a que el job deje de estar activo. Devuelve el snapshot final. */
export async function waitAndreaniWorkerJob(opts?: {
  pollMs?: number;
  maxMs?: number;
  onUpdate?: (job: AndreaniWorkerJob) => void;
}): Promise<AndreaniWorkerJob | null> {
  const pollMs = opts?.pollMs ?? 4_000;
  const maxMs = opts?.maxMs ?? 12 * 60_000;
  const started = Date.now();
  let last: AndreaniWorkerJob | null = null;
  let sawActive = false;

  while (Date.now() - started < maxMs) {
    last = await fetchAndreaniWorkerJob();
    if (last) opts?.onUpdate?.(last);

    if (isAndreaniJobActive(last)) {
      sawActive = true;
    } else if (sawActive) {
      // Pasó por queued/running y ahora terminó.
      return last;
    } else if (Date.now() - started > 20_000) {
      // Nunca vio actividad: probablemente el 202 no encoló o el status no está desplegado.
      return last;
    }

    await new Promise((r) => setTimeout(r, pollMs));
  }
  return last;
}
