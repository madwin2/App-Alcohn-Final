/**
 * Dashboard de Comercial (/comercial/dashboard): lógica pura (con tests en dashboard.test.ts).
 * Los datos crudos los trae la edge `comercial-dashboard` (chats del bot, pauta de Meta, insumos de gastos).
 * Reglas confirmadas por el dueño el 2026-12-03 (POL-0xx, ver docs/02-modules/comercial/dashboard.md):
 *  - Quién atendió un chat: 80 % o más de nuestras respuestas del bot = Francisco; 80 % o más humanas = los chicos;
 *    en el medio = mitad y mitad; ninguna respuesta = sin respuesta. Las automatizaciones (plantillas) no cuentan.
 *  - Facturado del mes = ventas brutas de Economía (pedidos de venta del mes + envío imputado).
 *  - Gastos del mes = gasto operativo de Economía (fijos + costo de ventas + extras + automáticos + regalos/pruebas/garantías).
 */
import {
  agruparPorDestino,
  sumarGastosAutoAMeses,
  valuarMes,
  type ConceptoValuado,
  type ControlGastosConfig,
  type CotizacionDia,
  type GastoRegistro,
  type GrupoDestino,
  type PagoUsd,
  type ValuacionMes,
} from '@/lib/gastos/gastosAuto';
import {
  gastosExtrasEnviosManual,
  gastosExtrasSinEnvioParaEconomia,
  gastosOperativosParaEconomia,
  getBundleForMonth,
  getFixedTotalForMonth,
  isResumenMensual,
  type MonthCostsBundle,
} from '@/lib/gastos/monthlyEconomiaCosts';
import { economiaEnvioImputadoArs } from '@/lib/economia/envioImputado';
import { ordenCuentaComoVenta } from '@/lib/pedidos/tipoPedido';
import { orderBusinessMonthKey } from '@/lib/utils/argentinaDate';
import type { Order } from '@/lib/types';

// ─── Chats ───────────────────────────────────────────────────────────────

export type FuenteChat = 'anuncio' | 'web' | 'directo';

export type ChatFila = {
  id: number;
  inicio: string;
  fuente: FuenteChat;
  adId: string | null;
  adTitulo: string | null;
  msgsCliente: number;
  msgsBot: number;
  msgsHumano: number;
  mockup: boolean;
  compro: boolean;
  ventas: number;
  pedidos: number;
};

export type Atencion = 'francisco' | 'chicos' | 'mixto' | 'sin_respuesta';
export const ATENCIONES: Atencion[] = ['francisco', 'mixto', 'chicos', 'sin_respuesta'];
export const ATENCION_LABEL: Record<Atencion, string> = {
  francisco: 'Francisco',
  chicos: 'Los chicos',
  mixto: 'Mitad y mitad',
  sin_respuesta: 'Sin respuesta',
};

/** Umbral para decir que un chat lo atendió uno solo (decisión del dueño, 2026-12-03). */
export const UMBRAL_ATENCION = 0.8;

export function clasificarAtencion(msgsBot: number, msgsHumano: number): Atencion {
  const total = msgsBot + msgsHumano;
  if (total <= 0) return 'sin_respuesta';
  if (msgsBot / total >= UMBRAL_ATENCION) return 'francisco';
  if (msgsHumano / total >= UMBRAL_ATENCION) return 'chicos';
  return 'mixto';
}

/** Resultado de un chat, del mejor al peor (cada chat cae en uno solo). */
export type ResultadoChat = 'compro' | 'mockup' | 'charlo' | 'dos_tres' | 'un_mensaje';
export const RESULTADOS: ResultadoChat[] = ['compro', 'mockup', 'charlo', 'dos_tres', 'un_mensaje'];
export const RESULTADO_LABEL: Record<ResultadoChat, string> = {
  compro: 'Compró',
  mockup: 'Mockup y nada más',
  charlo: 'Charló (4+ msj) sin mockup',
  dos_tres: '2 o 3 mensajes',
  un_mensaje: '1 solo mensaje',
};

