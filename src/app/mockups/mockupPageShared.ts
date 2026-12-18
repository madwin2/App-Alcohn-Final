/**
 * Ayudas de la página de Mockups para mandar imágenes a la IA.
 */

export const fileToDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen para IA'));
    reader.readAsDataURL(file);
  });

const loadImageFromSrc = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo cargar la imagen para IA'));
    img.src = src;
  });

/**
 * Vercel rechaza el body de serverless con 413 si supera ~4.5 MB.
 * El JSON con data URL en base64 infla ~33%, así que recortamos lado y peso.
 */
const AI_API_MAX_SIDE = 1536;
const AI_API_MAX_DATA_URL_CHARS = 2_800_000;

export async function fileToAiApiDataUrl(file: File): Promise<string> {
  const src = await fileToDataUrl(file);
  if (src.length <= AI_API_MAX_DATA_URL_CHARS) {
    const img = await loadImageFromSrc(src).catch(() => null);
    const side = img ? Math.max(img.naturalWidth, img.naturalHeight) : 0;
    if (!img || side <= AI_API_MAX_SIDE) return src;
  }

  const image = await loadImageFromSrc(src);
  const naturalW = Math.max(1, image.naturalWidth || image.width);
  const naturalH = Math.max(1, image.naturalHeight || image.height);
  let maxSide = Math.min(AI_API_MAX_SIDE, Math.max(naturalW, naturalH));

  for (let i = 0; i < 8; i += 1) {
    const scale = Math.min(1, maxSide / Math.max(naturalW, naturalH));
    const width = Math.max(1, Math.round(naturalW * scale));
    const height = Math.max(1, Math.round(naturalH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo preparar la imagen para IA');
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/png');
    if (dataUrl.length <= AI_API_MAX_DATA_URL_CHARS) return dataUrl;
    maxSide = Math.max(256, Math.floor(maxSide * 0.7));
  }

  throw new Error('La imagen es demasiado pesada para enviarla a la IA. Probá un PNG/JPG más liviano.');
}
