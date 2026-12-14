import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

/** Leer secrets en cada request (no al cargar el módulo). */
const getMetaEnv = () => ({
  /** Dataset de ventas WhatsApp / app (Ventas WhatsApp – Alcohn). */
  pixelId: (Deno.env.get("META_PIXEL_ID") ?? "").trim(),
  /**
   * Dataset del píxel de la web (Alcohn Web Sale). Las órdenes web van SOLO acá,
   * con el mismo event_id que el Purchase del navegador, así Meta deduplica.
   */
  webPixelId: (
    Deno.env.get("META_WEB_PIXEL_ID") ?? "1322492025954445"
  ).trim(),
  /** Dataset CAPI del WABA (POST /{waba-id}/dataset). Destino de eventos CTWA. */
  waDatasetId: (
    Deno.env.get("META_WA_DATASET_ID") ?? "1590689962745150"
  ).trim(),
  accessToken: (
    Deno.env.get("META_ACCESS_TOKEN") ?? Deno.env.get("API_META") ?? ""
  ).trim(),
  apiVersion: (Deno.env.get("META_API_VERSION") ?? "v21.0").trim(),
  testEventCode: (Deno.env.get("META_TEST_EVENT_CODE") ?? "").trim(),
  eventSourceUrl: (
    Deno.env.get("META_EVENT_SOURCE_URL") ?? "https://www.alcohnsellos.com"
  ).trim(),
  currency: (Deno.env.get("META_CURRENCY") ?? "ARS").trim(),
  attrSupabaseUrl: (Deno.env.get("META_ATTR_SUPABASE_URL") ?? "").trim(),
  attrSupabaseKey: (Deno.env.get("META_ATTR_SUPABASE_KEY") ?? "").trim(),
  /** GA4 Measurement Protocol (stream web Alcohn Sellos). Sin secret, se saltea. */
  ga4MeasurementId: (
    Deno.env.get("GA4_MEASUREMENT_ID") ?? "G-6KPY518GPC"
  ).trim(),
  ga4ApiSecret: (Deno.env.get("GA4_API_SECRET") ?? "").trim(),
});

type CarritoLinea = {
  id?: unknown;
  title?: unknown;
  price?: unknown;
  qty?: unknown;
  designSlug?: unknown;
};

type Ga4Result = {
  sent: boolean;
  status?: number;
  reason?: string;
  client_id_source?: "cookie" | "fallback";
  validation?: unknown;
};

/**
 * Purchase a GA4 por Measurement Protocol para transferencias web de Argentina.
 * Tarjeta (Openpay) e internacionales ya mandan el purchase desde el navegador
 * al confirmarse el pago; las transferencias se confirman acá (el comprobante
 * puede llegar por WhatsApp), así que el servidor es la única fuente.
 * En modo prueba usa el endpoint de validación (no registra nada).
 */
