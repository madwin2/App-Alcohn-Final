/**
 * Calculadora de precio de sellos (PLAN_ENERO_2027.md §4.3).
 *   precio neto  = (fabricación + parte de fijos + ganancia buscada) ÷ (1 − IIBB − cheque × 1,105)
 *   precio final = neto × 1,105 (lo que ve el vendedor, transferencia)
 *   precio link  = final × (1 + recargo); el recargo cubre la comisión de Openpay.
 */
import type { VariableCostsState } from '@/lib/gastos/variableCosts';
import type { ParametrosFiscales } from './parametrosFiscales';

/** Mismo cálculo que el trigger `calc_sello_fabrication_cost` para un SELLO rectangular. */
export function costoFabricacionSello(anchoCm: number, largoCm: number, v: VariableCostsState): number {
  const minor = Math.min(anchoCm, largoCm);
  const major = Math.max(anchoCm, largoCm);
  if (!(minor > 0) || !(major > 0)) return 0;
  let cm: number;
  if (minor <= 1.2) cm = v.planchuela12;
  else if (minor <= 1.8) cm = v.planchuela20;
  else if (minor <= 2.5) cm = v.planchuela25;
  else if (minor <= 4.0) cm = v.planchuela40;
  else if (minor <= 6.3) cm = v.planchuela63;
  else cm = v.planchuela100 || v.planchuela63;
  const material = Math.round((major + v.selloPerdidaCorteCm) * cm * 10) / 10;
  return v.amortFresa + v.mangoMadera + v.varilla + v.prisionero + v.tubo + material;
}

/** Mismo cálculo que el trigger para accesorios (el soldador y la base llevan amortización de fresa). */
export function costoAccesorio(codigo: 'soldador' | 'base_remachadora' | 'mango_golpe', v: VariableCostsState): number {
  if (codigo === 'soldador') return v.soldador200 + v.amortFresa;
  if (codigo === 'base_remachadora') return v.baseRemachadora + v.amortFresa;
  return v.mangoGolpe;
}

/**
 * Costo de un abecedario de la lista según su categoría, con la fórmula del trigger:
 * piezas fijas (soporte, caja, mango, varilla, prisionero, tubo, amortización) + cm de planchuela 12.
 * «Letras extras» es una letra suelta: solo su parte de planchuela.
 */
export function costoAbecedario(categoria: string, v: VariableCostsState): number {
  const c = categoria
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (c.includes('extra')) return Math.round((v.abcCmSimple / 26) * v.planchuela12 * 10) / 10;
  let cm: number;
  if (c.includes('numero')) cm = v.abcCmNumeros;
  else if (c.includes('x2') || c.includes('×2')) cm = v.abcCmSimple * 3;
  else if (c.includes('min') && c.includes('may')) cm = v.abcCmAmbas;
  else cm = v.abcCmSimple;
  const material = Math.round(cm * v.planchuela12 * 10) / 10;
  return v.amortFresa + v.soporteAbc + v.mangoMadera + v.varilla + v.prisionero + v.cajaAbc + v.tubo + material;
}

/** Diámetro mayor (mm) de un rango como «De 68 a 76 mm» o «De 67 mm». */
export function diametroMaxRangoMm(rango: string): number {
  const nums = (rango.match(/\d+(?:[.,]\d+)?/g) ?? []).map((x) => Number(x.replace(',', '.')));
  return nums.length ? Math.max(...nums) : 0;
}

export type RepartoFijos = 'igual' | 'proporcional';

export type ProductoCalculadora = {
  key: string;
  label: string;
  /** Medidas (cm) que cubre el precio: grupo con varias o medida fija. */
  medidas: Array<{ ancho: number; largo: number }>;
  precioHoy: number;
  /** Sellos de este producto por mes (mix real reciente), para el resumen. */
  unidadesMes: number;
};

