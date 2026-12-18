import { describe, expect, it } from 'vitest';
import {
  armarPauta,
  clasificarAtencion,
  fraccionFijosAHoy,
  ratio,
  resultadoChat,
  resumirChats,
  totalPauta,
  type AnuncioPauta,
  type ChatFila,
} from './dashboard';

const chat = (p: Partial<ChatFila>): ChatFila => ({
  id: 0,
  inicio: '2026-11-10T12:00:00Z',
  fuente: 'directo',
  adId: null,
  adTitulo: null,
  msgsCliente: 1,
  msgsBot: 0,
  msgsHumano: 0,
  mockup: false,
  compro: false,
  ventas: 0,
  pedidos: 0,
  ...p,
});

describe('clasificarAtencion (regla 80/20)', () => {
  it('sin respuestas nuestras', () => expect(clasificarAtencion(0, 0)).toBe('sin_respuesta'));
  it('80 % o más del bot es Francisco', () => {
    expect(clasificarAtencion(8, 2)).toBe('francisco');
    expect(clasificarAtencion(5, 0)).toBe('francisco');
  });
  it('80 % o más humano son los chicos', () => {
    expect(clasificarAtencion(2, 8)).toBe('chicos');
    expect(clasificarAtencion(0, 3)).toBe('chicos');
  });
  it('en el medio es mitad y mitad', () => {
    expect(clasificarAtencion(7, 3)).toBe('mixto');
    expect(clasificarAtencion(3, 7)).toBe('mixto');
    expect(clasificarAtencion(1, 1)).toBe('mixto');
  });
});

describe('resultadoChat', () => {
  it('compró gana sobre todo', () => expect(resultadoChat({ compro: true, mockup: true, msgsCliente: 1 })).toBe('compro'));
  it('mockup sin compra', () => expect(resultadoChat({ compro: false, mockup: true, msgsCliente: 10 })).toBe('mockup'));
  it('cantidad de mensajes', () => {
    expect(resultadoChat({ compro: false, mockup: false, msgsCliente: 1 })).toBe('un_mensaje');
    expect(resultadoChat({ compro: false, mockup: false, msgsCliente: 2 })).toBe('dos_tres');
    expect(resultadoChat({ compro: false, mockup: false, msgsCliente: 3 })).toBe('dos_tres');
    expect(resultadoChat({ compro: false, mockup: false, msgsCliente: 4 })).toBe('charlo');
  });
});

describe('resumirChats', () => {
  it('cuenta por fuente y por atención; compra cuenta como mockup alcanzado', () => {
    const r = resumirChats([
      chat({ fuente: 'anuncio', adId: 'a1', msgsBot: 5, compro: true, ventas: 50000 }),
      chat({ fuente: 'anuncio', adId: 'a1', msgsHumano: 4, mockup: true, msgsCliente: 6 }),
      chat({ fuente: 'web' }),
    ]);
    expect(r.general.total).toBe(3);
    expect(r.general.compras).toBe(1);
    expect(r.general.mockups).toBe(2);
    expect(r.general.ventas).toBe(50000);
    expect(r.porFuente.find((f) => f.fuente === 'anuncio')?.total).toBe(2);
    expect(r.porAtencion.find((a) => a.atencion === 'francisco')?.compras).toBe(1);
    expect(r.porAtencion.find((a) => a.atencion === 'sin_respuesta')?.total).toBe(1);
  });
});

describe('armarPauta', () => {
  const ad = (p: Partial<AnuncioPauta>): AnuncioPauta => ({
    adId: 'a1', adNombre: 'A1', conjunto: 'C', campanaId: 'c1', campana: 'Camp 1', estado: 'ACTIVE',
    gasto: 1000, impresiones: 0, alcance: 0, clics: 0, mensajesMeta: 10, comprasMeta: 0, ...p,
  });
  it('cruza chats por anuncio y agrupa por campaña ordenada por gasto', () => {
    const camps = armarPauta(
      [ad({}), ad({ adId: 'a2', estado: 'PAUSED', gasto: 500 }), ad({ adId: 'b1', campanaId: 'c2', campana: 'Camp 2', gasto: 5000 })],
      [chat({ adId: 'a1', compro: true, ventas: 3000 }), chat({ adId: 'a1' }), chat({ adId: 'zz' })],
    );
    expect(camps.map((c) => c.campanaId)).toEqual(['c2', 'c1']);
    const c1 = camps[1];
    expect(c1.gasto).toBe(1500);
    expect(c1.activos).toBe(1);
    expect(c1.chats).toBe(2);
    expect(c1.compras).toBe(1);
    expect(c1.anuncios[0].adId).toBe('a1');
    const t = totalPauta(camps);
    expect(t.gasto).toBe(6500);
    expect(t.activos).toBe(2);
    expect(t.ventas).toBe(3000);
  });
});

describe('armarPauta con compras atribuidas', () => {
  it('usa las compras del período por anuncio en vez de las de los chats nuevos', () => {
    const base = { adNombre: 'A', conjunto: 'C', campanaId: 'c1', campana: 'C1', estado: 'ACTIVE', impresiones: 0, alcance: 0, clics: 0, mensajesMeta: 0, comprasMeta: 0 };
    const camps = armarPauta(
      [{ ...base, adId: 'a1', gasto: 100 }, { ...base, adId: 'a2', gasto: 50 }],
      [chat({ adId: 'a1', compro: true, ventas: 10 })],
      [{ adId: 'a1', compras: 3, ventas: 900 }],
    );
    const a1 = camps[0].anuncios.find((a) => a.adId === 'a1')!;
    const a2 = camps[0].anuncios.find((a) => a.adId === 'a2')!;
    expect(a1.chats).toBe(1);
    expect(a1.compras).toBe(3);
    expect(a1.ventas).toBe(900);
    expect(a2.compras).toBe(0);
    expect(camps[0].compras).toBe(3);
  });
});

