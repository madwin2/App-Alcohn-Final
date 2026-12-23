import { describe, expect, it } from 'vitest';
import { interpretarPersona } from './padron.js';
import { dniDeCuit, receptorSegunPadron } from '../facturacion/verificar-cuit.js';
import { xmlParser } from './soap.js';

const generales = {
  apellido: 'PEREZ',
  nombre: 'JUAN',
  estadoClave: 'ACTIVO',
  domicilioFiscal: { direccion: 'SAN MARTIN 123', localidad: 'MAR DEL PLATA', descripcionProvincia: 'BUENOS AIRES' },
};

describe('interpretarPersona', () => {
  it('Responsable Inscripto (impuesto 30)', () => {
    const r = interpretarPersona('20111111112', {
      datosGenerales: { ...generales, razonSocial: 'PEREZ SA' },
      datosRegimenGeneral: { impuesto: [{ idImpuesto: '10' }, { idImpuesto: '30' }] },
    });
    expect(r).toMatchObject({ estado: 'ok', nombre: 'PEREZ SA', condicionIvaId: 1, domicilio: 'SAN MARTIN 123, MAR DEL PLATA, BUENOS AIRES' });
  });

  it('Monotributo gana aunque figure otro impuesto', () => {
    const r = interpretarPersona('20111111112', {
      datosGenerales: generales,
      datosMonotributo: { impuesto: { idImpuesto: '20' }, categoriaMonotributo: { descripcionCategoria: 'A LOCACIONES' } },
    });
    expect(r).toMatchObject({ estado: 'ok', nombre: 'PEREZ JUAN', condicionIvaId: 6, condicionTexto: 'Monotributo' });
  });

  it('Exento (32) y sin impuestos → consumidor final', () => {
    expect(interpretarPersona('1', { datosGenerales: generales, datosRegimenGeneral: { impuesto: { idImpuesto: '32' } } })).toMatchObject({ condicionIvaId: 4 });
    expect(interpretarPersona('1', { datosGenerales: generales })).toMatchObject({ condicionIvaId: 5 });
  });

  it('solo errorConstancia: no inventa la condición de IVA', () => {
    const r = interpretarPersona('1', { errorConstancia: { apellido: 'GOMEZ', nombre: 'ANA', error: 'pendiente la constitución del domicilio fiscal electrónico' } });
    expect(r).toMatchObject({ estado: 'sin_constancia', nombre: 'GOMEZ ANA' });
    expect(r).not.toHaveProperty('condicionIvaId');
  });

  it('error al leer el régimen y sin impuestos: tampoco la inventa', () => {
    expect(interpretarPersona('1', { datosGenerales: generales, errorRegimenGeneral: { error: 'x' } }).estado).toBe('sin_constancia');
  });

  it('clave inactiva o sin datos → inválido', () => {
    expect(interpretarPersona('1', { datosGenerales: { ...generales, estadoClave: 'INACTIVO' } }).estado).toBe('invalido');
    expect(interpretarPersona('1', undefined).estado).toBe('invalido');
  });

  it('lee la respuesta SOAP real', () => {
    const xml = `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><ns2:getPersona_v2Response xmlns:ns2="http://a5.soap.ws.server.puc.sr/"><personaReturn><datosGenerales><estadoClave>ACTIVO</estadoClave><razonSocial>ACME SRL</razonSocial></datosGenerales><datosRegimenGeneral><impuesto><idImpuesto>30</idImpuesto></impuesto></datosRegimenGeneral></personaReturn></ns2:getPersona_v2Response></soap:Body></soap:Envelope>`;
    const p = xmlParser.parse(xml).Envelope.Body.getPersona_v2Response.personaReturn;
    expect(interpretarPersona('30111111118', p)).toMatchObject({ estado: 'ok', nombre: 'ACME SRL', condicionIvaId: 1 });
  });
});

describe('receptorSegunPadron', () => {
  const declarado = { docTipo: 80, docNumero: '20301234565', nombre: 'Juan Perez', condicionIvaId: 1, domicilio: null };

  it('usa lo de ARCA aunque el cliente haya dicho otra cosa', () => {
    const v = receptorSegunPadron(declarado, { estado: 'ok', cuit: '20301234565', nombre: 'PEREZ JUAN', domicilio: 'X 1', condicionIvaId: 6, condicionTexto: 'Monotributo' });
    expect(v.receptor).toMatchObject({ docTipo: 80, nombre: 'PEREZ JUAN', condicionIvaId: 6 });
    expect(v.guardar).not.toBeNull();
  });

  it('sin constancia: respeta la condición cargada, avisa y no guarda', () => {
    const v = receptorSegunPadron(declarado, { estado: 'sin_constancia', cuit: '20301234565', nombre: 'PEREZ JUAN', motivo: 'falta DFE' });
    expect(v.receptor).toMatchObject({ nombre: 'PEREZ JUAN', condicionIvaId: 1 });
    expect(v.nota).toContain('no informa la condición');
    expect(v.guardar).toBeNull();
  });

  it('CUIL que no figura → consumidor final con su DNI', () => {
    const v = receptorSegunPadron(declarado, { estado: 'invalido', cuit: '20301234565', motivo: 'Ese CUIT no existe en ARCA' });
    expect(v.receptor).toMatchObject({ docTipo: 96, docNumero: '30123456', condicionIvaId: 5 });
  });

  it('número mal → sin receptor (esperando datos)', () => {
    const v = receptorSegunPadron(declarado, { estado: 'invalido', cuit: '20301234566', motivo: 'El CUIT tiene un número mal (no pasa la verificación)' });
    expect(v.receptor).toBeNull();
    expect(v.nota).toContain('pedirle el dato de nuevo');
  });

  it('dniDeCuit', () => {
    expect(dniDeCuit('20-08123456-3')).toBe('8123456');
    expect(dniDeCuit('30712345678')).toBeNull();
  });
});
