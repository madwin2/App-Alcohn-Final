/** Último número autorizado: npm run arca:ultimo -- --tipo 6 */
import { requirePuntoVenta } from '../config.js';
import { ultimoAutorizado } from '../arca/wsfe.js';
import { arg, run } from './_cli.js';

run(async (cfg) => {
  const pv = requirePuntoVenta(cfg);
  const t = arg('tipo');
  const tipos = t ? [Number(t)] : [1, 3, 6, 8];
  console.log('');
  for (const tipo of tipos) console.log(`  PV ${pv} · tipo ${tipo}: último ${await ultimoAutorizado(cfg, pv, tipo)}`);
});
