/**
 * Hoja de Economía como Responsable Inscripto (PLAN_ENERO_2027.md §5.2).
 * Todo se mide sobre la venta neta; el IVA va a un recuadro aparte.
 */
import {
  aguinaldoFromSueldos,
  sumSueldos,
  type MonthCostsBundle,
} from '@/lib/gastos/monthlyEconomiaCosts';
import { ivaContenido, type ParametrosFiscales, type RubroIvaKey } from './parametrosFiscales';

export type VentasMesFiscal = {
  /** Cobrado a clientes: valor de pedidos Venta + envío cobrado (precio final). */
  ventasFinal: number;
  /** Parte de `ventasFinal` de ventas hechas desde el inicio RI (llevan IVA). */
  ventasConIva: number;
  /** Cobrado por link en la web (Openpay / Mercado Pago). */
  ventasLinkWeb: number;
  sellos: number;
};

export type CompraFiscal = {
  /** Total pagado (con IVA si vino con Factura A). */
  total: number;
  /** IVA discriminado en la Factura A (0 si no). */
  iva: number;
  facturaA: boolean;
  /** True si el insumo ya está en el costo por ítem (bronce, packaging, mangos…): no se resta otra vez. */
  enCostoPorItem: boolean;
  /** Compra de bronce: si hay alguna en el mes, no se estima el IVA del bronce usado. */
  esBronce?: boolean;
};

export type LineaFiscal = {
  key: string;
  label: string;
  monto: number;
  /** IVA que se separó del monto (crédito fiscal), si corresponde. */
  ivaCredito?: number;
  nota?: string;
};

export type ResultadoFiscalMes = {
  esMesRI: boolean;
  ventasFinal: number;
  ivaVentas: number;
  ventaNeta: number;
  costosDirectos: LineaFiscal[];
  impuestosVenta: LineaFiscal[];
  margenContribucion: number;
  estructura: LineaFiscal[];
  totalEstructura: number;
  resultadoAntesGanancias: number;
  /** Sueldo del dueño del mes (con aguinaldo), para la proyección de Ganancias. */
  sueldoDuenoMensual: number;
  iva: {
    debito: number;
    creditoGastos: number;
    creditoCompras: number;
    creditoComisiones: number;
    /** IVA del bronce usado en el mes (estimado) cuando todavía no se cargaron las compras de bronce. */
    creditoBronceEstimado: number;
    retenciones: number;
    /** Positivo = a pagar a ARCA; negativo = saldo a favor. */
    saldo: number;
  };
  /** IVA de gastos que hoy no se recupera: lo que sumarías si esos rubros trajeran Factura A (o lo confirma el contador). */
  ivaPotencial: Array<{ key: string; label: string; iva: number }>;
  /** Lo que conviene separar del mes: IVA a pagar + IIBB + cheque. */
  plataParaApartar: number;
  cobradoPorLink: number;
};

export type ResultadoFiscalInput = {
  ventas: VentasMesFiscal;
  /** Costo de fabricación de lo vendido (ya sin IVA desde el bronce nuevo). */
  fabricacion: number;
  /** Fabricación + envío de regalos, pruebas y garantías. */
  regalosPruebasGarantias: number;
  /** Gastos del mes (carga manual + automáticos ya sumados). */
  bundle: MonthCostsBundle;
  compras: CompraFiscal[];
  params: ParametrosFiscales;
  /** Mes con ventas con IVA, o simulación "como si fuera RI" de un mes viejo. */
  esMesRI: boolean;
  /** Simular: toma todas las ventas del mes como si llevaran IVA. */
  simular?: boolean;
  retenciones?: number;
  /** Costo del bronce consumido en el mes (sin IVA), de `bronce_consumo`. */
  bronceNeto?: number;
};

function n(v: unknown): number {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
}

function normNombre(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase();
}

