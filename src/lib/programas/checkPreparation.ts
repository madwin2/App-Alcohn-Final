import { chequearSvg } from '@/lib/fresa/chequeoFresa';
import { fetchSvgText, isSvgUrl } from '@/lib/fresa/useFresaReport';
import { observedSvgForStamp, preparationFingerprint, type PreparationDocument, type PreparationObservation, type StampPlacement } from './preparation';
import { FRESA_ANALYSIS_VERSION } from '@/lib/fresa/config';
import { placedRepasoPieces } from './repasoPieces';

/** El análisis guardado sigue valiendo: mismo SVG, misma medida y receta, misma versión. */
function isStillChecked(s: StampPlacement, svg: string): boolean {
  const f = s.fine;
  return !!f && f.analysisVersion === FRESA_ANALYSIS_VERSION && f.outcome !== 'sin_analisis' && !!f.inputHash
    && f.inputHash === preparationFingerprint(svg) && f.recipe === s.recipe
    && Math.abs(f.widthMm - s.widthMm) < 0.01 && Math.abs(f.heightMm - s.heightMm) < 0.01;
}

/** Chequeo previo: solo analiza los sellos que cambiaron; nunca toca el vector comercial ni presume leer EPS. */
export async function checkPreparation(document: PreparationDocument, observation?: PreparationObservation | null): Promise<PreparationDocument> {
  const stamps = [];
  for (const s of document.stamps) {
    // Por defecto, repaso completo: más seguro que dejar algo sin la 0,2.
    // El análisis igual queda guardado para recomendar el parcial.
    const mode = s.fine?.mode ?? 'whole';
    if (s.excluded) { stamps.push(s); continue; }
    const actual = observation?.stamps.find((a) => a.instanceId === s.instanceId);
    const base = { mode, scope: s.fine?.scope ?? 'full' as const, widthMm: s.widthMm, heightMm: s.heightMm, recipe: s.recipe, analysisVersion: FRESA_ANALYSIS_VERSION };
    try {
      const observedSvg = !s.vectorSvg && observedSvgForStamp(s, observation);
      const svg = s.vectorSvg || observedSvg || (isSvgUrl(s.sourceUrl) ? await fetchSvgText(s.sourceUrl) : null);
      if (!svg) throw new Error('Sin SVG');
      // Si el sello no cambió (mismo vector, medida y mecanizado) ya tiene su
      // análisis guardado: no se vuelve a calcular.
      if (isStillChecked(s, svg)) { stamps.push(s); continue; }
      const report = await chequearSvg(svg, { mode: 'fabricacion', longSideMm: Math.max(s.widthMm, s.heightMm), stampType: s.recipe });
      if (!report.passes || report.status === 'error') throw new Error('Sin análisis');
      // Piezas que necesitan la 0,2, en el marco donde el gadget ubica el diseño
      // (el observado de Aspire ya viene espejado y girado).
      const machined = s.vectorSvg ? !!s.vectorAlreadyMachined : !!observedSvg;
      // Elegido a mano: se respeta tal cual (las partes van en proporción al sello,
      // así que siguen valiendo si cambia la medida). Si no, lo que eligió el chequeo.
      const manual = s.fine?.mode === 'auto' && s.fine.manual ? s.fine.pieces ?? [] : null;
      const pieces = manual ?? placedRepasoPieces(report.passes.repaso.pieces, machined);
      // La 0,2 hace falta solo si saca algo que se note. Lo que tampoco ella
      // resuelve es del diseño: repasar el sello entero no lo arregla.
      const needsFine = manual ? manual.length > 0 : report.passes.outcome === 'sin_receta' || report.passes.repaso.zones.length > 0;
      stamps.push({ ...s, fine: { ...base, needsFine, inputHash: preparationFingerprint(svg),
        geometryHash: observedSvg ? actual?.geometryHash : undefined,
        outcome: manual ? (manual.length ? 'repaso_sugerido' : 'sin_repaso') : report.passes.outcome,
        ...(pieces.length ? { pieces } : {}), ...(manual ? { manual: true } : {}) } });
    } catch {
      stamps.push({ ...s, fine: { ...base, needsFine: true, inputHash: '', outcome: 'sin_analisis' } });
    }
  }
  return { ...document, stamps };
}