export function resultadoChat(c: Pick<ChatFila, 'compro' | 'mockup' | 'msgsCliente'>): ResultadoChat {
  if (c.compro) return 'compro';
  if (c.mockup) return 'mockup';
  if (c.msgsCliente >= 4) return 'charlo';
  if (c.msgsCliente >= 2) return 'dos_tres';
  return 'un_mensaje';
}

export const FUENTE_LABEL: Record<FuenteChat, string> = {
  anuncio: 'Anuncios',
  web: 'Desde la web',
  directo: 'Directo / orgánico',
};

export type ResumenGrupo = {
  total: number;
  porResultado: Record<ResultadoChat, number>;
  porAtencion: Record<Atencion, number>;
  mockups: number;
  compras: number;
  ventas: number;
};

const vacioResultado = (): Record<ResultadoChat, number> => ({ compro: 0, mockup: 0, charlo: 0, dos_tres: 0, un_mensaje: 0 });
const vacioAtencion = (): Record<Atencion, number> => ({ francisco: 0, chicos: 0, mixto: 0, sin_respuesta: 0 });

export function resumirGrupo(filas: readonly ChatFila[]): ResumenGrupo {
  const r: ResumenGrupo = { total: 0, porResultado: vacioResultado(), porAtencion: vacioAtencion(), mockups: 0, compras: 0, ventas: 0 };
  for (const c of filas) {
    r.total++;
    r.porResultado[resultadoChat(c)]++;
    r.porAtencion[clasificarAtencion(c.msgsBot, c.msgsHumano)]++;
    if (c.mockup || c.compro) r.mockups++;
    if (c.compro) {
      r.compras++;
      r.ventas += c.ventas;
    }
  }
  return r;
}

export type ResumenChats = {
  general: ResumenGrupo;
  porFuente: Array<{ fuente: FuenteChat } & ResumenGrupo>;
  /** Cómo le va a cada forma de atender: chats, mockups y compras. */
  porAtencion: Array<{ atencion: Atencion } & ResumenGrupo>;
};

export function resumirChats(filas: readonly ChatFila[]): ResumenChats {
  const fuentes: FuenteChat[] = ['anuncio', 'web', 'directo'];
  return {
    general: resumirGrupo(filas),
    porFuente: fuentes.map((fuente) => ({ fuente, ...resumirGrupo(filas.filter((f) => f.fuente === fuente)) })),
    porAtencion: ATENCIONES.map((atencion) => ({
      atencion,
      ...resumirGrupo(filas.filter((f) => clasificarAtencion(f.msgsBot, f.msgsHumano) === atencion)),
    })),
  };
}

// ─── Pauta ───────────────────────────────────────────────────────────────

export type AnuncioPauta = {
  adId: string;
  adNombre: string;
  conjunto: string;
  campanaId: string;
  campana: string;
  estado: string | null;
  gasto: number;
  impresiones: number;
  alcance: number;
  clics: number;
  mensajesMeta: number;
  comprasMeta: number;
};

export type MetricasPauta = {
  gasto: number;
  impresiones: number;
  clics: number;
  mensajesMeta: number;
  comprasMeta: number;
  /** Chats nuevos que llegaron por este anuncio (base del bot). */
  chats: number;
  mockups: number;
  compras: number;
  ventas: number;
  /** Costo de fabricación de los pedidos atribuidos (0 si no hay atribución). */
  fabricacion: number;
};

export type AnuncioResumen = AnuncioPauta & MetricasPauta & { activo: boolean };
export type CampanaResumen = MetricasPauta & {
  campanaId: string;
  campana: string;
  activos: number;
  anuncios: AnuncioResumen[];
};

const vacioMetricas = (): MetricasPauta => ({
  gasto: 0, impresiones: 0, clics: 0, mensajesMeta: 0, comprasMeta: 0, chats: 0, mockups: 0, compras: 0, ventas: 0, fabricacion: 0,
});

function sumar(a: MetricasPauta, b: MetricasPauta) {
  a.gasto += b.gasto;
  a.impresiones += b.impresiones;
  a.clics += b.clics;
  a.mensajesMeta += b.mensajesMeta;
  a.comprasMeta += b.comprasMeta;
  a.chats += b.chats;
  a.mockups += b.mockups;
  a.compras += b.compras;
  a.ventas += b.ventas;
  a.fabricacion += b.fabricacion;
}

