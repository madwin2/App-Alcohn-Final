// Dashboard de Comercial (/comercial/dashboard). SOLO LECTURA.
// Junta en una respuesta lo que el navegador no puede leer directo:
//   - Chats de WhatsApp (base del bot "Agente de Ventas": mensajes_wa, whatsapp_ad_referrals, eventos_venta, clientes)
//   - Pauta por anuncio (Meta Marketing API, insights level=ad)
//   - Compras y mockups de esos chats (base de la app: ordenes + clientes, mockup_solicitudes)
//   - Insumos de gastos del mes (gastos_registros, pagos USD, cotizaciones, fijos del dueño) — RLS solo dueño,
//     por eso se leen acá con service role. Los sueldos se devuelven sumados, nunca por persona.
// La clasificación (quién atendió, cantidad de mensajes, resultado) se hace en el front
// (`src/lib/comercial/dashboard.ts`, con tests). Acá solo se cuentan cosas por chat.
// Body: { desde: "YYYY-MM-DD", hasta: "YYYY-MM-DD", mes: "YYYY-MM" }  (fechas de Argentina)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const FB_TEST_EMAIL = "fbtest@alcohn.app";
const PAGE = 1000;
const PARALLEL = 6;

const sumarDias = (fecha: string, n: number): string => {
  const [y, m, d] = fecha.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
/** Medianoche de Argentina (UTC-3, sin horario de verano) en ISO. */
const inicioDiaAR = (fecha: string) => `${fecha}T00:00:00-03:00`;
const hoyAR = (): string => new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });

/** Forma canónica WA (549 + número), igual que `meta-conversion`. */
const waId = (phone: string | null | undefined): string | null => {
  const d = String(phone ?? "").replace(/\D/g, "");
  if (d.length < 8) return null;
  if (d.startsWith("549")) return d;
  if (d.startsWith("54") && d.length >= 11) return `549${d.slice(2)}`;
  if (d.startsWith("9") && d.length >= 10) return `54${d}`;
  if (d.length === 10) return `549${d}`;
  if (d.length === 11 && d.startsWith("0")) return `549${d.slice(1)}`;
  if (d.startsWith("54")) return d;
  return `54${d}`;
};

const chunk = <T>(arr: T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
};

async function enParalelo<T, R>(items: T[], fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (const grupo of chunk(items, PARALLEL)) out.push(...(await Promise.all(grupo.map(fn))));
  return out;
}

/**
 * Trae todas las filas de una consulta paginando de a 1000: la primera página trae el total
 * (`count: exact`) y el resto se pide en paralelo. `filtros` tiene que incluir un orden estable.
 */
async function todas<T>(
  db: SupabaseClient,
  tabla: string,
  cols: string,
  // deno-lint-ignore no-explicit-any
  filtros: (q: any) => any,
): Promise<T[]> {
  const first = await filtros(db.from(tabla).select(cols, { count: "exact" })).range(0, PAGE - 1);
  if (first.error) throw new Error(`${tabla}: ${first.error.message}`);
  const out: T[] = [...((first.data ?? []) as T[])];
  const total = Number(first.count) || 0;
  const paginas: number[] = [];
  for (let from = PAGE; from < total; from += PAGE) paginas.push(from);
  const res = await enParalelo(paginas, async (from) => {
    const r = await filtros(db.from(tabla).select(cols)).range(from, from + PAGE - 1);
    if (r.error) throw new Error(`${tabla}: ${r.error.message}`);
    return (r.data ?? []) as T[];
  });
  for (const r of res) out.push(...r);
  return out;
}

// ---------------------------------------------------------------------------
// Chats (base del bot)
// ---------------------------------------------------------------------------

type ChatFila = {
  /** Índice anónimo (no se devuelve el teléfono). */
  id: number;
  inicio: string;
  fuente: "anuncio" | "web" | "directo";
  adId: string | null;
  adTitulo: string | null;
  msgsCliente: number;
  msgsBot: number;
  msgsHumano: number;
  mockup: boolean;
  compro: boolean;
  ventas: number;
  pedidos: number;
};

