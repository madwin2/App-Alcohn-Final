-- Candado para confirm-web-order (2026-12-03).
--
-- Problema: al pagarse una orden web, la Edge Function confirm-web-order se
-- dispara varias veces casi juntas (trigger al pasar a "pagado" + un trigger por
-- cada sello insertado). Cada copia borraba e insertaba los sellos, y dos copias
-- en paralelo dejaban el mismo ítem duplicado.
--
-- Solución: antes de tocar sellos, la función "reclama" la orden con un UPDATE
-- atómico. Solo una copia gana; las demás que lleguen dentro de la ventana
-- (2 minutos) salen sin hacer nada. Pasada la ventana se puede reintentar
-- (p. ej. si el WhatsApp falló).
-- =============================================================================

ALTER TABLE public.web_pedido_confirm_log
  ADD COLUMN IF NOT EXISTS processing_started_at timestamptz;

CREATE OR REPLACE FUNCTION public.claim_web_order_confirm(
  p_orden_id uuid,
  p_window_seconds integer DEFAULT 120
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_claimed uuid;
BEGIN
  INSERT INTO public.web_pedido_confirm_log AS l (orden_id, success, processing_started_at)
  VALUES (p_orden_id, false, now())
  ON CONFLICT (orden_id) DO UPDATE
    SET processing_started_at = now()
    WHERE l.success IS NOT TRUE
      AND (
        l.processing_started_at IS NULL
        OR l.processing_started_at < now() - make_interval(secs => p_window_seconds)
      )
  RETURNING l.orden_id INTO v_claimed;

  RETURN v_claimed IS NOT NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_web_order_confirm(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_web_order_confirm(uuid, integer) TO service_role;