export const esActivo = (estado: string | null) => estado === 'ACTIVE';

/** Compras del período atribuidas a un anuncio (último anuncio por el que entró el cliente, ventana 28 días). */
export type CompraAnuncio = { adId: string; compras: number; ventas: number; fabricacion?: number };

/**
 * Cruza lo que informa Meta por anuncio con nuestros datos. Chats y mockups: chats nuevos que entraron por el
 * anuncio. Compras y vendido: `comprasPorAnuncio` (pedidos del período atribuidos al anuncio) si viene; si no,
 * las compras de esos chats nuevos. Campañas por gasto, de mayor a menor.
 */
export function armarPauta(
  anuncios: readonly AnuncioPauta[],
  chats: readonly ChatFila[],
  comprasPorAnuncio?: readonly CompraAnuncio[],
): CampanaResumen[] {
  const atrib = comprasPorAnuncio ? new Map(comprasPorAnuncio.map((c) => [c.adId, c])) : null;
  const porAd = new Map<string, ChatFila[]>();
  for (const c of chats) {
    if (!c.adId) continue;
    const arr = porAd.get(c.adId) ?? [];
    arr.push(c);
    porAd.set(c.adId, arr);
  }
  const campanas = new Map<string, CampanaResumen>();
  for (const a of anuncios) {
    const g = resumirGrupo(porAd.get(a.adId) ?? []);
    const ad: AnuncioResumen = {
      ...a,
      activo: esActivo(a.estado),
      chats: g.total,
      mockups: g.mockups,
      compras: atrib ? (atrib.get(a.adId)?.compras ?? 0) : g.compras,
      ventas: atrib ? (atrib.get(a.adId)?.ventas ?? 0) : g.ventas,
      fabricacion: atrib ? (atrib.get(a.adId)?.fabricacion ?? 0) : 0,
    };
    const camp =
      campanas.get(a.campanaId) ??
      ({ campanaId: a.campanaId, campana: a.campana, activos: 0, anuncios: [], ...vacioMetricas() } satisfies CampanaResumen);
    camp.anuncios.push(ad);
    if (ad.activo) camp.activos++;
    sumar(camp, ad);
    campanas.set(a.campanaId, camp);
  }
  const out = [...campanas.values()];
  for (const c of out) c.anuncios.sort((x, y) => y.gasto - x.gasto);
  return out.sort((x, y) => y.gasto - x.gasto);
}

export function totalPauta(campanas: readonly CampanaResumen[]): MetricasPauta & { activos: number } {
  const t = { ...vacioMetricas(), activos: 0 };
  for (const c of campanas) {
    sumar(t, c);
    t.activos += c.activos;
  }
  return t;
}

/** División segura: null si no hay denominador (se muestra "—"). */
export function ratio(num: number, den: number): number | null {
  return den > 0 ? num / den : null;
}

// ─── Gastos y facturado del mes (mismo criterio que Economía) ─────────────

export type GastosMesInput = {
  mes: string;
  config: ControlGastosConfig;
  registros: GastoRegistro[];
  pagos: PagoUsd[];
  blueHoy: number | null;
  /** Bundle del mes cargado en Gastos (sueldos ya sumados por la edge). */
  bundle: MonthCostsBundle | null;
  legacyFixedScalar: number;
  /** Cotizaciones, por si hace falta en el futuro; la conversión ARS→USD ya viene hecha. */
  cotizaciones?: CotizacionDia[];
  /** Pesos que informó Meta Ads en el mes (antes de pasar a USD), para saber cuánto más cuesta de verdad. */
  metaArsInformado?: number;
};

export type VentasMes = {
  ventasBrutas: number;
  pedidos: number;
  costosVentas: number;
  costoRegalos: number;
  costoPruebas: number;
  costoGarantias: number;
};

