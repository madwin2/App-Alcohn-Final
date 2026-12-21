import https from 'node:https';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { XMLParser } from 'fast-xml-parser';
import type { ArcaConfig } from '../config.js';

export class ArcaNetworkError extends Error {
  /** true si no sabemos si ARCA procesó el pedido (timeout / conexión cortada después de enviar). */
  constructor(message: string, readonly resultadoIncierto: boolean) {
    super(message);
    this.name = 'ArcaNetworkError';
  }
}

export class ArcaSoapFault extends Error {
  constructor(readonly faultCode: string, readonly faultString: string) {
    super(`SOAP Fault ${faultCode}: ${faultString}`);
    this.name = 'ArcaSoapFault';
  }
}

/** Errores de negocio que devuelve WSFE en <Errors><Err>. */
export class ArcaWsfeError extends Error {
  constructor(readonly errores: { code: number; msg: string }[]) {
    super(errores.map((e) => `[${e.code}] ${e.msg}`).join(' · '));
    this.name = 'ArcaWsfeError';
  }
}

const agents = new Map<number, https.Agent>();

/**
 * Los servidores de ARCA negocian DH de 1024 bits, que OpenSSL 3 rechaza por defecto
 * ("dh key too small"). Bajamos el nivel de seguridad SOLO para estas conexiones.
 */
function agentFor(seclevel: number): https.Agent {
  let a = agents.get(seclevel);
  if (!a) {
    a = new https.Agent({ keepAlive: true, ciphers: `DEFAULT@SECLEVEL=${seclevel}` });
    agents.set(seclevel, a);
  }
  return a;
}

export const xmlParser = new XMLParser({
  ignoreAttributes: true,
  removeNSPrefix: true,
  parseTagValue: false, // todo como string: CAE, CUIT y números de comprobante no deben pasar por float
  trimValues: true,
});

export function escapeXml(v: string | number): string {
  return String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function envelope(ns: string, body: string): string {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ar="${ns}">` +
    `<soapenv:Header/><soapenv:Body>${body}</soapenv:Body></soapenv:Envelope>`
  );
}

/** Quita token/sign/CMS antes de guardar en artifacts/. */
export function redact(xml: string): string {
  return xml
    .replace(/(<(?:\w+:)?Token>)[^<]*(<\/)/g, '$1[REDACTADO]$2')
    .replace(/(<(?:\w+:)?Sign>)[^<]*(<\/)/g, '$1[REDACTADO]$2')
    .replace(/(<(?:\w+:)?in0>)[^<]*(<\/)/g, '$1[CMS]$2')
    .replace(/(&lt;token&gt;)[\s\S]*?(&lt;\/token&gt;)/g, '$1[REDACTADO]$2')
    .replace(/(&lt;sign&gt;)[\s\S]*?(&lt;\/sign&gt;)/g, '$1[REDACTADO]$2');
}

async function dump(cfg: ArcaConfig, name: string, request: string, response: string) {
  try {
    await mkdir(cfg.artifactsDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    await writeFile(
      path.join(cfg.artifactsDir, `${stamp}-${cfg.env}-${name}.xml`),
      `<!-- REQUEST -->\n${redact(request)}\n\n<!-- RESPONSE -->\n${redact(response)}\n`,
    );
  } catch {
    /* el dump es diagnóstico: nunca debe romper la llamada */
  }
}

function post(cfg: ArcaConfig, url: string, soapAction: string, xml: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    let sent = false;
    const req = https.request(
      url,
      {
        method: 'POST',
        agent: agentFor(cfg.tlsSeclevel),
        timeout: cfg.timeoutMs,
        headers: {
          'Content-Type': 'text/xml; charset=utf-8',
          SOAPAction: `"${soapAction}"`,
          'Content-Length': Buffer.byteLength(xml),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }));
        res.on('error', (err) => reject(new ArcaNetworkError(`Respuesta cortada: ${err.message}`, true)));
      },
    );
    req.on('timeout', () => req.destroy(new Error(`timeout de ${cfg.timeoutMs} ms`)));
    req.on('error', (err) => reject(new ArcaNetworkError(`${new URL(url).host}: ${err.message}`, sent)));
    req.end(xml, () => {
      sent = true;
    });
  });
}

/**
 * Llama a un método SOAP y devuelve el contenido de <Body> ya parseado.
 * Lanza ArcaSoapFault si ARCA responde un Fault.
 */
export async function soapCall(
  cfg: ArcaConfig,
  opts: { url: string; soapAction: string; xml: string; dumpName: string },
): Promise<Record<string, unknown>> {
  const { status, body } = await post(cfg, opts.url, opts.soapAction, opts.xml);
  await dump(cfg, opts.dumpName, opts.xml, body);
  let parsed: Record<string, any>;
  try {
    parsed = xmlParser.parse(body);
  } catch {
    throw new ArcaNetworkError(`HTTP ${status}: respuesta no es XML (${body.slice(0, 200)})`, status >= 500);
  }
  const soapBody = parsed?.Envelope?.Body;
  if (!soapBody) throw new ArcaNetworkError(`HTTP ${status}: respuesta sin SOAP Body (${body.slice(0, 200)})`, status >= 500);
  if (soapBody.Fault) {
    const f = soapBody.Fault;
    throw new ArcaSoapFault(String(f.faultcode ?? ''), String(f.faultstring ?? ''));
  }
  return soapBody;
}

export function toArray<T>(v: T | T[] | undefined | null | ''): T[] {
  if (v == null || v === '') return [];
  return Array.isArray(v) ? v : [v];
}
