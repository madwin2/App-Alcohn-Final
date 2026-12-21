/** Formatos de la factura (sin dependencias, testeable). */

export const TIPOS: Record<number, { letra: 'A' | 'B'; codigo: string; nombre: string }> = {
  1: { letra: 'A', codigo: '01', nombre: 'FACTURA' },
  2: { letra: 'A', codigo: '02', nombre: 'NOTA DE DÉBITO' },
  3: { letra: 'A', codigo: '03', nombre: 'NOTA DE CRÉDITO' },
  6: { letra: 'B', codigo: '06', nombre: 'FACTURA' },
  7: { letra: 'B', codigo: '07', nombre: 'NOTA DE DÉBITO' },
  8: { letra: 'B', codigo: '08', nombre: 'NOTA DE CRÉDITO' },
};

/** Nombres de FEParamGetCondicionIvaReceptor (2026-12). */
export const CONDICION_IVA: Record<number, string> = {
  1: 'IVA Responsable Inscripto',
  4: 'IVA Sujeto Exento',
  5: 'Consumidor Final',
  6: 'Responsable Monotributo',
  7: 'Sujeto No Categorizado',
  8: 'Proveedor del Exterior',
  9: 'Cliente del Exterior',
  10: 'IVA Liberado – Ley N° 19.640',
  13: 'Monotributista Social',
  15: 'IVA No Alcanzado',
  16: 'Monotributo Trabajador Independiente Promovido',
};

export const DOC_TIPO_NOMBRE: Record<number, string> = { 80: 'CUIT', 86: 'CUIL', 96: 'DNI', 99: '' };

/** 1234567.5 → "$ 1.234.567,50" (sin depender de ICU). */
export function pesos(n: number): string {
  const neg = n < 0;
  const [ent, dec] = Math.abs(n).toFixed(2).split('.');
  const miles = ent.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${neg ? '-' : ''}$ ${miles},${dec}`;
}

/** "2026-12-01" o "20261201" → "01/12/2026"; "2022-12" → "12/2022" (ARCA informa solo mes de inicio). */
export function fechaAr(f: string): string {
  if (/^\d{4}-\d{2}$/.test(f)) return `${f.slice(5, 7)}/${f.slice(0, 4)}`;
  const s = f.replace(/-/g, '');
  if (!/^\d{8}$/.test(s)) return f;
  return `${s.slice(6, 8)}/${s.slice(4, 6)}/${s.slice(0, 4)}`;
}

export function numeroComprobante(puntoVenta: number, numero: number): string {
  return `${String(puntoVenta).padStart(5, '0')}-${String(numero).padStart(8, '0')}`;
}

/** 20413065284 → "20-41306528-4" */
export function cuitConGuiones(c: string): string {
  const d = c.replace(/\D/g, '');
  return d.length === 11 ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}` : c;
}

export function documentoReceptor(docTipo: number, docNumero: string): string {
  if (docTipo === 99) return 'Consumidor final';
  const nombre = DOC_TIPO_NOMBRE[docTipo] ?? `Doc. ${docTipo}`;
  return `${nombre} ${docTipo === 80 || docTipo === 86 ? cuitConGuiones(docNumero) : docNumero}`;
}

/** Corta un texto en líneas que entran en `ancho`, según una función de medida. */
export function partirTexto(texto: string, ancho: number, medir: (s: string) => number): string[] {
  const out: string[] = [];
  for (const parrafo of texto.split('\n')) {
    let linea = '';
    for (const palabra of parrafo.split(/\s+/).filter(Boolean)) {
      const prueba = linea ? `${linea} ${palabra}` : palabra;
      if (medir(prueba) <= ancho || !linea) {
        linea = prueba;
      } else {
        out.push(linea);
        linea = palabra;
      }
    }
    out.push(linea);
  }
  return out;
}