/** Ventas brutas y costos de venta del mes: el mismo cálculo que la tabla mensual de Economía. */
export function ventasDelMes(orders: readonly Order[], shippingCostByOrderId: Record<string, number>, mes: string): VentasMes {
  const r: VentasMes = { ventasBrutas: 0, pedidos: 0, costosVentas: 0, costoRegalos: 0, costoPruebas: 0, costoGarantias: 0 };
  for (const order of orders) {
    if (orderBusinessMonthKey(order) !== mes) continue;
    const esVenta = ordenCuentaComoVenta(order);
    const envio = economiaEnvioImputadoArs(order, shippingCostByOrderId);
    const fab = Number(order.fabricationCostTotal || 0);
    if (esVenta) {
      r.pedidos += 1;
      r.ventasBrutas += Number(order.totalValue || 0) + envio;
    }
    if (order.orderType === 'PRUEBA') r.costoPruebas += fab;
    else if (order.orderType === 'REGALO') r.costoRegalos += fab + envio;
    else if (order.orderType === 'GARANTIA') r.costoGarantias += fab + envio;
    else {
      const fabRegalo = order.items.filter((i) => i.isGift).reduce((s, i) => s + Number(i.fabricationCostItem || 0), 0);
      r.costosVentas += Math.max(0, fab - fabRegalo);
      r.costoRegalos += fabRegalo;
    }
  }
  return r;
}

export type GastosMes = {
  total: number;
  /** Pesos reales (USD al blue + IVA + recargos, como Gastos) por cada peso que informa Meta. 1 si no hay datos. */
  factorPautaMeta: number;
  /** Fijos del mes completo (sin prorratear). */
  fijosMes: number;
  fraccionFijos: number;
  /** Desglose para la barra. */
  partes: Array<{ key: string; label: string; monto: number }>;
  auto: ValuacionMes;
  porDestino: GrupoDestino[];
  francisco: GrupoDestino | null;
  /** Mes cerrado con un único número (cierre tipo Excel). */
  resumen: boolean;
};

/**
 * Parte del mes ya transcurrida para prorratear los fijos, igual que «Mes en curso» de Economía:
 * hábiles terminados (+ hoy si es hábil) ÷ hábiles del mes. Mes ya cerrado → 1.
 */
export function fraccionFijosAHoy(habiles: { total: number; completos: number; hoyEsHabil: boolean }): number {
  if (habiles.total <= 0) return 1;
  return Math.min(1, (habiles.completos + (habiles.hoyEsHabil ? 1 : 0)) / habiles.total);
}

/**
 * Gasto operativo del mes (criterio de Economía). Con `fraccionFijos` < 1 (mes en curso) los fijos se
 * prorratean a hoy, como la «Ganancia a hoy» de Economía; el resto ya es lo gastado a hoy.
 */
export function calcularGastosMes(input: GastosMesInput, ventas: VentasMes, fraccionFijos = 1): GastosMes {
  const regs = input.registros.filter((r) => r.fecha >= input.config.fechaInicio && r.fecha.startsWith(input.mes));
  const auto = valuarMes(input.mes, regs, input.pagos.filter((p) => p.mes === input.mes), input.blueHoy, input.config);
  const conAuto = sumarGastosAutoAMeses(input.bundle ? { [input.mes]: input.bundle } : {}, { [input.mes]: auto });
  const bundle = getBundleForMonth(conAuto, input.mes);
  const resumen = isResumenMensual(bundle);
  const especiales = resumen ? 0 : ventas.costoRegalos + ventas.costoPruebas + ventas.costoGarantias;
  const fijosMes = getFixedTotalForMonth(bundle, input.legacyFixedScalar);
  const f = Math.max(0, Math.min(1, fraccionFijos));
  const total = resumen
    ? gastosOperativosParaEconomia(bundle, ventas.costosVentas, input.legacyFixedScalar)
    : gastosOperativosParaEconomia(bundle, ventas.costosVentas, input.legacyFixedScalar) - fijosMes * (1 - f) + especiales;

  const porDestino = agruparPorDestino(auto.conceptos as ConceptoValuado[]);
  const e = bundle.extras;
  const n = (v: number | undefined) => Number(v) || 0;
  const partes = resumen
    ? [{ key: 'resumen', label: 'Gasto real del mes (cierre)', monto: total }]
    : [
        { key: 'fijos', label: f < 1 ? 'Sueldos y fijos (proporcional a hoy)' : 'Sueldos y fijos', monto: fijosMes * f },
        { key: 'ventas', label: 'Costo de fabricación', monto: ventas.costosVentas + especiales },
        { key: 'publicidad', label: 'Publicidad', monto: n(e.publicidad) },
        { key: 'automatizaciones', label: 'Automatizaciones', monto: n(e.automatizaciones) },
        {
          key: 'otros',
          label: 'Envíos, impuestos y varios',
          monto: gastosExtrasSinEnvioParaEconomia(e) - n(e.automatizaciones) + gastosExtrasEnviosManual(e),
        },
      ].filter((p) => p.monto > 0);

  const metaValuado = auto.conceptos.filter((c) => c.proveedor === 'meta_ads').reduce((s, c) => s + c.ars, 0);
  const metaInformado = Number(input.metaArsInformado) || 0;
  // Meta se paga en USD: además del IVA lleva los recargos sobre USD (`otrosImpuestosUsdPct` sobre la base sin IVA).
  const recargo = 1 + input.config.otrosImpuestosUsdPct / (1 + input.config.ivaPct);
  const factorPautaMeta = metaInformado > 0 && metaValuado > 0 ? (metaValuado * recargo) / metaInformado : 1 + input.config.ivaPct;

  return {
    total,
    factorPautaMeta,
    fijosMes,
    fraccionFijos: f,
    partes,
    auto,
    porDestino,
    francisco: porDestino.find((g) => g.destino === 'francisco') ?? null,
    resumen,
  };
}

