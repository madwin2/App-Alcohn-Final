/**
 * Arma el detalle de un comprobante para FECAESolicitar a partir de datos simples.
 * Solo lógica pura (sin red) para poder testearla.
 *
 * Códigos de las tablas de ARCA (FEParamGet*). Los que usamos:
 */
export const CBTE_TIPO = {
  FACTURA_A: 1,
  NOTA_DEBITO_A: 2,
  NOTA_CREDITO_A: 3,
  FACTURA_B: 6,
  NOTA_DEBITO_B: 7,
  NOTA_CREDITO_B: 8,
} as const;

export const DOC_TIPO = { CUIT: 80, CUIL: 86, DNI: 96, CONSUMIDOR_FINAL: 99 } as const;

export const CONCEPTO = { PRODUCTOS: 1, SERVICIOS: 2, PRODUCTOS_Y_SERVICIOS: 3 } as const;

/** Alícuotas de IVA: id de ARCA → porcentaje. */
export const ALICUOTA_IVA: Record<number, number> = { 3: 0, 4: 10.5, 5: 21, 6: 27, 8: 5, 9: 2.5 };
export const IVA_21 = 5;

/**
 * Condición frente al IVA del receptor (RG 5616). Los ids válidos para cada clase
 * (A/B) se confirman con `npm run arca:parametros`; estos son los usuales.
 */
export const CONDICION_IVA_RECEPTOR = {
  RESPONSABLE_INSCRIPTO: 1,
  EXENTO: 4,
  CONSUMIDOR_FINAL: 5,
  MONOTRIBUTO: 6,
} as const;

export type Linea = {
  descripcion: string;
  /** Importe FINAL de la línea, IVA incluido (como están los precios hoy). */
  totalConIva: number;
  alicuotaId?: number; // default 21 %
  /** Solo para mostrar en el PDF (el importe que cuenta es totalConIva). Default 1. */
  cantidad?: number;
};

export type ComprobanteInput = {
  tipo: number;
  puntoVenta: number;
  numero: number;
  /** yyyy-mm-dd (fecha argentina) */
  fecha: string;
  concepto?: number;
  docTipo: number;
  docNro: string;
  condicionIvaReceptorId: number;
  lineas: Linea[];
  /** Solo para conceptos 2 y 3. yyyy-mm-dd */
  servicio?: { desde: string; hasta: string; vtoPago: string };
  /** Notas de crédito/débito: comprobante que anulan o ajustan. */
  asociado?: { tipo: number; puntoVenta: number; numero: number; cuit?: string; fecha?: string };
};

export type AlicIva = { Id: number; BaseImp: number; Importe: number };

export type DetalleCalculado = {
  impNeto: number;
  impIva: number;
  impTotal: number;
  alicuotas: AlicIva[];
};

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * Separa neto e IVA desde importes finales, agrupando por alícuota.
 * Garantiza neto + iva === total (al centavo), que es lo que valida ARCA.
 */
export function calcularImportes(lineas: Linea[]): DetalleCalculado {
  if (lineas.length === 0) throw new Error('El comprobante no tiene líneas');
  const porAlicuota = new Map<number, number>();
  for (const l of lineas) {
    if (!(l.totalConIva > 0)) throw new Error(`Importe inválido en "${l.descripcion}": ${l.totalConIva}`);
    const id = l.alicuotaId ?? IVA_21;
    if (!(id in ALICUOTA_IVA)) throw new Error(`Alícuota desconocida: ${id}`);
    porAlicuota.set(id, round2((porAlicuota.get(id) ?? 0) + l.totalConIva));
  }
  const alicuotas: AlicIva[] = [];
  for (const [id, total] of [...porAlicuota.entries()].sort((a, b) => a[0] - b[0])) {
    const pct = ALICUOTA_IVA[id];
    const base = round2(total / (1 + pct / 100));
    alicuotas.push({ Id: id, BaseImp: base, Importe: round2(total - base) });
  }
  const impNeto = round2(alicuotas.reduce((a, x) => a + x.BaseImp, 0));
  const impIva = round2(alicuotas.reduce((a, x) => a + x.Importe, 0));
  return { impNeto, impIva, impTotal: round2(impNeto + impIva), alicuotas };
}

const yyyymmdd = (iso: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) throw new Error(`Fecha inválida (yyyy-mm-dd): ${iso}`);
  return iso.replace(/-/g, '');
};

const esNota = (tipo: number) =>
  [CBTE_TIPO.NOTA_CREDITO_A, CBTE_TIPO.NOTA_CREDITO_B, CBTE_TIPO.NOTA_DEBITO_A, CBTE_TIPO.NOTA_DEBITO_B].includes(tipo as never);