describe('ratio', () => {
  it('null sin denominador', () => {
    expect(ratio(5, 0)).toBeNull();
    expect(ratio(1, 4)).toBe(0.25);
  });
});


describe('fraccionFijosAHoy', () => {
  it('prorratea por hábiles terminados + hoy si es hábil', () => {
    expect(fraccionFijosAHoy({ total: 20, completos: 2, hoyEsHabil: true })).toBe(0.15);
    expect(fraccionFijosAHoy({ total: 20, completos: 20, hoyEsHabil: false })).toBe(1);
    expect(fraccionFijosAHoy({ total: 0, completos: 0, hoyEsHabil: false })).toBe(1);
  });
});

describe('series por día', () => {
  it('rellena días vacíos y suma', async () => {
    const { diasEntre, serieDiaria } = await import('./dashboard');
    const dias = diasEntre('2026-11-29', '2026-12-02');
    expect(dias).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02']);
    expect(
      serieDiaria(dias, [
        { fecha: '2026-11-30', valor: 2 },
        { fecha: '2026-11-30', valor: 3 },
        { fecha: '2026-12-05', valor: 9 },
      ]).map((p) => p.valor),
    ).toEqual([0, 5, 0, 0]);
  });
});

describe('rentabilidad de la pauta', () => {
  it('equilibrio y objetivo con fijos repartidos por venta', async () => {
    const { parametrosRentabilidad, rentabilidadDe, nivelRetorno } = await import('./dashboard');
    const gastos = {
      total: 700, factorPautaMeta: 1.2, fijosMes: 500, fraccionFijos: 1, resumen: false,
      partes: [{ key: 'fijos', label: '', monto: 500 }, { key: 'ventas', label: '', monto: 100 }, { key: 'publicidad', label: '', monto: 100 }],
      auto: {} as never, porDestino: [], francisco: null,
    };
    const ventas = { ventasBrutas: 1000, pedidos: 10, costosVentas: 100, costoRegalos: 0, costoPruebas: 0, costoGarantias: 0 };
    const p = parametrosRentabilidad(gastos, ventas, 0.1)!;
    expect(p.fabPct).toBeCloseTo(0.1);
    expect(p.overheadPct).toBeCloseTo(0.5); // 700 − 100 publicidad − 100 fabricación
    expect(p.roasEquilibrioVariable).toBeCloseTo(1.2 / 0.9);
    expect(p.roasEquilibrio).toBeCloseTo(1.2 / 0.4);
    expect(p.roasObjetivo).toBeCloseTo(1.2 / 0.3);
    const r = rentabilidadDe({ gasto: 100, ventas: 350, fabricacion: 35 }, p);
    expect(r.margen).toBeCloseTo(350 - 35 - 120);
    expect(r.ganancia).toBeCloseTo(195 - 175);
    // Se juzga por aporte (sin fijos): equilibrio = 1,2 / 0,9 ≈ 1,33×.
    expect(nivelRetorno(1.2, 100, p)).toBe('pierde');
    expect(nivelRetorno(1.5, 100, p)).toBe('ok');
    expect(nivelRetorno(null, 100, p)).toBe('sin_dato');
    const { cierreDelMes } = await import('./dashboard');
    const c = cierreDelMes(gastos, ventas, 120)!;
    expect(c.fijos).toBeCloseTo(500);
    expect(c.aportePauta + c.aporteResto - c.fijos).toBeCloseTo(c.resultado);
    expect(c.resultado).toBeCloseTo(1000 - 700);
  });
});

describe('gasto de Meta con IVA', () => {
  it('suma el IVA al gasto y no lo cuenta dos veces en margen ni equilibrio', async () => {
    const { anunciosConIva, rentabilidadSobreGastoConIva, rentabilidadDe } = await import('./dashboard');
    const ad = { adId: 'a', adNombre: 'A', conjunto: '', campanaId: 'c', campana: 'C', estado: 'ACTIVE', gasto: 100, impresiones: 0, alcance: 0, clics: 0, mensajesMeta: 0, comprasMeta: 0 };
    expect(anunciosConIva([ad], 0.21)[0].gasto).toBeCloseTo(121);
    const p = { factorPauta: 1.25, fabPct: 0.1, overheadPct: 0.5, objetivo: 0.25, roasEquilibrioVariable: 1.25 / 0.9, roasEquilibrio: 1.25 / 0.4, roasObjetivo: 1.25 / 0.15 };
    const q = rentabilidadSobreGastoConIva(p, 0.21);
    // Mismo costo real: 100 sin IVA × 1,25 = 121 con IVA × (1,25 / 1,21).
    expect(rentabilidadDe({ gasto: 121, ventas: 500, fabricacion: 50 }, q).margen).toBeCloseTo(rentabilidadDe({ gasto: 100, ventas: 500, fabricacion: 50 }, p).margen);
    expect(q.roasEquilibrio).toBeCloseTo(p.roasEquilibrio / 1.21);
  });
});
