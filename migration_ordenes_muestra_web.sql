-- Vincular cada venta por WhatsApp/app con la muestra web que la originó (2026-12-09).
-- ⚠️ Aplicar solo con permiso explícito del dueño (la base es producción).
--
-- Problema: quien arma una muestra en el generador de la web y después compra por
-- WhatsApp queda como un pedido más, sin rastro de la muestra ni del anuncio que la
-- trajo (caso "Fusta", 2026-12-03). La vista v_comercial_ventas_origen_web lo cruza
-- al leer, pero meta-conversion no tenía de dónde sacar el clic del anuncio.
--
-- Qué hace:
--   - Agrega a `ordenes` tres columnas SOLO de atribución:
--       muestra_web_id            → la muestra web vinculada
--       muestra_web_vinculo       → por qué se vinculó: 'cliente' | 'telefono' | 'email'
--       muestra_web_vinculada_at  → cuándo
--   - Un trigger BEFORE INSERT las completa en pedidos que NO son del checkout web.
--
-- Qué NO hace (a propósito):
--   - No toca `ordenes.mockup_solicitud_id` ni `sellos.mockup_solicitud_id`: esas
--     columnas deciden el logo del sello y los contactos comerciales de la web.
--   - No toca `mockup_solicitudes.orden_id`.
--   - No modifica pedidos existentes (sin backfill; el historial lo cubre la vista
--     y reportes/sql/atribucion_ventas.sql de la web).
--   - No dispara WhatsApp ni stock. El evento a Meta lo sigue mandando el trigger
--     AFTER INSERT de siempre; como corre después, ya ve la muestra vinculada.
--
-- Regla (misma que la vista y el recuento de Meta Ads):
--   - Pedidos con origen distinto de 'Web' y tipo 'Venta' (pruebas, regalos y
--     garantías no).
--   - Muestras con origen 'web' creadas en los 30 días anteriores al pedido.
--   - Coincidencia por cliente_id, o últimos 10 dígitos del teléfono, o mail.
--   - Si hay varias, la más reciente.

ALTER TABLE public.ordenes
  ADD COLUMN IF NOT EXISTS muestra_web_id uuid
    REFERENCES public.mockup_solicitudes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS muestra_web_vinculo text
    CHECK (muestra_web_vinculo IN ('cliente', 'telefono', 'email')),
  ADD COLUMN IF NOT EXISTS muestra_web_vinculada_at timestamptz;

COMMENT ON COLUMN public.ordenes.muestra_web_id IS
  'Solo atribución: muestra web (últimos 30 días) de quien hizo este pedido por WhatsApp/app. No define el logo (eso es mockup_solicitud_id).';

CREATE INDEX IF NOT EXISTS idx_ordenes_muestra_web_id
  ON public.ordenes (muestra_web_id)
  WHERE muestra_web_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.trg_ordenes_vincular_muestra_web()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tel10 text;
  v_mail text;
  v_ref timestamptz;
  v_id uuid;
  v_vinculo text;
BEGIN
  IF NEW.origen = 'Web'
     OR coalesce(NEW.tipo_pedido, 'Venta') <> 'Venta'
     OR NEW.muestra_web_id IS NOT NULL
     OR NEW.cliente_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT
    right(regexp_replace(coalesce(c.telefono, ''), '\D', '', 'g'), 10),
    lower(trim(coalesce(c.mail, '')))
  INTO v_tel10, v_mail
  FROM public.clientes c
  WHERE c.id = NEW.cliente_id;

  v_ref := coalesce(NEW.created_at, now());

  SELECT ms.id,
         CASE
           WHEN ms.cliente_id = NEW.cliente_id THEN 'cliente'
           WHEN length(v_tel10) = 10
                AND right(regexp_replace(coalesce(ms.whatsapp, ''), '\D', '', 'g'), 10) = v_tel10
             THEN 'telefono'
           ELSE 'email'
         END
  INTO v_id, v_vinculo
  FROM public.mockup_solicitudes ms
  WHERE ms.origen = 'web'
    AND ms.created_at BETWEEN v_ref - interval '30 days' AND v_ref
    AND (
      ms.cliente_id = NEW.cliente_id
      OR (length(v_tel10) = 10
          AND right(regexp_replace(coalesce(ms.whatsapp, ''), '\D', '', 'g'), 10) = v_tel10)
      OR (v_mail LIKE '%_@_%'
          AND lower(trim(coalesce(ms.email, ''))) = v_mail)
    )
  ORDER BY ms.created_at DESC
  LIMIT 1;

  IF v_id IS NOT NULL THEN
    NEW.muestra_web_id := v_id;
    NEW.muestra_web_vinculo := v_vinculo;
    NEW.muestra_web_vinculada_at := now();
  END IF;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- La atribución nunca puede impedir cargar un pedido.
  RAISE WARNING 'trg_ordenes_vincular_muestra_web: %', SQLERRM;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_ordenes_vincular_muestra_web ON public.ordenes;
CREATE TRIGGER trigger_ordenes_vincular_muestra_web
  BEFORE INSERT ON public.ordenes
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_ordenes_vincular_muestra_web();
