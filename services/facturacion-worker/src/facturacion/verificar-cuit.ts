/**
 * Verifica en ARCA el CUIT que dio el cliente y corrige los datos fiscales (nombre, domicilio y condición
 * de IVA, que define Factura A o B). El bot solo guarda el número: acá se decide todo.
 */
import { loadConfig } from '../config.js';
import { consultarCuit, type ConstanciaCuit } from '../arca/padron.js';
import { CONDICION_IVA_RECEPTOR, DOC_TIPO } from '../domain/comprobante.js';
import type { DatosFiscales } from './reglas.js';
import { log, type ServicioConfig } from './servicio.js';

/** Una verificación hecha hace menos de esto no se repite. */
const VIGENCIA_DIAS = 30;

export type Verificacion = {
  receptor: DatosFiscales | null;
  /** Para la pantalla Facturas (columna notas). */
  nota: string | null;
  /** Datos a guardar en clientes_fiscales (null = no tocar). */
  guardar: DatosFiscales | null;
};

/** DNI dentro de un CUIL/CUIT de persona (20/23/24/27-DNI-dígito). */
export function dniDeCuit(cuit: string): string | null {
  const d = cuit.replace(/\D/g, '');
  if (d.length !== 11 || !/^(20|23|24|27)$/.test(d.slice(0, 2))) return null;
  return String(Number(d.slice(2, 10)));
}

/** Lógica pura: qué receptor queda según lo que respondió ARCA. */
export function receptorSegunPadron(declarado: DatosFiscales, c: ConstanciaCuit): Verificacion {
  if (c.estado === 'ok') {
    const receptor: DatosFiscales = {
      docTipo: DOC_TIPO.CUIT,
      docNumero: c.cuit,
      nombre: c.nombre,
      condicionIvaId: c.condicionIvaId,
      domicilio: c.domicilio ?? declarado.domicilio,
    };
    return { receptor, nota: `CUIT verificado en ARCA: ${c.condicionTexto}`, guardar: receptor };
  }
  if (c.estado === 'sin_constancia') {
    // No se guarda como verificado: se vuelve a consultar en la próxima venta.
    return {
      receptor: { ...declarado, docNumero: c.cuit, nombre: c.nombre },
      nota: `ARCA no informa la condición de IVA de este CUIT: confirmala antes de aprobar. Motivo: ${c.motivo}`,
      guardar: null,
    };
  }
  // CUIL de una persona sin inscripción (no figura en el padrón): se factura B a su DNI.
  const dni = c.motivo.includes('no existe') ? dniDeCuit(c.cuit) : null;
  if (dni && declarado.nombre.trim()) {
    return {
      receptor: { docTipo: DOC_TIPO.DNI, docNumero: dni, nombre: declarado.nombre, condicionIvaId: CONDICION_IVA_RECEPTOR.CONSUMIDOR_FINAL, domicilio: declarado.domicilio },
      nota: `El ${c.cuit} no figura inscripto en ARCA: va como consumidor final con DNI ${dni}`,
      guardar: null,
    };
  }
  return { receptor: null, nota: `CUIT ${c.cuit}: ${c.motivo}. Hay que pedirle el dato de nuevo.`, guardar: null };
}

/**
 * Verifica el receptor si tiene CUIT. Si ARCA no responde, sigue con lo declarado y lo avisa en la nota.
 * `verificadoAt`: cuándo se verificó por última vez (clientes_fiscales con fuente 'padron').
 */
export async function verificarReceptor(
  s: ServicioConfig,
  clienteId: string | null,
  declarado: DatosFiscales | null,
  verificadoAt: string | null = null,
): Promise<Verificacion> {
  if (!declarado || (declarado.docTipo !== DOC_TIPO.CUIT && declarado.docTipo !== DOC_TIPO.CUIL)) {
    return { receptor: declarado, nota: null, guardar: null };
  }
  if (verificadoAt && Date.now() - new Date(verificadoAt).getTime() < VIGENCIA_DIAS * 86_400_000) {
    return { receptor: declarado, nota: 'CUIT verificado en ARCA', guardar: null };
  }
  let v: Verificacion;
  try {
    v = receptorSegunPadron(declarado, await consultarCuit(loadConfig(), declarado.docNumero));
  } catch (err) {
    const msg = err instanceof Error ? err.message.split('\n')[0] : String(err);
    log(`no se pudo verificar el CUIT ${declarado.docNumero} en ARCA:`, msg);
    return { receptor: declarado, nota: `No se pudo verificar el CUIT en ARCA (${msg.slice(0, 120)}): revisá la condición de IVA`, guardar: null };
  }
  if (v.guardar && clienteId) {
    const g = v.guardar;
    await s.app.from('clientes_fiscales').update({ es_predeterminado: false }).eq('cliente_id', clienteId).neq('doc_numero', g.docNumero);
    const { error } = await s.app.from('clientes_fiscales').upsert(
      {
        cliente_id: clienteId,
        doc_tipo: g.docTipo,
        doc_numero: g.docNumero,
        razon_social: g.nombre,
        condicion_iva_id: g.condicionIvaId,
        domicilio: g.domicilio,
        fuente: 'padron',
        es_predeterminado: true,
      },
      { onConflict: 'cliente_id,doc_numero' },
    );
    if (error) log(`no se pudieron guardar los datos de ARCA del cliente ${clienteId}:`, error.message);
  }
  return v;
}
