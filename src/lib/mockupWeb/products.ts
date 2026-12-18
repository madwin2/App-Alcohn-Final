/**
 * COPIA de «Alcohn Web» src/lib/mockupScenes/products.ts (2026-12-18), para la vista
 * instantánea de la muestra en productos (foto + logo a la medida) mientras el servidor de la
 * web arma la de verdad. Si allá cambian los productos o sus medidas, copiar de nuevo.
 * Las fotos están en https://www.alcohnsellos.com/mockup-scenes/<file>.
 */
/**
 * Productos para "ver la medida en un objeto": una foto del objeto entero, con su tamaño real,
 * donde el logo se dibuja a la medida elegida y se ubica solo según cuánto ocupa.
 *
 * Este archivo no usa nada de Node: lo importa también el generador en el navegador
 * (lista de objetos por material). Las coordenadas son px de las fotos (1536×1024).
 */
type SceneMaterial = string;

/** Dónde va el sello dentro del objeto. */
export type ProductSpot = 'esquina' | 'abajo' | 'centro';

export interface ProductPlacementRule {
  /** Se usa mientras el ancho del sello sea hasta esta fracción del ancho de la zona marcable. */
  maxFrac?: number;
  spot: ProductSpot;
}

/** Zona del objeto donde se puede marcar (sin costuras, ojales, herrajes ni manijas). */
export type ProductArea =
  | { kind: 'rect'; x: number; y: number; w: number; h: number }
  | { kind: 'circle'; cx: number; cy: number; r: number };

export interface MockupProduct {
  id: string;
  /** Material del generador al que pertenece. */
  material: 'madera' | 'cuero' | 'ceramica' | 'chocolate' | 'lacre' | 'packaging' | 'pan' | 'fruta';
  /** Efecto de marcado. */
  effect: SceneMaterial;
  label: string;
  /** Tamaño real del objeto, para mostrarle al cliente ("40 × 25 cm"). */
  sizeText: string;
  /** Archivo dentro de `public/mockup-scenes/`. */
  file: string;
  /** Escala de la foto: píxeles por milímetro sobre el objeto. */
  pxPerMm: number;
  area: ProductArea;
  /** Margen entre el sello y el borde de la zona marcable (mm). */
  marginMm: number;
  /** Esquina que se usa para sellos chicos. */
  corner: 'br' | 'bl' | 'tr' | 'tl';
  /** Reglas de posición, de la más chica a la más grande. La última no lleva `maxFrac`. */
  placements: ProductPlacementRule[];
  /** Dirección hacia la luz en la foto (x derecha, y abajo). */
  light: [number, number];
  /** Textura del material ya marcado. */
  burnTexture: string;
}

const CORNER_BOTTOM_CENTER: ProductPlacementRule[] = [
  { maxFrac: 0.24, spot: 'esquina' },
  { maxFrac: 0.5, spot: 'abajo' },
  { spot: 'centro' },
];
const ONLY_CENTER: ProductPlacementRule[] = [{ spot: 'centro' }];

export const SPOT_LABEL: Record<ProductSpot, string> = {
  esquina: 'En una esquina',
  abajo: 'Centrado, abajo',
  centro: 'En el centro',
};

const WOOD_BURN = 'texturas/madera-quemada.webp';
const LEATHER_PRESS = 'texturas/cuero-presionado.webp';

