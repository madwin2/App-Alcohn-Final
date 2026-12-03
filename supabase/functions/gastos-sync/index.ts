// Sincronización diaria de gastos (PLAN_CONTROL_GASTOS.md, Etapa 1).
// Pasos: cotización dólar blue → recurrentes del mes → Meta Ads → OpenAI → Claude (Anthropic) → WhatsApp.
// Cada paso es independiente: si falta un secreto se saltea; si falla se registra en `gastos_sync_log`.
// Lo llama el cron `gastos-sync-diario` (07:00 AR) y el botón "Actualizar ahora" de Gastos.
// Carga histórica de Meta (una vez): POST { "meta_desde": "YYYY-MM-DD" } → solo Meta, de a un mes.
// Carga histórica de OpenAI y Claude: POST { "automatizaciones_desde": "YYYY-MM-DD" } → de a un mes.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import {
  corsHeaders,
  hoyAR,
  json,
  logSync,
  reemplazarRegistrosRango,
  restarDias,
  type RegistroInput,
} from "../_shared/gastosRegistros.ts";

/** Días hacia atrás que se re-sincronizan (las plataformas ajustan el gasto de días recientes). */
const DIAS_RESYNC = 7;

/**
 * La sincronización diaria de OpenAI y Claude no va más atrás de esta fecha la primera vez; lo anterior
 * se trae solo a pedido con `automatizaciones_desde` (carga histórica, decisión del dueño 2026-10-07).
 */
const AUTOMATIZACIONES_DESDE = "2026-09-29";

type Config = { fecha_inicio: string; openai_proyectos: Record<string, string> };

async function leerConfig(db: SupabaseClient): Promise<Config> {
  const { data, error } = await db
    .from("control_gastos_config")
    .select("fecha_inicio, openai_proyectos")
    .maybeSingle();
  if (error) throw new Error(`config: ${error.message}`);
  return {
    fecha_inicio: data?.fecha_inicio ?? "2026-09-29",
    openai_proyectos: (data?.openai_proyectos as Record<string, string>) ?? {},
  };
}

/** Desde fecha_inicio si el proveedor nunca sincronizó; si no, los últimos DIAS_RESYNC días. */
async function calcularDesde(db: SupabaseClient, proveedor: string, cfg: Config, hoy: string): Promise<string> {
  const { count } = await db
    .from("gastos_registros")
    .select("id", { count: "exact", head: true })
    .eq("proveedor", proveedor);
  if (!count) return cfg.fecha_inicio;
  const d = restarDias(hoy, DIAS_RESYNC);
  return d < cfg.fecha_inicio ? cfg.fecha_inicio : d;
}

