export type ArcaEnv = 'homologacion' | 'produccion';

/** URLs oficiales de los web services (manual del desarrollador ARCA, WSAA y WSFEv1). */
export const ENDPOINTS: Record<ArcaEnv, { wsaa: string; wsfe: string }> = {
  homologacion: {
    wsaa: 'https://wsaahomo.afip.gov.ar/ws/services/LoginCms',
    wsfe: 'https://wswhomo.afip.gov.ar/wsfev1/service.asmx',
  },
  produccion: {
    wsaa: 'https://wsaa.afip.gov.ar/ws/services/LoginCms',
    wsfe: 'https://servicios1.afip.gov.ar/wsfev1/service.asmx',
  },
};

export const WSFE_NS = 'http://ar.gov.afip.dif.FEV1/';
export const WSAA_NS = 'http://wsaa.view.sua.dvadac.desein.afip.gov';