export const MOCKUP_PRODUCTS: Record<string, MockupProduct> = {
  /* ------------------------------ Madera ------------------------------ */
  'madera-tabla-picada': {
    id: 'madera-tabla-picada',
    material: 'madera',
    effect: 'madera',
    label: 'Tabla de picada',
    sizeText: '30 × 20 cm',
    file: 'productos/madera-tabla-picada.webp',
    pxPerMm: 3.5,
    area: { kind: 'rect', x: 164, y: 160, w: 1050, h: 699 },
    marginMm: 22,
    corner: 'br',
    placements: CORNER_BOTTOM_CENTER,
    light: [-0.4, -0.92],
    burnTexture: WOOD_BURN,
  },
  'madera-tabla-asado': {
    id: 'madera-tabla-asado',
    material: 'madera',
    effect: 'madera',
    label: 'Tabla de asado',
    sizeText: '40 × 25 cm',
    file: 'productos/madera-tabla-asado.webp',
    pxPerMm: 2.885,
    area: { kind: 'rect', x: 110, y: 146, w: 1154, h: 734 },
    marginMm: 25,
    corner: 'br',
    placements: CORNER_BOTTOM_CENTER,
    light: [-0.4, -0.92],
    burnTexture: WOOD_BURN,
  },
  'madera-caja-vino': {
    id: 'madera-caja-vino',
    material: 'madera',
    effect: 'madera',
    label: 'Caja de vino',
    sizeText: '35 × 11 cm',
    file: 'productos/madera-caja-vino.webp',
    pxPerMm: 3.77,
    // Tapa (panel interior, sin el marco).
    area: { kind: 'rect', x: 128, y: 344, w: 1277, h: 352 },
    marginMm: 12,
    corner: 'br',
    placements: [{ maxFrac: 0.2, spot: 'esquina' }, { spot: 'centro' }],
    light: [-0.4, -0.92],
    burnTexture: WOOD_BURN,
  },

  'madera-mango-cuchillo': {
    id: 'madera-mango-cuchillo',
    material: 'madera',
    effect: 'madera',
    label: 'Mango de cuchillo',
    sizeText: 'mango de 12 cm',
    file: 'productos/madera-mango-cuchillo.webp',
    pxPerMm: 5.48,
    // Parte plana del mango (sin las puntas redondeadas).
    area: { kind: 'rect', x: 110, y: 470, w: 580, h: 115 },
    marginMm: 2,
    corner: 'br',
    placements: ONLY_CENTER,
    light: [-0.4, -0.92],
    burnTexture: WOOD_BURN,
  },
  'madera-caja-te': {
    id: 'madera-caja-te',
    material: 'madera',
    effect: 'madera',
    label: 'Caja de té',
    sizeText: '22 × 11 cm',
    file: 'productos/madera-caja-te.webp',
    pxPerMm: 5.0,
    area: { kind: 'rect', x: 222, y: 252, w: 1084, h: 520 },
    marginMm: 12,
    corner: 'br',
    // Sin "centrado abajo": ahí está el cierre.
    placements: [{ maxFrac: 0.22, spot: 'esquina' }, { spot: 'centro' }],
    light: [-0.4, -0.92],
    burnTexture: WOOD_BURN,
  },

  /* ------------------------------- Cuero ------------------------------ */
  'cuero-billetera-mujer': {
    id: 'cuero-billetera-mujer',
    material: 'cuero',
    effect: 'cuero',
    label: 'Billetera de mujer',
    sizeText: '19 × 9 cm',
    file: 'productos/cuero-billetera-mujer.webp',
    pxPerMm: 5.4,
    // Solapa, por dentro de la costura y sin la traba del costado.
    area: { kind: 'rect', x: 285, y: 295, w: 865, h: 420 },
    marginMm: 8,
    corner: 'br',
    placements: CORNER_BOTTOM_CENTER,
    light: [-0.5, -0.87],
    burnTexture: LEATHER_PRESS,
  },
  'cuero-vaina-cuchillo': {
    id: 'cuero-vaina-cuchillo',
    material: 'cuero',
    effect: 'cuero',
    label: 'Vaina de cuchillo',
    sizeText: '22 × 5 cm',
    file: 'productos/cuero-vaina-cuchillo.webp',
    pxPerMm: 4.45,
    // Cuerpo de la vaina, entre la presilla y la punta, por dentro de la costura.
    area: { kind: 'rect', x: 690, y: 450, w: 510, h: 145 },
    marginMm: 3,
    corner: 'br',
    placements: ONLY_CENTER,
    light: [-0.5, -0.87],
    burnTexture: LEATHER_PRESS,
  },
  'cuero-delantal': {
    id: 'cuero-delantal',
    material: 'cuero',
    effect: 'cuero',
    label: 'Delantal',
    sizeText: 'pechera de 25 cm',
    file: 'productos/cuero-delantal.webp',
    pxPerMm: 2.4,
    // Pecho, por dentro de la costura y debajo de los remaches.
    area: { kind: 'rect', x: 500, y: 170, w: 535, h: 520 },
    marginMm: 12,
    corner: 'br',
    placements: ONLY_CENTER,
    light: [-0.5, -0.87],
    burnTexture: LEATHER_PRESS,
  },
  'cuero-matera': {
    id: 'cuero-matera',
    material: 'cuero',
    effect: 'cuero',
    label: 'Matera',
    sizeText: '20 × 20 cm',
    file: 'productos/cuero-matera.webp',
    pxPerMm: 2.6,
    // Frente, entre la manija y la costura del costado.
    area: { kind: 'rect', x: 680, y: 500, w: 250, h: 430 },
    marginMm: 8,
    corner: 'br',
    placements: ONLY_CENTER,
    light: [-0.8, -0.5],
    burnTexture: LEATHER_PRESS,
  },
  'cuero-billetera': {
    id: 'cuero-billetera',
    material: 'cuero',
    effect: 'cuero',
    label: 'Billetera',
    sizeText: '11 × 9 cm',
    file: 'productos/cuero-billetera.webp',
    pxPerMm: 7.82,
    // Por dentro de la costura.
    area: { kind: 'rect', x: 330, y: 212, w: 790, h: 572 },
    marginMm: 7,
    corner: 'br',
    placements: [{ maxFrac: 0.32, spot: 'esquina' }, { maxFrac: 0.55, spot: 'abajo' }, { spot: 'centro' }],
    light: [-0.5, -0.87],
    burnTexture: LEATHER_PRESS,
  },
  'cuero-etiqueta-jean': {
    id: 'cuero-etiqueta-jean',
    material: 'cuero',
    effect: 'cuero',
    label: 'Etiqueta de jean',
    sizeText: '9 × 6 cm',
    file: 'productos/cuero-etiqueta-jean.webp',
    pxPerMm: 8.83,
    // Por dentro de la costura.
    area: { kind: 'rect', x: 402, y: 224, w: 722, h: 438 },
    marginMm: 3,
    corner: 'br',
    placements: ONLY_CENTER,
    light: [-0.5, -0.87],
    burnTexture: LEATHER_PRESS,
  },
  'cuero-cinturon': {
    id: 'cuero-cinturon',
    material: 'cuero',
    effect: 'cuero',
    label: 'Cinturón',
    sizeText: '3,8 cm de ancho',
    file: 'productos/cuero-cinturon.webp',
    pxPerMm: 4.03,
    // Tira del cinturón, sin la hebilla, el pasador ni la punta.
    area: { kind: 'rect', x: 350, y: 436, w: 1040, h: 142 },
    marginMm: 4,
    corner: 'br',
    placements: ONLY_CENTER,
    light: [-0.5, -0.87],
    burnTexture: LEATHER_PRESS,
  },
  'cuero-llavero': {
    id: 'cuero-llavero',
    material: 'cuero',
    effect: 'cuero',
    label: 'Llavero',
    sizeText: '5 cm',
    file: 'productos/cuero-llavero.webp',
    pxPerMm: 8.04,
    // Por dentro de la costura (un poco más abajo del centro, por el broche).
    area: { kind: 'circle', cx: 800, cy: 622, r: 160 },
    marginMm: 1,
    corner: 'br',
    placements: ONLY_CENTER,
    light: [-0.5, -0.87],
    burnTexture: LEATHER_PRESS,
  },
  'cuero-etiqueta-colgante': {
    id: 'cuero-etiqueta-colgante',
    material: 'cuero',
    effect: 'cuero',
    label: 'Etiqueta colgante',
    sizeText: '8 × 3 cm',
    file: 'productos/cuero-etiqueta-colgante.webp',
    pxPerMm: 11.75,
    // A la derecha del ojal.
    area: { kind: 'rect', x: 420, y: 364, w: 800, h: 304 },
    marginMm: 3,
    corner: 'br',
    placements: ONLY_CENTER,
    light: [-0.5, -0.87],
    burnTexture: LEATHER_PRESS,
  },
  'cuero-cartera': {
    id: 'cuero-cartera',
    material: 'cuero',
    effect: 'cuero',
    label: 'Cartera',
    sizeText: '38 × 26 cm',
    file: 'productos/cuero-cartera.webp',
    pxPerMm: 3.01,
    // Frente, debajo de las manijas y por dentro de la costura.
    area: { kind: 'rect', x: 228, y: 345, w: 1076, h: 565 },
    marginMm: 20,
    corner: 'br',
    placements: CORNER_BOTTOM_CENTER,
    light: [-0.5, -0.87],
    burnTexture: LEATHER_PRESS,
  },
  'cuero-sobre': {
    id: 'cuero-sobre',
    material: 'cuero',
    effect: 'cuero',
    label: 'Sobre',
    sizeText: '30 × 20 cm',
    file: 'productos/cuero-sobre.webp',
    pxPerMm: 3.9,
    // Franja de abajo, debajo de la solapa y por dentro de la costura.
    area: { kind: 'rect', x: 218, y: 600, w: 1098, h: 268 },
    marginMm: 12,
    corner: 'br',
    placements: [{ maxFrac: 0.24, spot: 'esquina' }, { spot: 'centro' }],
    light: [-0.5, -0.87],
    burnTexture: LEATHER_PRESS,
  },
  /* ------------------------------ Cerámica ------------------------------ */
  'ceramica-taza': {
    id: 'ceramica-taza',
    material: 'ceramica',
    effect: 'ceramica',
    label: 'Taza',
    sizeText: '9 cm de diámetro',
    file: 'productos/ceramica-taza.webp',
    pxPerMm: 5.33,
    // Franja sin esmaltar, la parte de frente (la taza es curva: los costados no se usan).
    area: { kind: 'rect', x: 610, y: 592, w: 300, h: 216 },
    marginMm: 3,
    corner: 'br',
    placements: ONLY_CENTER,
    light: [-0.9, -0.4],
    burnTexture: WOOD_BURN,
  },

  'ceramica-plato': {
    id: 'ceramica-plato',
    material: 'ceramica',
    effect: 'ceramica',
    label: 'Plato',
    sizeText: '24 cm de diámetro',
    file: 'productos/ceramica-plato.webp',
    pxPerMm: 3.78,
    // Base sin esmaltar, dentro del pie.
    area: { kind: 'circle', cx: 751, cy: 500, r: 238 },
    marginMm: 4,
    corner: 'br',
    placements: ONLY_CENTER,
    light: [-0.7, -0.7],
    burnTexture: WOOD_BURN,
  },

  /* -------------------------------- Lacre ------------------------------- */
  'lacre-invitacion': {
    id: 'lacre-invitacion',
    material: 'lacre',
    effect: 'lacre',
    label: 'Invitación',
    sizeText: 'lacre de 4 cm',
    file: 'productos/lacre-invitacion.webp',
    pxPerMm: 5.0,
    // Disco plano de la gota de lacre (dentro del borde ondulado).
    area: { kind: 'circle', cx: 764, cy: 527, r: 78 },
    marginMm: 1,
    corner: 'br',
    placements: ONLY_CENTER,
    light: [-0.55, -0.83],
    burnTexture: WOOD_BURN,
  },

  /* ------------------------------ Packaging ----------------------------- */
  'packaging-caja-kraft': {
    id: 'packaging-caja-kraft',
    material: 'packaging',
    effect: 'carton-calor',
    label: 'Caja kraft',
    sizeText: '20 × 15 cm',
    file: 'productos/packaging-caja-kraft.webp',
    pxPerMm: 4.28,
    area: { kind: 'rect', x: 345, y: 215, w: 815, h: 595 },
    marginMm: 15,
    corner: 'br',
    placements: CORNER_BOTTOM_CENTER,
    light: [-0.5, -0.87],
    burnTexture: WOOD_BURN,
  },
  'packaging-bolsa-kraft': {
    id: 'packaging-bolsa-kraft',
    material: 'packaging',
    effect: 'carton-calor',
    label: 'Bolsa kraft',
    sizeText: '18 × 24 cm',
    file: 'productos/packaging-bolsa-kraft.webp',
    pxPerMm: 2.74,
    area: { kind: 'rect', x: 535, y: 330, w: 448, h: 590 },
    marginMm: 15,
    corner: 'br',
    placements: ONLY_CENTER,
    light: [-0.8, -0.6],
    burnTexture: WOOD_BURN,
  },

  /* --------------------------------- Pan -------------------------------- */
  // El uso más común: la tapa del pan de hamburguesa. Primero en la lista.
  'pan-hamburguesa': {
    id: 'pan-hamburguesa',
    material: 'pan',
    effect: 'pan',
    label: 'Pan de hamburguesa',
    sizeText: '10 cm de diámetro',
    file: 'productos/pan-hamburguesa.webp',
    // El pan mide ≈ 810 px de lado a lado en la foto: 10 cm → 8,1 px/mm.
    pxPerMm: 8.1,
    // La parte alta y lisa de la tapa: más afuera la cúpula cae y la marca se deforma.
    area: { kind: 'circle', cx: 772, cy: 462, r: 300 },
    marginMm: 3,
    corner: 'br',
    placements: ONLY_CENTER,
    light: [-0.35, -0.94],
    burnTexture: 'texturas/pan-quemado.webp',
  },
  'pan-cookie': {
    id: 'pan-cookie',
    material: 'pan',
    // Sello de bronce caliente sobre la cookie horneada: quemado, como en el pan.
    effect: 'pan',
    label: 'Cookie',
    sizeText: '7 cm de diámetro',
    file: 'productos/pan-cookie.webp',
    pxPerMm: 5.16,
    // Cookie del medio, sin el borde dorado.
    area: { kind: 'circle', cx: 769, cy: 510, r: 158 },
    marginMm: 2,
    corner: 'br',
    placements: ONLY_CENTER,
    light: [-0.6, -0.8],
    burnTexture: 'texturas/pan-quemado.webp',
  },

  'packaging-etiqueta-carton': {
    id: 'packaging-etiqueta-carton',
    material: 'packaging',
    effect: 'carton-calor',
    label: 'Etiqueta de cartón',
    sizeText: '9 × 5 cm',
    file: 'productos/packaging-etiqueta-carton.webp',
    pxPerMm: 8.0,
    // A la derecha del ojal.
    area: { kind: 'rect', x: 520, y: 335, w: 580, h: 355 },
    marginMm: 4,
    corner: 'br',
    placements: ONLY_CENTER,
    light: [-0.5, -0.87],
    burnTexture: WOOD_BURN,
  },
  'pan-campo': {
    id: 'pan-campo',
    material: 'pan',
    effect: 'pan',
    label: 'Pan de campo',
    sizeText: '22 cm de diámetro',
    file: 'productos/pan-campo.webp',
    pxPerMm: 4.23,
    // Centro liso de la corteza (los cortes van cerca del borde).
    area: { kind: 'circle', cx: 755, cy: 470, r: 235 },
    marginMm: 4,
    corner: 'br',
    placements: ONLY_CENTER,
    light: [-0.5, -0.85],
    burnTexture: 'texturas/pan-quemado.webp',
  },

  /* -------------------------------- Fruta ------------------------------- */
  'fruta-piel-limon': {
    id: 'fruta-piel-limon',
    material: 'fruta',
    effect: 'fruta',
    label: 'Piel de limón',
    sizeText: '9 × 3 cm',
    file: 'productos/fruta-piel-limon.webp',
    pxPerMm: 11,
    // La piel amarilla, sin los bordes blancos del corte.
    area: { kind: 'rect', x: 320, y: 425, w: 870, h: 205 },
    marginMm: 2,
    corner: 'br',
    placements: ONLY_CENTER,
    light: [-0.6, -0.8],
    burnTexture: 'texturas/piel-quemada.webp',
  },

  /* ------------------------------ Chocolate ----------------------------- */
  'chocolate-tableta': {
    id: 'chocolate-tableta',
    material: 'chocolate',
    effect: 'chocolate',
    label: 'Tableta',
    sizeText: '16 × 8 cm',
    file: 'productos/chocolate-tableta.webp',
    pxPerMm: 7.4,
    area: { kind: 'rect', x: 168, y: 234, w: 1192, h: 536 },
    marginMm: 8,
    corner: 'br',
    placements: [{ maxFrac: 0.3, spot: 'esquina' }, { spot: 'centro' }],
    light: [-0.5, -0.85],
    burnTexture: WOOD_BURN,
  },
};

