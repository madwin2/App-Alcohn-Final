import { describe, expect, it } from 'vitest';
import { emptyBundle } from '@/lib/gastos/monthlyEconomiaCosts';
import { DEFAULT_VARIABLE_COSTS } from '@/lib/gastos/variableCosts';
import {
  DEFAULT_PARAMETROS_FISCALES,
  ivaContenido,
  mergeParametrosFiscales,
  ventaLlevaIva,
} from './parametrosFiscales';
import { impuestoEscala, proyectarGanancias } from './ganancias';
import { calcularResultadoFiscal } from './resultadoFiscal';
import {
  calcularPrecios,
  costoAbecedario,
  costoAccesorio,
  costoFabricacionSello,
  diametroMaxRangoMm,
  precioOtroProducto,
  precioPorGanancia,
  redondear,
} from './calculadoraPrecio';

const P = DEFAULT_PARAMETROS_FISCALES;

describe('parámetros fiscales', () => {
  it('IVA contenido en $70.000 al 10,5 % es $6.652', () => {
    expect(Math.round(ivaContenido(70000, P.ivaVentasPct))).toBe(6652);
  });

  it('solo llevan IVA las ventas desde el 2027-01-02', () => {
    expect(ventaLlevaIva('2027-01-01', P)).toBe(false);
    expect(ventaLlevaIva('2027-01-02', P)).toBe(true);
    expect(ventaLlevaIva('2026-12-31T23:00:00', P)).toBe(false);
  });

  it('el JSON guardado pisa solo lo válido', () => {
    const m = mergeParametrosFiscales({ iibbPct: 0.03, rubrosFacturaA: { alquiler: true, nada: true }, ivaPct: 'x' });
    expect(m.iibbPct).toBe(0.03);
    expect(m.ivaPct).toBe(0.21);
    // JSON guardado antes del cambio (sin la clave nueva): ventas al 10,5 %.
    expect(m.ivaVentasPct).toBe(0.105);
    expect(m.rubrosFacturaA.alquiler).toBe(true);
    expect(m.rubrosFacturaA.electricidad).toBe(true);
    expect(m.ganancias.tramos).toHaveLength(9);
  });
});

describe('Ganancias', () => {
  it('escala: primer tramo y uno del medio', () => {
    expect(impuestoEscala(1_000_000, P.ganancias.tramos)).toBeCloseTo(50_000, 2);
    // 12.000.000 cae en el tramo de 10.516.291,59 (fijo 1.133.422,54 + 19 %).
    expect(impuestoEscala(12_000_000, P.ganancias.tramos)).toBeCloseTo(
      1_133_422.54 + (12_000_000 - 10_516_291.59) * 0.19,
      2,
    );
    expect(impuestoEscala(-5, P.ganancias.tramos)).toBe(0);
  });

  it('el sueldo del dueño se suma de vuelta y se restan las deducciones', () => {
    const g = proyectarGanancias(1_000_000, 2_000_000, P);
    expect(g.gananciaNetaAnual).toBe(36_000_000);
    expect(g.gananciaImponible).toBeCloseTo(36_000_000 - 6_019_671.36 - 21_068_849.78, 2);
    expect(g.impuestoMensual).toBeCloseTo(g.impuestoAnual / 12, 6);
  });
});