export function validarComprobante(c: ComprobanteInput): void {
  const claseA = [CBTE_TIPO.FACTURA_A, CBTE_TIPO.NOTA_CREDITO_A, CBTE_TIPO.NOTA_DEBITO_A].includes(c.tipo as never);
  if (claseA && c.docTipo !== DOC_TIPO.CUIT) throw new Error('Los comprobantes A requieren CUIT del receptor (DocTipo 80)');
  if (c.docTipo === DOC_TIPO.CONSUMIDOR_FINAL && c.docNro !== '0') throw new Error('DocTipo 99 va con DocNro 0');
  if (c.docTipo !== DOC_TIPO.CONSUMIDOR_FINAL && !/^\d{7,11}$/.test(c.docNro)) throw new Error(`Documento inválido: ${c.docNro}`);
  const concepto = c.concepto ?? CONCEPTO.PRODUCTOS;
  if (concepto !== CONCEPTO.PRODUCTOS && !c.servicio) throw new Error('Servicios requieren fechas desde/hasta/vencimiento de pago');
  if (esNota(c.tipo) && !c.asociado) throw new Error('Una nota de crédito/débito necesita el comprobante asociado');
  if (!Number.isInteger(c.numero) || c.numero < 1) throw new Error(`Número de comprobante inválido: ${c.numero}`);
}

const fmt = (n: number) => n.toFixed(2);

/**
 * XML de <FECAEDetRequest>. El ORDEN de los elementos importa: sigue la secuencia del WSDL de WSFEv1.
 */
export function buildDetalleXml(c: ComprobanteInput): { xml: string; importes: DetalleCalculado } {
  validarComprobante(c);
  const imp = calcularImportes(c.lineas);
  const concepto = c.concepto ?? CONCEPTO.PRODUCTOS;
  const parts: string[] = [
    `<ar:Concepto>${concepto}</ar:Concepto>`,
    `<ar:DocTipo>${c.docTipo}</ar:DocTipo>`,
    `<ar:DocNro>${c.docNro}</ar:DocNro>`,
    `<ar:CbteDesde>${c.numero}</ar:CbteDesde>`,
    `<ar:CbteHasta>${c.numero}</ar:CbteHasta>`,
    `<ar:CbteFch>${yyyymmdd(c.fecha)}</ar:CbteFch>`,
    `<ar:ImpTotal>${fmt(imp.impTotal)}</ar:ImpTotal>`,
    `<ar:ImpTotConc>0.00</ar:ImpTotConc>`,
    `<ar:ImpNeto>${fmt(imp.impNeto)}</ar:ImpNeto>`,
    `<ar:ImpOpEx>0.00</ar:ImpOpEx>`,
    `<ar:ImpTrib>0.00</ar:ImpTrib>`,
    `<ar:ImpIVA>${fmt(imp.impIva)}</ar:ImpIVA>`,
  ];
  if (concepto !== CONCEPTO.PRODUCTOS && c.servicio) {
    parts.push(
      `<ar:FchServDesde>${yyyymmdd(c.servicio.desde)}</ar:FchServDesde>`,
      `<ar:FchServHasta>${yyyymmdd(c.servicio.hasta)}</ar:FchServHasta>`,
      `<ar:FchVtoPago>${yyyymmdd(c.servicio.vtoPago)}</ar:FchVtoPago>`,
    );
  }
  parts.push(
    `<ar:MonId>PES</ar:MonId>`,
    `<ar:MonCotiz>1</ar:MonCotiz>`,
    `<ar:CondicionIVAReceptorId>${c.condicionIvaReceptorId}</ar:CondicionIVAReceptorId>`,
  );
  if (c.asociado) {
    const a = c.asociado;
    parts.push(
      '<ar:CbtesAsoc><ar:CbteAsoc>' +
        `<ar:Tipo>${a.tipo}</ar:Tipo><ar:PtoVta>${a.puntoVenta}</ar:PtoVta><ar:Nro>${a.numero}</ar:Nro>` +
        (a.cuit ? `<ar:Cuit>${a.cuit}</ar:Cuit>` : '') +
        (a.fecha ? `<ar:CbteFch>${yyyymmdd(a.fecha)}</ar:CbteFch>` : '') +
        '</ar:CbteAsoc></ar:CbtesAsoc>',
    );
  }
  parts.push(
    '<ar:Iva>' +
      imp.alicuotas
        .map((a) => `<ar:AlicIva><ar:Id>${a.Id}</ar:Id><ar:BaseImp>${fmt(a.BaseImp)}</ar:BaseImp><ar:Importe>${fmt(a.Importe)}</ar:Importe></ar:AlicIva>`)
        .join('') +
      '</ar:Iva>',
  );
  return { xml: `<ar:FECAEDetRequest>${parts.join('')}</ar:FECAEDetRequest>`, importes: imp };
}

/** Fecha de hoy en Argentina (yyyy-mm-dd). */
export function hoyArgentina(now: Date = new Date()): string {
  return new Date(now.getTime() - 3 * 3600_000).toISOString().slice(0, 10);
}
