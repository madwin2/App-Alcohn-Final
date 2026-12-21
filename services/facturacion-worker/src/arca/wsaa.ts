import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import forge from 'node-forge';
import type { ArcaConfig } from '../config.js';
import { WSAA_NS } from './endpoints.js';
import { ArcaSoapFault, envelope, soapCall, xmlParser } from './soap.js';

export type TicketAcceso = {
  token: string;
  sign: string;
  /** ISO */
  expiration: string;
  generation: string;
};

/** Argentina no tiene horario de verano: offset fijo -03:00. */
export function isoArgentina(d: Date): string {
  const ar = new Date(d.getTime() - 3 * 3600_000);
  return ar.toISOString().replace(/\.\d{3}Z$/, '-03:00');
}

/** Ticket de Requerimiento de Acceso (TRA) que se firma y se manda a WSAA. */
export function buildTRA(service: string, now: Date = new Date()): string {
  const gen = new Date(now.getTime() - 10 * 60_000); // tolerancia por desfase de reloj
  const exp = new Date(now.getTime() + 10 * 60_000);
  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<loginTicketRequest version="1.0"><header>' +
    `<uniqueId>${Math.floor(now.getTime() / 1000)}</uniqueId>` +
    `<generationTime>${isoArgentina(gen)}</generationTime>` +
    `<expirationTime>${isoArgentina(exp)}</expirationTime>` +
    `</header><service>${service}</service></loginTicketRequest>`
  );
}

/** Firma el TRA como CMS (PKCS#7 SignedData, contenido incluido) y lo devuelve en base64. */
export function signTRA(tra: string, certPem: string, keyPem: string): string {
  const cert = forge.pki.certificateFromPem(certPem);
  const key = forge.pki.privateKeyFromPem(keyPem);
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(tra, 'utf8');
  p7.addCertificate(cert);
  p7.addSigner({
    key,
    certificate: cert,
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: new Date() as unknown as string },
    ],
  });
  p7.sign();
  return forge.util.encode64(forge.asn1.toDer(p7.toAsn1()).getBytes());
}

export function parseLoginTicketResponse(xml: string): TicketAcceso {
  const r = xmlParser.parse(xml)?.loginTicketResponse;
  const token = r?.credentials?.token;
  const sign = r?.credentials?.sign;
  const expiration = r?.header?.expirationTime;
  if (!token || !sign || !expiration) throw new Error('WSAA: respuesta sin token/sign/expirationTime');
  return { token, sign, expiration, generation: r.header.generationTime ?? '' };
}

/** Errores frecuentes de WSAA → qué hacer. */
const PISTAS_WSAA: [RegExp, string][] = [
  [
    /alreadyAuthenticated/i,
    'Ya hay un ticket vigente para este certificado pero no está en .ta/ (¿otro proceso o se borró la carpeta?). Esperar a que venza (hasta 12 h) o usar otro certificado.',
  ],
  [/cms\.cert\.untrusted/i, 'El certificado no lo emitió ARCA para este ambiente. ¿Es el de homologación usado en producción o al revés?'],
  [/cms\.cert\.expired/i, 'El certificado venció: generar un CSR nuevo y renovarlo en ARCA.'],
  [/cms\.cert\.invalid/i, 'Certificado inválido. Si dice "fecha de generación posterior", revisar el reloj de esta máquina.'],
  [/cms\.bad|cms\.sign/i, 'La firma no coincide: ¿la clave privada (.key) es la que generó este certificado?'],
  [/coe\.notAuthorized/i, 'El certificado no está autorizado para este servicio (wsfe o ws_sr_constancia_inscripcion): asociarlo en el Administrador de Relaciones (o en WSASS en homologación).'],
  [/xml\.generationTime|xml\.expirationTime/i, 'Problema de hora: sincronizar el reloj de esta máquina.'],
];

/** Margen para no usar un ticket que vence en medio de una emisión. */
const MARGEN_MS = 10 * 60_000;

export function ticketVigente(ta: TicketAcceso | null, now: Date = new Date()): ta is TicketAcceso {
  return !!ta && new Date(ta.expiration).getTime() - MARGEN_MS > now.getTime();
}

function taFile(cfg: ArcaConfig, service: string) {
  return path.join(cfg.taDir, `${cfg.env}-${cfg.cuit}-${service}.json`);
}

async function leerTA(cfg: ArcaConfig, service: string): Promise<TicketAcceso | null> {
  try {
    return JSON.parse(await readFile(taFile(cfg, service), 'utf8')) as TicketAcceso;
  } catch {
    return null;
  }
}

async function guardarTA(cfg: ArcaConfig, service: string, ta: TicketAcceso) {
  await mkdir(cfg.taDir, { recursive: true });
  const f = taFile(cfg, service);
  await writeFile(`${f}.tmp`, JSON.stringify(ta, null, 2), { mode: 0o600 });
  await rename(`${f}.tmp`, f);
}

async function loginCms(cfg: ArcaConfig, service: string): Promise<TicketAcceso> {
  const [certPem, keyPem] = await Promise.all([
    readFile(cfg.certPath, 'utf8').catch(() => {
      throw new Error(`No se encontró el certificado en ${cfg.certPath}`);
    }),
    readFile(cfg.keyPath, 'utf8').catch(() => {
      throw new Error(`No se encontró la clave privada en ${cfg.keyPath}`);
    }),
  ]);
  const cms = signTRA(buildTRA(service), certPem, keyPem);
  const body = await soapCall(cfg, {
    url: cfg.wsaaUrl,
    soapAction: '',
    xml: envelope(WSAA_NS, `<ar:loginCms><ar:in0>${cms}</ar:in0></ar:loginCms>`),
    dumpName: `wsaa-loginCms-${service}`,
  });
  const ret = (body as any)?.loginCmsResponse?.loginCmsReturn;
  if (!ret) throw new Error('WSAA: respuesta sin loginCmsReturn');
  return parseLoginTicketResponse(String(ret));
}

/**
 * Devuelve un ticket válido para `service` (p. ej. "wsfe"), reutilizando el guardado en .ta/.
 * WSAA rechaza pedir otro mientras el anterior siga vigente (coe.alreadyAuthenticated),
 * por eso el cache en disco es obligatorio, no una optimización.
 */
export async function obtenerTicket(cfg: ArcaConfig, service = 'wsfe', opts: { forzar?: boolean } = {}): Promise<TicketAcceso> {
  if (!opts.forzar) {
    const guardado = await leerTA(cfg, service);
    if (ticketVigente(guardado)) return guardado;
  }
  try {
    const ta = await loginCms(cfg, service);
    await guardarTA(cfg, service, ta);
    return ta;
  } catch (err) {
    if (err instanceof ArcaSoapFault) {
      const pista = PISTAS_WSAA.find(([re]) => re.test(err.faultCode))?.[1];
      if (pista) throw new Error(`${err.message}\n  → ${pista}`);
    }
    throw err;
  }
}
