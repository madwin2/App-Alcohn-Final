import type { ArcaConfig } from '../config.js';
import { buildDetalleXml, type ComprobanteInput, type DetalleCalculado } from '../domain/comprobante.js';
import { WSFE_NS } from './endpoints.js';
import { ArcaWsfeError, envelope, escapeXml, soapCall, toArray } from './soap.js';
import { obtenerTicket } from './wsaa.js';

type Obs = { code: number; msg: string };
const mapErr = (list: unknown): Obs[] =>
  toArray(list as any).map((e: any) => ({ code: Number(e?.Code), msg: String(e?.Msg ?? '') }));

async function call(cfg: ArcaConfig, method: string, inner: string, { auth = true } = {}) {
  let authXml = '';
  if (auth) {
    const ta = await obtenerTicket(cfg, 'wsfe');
    authXml = `<ar:Auth><ar:Token>${ta.token}</ar:Token><ar:Sign>${ta.sign}</ar:Sign><ar:Cuit>${cfg.cuit}</ar:Cuit></ar:Auth>`;
  }
  const body = await soapCall(cfg, {
    url: cfg.wsfeUrl,
    soapAction: `${WSFE_NS}${method}`,
    xml: envelope(WSFE_NS, `<ar:${method}>${authXml}${inner}</ar:${method}>`),
    dumpName: `wsfe-${method}`,
  });
  return (body as any)[`${method}Response`]?.[`${method}Result`] ?? {};
}

/** Lanza si la respuesta trae <Errors> (errores de negocio o de autenticación). */
function throwIfErrors(result: any) {
  const errs = mapErr(result?.Errors?.Err);
  if (errs.length) throw new ArcaWsfeError(errs);
}

/** Estado de los servidores. No requiere certificado: sirve para probar conectividad/TLS. */
export async function feDummy(cfg: ArcaConfig) {
  const r = await call(cfg, 'FEDummy', '', { auth: false });
  return { appServer: r.AppServer, dbServer: r.DbServer, authServer: r.AuthServer };
}

export async function ultimoAutorizado(cfg: ArcaConfig, puntoVenta: number, tipo: number): Promise<number> {
  const r = await call(cfg, 'FECompUltimoAutorizado', `<ar:PtoVta>${puntoVenta}</ar:PtoVta><ar:CbteTipo>${tipo}</ar:CbteTipo>`);
  throwIfErrors(r);
  return Number(r.CbteNro ?? 0);
}

export type ComprobanteConsultado = {
  tipo: number;
  puntoVenta: number;
  numero: number;
  fecha: string;
  docTipo: number;
  docNro: string;
  impTotal: number;
  impNeto: number;
  impIva: number;
  resultado: string;
  cae: string;
  caeVencimiento: string;
};

/** Devuelve null si el comprobante no existe (error 602 de ARCA). */
export async function consultarComprobante(
  cfg: ArcaConfig,
  puntoVenta: number,
  tipo: number,
  numero: number,
): Promise<ComprobanteConsultado | null> {
  const r = await call(
    cfg,
    'FECompConsultar',
    `<ar:FeCompConsReq><ar:CbteTipo>${tipo}</ar:CbteTipo><ar:CbteNro>${numero}</ar:CbteNro><ar:PtoVta>${puntoVenta}</ar:PtoVta></ar:FeCompConsReq>`,
  );
  const errs = mapErr(r?.Errors?.Err);
  if (errs.some((e) => e.code === 602)) return null; // "No existen datos en nuestros registros"
  if (errs.length) throw new ArcaWsfeError(errs);
  const g = r.ResultGet ?? {};
  return {
    tipo: Number(g.CbteTipo),
    puntoVenta: Number(g.PtoVta),
    numero: Number(g.CbteDesde),
    fecha: String(g.CbteFch ?? ''),
    docTipo: Number(g.DocTipo),
    docNro: String(g.DocNro ?? ''),
    impTotal: Number(g.ImpTotal),
    impNeto: Number(g.ImpNeto),
    impIva: Number(g.ImpIVA),
    resultado: String(g.Resultado ?? ''),
    cae: String(g.CodAutorizacion ?? ''),
    caeVencimiento: String(g.FchVto ?? ''),
  };
}

export type ResultadoCae = {
  resultado: 'A' | 'R' | 'P';
  cae: string | null;
  caeVencimiento: string | null;
  numero: number;
  observaciones: Obs[];
  errores: Obs[];
  importes: DetalleCalculado;
};

/** Pide el CAE de UN comprobante. No reintenta: eso lo decide `emitir` (emision.ts). */
export async function solicitarCae(cfg: ArcaConfig, c: ComprobanteInput): Promise<ResultadoCae> {
  const { xml, importes } = buildDetalleXml(c);
  const inner =
    '<ar:FeCAEReq><ar:FeCabReq>' +
    `<ar:CantReg>1</ar:CantReg><ar:PtoVta>${c.puntoVenta}</ar:PtoVta><ar:CbteTipo>${c.tipo}</ar:CbteTipo>` +
    `</ar:FeCabReq><ar:FeDetReq>${xml}</ar:FeDetReq></ar:FeCAEReq>`;
  const r = await call(cfg, 'FECAESolicitar', inner);
  const errores = mapErr(r?.Errors?.Err);
  const det = toArray(r?.FeDetResp?.FECAEDetResponse)[0] as any;
  const resultado = (det?.Resultado ?? r?.FeCabResp?.Resultado ?? 'R') as 'A' | 'R' | 'P';
  return {
    resultado,
    cae: det?.CAE ? String(det.CAE) : null,
    caeVencimiento: det?.CAEFchVto ? String(det.CAEFchVto) : null,
    numero: c.numero,
    observaciones: mapErr(det?.Observaciones?.Obs),
    errores,
    importes,
  };
}

// --- Parámetros (tablas de referencia) ---

export async function puntosDeVenta(cfg: ArcaConfig) {
  const r = await call(cfg, 'FEParamGetPtosVenta', '');
  const errs = mapErr(r?.Errors?.Err);
  // 602 = sin puntos de venta habilitados para web services
  if (errs.length && !errs.every((e) => e.code === 602)) throw new ArcaWsfeError(errs);
  return toArray(r?.ResultGet?.PtoVenta).map((p: any) => ({
    numero: Number(p.Nro),
    emisionTipo: String(p.EmisionTipo ?? ''),
    bloqueado: String(p.Bloqueado ?? ''),
    fechaBaja: String(p.FchBaja ?? ''),
  }));
}

export async function tiposComprobante(cfg: ArcaConfig) {
  const r = await call(cfg, 'FEParamGetTiposCbte', '');
  throwIfErrors(r);
  return toArray(r?.ResultGet?.CbteTipo).map((t: any) => ({ id: Number(t.Id), desc: String(t.Desc), hasta: String(t.FchHasta) }));
}

export async function condicionesIvaReceptor(cfg: ArcaConfig, clase: 'A' | 'B' | 'C' | 'M') {
  const r = await call(cfg, 'FEParamGetCondicionIvaReceptor', `<ar:ClaseCmp>${escapeXml(clase)}</ar:ClaseCmp>`);
  throwIfErrors(r);
  return toArray(r?.ResultGet?.CondicionIvaReceptor).map((c: any) => ({ id: Number(c.Id), desc: String(c.Desc) }));
}
