/**
 * Emite UN comprobante de prueba.
 *   Factura B a consumidor final:  npm run arca:emitir-prueba -- --total 1210 --confirmar
 *   Factura A a un CUIT:           npm run arca:emitir-prueba -- --tipo 1 --cuit 20XXXXXXXXX --condicion 1 --total 1210 --confirmar
 *   Nota de crédito B:             npm run arca:emitir-prueba -- --tipo 8 --asoc-tipo 6 --asoc-numero 1 --total 1210 --confirmar
 *
 * Sin --confirmar solo muestra lo que mandaría. En producción además exige ARCA_ALLOW_EMIT_PRODUCCION=true.
 */
import { requirePuntoVenta } from '../config.js';
import { emitir, type EmitirInput } from '../arca/emision.js';
import { buildDetalleXml, CBTE_TIPO, CONDICION_IVA_RECEPTOR, DOC_TIPO, hoyArgentina } from '../domain/comprobante.js';
import { esCuitValido } from '../domain/cuit.js';
import { urlQr } from '../domain/qr.js';
import { generarFacturaPdf } from '../pdf/factura-pdf.js';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { arg, flag, run } from './_cli.js';

run(async (cfg) => {
  const pv = requirePuntoVenta(cfg);
  const tipo = Number(arg('tipo') || CBTE_TIPO.FACTURA_B);
  const total = Number(arg('total') || 1210);
  const cuit = arg('cuit');
  if (cuit && !esCuitValido(cuit)) throw new Error(`CUIT inválido: ${cuit}`);
  const condicionDefault = cuit ? CONDICION_IVA_RECEPTOR.RESPONSABLE_INSCRIPTO : CONDICION_IVA_RECEPTOR.CONSUMIDOR_FINAL;
  const condicion = Number(arg('condicion') || condicionDefault);
  const asocTipo = arg('asoc-tipo');
  const fecha = hoyArgentina();

  const input: EmitirInput = {
    tipo,
    puntoVenta: pv,
    fecha,
    docTipo: cuit ? DOC_TIPO.CUIT : DOC_TIPO.CONSUMIDOR_FINAL,
    docNro: cuit || '0',
    condicionIvaReceptorId: condicion,
    lineas: [{ descripcion: 'Sello de bronce (prueba)', totalConIva: total }],
    asociado: asocTipo
      ? { tipo: Number(asocTipo), puntoVenta: pv, numero: Number(arg('asoc-numero')), cuit: cfg.cuit }
      : undefined,
  };

  const preview = buildDetalleXml({ ...input, numero: 1 });
  const imp = preview.importes;
  console.log(`\nComprobante tipo ${tipo} · PV ${pv} · ${fecha}`);
  console.log(`Receptor: DocTipo ${input.docTipo} ${input.docNro} · condición IVA ${condicion}`);
  console.log(`Neto ${imp.impNeto.toFixed(2)} + IVA ${imp.impIva.toFixed(2)} = ${imp.impTotal.toFixed(2)}`);

  if (!flag('confirmar')) {
    console.log('\n(sin --confirmar: no se envió nada)');
    return;
  }
  const r = await emitir(cfg, input);
  if (r.estado === 'emitida') {
    console.log(`\n✔ Emitida N° ${r.numero}${r.recuperada ? ' (recuperada tras corte)' : ''} · CAE ${r.cae} · vence ${r.caeVencimiento}`);
    for (const o of r.observaciones) console.log(`  obs [${o.code}] ${o.msg}`);
    const qr = urlQr({
      fecha,
      cuit: cfg.cuit,
      puntoVenta: pv,
      tipoComprobante: tipo,
      numero: r.numero,
      importe: imp.impTotal,
      docTipoReceptor: input.docTipo,
      docNroReceptor: input.docNro,
      cae: r.cae,
    });
    console.log(`QR: ${qr}`);
    const pdf = await generarFacturaPdf({
      ambiente: cfg.env,
      emisor: cfg.emisor,
      tipo,
      puntoVenta: pv,
      numero: r.numero,
      fecha,
      receptor: { nombre: arg('nombre') || (cuit ? 'Cliente de prueba S.A.' : 'Consumidor final'), docTipo: input.docTipo, docNumero: input.docNro, condicionIvaId: condicion },
      condicionVenta: 'Transferencia bancaria',
      items: input.lineas,
      importes: imp,
      cae: r.cae,
      caeVencimiento: r.caeVencimiento,
      qrUrl: qr,
      asociado: input.asociado,
    });
    await mkdir(cfg.artifactsDir, { recursive: true });
    const out = path.join(cfg.artifactsDir, `${cfg.env}-cbte${tipo}-${pv}-${r.numero}.pdf`);
    await writeFile(out, pdf);
    console.log(`PDF: ${out}`);
  } else if (r.estado === 'rechazada') {
    console.log(`\n✖ Rechazada (el N° ${r.numero} queda libre)`);
    for (const e of [...r.errores, ...r.observaciones]) console.log(`  [${e.code}] ${e.msg}`);
    process.exitCode = 1;
  } else {
    console.log(`\n⚠ ${r.estado}: ${r.motivo}`);
    process.exitCode = 1;
  }
});
