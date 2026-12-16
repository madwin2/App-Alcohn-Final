import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const BOT_WEBHOOK_URL =
  Deno.env.get("BOT_WEBHOOK_URL") || "http://188.245.218.22:3000/webhook/pedido";
const WEBHOOK_TOKEN = (Deno.env.get("WEBHOOK_TOKEN") ?? "").trim();
const BOT_WEBHOOK_TIMEOUT = Number(Deno.env.get("BOT_WEBHOOK_TIMEOUT_MS")) ||
  120000; // WhatsApp puede tardar al subir media

/** Defaults alineados con `messages.json` del bot (Correo Argentino). */
// Respaldo si no se puede leer `costos_de_envio` (Correo Argentino).
const DEFAULT_COSTO_ENVIO_SUCURSAL = 7000;
const DEFAULT_COSTO_ENVIO_DOMICILIO = 9000;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const toNumber = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const parseBoolean = (value: unknown): boolean => {
  if (value === true) return true;
  if (typeof value === "string") {
    const v = value.trim().toLowerCase();
    return v === "true" || v === "1" || v === "si" || v === "sí";
  }
  return false;
};

const formatMeasure = (ancho: unknown, largo: unknown): string => {
  const a =
    ancho !== null && ancho !== undefined && ancho !== "" ? Number(ancho) : null;
  const l =
    largo !== null && largo !== undefined && largo !== "" ? Number(largo) : null;

  if (a && l) return `${a}x${l} cm`;
  if (a) return `${a} cm (ancho)`;
  if (l) return `${l} cm (largo)`;
  return "Medida no especificada";
};

const getItemTypeLabel = (itemType: unknown): string => {
  const t = String(itemType || "").toUpperCase();

  const labels: Record<string, string> = {
    SELLO: "Sello",
    ABECEDARIO: "ABC",
    SOLDADOR: "Soldador",
    MANGO_GOLPE: "Mango de golpe",
    BASE_REMACHADORA: "Base de remachadora",
  };

  return labels[t] || "Item";
};

const resolveItemDisplayName = (diseno: unknown, itemType: unknown): string => {
  const d = typeof diseno === "string" ? diseno.trim() : "";
  if (d.length > 0) return d;
  return getItemTypeLabel(itemType);
};

const toCount = (value: unknown): number => {
  const n = Math.floor(toNumber(value));
  return n > 0 ? n : 0;
};

/** Misma lectura que resolveAbecedarioSets / resolveAbecedarioNumeros en la app. */
const buildAbecedarioDetalle = (config: unknown) => {
  const c = (config && typeof config === "object" ? config : {}) as Record<
    string,
    unknown
  >;
  const hasCounts =
    c.abecedarioMayusculas != null || c.abecedarioMinusculas != null;
  const caseRaw = String(c.abecedarioCase || "").toUpperCase();
  const mayusculas = hasCounts
    ? toCount(c.abecedarioMayusculas)
    : caseRaw === "MAYUSCULA" || caseRaw === "AMBAS"
    ? 1
    : 0;
  const minusculas = hasCounts
    ? toCount(c.abecedarioMinusculas)
    : caseRaw === "MINUSCULA" || caseRaw === "AMBAS"
    ? 1
    : 0;
  const numeros = toCount(c.abecedarioNumeros);
  const tipografia = typeof c.abecedarioTipografia === "string"
    ? c.abecedarioTipografia.trim() || null
    : null;
  const alturaMm = toNumber(c.abecedarioAlturaMm) || null;
  const letrasExtra = typeof c.abecedarioExtraLetters === "string"
    ? c.abecedarioExtraLetters.trim() || null
    : null;
  return {
    mayusculas,
    minusculas,
    numeros,
    incluye_numeros: numeros > 0,
    tipografia,
    altura_mm: alturaMm,
    letras_extra: letrasExtra,
  };
};

/** "ABC", "ABC + set de números", "ABC + 2 sets de números" o solo "Set de números". */
const abecedarioDisplayName = (
  detalle: ReturnType<typeof buildAbecedarioDetalle>,
): string => {
  const { numeros, mayusculas, minusculas } = detalle;
  if (numeros === 0) return getItemTypeLabel("ABECEDARIO");
  const sets = numeros === 1 ? "set de números" : `${numeros} sets de números`;
  if (mayusculas === 0 && minusculas === 0) {
    return sets.charAt(0).toUpperCase() + sets.slice(1);
  }
  return `${getItemTypeLabel("ABECEDARIO")} + ${sets}`;
};

const esEmpresaAndreani = (
  empresaRaw: unknown,
  datos?: Record<string, unknown> | null,
): boolean => {
  if (datos && parseBoolean((datos as { es_andreani?: unknown }).es_andreani)) {
    return true;
  }
  const fromOrden =
    empresaRaw === null || empresaRaw === undefined
      ? ""
      : String(empresaRaw).trim().toLowerCase();
  if (fromOrden.includes("andreani")) return true;
  const fromDatos = datos?.empresa_envio;
  if (
    fromDatos !== null &&
    fromDatos !== undefined &&
    String(fromDatos).toLowerCase().includes("andreani")
  ) {
    return true;
  }
  return false;
};

