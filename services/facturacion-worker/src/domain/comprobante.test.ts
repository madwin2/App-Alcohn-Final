import { describe, expect, it } from 'vitest';
import { buildDetalleXml, calcularImportes, CBTE_TIPO, DOC_TIPO, hoyArgentina, type ComprobanteInput } from './comprobante.js';
import { esCuitValido } from './cuit.js';
import { urlQr } from './qr.js';

const base: ComprobanteInput = {
  tipo: CBTE_TIPO.FACTURA_B,
  puntoVenta: 3,
  numero: 15,
  fecha: '2026-12-01',
  docTipo: DOC_TIPO.CONSUMIDOR_FINAL,
  docNro: '0',
  condicionIvaReceptorId: 5,
  lineas: [{ descripcion: 'Sello', totalConIva: 1210 }],
};

describe('calcularImportes', () => {
  it('separa neto e IVA 21 % de un precio final', () => {
    expect(calcularImportes([{ descripcion: 'x', totalConIva: 1210 }])).toEqual({
      impNeto: 1000,
      impIva: 210,
      impTotal: 1210,
      alicuotas: [{ Id: 5, BaseImp: 1000, Importe: 210 }],
    });
  });

  it('neto + IVA siempre da el total exacto aunque no divida justo', () => {
    for (const total of [30000, 50000, 34500, 99999.99, 1, 0.07, 123456.78]) {
      const r = calcularImportes([{ descripcion: 'x', totalConIva: total }]);
      expect(r.impTotal).toBe(total);
      expect(Math.round((r.impNeto + r.impIva) * 100)).toBe(Math.round(total * 100));
    }
  });

  it('agrupa varias líneas por alícuota', () => {
    const r = calcularImportes([
      { descripcion: 'sello', totalConIva: 30000 },
      { descripcion: 'envío', totalConIva: 8000 },
      { descripcion: 'libro', totalConIva: 1105, alicuotaId: 4 },
    ]);
    expect(r.alicuotas.map((a) => a.Id)).toEqual([4, 5]);
    expect(r.impTotal).toBe(39105);
  });

  it('rechaza importes no positivos y alícuotas desconocidas', () => {
    expect(() => calcularImportes([{ descripcion: 'x', totalConIva: 0 }])).toThrow();
    expect(() => calcularImportes([{ descripcion: 'x', totalConIva: 10, alicuotaId: 99 }])).toThrow(/Alícuota/);
    expect(() => calcularImportes([])).toThrow();
  });
});

describe('buildDetalleXml', () => {
  it('respeta el orden del WSDL y formatea importes con 2 decimales', () => {
    const { xml } = buildDetalleXml(base);
    const orden = ['Concepto', 'DocTipo', 'DocNro', 'CbteDesde', 'CbteHasta', 'CbteFch', 'ImpTotal', 'ImpTotConc', 'ImpNeto', 'ImpOpEx', 'ImpTrib', 'ImpIVA', 'MonId', 'MonCotiz', 'CondicionIVAReceptorId', 'Iva'];
    const pos = orden.map((tag) => xml.indexOf(`<ar:${tag}>`));
    expect(pos.every((p) => p >= 0)).toBe(true);
    expect([...pos].sort((a, b) => a - b)).toEqual(pos);
    expect(xml).toContain('<ar:CbteFch>20261201</ar:CbteFch>');
    expect(xml).toContain('<ar:ImpNeto>1000.00</ar:ImpNeto>');
    expect(xml).toContain('<ar:AlicIva><ar:Id>5</ar:Id><ar:BaseImp>1000.00</ar:BaseImp><ar:Importe>210.00</ar:Importe></ar:AlicIva>');
  });

  it('nota de crédito lleva el comprobante asociado antes del IVA', () => {
    const { xml } = buildDetalleXml({ ...base, tipo: CBTE_TIPO.NOTA_CREDITO_B, asociado: { tipo: 6, puntoVenta: 3, numero: 14, cuit: '20111111112' } });
    expect(xml).toMatch(/<ar:CbtesAsoc><ar:CbteAsoc><ar:Tipo>6<\/ar:Tipo><ar:PtoVta>3<\/ar:PtoVta><ar:Nro>14<\/ar:Nro><ar:Cuit>20111111112<\/ar:Cuit>/);
    expect(xml.indexOf('CbtesAsoc')).toBeLessThan(xml.indexOf('<ar:Iva>'));
  });

  it('valida datos que ARCA rechazaría', () => {
    expect(() => buildDetalleXml({ ...base, tipo: CBTE_TIPO.FACTURA_A })).toThrow(/CUIT/);
    expect(() => buildDetalleXml({ ...base, docNro: '123' })).toThrow(/DocNro 0/);
    expect(() => buildDetalleXml({ ...base, tipo: CBTE_TIPO.NOTA_CREDITO_B })).toThrow(/asociado/);
    expect(() => buildDetalleXml({ ...base, concepto: 2 })).toThrow(/Servicios/);
    expect(() => buildDetalleXml({ ...base, fecha: '01/12/2026' })).toThrow(/Fecha/);
  });
});

describe('esCuitValido', () => {
  it('verifica el dígito verificador', () => {
    expect(esCuitValido('20111111112')).toBe(true);
    expect(esCuitValido('20-11111111-2')).toBe(true);
    expect(esCuitValido('20111111113')).toBe(false);
    expect(esCuitValido('2011111111')).toBe(false);
  });
});

describe('urlQr', () => {
  it('codifica los datos del comprobante según RG 4892', () => {
    const url = urlQr({ fecha: '2026-12-01', cuit: '20111111112', puntoVenta: 3, tipoComprobante: 6, numero: 15, importe: 1210, docTipoReceptor: 99, docNroReceptor: '0', cae: '76123456789012' });
    expect(url.startsWith('https://www.afip.gob.ar/fe/qr/?p=')).toBe(true);
    const json = JSON.parse(Buffer.from(url.split('?p=')[1], 'base64').toString('utf8'));
    expect(json).toMatchObject({ ver: 1, cuit: 20111111112, ptoVta: 3, tipoCmp: 6, nroCmp: 15, importe: 1210, moneda: 'PES', tipoCodAut: 'E', codAut: 76123456789012 });
    expect(json.tipoDocRec).toBeUndefined();
  });
});

describe('hoyArgentina', () => {
  it('usa la fecha de Argentina (UTC-3)', () => {
    expect(hoyArgentina(new Date('2026-12-02T02:30:00Z'))).toBe('2026-12-01');
    expect(hoyArgentina(new Date('2026-12-02T03:30:00Z'))).toBe('2026-12-02');
  });
});