const sendGa4Purchase = async (
  metaEnv: ReturnType<typeof getMetaEnv>,
  params: {
    ordenId: string;
    value: number;
    notasWeb: Record<string, unknown> | null;
    carrito: unknown;
    isTestRun: boolean;
  },
): Promise<Ga4Result> => {
  if (!metaEnv.ga4ApiSecret || !metaEnv.ga4MeasurementId) {
    return { sent: false, reason: "missing_ga4_api_secret" };
  }

  const notas = params.notasWeb ?? {};
  const cookieClientId =
    typeof notas.ga_client_id === "string" ? notas.ga_client_id.trim() : "";
  const sessionIdRaw =
    typeof notas.ga_session_id === "string" ? notas.ga_session_id.trim() : "";
  // Sin cookie (orden vieja o bloqueador): id estable derivado de la orden.
  const fallbackClientId = `${
    parseInt((await sha256Hex(params.ordenId)).slice(0, 8), 16)
  }.${Math.floor(Date.now() / 1000)}`;
  const clientId = cookieClientId || fallbackClientId;

  const lineas = Array.isArray(params.carrito)
    ? (params.carrito as CarritoLinea[])
    : [];
  const items = lineas
    .map((l) => ({
      item_id: String(l.designSlug ?? l.id ?? "").slice(0, 100) || undefined,
      item_name: String(l.title ?? "").slice(0, 100) || undefined,
      price: toNumber(l.price),
      quantity: Math.max(1, Math.round(toNumber(l.qty) || 1)),
    }))
    .filter((i) => i.item_id || i.item_name);

  const eventParams: Record<string, unknown> = {
    transaction_id: params.ordenId,
    value: params.value,
    currency: "ARS",
    payment_type: "Transferencia",
    engagement_time_msec: 1,
  };
  if (items.length) eventParams.items = items;
  if (/^\d+$/.test(sessionIdRaw)) eventParams.session_id = Number(sessionIdRaw);

  const base = params.isTestRun
    ? "https://www.google-analytics.com/debug/mp/collect"
    : "https://www.google-analytics.com/mp/collect";
  const url = `${base}?measurement_id=${
    encodeURIComponent(metaEnv.ga4MeasurementId)
  }&api_secret=${encodeURIComponent(metaEnv.ga4ApiSecret)}`;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: clientId,
        events: [{ name: "purchase", params: eventParams }],
      }),
    });
    const text = await res.text();
    let validation: unknown = undefined;
    if (params.isTestRun) {
      try {
        validation = JSON.parse(text);
      } catch {
        validation = { raw: text };
      }
    }
    return {
      sent: res.ok,
      status: res.status,
      client_id_source: cookieClientId ? "cookie" : "fallback",
      ...(validation !== undefined ? { validation } : {}),
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "unknown";
    console.error("meta-conversion GA4 error", message);
    return { sent: false, reason: message };
  }
};

const ATTR_LOOKUP_TIMEOUT_MS = 2000;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const sha256Hex = async (value: string): Promise<string> => {
  const data = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
};

const hashEmail = async (email: string | null | undefined): Promise<string | null> => {
  const normalized = String(email ?? "").trim().toLowerCase();
  if (!normalized) return null;
  return sha256Hex(normalized);
};

/** Meta: solo dígitos, con código de país (ej. 54911...). */
const normalizePhone = (phone: string | null | undefined): string | null => {
  const digits = String(phone ?? "").replace(/\D/g, "");
  if (!digits) return null;

  if (digits.startsWith("54")) return digits;
  if (digits.startsWith("9") && digits.length >= 10) return `54${digits}`;
  if (digits.length >= 8 && digits.length <= 11) return `54${digits}`;
  return digits;
};

/**
 * Forma canónica WA / clientes AR: 549 + número local.
 * Alineado a normalizePhoneDigitsCliente del frontend.
 */
