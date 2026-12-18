/**
 * Genera la muestra a partir del dibujo del editor: crea la solicitud, sube el
 * logo original y el dibujo (como «optimizado»), cotiza, arma los mockups de
 * cuero/madera. El envío por WhatsApp está apagado por ahora (ver abajo).
 *
 * Es el mismo recorrido que hacían las tarjetas (`mockup_solicitudes`,
 * bucket `foto`, webhook `mockups_listos`), pero el «optimizado» es lo que
 * quedó en el editor: no hay paso de aprobación aparte, el editor es la
 * aprobación.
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
  generateMockup,
  measureLogoInkBoundsFromFile,
  medidasAlternativasCmDesdeRatio,
  medidasAlternativasDesdeAnchoCm,
  resolveMockupMaterials,
  sanitizeDesignName,
  type MedidaAlternativaCm,
} from '@/lib/utils/mockupPipeline';
import { cotizarSelloRectangularCm } from '@/lib/precios/cotizacionMedida';
import type { PreciosResolverInput } from '@/lib/precios/resolverPrecioSello';
import type { MuestraMeta, MuestraResultado } from './muestrasStore';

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
}

export interface GenerarMuestraInput {
  meta: MuestraMeta;
  original: Blob;
  originalName: string;
  /** Dibujo final (negro sobre blanco). */
  dibujo: Blob;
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

function extensionDe(name: string, fallback: string) {
  const parts = name.split('.');
  return parts.length > 1 ? parts[parts.length - 1].toLowerCase() : fallback;
}

export async function generarMuestra(input: GenerarMuestraInput): Promise<{
  row: MockupSolicitudRow;
  resultado: MuestraResultado;
  nombre: string;
  previews: { cuero: string | null; madera: string | null };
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
    material: meta.material,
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

    const { error: upErr } = await updateMockupSolicitud(id, {
      nombre_muestra: nombre || null,
      nombre_slug: slug,
      archivo_base_url: baseUrl,
      archivo_base_path: basePath,
      imagen_optimizada_url: `${optimizedUrl}${optimizedUrl.includes('?') ? '&' : '?'}v=1`,
      imagen_optimizada_path: optimizedPath,
      intentos_optimizacion: 1,
      preparado_con_simplificar_ia: meta.usoIa === 'simplificar',
      validacion: {
        approved: true,
        details: 'Muestra armada en el editor de Mockups.',
        hasTransparentBackground: false,
        hasWhiteBackground: true,
        isMonochrome: true,
        editor: true,
        uso_ia: meta.usoIa,
        chequeo_fresa: input.fresa.map((f) => ({ medida: f.label, graves: f.graves, se_nota: f.seNota })),
      },
      logo_trazo_ancho_px: m.widthPx,
      logo_trazo_alto_px: m.heightPx,
      logo_trazo_ratio_w_h: m.ratioWOverH,
      logo_trazo_ratio_label: m.ratioLabel,
      logo_trazo_bbox_fallback: m.usedFallbackFullImage,
      medidas_cotizacion_json: medidasJson,
      mensaje_error: null,
    });
    if (upErr) throw upErr;

    const patch: Parameters<typeof updateMockupSolicitud>[1] = {
      mockup_cuero_url: null,
      mockup_cuero_path: null,
      mockup_madera_url: null,
      mockup_madera_path: null,
    };
    const previews: { cuero: string | null; madera: string | null } = { cuero: null, madera: null };
    for (const mat of resolveMockupMaterials(meta.material)) {
      onPaso?.(mat === 'cuero' ? 'Armando el mockup en cuero…' : 'Armando el mockup en madera…');
      const file = await generateMockup(optimizedFile, mat);
      const path = `mockups/solicitudes/${id}/mockup_${mat}.jpg`;
      const url = await uploadFile('foto', file, path);
      if (mat === 'cuero') {
        patch.mockup_cuero_url = url;
        patch.mockup_cuero_path = path;
        previews.cuero = URL.createObjectURL(file);
      } else {
        patch.mockup_madera_url = url;
        patch.mockup_madera_path = path;
        previews.madera = URL.createObjectURL(file);
      }
    }
    patch.estado = 'completado';
    const { data: row, error } = await updateMockupSolicitud(id, patch);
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
      previews,
      resultado: {
        solicitudId: id,
        mockupCueroUrl: row.mockup_cuero_url ?? null,
        mockupMaderaUrl: row.mockup_madera_url ?? null,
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
