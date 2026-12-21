import { describe, expect, it } from 'vitest';
import forge from 'node-forge';
import { buildTRA, isoArgentina, parseLoginTicketResponse, signTRA, ticketVigente } from './wsaa.js';
import { redact, xmlParser } from './soap.js';

describe('TRA', () => {
  it('arma el ticket con ventana de ±10 min en hora argentina', () => {
    const tra = buildTRA('wsfe', new Date('2026-12-01T15:00:00Z'));
    expect(tra).toContain('<service>wsfe</service>');
    expect(tra).toContain('<generationTime>2026-12-01T11:50:00-03:00</generationTime>');
    expect(tra).toContain('<expirationTime>2026-12-01T12:10:00-03:00</expirationTime>');
    expect(isoArgentina(new Date('2026-12-01T00:00:00Z'))).toBe('2026-11-30T21:00:00-03:00');
  });
});

describe('signTRA', () => {
  it('produce un CMS firmado que contiene el TRA y el certificado', () => {
    const keys = forge.pki.rsa.generateKeyPair(1024);
    const cert = forge.pki.createCertificate();
    cert.publicKey = keys.publicKey;
    cert.serialNumber = '01';
    cert.validity.notBefore = new Date(Date.now() - 86400_000);
    cert.validity.notAfter = new Date(Date.now() + 86400_000);
    cert.setSubject([{ shortName: 'CN', value: 'test' }]);
    cert.setIssuer([{ shortName: 'CN', value: 'test' }]);
    cert.sign(keys.privateKey, forge.md.sha256.create());

    const tra = buildTRA('wsfe');
    const b64 = signTRA(tra, forge.pki.certificateToPem(cert), forge.pki.privateKeyToPem(keys.privateKey));
    const msg = forge.pkcs7.messageFromAsn1(forge.asn1.fromDer(forge.util.decode64(b64))) as forge.pkcs7.PkcsSignedData;
    expect(msg.certificates).toHaveLength(1);
    expect((msg as any).rawCapture.content.value[0].value).toBe(tra);
  });
});

describe('respuesta de WSAA', () => {
  const ticketXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><loginTicketResponse version="1.0"><header><source>CN=wsaahomo</source>' +
    '<destination>SERIALNUMBER=CUIT 20111111112, CN=alcohn</destination><uniqueId>1</uniqueId>' +
    '<generationTime>2026-12-01T11:50:00.000-03:00</generationTime><expirationTime>2026-12-01T23:50:00.000-03:00</expirationTime></header>' +
    '<credentials><token>PD94bWwg</token><sign>c2lnbg==</sign></credentials></loginTicketResponse>';

  it('extrae token, sign y vencimiento', () => {
    const ta = parseLoginTicketResponse(ticketXml);
    expect(ta).toMatchObject({ token: 'PD94bWwg', sign: 'c2lnbg==', expiration: '2026-12-01T23:50:00.000-03:00' });
  });

  it('desescapa el loginCmsReturn que viene dentro del SOAP', () => {
    const soap =
      '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Body><loginCmsResponse xmlns="http://wsaa.view.sua.dvadac.desein.afip.gov">' +
      `<loginCmsReturn>${ticketXml.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</loginCmsReturn></loginCmsResponse></soapenv:Body></soapenv:Envelope>`;
    const ret = xmlParser.parse(soap).Envelope.Body.loginCmsResponse.loginCmsReturn;
    expect(parseLoginTicketResponse(String(ret)).token).toBe('PD94bWwg');
  });

  it('considera vencido un ticket a menos de 10 min de expirar', () => {
    const ta = parseLoginTicketResponse(ticketXml);
    expect(ticketVigente(ta, new Date('2026-12-02T02:00:00Z'))).toBe(true); // 23:00 AR
    expect(ticketVigente(ta, new Date('2026-12-02T02:45:00Z'))).toBe(false); // 23:45 AR
    expect(ticketVigente(null)).toBe(false);
  });
});

describe('redact', () => {
  it('no deja token ni sign en los dumps', () => {
    const out = redact('<ar:Auth><ar:Token>SECRETO</ar:Token><ar:Sign>FIRMA</ar:Sign><ar:Cuit>1</ar:Cuit></ar:Auth>&lt;token&gt;X&lt;/token&gt;');
    expect(out).not.toMatch(/SECRETO|FIRMA|&lt;token&gt;X/);
  });
});
