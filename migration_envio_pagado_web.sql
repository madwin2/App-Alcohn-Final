-- =============================================================================
-- Envío ya pagado en pedidos web cobrados con link (Openpay) o internacionales
-- 04/12/2026
-- =============================================================================
-- Caso: Trinidad (+54 2364 60-0770) pagó en la web $112.225 = sello $105.225 +
-- envío sucursal $7.000. En la app la seña quedó en $105.225 (lo del sello) y
-- `restante` en $7.000: los triggers suman `get_shipping_cost` al restante de
-- todos los pedidos, sin saber que el envío ya se cobró. Le pasaba a todos los
-- pedidos web pagados con Openpay: figuraban debiendo el envío y la plantilla
-- del sello listo le pedía plata a quien ya había pagado todo.
--
-- Arreglo: `ordenes.envio_pagado`. Si está en true, el envío no se suma al
-- restante (en los tres lugares que lo suman). Se prende solo cuando un pedido
-- web pasa a `pagado` con Openpay / Internacional y el checkout cobró envío
-- (`notas_web.envio_costo` > 0). El equipo lo puede apagar a mano.
-- Transferencia NO: en la web por transferencia se paga solo la seña.
-- =============================================================================

ALTER TABLE public.ordenes
  ADD COLUMN IF NOT EXISTS envio_pagado boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.ordenes.envio_pagado IS
  'El cliente ya pagó el envío (p. ej. checkout web con Openpay). No se suma get_shipping_cost al restante.';

-- ¿Este pedido web cobró el envío junto con el producto?
CREATE OR REPLACE FUNCTION public.web_orden_cobro_envio(
  p_origen text,
  p_estado_pago_web text,
  p_metodo_pago text,
  p_notas_web jsonb
) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE(p_origen, '') = 'Web'
     AND COALESCE(p_estado_pago_web, '') = 'pagado'
     AND COALESCE(p_metodo_pago, '') IN ('Openpay', 'Internacional')
     AND COALESCE(NULLIF(p_notas_web->>'envio_costo', '')::numeric, 0) > 0;
$$;

-- Al pasar a pagado (o insertarse ya pagado), marcar el envío como pagado.
CREATE OR REPLACE FUNCTION public.trg_envio_pagado_web()
RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.envio_pagado IS NOT TRUE
     AND (TG_OP = 'INSERT' OR OLD.estado_pago_web IS DISTINCT FROM NEW.estado_pago_web)
     AND public.web_orden_cobro_envio(NEW.origen, NEW.estado_pago_web, NEW.metodo_pago, NEW.notas_web::jsonb) THEN
    NEW.envio_pagado := true;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_envio_pagado_web ON public.ordenes;
CREATE TRIGGER trigger_envio_pagado_web
  BEFORE INSERT OR UPDATE OF estado_pago_web ON public.ordenes
  FOR EACH ROW EXECUTE FUNCTION public.trg_envio_pagado_web();

-- 1) Totales de la orden al tocar sellos.
CREATE OR REPLACE FUNCTION public.update_orden_totals()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
    total_sellos INTEGER;
    total_senia DECIMAL(10,2);
    total_valor DECIMAL(10,2);
    total_restante DECIMAL(10,2);
    costo_envio DECIMAL(10,2);
    orden_id_val UUID;
    v_tipo text;
    v_empresa text;
    v_servicio text;
    v_envio_pagado boolean;
BEGIN
    orden_id_val := COALESCE(NEW.orden_id, OLD.orden_id);

    SELECT
        COUNT(*),
        COALESCE(SUM(senia), 0),
        COALESCE(SUM(valor), 0),
        COALESCE(SUM(valor - senia), 0)
    INTO total_sellos, total_senia, total_valor, total_restante
    FROM sellos
    WHERE orden_id = orden_id_val;

    SELECT tipo_pedido, empresa_envio, tipo_envio, envio_pagado
    INTO v_tipo, v_empresa, v_servicio, v_envio_pagado
    FROM ordenes
    WHERE id = orden_id_val;

    IF COALESCE(v_tipo, 'Venta') IN ('Regalo', 'Garantía') OR v_envio_pagado IS TRUE THEN
      costo_envio := 0;
    ELSE
      costo_envio := get_shipping_cost(v_empresa, v_servicio);
    END IF;

    total_restante := total_restante + COALESCE(costo_envio, 0);

    UPDATE ordenes
    SET
        cantidad_sellos = total_sellos,
        senia_total = total_senia,
        valor_total = total_valor,
        restante = total_restante,
        updated_at = NOW()
    WHERE id = orden_id_val;

    RETURN COALESCE(NEW, OLD);
