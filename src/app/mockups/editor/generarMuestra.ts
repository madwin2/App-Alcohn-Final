/**
 * Genera la muestra a partir del dibujo del editor: crea la solicitud, sube el
 * logo original y el dibujo (como «optimizado»), cotiza y pide las imágenes al
 * generador de muestras de la web (materiales y productos, vía
 * `/api/mockup-web`). Las imágenes se arman con el dibujo «como sale»: lo que la
 * fresa no saca a la medida elegida queda rellenado. El envío por WhatsApp está
 * apagado por ahora (ver abajo).
 *
 * Tabla `mockup_solicitudes` y bucket `foto`, como siempre; cuero y madera
 * también van a `mockup_cuero_url` / `mockup_madera_url` (historial y web), y
 * todas las imágenes a `validacion.muestras`.
 */
import { supabase } from '@/lib/supabase/client';
import { uploadFile } from '@/lib/supabase/services/storage.service';
import {
  insertMockupSolicitud,
  notifyMockupsReadyWhatsApp,
  updateMockupSolicitud,
  type MedidaCotizacionWebhookItem,
  type MockupSolicitudRow,
} from '@/lib/supabase/services/mockupSolicitudes.service';
import {
  measureLogoInkBoundsFromFile,
  medidasAlternativasCmDesdeRatio,
  medidasAlternativasDesdeAnchoCm,
  sanitizeDesignName,
  type MedidaAlternativaCm,
} from '@/lib/utils/mockupPipeline';
import { labelMuestra } from './catalogoMuestras';
import { cotizarSelloRectangularCm } from '@/lib/precios/cotizacionMedida';
import type { PreciosResolverInput } from '@/lib/precios/resolverPrecioSello';
import type { MuestraGenerada, MuestraMeta, MuestraResultado } from './muestrasStore';

/**
 * Envío automático al cliente apagado (2026-12-18): el mensaje `mockups_listos`
 * todavía no está armado con la API de Meta. El número se guarda igual en la
 * solicitud. Ver Q-MOCK-004.
 */
const ENVIAR_POR_WHATSAPP = false;

export const formatArs = (value: number) =>
  new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(value);

export function parseAnchoCm(raw: string): number | null {
  const n = Number(raw.trim().replace(',', '.'));
  return raw.trim() && Number.isFinite(n) && n > 0 ? n : null;
}

/** Las tres medidas a cotizar, con la proporción del dibujo. */
export function medidasDeMuestra(meta: Pick<MuestraMeta, 'medidaModo' | 'anchoCm'>, ratioWOverH: number): MedidaAlternativaCm[] {
  const ancho = meta.medidaModo === 'ancho' ? parseAnchoCm(meta.anchoCm) : null;
  if (ancho != null) {
    // Ordenadas de menor a mayor para leerlas fácil.
    return medidasAlternativasDesdeAnchoCm(ancho, ratioWOverH).sort((a, b) => a.anchoCm - b.anchoCm);
  }
  return medidasAlternativasCmDesdeRatio(ratioWOverH);
}

/** Lado largo de una medida (mm), que es lo que usa el chequeo de fresa. */
export const ladoLargoMm = (m: MedidaAlternativaCm) => Math.max(m.anchoCm, m.altoCm) * 10;

export function precioDe(m: MedidaAlternativaCm, precios: PreciosResolverInput | null): number | null {
  if (!precios) return null;
  return cotizarSelloRectangularCm(m.anchoCm, m.altoCm, precios)?.precioTransferencia ?? null;
}

export interface FresaResumenMedida {
  label: string;
  graves: number;
  seNota: number;
  /** % del dibujo que la fresa no saca (se rellena). */
  rellenoPct: number | null;
}

export interface GenerarMuestraInput {
  meta: MuestraMeta;
  original: Blob;
  originalName: string;
  /** Dibujo final (negro sobre blanco). */
  dibujo: Blob;
  /** Dibujo «como sale» a `medidaMuestra` (negro sobre blanco, recortado). */
  comoSale: Blob;
  /** Medida a la que se arman las imágenes. */
  medidaMuestra: MedidaAlternativaCm;
  medidas: MedidaAlternativaCm[];
  precios: PreciosResolverInput | null;
  /** Chequeo de fresa de cada medida, para guardar con la solicitud. */
  fresa: FresaResumenMedida[];
  onPaso?: (texto: string) => void;
}

