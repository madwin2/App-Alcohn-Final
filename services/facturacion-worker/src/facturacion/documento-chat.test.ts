import { describe, expect, it } from 'vitest';
import { documentoEnChat, type MensajeChat } from './documento-chat.js';

const PEDIDO: MensajeChat = { direccion: 'out', texto: 'Te pedimos un mail para registrar la compra en el sistema y tu CUIT, gracias' };
const c = (texto: string): MensajeChat => ({ direccion: 'in', texto });
const PROPIOS = ['20413065284', '27459230950'];
const buscar = (...m: MensajeChat[]) => documentoEnChat(m, PROPIOS, '+54 9 223 512-3456');
const cuit = (n: string) => ({ estado: 'encontrado', docTipo: 80, docNumero: n });
const dni = (n: string) => ({ estado: 'encontrado', docTipo: 96, docNumero: n });

describe('documentoEnChat', () => {
  it.each(['20-11111111-2', 'Cuil 20111111112', 'a@b.com\nCuit 20 11111111 2', 'a99@b.com _ 20-11111111-2', '20.11.111.111-2', '20-11.111.111-2'])(
    'encuentra el CUIT en «%s»',
    (t) => expect(buscar(PEDIDO, c(t))).toMatchObject(cuit('20111111112')),
  );

  it('CUIT gana sobre DNI, sin importar el orden', () => {
    expect(buscar(PEDIDO, c('dni 30.123.456'), c('20-11111111-2'))).toMatchObject(cuit('20111111112'));
    expect(buscar(PEDIDO, c('20-11111111-2'), c('dni 30.123.456'))).toMatchObject(cuit('20111111112'));
  });

  it('DNI con rótulo siempre; sin rótulo solo si se lo pidieron', () => {
    expect(buscar(c('DNI: 30.123.456'))).toMatchObject(dni('30123456'));
    expect(buscar(c('Mi dni es 8123456'))).toMatchObject(dni('8123456'));
    expect(buscar(PEDIDO, c('30123456'))).toMatchObject(dni('30123456'));
    expect(buscar(c('30123456'))).toBeNull();
  });

  it('ignora CBU, teléfonos, precios y los CUIT propios', () => {
    expect(buscar(PEDIDO, c('0170090940000051642417'), c('$ 1.500.000'), c('$12.500.000'), c('2235123456'), c('5492235123456'), c('CUIT/CUIL: 27459230950'), c('20-41306528-4'))).toBeNull();
  });

  it('los datos para transferir no cuentan como pedido del dato', () => {
    expect(buscar({ direccion: 'out', texto: 'Catalina\nCBU: 1\nCUIT/CUIL: 27459230950' }, c('30123456'))).toBeNull();
  });

  it('CUIT mal escrito: avisa en vez de pasar callado al DNI', () => {
    expect(buscar(PEDIDO, c('20-11111111-3'), c('dni 30123456'))).toEqual({ estado: 'cuit_mal', texto: '20111111113', dni: '30123456' });
    expect(buscar(PEDIDO, c('20-11111111-3'), c('perdón 20-11111111-2'))).toMatchObject(cuit('20111111112'));
  });

  it('dos CUIT distintos: el último, avisando', () => {
    expect(buscar(PEDIDO, c('20-11111111-2'), c('mejor a este cuit 30500010912'))).toEqual({ ...cuit('30500010912'), varios: true });
  });
});
