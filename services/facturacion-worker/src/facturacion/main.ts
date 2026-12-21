/**
 * Servicio de facturación (pm2 en el VPS).
 *  - Tanda: una vez por día a TANDA_HORA (Argentina) arma las facturas propuestas. Agendada a la hora
 *    exacta (setTimeout), sin chequeos periódicos.
 *  - Emisión: escucha la tabla `facturas` (Realtime) y emite apenas Julián aprueba. Al arrancar, emite
 *    las que hayan quedado aprobadas mientras estaba apagado.
 *  Uso: npm run servicio      ·  una tanda ahora: npm run tanda
 */
import { banner, loadConfig } from '../config.js';
import { emitirAprobadas } from './emitir-aprobadas.js';
import { envioHabilitado, enviarPendientes } from './enviar-factura.js';
import { cargarServicio, log } from './servicio.js';
import { correrTanda } from './tanda.js';

const cfg = loadConfig();
const s = cargarServicio();

/** Milisegundos hasta la próxima TANDA_HORA en Argentina (UTC−3, sin horario de verano). */
function msHastaProximaTanda(hora: number, ahora = new Date()): number {
  const ar = new Date(ahora.getTime() - 3 * 3_600_000);
  const objetivo = new Date(Date.UTC(ar.getUTCFullYear(), ar.getUTCMonth(), ar.getUTCDate(), hora + 3, 0, 0));
  if (objetivo.getTime() <= ahora.getTime()) objetivo.setUTCDate(objetivo.getUTCDate() + 1);
  return objetivo.getTime() - ahora.getTime();
}

async function tanda() {
  try {
    const r = await correrTanda(s);
    log('tanda:', JSON.stringify(r));
  } catch (err) {
    log('tanda falló:', err instanceof Error ? err.message : err);
  }
  await reenviar();
}

async function reenviar() {
  try {
    const n = await enviarPendientes(s);
    if (n) log(`facturas reenviadas por WhatsApp: ${n}`);
  } catch (err) {
    log('reenvío por WhatsApp falló:', err instanceof Error ? err.message : err);
  }
}

async function emitirPendientes() {
  try {
    const n = await emitirAprobadas(s, cfg);
    if (n) log(`emitidas: ${n}`);
  } catch (err) {
    log('emisión falló:', err instanceof Error ? err.message : err);
  }
}

function agendarTanda() {
  const ms = msHastaProximaTanda(s.tandaHora);
  log(`próxima tanda en ${Math.round(ms / 60_000)} min`);
  setTimeout(async () => {
    await tanda();
    agendarTanda();
  }, ms);
}

if (process.argv.includes('--tanda')) {
  log(banner(cfg));
  await tanda();
  process.exit(0);
}

log(banner(cfg));
log(`envío por WhatsApp: ${envioHabilitado() ? 'activo' : 'apagado (ENVIAR_FACTURAS_WHATSAPP)'}`);
await emitirPendientes();
await reenviar();
agendarTanda();

// Emitir apenas se aprueba una factura.
s.app
  .channel('facturas-aprobadas')
  .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'facturas', filter: 'estado=eq.aprobada' }, () => {
    void emitirPendientes();
  })
  .subscribe((estado) => log('realtime:', estado));
