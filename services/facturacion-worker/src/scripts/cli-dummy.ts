/** Prueba de conectividad con WSFEv1 (no usa certificado). */
import { feDummy } from '../arca/wsfe.js';
import { run } from './_cli.js';

run(async (cfg) => {
  const r = await feDummy(cfg);
  console.log(`\nAppServer: ${r.appServer} · DbServer: ${r.dbServer} · AuthServer: ${r.authServer}`);
  if ([r.appServer, r.dbServer, r.authServer].every((s) => s === 'OK')) console.log('✔ ARCA responde');
  else process.exitCode = 1;
});
