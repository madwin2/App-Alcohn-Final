-- =====================================================
-- Pedido sin mensajes automáticos (14/12/2026)
-- =====================================================
-- En el alta manual, si se marca «No enviar aviso de confirmación», ahora se puede marcar
-- también «Tampoco mandar mensajes automáticos por el resto del pedido».
-- Eso guarda ordenes.sin_mensajes_automaticos = true y:
--   - enviar_webhook_pedido(...) no manda nada para ese pedido (diseño vectorizado, pedido listo,
--     accesorio listo, pedido enviado, recordatorio de pago, etc.) y devuelve false.
--     No queda fila en webhook_logs, así que tampoco hay reintentos.
--   - La app no llama a webhook-bot para ese pedido (invokeBotWebhook) ni pregunta por
--     «pedido actualizado».
-- Lo de cliente (contacto comercial, seguimientos de recompra) no depende del pedido y sigue igual.
--
-- Correr ANTES de desplegar la app que manda la columna en el alta.
-- =====================================================

ALTER TABLE public.ordenes
  ADD COLUMN IF NOT EXISTS sin_mensajes_automaticos boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.ordenes.sin_mensajes_automaticos IS
  'true: no se manda ningún WhatsApp automático de este pedido (se elige en el alta manual).';

CREATE OR REPLACE FUNCTION public.pedido_sin_mensajes_automaticos(
  p_orden_id uuid,
  p_sello_id uuid DEFAULT NULL,
  p_datos jsonb DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_orden uuid := p_orden_id;
  v_txt text;
BEGIN
  IF v_orden IS NULL AND p_sello_id IS NOT NULL THEN
    SELECT orden_id INTO v_orden FROM public.sellos WHERE id = p_sello_id;
  END IF;

  IF v_orden IS NULL AND p_datos IS NOT NULL THEN
    v_txt := COALESCE(p_datos->>'numero_pedido', p_datos->>'orden_id');
    IF v_txt ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      v_orden := v_txt::uuid;
    END IF;
  END IF;

  IF v_orden IS NULL THEN
    RETURN false;
  END IF;

  RETURN COALESCE(
    (SELECT o.sin_mensajes_automaticos FROM public.ordenes o WHERE o.id = v_orden),
    false
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.pedido_sin_mensajes_automaticos(uuid, uuid, jsonb) FROM anon;

CREATE OR REPLACE FUNCTION public.enviar_webhook_pedido(p_tipo_actualizacion text, p_numero_telefono text, p_nombre text, p_datos jsonb, p_orden_id uuid DEFAULT NULL::uuid, p_sello_id uuid DEFAULT NULL::uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_url_edge_function TEXT := 'https://dgbyrejfcqearevvzdmf.supabase.co/functions/v1/webhook-bot';
  v_request_id BIGINT;
  v_log_id UUID;
  v_body JSONB;
  v_headers JSONB;
  v_anon_key TEXT := 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRnYnlyZWpmY3FlYXJldnZ6ZG1mIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjAzNzQwNDAsImV4cCI6MjA3NTk1MDA0MH0.H-JC5wb3b4xSKSXGY8Sgh4_qyapWJgUZORgvK7ogCAM';
BEGIN
  -- Pedido marcado «sin mensajes automáticos» en el alta: no se manda nada.
  IF public.pedido_sin_mensajes_automaticos(p_orden_id, p_sello_id, p_datos) THEN
    RAISE NOTICE 'enviar_webhook_pedido: % omitido (pedido sin mensajes automáticos)', p_tipo_actualizacion;
    RETURN FALSE;
  END IF;

  v_body := jsonb_build_object(
    'numero_telefono', p_numero_telefono,
    'nombre', p_nombre,
    'tipo_actualizacion', p_tipo_actualizacion,
    'datos', p_datos
  );

  INSERT INTO webhook_logs (
    tipo_actualizacion, numero_telefono, nombre, datos,
    orden_id, sello_id, success
  ) VALUES (
    p_tipo_actualizacion, p_numero_telefono, p_nombre, p_datos,
    p_orden_id, p_sello_id, NULL
  ) RETURNING id INTO v_log_id;

  v_headers := jsonb_build_object(
    'Content-Type', 'application/json',
    'Authorization', 'Bearer ' || v_anon_key
  );

  -- 055: 15 s → 90 s (webhook-bot espera al bot hasta 120 s).
  SELECT net.http_post(
    v_url_edge_function, v_body, '{}'::jsonb, v_headers, 90000
  ) INTO v_request_id;

  UPDATE webhook_logs SET request_id = v_request_id WHERE id = v_log_id;

  RETURN TRUE;

EXCEPTION WHEN OTHERS THEN
  UPDATE webhook_logs
  SET success = FALSE, error_message = SQLERRM
  WHERE id = v_log_id;
  RETURN FALSE;
END;
$function$;