const esEmpresaRetiro = (empresaRaw: unknown): boolean => {
  const t =
    empresaRaw === null || empresaRaw === undefined
      ? ""
      : String(empresaRaw).trim().toLowerCase();
  return t === "retiro" || t === "retiro en persona";
};

/**
 * Empresas cuyo envío NO nos paga el cliente a nosotros: Vía Cargo (paga al
 * retirar) y DHL (exterior, se cotiza aparte). Cobramos solo el restante del
 * producto; nunca las opciones sucursal/domicilio de Correo Argentino.
 */
const esEmpresaEnvioPagaAparte = (empresaRaw: unknown): boolean => {
  const t =
    empresaRaw === null || empresaRaw === undefined
      ? ""
      : String(empresaRaw).trim().toLowerCase().replace(/[\s.]+/g, "");
  return t.includes("viacargo") || t.includes("dhl");
};

/** Costo activo de Correo Argentino en `costos_de_envio` (misma fuente que get_shipping_cost). */
const leerCostoCorreo = async (
  // deno-lint-ignore no-explicit-any
  supabase: any,
  servicio: "Sucursal" | "Domicilio",
): Promise<number | null> => {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from("costos_de_envio")
      .select("costo")
      .eq("empresa", "Correo Argentino")
      .eq("servicio", servicio)
      .eq("activo", true)
      .order("activo_desde", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data) return null;
    const n = toNumber((data as { costo?: unknown }).costo);
    return n > 0 ? n : null;
  } catch (_err) {
    return null;
  }
};

const tieneEmpresaEnvioAsignada = (empresaRaw: unknown): boolean => {
  if (empresaRaw === null || empresaRaw === undefined) return false;
  const t = String(empresaRaw).trim();
  if (!t) return false;
  return !esEmpresaRetiro(empresaRaw);
};

/** Valor de `ordenes.tipo_envio` + etiqueta para mensajes (pedido_enviado, etc.). */
const buildTipoEnvioCampos = (tipoEnvioRaw: unknown) => {
  const tipo =
    tipoEnvioRaw === null || tipoEnvioRaw === undefined
      ? null
      : String(tipoEnvioRaw).trim() || null;

  const tl = tipo ? tipo.toLowerCase() : "";

  let tipo_envio_etiqueta = "Tipo de envío no indicado";
  let es_envio_domicilio = false;
  let es_envio_sucursal = false;
  let es_retiro_taller = false;

  if (tl === "domicilio") {
    tipo_envio_etiqueta = "Envío a domicilio";
    es_envio_domicilio = true;
  } else if (tl === "sucursal") {
    tipo_envio_etiqueta = "Envío a sucursal del correo";
    es_envio_sucursal = true;
  } else if (tl === "retiro") {
    tipo_envio_etiqueta = "Retiro en el taller";
    es_retiro_taller = true;
  } else if (tipo) {
    tipo_envio_etiqueta = `Envío: ${tipo}`;
  }

  return {
    tipo_envio: tipo,
    tipo_envio_etiqueta,
    es_envio_domicilio,
    es_envio_sucursal,
    es_retiro_taller,
  };
};

/** Foto presente (misma lógica que el trigger en SQL: NOT NULL y != ''). */
const tieneFotoSello = (row: { foto_sello?: unknown }): boolean => {
  const f = row?.foto_sello;
  if (f === null || f === undefined) return false;
  return String(f).trim() !== "";
};

/** Misma lista que `trigger_accesorio_listo` (BR-WA-009): no usan foto_sello en la app. */
const ACCESORIO_ITEM_TYPES = new Set([
  "SOLDADOR",
  "MANGO_GOLPE",
  "BASE_REMACHADORA",
]);

const itemRequiereFotoCliente = (row: { item_type?: unknown }): boolean => {
  const raw = row?.item_type;
  const t = raw === null || raw === undefined || raw === ""
    ? "SELLO"
    : String(raw).toUpperCase();
  return !ACCESORIO_ITEM_TYPES.has(t);
};

/** Todos los ítems (sello, ABC, soldador, mango, base…) en Hecho. */
const todosItemsHecho = (
  rows: { estado_fabricacion?: unknown }[],
): boolean => {
  if (!rows.length) return false;
  return rows.every(
    (s) => String(s?.estado_fabricacion || "").trim() === "Hecho",
  );
};

/** Estados de envío en los que el cliente ya pagó el envío (hay etiqueta o se despachó). */
const ESTADOS_ENVIO_RESUELTO = new Set([
  "Etiqueta Lista",
  "Despachado",
  "Seguimiento Enviado",
]);