async function sugerirNombre(fileName: string): Promise<string | null> {
  try {
    const res = await fetch('/api/suggest-mockup-name', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName, validationDetails: 'Muestra armada en el editor.' }),
    });
    const j = (await res.json()) as { ok?: boolean; suggestedName?: string };
    return j.ok && j.suggestedName ? j.suggestedName.trim() : null;
  } catch {
    return null;
  }
}

/** Columna `material` de la solicitud (solo conoce cuero / madera / ambos). */
function materialColumna(materiales: string[]): 'cuero' | 'madera' | 'ambos' {
  const c = materiales.includes('cuero');
  const m = materiales.includes('madera');
  return c && !m ? 'cuero' : m && !c ? 'madera' : 'ambos';
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error ?? new Error('No se pudo leer la imagen'));
    r.readAsDataURL(blob);
  });
}

async function subirDataUrl(dataUrl: string, path: string): Promise<string> {
  const blob = await (await fetch(dataUrl)).blob();
  const file = new File([blob], path.split('/').pop() || 'muestra.jpg', { type: blob.type || 'image/jpeg' });
  return uploadFile('foto', file, path);
}

/** Llama al generador de muestras de la web por el puente de la app. */
async function llamarWeb(endpoint: 'generate' | 'product', body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const res = await fetch('/api/mockup-web', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ endpoint, body }),
  });
  let j: Record<string, unknown> = {};
  try {
    j = (await res.json()) as Record<string, unknown>;
  } catch {
    // respuesta sin JSON
  }
  if (!res.ok || j.success !== true) {
    const err = j.error as { message?: string } | undefined;
    throw new Error(err?.message || `El generador respondió ${res.status}`);
  }
  return j;
}

async function enParalelo<T>(items: T[], n: number, fn: (item: T, i: number) => Promise<void>) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
}

/**
 * PNG negro sobre blanco de una cobertura, recortado a la tinta con un margen
 * y achicado a `maxSide` (el generador de la web no necesita más).
 */
export async function coverageToPngBlob(cov: Uint8Array, width: number, height: number, maxSide = 2000): Promise<Blob> {
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (cov[y * width + x] < 128) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) throw new Error('El dibujo está vacío');
  const margin = Math.round(Math.max(maxX - minX, maxY - minY) * 0.04) + 2;
  const x0 = Math.max(0, minX - margin);
  const y0 = Math.max(0, minY - margin);
  const cw = Math.min(width, maxX + 1 + margin) - x0;
  const ch = Math.min(height, maxY + 1 + margin) - y0;
  const src = document.createElement('canvas');
  src.width = cw;
  src.height = ch;
  const sctx = src.getContext('2d');
  if (!sctx) throw new Error('No se pudo exportar');
  const img = sctx.createImageData(cw, ch);
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const v = 255 - cov[(y + y0) * width + (x + x0)];
      const p = (y * cw + x) * 4;
      img.data[p] = v;
      img.data[p + 1] = v;
      img.data[p + 2] = v;
      img.data[p + 3] = 255;
    }
  }
  sctx.putImageData(img, 0, 0);
  const k = Math.min(1, maxSide / Math.max(cw, ch));
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(cw * k));
  out.height = Math.max(1, Math.round(ch * k));
  const octx = out.getContext('2d');
  if (!octx) throw new Error('No se pudo exportar');
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(src, 0, 0, out.width, out.height);
  return new Promise((resolve, reject) => out.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo exportar'))), 'image/png'));
}

function extensionDe(name: string, fallback: string) {
  const parts = name.split('.');
  return parts.length > 1 ? parts[parts.length - 1].toLowerCase() : fallback;
}

