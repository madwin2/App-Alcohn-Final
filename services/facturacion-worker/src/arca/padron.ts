/**
 * Consulta de CUIT en el padrón de ARCA (constancia de inscripción, servicio ws_sr_constancia_inscripcion,
 * método getPersona_v2). Devuelve nombre, domicilio fiscal y condición frente al IVA, para decidir
 * Factura A o B sin depender de lo que diga el cliente.
 */
import type { ArcaConfig } from '../config.js';
import { CONDICION_IVA_RECEPTOR } from '../domain/comprobante.js';
import { esCuitValido } from '../domain/cuit.js';
import { PADRON_NS, PADRON_SERVICE } from './endpoints.js';
import { ArcaSoapFault, envelope, escapeXml, soapCall, toArray } from './soap.js';
import { obtenerTicket } from './wsaa.js';

/** Impuestos del padrón que definen la condición de IVA. */
const IMPUESTO = { MONOTRIBUTO: 20, IVA: 30, IVA_EXENTO: 32 } as const;

export type ConstanciaCuit =
  | {
      estado: 'ok';
      cuit: string;
      nombre: string;
      domicilio: string | null;
      condicionIvaId: number;
      /** Para mostrar: "Responsable Inscripto", "Monotributo", … */
      condicionTexto: string;
    }
  /** El CUIT existe pero ARCA no da la constancia (p. ej. falta el domicilio fiscal electrónico): no se sabe la condición de IVA. */
  | { estado: 'sin_constancia'; cuit: string; nombre: string; motivo: string }
  /** No existe, está inactiva o el número está mal: hay que pedirle el dato de nuevo al cliente. */
  | { estado: 'invalido'; cuit: string; motivo: string };

const TEXTO_CONDICION: Record<number, string> = {
  [CONDICION_IVA_RECEPTOR.RESPONSABLE_INSCRIPTO]: 'Responsable Inscripto',
  [CONDICION_IVA_RECEPTOR.EXENTO]: 'IVA Exento',
  [CONDICION_IVA_RECEPTOR.CONSUMIDOR_FINAL]: 'Consumidor Final',
  [CONDICION_IVA_RECEPTOR.MONOTRIBUTO]: 'Monotributo',
};

const limpio = (v: unknown) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());

/** Lógica pura: arma el resultado a partir de <personaReturn> ya parseado. */
export function interpretarPersona(cuit: string, p: any): ConstanciaCuit {
  const g = p?.datosGenerales;
  const errorConstancia = p?.errorConstancia;
  if (!g && !errorConstancia) return { estado: 'invalido', cuit, motivo: 'ARCA no devolvió datos para ese CUIT' };

  const fuenteNombre = g ?? errorConstancia;
  const nombre =
    limpio(fuenteNombre?.razonSocial) || [limpio(fuenteNombre?.apellido), limpio(fuenteNombre?.nombre)].filter(Boolean).join(' ');
  if (g && limpio(g.estadoClave) && limpio(g.estadoClave).toUpperCase() !== 'ACTIVO') {
    return { estado: 'invalido', cuit, motivo: `El CUIT figura ${limpio(g.estadoClave).toLowerCase()} en ARCA` };
  }
  if (!nombre) return { estado: 'invalido', cuit, motivo: 'ARCA no devolvió el nombre de ese CUIT' };

  const errores = (e: any) => toArray(e?.error).map(limpio).filter(Boolean);
  if (!g) return { estado: 'sin_constancia', cuit, nombre, motivo: errores(errorConstancia).join(' · ') || 'sin detalle' };

  const d = g.domicilioFiscal;
  const domicilio =
    [limpio(d?.direccion), limpio(d?.localidad), limpio(d?.descripcionProvincia)].filter(Boolean).join(', ') || null;

  const idsGeneral = toArray(p?.datosRegimenGeneral?.impuesto).map((i: any) => Number(i?.idImpuesto));
  const idsMono = toArray(p?.datosMonotributo?.impuesto).map((i: any) => Number(i?.idImpuesto));
  const esMonotributo = idsMono.includes(IMPUESTO.MONOTRIBUTO) || !!p?.datosMonotributo?.categoriaMonotributo;

  let condicionIvaId: number = CONDICION_IVA_RECEPTOR.CONSUMIDOR_FINAL;
  if (esMonotributo) condicionIvaId = CONDICION_IVA_RECEPTOR.MONOTRIBUTO;
  else if (idsGeneral.includes(IMPUESTO.IVA)) condicionIvaId = CONDICION_IVA_RECEPTOR.RESPONSABLE_INSCRIPTO;
  else if (idsGeneral.includes(IMPUESTO.IVA_EXENTO)) condicionIvaId = CONDICION_IVA_RECEPTOR.EXENTO;

  // Sin impuestos a la vista pero con errores al leer el régimen: tampoco se sabe.
  const errRegimen = [p?.errorConstancia, p?.errorRegimenGeneral, p?.errorMonotributo].flatMap(errores);
  if (condicionIvaId === CONDICION_IVA_RECEPTOR.CONSUMIDOR_FINAL && errRegimen.length) {
    return { estado: 'sin_constancia', cuit, nombre, motivo: errRegimen.join(' · ') };
  }

  return { estado: 'ok', cuit, nombre, domicilio, condicionIvaId, condicionTexto: TEXTO_CONDICION[condicionIvaId] };
}

/**
 * Consulta un CUIT. Lanza si ARCA no responde o el certificado no está autorizado (eso no es culpa del
 * cliente: quien llama decide seguir con los datos que había).
 */
export async function consultarCuit(cfg: ArcaConfig, cuitRaw: string): Promise<ConstanciaCuit> {
  const cuit = cuitRaw.replace(/\D/g, '');
  if (!esCuitValido(cuit)) return { estado: 'invalido', cuit, motivo: 'El CUIT tiene un número mal (no pasa la verificación)' };
  const ta = await obtenerTicket(cfg, PADRON_SERVICE);
  try {
    const body = await soapCall(cfg, {
      url: cfg.padronUrl,
      soapAction: '',
      xml: envelope(
        PADRON_NS,
        `<ar:getPersona_v2><token>${ta.token}</token><sign>${ta.sign}</sign>` +
          `<cuitRepresentada>${cfg.cuit}</cuitRepresentada><idPersona>${escapeXml(cuit)}</idPersona></ar:getPersona_v2>`,
      ),
      dumpName: 'padron-getPersona_v2',
    });
    return interpretarPersona(cuit, (body as any)?.getPersona_v2Response?.personaReturn);
  } catch (err) {
    if (err instanceof ArcaSoapFault && /no existe persona/i.test(err.faultString)) {
      return { estado: 'invalido', cuit, motivo: 'Ese CUIT no existe en ARCA' };
    }
    throw err;
  }
}
