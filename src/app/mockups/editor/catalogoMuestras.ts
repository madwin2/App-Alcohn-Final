/**
 * Materiales y productos del generador de muestras de la web (repo «Alcohn Web»:
 * `/api/mockups/generate` con `material` y `/api/mockups/product` con `objeto`).
 * Los ids tienen que coincidir con los de la web (`mockupScenes/scenes.ts` y
 * `mockupScenes/products.ts`); si allá se suma uno, se agrega acá.
 */

export interface OpcionMuestra {
  id: string;
  label: string;
}

export const MATERIALES_MUESTRA: OpcionMuestra[] = [
  { id: 'cuero', label: 'Cuero' },
  { id: 'madera', label: 'Madera' },
  { id: 'cuerina', label: 'Cuerina' },
  { id: 'carton-kraft', label: 'Cartón kraft' },
  { id: 'carton-gris', label: 'Cartón gris' },
  { id: 'ceramica', label: 'Cerámica' },
  { id: 'lacre', label: 'Lacre' },
  { id: 'jabon', label: 'Jabón' },
  { id: 'pan', label: 'Pan' },
  { id: 'fruta', label: 'Fruta' },
  { id: 'hielo', label: 'Hielo' },
  { id: 'chocolate', label: 'Chocolate' },
];

export interface GrupoProductos {
  grupo: string;
  productos: OpcionMuestra[];
}

export const PRODUCTOS_MUESTRA: GrupoProductos[] = [
  {
    grupo: 'Cuero',
    productos: [
      { id: 'cuero-billetera', label: 'Billetera' },
      { id: 'cuero-billetera-mujer', label: 'Billetera de mujer' },
      { id: 'cuero-cartera', label: 'Cartera' },
      { id: 'cuero-cinturon', label: 'Cinturón' },
      { id: 'cuero-delantal', label: 'Delantal' },
      { id: 'cuero-etiqueta-jean', label: 'Etiqueta de jean' },
      { id: 'cuero-etiqueta-colgante', label: 'Etiqueta colgante' },
      { id: 'cuero-llavero', label: 'Llavero' },
      { id: 'cuero-matera', label: 'Matera' },
      { id: 'cuero-sobre', label: 'Sobre' },
      { id: 'cuero-vaina-cuchillo', label: 'Vaina de cuchillo' },
    ],
  },
  {
    grupo: 'Madera',
    productos: [
      { id: 'madera-tabla-picada', label: 'Tabla de picada' },
      { id: 'madera-tabla-asado', label: 'Tabla de asado' },
      { id: 'madera-caja-vino', label: 'Caja de vino' },
      { id: 'madera-caja-te', label: 'Caja de té' },
      { id: 'madera-mango-cuchillo', label: 'Mango de cuchillo' },
    ],
  },
  {
    grupo: 'Packaging',
    productos: [
      { id: 'packaging-caja-kraft', label: 'Caja kraft' },
      { id: 'packaging-bolsa-kraft', label: 'Bolsa kraft' },
      { id: 'packaging-etiqueta-carton', label: 'Etiqueta de cartón' },
    ],
  },
  {
    grupo: 'Alimentos y otros',
    productos: [
      { id: 'pan-hamburguesa', label: 'Pan de hamburguesa' },
      { id: 'pan-campo', label: 'Pan de campo' },
      { id: 'pan-cookie', label: 'Cookie' },
      { id: 'fruta-piel-limon', label: 'Piel de limón' },
      { id: 'chocolate-tableta', label: 'Tableta de chocolate' },
      { id: 'ceramica-taza', label: 'Taza' },
      { id: 'ceramica-plato', label: 'Plato' },
      { id: 'lacre-invitacion', label: 'Invitación con lacre' },
    ],
  },
];

const LABELS = new Map<string, string>([
  ...MATERIALES_MUESTRA.map((m) => [m.id, m.label] as const),
  ...PRODUCTOS_MUESTRA.flatMap((g) => g.productos.map((p) => [p.id, p.label] as const)),
]);

export const labelMuestra = (id: string) => LABELS.get(id) ?? id;
