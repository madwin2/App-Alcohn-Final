/**
 * Parámetros fiscales de Alcohn como Responsable Inscripto (PLAN_ENERO_2027.md §5–§6).
 * Se guardan versionados en `fiscal_parametros` (JSON, igual que `fabricacion_parametros`).
 * Los valores marcados en `supuestos` todavía no los confirmó el contador.
 */

/** Rubros de Gastos que pueden venir con Factura A (IVA recuperable). */
export const RUBROS_IVA = [
  { key: 'electricidad', label: 'Luz' },
  { key: 'agua', label: 'Agua' },
  { key: 'internet', label: 'Internet' },
  { key: 'alquiler', label: 'Alquiler' },
  { key: 'seguro', label: 'Seguro' },
  { key: 'contador', label: 'Contador' },
  { key: 'envios', label: 'Envíos (cargados en Gastos)' },
  { key: 'publicidad', label: 'Publicidad (Meta, Google)' },
  { key: 'automatizaciones', label: 'Automatizaciones (IA, servidores, WhatsApp)' },
  { key: 'gastos_varios', label: 'Gastos varios' },
  { key: 'remodelaciones', label: 'Remodelaciones' },
] as const;

export type RubroIvaKey = (typeof RUBROS_IVA)[number]['key'];

export type TramoGanancias = {
  /** Ganancia neta imponible anual desde la que rige el tramo. */
  desde: number;
  /** Monto fijo del tramo. */
  fijo: number;
  /** Alícuota sobre el excedente de `desde` (0–1). */
  pct: number;
};

export type AccesorioKey = 'soldador' | 'base_remachadora' | 'mango_golpe';

export type SupuestoKey = 'iibb' | 'cheque' | 'autonomos' | 'ganancias' | 'ivaServiciosDigitales';

export type ParametrosFiscales = {
  /** Primer día de ventas con IVA (fecha de la venta, D16). */
  inicioRI: string;
  /** IVA de lo que vende Alcohn: 10,5 % por el tipo de producto (dueño, 2026-12-23). */
  ivaVentasPct: number;
  /** IVA general (21 %): gastos y compras con Factura A y comisión de Openpay. No se usa para ventas. */
  ivaPct: number;
  /** Ingresos Brutos sobre la venta neta. */
  iibbPct: number;
  /** Impuesto al cheque estimado, sobre lo cobrado (final). */
  chequePct: number;
  /** Comisión neta (sin IVA) de Openpay sobre lo cobrado por link: 6,99 % cuotas + 3 % acreditación a 10 días. */
  openpayComisionPct: number;
  /** Recargo del precio link sobre transferencia (D14). */
  recargoLinkPct: number;
  /** Ventas de la app (no web) que se cobran por link, estimado. */
  linkFueraWebPct: number;
  /** Aportes de autónomos por mes (reemplazan el monotributo del dueño). */
  autonomosMensual: number;
  /** Desde enero «Monotributos» es solo lo que Alcohn paga del monotributo de Juli y Fede. Se usa al simular meses viejos. */
  monotributosEquipoMensual: number;
  /** Rubros con Factura A: lo cargado en Gastos es el total pagado y la app separa el IVA. */
  rubrosFacturaA: Record<RubroIvaKey, boolean>;
  /** Ganancia buscada por unidad de cada accesorio (después de costo e impuestos, sin IVA). */
  gananciaAccesorios: Record<AccesorioKey, number>;
  /** Nombre de la fila de Sueldos que es el sueldo del dueño (para Ganancias se suma de vuelta). */
  sueldoDuenoNombre: string;
  ganancias: {
    periodo: string;
    tramos: TramoGanancias[];
    gananciaNoImponible: number;
    deduccionEspecial: number;
    otrasDeducciones: number;
  };
  supuestos: Record<SupuestoKey, boolean>;
};

/** Escala art. 94, liquidación anual 2026 (Contablix y Calim, que citan la tabla de ARCA). */
export const TRAMOS_GANANCIAS_2026: TramoGanancias[] = [
  { desde: 0, fijo: 0, pct: 0.05 },
  { desde: 2336953.69, fijo: 116847.68, pct: 0.09 },
  { desde: 4673907.36, fijo: 327173.52, pct: 0.12 },
  { desde: 7010861.05, fijo: 607607.96, pct: 0.15 },
  { desde: 10516291.59, fijo: 1133422.54, pct: 0.19 },
  { desde: 21032583.18, fijo: 3131517.94, pct: 0.23 },
  { desde: 31548874.77, fijo: 5550265.01, pct: 0.27 },
  { desde: 47323312.16, fijo: 9809363.1, pct: 0.31 },
  { desde: 70984968.25, fijo: 17144476.49, pct: 0.35 },
];

