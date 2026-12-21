/**
 * Lee un comprobante de pago (imagen o PDF) con OpenAI y devuelve los datos que importan para facturar:
 * si es un comprobante, a quién se transfirió, cuánto y cuándo.
 */
export type LecturaComprobante = {
  esComprobante: boolean;
  titularDestino: string | null;
  cuitDestino: string | null;
  bancoDestino: string | null;
  monto: number | null;
  fecha: string | null; // yyyy-mm-dd
  confianza: number; // 0–1
};

const PROMPT = `Vas a ver una imagen o PDF que un cliente mandó por WhatsApp a un negocio argentino.
Decidí si es un comprobante de transferencia o pago (Mercado Pago, banco, billetera virtual, etc.).
Si lo es, extraé los datos de la cuenta DESTINO (quien recibe la plata), no los del que paga.
Respondé solo con JSON:
{"es_comprobante": boolean, "titular_destino": string|null, "cuit_destino": string|null,
 "banco_destino": string|null, "monto": number|null, "fecha": "yyyy-mm-dd"|null, "confianza": number}
- monto en pesos, como número sin separadores de miles (12.500,50 → 12500.5).
- confianza: 0 a 1, qué tan seguro estás de titular y monto.
- Si no es un comprobante (logo, foto, diseño, captura de chat), es_comprobante=false y el resto null.`;

export async function leerComprobante(
  archivo: { base64: string; mime: string; nombre?: string },
  opts: { apiKey: string; model: string; timeoutMs?: number },
): Promise<LecturaComprobante> {
  const esPdf = archivo.mime === 'application/pdf';
  const adjunto = esPdf
    ? { type: 'file', file: { filename: archivo.nombre ?? 'comprobante.pdf', file_data: `data:application/pdf;base64,${archivo.base64}` } }
    : { type: 'image_url', image_url: { url: `data:${archivo.mime};base64,${archivo.base64}`, detail: 'high' } };

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 60_000);
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${opts.apiKey}` },
      body: JSON.stringify({
        model: opts.model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [{ role: 'user', content: [{ type: 'text', text: PROMPT }, adjunto] }],
      }),
    });
    if (!res.ok) throw new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = JSON.parse(data.choices?.[0]?.message?.content ?? '{}') as Record<string, unknown>;
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);
    const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
    const fecha = str(raw.fecha);
    return {
      esComprobante: raw.es_comprobante === true,
      titularDestino: str(raw.titular_destino),
      cuitDestino: str(raw.cuit_destino),
      bancoDestino: str(raw.banco_destino),
      monto: num(raw.monto),
      fecha: fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : null,
      confianza: Math.max(0, Math.min(1, num(raw.confianza) ?? 0)),
    };
  } finally {
    clearTimeout(t);
  }
}

/** Tipo MIME por extensión del archivo guardado por el bot (.jpg, .png, .pdf, .bin…). */
export function mimePorRuta(ruta: string, fallback = 'image/jpeg'): string | null {
  const ext = ruta.split('.').pop()?.toLowerCase();
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'bin') return null; // documento sin tipo: se decide por los primeros bytes
  return fallback;
}

/** Detecta PDF / PNG / JPG por la firma del archivo. */
export function mimePorBytes(buf: Uint8Array): string | null {
  if (buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46) return 'application/pdf';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50) return 'image/webp';
  return null;
}
