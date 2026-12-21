import { describe, expect, it } from 'vitest';
import { cuitConGuiones, documentoReceptor, fechaAr, numeroComprobante, partirTexto, pesos } from './formato.js';
import { generarFacturaPdf } from './factura-pdf.js';
import { calcularImportes } from '../domain/comprobante.js';

describe('formato', () => {
  it('pesos argentinos', () => {
    expect(pesos(147500)).toBe('$ 147.500,00');
    expect(pesos(25599.17)).toBe('$ 25.599,17');
    expect(pesos(0.5)).toBe('$ 0,50');
    expect(pesos(1234567.891)).toBe('$ 1.234.567,89');
  });

  it('fechas, números y documentos', () => {
    expect(fechaAr('2026-12-01')).toBe('01/12/2026');
    expect(fechaAr('20261211')).toBe('11/12/2026');
    expect(fechaAr('2022-12')).toBe('12/2022');
    expect(numeroComprobante(3, 1842)).toBe('00003-00001842');
    expect(cuitConGuiones('20413065284')).toBe('20-41306528-4');
    expect(documentoReceptor(99, '0')).toBe('Consumidor final');
    expect(documentoReceptor(80, '30500010912')).toBe('CUIT 30-50001091-2');
    expect(documentoReceptor(96, '30111222')).toBe('DNI 30111222');
  });

  it('parte textos largos sin perder palabras', () => {
    const medir = (s: string) => s.length;
    const lineas = partirTexto('Sello de bronce personalizado con logo grande', 15, medir);
    expect(lineas.every((l) => l.length <= 15)).toBe(true);
    expect(lineas.join(' ')).toBe('Sello de bronce personalizado con logo grande');
  });
});

describe('generarFacturaPdf', () => {
  it('genera un PDF válido para A, B y nota de crédito', async () => {
    const items = [{ descripcion: 'Sello de bronce', totalConIva: 30000 }];
    const base = {
      ambiente: 'homologacion' as const,
      emisor: { nombreFantasia: 'Alcohn', razonSocial: 'X', cuit: '20111111112', domicilio: 'Y', condicionIva: 'IVA Responsable Inscripto', ingresosBrutos: '1', inicioActividades: '2019-01-01' },
      puntoVenta: 1,
      numero: 1,
      fecha: '2026-12-01',
      receptor: { nombre: 'Cliente', docTipo: 99, docNumero: '0', condicionIvaId: 5 },
      items,
      importes: calcularImportes(items),
      cae: '12345678901234',
      caeVencimiento: '20261211',
      qrUrl: 'https://www.afip.gob.ar/fe/qr/?p=e30=',
    };
    for (const tipo of [1, 6, 8]) {
      const pdf = await generarFacturaPdf({ ...base, tipo, asociado: tipo === 8 ? { tipo: 6, puntoVenta: 1, numero: 1 } : undefined });
      expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe('%PDF-');
      expect(pdf.length).toBeGreaterThan(5000);
    }
    await expect(generarFacturaPdf({ ...base, tipo: 11 })).rejects.toThrow(/sin diseño/);
  });
});
