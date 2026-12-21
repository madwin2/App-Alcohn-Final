/** Consulta un comprobante emitido: npm run arca:consultar -- --tipo 6 --numero 1 */
import { requirePuntoVenta } from '../config.js';
import { consultarComprobante } from '../arca/wsfe.js';
import { arg, run } from './_cli.js';

run(async (cfg) => {
  const pv = requirePuntoVenta(cfg);
  const tipo = Number(arg('tipo'));
  const numero = Number(arg('numero'));
  if (!tipo || !numero) throw new Error('Uso: --tipo <n> --numero <n>');
  const c = await consultarComprobante(cfg, pv, tipo, numero);
  console.log(c ? `\n${JSON.stringify(c, null, 2)}` : '\nNo existe ese comprobante en ARCA.');
});