export async function generarMuestra(input: GenerarMuestraInput): Promise<{
  row: MockupSolicitudRow;
  resultado: MuestraResultado;
  nombre: string;
  /** Imágenes que no se pudieron armar (las demás sí). */
  fallidas: string[];
}> {
  const { meta, onPaso } = input;
  const id = crypto.randomUUID();
  let nombre = meta.nombre.trim();
  const wa = meta.whatsapp.trim().slice(0, 40) || null;

  onPaso?.('Creando la solicitud…');
  const { data: authData } = await supabase.auth.getUser();
  const { data: inserted, error: insErr } = await insertMockupSolicitud({
    id,
    nombre_muestra: nombre || null,
    nombre_slug: sanitizeDesignName(nombre || `muestra-${id.slice(0, 8)}`),
    whatsapp: wa,
    material: materialColumna(meta.materiales),
    omitir_analisis: true,
    estado: 'procesando',
    creado_por: authData.user?.id ?? null,
  });
  if (insErr || !inserted) throw new Error(insErr?.message || 'No se pudo crear la solicitud.');

  try {
    onPaso?.('Subiendo archivos…');
    const ext = extensionDe(input.originalName, 'png');
    const basePath = `mockups/solicitudes/${id}/original.${ext}`;
    const baseFile = new File([input.original], `original.${ext}`, { type: input.original.type || 'image/png' });
    const baseUrl = await uploadFile('foto', baseFile, basePath);

    if (!nombre) {
      const sugerido = await sugerirNombre(input.originalName);
      if (sugerido) nombre = sugerido;
    }
    const slug = sanitizeDesignName(nombre || `muestra-${id.slice(0, 8)}`);

    const optimizedPath = `mockups/solicitudes/${id}/optimizado.png`;
    const optimizedFile = new File([input.dibujo], `${slug}_optimizado.png`, { type: 'image/png' });
    const optimizedUrl = await uploadFile('foto', optimizedFile, optimizedPath);
    const m = await measureLogoInkBoundsFromFile(optimizedFile);

    const medidasJson: MedidaCotizacionWebhookItem[] = input.medidas
      .map((alt, i) => ({ alt, i }))
      .filter(({ i }) => meta.enviar[i] !== false)
      .map(({ alt }) => {
        const precio = precioDe(alt, input.precios);
        return {
          label: alt.label,
          ancho_cm: alt.anchoCm,
          alto_cm: alt.altoCm,
          precio_transferencia_ars: precio,
          precio_transferencia_texto: precio != null ? formatArs(precio) : null,
        };
      });

    let validacion: Record<string, unknown> = {};
    const { error: upErr } = await updateMockupSolicitud(id, {
      nombre_muestra: nombre || null,
      nombre_slug: slug,
      archivo_base_url: baseUrl,
      archivo_base_path: basePath,
      imagen_optimizada_url: `${optimizedUrl}${optimizedUrl.includes('?') ? '&' : '?'}v=1`,
      imagen_optimizada_path: optimizedPath,
      intentos_optimizacion: 1,
      preparado_con_simplificar_ia: meta.usoIa === 'simplificar',
      validacion: (validacion = {
        approved: true,
        details: 'Muestra armada en el editor de Mockups.',
        hasTransparentBackground: false,
        hasWhiteBackground: true,
        isMonochrome: true,
        editor: true,
        uso_ia: meta.usoIa,
        chequeo_fresa: input.fresa.map((f) => ({ medida: f.label, graves: f.graves, se_nota: f.seNota, relleno_pct: f.rellenoPct })),
        muestra_como_sale: true,
      }),
      logo_trazo_ancho_px: m.widthPx,
      logo_trazo_alto_px: m.heightPx,
      logo_trazo_ratio_w_h: m.ratioWOverH,
      logo_trazo_ratio_label: m.ratioLabel,
      logo_trazo_bbox_fallback: m.usedFallbackFullImage,
      medidas_cotizacion_json: medidasJson,
      mensaje_error: null,
    });
    if (upErr) throw upErr;

    // Imágenes: cada material y producto, de a tres a la vez.
    const logo = await blobToDataUrl(input.comoSale);
    const m0 = input.medidaMuestra;
    const sizeTxt = `${Math.round(m0.anchoCm * 10)}x${Math.round(m0.altoCm * 10)}mm`;
    const pedidos: Array<{ tipo: MuestraGenerada['tipo']; id: string }> = [
      ...meta.materiales.map((mid) => ({ tipo: 'material' as const, id: mid })),
      ...meta.productos.map((pid) => ({ tipo: 'producto' as const, id: pid })),
    ];
    const muestras: Array<MuestraGenerada | null> = new Array(pedidos.length).fill(null);
    const fallidas: string[] = [];
    let hechas = 0;
    onPaso?.(`Armando las imágenes (0 de ${pedidos.length})…`);
    await enParalelo(pedidos, 3, async (ped, k) => {
      try {
        const res =
          ped.tipo === 'material'
            ? await llamarWeb('generate', { logo, size: sizeTxt, material: ped.id })
            : await llamarWeb('product', { logo, objeto: ped.id, ladoMayorMm: ladoLargoMm(m0) });
        const principal = (res.mockupUrl ?? res.imageUrl) as string | undefined;
        if (!principal) throw new Error('El generador no devolvió imagen');
        const base = `mockups/solicitudes/${id}/${ped.tipo}_${ped.id}`;
        const url = await subirDataUrl(principal, `${base}.jpg`);
        const zoom = typeof res.zoomUrl === 'string' ? await subirDataUrl(res.zoomUrl, `${base}_detalle.jpg`) : null;
        muestras[k] = {
          tipo: ped.tipo,
          id: ped.id,
          label: labelMuestra(ped.id),
          url,
          zoomUrl: zoom,
          noEntra: res.fits === false ? true : undefined,
        };
      } catch (e) {
        fallidas.push(`${labelMuestra(ped.id)}: ${e instanceof Error ? e.message : 'error'}`);
      } finally {
        hechas++;
        onPaso?.(`Armando las imágenes (${hechas} de ${pedidos.length})…`);
      }
    });
    const listas = muestras.filter((x): x is MuestraGenerada => x != null);
    if (listas.length === 0) throw new Error(fallidas[0] ?? 'No se pudo armar ninguna imagen');
    const cuero = listas.find((x) => x.tipo === 'material' && x.id === 'cuero') ?? null;
    const madera = listas.find((x) => x.tipo === 'material' && x.id === 'madera') ?? null;

    const { data: row, error } = await updateMockupSolicitud(id, {
      mockup_cuero_url: cuero?.url ?? null,
      mockup_cuero_path: cuero ? `mockups/solicitudes/${id}/material_cuero.jpg` : null,
      mockup_madera_url: madera?.url ?? null,
      mockup_madera_path: madera ? `mockups/solicitudes/${id}/material_madera.jpg` : null,
      validacion: { ...validacion, muestras: listas, muestras_medida: m0.label },
      estado: 'completado',
    });
    if (error || !row) throw error || new Error('No se pudo guardar el mockup');

    let whatsappAviso: MuestraResultado['whatsappAviso'] = 'sin_whatsapp';
    if (wa && ENVIAR_POR_WHATSAPP) {
      onPaso?.('Mandando por WhatsApp…');
      const notify = await notifyMockupsReadyWhatsApp({
        whatsapp: wa,
        nombre: nombre || slug || 'Cliente',
        solicitudId: id,
        mockupCueroUrl: row.mockup_cuero_url ?? null,
        mockupMaderaUrl: row.mockup_madera_url ?? null,
        medidasCotizacion: medidasJson,
      });
      whatsappAviso = notify.ok ? 'enviado' : 'error';
    }

    return {
      row,
      nombre,
      fallidas,
      resultado: {
        solicitudId: id,
        mockupCueroUrl: row.mockup_cuero_url ?? null,
        mockupMaderaUrl: row.mockup_madera_url ?? null,
        muestras: listas,
        medidaLabel: m0.label,
        at: new Date().toISOString(),
        whatsappAviso,
      },
    };
  } catch (error) {
    await updateMockupSolicitud(id, {
      estado: 'error',
      mensaje_error: error instanceof Error ? error.message : 'Error desconocido',
    }).catch(() => {});
    throw error;
  }
}