/** Objetos disponibles para un material del generador (vacío si todavía no hay). */
export function productsForMaterial(material: string | undefined | null): MockupProduct[] {
  const m = (material || '').toLowerCase();
  return Object.values(MOCKUP_PRODUCTS).filter((p) => p.material === m);
}

export type ProductPlacement = {
  spot: ProductSpot;
  /** Centro del sello en la foto (px). */
  cx: number;
  cy: number;
  /** Medida del dibujo del logo (mm). */
  wMm: number;
  hMm: number;
  /** false si el sello no entra en el objeto. */
  fits: boolean;
};

/** Medida del logo dentro de la placa del sello y dónde va en el objeto. */
export function resolveProductPlacement(
  product: MockupProduct,
  logoAspect: number,
  size: { widthMm: number; heightMm: number },
  /**
   * Hasta dónde llega el dibujo desde su centro, como fracción de la media diagonal del logo
   * (1 = hasta las esquinas). Un logo redondo (≈ 0,71) entra más grande en una zona redonda.
   */
  inkRadiusFrac = 1,
): ProductPlacement {
  // El logo ocupa la placa del sello manteniendo su proporción.
  const s = Math.min(size.widthMm / logoAspect, size.heightMm);
  const hMm = s;
  const wMm = s * logoAspect;
  const ppm = product.pxPerMm;
  const m = product.marginMm;
  const a = product.area;

  if (a.kind === 'circle') {
    const rMm = a.r / ppm;
    const ink = Math.min(1, Math.max(0.3, inkRadiusFrac));
    const fits = Math.hypot(wMm / 2, hMm / 2) * ink + m <= rMm;
    return { spot: 'centro', cx: a.cx, cy: a.cy, wMm, hMm, fits };
  }

  const areaW = a.w / ppm;
  const areaH = a.h / ppm;
  // Para entrar alcanza con medio margen de cada lado.
  const fits = wMm + m <= areaW && hMm + m <= areaH;
  const frac = wMm / areaW;
  const fracH = hMm / areaH;
  let spot: ProductSpot = 'centro';
  for (const rule of product.placements) {
    if (rule.maxFrac == null || frac <= rule.maxFrac) {
      spot = rule.spot;
      break;
    }
  }
  // Un logo alto que ya ocupa buena parte del objeto va al centro.
  if (fracH > 0.45) spot = 'centro';
  // Si con el margen completo no entra en la esquina o abajo, va al centro.
  if (spot !== 'centro' && (wMm + 2 * m > areaW || hMm + 2 * m > areaH)) spot = 'centro';
  let cxMm = areaW / 2;
  let cyMm = areaH / 2;
  if (spot === 'esquina') {
    cxMm = product.corner.endsWith('r') ? areaW - m - wMm / 2 : m + wMm / 2;
    cyMm = product.corner.startsWith('b') ? areaH - m - hMm / 2 : m + hMm / 2;
  } else if (spot === 'abajo') {
    cyMm = areaH - m - hMm / 2;
  }
  return { spot, cx: a.x + cxMm * ppm, cy: a.y + cyMm * ppm, wMm, hMm, fits };
}