END;
$function$;

-- 2) Restante al cambiar empresa / tipo de envío o la marca de envío pagado.
CREATE OR REPLACE FUNCTION public.update_orden_restante_on_shipping_change()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
    total_restante DECIMAL(10,2);
    costo_envio DECIMAL(10,2);
BEGIN
    IF (OLD.empresa_envio IS DISTINCT FROM NEW.empresa_envio) OR
       (OLD.tipo_envio IS DISTINCT FROM NEW.tipo_envio) OR
       (OLD.envio_pagado IS DISTINCT FROM NEW.envio_pagado) THEN

        SELECT COALESCE(SUM(valor - senia), 0)
        INTO total_restante
        FROM sellos
        WHERE orden_id = NEW.id;

        IF COALESCE(NEW.tipo_pedido, 'Venta') IN ('Regalo', 'Garantía') OR NEW.envio_pagado IS TRUE THEN
          costo_envio := 0;
        ELSE
          costo_envio := get_shipping_cost(NEW.empresa_envio, NEW.tipo_envio);
        END IF;

        NEW.restante := total_restante + COALESCE(costo_envio, 0);
    END IF;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trigger_update_orden_restante_on_shipping_change ON public.ordenes;
CREATE TRIGGER trigger_update_orden_restante_on_shipping_change
  BEFORE UPDATE ON public.ordenes
  FOR EACH ROW
  WHEN (
    (OLD.empresa_envio)::text IS DISTINCT FROM (NEW.empresa_envio)::text
    OR (OLD.tipo_envio)::text IS DISTINCT FROM (NEW.tipo_envio)::text
    OR OLD.envio_pagado IS DISTINCT FROM NEW.envio_pagado
  )
  EXECUTE FUNCTION public.update_orden_restante_on_shipping_change();

-- 3) Aviso de foto del sello (pedido_listo): con envío pagado no se suma envío.
--    Se aplica por separado reemplazando en trigger_foto_sello_subida:
--      v_costo_envio := COALESCE(get_shipping_cost(...), 0);
--    por
--      IF v_orden.envio_pagado IS TRUE THEN v_costo_envio := 0; ELSE ... END IF;
--    (ver bloque DO abajo: lo hace sobre la definición viva, sin pisar el resto).
DO $do$
DECLARE
  def text;
BEGIN
  SELECT pg_get_functiondef('public.trigger_foto_sello_subida()'::regprocedure) INTO def;
  IF position('envio_pagado' in def) > 0 THEN
    RETURN; -- ya aplicado
  END IF;
  def := replace(def, E'o.restante as restante_orden,', E'o.restante as restante_orden,\r\n      o.envio_pagado,');
  def := replace(
    def,
    E'v_costo_envio := COALESCE(get_shipping_cost(v_orden.empresa_envio, v_orden.tipo_envio), 0);',
    E'IF v_orden.envio_pagado IS TRUE THEN\r\n        v_costo_envio := 0;\r\n      ELSE\r\n        v_costo_envio := COALESCE(get_shipping_cost(v_orden.empresa_envio, v_orden.tipo_envio), 0);\r\n      END IF;'
  );
  IF position('o.envio_pagado' in def) = 0 OR position('v_orden.envio_pagado IS TRUE' in def) = 0 THEN
    RAISE EXCEPTION 'trigger_foto_sello_subida cambió: revisar el reemplazo a mano';
  END IF;
  EXECUTE def;
END
$do$;

-- Backfill: pedidos web ya pagados con link que cobraron envío. Solo donde la
-- seña no supera al valor (los viejos con el envío metido en la seña ya dan 0).
-- El trigger 2 recalcula el restante al cambiar envio_pagado.
UPDATE public.ordenes o
SET envio_pagado = true
WHERE o.envio_pagado IS NOT TRUE
  AND public.web_orden_cobro_envio(o.origen, o.estado_pago_web, o.metodo_pago, o.notas_web::jsonb)
  AND (SELECT COALESCE(SUM(s.valor - s.senia), 0) FROM public.sellos s WHERE s.orden_id = o.id) >= 0;
