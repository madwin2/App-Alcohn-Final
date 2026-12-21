/**
 * Reglas puras de la tanda de facturación (PLAN_ENERO_2027.md §3). Sin red ni base: se prueban solas.
 */
import { CBTE_TIPO, CONDICION_IVA_RECEPTOR, DOC_TIPO, type Linea } from '../domain/comprobante.js';

/** Últimos 10 dígitos (característica + número), para cruzar teléfonos con o sin +54 / 9 / 0 / 15. */
export function telefonoClave(t: string | null | undefined): string | null {
  const d = String(t ?? '').replace(/\D/g, '');
  if (d.length < 10) return null;
  return d.slice(-10);
}

export function normTexto(s: string | null | undefined): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Pagos del envío (link de Andreani, Correo, etc.): los paga el cliente aparte y no son la venta. */
const DESTINOS_ENVIO = ['andreani', 'correo argentino', 'correo oficial', 'via cargo', 'oca ', 'dhl'];
export function esPagoDeEnvio(titular: string | null | undefined): boolean {
  const t = ` ${normTexto(titular)} `;
  return DESTINOS_ENVIO.some((d) => t.includes(` ${d.trim()} `) || t.includes(` ${d.trim()}`));
}

export type CuentaCobro = { titular: string; patrones: string[]; seFactura: boolean };
export type CuentaComprobante = 'alcohn' | 'hermana' | 'otra' | 'desconocida';

/** A qué cuenta fue un pago según el titular que leyó la IA. */
export function cuentaPorTitular(titular: string | null | undefined, cuentas: CuentaCobro[]): CuentaComprobante {
  const t = normTexto(titular);
  if (!t) return 'desconocida';
  for (const c of cuentas) {
    const pats = [c.titular, ...c.patrones].map(normTexto).filter(Boolean);
    if (pats.some((p) => t.includes(p) || p.includes(t))) return c.seFactura ? 'alcohn' : 'hermana';
  }
  return 'otra';
}

export type ComprobanteLeido = {
  esComprobante: boolean;
  cuenta: CuentaComprobante;
  monto: number | null;
  confianza: number;
};

export type DecisionCuenta = {
  cuenta: 'alcohn' | 'hermana' | 'mixta' | 'sin_confirmar' | 'web';
  detalle: string;
  /** Lo que se puede facturar con seguridad sin que Julián revise. */
  lista: boolean;
};

const fmt = (n: number) => `$ ${Math.round(n).toLocaleString('es-AR')}`;

/**
 * Decide a qué cuenta pagó el cliente con los comprobantes leídos.
 * - Pago web con Openpay / Mercado Pago → entra a Alcohn.
 * - Todo a Alcohn y cubre ≥ 95 % del total → lista.
 * - Todo a la hermana → no se factura.
 * - Mezcla, montos que no cierran, confianza baja u otros titulares → sin confirmar (revisa Julián).
 */
export function decidirCuenta(comprobantes: ComprobanteLeido[], total: number, pagoWebLink: boolean): DecisionCuenta {
  if (pagoWebLink) return { cuenta: 'web', detalle: 'Pagó por link en la web (entra a la cuenta de Alcohn)', lista: true };
  const validos = comprobantes.filter((c) => c.esComprobante);
  if (!validos.length) return { cuenta: 'sin_confirmar', detalle: 'No se encontraron comprobantes en el chat', lista: false };
  const suma = (k: CuentaComprobante) => validos.filter((c) => c.cuenta === k).reduce((s, c) => s + (c.monto ?? 0), 0);
  const aAlcohn = suma('alcohn');
  const aHermana = suma('hermana');
  const otras = validos.filter((c) => c.cuenta === 'otra' || c.cuenta === 'desconocida').length;
  const dudosos = validos.some((c) => c.confianza < 0.7);
  if (aHermana > 0 && aAlcohn === 0 && otras === 0) {
    return { cuenta: 'hermana', detalle: `Pagó ${fmt(aHermana)} a la cuenta de Catalina Moreno`, lista: true };
  }
  if (aHermana > 0 && aAlcohn > 0) {
    return { cuenta: 'mixta', detalle: `${fmt(aAlcohn)} a Alcohn y ${fmt(aHermana)} a Catalina`, lista: false };
  }
  if (aAlcohn > 0 && otras === 0 && !dudosos && aAlcohn >= total * 0.95) {
    return { cuenta: 'alcohn', detalle: `Pagó ${fmt(aAlcohn)} a la cuenta de Alcohn`, lista: true };
  }
  const partes = [
    aAlcohn > 0 ? `${fmt(aAlcohn)} a Alcohn` : null,
    otras > 0 ? `${otras} comprobante(s) con otro titular o ilegible` : null,
    aAlcohn > 0 && aAlcohn < total * 0.95 ? `falta ${fmt(total - aAlcohn)} para el total` : null,
    dudosos ? 'lectura dudosa' : null,
  ].filter(Boolean);
  return { cuenta: 'sin_confirmar', detalle: partes.join(' · ') || 'Revisar comprobantes', lista: false };
}

