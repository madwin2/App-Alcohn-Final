-- Gastos automáticos: suma WhatsApp (mensajes de Meta) como proveedor (2026-12-03).
-- Lo carga `gastos-sync` leyendo `meta_costos_diarios` de la base del bot (pricing_analytics de Meta).
alter table public.gastos_registros drop constraint if exists gastos_registros_proveedor_check;
alter table public.gastos_registros add constraint gastos_registros_proveedor_check
  check (proveedor = any (array['meta_ads', 'google_ads', 'openai', 'anthropic', 'whatsapp', 'recurrente', 'manual']));