export type CalculadoraInput = {
  productos: ProductoCalculadora[];
  fab: VariableCostsState;
  fiscal: ParametrosFiscales;
  /** Sellos por mes con los que se reparten los fijos. */
  volumenMes: number;
  /** Gastos de estructura del mes, sin IVA (sueldos, alquiler, publicidad, autónomos…). */
  fijosMes: number;
  /** Ganancia buscada por mes, antes de Ganancias. */
  gananciaMes: number;
  reparto: RepartoFijos;
  /** Redondeo del precio final (p. ej. 500 → termina en 000 o 500). */
  redondeo: number;
};

export type FilaCalculadora = {
  key: string;
  label: string;
  fabricacion: number;
  fabricacionMin: number;
  fabricacionMax: number;
  fijosPorSello: number;
  gananciaPorSello: number;
  impuestos: number;
  precioNeto: number;
  precioFinal: number;
  precioLink: number;
  precioHoy: number;
  diferenciaPct: number;
  /** Lo que deja un sello al precio de hoy después de fabricación, impuestos y su parte de fijos. */
  gananciaHoyPorSello: number;
  unidadesMes: number;
};

export type ResultadoCalculadora = {
  filas: FilaCalculadora[];
  /** Factor que se descuenta del neto por impuestos sobre la venta. */
  factorImpuestos: number;
  /**
   * Cuánto tiene que aportar cada peso que hoy deja un sello (precio de hoy − fabricación) para cubrir
   * gastos y ganancia buscada. Se usa igual para accesorios, abecedarios y redondos.
   */
  factorAporte: number;
  resumen: {
    unidades: number;
    /** Con los precios sugeridos y el mix del mes. */
    gananciaMesSugerido: number;
    /** Con los precios de hoy, ya con IVA adentro. */
    gananciaMesHoy: number;
  };
};

export function redondear(valor: number, paso: number): number {
  if (!(paso > 0)) return Math.round(valor);
  return Math.ceil(valor / paso) * paso;
}

