-- =============================================================================
-- Restante sin envío para Andreani (2026-12-10)
-- =============================================================================
-- Problema: los triggers sumaban get_shipping_cost(empresa, tipo) al
-- `ordenes.restante` también en Andreani. Pero Andreani el cliente lo paga en
-- el link de Andreani: esa plata no se le cobra por Alcohn. La tabla de
-- pedidos mostraba, p. ej., valor $75.000 y restante $83.000.
--
-- Arreglo: Andreani se trata igual que Regalo/Garantía/envio_pagado → el envío
-- no se suma al restante. Correo Argentino sigue sumando el envío.
-- El bot ya mandaba a Andreani solo el saldo de productos (webhook-bot), y
-- Economía no lee `ordenes.restante` (calcula con `economiaEnvioImputadoArs`).
-- =============================================================================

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

    -- Andreani: el envío se paga en el link de Andreani, no se suma.
    IF COALESCE(v_tipo, 'Venta') IN ('Regalo', 'Garantía')
       OR v_envio_pagado IS TRUE
       OR v_empresa = 'Andreani' THEN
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

        -- Andreani: el envío se paga en el link de Andreani, no se suma.
        IF COALESCE(NEW.tipo_pedido, 'Venta') IN ('Regalo', 'Garantía')
           OR NEW.envio_pagado IS TRUE
           OR NEW.empresa_envio = 'Andreani' THEN
          costo_envio := 0;
        ELSE
          costo_envio := get_shipping_cost(NEW.empresa_envio, NEW.tipo_envio);
        END IF;

        NEW.restante := total_restante + COALESCE(costo_envio, 0);
    END IF;

    RETURN NEW;
END;
$function$;

-- Recalcular los pedidos Andreani existentes: restante = saldo de productos.
UPDATE public.ordenes o
SET restante = COALESCE((SELECT SUM(s.valor - s.senia) FROM public.sellos s WHERE s.orden_id = o.id), 0)
WHERE o.empresa_envio = 'Andreani';