const normalizePhoneWaId = (phone: string | null | undefined): string | null => {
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

/** Variantes para match contra whatsapp_ad_referrals.wa_id (suele ser 549…). */
const waIdCandidates = (phone: string | null | undefined): string[] => {
  const canonical = normalizePhoneWaId(phone);
  if (!canonical) return [];

  const variants = new Set<string>([canonical]);
  if (canonical.startsWith("549") && canonical.length > 3) {
    variants.add(`54${canonical.slice(3)}`);
  }
  if (canonical.startsWith("54") && !canonical.startsWith("549") && canonical.length >= 12) {
    variants.add(`549${canonical.slice(2)}`);
  }
  // v31: números extranjeros. A veces el cliente queda cargado con 54 adelante de un
  // número de otro país (p. ej. 54 + 1 301…) y en WhatsApp el wa_id es el número real.
  const raw = String(phone ?? "").replace(/\D/g, "");
  if (raw.length >= 8) variants.add(raw);
  if (raw.startsWith("54") && !raw.startsWith("549") && raw.length >= 12) {
    variants.add(raw.slice(2));
  }
  return [...variants];
};

const hashPhone = async (phone: string | null | undefined): Promise<string | null> => {
  const normalized = normalizePhone(phone);
  if (!normalized) return null;
  return sha256Hex(normalized);
};

const hashNamePart = async (value: string | null | undefined): Promise<string | null> => {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (!normalized) return null;
  return sha256Hex(normalized);
};

const toUnixSeconds = (isoOrDate: string | null | undefined): number => {
  const d = isoOrDate ? new Date(isoOrDate) : new Date();
  if (Number.isNaN(d.getTime())) return Math.floor(Date.now() / 1000);
  return Math.floor(d.getTime() / 1000);
};

const toNumber = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Lo que la web guarda en `notas_web` al crear la orden (src/lib/analytics/metaRequestIds.ts):
 * meta_fbc, meta_fbp, meta_ip, meta_ua → campos de user_data de la API de Conversiones.
 */
const metaWebIdsFromNotas = (
  notas: Record<string, unknown> | null,
): Record<string, string> => {
  const n = notas ?? {};
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const out: Record<string, string> = {};
  const fbc = str(n.meta_fbc);
  const fbp = str(n.meta_fbp);
  const ip = str(n.meta_ip);
  const ua = str(n.meta_ua);
  if (/^fb\.\d+\.\d+\..+/.test(fbc)) out.fbc = fbc;
  if (/^fb\.\d+\.\d+\..+/.test(fbp)) out.fbp = fbp;
  if (ip) out.client_ip_address = ip;
  if (ua) out.client_user_agent = ua;
  return out;
};

/**
 * Ventas por WhatsApp/app que vienen de una muestra web (ordenes.muestra_web_id):
 * se suma al evento `physical_store` el clic del anuncio (fbc) y el navegador (fbp)
 * que la web guardó en la muestra, solo si la muestra es de los 7 días previos a la
 * compra (misma ventana que la atribución por clic de Meta). Meta recomienda mandar
 * fbc en todos los eventos de la CAPI. No cambia de dataset (sigue en Ventas
 * WhatsApp) ni manda la venta dos veces: es la opción 3 del análisis de atribución
 * (Alcohn Web, reportes/Atribucion_ventas_escenarios_2026-12.md).
 */
const MUESTRA_WEB_MAX_DIAS = 7;

type MuestraWebInfo = {
  id: string;
  vinculo: string | null;
  dias_antes_de_la_compra: number | null;
  dentro_de_ventana: boolean;
  fbc_enviado: boolean;
  fbp_enviado: boolean;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  error?: string;
};

const muestraWebClickIds = (
  metadata: Record<string, unknown> | null,
  muestraCreatedAt: string | null,
  purchaseAt: string | null,
): { ids: Record<string, string>; dias: number | null; dentro: boolean } => {
  const muestraMs = muestraCreatedAt ? new Date(muestraCreatedAt).getTime() : NaN;
  const compraMs = purchaseAt ? new Date(purchaseAt).getTime() : NaN;
  if (!Number.isFinite(muestraMs) || !Number.isFinite(compraMs)) {
    return { ids: {}, dias: null, dentro: false };
  }
  const dias = (compraMs - muestraMs) / 86_400_000;
  const dentro = dias >= -1 / 24 && dias <= MUESTRA_WEB_MAX_DIAS;
  if (!dentro) return { ids: {}, dias, dentro };
  // Solo fbc y fbp: la IP y el navegador son del momento de la muestra, no de la compra.
  const all = metaWebIdsFromNotas(metadata);
  const ids: Record<string, string> = {};
  if (all.fbc) ids.fbc = all.fbc;
  if (all.fbp) ids.fbp = all.fbp;
  return { ids, dias, dentro };
};

type OrdenRow = {
  id: string;
  cliente_id: string | null;
  origen: string | null;
  estado_pago_web: string | null;
  valor_total: number | string | null;
  created_at: string | null;
  pago_confirmado_at: string | null;
  fecha: string | null;
  metodo_pago: string | null;
  notas_web: Record<string, unknown> | null;
  carrito_json: unknown;
  clientes: {
    nombre: string | null;
    apellido: string | null;
    telefono: string | null;
    mail: string | null;
  } | null;
};

type WaAdReferral = {
  id: string;
  wa_id: string;
  ctwa_clid: string;
  source_url: string | null;
  source_id: string | null;
  source_type: string | null;
  phone_number_id: string | null;
  waba_id: string | null;
  message_timestamp: string | null;
  created_at: string;
};

type AttrLookupResult = {
  /** Último aviso de anuncio CON ctwa_clid (el único que sirve para Meta). */
  referral: WaAdReferral | null;
  /** Último aviso de anuncio, tenga o no ctwa_clid (para nuestra medición). */
  latest?: WaAdReferral | null;
  status:
    | "matched"
    | "matched_sin_clid"
    | "not_found"
    | "skipped_no_config"
    | "skipped_no_phone"
    | "error"
    | "timeout";
  error?: string;
  wa_id_tried?: string[];
};

const referralSortKey = (row: WaAdReferral): number => {
  const raw = row.message_timestamp ?? row.created_at;
  const t = new Date(raw).getTime();
  return Number.isFinite(t) ? t : 0;
};

const withTimeout = <T>(promise: Promise<T>, ms: number): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("attr_lookup_timeout")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });

