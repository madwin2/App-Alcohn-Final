/**
 * Genera PDFs de muestra (Factura B, Factura A y Nota de crédito B) con datos inventados
 * para revisar el diseño. No llama a ARCA. Salen en artifacts/muestra-*.pdf
 *
 *   npm run pdf:muestra
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { calcularImportes, hoyArgentina, type Linea } from '../domain/comprobante.js';
import { urlQr } from '../domain/qr.js';
import { generarFacturaPdf, type FacturaPdf } from '../pdf/factura-pdf.js';
import { run } from './_cli.js';

run(async (cfg) => {
  const fecha = hoyArgentina();
  const items: Linea[] = [
    { descripcion: 'Sello de bronce personalizado 5 x 3 cm — logo "Marroquinería Ejemplo"', totalConIva: 52000 },
    { descripcion: 'Mango de madera torneado', totalConIva: 9000, cantidad: 1 },
    { descripcion: 'Abecedario premium de bronce 6 mm (set completo)', totalConIva: 78000 },
    { descripcion: 'Envío por Correo Argentino a sucursal', totalConIva: 8500 },
  ];
  const caeFalso = '86481118330252';

  const base = (tipo: number, numero: number, receptor: FacturaPdf['receptor'], lineas: Linea[], asociado?: FacturaPdf['asociado']): FacturaPdf => {
    const importes = calcularImportes(lineas);
    return {
      ambiente: 'homologacion', // siempre con marca de agua: es una muestra
      emisor: cfg.emisor,
      tipo,
      puntoVenta: 3,
      numero,
      fecha,
      receptor,
      condicionVenta: 'Transferencia bancaria',
      items: lineas,
      importes,
      cae: caeFalso,
      caeVencimiento: fecha,
      asociado,
      qrUrl: urlQr({
        fecha,
        cuit: cfg.cuit,
        puntoVenta: 3,
        tipoComprobante: tipo,
        numero,
        importe: importes.impTotal,
        docTipoReceptor: receptor.docTipo,
        docNroReceptor: receptor.docNumero,
        cae: caeFalso,
      }),
    };
  };

  const muestras: [string, FacturaPdf][] = [
    ['factura-b', base(6, 1842, { nombre: 'María Fernández', docTipo: 99, docNumero: '0', condicionIvaId: 5 }, items)],
    [
      'factura-a',
      base(1, 127, { nombre: 'Cueros del Sur S.R.L.', docTipo: 80, docNumero: '30500010912', condicionIvaId: 1, domicilio: 'Av. Independencia 2150, Mar del Plata, Buenos Aires' }, items),
    ],
    ['nota-credito-b', base(8, 15, { nombre: 'María Fernández', docTipo: 99, docNumero: '0', condicionIvaId: 5 }, [{ descripcion: 'Anulación total de la factura', totalConIva: 147500 }], { tipo: 6, puntoVenta: 3, numero: 1842 })],
  ];

  await mkdir(cfg.artifactsDir, { recursive: true });
  console.log('');
  for (const [nombre, f] of muestras) {
    const out = path.join(cfg.artifactsDir, `muestra-${nombre}.pdf`);
    await writeFile(out, await generarFacturaPdf(f));
    console.log(`✔ ${out}`);
  }
});