/* ------------------------------------------------------------------ */
/* Medidas del sello (compartido entre el navegador y el servidor)     */
/* ------------------------------------------------------------------ */

/** Tamaño de las fotos de producto (px). */
export const PRODUCT_PHOTO = { w: 1536, h: 1024 };

/**
 * Límites del catálogo: lado largo 10–150 mm, lado corto hasta 60 mm. El lado corto del logo
 * puede ser menor a 5 mm: la placa del sello lleva margen (un logo de 40 × 4 mm va en una de 40 × 10).
 */
const MIN_LONG = 10;
const MAX_LONG = 150;
const MAX_SHORT = 60;

/** Medida del logo (= placa del sello) a partir de su lado más largo. */
export function logoMmFromLongSide(aspect: number, longMm: number): { wMm: number; hMm: number } {
  return aspect >= 1 ? { wMm: longMm, hMm: longMm / aspect } : { wMm: longMm * aspect, hMm: longMm };
}

/** Rango posible del lado más largo para este logo, según los límites del catálogo. */
export function longSideRange(aspect: number): { min: number; max: number } {
  // largo / corto
  const ratio = aspect >= 1 ? aspect : 1 / aspect;
  const min = MIN_LONG;
  const max = Math.floor(Math.min(MAX_LONG, MAX_SHORT * ratio));
  return { min, max: Math.max(min, max) };
}

