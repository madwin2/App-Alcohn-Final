import { useCallback, useEffect, useState } from 'react';
import {
  fetchParametrosFiscales,
  insertParametrosFiscales,
  type ParametrosFiscalesVigentes,
} from '@/lib/supabase/services/fiscal.service';
import { DEFAULT_PARAMETROS_FISCALES, type ParametrosFiscales } from '@/lib/fiscal/parametrosFiscales';

const EVENTO = 'alcohn-fiscal-parametros';

/** Parámetros fiscales vigentes, compartidos entre Gastos, Economía y la calculadora. */
export function useParametrosFiscales(enabled: boolean) {
  const [estado, setEstado] = useState<ParametrosFiscalesVigentes>({
    params: DEFAULT_PARAMETROS_FISCALES,
    effectiveFrom: null,
    note: null,
    sinTabla: false,
  });
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);

  const recargar = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    try {
      setEstado(await fetchParametrosFiscales());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    void recargar();
    const on = () => void recargar();
    window.addEventListener(EVENTO, on);
    return () => window.removeEventListener(EVENTO, on);
  }, [recargar]);

  const guardar = useCallback(async (params: ParametrosFiscales, note?: string) => {
    await insertParametrosFiscales(params, note);
    window.dispatchEvent(new CustomEvent(EVENTO));
  }, []);

  return { ...estado, loading, error, recargar, guardar };
}