const ES_WEB = /^\s*hola alcohn/i;
/** Ventana para atribuir una compra al último anuncio por el que entró el cliente (como el clic de 28 días de Meta). */
const VENTANA_ATRIBUCION_DIAS = 28;

async function leerChats(bot: SupabaseClient, app: SupabaseClient, desde: string, hasta: string) {
  const desdeIso = inicioDiaAR(desde);
  const hastaIso = inicioDiaAR(sumarDias(hasta, 1));

  // 1) Mensajes del cliente en el período → primer mensaje de cada chat en el rango.
  const entrantes = await todas<{ wa_id: string; message_timestamp: string; body: string | null }>(bot, "mensajes_wa", "wa_id, message_timestamp, body", (q) =>
    q
      .eq("direction", "in")
      .gte("message_timestamp", desdeIso)
      .lt("message_timestamp", hastaIso)
      .order("message_timestamp", { ascending: true })
      .order("id", { ascending: true }),
  );
  const primero = new Map<string, { t0: string; body: string }>();
  for (const m of entrantes) {
    const p = primero.get(m.wa_id);
    if (!p || m.message_timestamp < p.t0) primero.set(m.wa_id, { t0: m.message_timestamp, body: m.body ?? "" });
  }

  // 2) Solo chats NUEVOS: se descartan los que el bot ya tenía como cliente antes del período
  //    (clientes.created_at; cubre también a quienes escribieron antes del 19/10, cuando empezó mensajes_wa).
  const candidatos = [...primero.keys()];
  const viejos = new Set<string>();
  await enParalelo(chunk(candidatos, 120), async (ids) => {
    const r = await bot.from("clientes").select("whatsapp_id").lt("created_at", desdeIso).in("whatsapp_id", ids);
    if (r.error) throw new Error(r.error.message);
    for (const x of r.data ?? []) if (x.whatsapp_id) viejos.add(x.whatsapp_id);
  });
  const nuevos = candidatos.filter((w) => !viejos.has(w));
  const cohorte = new Set(nuevos);

  // 3) Todos los mensajes de esos chats desde que empezaron (hasta hoy: el resultado se sigue hasta el final).
  const todos = await todas<{ wa_id: string; direction: string; origen: string | null }>(bot, "mensajes_wa", "wa_id, direction, origen", (q) =>
    q.gte("message_timestamp", desdeIso)
      .order("message_timestamp", { ascending: true }).order("id", { ascending: true }),
  );
  const cuenta = new Map<string, { cli: number; bot: number; hum: number }>();
  for (const m of todos) {
    if (!cohorte.has(m.wa_id)) continue;
    const c = cuenta.get(m.wa_id) ?? { cli: 0, bot: 0, hum: 0 };
    if (m.direction === "in") c.cli++;
    else if (m.origen === "bot") c.bot++;
    else if (m.origen === "humano") c.hum++;
    cuenta.set(m.wa_id, c);
  }

  // 4) Anuncio de origen (click-to-WhatsApp). Se trae desde 28 días antes para atribuir compras (paso 7).
  const refs = await todas<{ wa_id: string; source_id: string | null; source_type: string | null; headline: string | null; message_timestamp: string | null }>(bot, "whatsapp_ad_referrals", "wa_id, source_id, source_type, headline, message_timestamp", (q) =>
    q
      .gte("message_timestamp", inicioDiaAR(sumarDias(desde, -VENTANA_ATRIBUCION_DIAS)))
      .order("message_timestamp", { ascending: true }).order("id", { ascending: true }),
  );
  const refPorChat = new Map<string, { adId: string | null; titulo: string | null }>();
  for (const r of refs) {
    const p = primero.get(r.wa_id);
    if (!p || refPorChat.has(r.wa_id) || !r.message_timestamp) continue;
    const dt = (new Date(r.message_timestamp).getTime() - new Date(p.t0).getTime()) / 3_600_000;
    // El referral llega con el primer mensaje; margen de 1 h antes / 24 h después.
    if (dt < -1 || dt > 24) continue;
    refPorChat.set(r.wa_id, { adId: r.source_type === "ad" ? r.source_id : null, titulo: r.headline });
  }

  // 5) Mockups: el bot (etapa mockup_enviado / muestra ok) o la app (mockup_solicitudes completado).
  const conMockup = new Set<string>();
  const eventos = await todas<{ cliente_id: string; evento: string; a: string | null; ok: string | null }>(bot, "eventos_venta", "cliente_id, evento, a:detalle->>a, ok:detalle->>ok", (q) =>
    q
      .in("evento", ["etapa", "muestra"]).gte("created_at", desdeIso)
      .order("created_at", { ascending: true }).order("id", { ascending: true }),
  );
  const clientesMk = [...new Set(eventos.filter((e) => (e.evento === "etapa" && e.a === "mockup_enviado") || (e.evento === "muestra" && e.ok === "true")).map((e) => e.cliente_id))];
  await enParalelo(chunk(clientesMk, 150), async (ids) => {
    const r = await bot.from("clientes").select("whatsapp_id").in("id", ids);
    if (r.error) throw new Error(r.error.message);
    for (const c of r.data ?? []) if (c.whatsapp_id) conMockup.add(waId(c.whatsapp_id) ?? c.whatsapp_id);
  });
  const mockupsApp = await todas<{ whatsapp: string | null }>(app, "mockup_solicitudes", "whatsapp", (q) =>
    q.eq("estado", "completado").gte("created_at", desdeIso)
      .order("created_at", { ascending: true }).order("id", { ascending: true }),
  );
  for (const m of mockupsApp) {
    const w = waId(m.whatsapp);
    if (w) conMockup.add(w);
  }

  // 6) Compras: pedidos de venta (pagados si son web) del mismo teléfono, desde que empezó el chat.
  const ordenes = await todas<{
    created_at: string;
    pago_confirmado_at: string | null;
    valor_total: number | null;
    costo_fabricacion_total: number | null;
    tipo_pedido: string | null;
    origen: string | null;
    estado_pago_web: string | null;
    clientes: { telefono: string | null } | null;
  }>(app, "ordenes", "created_at, pago_confirmado_at, valor_total, costo_fabricacion_total, tipo_pedido, origen, estado_pago_web, clientes(telefono)", (q) =>
    q
      .gte("created_at", desdeIso)
      .order("created_at", { ascending: true }).order("id", { ascending: true }),
  );
  const compras = new Map<string, Array<{ at: string; valor: number; fab: number }>>();
  for (const o of ordenes) {
    // tipo_pedido en DB: "Venta", "Garantía", "Regalo", "Prueba" (null = venta).
    if ((o.tipo_pedido ?? "Venta").toLowerCase() !== "venta") continue;
    const esWeb = (o.origen ?? "").toLowerCase() === "web";
    if (esWeb && o.estado_pago_web !== "pagado") continue;
    const w = waId(o.clientes?.telefono);
    if (!w) continue;
    const arr = compras.get(w) ?? [];
    arr.push({ at: (esWeb ? o.pago_confirmado_at : null) ?? o.created_at, valor: Number(o.valor_total) || 0, fab: Number(o.costo_fabricacion_total) || 0 });
    compras.set(w, arr);
  }

  const filas: ChatFila[] = nuevos.map((w, i) => {
    const p = primero.get(w)!;
    const c = cuenta.get(w) ?? { cli: 1, bot: 0, hum: 0 };
    const ref = refPorChat.get(w);
    const fuente: ChatFila["fuente"] = ref ? "anuncio" : ES_WEB.test(p.body) ? "web" : "directo";
    const desdeChat = new Date(new Date(p.t0).getTime() - 3_600_000).toISOString();
    const susCompras = (compras.get(w) ?? []).filter((x) => x.at >= desdeChat);
    return {
      id: i,
      inicio: p.t0,
      fuente,
      adId: ref?.adId ?? null,
      adTitulo: ref?.titulo ?? null,
      msgsCliente: Math.max(1, c.cli),
      msgsBot: c.bot,
      msgsHumano: c.hum,
      mockup: conMockup.has(w),
      compro: susCompras.length > 0,
      ventas: susCompras.reduce((s, x) => s + x.valor, 0),
      pedidos: susCompras.length,
    };
  });
  // 7) Compras por anuncio (para la tabla de pauta): pedidos de venta del PERÍODO cuyo cliente entró por un
  //    anuncio en los 28 días anteriores a comprar (último anuncio antes de la compra). Así cuenta también a
  //    quien escribió antes del período y compró dentro, como hace Meta con su ventana de atribución.
  const refsPorWa = new Map<string, Array<{ t: number; adId: string }>>();
  for (const r of refs) {
    if (r.source_type !== "ad" || !r.source_id || !r.message_timestamp) continue;
    const arr = refsPorWa.get(r.wa_id) ?? [];
    arr.push({ t: new Date(r.message_timestamp).getTime(), adId: r.source_id });
    refsPorWa.set(r.wa_id, arr);
  }
  const porAnuncio = new Map<string, { compras: number; ventas: number; fabricacion: number }>();
  const tDesde = new Date(desdeIso).getTime();
  const tHasta = new Date(hastaIso).getTime();
  const ventana = VENTANA_ATRIBUCION_DIAS * 86_400_000;
  for (const [w, lista] of compras) {
    const cands = refsPorWa.get(w);
    if (!cands) continue;
    for (const c of lista) {
      const t = new Date(c.at).getTime();
      if (t < tDesde || t >= tHasta) continue;
      let elegido: string | null = null;
      let tElegido = -Infinity;
      for (const r of cands) if (r.t <= t + 3_600_000 && r.t >= t - ventana && r.t > tElegido) { elegido = r.adId; tElegido = r.t; }
      if (!elegido) continue;
      const a = porAnuncio.get(elegido) ?? { compras: 0, ventas: 0, fabricacion: 0 };
      a.compras++;
      a.ventas += c.valor;
      a.fabricacion += c.fab;
      porAnuncio.set(elegido, a);
    }
  }
  const comprasPorAnuncio = [...porAnuncio.entries()].map(([adId, v]) => ({ adId, ...v }));

  return { filas, comprasPorAnuncio, datosDesde: "2026-10-19" };
}