export function calcularPrecios(input: CalculadoraInput): ResultadoCalculadora {
  const { fiscal: p, fab } = input;
  const volumen = Math.max(1, input.volumenMes);
  // Impuestos sobre la venta como fracción del neto: IIBB sobre el neto, cheque sobre el final.
  const factorImpuestos = p.iibbPct + p.chequePct * (1 + p.ivaVentasPct);
  const divisor = Math.max(0.05, 1 - factorImpuestos);

  const base = input.productos.map((prod) => {
    const costos = prod.medidas.map((m) => costoFabricacionSello(m.ancho, m.largo, fab)).filter((c) => c > 0);
    const fabricacion = costos.length ? costos.reduce((a, b) => a + b, 0) / costos.length : 0;
    return {
      prod,
      fabricacion,
      fabricacionMin: costos.length ? Math.min(...costos) : 0,
      fabricacionMax: costos.length ? Math.max(...costos) : 0,
    };
  });

  // Peso de cada producto al repartir fijos: igual, o proporcional al precio de hoy (mantiene la escala entre grupos).
  const unidadesTot = base.reduce((s, b) => s + b.prod.unidadesMes, 0);
  const precioPromHoy =
    unidadesTot > 0
      ? base.reduce((s, b) => s + b.prod.precioHoy * b.prod.unidadesMes, 0) / unidadesTot
      : base.reduce((s, b) => s + b.prod.precioHoy, 0) / Math.max(1, base.length);
  const peso = (precioHoy: number) =>
    input.reparto === 'proporcional' && precioPromHoy > 0 ? precioHoy / precioPromHoy : 1;

  const fijosProm = input.fijosMes / volumen;
  const gananciaProm = input.gananciaMes / volumen;

  const filas: FilaCalculadora[] = base.map(({ prod, fabricacion, fabricacionMin, fabricacionMax }) => {
    const w = peso(prod.precioHoy);
    const fijosPorSello = fijosProm * w;
    const gananciaPorSello = gananciaProm * w;
    const precioNeto = (fabricacion + fijosPorSello + gananciaPorSello) / divisor;
    const precioFinal = redondear(precioNeto * (1 + p.ivaVentasPct), input.redondeo);
    const netoReal = precioFinal / (1 + p.ivaVentasPct);
    const impuestos = netoReal * factorImpuestos;
    const precioLink = redondear(precioFinal * (1 + p.recargoLinkPct), input.redondeo);
    const netoHoy = prod.precioHoy / (1 + p.ivaVentasPct);
    const gananciaHoyPorSello = netoHoy * divisor - fabricacion - fijosPorSello;
    return {
      key: prod.key,
      label: prod.label,
      fabricacion,
      fabricacionMin,
      fabricacionMax,
      fijosPorSello,
      gananciaPorSello,
      impuestos,
      precioNeto: netoReal,
      precioFinal,
      precioLink,
      precioHoy: prod.precioHoy,
      diferenciaPct: prod.precioHoy > 0 ? precioFinal / prod.precioHoy - 1 : 0,
      gananciaHoyPorSello,
      unidadesMes: prod.unidadesMes,
    };
  });

  // Resumen: el mix real de los últimos meses llevado al volumen elegido.
  const escala = unidadesTot > 0 ? volumen / unidadesTot : 0;
  for (const f of filas) f.unidadesMes = f.unidadesMes * escala;
  const unidades = filas.reduce((s, f) => s + f.unidadesMes, 0);
  const aporte = (precioFinal: number, f: FilaCalculadora) =>
    (precioFinal / (1 + p.ivaVentasPct)) * divisor - f.fabricacion;
  const gananciaMesSugerido =
    filas.reduce((s, f) => s + f.unidadesMes * aporte(f.precioFinal, f), 0) - input.fijosMes;
  const gananciaMesHoy = filas.reduce((s, f) => s + f.unidadesMes * aporte(f.precioHoy, f), 0) - input.fijosMes;

  return {
    filas,
    factorImpuestos,
    factorAporte: (() => {
      const pesos = (f: FilaCalculadora) => (unidadesTot > 0 ? f.unidadesMes : 1);
      const necesario = filas.reduce((s, f) => s + pesos(f) * (f.fijosPorSello + f.gananciaPorSello), 0);
      const aporteHoy = filas.reduce((s, f) => s + pesos(f) * Math.max(0, f.precioHoy - f.fabricacion), 0);
      return aporteHoy > 0 ? necesario / aporteHoy : 1;
    })(),
    resumen: { unidades, gananciaMesSugerido, gananciaMesHoy },
  };
}

/**
 * Precio final de un producto que no es sello rectangular: su costo (con los parámetros nuevos) más lo que deja
 * hoy (precio de hoy − costo) ajustado por el mismo factor que los sellos. Así un producto que se compra hecho
 * y deja poco no carga gastos como si fuera un sello.
 */
export function precioOtroProducto(
  fabricacion: number,
  precioHoy: number,
  res: Pick<ResultadoCalculadora, 'factorAporte' | 'factorImpuestos'>,
  ivaPct: number,
  redondeo: number,
): { precioFinal: number; diferenciaPct: number } {
  const divisor = Math.max(0.05, 1 - res.factorImpuestos);
  const neto = (fabricacion + Math.max(0, precioHoy - fabricacion) * res.factorAporte) / divisor;
  const precioFinal = redondear(neto * (1 + ivaPct), redondeo);
  return { precioFinal, diferenciaPct: precioHoy > 0 ? precioFinal / precioHoy - 1 : 0 };
}

/**
 * Precio final para dejar una ganancia fija por unidad: lo que queda después del costo y de los impuestos
 * sobre la venta (IIBB y cheque), sin contar el IVA, que es de ARCA.
 */
export function precioPorGanancia(
  costo: number,
  ganancia: number,
  factorImpuestos: number,
  ivaPct: number,
  redondeo: number,
): { precioFinal: number; neto: number; gananciaReal: number } {
  const divisor = Math.max(0.05, 1 - factorImpuestos);
  const precioFinal = redondear(((costo + Math.max(0, ganancia)) / divisor) * (1 + ivaPct), redondeo);
  const neto = precioFinal / (1 + ivaPct);
  return { precioFinal, neto, gananciaReal: neto * divisor - costo };
}