/** Lado más largo máximo que entra en el objeto (mm, entero), o null si ni el mínimo entra. */
export function maxFitLongSide(product: MockupProduct, aspect: number, inkRadiusFrac = 1): number | null {
  const { min, max } = longSideRange(aspect);
  for (let L = max; L >= min; L--) {
    const { wMm, hMm } = logoMmFromLongSide(aspect, L);
    if (resolveProductPlacement(product, aspect, { widthMm: wMm, heightMm: hMm }, inkRadiusFrac).fits) return L;
  }
  return null;
}

/** Recorte 3:2 de la foto para el detalle de la marca (px de la foto). */
export function zoomCrop(
  product: MockupProduct,
  place: ProductPlacement,
): { x: number; y: number; w: number; h: number } {
  const ppm = product.pxPerMm;
  const lw = place.wMm * ppm;
  const lh = place.hMm * ppm;
  // La marca ocupa ~60 % del cuadro; nunca menos de 24 mm de ancho (logos muy chicos).
  let w = Math.max(lw / 0.6, (lh / 0.6) * 1.5, 24 * ppm);
  w = Math.min(w, PRODUCT_PHOTO.w);
  let h = (w * 2) / 3;
  if (h > PRODUCT_PHOTO.h) {
    h = PRODUCT_PHOTO.h;
    w = (h * 3) / 2;
  }
  const x = Math.max(0, Math.min(PRODUCT_PHOTO.w - w, place.cx - w / 2));
  const y = Math.max(0, Math.min(PRODUCT_PHOTO.h - h, place.cy - h / 2));
  return { x, y, w, h };
}