/** El envío de la orden ya está resuelto: no corresponde mandar otro link (BR-AND-010). */
const envioAndreaniYaResuelto = (
  orden: { seguimiento?: unknown; estado_envio?: unknown } | null | undefined,
): boolean => {
  const seguimiento = String(orden?.seguimiento ?? "").trim();
  if (seguimiento) return true;
  return ESTADOS_ENVIO_RESUELTO.has(String(orden?.estado_envio ?? "").trim());
};

/** Asigna link Andreani del pool y lo pone en datos.link_andreani. */
const asignarLinkAndreaniSiFalta = async (args: {
  // deno-lint-ignore no-explicit-any
  supabase: any;
  numeroPedido: string;
  // deno-lint-ignore no-explicit-any
  datos: Record<string, any>;
  motivo: string;
}): Promise<void> => {
  const linkYaEnPayload =
    typeof args.datos.link_andreani === "string"
      ? args.datos.link_andreani.trim()
      : "";
  if (linkYaEnPayload) return;

  try {
    const { data: assignedUrl, error: assignErr } = await args.supabase.rpc(
      "asignar_link_andreani",
      { p_orden_id: args.numeroPedido },
    );

    if (assignErr) {
      console.error(
        `Error asignando link Andreani (${args.motivo})`,
        assignErr,
      );
      return;
    }
    if (typeof assignedUrl === "string" && assignedUrl.trim()) {
      const url = assignedUrl.trim();
      args.datos.link_andreani = url;
      console.log(`link_andreani asignado del pool (${args.motivo})`, {
        numero_pedido: args.numeroPedido,
        link_len: url.length,
      });
      return;
    }
    console.warn(`${args.motivo} Andreani: pool vacío, sin link fresco`, {
      numero_pedido: args.numeroPedido,
    });
  } catch (linkAssignErr) {
    console.error(
      `Excepción asignando link Andreani (${args.motivo})`,
      linkAssignErr,
    );
  }
};

/** URL pública de Storage (misma lógica que trigger_foto_sello_subida en SQL). */
const resolveFotoSelloUrl = (fotoSello: unknown): string | null => {
  const f = typeof fotoSello === "string" ? fotoSello.trim() : "";
  if (!f) return null;
  const base = (Deno.env.get("SUPABASE_URL") ||
    "https://dgbyrejfcqearevvzdmf.supabase.co").replace(/\/$/, "");
  if (f.startsWith("http")) return encodeURI(f);

  const normalized = f.replace(/^\/+/, "");
  if (normalized.startsWith("storage/v1/")) {
    return encodeURI(`${base}/${normalized}`);
  }

  const storageIndex = f.indexOf("/storage/");
  if (storageIndex >= 0) {
    return encodeURI(`${base}/${f.slice(storageIndex + 1)}`);
  }

  return encodeURI(`${base}/storage/v1/object/public/foto/${normalized}`);
};

const countSellosTipoSello = (
  rows: Array<{ item_type?: unknown; es_regalo?: unknown }>,
): number => {
  return rows.filter((s) => {
    // Ítems regalo no cuentan para la regla de envío gratis (≥3 sellos)
    if (s?.es_regalo === true || s?.es_regalo === "true" || s?.es_regalo === 1) {
      return false;
    }
    const raw = s?.item_type;
    const t = raw === null || raw === undefined || raw === ""
      ? "SELLO"
      : String(raw).toUpperCase();
    return t === "SELLO";
  }).length;
};