describe('resultado fiscal del mes', () => {
  const bundle = emptyBundle();
  bundle.fixed.electricidad = 121_000; // Factura A
  bundle.fixed.alquiler = 600_000; // sin IVA
  bundle.fixed.sueldos = [
    { id: '1', nombre: 'Julián Moreno', monto: 1_200_000 },
    { id: '2', nombre: 'Otro', monto: 1_200_000 },
  ];

  it('mes RI: venta neta, IVA, IIBB, cheque, comisión y crédito de luz', () => {
    const r = calcularResultadoFiscal({
      ventas: { ventasFinal: 1_105_000, ventasConIva: 1_105_000, ventasLinkWeb: 121_000, sellos: 10 },
      fabricacion: 100_000,
      regalosPruebasGarantias: 0,
      bundle,
      compras: [
        { total: 12_100, iva: 2_100, facturaA: true, enCostoPorItem: true },
        { total: 5_000, iva: 0, facturaA: false, enCostoPorItem: false },
      ],
      params: P,
      esMesRI: true,
    });
    expect(r.ivaVentas).toBeCloseTo(105_000, 6);
    expect(r.ventaNeta).toBeCloseTo(1_000_000, 6);
    expect(r.impuestosVenta.find((l) => l.key === 'iibb')!.monto).toBeCloseTo(15_000, 6);
    expect(r.impuestosVenta.find((l) => l.key === 'cheque')!.monto).toBeCloseTo(13_260, 6);
    const com = r.costosDirectos.find((l) => l.key === 'comision_link')!;
    expect(com.monto).toBeCloseTo(121_000 * 0.0999, 6);
    const luz = r.estructura.find((l) => l.key === 'electricidad')!;
    expect(luz.monto).toBeCloseTo(100_000, 6);
    expect(luz.ivaCredito).toBeCloseTo(21_000, 6);
    expect(r.estructura.find((l) => l.key === 'alquiler')!.monto).toBe(600_000);
    expect(r.estructura.some((l) => l.key === 'autonomos')).toBe(true);
    // La compra de insumo con Factura A suma crédito pero no se resta como gasto.
    expect(r.estructura.find((l) => l.key === 'compras')!.monto).toBe(5_000);
    expect(r.iva.creditoCompras).toBe(2_100);
    expect(r.iva.saldo).toBeCloseTo(105_000 - 21_000 - 2_100 - 121_000 * 0.0999 * 0.21, 6);
    // Sueldo del dueño (sin tilde en los parámetros) con aguinaldo.
    expect(r.sueldoDuenoMensual).toBeCloseTo(1_300_000, 6);
  });

  it('mes viejo sin simular: sin IVA, sin IIBB ni autónomos, la luz va entera', () => {
    const r = calcularResultadoFiscal({
      ventas: { ventasFinal: 1_000_000, ventasConIva: 0, ventasLinkWeb: 0, sellos: 10 },
      fabricacion: 0,
      regalosPruebasGarantias: 0,
      bundle,
      compras: [],
      params: P,
      esMesRI: false,
    });
    expect(r.ventaNeta).toBe(1_000_000);
    expect(r.impuestosVenta).toHaveLength(0);
    expect(r.estructura.find((l) => l.key === 'electricidad')!.monto).toBe(121_000);
    expect(r.estructura.some((l) => l.key === 'autonomos')).toBe(false);
  });

  it('simular un mes viejo como RI toma todas las ventas con IVA', () => {
    const r = calcularResultadoFiscal({
      ventas: { ventasFinal: 1_105_000, ventasConIva: 0, ventasLinkWeb: 0, sellos: 10 },
      fabricacion: 0,
      regalosPruebasGarantias: 0,
      bundle,
      compras: [],
      params: P,
      esMesRI: true,
      simular: true,
    });
    expect(r.ventaNeta).toBeCloseTo(1_000_000, 6);
  });

  it('simulando, monotributos pasa a ser el de Juli y Fede y se suman autónomos', () => {
    const b = emptyBundle();
    b.fixed.monotributos = 1_000_000;
    const comun = {
      ventas: { ventasFinal: 1_105_000, ventasConIva: 0, ventasLinkWeb: 0, sellos: 10 },
      fabricacion: 0,
      regalosPruebasGarantias: 0,
      bundle: b,
      compras: [],
      params: P,
    };
    const sim = calcularResultadoFiscal({ ...comun, esMesRI: true, simular: true });
    expect(sim.estructura.find((l) => l.key === 'monotributos')!.monto).toBe(P.monotributosEquipoMensual);
    expect(sim.estructura.find((l) => l.key === 'autonomos')!.monto).toBe(P.autonomosMensual);
    // En un mes real de RI se usa lo cargado en Gastos.
    const real = calcularResultadoFiscal({ ...comun, esMesRI: true });
    expect(real.estructura.find((l) => l.key === 'monotributos')!.monto).toBe(1_000_000);
  });

  it('IVA a favor del bronce usado (estimado) e IVA que se podría sumar', () => {
    const b = emptyBundle();
    b.fixed.alquiler = 1_210_000;
    const comun = {
      ventas: { ventasFinal: 1_105_000, ventasConIva: 1_105_000, ventasLinkWeb: 0, sellos: 10 },
      fabricacion: 0,
      regalosPruebasGarantias: 0,
      bundle: b,
      params: P,
      esMesRI: true,
      bronceNeto: 100_000,
    };
    const sinCompras = calcularResultadoFiscal({ ...comun, compras: [] });
    expect(sinCompras.iva.creditoBronceEstimado).toBeCloseTo(21_000, 6);
    expect(sinCompras.ivaPotencial.find((x) => x.key === 'alquiler')!.iva).toBeCloseTo(210_000, 6);
    // Con una compra de bronce cargada ya no se estima.
    const conCompra = calcularResultadoFiscal({
      ...comun,
      compras: [{ total: 121_000, iva: 21_000, facturaA: true, enCostoPorItem: true, esBronce: true }],
    });
    expect(conCompra.iva.creditoBronceEstimado).toBe(0);
    expect(conCompra.iva.creditoCompras).toBe(21_000);
  });
});

