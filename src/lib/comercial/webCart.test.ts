import { describe, expect, it } from 'vitest';
import { buildSellosFromWebCheckout, lineMockupIdsFromCart, NOTA_SELLO_SIN_LOGO, resolveWebItemType, resolveWebSelloTipo } from './webCart';

describe('resolveWebSelloTipo', () => {
  it('usa el process del carrito web', () => {
    expect(resolveWebSelloTipo({ process: 'Alimento' })).toBe('Alimento');
    expect(resolveWebSelloTipo({ process: 'Lacre' })).toBe('Lacre');
    expect(resolveWebSelloTipo({ process: 'CNC' })).toBe('Clasico');
    expect(resolveWebSelloTipo({})).toBe('Clasico');
  });

  it('llega a los sellos de un pedido web', () => {
    const sellos = buildSellosFromWebCheckout({
      ordenId: 'orden-1',
      carritoJson: [
        { title: 'Sello personalizado (Pan, 4x4cm)', price: 80000, qty: 1, variantSize: '4x4cm', process: 'Alimento' },
      ],
      metodoPago: 'Transferencia',
      seniaMonto: 30000,
    });
    expect(sellos[0].tipo).toBe('Alimento');
  });
});

describe('accesorios del carrito web', () => {
  const mockup = {
    id: 'mockup-1',
    imagen_optimizada_url: 'https://cdn/base.png',
    nombre_muestra: 'Logo Pan',
    medidas_cotizacion_json: [{ size: '4x4cm' }],
  } as never;

  it('carrito con sello + soldador + mango: cada uno con su item_type', () => {
    const sellos = buildSellosFromWebCheckout({
      ordenId: 'orden-2',
      carritoJson: [
        { id: 'a', title: 'Sello personalizado', price: 80000, qty: 1, variantSize: '4x4cm', process: 'CNC', designSlug: 'personalizado-x', collection: 'Personalizado' },
        { id: 'b', title: 'Calentador Eléctrico', price: 75000, qty: 1, variantSize: 'Único', designSlug: 'calentador-electrico', collection: 'Accesorios', item_type: 'SOLDADOR' },
        { id: 'c', title: 'Mango Metálico', price: 25000, qty: 1, variantSize: 'Único', designSlug: 'mango-de-golpe', collection: 'Accesorios', item_type: 'MANGO_GOLPE' },
      ],
      metodoPago: 'Transferencia',
      seniaMonto: 30000,
      mockup,
      mockupSolicitudId: 'mockup-1',
    });

    expect(sellos.map((s) => s.item_type)).toEqual(['SELLO', 'SOLDADOR', 'MANGO_GOLPE']);

    const [sello, soldador, mango] = sellos;
    expect(sello.mockup_solicitud_id).toBe('mockup-1');
    expect(sello.archivo_base).toBe('https://cdn/base.png');
    expect(sello.ancho_real).toBe(4);

    for (const acc of [soldador, mango]) {
      expect(acc.tipo).toBe('Clasico');
      expect(acc.ancho_real).toBeNull();
      expect(acc.largo_real).toBeNull();
      expect(acc.archivo_base).toBeNull();
      expect(acc.mockup_solicitud_id).toBeNull();
    }
    expect(soldador.diseno).toBe('Calentador Eléctrico');
    expect(soldador.item_config).toMatchObject({
      item_type: 'SOLDADOR',
      accessory_code: 'soldador',
      accessory_slug: 'calentador-electrico',
      soldadorPower: '200W',
    });
    expect(mango.diseno).toBe('Mango Metálico');
    expect(mango.item_config).toMatchObject({
      item_type: 'MANGO_GOLPE',
      accessory_code: 'mango_golpe',
      accessory_slug: 'mango-de-golpe',
    });
    expect(mango.item_config).not.toHaveProperty('soldadorPower');
    // Valores y seña: mismo reparto que antes (secuencial hasta agotar).
    expect(sellos.map((s) => s.valor)).toEqual([80000, 75000, 25000]);
    expect(sellos.map((s) => s.senia)).toEqual([30000, 0, 0]);
  });

  it('respeta item_type explícito aunque el slug no sea del catálogo', () => {
    expect(resolveWebItemType({ item_type: 'BASE_REMACHADORA', designSlug: 'otro' })).toBe('BASE_REMACHADORA');
    expect(resolveWebItemType({ item_type: 'ABECEDARIO' })).toBe('ABECEDARIO');
    // item_type inválido: se ignora y cae a la heurística.
    expect(resolveWebItemType({ item_type: 'CUALQUIERA', designSlug: 'mango-de-golpe' })).toBe('MANGO_GOLPE');

    const [base] = buildSellosFromWebCheckout({
      ordenId: 'orden-3',
      carritoJson: [{ title: 'Base remachadora', price: 40000, item_type: 'BASE_REMACHADORA' }],
      metodoPago: 'Transferencia',
      seniaMonto: 0,
    });
    expect(base.item_type).toBe('BASE_REMACHADORA');
    expect(base.tipo).toBe('Clasico');
    expect(base.diseno).toBe('Base remachadora');
    expect(base.item_config).toMatchObject({ accessory_slug: 'base-aluminio-remachadora' });
  });

  it('sin item_type detecta accesorios por slug y abecedario', () => {
    expect(resolveWebItemType({ designSlug: 'calentador-electrico' })).toBe('SOLDADOR');
    expect(resolveWebItemType({ designSlug: 'base-aluminio-remachadora' })).toBe('BASE_REMACHADORA');
    expect(resolveWebItemType({ collection: 'Accesorios', title: 'Soldador eléctrico' })).toBe('SOLDADOR');
    expect(resolveWebItemType({ designSlug: 'sol-de-mayo', collection: 'Patrio' })).toBe('SELLO');

    const sellos = buildSellosFromWebCheckout({
      ordenId: 'orden-4',
      carritoJson: [
        { title: 'Calentador', price: 75000, qty: 2, designSlug: 'calentador-electrico' },
        { title: 'Abecedario 10mm', price: 120000, designSlug: 'abecedario-10mm', process: 'CNC' },
      ],
      metodoPago: 'Transferencia',
      seniaMonto: 20000,
      mockup,
      mockupSolicitudId: 'mockup-1',
      disenoNombre: 'Logo Pan',
    });
    expect(sellos.map((s) => s.item_type)).toEqual(['SOLDADOR', 'SOLDADOR', 'ABECEDARIO']);
    expect(sellos[0].diseno).toBe('Calentador Eléctrico');
    expect(sellos[0].item_config).toMatchObject({ soldadorPower: '200W' });
    const abc = sellos[2];
    expect(abc.tipo).toBe('ABC');
    expect(abc.mockup_solicitud_id).toBeNull();
    expect(abc.archivo_base).toBeNull();
    expect(abc.diseno).toBe('Abecedario 10mm');
  });
});

