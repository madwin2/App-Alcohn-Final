/** Consulta un CUIT en el padrón de ARCA: npm run arca:padron -- --cuit 20111111112 */
import { consultarCuit } from '../arca/padron.js';
import { arg, run } from './_cli.js';

run(async (cfg) => {
  const cuit = arg('cuit');
  if (!cuit) throw new Error('Falta --cuit');
  console.log('');
  console.log(JSON.stringify(await consultarCuit(cfg, cuit), null, 2));
});