// ---------------------------------------------------------------------------
// Pauta (Meta Marketing API)
// ---------------------------------------------------------------------------

type AnuncioPauta = {
  adId: string;
  adNombre: string;
  conjunto: string;
  campanaId: string;
  campana: string;
  estado: string | null;
  gasto: number;
  impresiones: number;
  alcance: number;
  clics: number;
  mensajesMeta: number;
  comprasMeta: number;
};

const ACCION_MENSAJES = ["onsite_conversion.messaging_conversation_started_7d"];
const ACCION_COMPRAS = ["offsite_conversion.fb_pixel_purchase", "onsite_conversion.purchase", "purchase", "omni_purchase"];

// deno-lint-ignore no-explicit-any
function accion(actions: any[] | undefined, tipos: string[]): number {
  if (!Array.isArray(actions)) return 0;
  // Se toma la primera que aparezca en el orden de preferencia (Meta repite la misma compra con varios nombres).
  for (const t of tipos) {
    const a = actions.find((x) => x?.action_type === t);
    if (a) return Number(a.value) || 0;
  }
  return 0;
}

async function leerPauta(desde: string, hasta: string) {
  const accountRaw = (Deno.env.get("META_ADS_ACCOUNT_ID") ?? "").trim();
  const token = (Deno.env.get("META_ADS_TOKEN") ?? "").trim();
  if (!accountRaw || !token) return { disponible: false, motivo: "Faltan META_ADS_ACCOUNT_ID / META_ADS_TOKEN", moneda: null, anuncios: [] as AnuncioPauta[] };
  const version = (Deno.env.get("META_API_VERSION") ?? "v21.0").trim();
  const account = accountRaw.startsWith("act_") ? accountRaw : `act_${accountRaw}`;
  const base = `https://graph.facebook.com/${version}`;
  const tk = encodeURIComponent(token);

  const accRes = await fetch(`${base}/${account}?fields=currency&access_token=${tk}`);
  const acc = await accRes.json();
  if (!accRes.ok) throw new Error(`Meta cuenta: ${acc?.error?.message ?? accRes.status}`);

  const params = new URLSearchParams({
    level: "ad",
    fields: "ad_id,ad_name,adset_name,campaign_id,campaign_name,spend,impressions,reach,inline_link_clicks,actions",
    time_range: JSON.stringify({ since: desde, until: hasta }),
    limit: "500",
    access_token: token,
  });
  const anuncios: AnuncioPauta[] = [];
  let url: string | null = `${base}/${account}/insights?${params}`;
  while (url) {
    const res = await fetch(url);
    const j = await res.json();
    if (!res.ok) throw new Error(`Meta insights: ${j?.error?.message ?? res.status}`);
    for (const it of j.data ?? []) {
      anuncios.push({
        adId: String(it.ad_id),
        adNombre: it.ad_name ?? String(it.ad_id),
        conjunto: it.adset_name ?? "",
        campanaId: String(it.campaign_id ?? ""),
        campana: it.campaign_name ?? "",
        estado: null,
        gasto: Number(it.spend) || 0,
        impresiones: Number(it.impressions) || 0,
        alcance: Number(it.reach) || 0,
        clics: Number(it.inline_link_clicks) || 0,
        mensajesMeta: accion(it.actions, ACCION_MENSAJES),
        comprasMeta: accion(it.actions, ACCION_COMPRAS),
      });
    }
    url = j.paging?.next ?? null;
  }

  // Estado actual de cada anuncio (activo, pausado…): lista de anuncios de la cuenta.
  const estados = new Map<string, string>();
  let avisoEstados: string | null = null;
  let adsUrl: string | null = `${base}/${account}/ads?${new URLSearchParams({
    fields: "id,effective_status",
    limit: "500",
    access_token: token,
  })}`;
  while (adsUrl) {
    const r = await fetch(adsUrl);
    const j = await r.json();
    if (!r.ok) {
      avisoEstados = `No se pudo leer el estado de los anuncios: ${j?.error?.message ?? r.status}`;
      break;
    }
    for (const ad of j.data ?? []) estados.set(String(ad.id), String(ad.effective_status ?? ""));
    adsUrl = j.paging?.next ?? null;
  }
  for (const a of anuncios) a.estado = estados.get(a.adId) ?? null;

  return { disponible: true, motivo: avisoEstados, moneda: String(acc.currency ?? "ARS").toUpperCase(), anuncios };
}