// ---------------------------------------------------------------------------
async function syncCotizacion(db: SupabaseClient, hoy: string) {
  const get = async (tipo: string) => {
    const r = await fetch(`https://dolarapi.com/v1/dolares/${tipo}`);
    if (!r.ok) throw new Error(`dolarapi ${tipo}: HTTP ${r.status}`);
    const j = await r.json();
    const venta = Number(j?.venta);
    if (!(venta > 0)) throw new Error(`dolarapi ${tipo}: venta inválida`);
    return venta;
  };
  const blue = await get("blue");
  const oficial = await get("oficial").catch(() => null);
  const { error } = await db.from("cotizaciones_usd").upsert({
    fecha: hoy,
    blue_venta: blue,
    oficial_venta: oficial,
    fuente: "dolarapi",
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
  return `blue ${blue}`;
}

// ---------------------------------------------------------------------------
async function syncRecurrentes(db: SupabaseClient, hoy: string) {
  const { data, error } = await db.rpc("generar_gastos_recurrentes", { p_hoy: hoy });
  if (error) throw new Error(error.message);
  return Number(data) || 0;
}

// ---------------------------------------------------------------------------
async function syncMeta(db: SupabaseClient, cfg: Config, hoy: string, rango?: { desde: string; hasta: string }) {
  const accountRaw = (Deno.env.get("META_ADS_ACCOUNT_ID") ?? "").trim();
  const token = (Deno.env.get("META_ADS_TOKEN") ?? "").trim();
  if (!accountRaw || !token) return null;
  const version = (Deno.env.get("META_API_VERSION") ?? "v21.0").trim();
  const account = accountRaw.startsWith("act_") ? accountRaw : `act_${accountRaw}`;
  const base = `https://graph.facebook.com/${version}`;

  const accRes = await fetch(`${base}/${account}?fields=currency&access_token=${encodeURIComponent(token)}`);
  const acc = await accRes.json();
  if (!accRes.ok) throw new Error(`cuenta: ${acc?.error?.message ?? accRes.status}`);
  const currency = String(acc.currency ?? "").toUpperCase();
  if (currency !== "USD" && currency !== "ARS") throw new Error(`moneda de la cuenta no soportada: ${currency}`);

  const desde = rango?.desde ?? (await calcularDesde(db, "meta_ads", cfg, hoy));
  const hasta = rango?.hasta ?? hoy;
  const params = new URLSearchParams({
    level: "campaign",
    time_increment: "1",
    fields: "campaign_id,campaign_name,spend",
    time_range: JSON.stringify({ since: desde, until: hasta }),
    limit: "500",
    access_token: token,
  });
  const rows: RegistroInput[] = [];
  let url: string | null = `${base}/${account}/insights?${params}`;
  while (url) {
    const res = await fetch(url);
    const j = await res.json();
    if (!res.ok) throw new Error(`insights: ${j?.error?.message ?? res.status}`);
    for (const it of j.data ?? []) {
      rows.push({
        fecha: it.date_start,
        categoria: "publicidad",
        concepto: it.campaign_name || it.campaign_id,
        external_ref: String(it.campaign_id ?? ""),
        moneda: currency as "USD" | "ARS",
        monto: Number(it.spend) || 0,
        iva_aplica: true,
      });
    }
    url = j.paging?.next ?? null;
  }
  const n = await reemplazarRegistrosRango(db, "meta_ads", desde, hasta, rows);
  return { n, detalle: `${desde} → ${hasta} (${currency})` };
}

// ---------------------------------------------------------------------------
async function syncOpenAI(db: SupabaseClient, cfg: Config, hoy: string, rango?: { desde: string; hasta: string }) {
  const key = (Deno.env.get("OPENAI_ADMIN_KEY") ?? "").trim();
  if (!key) return null;
  const headers = { Authorization: `Bearer ${key}` };

  // Nombres de proyectos (la config puede sobrescribirlos).
  const nombres: Record<string, string> = {};
  const pr = await fetch("https://api.openai.com/v1/organization/projects?limit=100&include_archived=true", { headers });
  if (pr.ok) {
    const pj = await pr.json();
    for (const p of pj.data ?? []) nombres[p.id] = p.name;
  }
  Object.assign(nombres, cfg.openai_proyectos);

  const calculado = rango ? null : await calcularDesde(db, "openai", cfg, hoy);
  const desde = rango?.desde ?? (calculado! < AUTOMATIZACIONES_DESDE ? AUTOMATIZACIONES_DESDE : calculado!);
  const hasta = rango?.hasta ?? hoy;
  const startTime = Math.floor(Date.parse(`${desde}T00:00:00Z`) / 1000);
  const endTime = Math.floor(Date.parse(`${hasta}T00:00:00Z`) / 1000) + 86_400;
  const rows: RegistroInput[] = [];
  let page: string | null = null;
  // 2026-12-03: desde el 03/11 cada corrida chocaba con el límite de 30 consultas por minuto (el rango de
  // 7 días entra en una página). Tope de páginas, corte si la página se repite y pausa entre páginas.
  const vistas = new Set<string>();
  let paginas = 0;
  do {
    if (paginas > 0) await new Promise((ok) => setTimeout(ok, 2100));
    if (++paginas > 15) throw new Error(`costs: más de 15 páginas para ${desde} → ${hasta}`);
    // Sin end_time: desde el 03/11 OpenAI responde 429 "30 request(s) every 1 minute(s)" (invalid_request_error)
    // a cualquier consulta de costos que lo lleve, aunque sea la primera del día; sin él responde bien
    // (probado el 03/12). El rango se recorta acá: se deja de paginar al pasar `hasta` y
    // reemplazarRegistrosRango descarta lo que cae afuera.
    const qs = new URLSearchParams({ start_time: String(startTime), bucket_width: "1d", limit: "30" });
    qs.append("group_by", "project_id");
    if (page) qs.set("page", page);
    let res = await fetch(`https://api.openai.com/v1/organization/costs?${qs}`, { headers });
    let j = await res.json();
    // Un 429 real: esperar lo que pide (máx. 20 s) y reintentar una vez.
    if (res.status === 429) {
      const espera = Math.min(20, Number(res.headers.get("retry-after")) || 15);
      await new Promise((ok) => setTimeout(ok, espera * 1000));
      res = await fetch(`https://api.openai.com/v1/organization/costs?${qs}`, { headers });
      j = await res.json();
    }
    if (!res.ok) {
      const rl = ["retry-after", "x-ratelimit-limit-requests", "x-ratelimit-remaining-requests", "x-ratelimit-reset-requests", "x-request-id"]
        .map((h) => `${h}=${res.headers.get(h) ?? "-"}`)
        .join(" ");
      throw new Error(`costs (página ${paginas}, HTTP ${res.status}, ${j?.error?.type ?? ""}/${j?.error?.code ?? ""}): ${j?.error?.message ?? ""} [${rl}]`);
    }
    for (const bucket of j.data ?? []) {
      const fecha = new Date(Number(bucket.start_time) * 1000).toISOString().slice(0, 10);
      for (const r of bucket.results ?? []) {
        const pid = r.project_id ?? "sin-proyecto";
        rows.push({
          fecha,
          categoria: "automatizaciones",
          concepto: nombres[pid] ?? (pid === "sin-proyecto" ? "OpenAI (sin proyecto)" : pid),
          external_ref: pid,
          moneda: "USD",
          monto: Number(r.amount?.value) || 0,
          iva_aplica: true,
        });
      }
    }
    const ultimo = Math.max(0, ...(j.data ?? []).map((b: { start_time?: number }) => Number(b.start_time) || 0));
    const pasoElRango = ultimo >= endTime;
    page = !pasoElRango && j.has_more && j.next_page && !vistas.has(String(j.next_page)) ? String(j.next_page) : null;
    if (page) vistas.add(page);
  } while (page);

  const n = await reemplazarRegistrosRango(db, "openai", desde, hasta, rows);
  return { n, detalle: `${desde} → ${hasta}` };
}

// ---------------------------------------------------------------------------
// Claude (API de Anthropic): Cost Report de la Admin API. Montos en centavos de USD, por día (UTC).
// Requiere una Admin API key (sk-ant-admin...) de la organización; las claves comunes no sirven.
async function syncAnthropic(db: SupabaseClient, cfg: Config, hoy: string, rango?: { desde: string; hasta: string }) {
  const key = (Deno.env.get("ANTHROPIC_ADMIN_KEY") ?? "").trim();
  if (!key) return null;
  const headers = { "x-api-key": key, "anthropic-version": "2023-06-01" };
  const base = "https://api.anthropic.com/v1/organizations";

  // Nombres de workspaces (opcional: si falla, se usa el id).
  const workspaces: Record<string, string> = {};
  const ws = await fetch(`${base}/workspaces?limit=100`, { headers });
  if (ws.ok) {
    const wj = await ws.json();
    for (const w of wj.data ?? []) workspaces[w.id] = w.name;
  }

  const calculado = rango ? null : await calcularDesde(db, "anthropic", cfg, hoy);
  const desde = rango?.desde ?? (calculado! < AUTOMATIZACIONES_DESDE ? AUTOMATIZACIONES_DESDE : calculado!);
  const hasta = rango?.hasta ?? hoy;
  // `ending_at` es exclusivo por bucket: dos días después para que entre el último (lo posterior se descarta).
  const hastaApi = new Date(Date.parse(`${hasta}T00:00:00Z`) + 2 * 86_400_000).toISOString().slice(0, 10);

  const rows: RegistroInput[] = [];
  let page: string | null = null;
  do {
    const qs = new URLSearchParams({
      starting_at: `${desde}T00:00:00Z`,
      ending_at: `${hastaApi}T00:00:00Z`,
      bucket_width: "1d",
      limit: "31",
    });
    qs.append("group_by[]", "workspace_id");
    qs.append("group_by[]", "description");
    if (page) qs.set("page", page);
    const res = await fetch(`${base}/cost_report?${qs}`, { headers });
    const j = await res.json();
    if (!res.ok) throw new Error(`cost_report: ${j?.error?.message ?? res.status}`);
    for (const bucket of j.data ?? []) {
      const fecha = String(bucket.starting_at ?? "").slice(0, 10);
      for (const r of bucket.results ?? []) {
        const wsId = r.workspace_id ?? "default";
        const wsNombre = r.workspace_id ? workspaces[r.workspace_id] ?? r.workspace_id : "Default";
        // Un concepto por workspace y modelo (los tipos de token se suman); lo que no es de tokens, por descripción.
        const detalle = r.model ?? r.description ?? r.cost_type ?? "Claude";
        rows.push({
          fecha,
          categoria: "automatizaciones",
          concepto: `${wsNombre} · ${detalle}`,
          external_ref: wsId,
          moneda: "USD",
          monto: (Number(r.amount) || 0) / 100,
          iva_aplica: true,
        });
      }
    }
    page = j.has_more ? j.next_page : null;
  } while (page);

  const n = await reemplazarRegistrosRango(db, "anthropic", desde, hasta, rows);
  return { n, detalle: `${desde} → ${hasta}` };
}

// ---------------------------------------------------------------------------
// WhatsApp (mensajes de Meta, 2026-12-03): el bot trae cada 2 h el costo real de pricing_analytics a
// `meta_costos_diarios` de SU base (WhatsApp Hetnez, migración 054). Acá se lee de ahí con la misma
// conexión que usa meta-conversion (META_ATTR_SUPABASE_URL / _KEY, clave de servicio de la base del bot).
// En pesos, como Meta Ads: al leer, la app lo pasa a dólares con el oficial del día.
const CATEGORIA_WHATSAPP: Record<string, string> = {
  MARKETING: "Plantillas de marketing",
  UTILITY: "Plantillas de utilidad",
  SERVICE: "Respuestas (pasado el cupo gratis)",
  AUTHENTICATION: "Autenticación",
  MARKETING_LITE: "Marketing lite",
};

async function syncWhatsApp(db: SupabaseClient, cfg: Config, hoy: string, rango?: { desde: string; hasta: string }) {
  const url = (Deno.env.get("META_ATTR_SUPABASE_URL") ?? "").trim();
  const key = (Deno.env.get("META_ATTR_SUPABASE_KEY") ?? "").trim();
  if (!url || !key) return null;
  const bot = createClient(url, key, { auth: { persistSession: false } });

  const desde = rango?.desde ?? (await calcularDesde(db, "whatsapp", cfg, hoy));
  const hasta = rango?.hasta ?? hoy;
  const { data, error } = await bot
    .from("meta_costos_diarios")
    .select("fecha, pais, categoria, tipo, mensajes, costo, moneda")
    .gte("fecha", desde)
    .lte("fecha", hasta)
    .gt("costo", 0)
    .limit(5000);
  if (error) throw new Error(`meta_costos_diarios: ${error.message}`);

  const rows: RegistroInput[] = [];
  for (const r of data ?? []) {
    const moneda = String(r.moneda ?? "ARS").toUpperCase();
    if (moneda !== "ARS" && moneda !== "USD") throw new Error(`moneda no soportada: ${moneda}`);
    const cat = String(r.categoria ?? "");
    const pais = String(r.pais ?? "");
    rows.push({
      fecha: String(r.fecha),
      categoria: "automatizaciones",
      concepto: `${CATEGORIA_WHATSAPP[cat] ?? cat}${pais && pais !== "AR" ? ` (${pais})` : ""}`,
      external_ref: `${cat}|${pais}`,
      moneda: moneda as "USD" | "ARS",
      monto: Number(r.costo) || 0,
      iva_aplica: true,
      raw: { mensajes: r.mensajes, tipo: r.tipo },
    });
  }
  const n = await reemplazarRegistrosRango(db, "whatsapp", desde, hasta, rows);
  return { n, detalle: `${desde} → ${hasta}` };
}

// ---------------------------------------------------------------------------
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const hoy = hoyAR();
  const resultado: Record<string, unknown> = { hoy };

  let cfg: Config;
  try {
    cfg = await leerConfig(db);
  } catch (e) {
    await logSync(db, "config", false, String(e));
    return json({ ok: false, error: String(e) }, 500);
  }

  const paso = async (proveedor: string, fn: () => Promise<unknown>) => {
    try {
      const r = await fn();
      if (r === null) {
        resultado[proveedor] = "sin configurar";
        return;
      }
      const filas = typeof r === "number" ? r : (r as { n?: number })?.n ?? null;
      const detalle = typeof r === "string" ? r : (r as { detalle?: string })?.detalle ?? null;
      resultado[proveedor] = { ok: true, filas, detalle };
      await logSync(db, proveedor, true, detalle, filas);
    } catch (e) {
      resultado[proveedor] = { ok: false, error: String(e) };
      await logSync(db, proveedor, false, String(e));
    }
  };

  const body = await req.json().catch(() => ({}));

  // Cargas históricas: de a un mes (el reemplazo por rango no escala a un año entero de una vez).
  const fechaValida = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const mesesDesde = (inicio: string) => {
    const meses: Array<{ desde: string; hasta: string }> = [];
    let cursor = inicio < cfg.fecha_inicio ? cfg.fecha_inicio : inicio;
    while (cursor <= hoy) {
      const [y, m] = cursor.split("-").map(Number);
      const finMes = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
      meses.push({ desde: cursor, hasta: finMes < hoy ? finMes : hoy });
      cursor = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
    }
    return meses;
  };
  const historico = async (
    proveedor: string,
    inicio: string,
    fn: (rango: { desde: string; hasta: string }) => Promise<{ n: number; detalle: string } | null>,
  ) => {
    const detalle: unknown[] = [];
    for (const rango of mesesDesde(inicio)) {
      try {
        const r = await fn(rango);
        detalle.push(r ?? "sin configurar");
        if (r) await logSync(db, proveedor, true, `histórico ${r.detalle}`, r.n);
        if (!r) break;
        // OpenAI limita a 30 consultas por minuto: pausa corta entre meses.
        if (proveedor === "openai") await new Promise((ok) => setTimeout(ok, 2500));
      } catch (e) {
        detalle.push({ ...rango, error: String(e) });
        await logSync(db, proveedor, false, `histórico ${rango.desde}: ${String(e)}`);
      }
    }
    return detalle;
  };

  if (fechaValida(body?.meta_desde)) {
    return json({ ok: true, hoy, meta_historico: await historico("meta_ads", body.meta_desde, (r) => syncMeta(db, cfg, hoy, r)) });
  }
  if (fechaValida(body?.automatizaciones_desde)) {
    const openai = await historico("openai", body.automatizaciones_desde, (r) => syncOpenAI(db, cfg, hoy, r));
    const anthropic = await historico("anthropic", body.automatizaciones_desde, (r) => syncAnthropic(db, cfg, hoy, r));
    return json({ ok: true, hoy, openai_historico: openai, anthropic_historico: anthropic });
  }

  await paso("cotizacion", () => syncCotizacion(db, hoy));
  await paso("recurrentes", () => syncRecurrentes(db, hoy));
  await paso("meta_ads", () => syncMeta(db, cfg, hoy));
  await paso("openai", () => syncOpenAI(db, cfg, hoy));
  await paso("anthropic", () => syncAnthropic(db, cfg, hoy));
  await paso("whatsapp", () => syncWhatsApp(db, cfg, hoy));

  return json({ ok: true, ...resultado });
});