export const DEFAULT_PARAMETROS_FISCALES: ParametrosFiscales = {
  inicioRI: '2027-01-02',
  ivaVentasPct: 0.105,
  ivaPct: 0.21,
  iibbPct: 0.015,
  chequePct: 0.012,
  openpayComisionPct: 0.0999,
  recargoLinkPct: 0.15,
  linkFueraWebPct: 0,
  autonomosMensual: 81513.48,
  monotributosEquipoMensual: 100000,
  rubrosFacturaA: {
    electricidad: true,
    agua: false,
    internet: true,
    alquiler: false,
    seguro: true,
    contador: false,
    envios: false,
    // Meta, Google e IA: se supone recuperable (dueño, 2026-12-21); falta que lo confirme el contador.
    publicidad: true,
    automatizaciones: true,
    gastos_varios: false,
    remodelaciones: false,
  },
  gananciaAccesorios: { soldador: 60000, base_remachadora: 50000, mango_golpe: 45000 },
  sueldoDuenoNombre: 'Julian Moreno',
  ganancias: {
    periodo: 'Escala y deducciones 2026 (anual)',
    tramos: TRAMOS_GANANCIAS_2026,
    gananciaNoImponible: 6019671.36,
    deduccionEspecial: 21068849.78,
    otrasDeducciones: 0,
  },
  supuestos: {
    iibb: true,
    cheque: true,
    autonomos: true,
    ganancias: true,
    ivaServiciosDigitales: true,
  },
};

function num(v: unknown, fallback: number): number {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : fallback;
}

/** Une el JSON guardado con los valores por defecto (claves faltantes o inválidas → default). */
export function mergeParametrosFiscales(raw: unknown): ParametrosFiscales {
  const d = DEFAULT_PARAMETROS_FISCALES;
  if (!raw || typeof raw !== 'object') return structuredCloneSafe(d);
  const o = raw as Record<string, unknown>;
  const rubrosRaw = (o.rubrosFacturaA ?? {}) as Record<string, unknown>;
  const rubros = { ...d.rubrosFacturaA };
  for (const { key } of RUBROS_IVA) {
    if (typeof rubrosRaw[key] === 'boolean') rubros[key] = rubrosRaw[key] as boolean;
  }
  const gRaw = (o.ganancias ?? {}) as Record<string, unknown>;
  const tramosRaw = Array.isArray(gRaw.tramos) ? (gRaw.tramos as unknown[]) : null;
  const tramos =
    tramosRaw && tramosRaw.length > 0
      ? tramosRaw
          .map((t) => {
            const r = (t ?? {}) as Record<string, unknown>;
            return { desde: num(r.desde, NaN), fijo: num(r.fijo, NaN), pct: num(r.pct, NaN) };
          })
          .filter((t) => Number.isFinite(t.desde) && Number.isFinite(t.fijo) && Number.isFinite(t.pct))
          .sort((a, b) => a.desde - b.desde)
      : d.ganancias.tramos;
  const supRaw = (o.supuestos ?? {}) as Record<string, unknown>;
  const supuestos = { ...d.supuestos };
  for (const k of Object.keys(supuestos) as SupuestoKey[]) {
    if (typeof supRaw[k] === 'boolean') supuestos[k] = supRaw[k] as boolean;
  }
  return {
    inicioRI: typeof o.inicioRI === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.inicioRI) ? o.inicioRI : d.inicioRI,
    ivaVentasPct: num(o.ivaVentasPct, d.ivaVentasPct),
    ivaPct: num(o.ivaPct, d.ivaPct),
    iibbPct: num(o.iibbPct, d.iibbPct),
    chequePct: num(o.chequePct, d.chequePct),
    openpayComisionPct: num(o.openpayComisionPct, d.openpayComisionPct),
    recargoLinkPct: num(o.recargoLinkPct, d.recargoLinkPct),
    linkFueraWebPct: num(o.linkFueraWebPct, d.linkFueraWebPct),
    autonomosMensual: num(o.autonomosMensual, d.autonomosMensual),
    monotributosEquipoMensual: num(o.monotributosEquipoMensual, d.monotributosEquipoMensual),
    rubrosFacturaA: rubros,
    gananciaAccesorios: (() => {
      const g = (o.gananciaAccesorios ?? {}) as Record<string, unknown>;
      return {
        soldador: num(g.soldador, d.gananciaAccesorios.soldador),
        base_remachadora: num(g.base_remachadora, d.gananciaAccesorios.base_remachadora),
        mango_golpe: num(g.mango_golpe, d.gananciaAccesorios.mango_golpe),
      };
    })(),
    sueldoDuenoNombre: typeof o.sueldoDuenoNombre === 'string' ? o.sueldoDuenoNombre : d.sueldoDuenoNombre,
    ganancias: {
      periodo: typeof gRaw.periodo === 'string' ? gRaw.periodo : d.ganancias.periodo,
      tramos: tramos.length > 0 ? tramos : d.ganancias.tramos,
      gananciaNoImponible: num(gRaw.gananciaNoImponible, d.ganancias.gananciaNoImponible),
      deduccionEspecial: num(gRaw.deduccionEspecial, d.ganancias.deduccionEspecial),
      otrasDeducciones: num(gRaw.otrasDeducciones, d.ganancias.otrasDeducciones),
    },
    supuestos,
  };
}

function structuredCloneSafe<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** `YYYY-MM` del primer mes con IVA. */
export function mesInicioRI(p: ParametrosFiscales): string {
  return p.inicioRI.slice(0, 7);
}

/** True si una venta con esa fecha de negocio (YYYY-MM-DD) lleva IVA. */
export function ventaLlevaIva(fechaVenta: string, p: ParametrosFiscales): boolean {
  return fechaVenta.slice(0, 10) >= p.inicioRI;
}

/** IVA contenido en un precio final (con 10,5 %: precio × 10,5/110,5). */
export function ivaContenido(precioFinal: number, ivaPct: number): number {
  return precioFinal - precioFinal / (1 + ivaPct);
}