// ---------------------------------------------------------------------------
// Gastos del mes (insumos; el cálculo lo hace el front con src/lib/gastos)
// ---------------------------------------------------------------------------

async function leerGastosMes(app: SupabaseClient, mes: string) {
  const desde = `${mes}-01`;
  const [y, m] = mes.split("-").map(Number);
  const hasta = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);

  const owner = await app.rpc("precios_catalog_owner_user_id");
  if (owner.error) throw new Error(owner.error.message);

  const [config, registros, pagos, cotizaciones, ultima, mensual] = await Promise.all([
    app.from("control_gastos_config").select("objetivo_rentabilidad, iva_pct, otros_impuestos_usd_pct, fecha_inicio").maybeSingle(),
    todas<Record<string, unknown>>(app, "gastos_registros", "id, fecha, proveedor, categoria, concepto, external_ref, moneda, monto, iva_aplica", (q) =>
      q
        .gte("fecha", desde).lte("fecha", hasta).order("fecha", { ascending: true }).order("id", { ascending: true }),
    ),
    app.from("gastos_pagos_usd").select("id, mes, fecha, usd, cotizacion, nota").eq("mes", mes),
    app.from("cotizaciones_usd").select("fecha, blue_venta, oficial_venta").gte("fecha", sumarDias(desde, -15))
      .order("fecha", { ascending: true }),
    app.from("cotizaciones_usd").select("fecha, blue_venta, oficial_venta").order("fecha", { ascending: false }).limit(1).maybeSingle(),
    owner.data
      ? app.from("economia_gastos_mensuales").select("months, legacy_fixed_scalar").eq("user_id", owner.data).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  for (const r of [config, pagos, cotizaciones, ultima, mensual]) if (r.error) throw new Error(r.error.message);

  // Fijos del mes: los sueldos se suman en una sola línea (no se exponen por persona).
  // deno-lint-ignore no-explicit-any
  const meses = (mensual.data?.months ?? {}) as Record<string, any>;
  // deno-lint-ignore no-explicit-any
  let bundle: any = meses[mes] ?? null;
  if (bundle?.fixed && Array.isArray(bundle.fixed.sueldos)) {
    // deno-lint-ignore no-explicit-any
    const total = bundle.fixed.sueldos.reduce((s: number, x: any) => s + (Number(x?.monto) || 0), 0);
    bundle = { ...bundle, fixed: { ...bundle.fixed, sueldos: [{ id: "total", nombre: "Sueldos", monto: total }] } };
  }

  return {
    mes,
    config: config.data,
    registros,
    pagos: pagos.data ?? [],
    cotizaciones: cotizaciones.data ?? [],
    ultimaCotizacion: ultima.data,
    bundle,
    legacyFixedScalar: Number(mensual.data?.legacy_fixed_scalar) || 0,
  };
}

// ---------------------------------------------------------------------------

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);

  const app = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  // Solo usuarios logueados de la app (no la cuenta de revisión de Meta).
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: auth, error: authErr } = await app.auth.getUser(jwt);
  if (authErr || !auth?.user) return json({ error: "No autorizado" }, 401);
  if ((auth.user.email ?? "").toLowerCase() === FB_TEST_EMAIL) return json({ error: "No autorizado" }, 403);

  let body: { desde?: string; hasta?: string; mes?: string } = {};
  try {
    body = await req.json();
  } catch { /* vacío */ }
  const hoy = hoyAR();
  const hasta = body.hasta && FECHA.test(body.hasta) ? body.hasta : hoy;
  const desde = body.desde && FECHA.test(body.desde) ? body.desde : `${hoy.slice(0, 7)}-01`;
  const mes = body.mes && /^\d{4}-\d{2}$/.test(body.mes) ? body.mes : hoy.slice(0, 7);
  if (desde > hasta) return json({ error: "Rango inválido" }, 400);

  const botUrl = (Deno.env.get("META_ATTR_SUPABASE_URL") ?? "").trim();
  const botKey = (Deno.env.get("META_ATTR_SUPABASE_KEY") ?? "").trim();
  const bot = botUrl && botKey ? createClient(botUrl, botKey, { auth: { persistSession: false } }) : null;

  const errorDe = (e: unknown) => (e instanceof Error ? e.message : String(e));
  // Mes anterior: referencia estable de costos para juzgar la pauta mientras el mes en curso no terminó.
  const mesAnterior = sumarDias(`${mes}-01`, -1).slice(0, 7);
  const [chats, pauta, gastos, gastosAnterior] = await Promise.allSettled([
    bot ? leerChats(bot, app, desde, hasta) : Promise.reject(new Error("Falta la conexión con la base del bot")),
    leerPauta(desde, hasta),
    leerGastosMes(app, mes),
    leerGastosMes(app, mesAnterior),
  ]);

  return json({
    rango: { desde, hasta, mes },
    generadoAt: new Date().toISOString(),
    chats: chats.status === "fulfilled" ? { ok: true, ...chats.value } : { ok: false, error: errorDe(chats.reason), filas: [] },
    pauta: pauta.status === "fulfilled" ? { ok: true, ...pauta.value } : { ok: false, error: errorDe(pauta.reason), anuncios: [] },
    gastos: gastos.status === "fulfilled" ? { ok: true, ...gastos.value } : { ok: false, error: errorDe(gastos.reason) },
    gastosAnterior:
      gastosAnterior.status === "fulfilled" ? { ok: true, ...gastosAnterior.value } : { ok: false, error: errorDe(gastosAnterior.reason) },
  });
});
