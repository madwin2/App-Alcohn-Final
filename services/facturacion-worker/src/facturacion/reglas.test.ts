import { describe, expect, it } from 'vitest';
import {
  armarLineas,
  cuentaPorTitular,
  decidirCuenta,
  esPagoDeEnvio,
  receptorDesdeEnvio,
  telefonoClave,
  tipoComprobante,
  type CuentaCobro,
} from './reglas.js';

const CUENTAS: CuentaCobro[] = [
  { titular: 'Julián Moreno', patrones: ['julian moreno', 'moreno julian ignacio'], seFactura: true },
  { titular: 'Catalina Moreno', patrones: ['catalina moreno'], seFactura: false },
];

describe('teléfonos', () => {
  it('cruza el mismo número con y sin 9 / +54', () => {
    expect(telefonoClave('+542267633379')).toBe('2267633379');
    expect(telefonoClave('5492267633379')).toBe('2267633379');
    expect(telefonoClave('123')).toBeNull();
  });
});

describe('cuenta por titular', () => {
  it('reconoce a Julián y a Catalina con tildes, mayúsculas y orden distinto', () => {
    expect(cuentaPorTitular('MORENO JULIAN IGNACIO', CUENTAS)).toBe('alcohn');
    expect(cuentaPorTitular('Julián Moreno', CUENTAS)).toBe('alcohn');
    expect(cuentaPorTitular('Catalina Moreno', CUENTAS)).toBe('hermana');
    expect(cuentaPorTitular('Pedro Pérez', CUENTAS)).toBe('otra');
    expect(cuentaPorTitular('', CUENTAS)).toBe('desconocida');
  });
});

describe('pagos del envío', () => {
  it('Andreani y Correo no cuentan como pago de la venta', () => {
    expect(esPagoDeEnvio('ANDREANI')).toBe(true);
    expect(esPagoDeEnvio('Andreani Logística S.A.')).toBe(true);
    expect(esPagoDeEnvio('Correo Argentino')).toBe(true);
    expect(esPagoDeEnvio('Moreno Julián')).toBe(false);
  });
});

describe('decidir cuenta', () => {
  const c = (cuenta: 'alcohn' | 'hermana' | 'otra', monto: number, confianza = 0.95) => ({ esComprobante: true, cuenta, monto, confianza });

  it('web por link → lista sin comprobantes', () => {
    expect(decidirCuenta([], 100_000, true)).toMatchObject({ cuenta: 'web', lista: true });
  });
  it('seña + resto a Alcohn que cubren el total → lista', () => {
    expect(decidirCuenta([c('alcohn', 40_000), c('alcohn', 60_000)], 100_000, false)).toMatchObject({ cuenta: 'alcohn', lista: true });
  });
  it('todo a Catalina → no se factura', () => {
    expect(decidirCuenta([c('hermana', 100_000)], 100_000, false)).toMatchObject({ cuenta: 'hermana', lista: true });
  });
  it('mezcla → mixta, la revisa Julián', () => {
    expect(decidirCuenta([c('alcohn', 50_000), c('hermana', 50_000)], 100_000, false)).toMatchObject({ cuenta: 'mixta', lista: false });
  });
  it('falta plata, otro titular o lectura dudosa → sin confirmar', () => {
    expect(decidirCuenta([c('alcohn', 40_000)], 100_000, false).lista).toBe(false);
    expect(decidirCuenta([c('alcohn', 100_000), c('otra', 1)], 100_000, false).lista).toBe(false);
    expect(decidirCuenta([c('alcohn', 100_000, 0.5)], 100_000, false).lista).toBe(false);
    expect(decidirCuenta([], 100_000, false)).toMatchObject({ cuenta: 'sin_confirmar', lista: false });
  });
});

describe('líneas de la factura', () => {
  it('ítems vendidos + envío, sin regalos', () => {
    const lineas = armarLineas(
      [
        { itemType: 'SELLO', tipo: null, diseno: 'Logo', valor: 85_000, esRegalo: false, anchoCm: 2, largoCm: 4 },
        { itemType: 'MANGO_GOLPE', tipo: null, diseno: null, valor: 29_000, esRegalo: false, anchoCm: null, largoCm: null },
        { itemType: 'SELLO', tipo: null, diseno: 'Regalo', valor: 0, esRegalo: true, anchoCm: 1, largoCm: 1 },
      ],
      { monto: 8_470, empresa: 'Correo Argentino', servicio: 'Sucursal' },
    );
    expect(lineas.map((l) => l.descripcion)).toEqual([
      'Sello de bronce personalizado 4 × 2 cm',
      'Mango de golpe',
      'Envío Correo Argentino a sucursal',
    ]);
    expect(lineas.reduce((s, l) => s + l.totalConIva, 0)).toBe(122_470);
  });
});

describe('receptor', () => {
  it('DNI de los datos de envío → consumidor final con DNI, Factura B', () => {
    const r = receptorDesdeEnvio({ dni: '30.123.456', nombre: 'María', apellido: 'Pérez', domicilio: 'Calle 1', localidad: 'MdP' });
    expect(r).toMatchObject({ docTipo: 96, docNumero: '30123456', condicionIvaId: 5 });
    expect(tipoComprobante(r)).toBe(6);
    expect(receptorDesdeEnvio({ dni: '', nombre: 'X', apellido: null, domicilio: null, localidad: null })).toBeNull();
  });
  it('CUIT de Responsable Inscripto → Factura A', () => {
    expect(tipoComprobante({ docTipo: 80, docNumero: '20413065284', nombre: 'X', condicionIvaId: 1, domicilio: null })).toBe(1);
    expect(tipoComprobante({ docTipo: 80, docNumero: '20413065284', nombre: 'X', condicionIvaId: 6, domicilio: null })).toBe(6);
  });
});
