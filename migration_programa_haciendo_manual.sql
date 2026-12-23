-- Botón HACIENDO de la mesa de Programas (pedido del usuario, 2026-12-23).
--
-- Marca el programa como «Haciendo» aunque no se haya llevado a Aspire o el
-- gadget no haya devuelto la última revisión. Los sellos que no se están
-- haciendo salen del programa (vuelven a su estado anterior) y su motivo queda
-- en programa_eventos (SELLO_QUITADO, detalle.no_se_hizo = true).
--
-- El resto de los caminos a Haciendo sigue exigiendo la revisión sincronizada:
-- solo esta función avisa al trigger, y solo para su programa y transacción.
BEGIN;

CREATE OR REPLACE FUNCTION public.validar_inicio_preparacion_programa()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE prep public.programa_preparacion%ROWTYPE; p public.programa%ROWTYPE;
BEGIN
  IF NEW.programa_id IS NULL OR NEW.estado_fabricacion IS NOT DISTINCT FROM OLD.estado_fabricacion
    OR NEW.estado_fabricacion <> 'Haciendo' THEN RETURN NEW; END IF;
  -- Marcado a mano desde el botón HACIENDO (programa_marcar_haciendo).
  IF current_setting('app.haciendo_manual', true) = NEW.programa_id::text THEN RETURN NEW; END IF;
  -- Serializa con guardar/confirmar. dirty no sirve como prueba aquí: el
  -- trigger legado lo pone en true al actualizar cada sello de la cascada.
  SELECT * INTO p FROM public.programa WHERE id=NEW.programa_id FOR UPDATE;
  SELECT * INTO prep FROM public.programa_preparacion WHERE programa_id=NEW.programa_id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  -- El archivo de Aspire (archivo_revision) ya no se exige: puede subirse después.
  IF prep.revision_sincronizada IS DISTINCT FROM prep.revision
    OR prep.observacion->>'recalculated' IS DISTINCT FROM 'true'
    OR prep.observacion#>>'{execution,verified}' IS DISTINCT FROM 'true'
    OR prep.observacion#>>'{execution,rulesVersion}' IS DISTINCT FROM '1'
    OR EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(prep.observacion->'issues','[]'::jsonb)) issue WHERE issue->>'severity'='error')
    OR NOT public.programa_preparacion_contenido_vigente(NEW.programa_id)
    THEN RAISE EXCEPTION 'Sincronizá y validá la preparación vigente antes de iniciar fabricación'; END IF;
  RETURN NEW;
END $$;

-- p_haciendo: sellos que se están haciendo.
-- p_no_se_hacen: [{"selloId": uuid, "motivo": text, "descripcion": text|null}]
CREATE OR REPLACE FUNCTION public.programa_marcar_haciendo(
  p_programa_id uuid,
  p_haciendo uuid[],
  p_no_se_hacen jsonb DEFAULT '[]'::jsonb
) RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE
  v_programa public.programa%ROWTYPE;
  v_item jsonb;
  v_diseno text;
  v_email text := auth.jwt()->>'email';
  v_count integer;
BEGIN
  SELECT * INTO v_programa FROM public.programa WHERE id = p_programa_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Programa no encontrado'; END IF;
  IF v_programa.bloqueado THEN RAISE EXCEPTION 'El programa está bloqueado. Desbloquealo antes de marcarlo.'; END IF;
  IF COALESCE(array_length(p_haciendo, 1), 0) = 0 THEN RAISE EXCEPTION 'Tiene que haber al menos un sello haciéndose'; END IF;

  -- La lista confirmada tiene que ser exactamente lo pendiente (otra PC pudo cambiar el programa).
  IF EXISTS (
    (SELECT id FROM public.sellos WHERE programa_id = p_programa_id
       AND COALESCE(estado_fabricacion, 'Sin Hacer') IN ('Sin Hacer', 'Programado', 'Prioridad'))
    EXCEPT
    (SELECT unnest(p_haciendo) UNION SELECT (x->>'selloId')::uuid FROM jsonb_array_elements(p_no_se_hacen) x)
  ) OR EXISTS (
    (SELECT unnest(p_haciendo) UNION SELECT (x->>'selloId')::uuid FROM jsonb_array_elements(p_no_se_hacen) x)
    EXCEPT
    (SELECT id FROM public.sellos WHERE programa_id = p_programa_id
       AND COALESCE(estado_fabricacion, 'Sin Hacer') IN ('Sin Hacer', 'Programado', 'Prioridad'))
  ) THEN RAISE EXCEPTION 'El programa cambió mientras confirmabas. Volvé a abrir el cartel y revisá los sellos.'; END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_no_se_hacen) LOOP
    IF btrim(COALESCE(v_item->>'motivo', '')) = '' THEN RAISE EXCEPTION 'Falta el motivo de un sello que no se hace'; END IF;
    IF (v_item->>'selloId')::uuid = ANY(p_haciendo) THEN RAISE EXCEPTION 'Un sello no puede estar haciéndose y no haciéndose a la vez'; END IF;

    UPDATE public.sellos
    SET programa_id = NULL,
        estado_fabricacion = COALESCE(estado_fabricacion_previo, 'Sin Hacer'),
        estado_fabricacion_previo = NULL,
        estado_aspire = NULL,
        maquina = NULL,
        updated_at = now()
    WHERE id = (v_item->>'selloId')::uuid AND programa_id = p_programa_id
    RETURNING diseno INTO v_diseno;

    INSERT INTO public.programa_eventos (programa_id, tipo, detalle, usuario_email)
    VALUES (p_programa_id, 'SELLO_QUITADO', jsonb_build_object(
      'stampId', v_item->>'selloId', 'diseno', v_diseno, 'no_se_hizo', true,
      'motivo', v_item->>'motivo', 'descripcion', NULLIF(btrim(COALESCE(v_item->>'descripcion', '')), '')), v_email);
  END LOOP;

  PERFORM set_config('app.haciendo_manual', p_programa_id::text, true);
  UPDATE public.sellos
  SET estado_fabricacion = 'Haciendo', estado_aspire = NULL, updated_at = now()
  WHERE programa_id = p_programa_id AND id = ANY(p_haciendo);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  PERFORM set_config('app.haciendo_manual', '', true);

  UPDATE public.programa SET estado_fabricacion = 'Haciendo', updated_at = now() WHERE id = p_programa_id;
  INSERT INTO public.programa_eventos (programa_id, tipo, detalle, usuario_email)
  VALUES (p_programa_id, 'ESTADO_CAMBIADO', jsonb_build_object('estado', 'HACIENDO', 'manual', true), v_email);
  RETURN v_count;
END $$;

REVOKE ALL ON FUNCTION public.programa_marcar_haciendo(uuid, uuid[], jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.programa_marcar_haciendo(uuid, uuid[], jsonb) TO authenticated;

COMMIT;