type MetaPostResult = {
  ok: boolean;
  status: number;
  json: unknown;
  destinationId: string;
};

const postMetaPurchase = async (
  metaEnv: ReturnType<typeof getMetaEnv>,
  destinationId: string,
  eventPayload: Record<string, unknown>,
): Promise<MetaPostResult> => {
  const metaBody: Record<string, unknown> = {
    data: [eventPayload],
  };
  if (metaEnv.testEventCode) {
    metaBody.test_event_code = metaEnv.testEventCode;
  }

  const metaUrl =
    `https://graph.facebook.com/${metaEnv.apiVersion}/${destinationId}/events` +
    `?access_token=${encodeURIComponent(metaEnv.accessToken)}`;

  const metaResponse = await fetch(metaUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(metaBody),
  });

  const metaText = await metaResponse.text();
  let metaJson: unknown;
  try {
    metaJson = JSON.parse(metaText);
  } catch {
    metaJson = { raw: metaText };
  }

  return {
    ok: metaResponse.ok,
    status: metaResponse.status,
    json: metaJson,
    destinationId,
  };
};

/** Soft-fail: nunca bloquea el Purchase si el otro proyecto falla. */
const lookupWhatsappAdReferral = async (
  phone: string | null | undefined,
  attrUrl: string,
  attrKey: string,
): Promise<AttrLookupResult> => {
  if (!attrUrl || !attrKey) {
    return { referral: null, status: "skipped_no_config" };
  }

  const candidates = waIdCandidates(phone);
  if (!candidates.length) {
    return { referral: null, status: "skipped_no_phone" };
  }

  try {
    const attrClient = createClient(attrUrl, attrKey);
    const query = attrClient
      .from("whatsapp_ad_referrals")
      .select(
        "id, wa_id, ctwa_clid, source_url, source_id, source_type, phone_number_id, waba_id, message_timestamp, created_at",
      )
      .in("wa_id", candidates)
      // v31: también los avisos sin ctwa_clid (~10 % de los que manda Meta). Para
      // Meta (business_messaging) solo sirve el que trae clid; para nuestra
      // medición alcanza con saber de qué anuncio vino (source_id).
      .order("created_at", { ascending: false })
      .limit(10);

    const { data, error } = await withTimeout(
      Promise.resolve(query),
      ATTR_LOOKUP_TIMEOUT_MS,
    );

    if (error) {
      console.error("meta-conversion attr lookup error", error.message);
      return {
        referral: null,
        status: "error",
        error: error.message,
        wa_id_tried: candidates,
      };
    }

    const all = ((data ?? []) as WaAdReferral[]).filter(Boolean);
    all.sort((a, b) => referralSortKey(b) - referralSortKey(a));
    const latest = all[0] ?? null;
    const rows = all.filter((row) =>
      typeof row.ctwa_clid === "string" && row.ctwa_clid.trim()
    );

    if (!rows.length) {
      return {
        referral: null,
        latest,
        status: latest ? "matched_sin_clid" : "not_found",
        wa_id_tried: candidates,
      };
    }

    return { referral: rows[0], latest, status: "matched", wa_id_tried: candidates };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "unknown";
    if (message === "attr_lookup_timeout") {
      console.error("meta-conversion attr lookup timeout");
      return { referral: null, status: "timeout", wa_id_tried: candidates };
    }
    console.error("meta-conversion attr lookup exception", message);
    return {
      referral: null,
      status: "error",
      error: message,
      wa_id_tried: candidates,
    };
  }
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  let metaEnv = getMetaEnv();

  if (!metaEnv.pixelId || !metaEnv.accessToken) {
    return new Response(
      JSON.stringify({
        error: "META_PIXEL_ID o META_ACCESS_TOKEN no configurados en secrets",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }

  try {
    const body = await req.json();
    const ordenId = String(body?.orden_id ?? "").trim();

    // Modo prueba: con el código de "Probar eventos" de Meta se manda como evento
    // de prueba (no cuenta en campañas), se ignora el log y no se registra nada.
    const bodyTestCode = String(body?.test_event_code ?? "").trim();
    const isTestRun = /^TEST\d+$/.test(bodyTestCode);
    if (isTestRun) {
      metaEnv = { ...metaEnv, testEventCode: bodyTestCode };
    }

    if (!ordenId) {
      return new Response(JSON.stringify({ error: "orden_id requerido" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseKey =
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
      Deno.env.get("SUPABASE_ANON_KEY") ??
      "";

    if (!supabaseUrl || !supabaseKey) {
      return new Response(
        JSON.stringify({ error: "Supabase no configurado en Edge Function" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const supabase = createClient(supabaseUrl, supabaseKey);

    const { data: existing } = await supabase
      .from("meta_conversion_log")
      .select("orden_id, sent_at, meta_response")
      .eq("orden_id", ordenId)
      .maybeSingle();

    if (existing && !isTestRun) {
      return new Response(
        JSON.stringify({
          success: true,
          skipped: true,
          reason: "already_sent",
          orden_id: ordenId,
          sent_at: existing.sent_at,
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const { data: orden, error: ordenError } = await supabase
      .from("ordenes")
      .select(`
        id,
        cliente_id,
        origen,
        estado_pago_web,
        valor_total,
        created_at,
        pago_confirmado_at,
        fecha,
        metodo_pago,
        notas_web,
        carrito_json,
        clientes (
          nombre,
          apellido,
          telefono,
          mail
        )
      `)
      .eq("id", ordenId)
      .single();

    if (ordenError || !orden) {
      return new Response(
        JSON.stringify({ error: "Orden no encontrada", details: ordenError }),
        {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const row = orden as OrdenRow;
    const esWeb = row.origen === "Web";
    const pagado = row.estado_pago_web === "pagado";

    if (esWeb && !pagado) {
      return new Response(
        JSON.stringify({
          success: false,
          skipped: true,
          reason: "web_order_not_paid",
          orden_id: ordenId,
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const cliente = row.clientes;
    const emHash = await hashEmail(cliente?.mail);
    const phHash = await hashPhone(cliente?.telefono);
    const fnHash = await hashNamePart(cliente?.nombre);
    const lnHash = await hashNamePart(cliente?.apellido);

    if (!emHash && !phHash) {
      return new Response(
        JSON.stringify({
          success: false,
          skipped: true,
          reason: "missing_customer_identifiers",
          orden_id: ordenId,
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const purchaseAt = row.pago_confirmado_at ?? row.created_at ?? row.fecha;
    const eventTime = toUnixSeconds(purchaseAt);
    const nowSeconds = Math.floor(Date.now() / 1000);
    const maxAgeSeconds = 7 * 24 * 60 * 60;

    if (eventTime < nowSeconds - maxAgeSeconds) {
      return new Response(
        JSON.stringify({
          success: false,
          skipped: true,
          reason: "event_time_older_than_7_days",
          orden_id: ordenId,
          event_time: eventTime,
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    // Muestra web vinculada (solo pedidos no web). Consulta aparte y tolerante a
    // errores: si la columna todavía no existe o falla, se manda la venta igual.
    let muestraWeb: MuestraWebInfo | null = null;
    let muestraIds: Record<string, string> = {};
    if (!esWeb) {
      try {
        const { data: vinc, error: vincError } = await supabase
          .from("ordenes")
          .select("muestra_web_id, muestra_web_vinculo")
          .eq("id", ordenId)
          .maybeSingle();
        if (vincError) throw new Error(vincError.message);
        const v = vinc as
          | { muestra_web_id?: string | null; muestra_web_vinculo?: string | null }
          | null;
        const muestraId = v?.muestra_web_id ?? null;
        if (muestraId) {
          const { data: ms, error: msError } = await supabase
            .from("mockup_solicitudes")
            .select("id, created_at, metadata_web")
            .eq("id", muestraId)
            .maybeSingle();
          if (msError) throw new Error(msError.message);
          const m = ms as
            | { created_at?: string | null; metadata_web?: Record<string, unknown> | null }
            | null;
          const meta = m?.metadata_web ?? null;
          const r = muestraWebClickIds(meta, m?.created_at ?? null, purchaseAt);
          muestraIds = r.ids;
          const s = (k: string) =>
            meta && typeof meta[k] === "string" ? String(meta[k]) : null;
          muestraWeb = {
            id: muestraId,
            vinculo: v?.muestra_web_vinculo ?? null,
            dias_antes_de_la_compra: r.dias === null ? null : Math.round(r.dias * 10) / 10,
            dentro_de_ventana: r.dentro,
            fbc_enviado: Boolean(r.ids.fbc),
            fbp_enviado: Boolean(r.ids.fbp),
            utm_source: s("utm_source"),
            utm_medium: s("utm_medium"),
            utm_campaign: s("utm_campaign"),
            utm_content: s("utm_content"),
          };
        }
      } catch (e) {
        console.error("meta-conversion: muestra web no disponible", e);
        muestraIds = {};
        muestraWeb = {
          id: "",
          vinculo: null,
          dias_antes_de_la_compra: null,
          dentro_de_ventana: false,
          fbc_enviado: false,
          fbp_enviado: false,
          utm_source: null,
          utm_medium: null,
          utm_campaign: null,
          utm_content: null,
          error: e instanceof Error ? e.message : String(e),
        };
      }
    }

    const attrLookup = await lookupWhatsappAdReferral(
      cliente?.telefono,
      metaEnv.attrSupabaseUrl,
      metaEnv.attrSupabaseKey,
    );
    const referral = attrLookup.referral;
    const hasCtwa = Boolean(referral?.ctwa_clid);

    // Datos de persona (siempre). El ctwa_clid NO va en el evento offline:
    // Meta solo lo acepta en business_messaging hacia el dataset del WABA.
    const userDataOffline: Record<string, unknown> = {};
    if (emHash) userDataOffline.em = [emHash];
    if (phHash) userDataOffline.ph = [phHash];
    if (fnHash) userDataOffline.fn = [fnHash];
    if (lnHash) userDataOffline.ln = [lnHash];
    // Solo para el evento offline/website (el de CTWA, business_messaging, no los lleva):
    // - external_id: id estable del cliente (hasheado), mejora la coincidencia entre compras.
    // - web: clic del anuncio (fbc), navegador (fbp), IP y UA que la web guardó en la orden
    //   al hacer el pedido (respetando el rechazo de cookies de marketing).
    const userDataWebExtra: Record<string, unknown> = {
      ...(row.cliente_id
        ? { external_id: [await sha256Hex(String(row.cliente_id))] }
        : {}),
      ...(esWeb ? metaWebIdsFromNotas(row.notas_web) : muestraIds),
    };

    const offlineActionSource = esWeb ? "website" : "physical_store";
    const offlinePayload: Record<string, unknown> = {
      event_name: "Purchase",
      event_time: eventTime,
      event_id: ordenId,
      action_source: offlineActionSource,
      user_data: { ...userDataOffline, ...userDataWebExtra },
      custom_data: {
        currency: metaEnv.currency,
        value: toNumber(row.valor_total),
      },
    };
    if (esWeb) {
      offlinePayload.event_source_url = metaEnv.eventSourceUrl;
    }

    // 1) Un solo dataset por venta, para no contarla dos veces:
    //    - web  → Alcohn Web Sale (mismo event_id que el Purchase del navegador)
    //    - resto → Ventas WhatsApp (META_PIXEL_ID)
    //    Si Meta rechaza el dataset web (p. ej. permisos del token), se manda a
    //    Ventas WhatsApp como antes para no perder la venta.
    const primaryDestination =
      esWeb && metaEnv.webPixelId ? metaEnv.webPixelId : metaEnv.pixelId;
    let offlineResult = await postMetaPurchase(
      metaEnv,
      primaryDestination,
      offlinePayload,
    );
    // Red de seguridad v30: si Meta rechaza el evento con el clic de la muestra,
    // se reenvía igual que hasta v29 (sin fbc/fbp) para no perder la venta.
    if (!offlineResult.ok && !esWeb && Object.keys(muestraIds).length > 0) {
      console.error(
        "meta-conversion: Meta rechazó el Purchase con fbc de la muestra; reenvío sin fbc",
        offlineResult.status,
      );
      if (muestraWeb) {
        muestraWeb = {
          ...muestraWeb,
          fbc_enviado: false,
          fbp_enviado: false,
          error: `rechazado_con_fbc:${offlineResult.status}:${
            JSON.stringify(offlineResult.json).slice(0, 300)
          }`,
        };
      }
      const userDataSinMuestra = { ...(offlinePayload.user_data as Record<string, unknown>) };
      delete userDataSinMuestra.fbc;
      delete userDataSinMuestra.fbp;
      offlinePayload.user_data = userDataSinMuestra;
      offlineResult = await postMetaPurchase(metaEnv, primaryDestination, offlinePayload);
    }
    let webFallback: { from: string; status: number; response: unknown } | null =
      null;
    if (!offlineResult.ok && primaryDestination !== metaEnv.pixelId) {
      console.error(
        "meta-conversion: dataset web rechazó el Purchase; respaldo a META_PIXEL_ID",
        offlineResult.status,
      );
      webFallback = {
        from: primaryDestination,
        status: offlineResult.status,
        response: offlineResult.json,
      };
      offlineResult = await postMetaPurchase(
        metaEnv,
        metaEnv.pixelId,
        offlinePayload,
      );
    }

    // 2) Si hay match CTWA, además al dataset del WABA (atribución anuncio WA).
    let ctwaResult: MetaPostResult | null = null;
    if (hasCtwa && referral) {
      if (!metaEnv.waDatasetId) {
        console.error(
          "meta-conversion CTWA sin META_WA_DATASET_ID; se omite envío business_messaging",
        );
      } else {
        const userDataCtwa: Record<string, unknown> = {
          ...userDataOffline,
          ctwa_clid: referral.ctwa_clid.trim(),
        };
        const wabaId = (referral.waba_id ?? "").trim();
        if (wabaId) {
          userDataCtwa.whatsapp_business_account_id = wabaId;
        }

        const ctwaPayload: Record<string, unknown> = {
          event_name: "Purchase",
          event_time: eventTime,
          // Mismo event_id: Meta deduplica por dataset; reintentos no duplican en 1590.
          event_id: ordenId,
          action_source: "business_messaging",
          messaging_channel: "whatsapp",
          user_data: userDataCtwa,
          custom_data: {
            currency: metaEnv.currency,
            value: toNumber(row.valor_total),
          },
        };

        ctwaResult = await postMetaPurchase(
          metaEnv,
          metaEnv.waDatasetId,
          ctwaPayload,
        );
      }
    }

    // 3) GA4: solo transferencias web de Argentina (ver sendGa4Purchase).
    const esInternacional = Boolean(
      row.notas_web && typeof row.notas_web === "object" &&
        (row.notas_web as Record<string, unknown>).international,
    );
    const ga4Result: Ga4Result | null =
      esWeb && row.metodo_pago === "Transferencia" && !esInternacional
        ? await sendGa4Purchase(metaEnv, {
          ordenId,
          value: toNumber(row.valor_total),
          notasWeb: row.notas_web,
          carrito: row.carrito_json,
          isTestRun,
        })
        : null;

    // success = offline OK (es lo que alimenta las campañas actuales).
    const success = offlineResult.ok;
    const offlineJson =
      typeof offlineResult.json === "object" && offlineResult.json !== null
        ? offlineResult.json as Record<string, unknown>
        : { raw: offlineResult.json };

    const metaResponseWithDebug = {
      ...offlineJson,
      _debug: {
        pixel_id: metaEnv.pixelId,
        web_pixel_id: metaEnv.webPixelId || null,
        web_fallback: webFallback,
        // Qué datos de la persona viajaron (sin valores): para ver la cobertura de fbc.
        user_data_keys: Object.keys(
          (offlinePayload.user_data ?? {}) as Record<string, unknown>,
        ),
        wa_dataset_id: metaEnv.waDatasetId || null,
        destination_id: offlineResult.destinationId,
        offline: {
          ok: offlineResult.ok,
          status: offlineResult.status,
          destination_id: offlineResult.destinationId,
          action_source: offlineActionSource,
        },
        ctwa: ctwaResult
          ? {
            ok: ctwaResult.ok,
            status: ctwaResult.status,
            destination_id: ctwaResult.destinationId,
            action_source: "business_messaging",
            response: ctwaResult.json,
          }
          : hasCtwa
          ? { ok: false, skipped: true, reason: "missing_wa_dataset_id" }
          : null,
        test_event_code: metaEnv.testEventCode || null,
        ga4: ga4Result,
        muestra_web: muestraWeb,
        action_source: offlineActionSource,
        wa_attribution: {
          status: attrLookup.status,
          error: attrLookup.error ?? null,
          wa_id_tried: attrLookup.wa_id_tried ?? null,
          referral_id: referral?.id ?? null,
          wa_id_matched: referral?.wa_id ?? null,
          ctwa_clid: referral?.ctwa_clid ?? null,
          source_url: referral?.source_url ?? null,
          source_id: referral?.source_id ?? null,
          source_type: referral?.source_type ?? null,
          phone_number_id: referral?.phone_number_id ?? null,
          waba_id: referral?.waba_id ?? null,
          message_timestamp: referral?.message_timestamp ?? referral?.created_at ?? null,
          // v31: último anuncio por el que escribió, tenga o no ctwa_clid.
          // Es el que usa el recuento de ventas (reportes/sql/atribucion_ventas.sql).
          ultimo_anuncio: attrLookup.latest
            ? {
              source_id: attrLookup.latest.source_id ?? null,
              message_timestamp: attrLookup.latest.message_timestamp ??
                attrLookup.latest.created_at ?? null,
              con_clid: Boolean(attrLookup.latest.ctwa_clid),
              wa_id: attrLookup.latest.wa_id ?? null,
            }
            : null,
        },
      },
    };

    if (!isTestRun) await supabase.from("meta_conversion_log").insert({
      orden_id: ordenId,
      event_id: ordenId,
      event_time: eventTime,
      event_name: "Purchase",
      valor_total: toNumber(row.valor_total),
      currency: metaEnv.currency,
      success,
      meta_response: metaResponseWithDebug,
    });

    return new Response(
      JSON.stringify({
        success,
        test_run: isTestRun,
        orden_id: ordenId,
        event_time: eventTime,
        purchase_at: purchaseAt,
        meta_status: offlineResult.status,
        offline_ok: offlineResult.ok,
        ctwa_ok: ctwaResult?.ok ?? null,
        ga4: ga4Result,
        wa_attribution_status: attrLookup.status,
        meta_response: metaResponseWithDebug,
      }),
      {
        status: success ? 200 : 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("meta-conversion error", message);

    return new Response(JSON.stringify({ success: false, error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
