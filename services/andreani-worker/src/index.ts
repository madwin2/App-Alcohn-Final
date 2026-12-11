import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { z } from 'zod';
import { envFileExists, loadConfig } from './config.js';
import {
  enqueueCheckLinksJob,
  enqueueGenerateJob,
  enqueueLinksForDemandJob,
  enqueueRefillJob,
  enqueueSyncLabelsJob,
  enqueueSyncTrackingJob,
} from './job-queue.js';
import { parseScheduleHours, startCheckLinksSchedule } from './check-links-schedule.js';
import {
  getAutoSyncSnapshot,
  parseAutoSyncHours,
  parseLinksHours,
  startAutoSyncSchedule,
  startLinksSchedule,
} from './auto-sync.js';
import { shutdownWorker } from './generate-service.js';
import { getWorkerJobSnapshot } from './job-status.js';
import { countDisponibles } from './supabase.js';

const generateBodySchema = z.object({
  count: z.number().int().min(1).max(50).default(1),
});

const refillBodySchema = z.object({
  min: z.number().int().min(1).max(100).optional(),
});

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('JSON inválido'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function isAuthorized(req: IncomingMessage, apiKey: string): boolean {
  if (!apiKey) return false;
  const header = req.headers.authorization || '';
  if (header === `Bearer ${apiKey}`) return true;
  const alt = req.headers['x-api-key'];
  return typeof alt === 'string' && alt === apiKey;
}

async function handleGenerate(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const config = loadConfig();
  if (!isAuthorized(req, config.apiKey)) {
    sendJson(res, 401, { status: 'system_error', message: 'No autorizado', generated: 0, urls: [] });
    return;
  }

  let count = 1;
  try {
    const body = await readJsonBody(req);
    count = generateBodySchema.parse(body).count;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Request inválido';
    sendJson(res, 400, { status: 'data_error', message, generated: 0, urls: [] });
    return;
  }

  // Responder ya: 10 links tardan varios minutos y Vercel/UI cortan el HTTP.
  // El job sigue en cola; cada link se inserta apenas se genera.
  void enqueueGenerateJob(count)
    .then((result) => {
      console.log(
        `[andreani-worker] generate background fin: status=${result.status} generated=${result.generated}`,
      );
    })
    .catch((error) => {
      console.error(
        '[andreani-worker] generate background error:',
        error instanceof Error ? error.message : error,
      );
    });

  sendJson(res, 202, {
    status: 'accepted',
    message: `Generando ${count} link(s) en background. Refrescá el pool en 2–4 minutos.`,
    httpStatus: 202,
    generated: 0,
    urls: [],
    details: { requested: count, async: true },
  });
}

async function handleRefill(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const config = loadConfig();
  if (!isAuthorized(req, config.apiKey)) {
    sendJson(res, 401, { status: 'system_error', message: 'No autorizado', generated: 0, urls: [] });
    return;
  }

  let min: number | undefined;
  try {
    const body = await readJsonBody(req);
    min = refillBodySchema.parse(body).min;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Request inválido';
    sendJson(res, 400, { status: 'data_error', message, generated: 0, urls: [] });
    return;
  }

  const result = await enqueueRefillJob(min);
  sendJson(res, result.httpStatus, result);
}

async function handleSyncLabels(_req: IncomingMessage, res: ServerResponse): Promise<void> {
  const config = loadConfig();
  if (!isAuthorized(_req, config.apiKey)) {
    sendJson(res, 401, {
      status: 'system_error',
      message: 'No autorizado',
      skipped: 0,
      downloaded: 0,
      assigned: 0,
      orphans: 0,
    });
    return;
  }

  // Misma razón que /generate: Vercel corta a ~60s y el sync puede tardar varios minutos
  // (cola + scrape + impresión Zebra). Respondemos ya; el job sigue en background.
  void enqueueSyncLabelsJob()
    .then((result) => {
      console.log(
        `[andreani-worker] sync-labels background fin: status=${result.status} downloaded=${result.downloaded} assigned=${result.assigned}`,
      );
    })
    .catch((error) => {
      console.error(
        '[andreani-worker] sync-labels background error:',
        error instanceof Error ? error.message : error,
      );
    });

  sendJson(res, 202, {
    status: 'accepted',
    message:
      'Traiendo etiquetas en background (puede tardar varios minutos). Refrescá el panel en un rato.',
    httpStatus: 202,
    skipped: 0,
    downloaded: 0,
    assigned: 0,
    orphans: 0,
    details: { async: true },
  });
}

async function handleSyncTracking(_req: IncomingMessage, res: ServerResponse): Promise<void> {
  const config = loadConfig();
  if (!isAuthorized(_req, config.apiKey)) {
    sendJson(res, 401, {
      status: 'system_error',
      message: 'No autorizado',
      checked: 0,
      updated: 0,
      dispatched: 0,
      pending: 0,
      notFound: 0,
    });
    return;
  }

  void enqueueSyncTrackingJob()
    .then((result) => {
      console.log(
        `[andreani-worker] sync-tracking fin: checked=${result.checked} dispatched=${result.dispatched}`,
      );
    })
    .catch((error) => {
      console.error(
        '[andreani-worker] sync-tracking error:',
        error instanceof Error ? error.message : error,
      );
    });

  sendJson(res, 202, {
    status: 'accepted',
    message:
      'Actualizando seguimientos en background. Refrescá el panel en un rato.',
    httpStatus: 202,
    checked: 0,
    updated: 0,
    dispatched: 0,
    pending: 0,
    notFound: 0,
    details: { async: true },
  });
}

async function handleCheckLinks(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const config = loadConfig();
  if (!isAuthorized(req, config.apiKey)) {
    sendJson(res, 401, { status: 'system_error', message: 'No autorizado' });
    return;
  }

  void enqueueCheckLinksJob('manual')
    .then((result) => {
      console.log(`[andreani-worker] check-links fin: ${result.message}`);
    })
    .catch((error) => {
      console.error(
        '[andreani-worker] check-links error:',
        error instanceof Error ? error.message : error,
      );
    });

  sendJson(res, 202, {
    status: 'accepted',
    message: 'Revisando links de clientes en background.',
    httpStatus: 202,
    details: { async: true },
  });
}

export function startServer(): void {
  const config = loadConfig();

  const server = createServer(async (req, res) => {
    try {
      const pathname = (req.url || '/').split('?')[0].replace(/\/$/, '') || '/';

      if (req.method === 'GET' && pathname === '/health') {
        let poolDisponibles: number | null = null;
        try {
          if (config.supabaseUrl && config.supabaseServiceRoleKey) {
            poolDisponibles = await countDisponibles();
          }
        } catch {
          poolDisponibles = null;
        }
        sendJson(res, 200, {
          ok: true,
          service: 'andreani-worker',
          envLoaded: envFileExists(),
          hasCredentials: Boolean(config.andreani.user && config.andreani.password),
          hasSupabase: Boolean(config.supabaseUrl && config.supabaseServiceRoleKey),
          poolDisponibles,
          job: getWorkerJobSnapshot(),
          autoSync: getAutoSyncSnapshot(),
        });
        return;
      }

      if (req.method === 'GET' && pathname === '/jobs') {
        if (!isAuthorized(req, config.apiKey)) {
          sendJson(res, 401, { status: 'system_error', message: 'No autorizado' });
          return;
        }
        sendJson(res, 200, { ok: true, job: getWorkerJobSnapshot(), autoSync: getAutoSyncSnapshot() });
        return;
      }

      if (req.method === 'POST' && pathname === '/generate') {
        await handleGenerate(req, res);
        return;
      }

      if (req.method === 'POST' && pathname === '/refill') {
        await handleRefill(req, res);
        return;
      }

      if (req.method === 'POST' && pathname === '/sync-labels') {
        await handleSyncLabels(req, res);
        return;
      }

      if (req.method === 'POST' && pathname === '/sync-tracking') {
        await handleSyncTracking(req, res);
        return;
      }

      if (req.method === 'POST' && pathname === '/check-links') {
        await handleCheckLinks(req, res);
        return;
      }

      sendJson(res, 404, { status: 'system_error', message: 'Ruta no encontrada' });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      sendJson(res, 500, { status: 'system_error', message, generated: 0, urls: [] });
    }
  });

  server.requestTimeout = 0;
  server.timeout = 0;
  server.listen(config.port, () => {
    console.log(`[andreani-worker] escuchando en http://0.0.0.0:${config.port}`);
    console.log(
      '[andreani-worker] GET /health | GET /jobs | POST /generate | POST /refill | POST /sync-labels | POST /sync-tracking | POST /check-links',
    );
    if (!envFileExists()) {
      console.warn('[andreani-worker] No hay .env — copiá .env.example → .env');
    }
  });

  const shutdown = async () => {
    console.log('[andreani-worker] cerrando...');
    await shutdownWorker();
    server.close(() => process.exit(0));
  };

  const autoSyncHours = parseAutoSyncHours(process.env.ANDREANI_AUTO_SYNC_HOURS);
  startAutoSyncSchedule(autoSyncHours, {
    syncLabels: () => enqueueSyncLabelsJob(),
    syncTracking: () => enqueueSyncTrackingJob(),
    generateLinks: () => enqueueLinksForDemandJob(),
  });
  if (autoSyncHours.length) {
    startLinksSchedule(parseLinksHours(process.env.ANDREANI_LINKS_HOURS, autoSyncHours), () =>
      enqueueLinksForDemandJob(),
    );
  }

  // "Traer etiquetas" ya revisa los links: a esas horas no hace falta la revisión suelta.
  startCheckLinksSchedule(
    parseScheduleHours(process.env.ANDREANI_CHECK_LINKS_HOURS).filter((h) => !autoSyncHours.includes(h)),
    () => enqueueCheckLinksJob('programada'),
  );

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer();
