/** Muestra puntos de venta habilitados para web services, tipos de comprobante y condiciones de IVA. */
import { condicionesIvaReceptor, puntosDeVenta, tiposComprobante } from '../arca/wsfe.js';
import { run } from './_cli.js';

run(async (cfg) => {
  const pvs = await puntosDeVenta(cfg);
  console.log('\nPuntos de venta (Web Services):');
  if (pvs.length === 0) console.log('  (ninguno — hay que crear uno tipo "Factura Electrónica - Web Services")');
  for (const p of pvs) {
    const baja = p.fechaBaja && p.fechaBaja !== 'NULL' ? `  baja ${p.fechaBaja}` : '';
    console.log(`  ${p.numero}  ${p.emisionTipo}${p.bloqueado === 'S' ? '  BLOQUEADO' : ''}${baja}`);
  }

  const tipos = await tiposComprobante(cfg);
  console.log('\nTipos de comprobante (A/B):');
  for (const t of tipos.filter((t) => [1, 2, 3, 6, 7, 8].includes(t.id))) console.log(`  ${t.id}  ${t.desc}`);

  for (const clase of ['A', 'B'] as const) {
    const cond = await condicionesIvaReceptor(cfg, clase);
    console.log(`\nCondición IVA del receptor válida para clase ${clase}:`);
    for (const c of cond) console.log(`  ${c.id}  ${c.desc}`);
  }
});
