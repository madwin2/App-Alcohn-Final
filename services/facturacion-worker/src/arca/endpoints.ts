export type ArcaEnv = 'homologacion' | 'produccion';

/** URLs oficiales de los web services (manual del desarrollador ARCA, WSAA y WSFEv1). */
export const ENDPOINTS: Record<ArcaEnv, { wsaa: string; wsfe: string; padron: string }> = {
  homologacion: {
    wsaa: 'https://wsaahomo.afip.gov.ar/ws/services/LoginCms',
    wsfe: 'https://wswhomo.afip.gov.ar/wsfev1/service.asmx',
    padron: 'https://awshomo.afip.gov.ar/sr-padron/webservices/personaServiceA5',
  },
  produccion: {
    wsaa: 'https://wsaa.afip.gov.ar/ws/services/LoginCms',
    wsfe: 'https://servicios1.afip.gov.ar/wsfev1/service.asmx',
    padron: 'https://aws.afip.gov.ar/sr-padron/webservices/personaServiceA5',
  },
};

export const WSFE_NS = 'http://ar.gov.afip.dif.FEV1/';
export const WSAA_NS = 'http://wsaa.view.sua.dvadac.desein.afip.gov';
/** Constancia de inscripción (padrón A5): nombre del servicio en WSAA y namespace. */
export const PADRON_SERVICE = 'ws_sr_constancia_inscripcion';
export const PADRON_NS = 'http://a5.soap.ws.server.puc.sr/';
