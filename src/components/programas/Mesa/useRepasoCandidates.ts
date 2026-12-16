import { useEffect, useState } from 'react';
import { chequearSvg } from '@/lib/fresa/chequeoFresa';
import { fetchSvgText, isSvgUrl } from '@/lib/fresa/useFresaReport';
import { preparationFingerprint, type FinePiece, type StampPlacement } from '@/lib/programas/preparation';
import { candidateRepasoPieces } from '@/lib/programas/repasoPieces';

export interface RepasoCandidates { pieces: FinePiece[]; inputHash: string }

/**
 * Piezas del diseño que se pueden elegir para el repaso 0,2, con el mismo
 * análisis que hace «Guardar y chequear» (queda compartido en su caché).
 */
export function useRepasoCandidates(stamp: StampPlacement | null): RepasoCandidates | null {
  const key = stamp ? JSON.stringify([stamp.instanceId, stamp.vectorSvg ?? stamp.sourceUrl, stamp.widthMm, stamp.heightMm, stamp.recipe]) : '';
  const [state, setState] = useState<{ key: string; value: RepasoCandidates | null }>({ key: '', value: null });
  useEffect(() => {
    if (!stamp) return;
    let alive = true;
    void (async () => {
      const svg = stamp.vectorSvg ?? (isSvgUrl(stamp.sourceUrl) ? await fetchSvgText(stamp.sourceUrl) : null);
      if (!svg) throw new Error('Sin SVG');
      const report = await chequearSvg(svg, { mode: 'fabricacion', longSideMm: Math.max(stamp.widthMm, stamp.heightMm), stampType: stamp.recipe });
      const machined = !!stamp.vectorSvg && !!stamp.vectorAlreadyMachined;
      return { pieces: candidateRepasoPieces(report.passes?.repaso.pieces ?? [], machined), inputHash: preparationFingerprint(svg) };
    })().then((value) => { if (alive) setState({ key, value }); }, () => { if (alive) setState({ key, value: null }); });
    return () => { alive = false; };
  // El key contiene todo lo que usa el análisis.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state.key === key ? state.value : null;
}