// ─── Series por día (minigráficos) ────────────────────────────────────────

/** Días YYYY-MM-DD de `desde` a `hasta`, inclusive. */
export function diasEntre(desde: string, hasta: string): string[] {
  const out: string[] = [];
  const [y, m, d] = desde.split('-').map(Number);
  for (let i = 0; i < 400; i++) {
    const f = new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10);
    if (f > hasta) break;
    out.push(f);
  }
  return out;
}

/** Suma por día (clave YYYY-MM-DD) rellenando con 0 los días sin datos. */
export function serieDiaria(
  dias: readonly string[],
  items: Iterable<{ fecha: string; valor: number }>,
): Array<{ fecha: string; valor: number }> {
  const m = new Map(dias.map((d) => [d, 0]));
  for (const it of items) if (m.has(it.fecha)) m.set(it.fecha, (m.get(it.fecha) ?? 0) + it.valor);
  return dias.map((fecha) => ({ fecha, valor: m.get(fecha) ?? 0 }));
}

// ─── Rentabilidad de la pauta (POL-108) ────────────────────────────────────

export type ParametrosRentabilidad = {
  /** Pesos reales por peso que informa Meta. */
  factorPauta: number;
  /** Fabricación ÷ facturado del mes. */
  fabPct: number;
  /** Todo lo que no es publicidad ni fabricación (sueldos, fijos, automatizaciones, varios, regalos…) ÷ facturado. */
  overheadPct: number;
  objetivo: number;
  /** Retorno (vendido ÷ gasto según Meta) para no perder plata contando solo fabricación y pauta. */
  roasEquilibrioVariable: number;
  /** Retorno para no perder plata contando también los fijos repartidos por venta. */
  roasEquilibrio: number;
  /** Retorno para llegar al objetivo de rentabilidad de Economía. */
  roasObjetivo: number;
  /** Mes (YYYY-MM) del que salen fabricación y fijos por venta, si no es el del período. */
  referencia?: string | null;
};

const roasPara = (factor: number, margenLibre: number) => (margenLibre > 0 ? factor / margenLibre : Infinity);

/**
 * Parámetros para juzgar la pauta con los costos reales del mes (decisión del dueño 2026-12-04, POL-108):
 * margen = vendido − fabricación − pauta real; ganancia real = margen − fijos repartidos por venta.
 * null si no hay ventas o el mes es un cierre resumido (sin desglose).
 */