describe('calculadora de precios', () => {
  it('costo de fabricación igual al trigger (5×2 cm, planchuela 25)', () => {
    const v = DEFAULT_VARIABLE_COSTS;
    const material = Math.round((5 + v.selloPerdidaCorteCm) * v.planchuela25 * 10) / 10;
    expect(costoFabricacionSello(5, 2, v)).toBeCloseTo(
      v.amortFresa + v.mangoMadera + v.varilla + v.prisionero + v.tubo + material,
      6,
    );
    // Lado menor > 6,3 cm usa la planchuela de 100.
    expect(costoFabricacionSello(7, 7, v)).toBeGreaterThan(costoFabricacionSello(6, 6, v));
  });

  it('redondea hacia arriba al paso', () => {
    expect(redondear(70_001, 500)).toBe(70_500);
    expect(redondear(70_000, 500)).toBe(70_000);
  });

  it('el precio sugerido cubre fabricación, fijos, ganancia e impuestos', () => {
    const r = calcularPrecios({
      productos: [{ key: 'a', label: 'A', medidas: [{ ancho: 3, largo: 2 }], precioHoy: 70_000, unidadesMes: 100 }],
      fab: DEFAULT_VARIABLE_COSTS,
      fiscal: P,
      volumenMes: 100,
      fijosMes: 5_000_000,
      gananciaMes: 1_000_000,
      reparto: 'igual',
      redondeo: 1,
    });
    const f = r.filas[0];
    expect(f.fijosPorSello).toBe(50_000);
    expect(f.gananciaPorSello).toBe(10_000);
    // Con el precio sugerido el mes da (casi) la ganancia buscada (redondeo a $1).
    expect(r.resumen.gananciaMesSugerido).toBeGreaterThanOrEqual(1_000_000 - 100);
    expect(r.resumen.gananciaMesSugerido).toBeLessThan(1_000_000 + 1_000);
    expect(f.precioLink).toBe(Math.ceil(f.precioFinal * 1.15));
  });

  it('accesorios, abecedarios y redondos', () => {
    const v = DEFAULT_VARIABLE_COSTS;
    expect(costoAccesorio('soldador', v)).toBe(v.soldador200 + v.amortFresa);
    expect(costoAccesorio('mango_golpe', v)).toBe(v.mangoGolpe);
    const fijas = v.amortFresa + v.soporteAbc + v.mangoMadera + v.varilla + v.prisionero + v.cajaAbc + v.tubo;
    expect(costoAbecedario('Simple', v)).toBeCloseTo(fijas + v.abcCmSimple * v.planchuela12, 1);
    expect(costoAbecedario('Min y May', v)).toBeCloseTo(fijas + v.abcCmAmbas * v.planchuela12, 1);
    expect(costoAbecedario('Min ×2 y May', v)).toBeCloseTo(fijas + v.abcCmSimple * 3 * v.planchuela12, 1);
    expect(costoAbecedario('Números 0 al 9 solos', v)).toBeCloseTo(fijas + v.abcCmNumeros * v.planchuela12, 1);
    expect(costoAbecedario('Letras extras', v)).toBeLessThan(1000);
    expect(diametroMaxRangoMm('De 68 a 76 mm')).toBe(76);
    expect(diametroMaxRangoMm('De 67 mm')).toBe(67);
    // Deja hoy 40.000; con factor 0,9 aporta 36.000 más su costo.
    const r = precioOtroProducto(10_000, 50_000, { factorAporte: 0.9, factorImpuestos: 0 }, 0.105, 1);
    expect(r.precioFinal).toBe(Math.ceil((10_000 + 36_000) * 1.105));
  });

  it('accesorio con ganancia fija por unidad', () => {
    const r = precioPorGanancia(43_159, 60_000, 0, 0.105, 500);
    expect(r.precioFinal).toBe(114_000); // (43.159 + 60.000) × 1,105 = 113.991 → 114.000
    expect(r.gananciaReal).toBeGreaterThanOrEqual(60_000);
  });
});