export function calcularResultadoFiscal(input: ResultadoFiscalInput): ResultadoFiscalMes {
  const { ventas, params: p, bundle, esMesRI } = input;
  const ventasConIva = input.simular ? ventas.ventasFinal : ventas.ventasConIva;
  const ivaVentas = esMesRI ? ivaContenido(ventasConIva, p.ivaVentasPct) : 0;
  const ventaNeta = ventas.ventasFinal - ivaVentas;

  // Rubro con Factura A en un mes RI: lo cargado es el total pagado; se separa el IVA.
  const rubro = (key: RubroIvaKey, label: string, monto: number, nota?: string): LineaFiscal => {
    const total = n(monto);
    if (esMesRI && p.rubrosFacturaA[key] && total > 0) {
      const neto = total / (1 + p.ivaPct);
      return { key, label, monto: neto, ivaCredito: total - neto, nota: nota ?? 'Factura A: sin IVA' };
    }
    return { key, label, monto: total, ...(nota ? { nota } : {}) };
  };

  // ---- Costos directos
  const cobradoPorLink =
    ventas.ventasLinkWeb + Math.max(0, ventas.ventasFinal - ventas.ventasLinkWeb) * p.linkFueraWebPct;
  const comisionNeta = cobradoPorLink * p.openpayComisionPct;
  const ivaComision = esMesRI ? comisionNeta * p.ivaPct : 0;
  const comisionLinea: LineaFiscal = {
    key: 'comision_link',
    label: 'Comisión Openpay',
    // Antes de RI la comisión se pagaba con su IVA (no se recuperaba).
    monto: esMesRI ? comisionNeta : comisionNeta * (1 + p.ivaPct),
    ...(esMesRI ? { ivaCredito: ivaComision } : {}),
    nota: `${fmtPct(p.openpayComisionPct)} + IVA sobre ${Math.round(cobradoPorLink).toLocaleString('es-AR')} cobrados por link`,
  };
  const costosDirectos: LineaFiscal[] = [
    { key: 'fabricacion', label: 'Fabricación (material e insumos)', monto: n(input.fabricacion) },
    comisionLinea,
    rubro('envios', 'Envíos que paga Alcohn', bundle.extras.envios),
    {
      key: 'regalos',
      label: 'Regalos, pruebas y garantías',
      monto: n(input.regalosPruebasGarantias),
    },
  ];

  // ---- Impuestos sobre la venta (solo sobre lo que factura Alcohn)
  const netoConIva = esMesRI ? ventasConIva - ivaVentas : 0;
  const iibb = netoConIva * p.iibbPct;
  const cheque = esMesRI ? ventasConIva * p.chequePct : 0;
  const impuestosVenta: LineaFiscal[] = esMesRI
    ? [
        {
          key: 'iibb',
          label: 'Ingresos Brutos',
          monto: iibb,
          nota: `${fmtPct(p.iibbPct)} de la venta neta${p.supuestos.iibb ? ' (supuesto)' : ''}`,
        },
        {
          key: 'cheque',
          label: 'Impuesto al cheque',
          monto: cheque,
          nota: `${fmtPct(p.chequePct)} de lo cobrado${p.supuestos.cheque ? ' (supuesto)' : ''}`,
        },
      ]
    : [];

  const totalDirectos = costosDirectos.reduce((s, l) => s + l.monto, 0);
  const totalImpVenta = impuestosVenta.reduce((s, l) => s + l.monto, 0);
  const margenContribucion = ventaNeta - totalDirectos - totalImpVenta;

  // ---- Estructura
  const f = bundle.fixed;
  const sueldos = sumSueldos(f.sueldos);
  const aguinaldo = aguinaldoFromSueldos(f.sueldos);
  const dueno = normNombre(p.sueldoDuenoNombre);
  const sueldoDueno = dueno
    ? f.sueldos.filter((s) => normNombre(s.nombre) === dueno).reduce((a, s) => a + n(s.monto), 0)
    : 0;
  const comprasNoCosto = input.compras.filter((c) => !c.enCostoPorItem);
  const comprasMonto = comprasNoCosto.reduce(
    (s, c) => s + (esMesRI && c.facturaA ? n(c.total) - n(c.iva) : n(c.total)),
    0,
  );
  const estructura: LineaFiscal[] = [
    { key: 'sueldos', label: 'Sueldos', monto: sueldos },
    { key: 'aguinaldo', label: 'Aguinaldo (1/12)', monto: aguinaldo },
    esMesRI
      ? {
          key: 'monotributos',
          label: 'Monotributos de Juli y Fede',
          // Simulando un mes viejo, lo cargado incluía el monotributo del dueño: se usa el de enero en adelante.
          monto: input.simular ? p.monotributosEquipoMensual : n(f.monotributos),
          nota: input.simular ? 'como desde enero; tu monotributo pasa a autónomos' : undefined,
        }
      : { key: 'monotributos', label: 'Monotributos', monto: n(f.monotributos) },
    ...(esMesRI
      ? [
          {
            key: 'autonomos',
            label: 'Autónomos',
            monto: p.autonomosMensual,
            ...(p.supuestos.autonomos ? { nota: 'supuesto: categoría I' } : {}),
          },
        ]
      : []),
    rubro('alquiler', 'Alquiler', f.alquiler),
    rubro('electricidad', 'Luz', f.electricidad),
    rubro('agua', 'Agua', f.agua),
    rubro('internet', 'Internet', f.internet),
    rubro('seguro', 'Seguro', f.seguro),
    rubro('contador', 'Contador', f.contador),
    { key: 'credito', label: 'Crédito', monto: n(f.credito) },
    rubro('publicidad', 'Publicidad', bundle.extras.publicidad),
    rubro('automatizaciones', 'Automatizaciones', bundle.extras.automatizaciones),
    rubro('gastos_varios', 'Gastos varios', bundle.extras.gastos_varios),
    rubro('remodelaciones', 'Remodelaciones', bundle.extras.remodelaciones),
    { key: 'otros_impuestos', label: 'Otros impuestos (cargados a mano)', monto: n(bundle.extras.impuestos) },
    { key: 'compras', label: 'Compras (no incluidas en el costo por ítem)', monto: comprasMonto },
  ].filter((l) => l.monto !== 0 || ['sueldos', 'alquiler', 'publicidad'].includes(l.key));
  const totalEstructura = estructura.reduce((s, l) => s + l.monto, 0);
  const resultadoAntesGanancias = margenContribucion - totalEstructura;

  // ---- IVA del mes
  const creditoGastos = [...costosDirectos, ...estructura]
    .filter((l) => l.key !== 'comision_link')
    .reduce((s, l) => s + (l.ivaCredito ?? 0), 0);
  const creditoCompras = esMesRI
    ? input.compras.filter((c) => c.facturaA).reduce((s, c) => s + n(c.iva), 0)
    : 0;
  const retenciones = esMesRI ? n(input.retenciones) : 0;
  const hayComprasBronce = input.compras.some((c) => c.esBronce && c.facturaA);
  const creditoBronceEstimado = esMesRI && !hayComprasBronce ? n(input.bronceNeto) * p.ivaPct : 0;
  const saldo = ivaVentas - creditoGastos - creditoCompras - ivaComision - creditoBronceEstimado - retenciones;

  // IVA que se podría recuperar: rubros con monto que hoy van sin Factura A.
  const potencialKeys: RubroIvaKey[] = ['publicidad', 'automatizaciones', 'alquiler', 'agua', 'contador', 'envios', 'gastos_varios', 'remodelaciones'];
  const ivaPotencial = esMesRI
    ? [...costosDirectos, ...estructura]
        .filter((l) => potencialKeys.includes(l.key as RubroIvaKey) && !l.ivaCredito && l.monto > 0)
        .map((l) => ({ key: l.key, label: l.label, iva: l.monto - l.monto / (1 + p.ivaPct) }))
    : [];

  return {
    esMesRI,
    ventasFinal: ventas.ventasFinal,
    ivaVentas,
    ventaNeta,
    costosDirectos,
    impuestosVenta,
    margenContribucion,
    estructura,
    totalEstructura,
    resultadoAntesGanancias,
    sueldoDuenoMensual: sueldoDueno * (13 / 12),
    iva: {
      debito: ivaVentas,
      creditoGastos,
      creditoCompras,
      creditoComisiones: ivaComision,
      creditoBronceEstimado,
      retenciones,
      saldo,
    },
    ivaPotencial,
    plataParaApartar: Math.max(0, saldo) + iibb + cheque,
    cobradoPorLink,
  };
}

function fmtPct(x: number): string {
  return `${(x * 100).toLocaleString('es-AR', { maximumFractionDigits: 2 })} %`;
}
