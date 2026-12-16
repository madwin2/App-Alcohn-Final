-- asignar_link_andreani: no reemplazar un link que el cliente ya completó (BR-AND-010).
-- ⚠️ NO aplicar sin permiso explícito del dueño (la base es producción y la comparte la tienda web).
--
-- Caso real (2026-12-14): a un pedido con el envío ya pagado (link usado el 04/12, etiqueta
-- asignada) se le agregó un Soldador. Al marcarlo Hecho, webhook-bot pidió link de nuevo;
-- como el link asignado tenía más de 30 h, esta función lo descartó y entregó otro, y el
-- cliente pagó un segundo envío.
--
-- Cambio: si el link asignado a la orden ya fue usado (`usado_en` no es NULL), devuelve NULL:
-- no lo reutiliza (el cliente vería "¡Listo!") ni lo reemplaza por uno nuevo.
-- "Reasignar link" (UI) sigue funcionando: primero descarta el link con
-- `liberar_link_andreani(..., p_descartar => true)` y recién después llama a esta función.

create or replace function public.asignar_link_andreani(p_orden_id uuid)
returns text
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_existing_id uuid;
  v_existing_url text;
  v_existing_creado timestamptz;
  v_existing_usado timestamptz;
  v_link_id uuid;
  v_url text;
begin
  if p_orden_id is null then
    return null;
  end if;

  -- Ya tiene link asignado
  select id, url, creado_en, usado_en
  into v_existing_id, v_existing_url, v_existing_creado, v_existing_usado
  from public.envios_andreani_links
  where orden_id = p_orden_id
    and estado = 'asignado'
  limit 1;

  if v_existing_id is not null then
    -- Ya completado por el cliente → el envío está pago: ni reutilizar ni dar otro.
    if v_existing_usado is not null then
      return null;
    end if;

    -- Fresco → reutilizar
    if v_existing_creado >= now() - interval '30 hours' then
      return v_existing_url;
    end if;

    -- Vencido y sin usar → descartar y continuar a tomar del pool
    update public.envios_andreani_links
    set estado = 'descartado'
    where id = v_existing_id;
  end if;

  -- Sacar del pool los disponibles vencidos (>30h)
  perform public.purgar_links_andreani_viejos();

  -- Tomar el disponible más antiguo entre los frescos (concurrencia segura)
  select id, url into v_link_id, v_url
  from public.envios_andreani_links
  where estado = 'disponible'
    and creado_en >= now() - interval '30 hours'
  order by creado_en asc
  for update skip locked
  limit 1;

  if v_link_id is null then
    return null;
  end if;

  update public.envios_andreani_links
  set
    estado = 'asignado',
    orden_id = p_orden_id,
    asignado_en = now()
  where id = v_link_id;

  return v_url;
end;
$function$;

comment on function public.asignar_link_andreani(uuid) is
  'Asigna a la orden el link Andreani disponible más antiguo (< 30 h). Reutiliza el asignado si es fresco; si el asignado ya fue usado por el cliente devuelve NULL (BR-AND-010).';

grant execute on function public.asignar_link_andreani(uuid) to authenticated, service_role;