export function parametrosRentabilidad(gastos: GastosMes, ventas: VentasMes, objetivo: number): ParametrosRentabilidad | null {
  if (gastos.resumen || ventas.ventasBrutas <= 0) return null;
  const publicidad = gastos.partes.find((p) => p.key === 'publicidad')?.monto ?? 0;
  const fabPct = ventas.costosVentas / ventas.ventasBrutas;
  const overheadPct = Math.max(0, gastos.total - publicidad - ventas.costosVentas) / ventas.ventasBrutas;
  const f = gastos.factorPautaMeta;
  return {
    factorPauta: f,
    fabPct,
    overheadPct,
    objetivo,
    roasEquilibrioVariable: roasPara(f, 1 - fabPct),
    roasEquilibrio: roasPara(f, 1 - fabPct - overheadPct),
    roasObjetivo: roasPara(f, 1 - fabPct - overheadPct - objetivo),
  };
}

/** Margen (sin fijos) y ganancia real (con fijos) de un anuncio, campaña o total. */
export function rentabilidadDe(
  m: { gasto: number; ventas: number; fabricacion: number },
  p: ParametrosRentabilidad,
): { margen: number; ganancia: number } {
  const margen = m.ventas - m.fabricacion - m.gasto * p.factorPauta;
  return { margen, ganancia: margen - m.ventas * p.overheadPct };
}

export type NivelRetorno = 'pierde' | 'ok' | 'sin_dato';

/**
 * Un anuncio sirve si deja **aporte** positivo (vendido − fabricación − pauta real): los sueldos y fijos se
 * pagan igual con o sin anuncios, así que no se le cargan (cambio del dueño 2026-12-04, POL-108).
 */
export function nivelRetorno(retorno: number | null, gasto: number, p: ParametrosRentabilidad | null): NivelRetorno {
  if (!p || retorno == null || gasto <= 0) return 'sin_dato';
  return retorno < p.roasEquilibrioVariable ? 'pierde' : 'ok';
}

export type CierreMes = {
  /** Aporte de las ventas que vinieron por anuncios de Meta (la fila Total de la pauta). */
  aportePauta: number;
  /** Aporte del resto de las ventas (directo, recompras, web sin anuncio; descuenta la otra publicidad). */
  aporteResto: number;
  /** Sueldos, fijos y demás gastos que no son publicidad ni fabricación. */
  fijos: number;
  /** Facturado − gastos: el mismo resultado que Economía. */
  resultado: number;
};

/**
 * Cuenta que cierra con Economía: aporte de la pauta + aporte del resto − fijos = resultado del mes.
 * El aporte del resto es lo que falta para llegar al aporte total (absorbe redondeos y la otra publicidad).
 */
export function cierreDelMes(gastos: GastosMes, ventas: VentasMes, aportePauta: number): CierreMes | null {
  if (gastos.resumen) return null;
  const publicidad = gastos.partes.find((p) => p.key === 'publicidad')?.monto ?? 0;
  const aporteTotal = ventas.ventasBrutas - ventas.costosVentas - publicidad;
  const fijos = gastos.total - publicidad - ventas.costosVentas;
  return { aportePauta, aporteResto: aporteTotal - aportePauta, fijos, resultado: aporteTotal - fijos };
}

// ─── Gasto de Meta con IVA (pedido del dueño 2026-12-04) ──────────────────
// Meta informa el gasto sin IVA; en el dashboard se muestra con IVA para ver lo que se paga de verdad.

/** El gasto de cada anuncio con IVA (el resto igual). */
export function anunciosConIva(anuncios: readonly AnuncioPauta[], ivaPct: number): AnuncioPauta[] {
  return anuncios.map((a) => ({ ...a, gasto: a.gasto * (1 + ivaPct) }));
}

/**
 * Pasa los parámetros de rentabilidad a "gasto con IVA": el factor (y los retornos de equilibrio y objetivo)
 * se dividen por (1 + IVA), así margen y ganancia no cuentan el IVA dos veces.
 */
export function rentabilidadSobreGastoConIva(p: ParametrosRentabilidad, ivaPct: number): ParametrosRentabilidad {
  const d = 1 + ivaPct;
  return {
    ...p,
    factorPauta: p.factorPauta / d,
    roasEquilibrioVariable: p.roasEquilibrioVariable / d,
    roasEquilibrio: p.roasEquilibrio / d,
    roasObjetivo: p.roasObjetivo / d,
  };
}