describe('medida de sellos comprados por tamaño', () => {
  const linea = {
    id: 'personalizado-para-cuero-4x3_8-e5ad71d5-Sello mediano · medida según tu logo',
    qty: 1,
    price: 105225,
    title: 'Sello para cuero y PU · 4 × 3,8 cm',
    process: 'CNC',
    item_type: 'SELLO',
    collection: 'Personalizado',
    designSlug: 'personalizado-para-cuero-4x3_8-e5ad71d5',
    variantSize: 'Sello mediano · medida según tu logo',
  };

  it('toma la medida exacta de la muestra cuando llega como objeto', () => {
    const [sello] = buildSellosFromWebCheckout({
      ordenId: 'o1',
      carritoJson: [linea],
      metodoPago: 'Openpay',
      mockup: {
        id: 'm1',
        medidas_cotizacion_json: {
          size: 'Mediano · 4 × 3,8 cm',
          customSize: { width: 40, height: 38 },
          medidaExacta: '40×38mm',
        },
      } as never,
    });
    expect(sello.ancho_real).toBe(4);
    expect(sello.largo_real).toBe(3.8);
  });

  it('sin muestra, usa la medida del título y no queda vacía', () => {
    const [sello] = buildSellosFromWebCheckout({
      ordenId: 'o1',
      carritoJson: [linea],
      metodoPago: 'Openpay',
    });
    expect(sello.ancho_real).toBe(4);
    expect(sello.largo_real).toBe(3.8);
  });

  it('la variante con medida sigue teniendo prioridad', () => {
    const [sello] = buildSellosFromWebCheckout({
      ordenId: 'o1',
      carritoJson: [{ ...linea, variantSize: '35×20mm' }],
      metodoPago: 'Openpay',
    });
    expect(sello.ancho_real).toBe(3.5);
    expect(sello.largo_real).toBe(2);
  });
});

