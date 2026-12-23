/**
 * Encuentra en el chat de WhatsApp el CUIT o DNI que dio el cliente (se lo pide el bot o un vendedor junto
 * con el mail). CUIT tiene prioridad sobre DNI. Reglas puras + una consulta a `mensajes_wa` de solo lectura.
 */
import { DOC_TIPO } from '../domain/comprobante.js';
import { esCuitValido } from '../domain/cuit.js';
import { telefonoClave } from './reglas.js';
import type { ServicioConfig } from './servicio.js';

export type MensajeChat = { direccion: 'in' | 'out'; texto: string };

export type DocumentoChat =
  | { estado: 'encontrado'; docTipo: number; docNumero: string; /** Dio más de un CUIT distinto. */ varios: boolean }
  /** Escribió 11 números como CUIT pero no pasa la verificación, y no dio otro bueno. `dni`: si además dio DNI. */
  | { estado: 'cuit_mal'; texto: string; dni: string | null }
  | null;

const SEP = '[ .\\-–/_]{0,3}';
const RE_CUIT = new RegExp(`(?<!\\d)(?:20|23|24|25|26|27|30|33|34)${SEP}\\d{2}${SEP}\\d{3}${SEP}\\d{3}${SEP}\\d(?!\\d)`, 'g');
const RE_CUIT_ROTULADO = new RegExp(`\\bcui[tl]\\b[^\\d\\n]{0,15}((?:\\d${SEP}){10}\\d)(?!\\d)`, 'gi');
const RE_DNI_ROTULADO = /\b(?:d\.?n\.?i\.?|documento)(?![a-z])[^\d\n]{0,15}(\d{1,2}[ .]?\d{3}[ .]?\d{3})(?![\d]|[.\-]\d)/gi;
/** Sin rótulo: solo 8 dígitos y solo si se lo acababan de pedir (7 dígitos se confunde con un precio). */
const RE_DNI_SUELTO = /(?<![\d$.,\-+]|\$ )([1-9]\d[.]?\d{3}[.]?\d{3})(?![\d]|[.,\-]\d)/g;

const digitos = (s: string) => s.replace(/\D/g, '');
/** El pedido del dato (bot o vendedor), no los datos para transferir, que también dicen CUIT. */
const esPedido = (t: string) => /\b(cuit|cuil|dni)\b/i.test(t) && !/\b(cbu|cvu|alias)\b/i.test(t);
/** Cuántos mensajes del cliente después del pedido se miran para un DNI sin rótulo. */
const RESPUESTAS_AL_PEDIDO = 6;

/** Mensajes en orden cronológico. `propios`: CUIT de Alcohn y Catalina; `telefono`: para no confundirlo. */
export function documentoEnChat(mensajes: MensajeChat[], propios: string[], telefono: string | null): DocumentoChat {
  const ignorar = new Set(propios.map(digitos));
  const tel = telefonoClave(telefono);
  const cuits: Array<{ numero: string; peso: number }> = [];
  let dni: { numero: string; peso: number } | null = null;
  let mal: string | null = null;
  let quedan = 0;

  for (const m of mensajes) {
    if (m.direccion === 'out') {
      if (esPedido(m.texto)) quedan = RESPUESTAS_AL_PEDIDO;
      continue;
    }
    const pedido = quedan > 0;
    if (quedan > 0) quedan--;
    const rotulado = /\bcui[tl]\b/i.test(m.texto);
    const candidatos = new Set([...m.texto.matchAll(RE_CUIT)].map((x) => digitos(x[0])));
    for (const x of m.texto.matchAll(RE_CUIT_ROTULADO)) candidatos.add(digitos(x[1]));
    for (const n of candidatos) {
      if (ignorar.has(n) || (tel && n.includes(tel))) continue;
      if (esCuitValido(n)) cuits.push({ numero: n, peso: pedido || rotulado ? 2 : 1 });
      else if (pedido || rotulado) mal = n;
    }
    const nuevoDni = (raw: string, peso: number) => {
      const n = String(Number(digitos(raw)));
      if (n.length < 7 || n.length > 8 || (tel && tel.endsWith(n))) return;
      if (!dni || peso >= dni.peso) dni = { numero: n, peso };
    };
    for (const x of m.texto.matchAll(RE_DNI_ROTULADO)) nuevoDni(x[1], 2);
    if (pedido) for (const x of m.texto.matchAll(RE_DNI_SUELTO)) nuevoDni(x[1], 1);
  }

  const dniNumero = (dni as { numero: string } | null)?.numero ?? null;
  if (cuits.length) {
    // El que dio cuando se lo pidieron (o escribió «CUIT»); entre iguales, el último.
    const max = Math.max(...cuits.map((c) => c.peso));
    const mejores = cuits.filter((c) => c.peso === max);
    return {
      estado: 'encontrado',
      docTipo: DOC_TIPO.CUIT,
      docNumero: mejores[mejores.length - 1].numero,
      varios: new Set(mejores.map((c) => c.numero)).size > 1,
    };
  }
  if (mal) return { estado: 'cuit_mal', texto: mal, dni: dniNumero };
  if (dniNumero) return { estado: 'encontrado', docTipo: DOC_TIPO.DNI, docNumero: dniNumero, varios: false };
  return null;
}

/** CUIT de la cuenta de Catalina (viaja en los datos para transferir y los clientes lo copian). */
const CUIT_CATALINA = '27459230950';
/** El dato se puede haber dado al presupuestar, antes de cargar el pedido. */
const DIAS_ANTES = 30;

export async function buscarDocumentoEnChat(
  s: ServicioConfig,
  o: { created_at: string },
  telefono: string | null,
  cuitEmisor: string,
): Promise<DocumentoChat> {
  const clave = telefonoClave(telefono);
  if (!s.bot || !clave) return null;
  const { data, error } = await s.bot
    .from('mensajes_wa')
    .select('direction, message_type, body, transcripcion')
    .in('message_type', ['text', 'audio'])
    .like('wa_id', `%${clave}`)
    .gte('message_timestamp', new Date(new Date(o.created_at).getTime() - DIAS_ANTES * 86_400_000).toISOString())
    .order('message_timestamp', { ascending: false }) // si el chat es larguísimo, lo más nuevo
    .limit(1000);
  if (error) throw error;
  const mensajes = (data ?? [])
    .reverse()
    .map((m): MensajeChat => ({
      direccion: m.direction === 'out' ? 'out' : 'in',
      texto: String((m.message_type === 'audio' ? m.transcripcion : m.body) ?? ''),
    }))
    .filter((m) => m.texto);
  return documentoEnChat(mensajes, [cuitEmisor, CUIT_CATALINA], telefono);
}
