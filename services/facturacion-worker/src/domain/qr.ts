/**
 * URL del código QR obligatorio en los comprobantes electrónicos (RG 4892).
 * Especificación: https://www.afip.gob.ar/fe/qr/especificaciones.asp
 * El PDF tiene que mostrar un QR con esta URL.
 */
export type DatosQr = {
  fecha: string; // yyyy-mm-dd
  cuit: string;
  puntoVenta: number;
  tipoComprobante: number;
  numero: number;
  importe: number;
  docTipoReceptor: number;
  docNroReceptor: string;
  cae: string;
};

export function urlQr(d: DatosQr): string {
  const payload: Record<string, unknown> = {
    ver: 1,
    fecha: d.fecha,
    cuit: Number(d.cuit),
    ptoVta: d.puntoVenta,
    tipoCmp: d.tipoComprobante,
    nroCmp: d.numero,
    importe: Number(d.importe.toFixed(2)),
    moneda: 'PES',
    ctz: 1,
    tipoCodAut: 'E',
    codAut: Number(d.cae),
  };
  // Receptor: se omite cuando es consumidor final sin identificar (DocTipo 99)
  if (d.docTipoReceptor !== 99) {
    payload.tipoDocRec = d.docTipoReceptor;
    payload.nroDocRec = Number(d.docNroReceptor);
  }
  const b64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
  return `https://www.afip.gob.ar/fe/qr/?p=${b64}`;
}