export type ItemVenta = {
  itemType: string | null;
  tipo: string | null;
  diseno: string | null;
  valor: number;
  esRegalo: boolean;
  anchoCm: number | null;
  largoCm: number | null;
};

function descripcionItem(it: ItemVenta): string {
  const t = (it.itemType ?? 'SELLO').toUpperCase();
  if (t === 'SOLDADOR') return 'Soldador eléctrico para sellos';
  if (t === 'MANGO_GOLPE') return 'Mango de golpe';
  if (t === 'BASE_REMACHADORA') return 'Base remachadora';
  if (t === 'ABECEDARIO') return 'Abecedario de bronce';
  const medida = it.anchoCm && it.largoCm ? ` ${fmtCm(Math.max(it.anchoCm, it.largoCm))} × ${fmtCm(Math.min(it.anchoCm, it.largoCm))} cm` : '';
  return `Sello de bronce personalizado${medida}`;
}

const fmtCm = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');

/** Líneas de la factura: cada ítem vendido (sin regalos) + el envío por Correo si se cobró. Precios finales con IVA. */
export function armarLineas(items: ItemVenta[], envio: { monto: number; empresa: string | null; servicio: string | null }): Linea[] {
  const lineas: Linea[] = items
    .filter((it) => !it.esRegalo && it.valor > 0)
    .map((it) => ({ descripcion: descripcionItem(it), totalConIva: Math.round(it.valor * 100) / 100, cantidad: 1 }));
  if (envio.monto > 0) {
    const donde = envio.servicio ? ` a ${envio.servicio.toLowerCase()}` : '';
    lineas.push({ descripcion: `Envío ${envio.empresa ?? ''}${donde}`.replace(/\s+/g, ' ').trim(), totalConIva: envio.monto, cantidad: 1 });
  }
  return lineas;
}

export type DatosFiscales = {
  docTipo: number;
  docNumero: string;
  nombre: string;
  condicionIvaId: number;
  domicilio: string | null;
};

/** Factura A solo a Responsable Inscripto con CUIT; el resto B. */
export function tipoComprobante(r: DatosFiscales | null): number {
  if (r && r.docTipo === DOC_TIPO.CUIT && r.condicionIvaId === CONDICION_IVA_RECEPTOR.RESPONSABLE_INSCRIPTO) return CBTE_TIPO.FACTURA_A;
  return CBTE_TIPO.FACTURA_B;
}

/** DNI de los datos de envío → consumidor final identificado. */
export function receptorDesdeEnvio(d: { dni: string | null; nombre: string | null; apellido: string | null; domicilio: string | null; localidad: string | null }): DatosFiscales | null {
  const dni = String(d.dni ?? '').replace(/\D/g, '');
  if (dni.length < 7 || dni.length > 8) return null;
  const nombre = [d.nombre, d.apellido].filter(Boolean).join(' ').trim();
  if (!nombre) return null;
  return {
    docTipo: DOC_TIPO.DNI,
    docNumero: dni,
    nombre,
    condicionIvaId: CONDICION_IVA_RECEPTOR.CONSUMIDOR_FINAL,
    domicilio: [d.domicilio, d.localidad].filter(Boolean).join(', ') || null,
  };
}