Deno.serve(async (req: Request) => {
  console.log("webhook-bot invoked", { method: req.method, url: req.url });

  // CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  // Solo permitir POST
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  if (!WEBHOOK_TOKEN) {
    console.error("WEBHOOK_TOKEN no configurado (secret en Supabase).");
    return new Response(
      JSON.stringify({
        error: "WEBHOOK_TOKEN no configurado en Edge Function secrets",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }

  try {
    // Obtener body
    const body = await req.json();
    console.log("incoming body", body);

    /** Mockups generados en la app: el bot debe enviar imágenes a `numero_telefono` (WhatsApp).
     * datos: { solicitud_mockup_id, mockup_cuero_url?, mockup_madera_url?, nombre_muestra?, medidas_cotizacion? } */
    const tipoAct = String(body.tipo_actualizacion || "");
    if (tipoAct === "mockups_listos") {
      const med = body?.datos?.medidas_cotizacion;
      const nMed = Array.isArray(med) ? med.length : 0;
      console.log("mockups_listos → reenvío al bot (mockups al cliente)", {
        solicitud_mockup_id: body?.datos?.solicitud_mockup_id,
        mockup_cuero_url: Boolean(body?.datos?.mockup_cuero_url),
        mockup_madera_url: Boolean(body?.datos?.mockup_madera_url),
        medidas_cotizacion: nMed,
      });
    }

    // Validar campos mínimos
    if (!body.numero_telefono || !body.tipo_actualizacion || !body.nombre) {
      console.warn("Datos incompletos en request", {
        has_numero_telefono: Boolean(body.numero_telefono),
        has_tipo_actualizacion: Boolean(body.tipo_actualizacion),
        has_nombre: Boolean(body.nombre),
      });

      return new Response(JSON.stringify({ error: "Datos incompletos" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Cliente Supabase
    const supabaseUrl =
      Deno.env.get("SUPABASE_URL") || "https://dgbyrejfcqearevvzdmf.supabase.co";
    const supabaseKey =
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ||
      Deno.env.get("SUPABASE_ANON_KEY") ||
      "";
    const supabase = supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

    if (!supabase) {
      console.error("No se pudo inicializar Supabase client (sin key).");
    }

    // Enriquecer payload si llega numero_pedido
    const numeroPedido = body?.datos?.numero_pedido as string | undefined;

    if (supabase && numeroPedido) {
      console.log("Enriqueciendo payload para numero_pedido", numeroPedido);

      // Traer orden + cliente (incluye teléfono, tipo de envío)
      const { data: orden, error: ordenError } = await supabase
        .from("ordenes")
        .select(`
          id,
          valor_total,
          senia_total,
          restante,
          cliente_id,
          tipo_envio,
          empresa_envio,
          tipo_pedido,
          origen,
          envio_pagado,
          direccion_id,
          notas_web,
          seguimiento,
          estado_envio,
          clientes (
            nombre,
            apellido,
            telefono
          )
        `)
        .eq("id", numeroPedido)
        .single();

      if (ordenError) {
        console.error("Error obteniendo orden", ordenError);
      }

      if (!ordenError && orden) {
        // Traer items: foto_sello (último con foto) + estado_fabricacion (link Andreani = todos Hecho)
        const { data: sellos, error: sellosError } = await supabase
          .from("sellos")
          .select(
            "id, diseno, tipo, item_type, item_config, valor, senia, ancho_real, largo_real, foto_sello, es_regalo, estado_fabricacion",
          )
          .eq("orden_id", numeroPedido);

        if (sellosError) {
          console.error("Error obteniendo sellos", sellosError);
        }

        const rawSellos = sellosError || !sellos ? [] : sellos;

        const itemsConFotoEnApp = rawSellos.filter((s: { item_type?: unknown }) =>
          itemRequiereFotoCliente(s)
        );

        const todosLosItemsTienenFoto =
          itemsConFotoEnApp.length > 0 &&
          itemsConFotoEnApp.every((s: { foto_sello?: unknown }) =>
            tieneFotoSello(s),
          );

        const itemsSinFoto = itemsConFotoEnApp.filter((s: { foto_sello?: unknown }) =>
          !tieneFotoSello(s),
        ).length;

        const clienteNombreSolo =
          (orden as any)?.clientes?.nombre ||
          (body?.nombre ? String(body.nombre).split(" ")[0] : null);

        const clienteTelefono =
          (orden as any)?.clientes?.telefono || body.numero_telefono || null;

        const items = rawSellos.map((s: any) => {
          const anchoCm =
            s.ancho_real !== null &&
            s.ancho_real !== undefined &&
            s.ancho_real !== ""
              ? Number(s.ancho_real)
              : null;

          const largoCm =
            s.largo_real !== null &&
            s.largo_real !== undefined &&
            s.largo_real !== ""
              ? Number(s.largo_real)
              : null;

          const esRegalo = s.es_regalo === true;
          const valorItem = esRegalo ? 0 : toNumber(s.valor);
          const seniaItem = esRegalo ? 0 : toNumber(s.senia);
          const esAbecedario =
            String(s.item_type || "").toUpperCase() === "ABECEDARIO";
          const abecedario = esAbecedario
            ? buildAbecedarioDetalle(s.item_config)
            : null;
          const disenoGuardado =
            typeof s.diseno === "string" ? s.diseno.trim() : "";
          const nombreItem = abecedario && !disenoGuardado
            ? abecedarioDisplayName(abecedario)
            : resolveItemDisplayName(s.diseno, s.item_type);

          return {
            item_id: s.id,
            item_type: s.item_type || "SELLO",
            diseno: nombreItem,
            ...(abecedario ? { abecedario } : {}),
            tipo: s.tipo || null,
            ancho_cm: anchoCm,
            largo_cm: largoCm,
            medida: formatMeasure(anchoCm, largoCm),
            valor_item: valorItem,
            senia_item: seniaItem,
            saldo_item: Math.max(0, valorItem - seniaItem),
            es_regalo: esRegalo,
            ...(esRegalo ? { etiqueta: "Regalo – sin cargo" } : {}),
          };
        });

        // Propagar tipo_pedido al payload del bot
        body.datos = body.datos || {};
        body.datos.tipo_pedido = (orden as any).tipo_pedido || "Venta";

        const valorTotalOrden = toNumber((orden as any).valor_total);
        const seniaTotalOrden = toNumber((orden as any).senia_total);
        const saldoSoloProductos = Math.max(0, valorTotalOrden - seniaTotalOrden);

        const saldoPorItems = rawSellos.reduce(
          (acc: number, s: { valor?: unknown; senia?: unknown }) =>
            acc + Math.max(0, toNumber(s.valor) - toNumber(s.senia)),
          0,
        );

        let saldoProductosParaEnvio = saldoPorItems > 0
          ? saldoPorItems
          : saldoSoloProductos;

        // `ordenes.restante` ya incluye envío (ver triggers update_orden_totals)
        const restanteOrdenRaw = (orden as any).restante;
        const saldoTotalOrdenPreferido =
          restanteOrdenRaw !== null &&
            restanteOrdenRaw !== undefined &&
            restanteOrdenRaw !== ""
            ? Math.max(0, toNumber(restanteOrdenRaw))
            : saldoSoloProductos;

        // Pedido web pagado con link (Openpay): el envío ya se cobró en la web
        // (`ordenes.envio_pagado`, ver migration_envio_pagado_web.sql) y los
        // datos de envío se cargaron en el checkout. Si además no queda saldo,
        // está TODO pago: nada de montos ni de pedir datos en los mensajes.
        const envioPagado = (orden as any).envio_pagado === true;
        const pedidoPagoCompleto = envioPagado && saldoTotalOrdenPreferido <= 0 &&
          saldoProductosParaEnvio <= 0;
        const tieneDatosEnvio = Boolean((orden as any).direccion_id);
        const envioCobradoWeb = Math.max(
          0,
          toNumber(((orden as any).notas_web as Record<string, unknown> | null)?.envio_costo),
        );

        // Identificar item actual (si llega desde la automatización)
        const currentItemId =
          body?.datos?.item_id ||
          body?.datos?.sello_id ||
          body?.item_id ||
          body?.sello_id ||
          null;

        const itemActual = currentItemId
          ? items.find((it: any) => String(it.item_id) === String(currentItemId)) || null
          : null;

        const tipoEnvioOrden = (orden as any)?.tipo_envio;
        const empresaEnvioOrden = (orden as any)?.empresa_envio;
        const camposTipoEnvio = buildTipoEnvioCampos(tipoEnvioOrden);

        const selloActualDb = currentItemId
          ? rawSellos.find((s: { id?: unknown }) =>
            String(s.id) === String(currentItemId)
          ) || null
          : null;

        const imagenUrlExistente =
          typeof body.datos?.imagen_url === "string"
            ? body.datos.imagen_url.trim()
            : "";
        const imagenUrlDesdeDb = selloActualDb
          ? resolveFotoSelloUrl(selloActualDb.foto_sello)
          : null;

        body.datos = {
          ...(body.datos || {}),
          numero_pedido: numeroPedido,
          cliente_nombre: clienteNombreSolo,
          cliente_telefono: clienteTelefono,
          items,
          valor_total: valorTotalOrden,
          senia_total: seniaTotalOrden,
          saldo_total: saldoSoloProductos,
          item_actual: itemActual, // útil para plantillas del bot
          sellos_sin_foto_restantes: itemsSinFoto,
          envio_pagado: envioPagado,
          pedido_pago_completo: pedidoPagoCompleto,
          tiene_datos_envio: tieneDatosEnvio,
          origen_pedido: (orden as any).origen || null,
          ...(envioPagado
            ? {
              // Lo que pagó en la web: productos + envío.
              costo_envio_pagado: envioCobradoWeb,
              total_pagado: seniaTotalOrden + envioCobradoWeb,
            }
            : {}),
          ...camposTipoEnvio,
          ...(empresaEnvioOrden !== null &&
              empresaEnvioOrden !== undefined &&
              String(empresaEnvioOrden).trim() !== ""
            ? { empresa_envio: String(empresaEnvioOrden).trim() }
            : {}),
          ...(imagenUrlExistente
            ? {}
            : imagenUrlDesdeDb
            ? { imagen_url: imagenUrlDesdeDb }
            : {}),
        };

        const tipoActualizacion = String(body.tipo_actualizacion || "").toLowerCase();
        const esPedidoCompletado =
          tipoActualizacion.includes("completado") ||
          tipoActualizacion.includes("finalizado");

        const esPedidoListo = tipoActualizacion.includes("pedido_listo");
        const esAccesorioListo = tipoActualizacion.includes("accesorio_listo");
        const esPedidoActualizado = tipoActualizacion.includes("pedido_actualizado");
        const esSelloRehacer = tipoActualizacion.includes("rehacer");
        const ordenTodosHecho = todosItemsHecho(rawSellos);
        body.datos.todos_items_hecho = ordenTodosHecho;

        // Pedido terminado = sellos/ABC con foto y accesorios Hecho. Si falta algo,
        // nunca se cobra: es_ultimo_sello=false → el bot manda “en proceso”.
        const accesorios = rawSellos.filter((s: { item_type?: unknown }) =>
          !itemRequiereFotoCliente(s)
        );
        const accesoriosHecho = accesorios.length === 0 || todosItemsHecho(accesorios);
        const pedidoTerminado = todosLosItemsTienenFoto && accesoriosHecho;

        // Accesorio que cierra el pedido → plantilla de cobro (no la de “falta el resto”).
        const esAccesorioCierraPedido = esAccesorioListo && ordenTodosHecho && pedidoTerminado;
        if (esAccesorioCierraPedido) {
          body.tipo_actualizacion = "accesorio_pedido_completo";
          body.datos.es_ultimo_sello = true;
          console.log("accesorio_listo → accesorio_pedido_completo (todos Hecho)", {
            numero_pedido: numeroPedido,
          });
        }

        if (esPedidoActualizado) {
          body.datos.es_actualizacion = true;
        }

        if (esSelloRehacer) {
          const idsRaw = Array.isArray(body.datos.sello_ids)
            ? body.datos.sello_ids
            : currentItemId
            ? [currentItemId]
            : [];
          const ids = idsRaw.map((id: unknown) => String(id));
          body.datos.items_rehacer = ids.length
            ? items.filter((it: { item_id?: unknown }) =>
              ids.includes(String(it.item_id)),
            )
            : [];
        }

        const esUltimoSelloPayload = parseBoolean(body?.datos?.es_ultimo_sello);
        // En pedido_listo manda la DB, no el payload.
        const esUltimoSello = esPedidoListo ? pedidoTerminado : esUltimoSelloPayload;

        if (esPedidoListo && esUltimoSelloPayload !== pedidoTerminado) {
          console.log("pedido_listo: es_ultimo_sello corregido por DB", {
            numero_pedido: numeroPedido,
            payload: esUltimoSelloPayload,
            pedido_terminado: pedidoTerminado,
            accesorios_hecho: accesoriosHecho,
          });
        }

        const sellosParaReglaEnvio = countSellosTipoSello(rawSellos);
        const envioGratisPorCantidad = sellosParaReglaEnvio >= 3;

        // Correo Argentino: primero la tabla `costos_de_envio` (la que usa la
        // app para el restante), después env, después el respaldo fijo.
        const costoEnvioSucursal = envioGratisPorCantidad
          ? 0
          : (await leerCostoCorreo(supabase, "Sucursal")) ||
            toNumber(Deno.env.get("COSTO_ENVIO_SUCURSAL")) ||
            DEFAULT_COSTO_ENVIO_SUCURSAL;
        const costoEnvioDomicilio = envioGratisPorCantidad
          ? 0
          : (await leerCostoCorreo(supabase, "Domicilio")) ||
            toNumber(Deno.env.get("COSTO_ENVIO_DOMICILIO")) ||
            DEFAULT_COSTO_ENVIO_DOMICILIO;

        const restanteOpcionSucursal = Math.max(
          0,
          saldoProductosParaEnvio + costoEnvioSucursal,
        );
        const restanteOpcionDomicilio = Math.max(
          0,
          saldoProductosParaEnvio + costoEnvioDomicilio,
        );

        // --- Mensajes según si quedan sellos sin foto (solo webhook pedido_listo) ---
        if (esPedidoListo) {
          delete body.datos.texto_sellos_pendientes;
          delete body.datos.restante_opcion_sucursal;
          delete body.datos.restante_opcion_domicilio;
          delete body.datos.envio_gratis;
          delete body.datos.costo_envio_sucursal;
          delete body.datos.costo_envio_domicilio;

          const sellosConFotoEnApp = itemsConFotoEnApp.filter((s: { foto_sello?: unknown }) =>
            tieneFotoSello(s),
          ).length;
          body.datos.total_sellos = itemsConFotoEnApp.length;
          body.datos.sellos_con_foto = sellosConFotoEnApp;

          if (!esUltimoSello && itemsConFotoEnApp.length > 0) {
            const otros = itemsSinFoto;
            body.datos.texto_sellos_pendientes =
              otros > 0
                ? "Estamos terminando el resto del pedido. Te avisamos cuando tengamos lista la próxima pieza."
                : "Estamos terminando el resto del pedido.";
          }
        }

        // Reglas de cobro (solo último sello / pedido completado):
        // - Andreani: restante del producto (el envío se paga en el link).
        // - Sin empresa: restante del producto, sin montos de envío (preguntar Andreani vs Correo).
        // - Retiro / Vía Cargo / DHL: restante del producto, sin montos de envío.
        // - Correo Argentino: restante + opciones sucursal / domicilio.
        // - Si no es el último: no forzar cobro global.
        const esAndreani = esEmpresaAndreani(
          empresaEnvioOrden,
          body.datos as Record<string, unknown>,
        );
        const tieneEmpresaEnvio = tieneEmpresaEnvioAsignada(empresaEnvioOrden);
        const esRetiro = esEmpresaRetiro(empresaEnvioOrden);
        const envioPagaAparte = !esAndreani && esEmpresaEnvioPagaAparte(empresaEnvioOrden);
        body.datos.es_andreani = esAndreani;
        body.datos.envio_paga_aparte = envioPagaAparte;
        body.datos.tiene_envio_seleccionado = tieneEmpresaEnvio || esRetiro;
        body.datos.pedir_empresa_envio = !tieneEmpresaEnvio && !esRetiro && !esAndreani;

        if (esUltimoSello || esPedidoCompletado || esAccesorioCierraPedido) {
          body.datos.es_ultimo_sello = true;
          body.datos.valor_item = valorTotalOrden;
          body.datos.senia_item = seniaTotalOrden;

          if (pedidoPagoCompleto) {
            // Todo pago (sello + envío) y con datos de envío: solo avisar que
            // está listo y que lo despachamos. Sin montos ni link de Andreani.
            body.datos.tipo_mensaje_restante = "todo_pago";
            body.datos.pedir_empresa_envio = false;
            body.datos.restante_a_pagar = 0;
            body.datos.restante_sello = 0;
            body.datos.saldo_item = 0;
            body.datos.saldo_total = 0;
            delete body.datos.restante_opcion_sucursal;
            delete body.datos.restante_opcion_domicilio;
            delete body.datos.envio_gratis;
            delete body.datos.costo_envio_sucursal;
            delete body.datos.costo_envio_domicilio;
            delete body.datos.costo_envio;
            delete body.datos.link_andreani;
          } else if (esAndreani) {
            const restanteProducto = saldoProductosParaEnvio;
            body.datos.tipo_mensaje_restante = "restante_producto";
            body.datos.restante_a_pagar = restanteProducto;
            body.datos.restante_sello = restanteProducto;
            body.datos.saldo_item = restanteProducto;
            body.datos.saldo_total = restanteProducto;
            body.datos.pedir_empresa_envio = false;

            // Link Andreani: solo si TODOS los ítems están Hecho (sello, soldador, etc.).
            // Va en el mismo payload; el bot lo manda después del cobro con la plantilla link_andreani.
            // Envío ya resuelto (el cliente pagó el link y hay seguimiento o etiqueta):
            // no mandar otro link, aunque se haya sumado un ítem después (BR-AND-010).
            const envioYaResuelto = envioAndreaniYaResuelto(orden);
            if (envioYaResuelto) {
              delete body.datos.link_andreani;
            }
            if (envioYaResuelto && (esPedidoListo || esAccesorioCierraPedido)) {
              console.log("Andreani: sin link nuevo, el envío ya tiene seguimiento/etiqueta", {
                numero_pedido: numeroPedido,
                estado_envio: (orden as any)?.estado_envio ?? null,
              });
            } else if ((esPedidoListo || esAccesorioCierraPedido) && ordenTodosHecho) {
              await asignarLinkAndreaniSiFalta({
                supabase,
                numeroPedido,
                datos: body.datos,
                motivo: esAccesorioCierraPedido ? "accesorio_pedido_completo" : "pedido_listo",
              });
            } else if (esPedidoListo && !ordenTodosHecho) {
              console.log(
                "pedido_listo Andreani: sin link, faltan ítems Hecho",
                { numero_pedido: numeroPedido },
              );
            }
          } else if (!tieneEmpresaEnvio && !esRetiro) {
            // Sin empresa: restante del producto y preguntar Andreani vs Correo.
            // No mandar montos de envío: Andreani se paga en su página, Correo acá.
            const restanteProducto = saldoProductosParaEnvio;
            body.datos.tipo_mensaje_restante = "restante_sin_empresa";
            body.datos.pedir_empresa_envio = true;
            body.datos.tiene_envio_seleccionado = false;
            body.datos.restante_a_pagar = restanteProducto;
            body.datos.restante_sello = restanteProducto;
            body.datos.saldo_item = restanteProducto;
            body.datos.saldo_total = restanteProducto;
            delete body.datos.restante_opcion_sucursal;
            delete body.datos.restante_opcion_domicilio;
            delete body.datos.envio_gratis;
            delete body.datos.costo_envio_sucursal;
            delete body.datos.costo_envio_domicilio;
            delete body.datos.costo_envio;
          } else if (esRetiro || envioPagaAparte) {
            // Retiro: no hay envío. Vía Cargo / DHL: el envío no nos lo pagan a
            // nosotros. En los tres, solo el restante del producto y sin montos
            // de Correo (antes Vía Cargo caía en "Correo / otros" y recibía la
            // plantilla pedido_listo_opciones, que dice "envío Correo Argentino").
            const restanteProducto = saldoProductosParaEnvio;
            delete body.datos.costo_envio;
            body.datos.tipo_mensaje_restante = "restante_producto";
            body.datos.pedir_empresa_envio = false;
            body.datos.restante_a_pagar = restanteProducto;
            body.datos.restante_sello = restanteProducto;
            body.datos.saldo_item = restanteProducto;
            body.datos.saldo_total = restanteProducto;
            delete body.datos.restante_opcion_sucursal;
            delete body.datos.restante_opcion_domicilio;
            delete body.datos.envio_gratis;
            delete body.datos.costo_envio_sucursal;
            delete body.datos.costo_envio_domicilio;
          } else {
            body.datos.tipo_mensaje_restante = "total_orden";
            body.datos.pedir_empresa_envio = false;
            body.datos.restante_a_pagar = saldoTotalOrdenPreferido;
            body.datos.restante_sello = saldoTotalOrdenPreferido;
            body.datos.saldo_item = saldoTotalOrdenPreferido;

            if (esPedidoListo || esPedidoCompletado || esAccesorioCierraPedido) {
              body.datos.restante_opcion_sucursal = restanteOpcionSucursal;
              body.datos.restante_opcion_domicilio = restanteOpcionDomicilio;
              body.datos.envio_gratis = envioGratisPorCantidad;
              body.datos.costo_envio_sucursal = costoEnvioSucursal;
              body.datos.costo_envio_domicilio = costoEnvioDomicilio;
            }
          }
        } else {
          body.datos.es_ultimo_sello = false;
          delete body.datos.tipo_mensaje_restante;
          // Evitar arrastre accidental de valores globales de una ejecución previa
          delete body.datos.restante_a_pagar;
          delete body.datos.valor_item;
          delete body.datos.senia_item;
          delete body.datos.saldo_item;
          delete body.datos.restante_sello;
          delete body.datos.restante_opcion_sucursal;
          delete body.datos.restante_opcion_domicilio;
          delete body.datos.envio_gratis;
          delete body.datos.costo_envio_sucursal;
          delete body.datos.costo_envio_domicilio;
          delete body.datos.es_andreani;
          delete body.datos.pedir_empresa_envio;
        }
      }
    } else if (!numeroPedido) {
      console.log("Request sin datos.numero_pedido, se envía payload original.");
    }

    // Enviar webhook al bot con timeout
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), BOT_WEBHOOK_TIMEOUT);

    let botSuccess = false;
    let botResponse: any = null;

    try {
      console.log("payload to bot", body);

      const response = await fetch(BOT_WEBHOOK_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-webhook-token": WEBHOOK_TOKEN,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      // Evitar romper si el bot responde texto no-JSON
      const responseText = await response.text();
      try {
        botResponse = JSON.parse(responseText);
      } catch {
        botResponse = { raw: responseText };
      }

      botSuccess =
        response.ok &&
        (botResponse?.success === true || botResponse?.mensaje_id !== undefined);

      console.log("bot response", {
        status: response.status,
        ok: response.ok,
        botSuccess,
        botResponse,
      });

      // Si el bot respondió exitosamente y es envío de seguimiento, actualizar estado
      if (
        botSuccess &&
        body.datos?.numero_pedido &&
        body.tipo_actualizacion === "pedido_enviado"
      ) {
        try {
          if (supabase) {
            const { error: updateError } = await supabase
              .from("ordenes")
              .update({
                estado_envio: "Seguimiento Enviado",
                updated_at: new Date().toISOString(),
              })
              .eq("id", body.datos.numero_pedido)
              .eq("estado_envio", "Despachado"); // Solo si sigue en Despachado

            if (updateError) {
              console.error("Error al actualizar estado:", updateError);
            } else {
              console.log("Estado de envío actualizado a Seguimiento Enviado", {
                numero_pedido: body.datos.numero_pedido,
              });
            }
          }
        } catch (updateError) {
          console.error("Error al actualizar estado en Supabase:", updateError);
          // No romper el webhook por este fallo
        }
      }

      return new Response(
        JSON.stringify({
          success: botSuccess,
          status: response.status,
          bot_response: botResponse,
          payload_enviado: body, // Debug
        }),
        {
          status: botSuccess ? 200 : 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    } catch (fetchError: unknown) {
      clearTimeout(timeoutId);

      const errorMessage =
        fetchError instanceof Error ? fetchError.message : "Unknown error";

      console.error("Error al enviar al bot", {
        errorMessage,
        errorName: fetchError instanceof Error ? fetchError.name : "unknown",
      });

      return new Response(
        JSON.stringify({
          success: false,
          error: errorMessage,
          error_type:
            fetchError instanceof Error && fetchError.name === "AbortError"
              ? "timeout"
              : "connection_error",
        }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.error("Error general en Edge Function", error);

    return new Response(
      JSON.stringify({
        success: false,
        error: errorMessage,
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});
