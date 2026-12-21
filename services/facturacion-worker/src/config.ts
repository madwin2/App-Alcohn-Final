import { config as loadEnv } from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { esCuitValido } from './domain/cuit.js';
import { ENDPOINTS, type ArcaEnv } from './arca/endpoints.js';
import type { Emisor } from './pdf/factura-pdf.js';

const FALTA = '[COMPLETAR]';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const workerRoot = path.resolve(__dirname, '..');

loadEnv({ path: path.join(workerRoot, '.env') });

const envSchema = z.object({
  ARCA_ENV: z.enum(['homologacion', 'produccion']).default('homologacion'),
  ARCA_CUIT: z
    .string()
    .regex(/^\d{11}$/, 'ARCA_CUIT debe tener 11 dígitos, sin guiones')
    .refine(esCuitValido, 'ARCA_CUIT tiene el dígito verificador mal'),
  ARCA_CERT_PATH: z.string().min(1).default('certs/homologacion.crt'),
  ARCA_KEY_PATH: z.string().min(1).default('certs/homologacion.key'),
  ARCA_PUNTO_VENTA: z.string().optional().default(''),
  ARCA_ALLOW_EMIT_PRODUCCION: z.string().optional().default('false'),
  ARCA_TLS_SECLEVEL: z.coerce.number().int().min(0).max(2).default(1),
  ARCA_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
  // Datos del emisor que se imprimen en el PDF
  EMISOR_NOMBRE_FANTASIA: z.string().optional().default('Alcohn'),
  EMISOR_RAZON_SOCIAL: z.string().optional().default(''),
  EMISOR_DOMICILIO: z.string().optional().default(''),
  EMISOR_IIBB: z.string().optional().default(''),
  EMISOR_INICIO_ACTIVIDADES: z.string().optional().default(''),
  EMISOR_LEMA: z.string().optional().default('Sellos para profesionales'),
  EMISOR_WEB: z.string().optional().default('alcohnsellos.com'),
});

export type ArcaConfig = {
  env: ArcaEnv;
  cuit: string;
  certPath: string;
  keyPath: string;
  /** null si no está configurado (algunos comandos no lo necesitan). */
  puntoVenta: number | null;
  allowEmitProduccion: boolean;
  tlsSeclevel: number;
  timeoutMs: number;
  wsaaUrl: string;
  wsfeUrl: string;
  padronUrl: string;
  taDir: string;
  artifactsDir: string;
  emisor: Emisor;
};

let cached: ArcaConfig | null = null;

export function loadConfig(): ArcaConfig {
  if (cached) return cached;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Configuración inválida en services/facturacion-worker/.env:\n${lines.join('\n')}`);
  }
  const e = parsed.data;
  const pv = e.ARCA_PUNTO_VENTA.trim();
  if (pv && !/^\d{1,5}$/.test(pv)) throw new Error('ARCA_PUNTO_VENTA debe ser un número (1 a 99999)');
  const resolve = (p: string) => (path.isAbsolute(p) ? p : path.join(workerRoot, p));
  cached = {
    env: e.ARCA_ENV,
    cuit: e.ARCA_CUIT,
    certPath: resolve(e.ARCA_CERT_PATH),
    keyPath: resolve(e.ARCA_KEY_PATH),
    puntoVenta: pv ? Number(pv) : null,
    allowEmitProduccion: e.ARCA_ALLOW_EMIT_PRODUCCION === 'true',
    tlsSeclevel: e.ARCA_TLS_SECLEVEL,
    timeoutMs: e.ARCA_TIMEOUT_MS,
    wsaaUrl: ENDPOINTS[e.ARCA_ENV].wsaa,
    wsfeUrl: ENDPOINTS[e.ARCA_ENV].wsfe,
    padronUrl: ENDPOINTS[e.ARCA_ENV].padron,
    taDir: path.join(workerRoot, '.ta'),
    artifactsDir: path.join(workerRoot, 'artifacts'),
    emisor: {
      nombreFantasia: e.EMISOR_NOMBRE_FANTASIA,
      razonSocial: e.EMISOR_RAZON_SOCIAL || FALTA,
      cuit: e.ARCA_CUIT,
      domicilio: e.EMISOR_DOMICILIO || FALTA,
      condicionIva: 'IVA Responsable Inscripto',
      ingresosBrutos: e.EMISOR_IIBB || FALTA,
      inicioActividades: e.EMISOR_INICIO_ACTIVIDADES || FALTA,
      lema: e.EMISOR_LEMA,
      web: e.EMISOR_WEB,
    },
  };
  return cached;
}

export function requirePuntoVenta(cfg: ArcaConfig): number {
  if (cfg.puntoVenta == null) throw new Error('Falta ARCA_PUNTO_VENTA en .env (punto de venta tipo Web Services).');
  return cfg.puntoVenta;
}

export function banner(cfg: ArcaConfig): string {
  const tag = cfg.env === 'produccion' ? '⚠️  PRODUCCIÓN (comprobantes reales)' : 'homologación (pruebas)';
  return `ARCA ${tag} · CUIT ${cfg.cuit} · WSFE ${new URL(cfg.wsfeUrl).host}`;
}
