/**
 * Fuentes para la herramienta de texto: unas de Google Fonts (se bajan la
 * primera vez que se usan), las de la computadora (Chrome/Edge, con permiso) y
 * archivos .ttf/.otf/.woff que se suban (quedan mientras la página está abierta).
 */

export const FUENTES_GOOGLE = [
  'Montserrat',
  'Poppins',
  'Roboto',
  'Open Sans',
  'Lato',
  'Raleway',
  'Josefin Sans',
  'Oswald',
  'Bebas Neue',
  'Anton',
  'Archivo Black',
  'Righteous',
  'Playfair Display',
  'Lora',
  'Merriweather',
  'Cormorant Garamond',
  'Cinzel',
  'Abril Fatface',
  'Roboto Slab',
  'Alfa Slab One',
  'Courier Prime',
  'Pacifico',
  'Lobster',
  'Dancing Script',
  'Great Vibes',
  'Satisfy',
  'Permanent Marker',
];

export const FUENTES_SISTEMA = ['Arial', 'Helvetica', 'Times New Roman', 'Georgia', 'Verdana', 'Impact', 'Courier New'];

const pedidas = new Set<string>();

/** Pide la fuente (si es de Google, agrega su CSS) y espera a que esté lista para dibujar. */
export async function cargarFuente(family: string, bold: boolean, italic: boolean): Promise<void> {
  if (FUENTES_GOOGLE.includes(family) && !pedidas.has(family)) {
    pedidas.add(family);
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:ital,wght@0,400;0,700;1,400;1,700&display=swap`;
    document.head.appendChild(link);
    await new Promise<void>((resolve) => {
      link.onload = () => resolve();
      link.onerror = () => resolve();
    });
  }
  try {
    await document.fonts.load(`${italic ? 'italic ' : ''}${bold ? '700' : '400'} 40px "${family}"`);
  } catch {
    // Sin la fuente se dibuja con la de reemplazo del navegador.
  }
}

interface LocalFontData {
  family: string;
}

/** Fuentes instaladas en la computadora (pide permiso). Null si el navegador no deja. */
export async function fuentesDeLaCompu(): Promise<string[] | null> {
  const q = (window as unknown as { queryLocalFonts?: () => Promise<LocalFontData[]> }).queryLocalFonts;
  if (!q) return null;
  try {
    const list = await q();
    return [...new Set(list.map((f) => f.family))].sort((a, b) => a.localeCompare(b));
  } catch {
    return null;
  }
}

/** Carga un archivo de fuente y devuelve el nombre con el que se usa. */
export async function subirFuente(file: File): Promise<string> {
  const family = file.name.replace(/\.(ttf|otf|woff2?)$/i, '').trim() || 'Fuente subida';
  const face = new FontFace(family, await file.arrayBuffer());
  await face.load();
  document.fonts.add(face);
  return family;
}
