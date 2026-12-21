/** Pide (o reutiliza) el ticket de acceso de WSAA. --forzar pide uno nuevo aunque haya uno vigente. */
import { obtenerTicket } from '../arca/wsaa.js';
import { flag, run } from './_cli.js';

run(async (cfg) => {
  const ta = await obtenerTicket(cfg, 'wsfe', { forzar: flag('forzar') });
  console.log(`\n✔ Ticket WSAA para wsfe válido hasta ${ta.expiration} (generado ${ta.generation})`);
});