describe('muestra que viene solo en la línea del carrito', () => {
  // 07/12/2026 (Walter): la orden llegó sin mockup_solicitud_id y el sello quedó sin logo.
  const muestra = {
    id: 'cfb21bd9',
    nombre_muestra: 'Walter Ariel kremky',
    archivo_base_url: 'https://x/storage/v1/object/sign/logos-web/cfb21bd9/logo.jpg?token=t',
    archivo_base_path: 'cfb21bd9/logo.jpg',
    imagen_optimizada_url: null,
    imagen_optimizada_path: null,
    medidas_cotizacion_json: { size: '55x42mm', medidaExacta: '55x42mm' },
  } as never;
  const linea = {
    id: 'personalizado-1796430055206-55x42mm',
    qty: 1,
    price: 91500,
    title: 'Sello personalizado (Carpintería (Madera), 55x42mm)',
    item_type: 'SELLO',
    collection: 'Personalizado',
    designSlug: 'personalizado-1796430055206',
    variantSize: '55x42mm',
    mockupSolicitudId: 'cfb21bd9',
  };

  it('lee el id de la muestra de las líneas', () => {
    expect(lineMockupIdsFromCart([linea, { ...linea, id: 'otra' }])).toEqual(['cfb21bd9']);
    expect(lineMockupIdsFromCart([{ ...linea, mockupSolicitudId: undefined }])).toEqual([]);
  });

  it('el sello lleva el logo y la muestra de su línea aunque la orden no tenga muestra', () => {
    const [sello] = buildSellosFromWebCheckout({
      ordenId: 'o1',
      carritoJson: [linea],
      metodoPago: 'Transferencia',
      mockupsById: new Map([['cfb21bd9', muestra]]),
      seniaMonto: 30000,
      disenoNombre: 'Walter Kremky',
    });
    expect(sello.archivo_base).toContain('logos-web/cfb21bd9/logo.jpg');
    expect(sello.mockup_solicitud_id).toBe('cfb21bd9');
    expect(sello.ancho_real).toBe(5.5);
    expect(sello.largo_real).toBe(4.2);
    expect(sello.diseno).toBe('Walter Kremky');
    expect(sello.nota).toBeNull();
  });

  it('si la muestra de la línea no aparece, NO usa el logo de otra muestra: queda sin logo y con nota', () => {
    const otra = { id: 'otra-muestra', archivo_base_url: 'https://x/logos-web/otra/logo.jpg' } as never;
    const [sello] = buildSellosFromWebCheckout({
      ordenId: 'o1',
      carritoJson: [{ ...linea, logoStatus: 'subido' }],
      metodoPago: 'Transferencia',
      mockup: otra,
      mockupSolicitudId: 'otra-muestra',
      mockupsById: new Map([['otra-muestra', otra]]),
    });
    expect(sello.archivo_base).toBeNull();
    expect(sello.mockup_solicitud_id).toBeNull();
    expect(sello.nota).toBe(NOTA_SELLO_SIN_LOGO);
    expect(sello.ancho_real).toBe(5.5);
  });

  it('logo pendiente (lo manda después): sin logo y sin nota de error', () => {
    const [sello] = buildSellosFromWebCheckout({
      ordenId: 'o1',
      carritoJson: [{ ...linea, mockupSolicitudId: undefined, logoStatus: 'pendiente' }],
      metodoPago: 'Transferencia',
    });
    expect(sello.archivo_base).toBeNull();
    expect(sello.nota).toBeNull();
  });

  it('dos sellos con muestras distintas: cada uno con su logo', () => {
    const b = { id: 'b', archivo_base_url: 'https://x/logos-web/b/logo.jpg' } as never;
    const sellos = buildSellosFromWebCheckout({
      ordenId: 'o1',
      carritoJson: [linea, { ...linea, id: 'l2', mockupSolicitudId: 'b' }],
      metodoPago: 'Transferencia',
      mockupsById: new Map([['cfb21bd9', muestra], ['b', b]]),
    });
    expect(sellos.map((s) => s.mockup_solicitud_id)).toEqual(['cfb21bd9', 'b']);
    expect(sellos[1].archivo_base).toContain('logos-web/b/logo.jpg');
  });
});
