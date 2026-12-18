import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Loader2, RefreshCw, TrendingUp } from 'lucide-react';
import { AppMain } from '@/components/layout/AppMain';
import { ComercialNav } from '@/components/comercial/ComercialNav';
import {
  Anillo,
  AvisoError,
  BarraApilada,
  Bloque,
  COLOR_ATENCION,
  COLOR_RESULTADO,
  Leyenda,
  MiniKpi,
  Sparkline,
  formatNum,
  formatPctCorto,
} from '@/components/comercial/dashboard/DashboardUi';
import { Segmentado, formatArsCorto } from '@/components/economia/controlGastosUi';
import { Button } from '@/components/ui/button';
import { diasHabilesDelMes, resumenHabiles } from '@/lib/gastos/diasHabiles';
import { fetchFeriados } from '@/lib/supabase/services/gastosAuto.service';
import {
  ATENCIONES,
  ATENCION_LABEL,
  FUENTE_LABEL,
  RESULTADOS,
  RESULTADO_LABEL,
  anunciosConIva,
  armarPauta,
  calcularGastosMes,
  cierreDelMes,
  diasEntre,
  fraccionFijosAHoy,
  nivelRetorno,
  parametrosRentabilidad,
  rentabilidadDe,
  rentabilidadSobreGastoConIva,
  ratio,
  resumirChats,
  serieDiaria,
  totalPauta,
  ventasDelMes,
  type CampanaResumen,
  type CierreMes,
  type GastosMes,
  type ParametrosRentabilidad,
  type ResumenChats,
  type ResumenGrupo,
  type VentasMes,
} from '@/lib/comercial/dashboard';
import { fetchComercialDashboardData, type ComercialDashboardRaw } from '@/lib/supabase/services/comercialDashboard.service';
import { fetchComercialDashboard } from '@/lib/supabase/services/comercialWeb.service';
import { getShippingCost } from '@/lib/supabase/services/orders.service';
import type { ComercialDashboardData } from '@/lib/comercial/types';
import type { ShippingCarrier, ShippingServiceDest } from '@/lib/types';
import { useOrders } from '@/lib/hooks/useOrders';
import { pedidoEnPesos } from '@/lib/internacional';
import {
  economiaEnvioImputadoArs,
  economiaPedidoListoParaImputarEnvio,
  orderHasShippingCarrierAndService,
  ordenEnvioAndreani,
} from '@/lib/economia/envioImputado';
import { ordenCuentaComoVenta } from '@/lib/pedidos/tipoPedido';
import { monthKeyLabelLong, toArgentinaDateKey, todayArgentinaDateKey } from '@/lib/utils/argentinaDate';
import { cn } from '@/lib/utils/cn';

// Vista de una pantalla (pedido del dueño 2026-12-03): todo a lo ancho, compacto, sin scroll en 1920×1080.

// ─── Período ──────────────────────────────────────────────────────────────

type Periodo = 'mes' | 'mes_anterior' | '7' | '30';

const sumarDias = (fecha: string, n: number) => {
  const [y, m, d] = fecha.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

function rangoDe(p: Periodo): { desde: string; hasta: string; mes: string } {
  const hoy = todayArgentinaDateKey();
  const mesActual = hoy.slice(0, 7);
  if (p === 'mes') return { desde: `${mesActual}-01`, hasta: hoy, mes: mesActual };
  if (p === 'mes_anterior') {
    const fin = sumarDias(`${mesActual}-01`, -1);
    return { desde: `${fin.slice(0, 7)}-01`, hasta: fin, mes: fin.slice(0, 7) };
  }
  return { desde: sumarDias(hoy, -(Number(p) - 1)), hasta: hoy, mes: mesActual };
}

const fechaCorta = (f: string) => `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}`;

/** Colores de la torta de gastos (validados: dark, adyacentes ΔE CVD ≥ 12,8). */
const COLOR_GASTO: Record<string, string> = {
  fijos: '#338ced',
  ventas: '#00a888',
  publicidad: '#e76624',
  automatizaciones: '#9887ef',
  otros: 'rgba(255,255,255,0.28)',
  resumen: '#338ced',
};
const COLOR_RUBRO = ['#338ced', '#00a888', '#e76624', '#9887ef', 'rgba(255,255,255,0.28)'];

// ─── Página ───────────────────────────────────────────────────────────────

export default function ComercialDashboardPage() {
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const rango = useMemo(() => rangoDe(periodo), [periodo]);
  const [raw, setRaw] = useState<ComercialDashboardRaw | null>(null);
  const [web, setWeb] = useState<ComercialDashboardData | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [webError, setWebError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    setWebError(null);
    const from = new Date(`${rango.desde}T00:00:00-03:00`);
    const to = new Date(`${rango.hasta}T23:59:59.999-03:00`);
    const [r, w] = await Promise.allSettled([fetchComercialDashboardData(rango), fetchComercialDashboard({ from, to }, 'web')]);
    if (r.status === 'fulfilled') setRaw(r.value);
    else setError(r.reason instanceof Error ? r.reason.message : String(r.reason));
    if (w.status === 'fulfilled') setWeb(w.value);
    else setWebError(w.reason instanceof Error ? w.reason.message : String(w.reason));
    setCargando(false);
  }, [rango]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  // ── Facturado y costos de venta del mes (mismo cálculo que Economía) ──
  const { orders: ordersRaw } = useOrders();
  const orders = useMemo(() => ordersRaw.map(pedidoEnPesos), [ordersRaw]);
  const [envios, setEnvios] = useState<Record<string, number>>({});
  useEffect(() => {
    // Solo el mes del período y el anterior (referencia de costos), y una consulta por empresa + servicio:
    // pedir el costo pedido por pedido (~180 a la vez) saturaba el navegador y hacía fallar otras consultas.
    const mesAnterior = sumarDias(`${rango.mes}-01`, -1).slice(0, 7);
    const meses = new Set([rango.mes, mesAnterior]);
    const conEnvio = orders.filter(
      (o) =>
        o.createdAt != null &&
        meses.has(toArgentinaDateKey(o.createdAt).slice(0, 7)) &&
        orderHasShippingCarrierAndService(o) &&
        economiaPedidoListoParaImputarEnvio(o) &&
        !ordenEnvioAndreani(o),
    );
    const claves = [...new Set(conEnvio.map((o) => `${o.shipping!.carrier}|${o.shipping!.service}`))];
    let cancel = false;
    (async () => {
      const costoPorClave = new Map<string, number>();
      await Promise.all(
        claves.map(async (k) => {
          const [carrier, service] = k.split('|');
          costoPorClave.set(k, Number(await getShippingCost(carrier as ShippingCarrier, service as ShippingServiceDest)) || 0);
        }),
      );
      const out: Record<string, number> = {};
      for (const o of conEnvio) {
        const n = costoPorClave.get(`${o.shipping!.carrier}|${o.shipping!.service}`) ?? 0;
        if (n > 0) out[o.id] = n;
      }
      if (!cancel) setEnvios(out);
    })();
    return () => {
      cancel = true;
    };
  }, [orders, rango.mes]);
  const ventas = useMemo(() => ventasDelMes(orders, envios, rango.mes), [orders, envios, rango.mes]);

  // Mes en curso: fijos prorrateados por días hábiles (como «Ganancia a hoy» de Economía).
  const [feriados, setFeriados] = useState<string[]>([]);
  useEffect(() => {
    void fetchFeriados(`${rango.mes}-01`, `${rango.mes}-31`).then(setFeriados);
  }, [rango.mes]);
  const fraccionFijos = useMemo(() => {
    const hoy = todayArgentinaDateKey();
    if (rango.mes !== hoy.slice(0, 7)) return 1;
    return fraccionFijosAHoy(resumenHabiles(diasHabilesDelMes(rango.mes, new Set(feriados)), hoy));
  }, [rango.mes, feriados]);
  const gastos = useMemo(
    () => (raw?.gastos.ok ? calcularGastosMes(raw.gastos, ventas, fraccionFijos) : null),
    [raw, ventas, fraccionFijos],
  );

  const chats = useMemo(() => (raw?.chats.ok ? resumirChats(raw.chats.filas) : null), [raw]);
  // Meta informa sin IVA: todo el gasto de pauta del dashboard se muestra con IVA (lo que se paga de verdad).
  const ivaPct = raw?.gastos.ok ? raw.gastos.config.ivaPct : 0.21;
  const campanas = useMemo(
    () =>
      raw?.pauta.ok
        ? armarPauta(
            anunciosConIva(raw.pauta.anuncios, ivaPct),
            raw.chats.ok ? raw.chats.filas : [],
            raw.chats.ok ? raw.chats.comprasPorAnuncio : undefined,
          )
        : [],
    [raw, ivaPct],
  );
  const pauta = useMemo(() => totalPauta(campanas), [campanas]);
  // Costos reales para juzgar la pauta (POL-108): fabricación, pauta con impuestos y fijos repartidos por venta.
  // Mes en curso: la estructura de costos del último mes cerrado (a principio de mes los fijos por venta son
  // inestables). La fabricación de cada anuncio sí es la de sus pedidos.
  const mesRef = raw?.gastosAnterior?.ok ? raw.gastosAnterior.mes : null;
  const ventasRef = useMemo(() => (mesRef ? ventasDelMes(orders, envios, mesRef) : null), [orders, envios, mesRef]);
  const gastosRef = useMemo(
    () => (raw?.gastosAnterior?.ok && ventasRef ? calcularGastosMes(raw.gastosAnterior, ventasRef, 1) : null),
    [raw, ventasRef],
  );
  const rent = useMemo(() => {
    if (!gastos || !raw?.gastos.ok) return null;
    const objetivo = raw.gastos.config.objetivoRentabilidad;
    if (fraccionFijos < 1 && gastosRef && ventasRef) {
      const ref = parametrosRentabilidad(gastosRef, ventasRef, objetivo);
      if (ref) return rentabilidadSobreGastoConIva({ ...ref, referencia: mesRef }, ivaPct);
    }
    const p = parametrosRentabilidad(gastos, ventas, objetivo);
    return p ? rentabilidadSobreGastoConIva(p, ivaPct) : null;
  }, [gastos, ventas, raw, fraccionFijos, gastosRef, ventasRef, mesRef, ivaPct]);

  // ── Series por día para los minigráficos ──
  const dias = useMemo(() => diasEntre(rango.desde, rango.hasta), [rango]);
  const ventasDia = useMemo(
    () =>
      serieDiaria(
        dias,
        orders
          .filter((o) => ordenCuentaComoVenta(o) && o.createdAt)
          .map((o) => ({ fecha: toArgentinaDateKey(o.createdAt!), valor: Number(o.totalValue || 0) + economiaEnvioImputadoArs(o, envios) })),
      ),
    [dias, orders, envios],
  );
  const chatsDia = useMemo(
    () => serieDiaria(dias, raw?.chats.ok ? raw.chats.filas.map((c) => ({ fecha: toArgentinaDateKey(c.inicio), valor: 1 })) : []),
    [dias, raw],
  );

  const mesEnCurso = fraccionFijos < 1;
  // Cierre que cuadra con Economía (solo si el período es un mes: la pauta y el mes cubren lo mismo).
  const esPeriodoMes = periodo === 'mes' || periodo === 'mes_anterior';
  const cierre = useMemo<CierreMes | null>(() => {
    if (!esPeriodoMes || !gastos || !rent) return null;
    return cierreDelMes(gastos, ventas, rentabilidadDe(pauta, rent).margen);
  }, [esPeriodoMes, gastos, ventas, rent, pauta]);

  return (
    <AppMain className="pb-6">
      <div className="flex w-full flex-col gap-3 px-4 py-4 lg:px-6">
        {/* Encabezado en una línea */}
        <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="size-6 text-[#e0812f]" />
            <h1 className="text-2xl font-semibold tracking-tight">Comercial</h1>
          </div>
          <ComercialNav />
          <p className="text-xs text-muted-foreground">
            {fechaCorta(rango.desde)} al {fechaCorta(rango.hasta)} · mes: {monthKeyLabelLong(rango.mes)}
            {raw?.generadoAt
              ? ` · actualizado ${new Date(raw.generadoAt).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}`
              : ''}
          </p>
          <div className="ml-auto flex items-center gap-2">
            <Segmentado<Periodo>
              opciones={[
                { valor: 'mes', label: 'Este mes' },
                { valor: 'mes_anterior', label: 'Mes anterior' },
                { valor: '7', label: '7 días' },
                { valor: '30', label: '30 días' },
              ]}
              valor={periodo}
              onChange={setPeriodo}
            />
            <Button variant="outline" size="sm" onClick={() => void cargar()} disabled={cargando}>
              {cargando ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <RefreshCw className="mr-1.5 size-4" />}
              Actualizar
            </Button>
          </div>
        </header>

        {error ? <AvisoError>No se pudo cargar el dashboard: {error}</AvisoError> : null}
        {cargando && !raw ? (
          <div className="flex items-center justify-center gap-2 py-24 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Juntando datos de Meta, WhatsApp y la web…
          </div>
        ) : null}

        {raw ? (
          <>
            <TiraKpis
              ventas={ventas}
              gastos={gastos}
              pauta={pauta}
              chats={chats}
              web={web}
              mesEnCurso={mesEnCurso}
              ventasDia={ventasDia}
              chatsDia={chatsDia}
            />

            <div className="grid gap-3 xl:grid-cols-12">
              <PlataDelMes gastos={gastos} error={raw.gastos.ok ? null : raw.gastos.error} ventas={ventas} chats={chats} className="xl:col-span-3" />
              <TablaPauta campanas={campanas} total={pauta} raw={raw} rent={rent} cierre={cierre} className="xl:col-span-6" />
              <div className="flex flex-col gap-3 xl:col-span-3">
                <ParaMirar campanas={campanas} chats={chats} rent={rent} />
                <EmbudoWeb web={web} error={webError} />
              </div>
            </div>

            {raw.chats.ok && chats ? (
              <div className="grid gap-3 xl:grid-cols-12">
                <ChatsPorFuente chats={chats} datosDesde={raw.chats.datosDesde} className="xl:col-span-7" />
                <QuienVende chats={chats} className="xl:col-span-5" />
              </div>
            ) : !raw.chats.ok ? (
              <AvisoError>WhatsApp: {raw.chats.error}</AvisoError>
            ) : null}
          </>
        ) : null}
      </div>
    </AppMain>
  );
}

// ─── Tira de KPIs ─────────────────────────────────────────────────────────

function TiraKpis({
  ventas,
  gastos,
  pauta,
  chats,
  web,
  mesEnCurso,
  ventasDia,
  chatsDia,
}: {
  ventas: VentasMes;
  gastos: GastosMes | null;
  pauta: ReturnType<typeof totalPauta>;
  chats: ResumenChats | null;
  web: ComercialDashboardData | null;
  mesEnCurso: boolean;
  ventasDia: Array<{ fecha: string; valor: number }>;
  chatsDia: Array<{ fecha: string; valor: number }>;
}) {
  const resultado = gastos ? ventas.ventasBrutas - gastos.total : null;
  const g = chats?.general;
  const paso = (k: string) => web?.funnel.find((f) => f.key === k)?.value ?? 0;
  const francisco = gastos?.francisco?.ars ?? 0;
  // Chats donde Francisco participó (solo él o mitad y mitad).
  const chatsFrancisco = chats
    ? chats.porAtencion.filter((a) => a.atencion === 'francisco' || a.atencion === 'mixto').reduce((s, a) => s + a.total, 0)
    : 0;
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
      <MiniKpi
        label={mesEnCurso ? 'Facturado hasta hoy' : 'Facturado'}
        value={formatArsCorto(ventas.ventasBrutas)}
        hint={`${formatNum(ventas.pedidos)} pedidos · ticket ${ventas.pedidos > 0 ? formatArsCorto(ventas.ventasBrutas / ventas.pedidos) : '—'}`}
        destacado
      >
        <Sparkline puntos={ventasDia} formato={formatArsCorto} />
      </MiniKpi>
      <MiniKpi
        label={mesEnCurso ? 'Gastos a hoy' : 'Gastos del mes'}
        value={gastos ? formatArsCorto(gastos.total) : '—'}
        hint={gastos && mesEnCurso ? `fijos al ${formatPctCorto(gastos.fraccionFijos)} del mes` : 'criterio Economía'}
      />
      <MiniKpi
        label={mesEnCurso ? 'Resultado a hoy' : 'Resultado'}
        value={resultado == null ? '—' : formatArsCorto(resultado)}
        hint={resultado != null && ventas.ventasBrutas > 0 ? `${formatPctCorto(resultado / ventas.ventasBrutas)} de lo facturado` : undefined}
        malo={resultado != null && resultado < 0}
      />
      <MiniKpi label="Pauta Meta (período)" value={formatArsCorto(pauta.gasto)} hint={`${pauta.activos} anuncios activos · con IVA`} />
      <MiniKpi
        label="Pauta por pedido"
        value={ratio(pauta.gasto, ventas.pedidos) != null ? formatArsCorto(pauta.gasto / ventas.pedidos) : '—'}
        hint={ratio(pauta.gasto, ventas.ventasBrutas) != null ? `${formatPctCorto(pauta.gasto / ventas.ventasBrutas, 1)} de lo facturado` : undefined}
      />
      <MiniKpi
        label="Chats nuevos"
        value={g ? formatNum(g.total) : '—'}
        hint={g ? `compran ${formatPctCorto(ratio(g.compras, g.total), 1)} · ${formatArsCorto(g.ventas)}` : undefined}
        destacado
      >
        <Sparkline puntos={chatsDia} />
      </MiniKpi>
      <MiniKpi
        label="Francisco (mes)"
        value={gastos ? formatArsCorto(francisco) : '—'}
        hint={chatsFrancisco > 0 ? `${formatArsCorto(francisco / chatsFrancisco)} por chat en que participó` : 'WhatsApp, IA y servidor'}
      />
      <MiniKpi
        label="Web: visita → compra"
        value={formatPctCorto(ratio(paso('ventas'), paso('visitantes')), 2)}
        hint={`${formatNum(paso('visitantes'))} visitas · ${formatPctCorto(ratio(paso('muestras'), paso('visitantes')))} hace mockup`}
      />
    </div>
  );
}

// ─── Plata del mes (torta) ────────────────────────────────────────────────

function PlataDelMes({
  gastos,
  error,
  ventas,
  chats,
  className,
}: {
  gastos: GastosMes | null;
  error: string | null;
  ventas: VentasMes;
  chats: ResumenChats | null;
  className?: string;
}) {
  if (error) return <AvisoError>Gastos: {error}</AvisoError>;
  if (!gastos) return null;
  const partes = gastos.partes.map((p) => ({ key: p.key, label: p.label, valor: p.monto, color: COLOR_GASTO[p.key] ?? '#888' }));
  const fr = gastos.francisco;
  const chatsF = chats?.porAtencion.find((a) => a.atencion === 'francisco');
  const publicidad = gastos.partes.find((p) => p.key === 'publicidad')?.monto ?? 0;
  return (
    <Bloque
      titulo="En qué se va la plata"
      sub={gastos.fraccionFijos < 1 ? 'Mes en curso, a hoy. Pesos con IVA.' : 'Mes completo. Pesos con IVA.'}
      className={className}
    >
      <div className="flex items-center gap-4">
        <Anillo partes={partes} centro={formatArsCorto(gastos.total)} sub="gastos" formato={formatArsCorto} size={124} />
        <ul className="grid min-w-0 flex-1 gap-1 text-xs">
          {partes.map((p) => (
            <li key={p.key} className="flex items-center justify-between gap-2">
              <span className="inline-flex min-w-0 items-center gap-1.5 text-muted-foreground">
                <span className="size-2 shrink-0 rounded-[2px]" style={{ backgroundColor: p.color }} />
                <span className="truncate">{p.key === 'fijos' ? 'Sueldos y fijos' : p.label}</span>
              </span>
              <span className="shrink-0 tabular-nums">
                {formatArsCorto(p.valor)}
                <span className="ml-1 inline-block w-8 text-right text-muted-foreground">{formatPctCorto(ratio(p.valor, gastos.total))}</span>
              </span>
            </li>
          ))}
          {ventas.ventasBrutas > 0 ? (
            <li className="mt-1 border-t border-white/[0.06] pt-1 text-[11px] text-muted-foreground">
              Publicidad = {formatPctCorto(ratio(publicidad, ventas.ventasBrutas), 1)} de lo facturado
            </li>
          ) : null}
        </ul>
      </div>
      {fr ? (
        <div className="mt-3 border-t border-white/[0.06] pt-3">
          <div className="flex items-baseline justify-between text-xs">
            <span className="font-medium text-[#f6c46b]">Francisco</span>
            <span className="tabular-nums">{formatArsCorto(fr.ars)}</span>
          </div>
          <BarraApilada
            className="mt-1.5"
            alto="h-2"
            segmentos={fr.rubros.map((r, i) => ({ key: r.rubro, label: r.rubro, valor: r.ars, color: COLOR_RUBRO[i % COLOR_RUBRO.length] }))}
          />
          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
            {fr.rubros.map((r, i) => (
              <span key={r.rubro} className="inline-flex items-center gap-1">
                <span className="size-1.5 rounded-full" style={{ backgroundColor: COLOR_RUBRO[i % COLOR_RUBRO.length] }} />
                {r.rubro} {formatArsCorto(r.ars)}
              </span>
            ))}
          </div>
          {chatsF && chatsF.total > 0 ? (
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              Atendió solo {formatNum(chatsF.total)} chats: compraron {formatNum(chatsF.compras)} ({formatPctCorto(ratio(chatsF.compras, chatsF.total), 1)}).
            </p>
          ) : null}
        </div>
      ) : null}
    </Bloque>
  );
}

// ─── Para mirar ───────────────────────────────────────────────────────────

const QUIEN: Record<string, string> = { francisco: 'Francisco', chicos: 'los chicos', mixto: 'los dos (mitad y mitad)', sin_respuesta: 'nadie' };

function ParaMirar({ campanas, chats, rent }: { campanas: CampanaResumen[]; chats: ResumenChats | null; rent: ParametrosRentabilidad | null }) {
  const items: Array<{ tono: 'bien' | 'mal' | 'info'; texto: string }> = [];
  const ads = campanas.flatMap((c) => c.anuncios);
  const conCompras = ads.filter((a) => a.compras > 0 && a.gasto > 0).sort((a, b) => a.gasto / a.compras - b.gasto / b.compras);
  if (conCompras[0]) {
    const a = conCompras[0];
    items.push({ tono: 'bien', texto: `Más eficiente: «${a.adNombre}», ${formatArsCorto(a.gasto / a.compras)} por compra (${a.compras}).` });
  }
  if (rent) {
    const conAporte = ads.filter((a) => a.gasto > 0).map((a) => ({ a, g: rentabilidadDe(a, rent).margen }));
    const pierde = conAporte.filter((x) => x.g < 0).sort((x, y) => x.g - y.g)[0];
    const total = conAporte.reduce((s, x) => s + x.g, 0);
    items.push({
      tono: total >= 0 ? 'bien' : 'mal',
      texto: `La pauta ${total >= 0 ? 'aportó' : 'perdió'} ${formatArsCorto(Math.abs(total))} (vendido − fabricación − pauta) para pagar sueldos y fijos.`,
    });
    if (pierde) items.push({ tono: 'mal', texto: `Más pérdida: «${pierde.a.adNombre}», ${formatArsCorto(pierde.g)} de aporte.` });
  }
  // Los anuncios que llevan a la web compran en la web (no por chat): se mira también lo que informa Meta.
  const sinVentas = ads.filter((a) => a.compras === 0 && a.comprasMeta === 0).sort((a, b) => b.gasto - a.gasto)[0];
  if (sinVentas && sinVentas.gasto > 0) {
    items.push({ tono: 'mal', texto: `«${sinVentas.adNombre}» gastó ${formatArsCorto(sinVentas.gasto)} sin compras (${sinVentas.chats} chats).` });
  }
  if (chats && chats.general.total > 0) {
    const g = chats.general;
    items.push({ tono: 'info', texto: `${formatPctCorto(g.porResultado.un_mensaje / g.total)} de los chats nuevos mandó 1 solo mensaje.` });
    const conv = chats.porAtencion
      .filter((a) => a.atencion !== 'sin_respuesta' && a.total >= 20)
      .map((a) => ({ a, tasa: a.compras / a.total }))
      .sort((x, y) => y.tasa - x.tasa);
    if (conv.length >= 2) {
      items.push({
        tono: 'info',
        texto: `Compran más los atendidos por ${QUIEN[conv[0].a.atencion]} (${formatPctCorto(conv[0].tasa, 1)}) que por ${QUIEN[conv[conv.length - 1].a.atencion]} (${formatPctCorto(conv[conv.length - 1].tasa, 1)}).`,
      });
    }
  }
  const DOT = { bien: 'bg-emerald-400', mal: 'bg-red-400', info: 'bg-[#e0812f]' } as const;
  return (
    <Bloque titulo="Para mirar">
      <ul className="grid gap-1.5 text-xs leading-snug">
        {items.map((i) => (
          <li key={i.texto} className="flex items-start gap-2">
            <span className={cn('mt-1 size-1.5 shrink-0 rounded-full', DOT[i.tono])} aria-hidden />
            <span>{i.texto}</span>
          </li>
        ))}
        {items.length === 0 ? <li className="text-muted-foreground">Todavía no hay datos suficientes.</li> : null}
      </ul>
    </Bloque>
  );
}

// ─── Web ──────────────────────────────────────────────────────────────────

function EmbudoWeb({ web, error }: { web: ComercialDashboardData | null; error: string | null }) {
  if (error) return <AvisoError>Web: {error}</AvisoError>;
  // «Contactos» (formulario sin mockup) no es un paso del camino visita → mockup → compra.
  const pasos = (web?.funnel ?? []).filter((f) => f.key !== 'contactos');
  const max = Math.max(1, ...pasos.map((p) => p.value));
  const derivadas = web?.kpis.find((k) => k.key === 'ventasDerivadas')?.value ?? 0;
  return (
    <Bloque titulo="Embudo de la web" sub={derivadas > 0 ? `+${formatNum(derivadas)} compran después por WhatsApp` : 'alcohnsellos.com'} className="flex-1">
      <div className="grid gap-1.5">
        {pasos.map((p, i) => (
          <div key={p.key} className="grid grid-cols-[4.5rem_1fr_4.5rem] items-center gap-2 text-xs">
            <span className="truncate text-muted-foreground">{p.label}</span>
            <div className="h-4 rounded bg-white/[0.04]">
              <div
                className="h-full rounded bg-gradient-to-r from-[#8a4a1c] to-[#e0812f]"
                style={{ width: `${Math.max(p.value > 0 ? 3 : 0, (p.value / max) * 100)}%` }}
                title={`${p.label}: ${formatNum(p.value)}`}
              />
            </div>
            <span className="text-right tabular-nums">
              {formatNum(p.value)}
              {i > 0 ? <span className="ml-1 text-[10px] text-muted-foreground">{formatPctCorto(ratio(p.value, pasos[i - 1].value), 1)}</span> : null}
            </span>
          </div>
        ))}
        {!web ? <p className="text-xs text-muted-foreground">Cargando…</p> : null}
      </div>
    </Bloque>
  );
}

// ─── Pauta ────────────────────────────────────────────────────────────────

const ESTADO_LABEL: Record<string, string> = {
  ACTIVE: 'Activo',
  PAUSED: 'Pausado',
  CAMPAIGN_PAUSED: 'Campaña pausada',
  ADSET_PAUSED: 'Conjunto pausado',
  ARCHIVED: 'Archivado',
  DELETED: 'Borrado',
  WITH_ISSUES: 'Con problemas',
  DISAPPROVED: 'Rechazado',
  PENDING_REVIEW: 'En revisión',
};

function TablaPauta({
  campanas,
  total,
  raw,
  rent,
  cierre,
  className,
}: {
  campanas: CampanaResumen[];
  total: ReturnType<typeof totalPauta>;
  raw: ComercialDashboardRaw;
  rent: ParametrosRentabilidad | null;
  cierre: CierreMes | null;
  className?: string;
}) {
  const [soloActivos, setSoloActivos] = useState<'todos' | 'activos'>('todos');
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set());
  // La campaña que más gasta arranca abierta (aprovecha el espacio y muestra sus anuncios de entrada).
  const primera = campanas[0]?.campanaId;
  useEffect(() => {
    if (primera) setAbiertas(new Set([primera]));
  }, [primera]);
  const visibles = soloActivos === 'activos' ? campanas.filter((c) => c.activos > 0) : campanas;
  const toggle = (id: string) =>
    setAbiertas((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <Bloque
      titulo="Pauta por campaña"
      sub={
        rent ? (
          <>
            Gasto de Meta con IVA. <span className="text-foreground/80">Aporte</span> = vendido − fabricación − pauta real: lo que deja cada
            anuncio para pagar sueldos y fijos (esos se pagan igual con o sin anuncios). El retorno sale verde desde{' '}
            <span className="font-medium text-emerald-400">{formatRoas(rent.roasEquilibrioVariable)}</span>, cuando el anuncio deja aporte.
            {rent.referencia ? ` Fabricación de referencia: ${monthKeyLabelLong(rent.referencia).toLowerCase()}.` : ''} Compras: pedidos del período de
            clientes que entraron por el anuncio en los 28 días previos.
          </>
        ) : (
          'Gasto de Meta con IVA. Compras: pedidos del período de clientes que entraron por el anuncio en los 28 días previos.'
        )
      }
      right={
        <Segmentado
          opciones={[
            { valor: 'todos', label: 'Todos' },
            { valor: 'activos', label: 'Activos' },
          ]}
          valor={soloActivos}
          onChange={setSoloActivos}
        />
      }
      className={className}
    >
      {!raw.pauta.ok ? <AvisoError>Meta Ads: {raw.pauta.error}</AvisoError> : null}
      {raw.pauta.ok && raw.pauta.motivo ? <AvisoError>Meta Ads: {raw.pauta.motivo}</AvisoError> : null}
      {cierre ? <LineaCierre c={cierre} /> : null}
      <div className="-mx-4 max-h-[300px] overflow-auto">
        <table className="w-full min-w-[640px] text-xs">
          <thead className="sticky top-0 z-10 bg-[#0d0d0d]">
            <tr className="text-left text-[11px] text-muted-foreground">
              <th className="px-4 py-1.5 font-normal">Campaña / anuncio</th>
              <th className="px-2 py-1.5 text-right font-normal">Gasto</th>
              <th className="px-2 py-1.5 text-right font-normal">Chats</th>
              <th className="px-2 py-1.5 text-right font-normal">$/chat</th>
              <th className="px-2 py-1.5 text-right font-normal">Compras</th>
              <th className="px-2 py-1.5 text-right font-normal">$/compra</th>
              <th className="px-2 py-1.5 text-right font-normal">Vendido</th>
              <th className="px-2 py-1.5 text-right font-normal">Retorno</th>
              <th className="px-4 py-1.5 text-right font-normal" title="Vendido − fabricación − pauta real (IVA, dólar y recargos). Lo que deja para pagar sueldos y fijos.">
                Aporte
              </th>
            </tr>
            <tr className="border-y border-white/[0.06] bg-white/[0.03] font-medium">
              <td className="px-4 py-1.5">Total · {total.activos} anuncios activos</td>
              <FilaMetricas m={total} rent={rent} />
            </tr>
          </thead>
          <tbody>
            {visibles.map((c) => {
              const abierta = abiertas.has(c.campanaId);
              const ads = soloActivos === 'activos' ? c.anuncios.filter((a) => a.activo) : c.anuncios;
              return (
                <Fragment key={c.campanaId}>
                  <tr className="cursor-pointer border-b border-white/[0.04] hover:bg-white/[0.03]" onClick={() => toggle(c.campanaId)}>
                    <td className="max-w-[260px] px-4 py-1.5">
                      <span className="flex items-center gap-1">
                        {abierta ? (
                          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
                        )}
                        <span className="truncate font-medium" title={c.campana}>
                          {c.campana || 'Sin nombre'}
                        </span>
                        <span className="shrink-0 text-[10px] text-muted-foreground" title="Anuncios activos / total">
                          {c.activos}/{c.anuncios.length}
                        </span>
                      </span>
                    </td>
                    <FilaMetricas m={c} rent={rent} />
                  </tr>
                  {abierta
                    ? ads.map((a) => (
                        <tr key={a.adId} className="border-b border-white/[0.03] bg-white/[0.015] text-[11px]">
                          <td className="max-w-[260px] py-1 pl-9 pr-4">
                            <span
                              className="flex items-center gap-1.5"
                              title={`${a.adNombre} · ${ESTADO_LABEL[a.estado ?? ''] ?? a.estado ?? '—'} · ${a.conjunto}`}
                            >
                              <span className={cn('size-1.5 shrink-0 rounded-full', a.activo ? 'bg-emerald-400' : 'bg-white/30')} />
                              <span className="truncate">{a.adNombre}</span>
                            </span>
                          </td>
                          <FilaMetricas m={a} rent={rent} />
                        </tr>
                      ))
                    : null}
                </Fragment>
              );
            })}
            {visibles.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-6 text-center text-muted-foreground">
                  No hubo gasto en publicidad en este período.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </Bloque>
  );
}

const formatRoas = (v: number) => (Number.isFinite(v) ? `${v.toFixed(1)}×` : 'nunca');

const COLOR_NIVEL = {
  pierde: 'text-red-400',
  ok: 'text-emerald-400',
  sin_dato: '',
} as const;

const TITULO_NIVEL = {
  pierde: 'No cubre la fabricación y la pauta: pierde plata',
  ok: 'Deja aporte para pagar sueldos y fijos',
  sin_dato: '',
} as const;

/** Aporte de la pauta + aporte del resto − fijos = resultado del mes (el mismo de Economía). */
function LineaCierre({ c }: { c: CierreMes }) {
  const Monto = ({ v, signo }: { v: number; signo?: boolean }) => (
    <span className={cn('font-semibold tabular-nums', v < 0 ? 'text-red-400' : signo ? 'text-emerald-400' : 'text-foreground')}>
      {formatArsCorto(v)}
    </span>
  );
  return (
    <div className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-1 rounded-lg bg-white/[0.03] px-3 py-2 text-xs text-muted-foreground">
      <span>
        Pauta aporta <Monto v={c.aportePauta} signo />
      </span>
      <span>+</span>
      <span>
        resto de ventas <Monto v={c.aporteResto} signo />
      </span>
      <span>−</span>
      <span>
        sueldos y fijos <Monto v={c.fijos} />
      </span>
      <span>=</span>
      <span>
        resultado <Monto v={c.resultado} signo />
      </span>
      <span className="text-[11px]">
        · la pauta cubre {formatPctCorto(c.fijos > 0 ? Math.max(0, c.aportePauta) / c.fijos : null)} de los fijos
      </span>
    </div>
  );
}

function FilaMetricas({
  m,
  rent,
}: {
  m: { gasto: number; chats: number; compras: number; comprasMeta: number; ventas: number; fabricacion: number };
  rent: ParametrosRentabilidad | null;
}) {
  const porChat = ratio(m.gasto, m.chats);
  const porCompra = ratio(m.gasto, m.compras);
  const retorno = ratio(m.ventas, m.gasto);
  const nivel = nivelRetorno(retorno, m.gasto, rent);
  const r = rent && m.gasto > 0 ? rentabilidadDe(m, rent) : null;
  const montoConSigno = (v: number) => (
    <span className={cn(v < 0 ? 'text-red-400' : 'text-emerald-400')}>{formatArsCorto(v)}</span>
  );
  return (
    <>
      <td className="px-2 py-1.5 text-right tabular-nums">{formatArsCorto(m.gasto)}</td>
      <td className="px-2 py-1.5 text-right tabular-nums">{formatNum(m.chats)}</td>
      <td className="px-2 py-1.5 text-right tabular-nums text-muted-foreground">{porChat == null ? '—' : formatArsCorto(porChat)}</td>
      <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">
        {formatNum(m.compras)}
        {m.comprasMeta > m.compras ? (
          <span className="ml-1 text-[10px] text-muted-foreground" title="Compras que Meta le atribuye (por ejemplo, en la web)">
            (Meta {formatNum(m.comprasMeta)})
          </span>
        ) : null}
      </td>
      <td className="px-2 py-1.5 text-right tabular-nums">{porCompra == null ? '—' : formatArsCorto(porCompra)}</td>
      <td className="px-2 py-1.5 text-right tabular-nums">{m.ventas > 0 ? formatArsCorto(m.ventas) : '—'}</td>
      <td className={cn('px-2 py-1.5 text-right font-medium tabular-nums', COLOR_NIVEL[nivel])} title={TITULO_NIVEL[nivel]}>
        {retorno == null ? '—' : `${retorno.toFixed(1)}×`}
      </td>
      <td className="px-4 py-1.5 text-right font-medium tabular-nums">{r ? montoConSigno(r.margen) : '—'}</td>
    </>
  );
}

// ─── Conversaciones ───────────────────────────────────────────────────────

const LEYENDA_RESULTADO = [...RESULTADOS].reverse().map((r) => ({ key: r, label: RESULTADO_LABEL[r], color: COLOR_RESULTADO[r] }));
const LEYENDA_ATENCION = ATENCIONES.map((a) => ({ key: a, label: ATENCION_LABEL[a], color: COLOR_ATENCION[a] }));

const segResultado = (g: ResumenGrupo) =>
  [...RESULTADOS].reverse().map((r) => ({ key: r, label: RESULTADO_LABEL[r], valor: g.porResultado[r], color: COLOR_RESULTADO[r] }));
const segAtencion = (g: ResumenGrupo) =>
  ATENCIONES.map((a) => ({ key: a, label: ATENCION_LABEL[a], valor: g.porAtencion[a], color: COLOR_ATENCION[a] }));

function ChatsPorFuente({ chats, datosDesde, className }: { chats: ResumenChats; datosDesde: string; className?: string }) {
  const g = chats.general;
  const grupos = [
    { key: 'total', label: 'Todos', g },
    ...chats.porFuente.map((f) => ({ key: f.fuente, label: FUENTE_LABEL[f.fuente], g: f as ResumenGrupo })),
  ];
  return (
    <Bloque
      titulo="Chats de WhatsApp según de dónde llegan"
      sub={`Chats nuevos del período, seguidos hasta hoy (datos desde el ${fechaCorta(datosDesde)}). Francisco o los chicos = 80 % o más de nuestras respuestas.`}
      className={className}
    >
      <div className="grid grid-cols-[7.5rem_minmax(0,1fr)_minmax(0,1fr)_6.5rem] items-center gap-x-4 gap-y-2.5">
        <span />
        <div>
          <p className="mb-1 text-[11px] font-medium text-muted-foreground">Cómo terminan</p>
          <Leyenda items={LEYENDA_RESULTADO} className="gap-x-2.5 text-[10px]" />
        </div>
        <div>
          <p className="mb-1 text-[11px] font-medium text-muted-foreground">Quién atiende</p>
          <Leyenda items={LEYENDA_ATENCION} className="gap-x-2.5 text-[10px]" />
        </div>
        <span className="self-end text-right text-[10px] text-muted-foreground">mockup · compra</span>
        {grupos.map(({ key, label, g: gr }) => (
          <Fragment key={key}>
            <div className="min-w-0">
              <p className={cn('truncate text-xs', key === 'total' ? 'font-semibold' : 'font-medium')}>{label}</p>
              <p className="text-[10px] text-muted-foreground">
                {formatNum(gr.total)} chats · {formatPctCorto(ratio(gr.total, g.total))}
              </p>
            </div>
            <BarraApilada segmentos={segResultado(gr)} alto="h-4" />
            <BarraApilada segmentos={segAtencion(gr)} alto="h-4" />
            <p className="text-right text-xs tabular-nums text-muted-foreground">
              {formatPctCorto(ratio(gr.mockups, gr.total))} · <span className="text-foreground">{formatPctCorto(ratio(gr.compras, gr.total), 1)}</span>
            </p>
          </Fragment>
        ))}
      </div>
    </Bloque>
  );
}

function QuienVende({ chats, className }: { chats: ResumenChats; className?: string }) {
  const g = chats.general;
  const maxTasa = Math.max(0.0001, ...chats.porAtencion.map((a) => (a.total > 0 ? a.compras / a.total : 0)));
  return (
    <Bloque titulo="Quién vende mejor" sub="Chats nuevos del período según quién los atendió." className={className}>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left text-[11px] text-muted-foreground">
            <th className="py-1 font-normal">Atendido por</th>
            <th className="py-1 text-right font-normal">Chats</th>
            <th className="py-1 text-right font-normal">1 msj</th>
            <th className="py-1 text-right font-normal">Mockup</th>
            <th className="w-[30%] py-1 pl-4 font-normal">Compran</th>
            <th className="py-1 text-right font-normal">Vendido</th>
          </tr>
        </thead>
        <tbody>
          {chats.porAtencion.map((a) => {
            const tasa = a.total > 0 ? a.compras / a.total : 0;
            return (
              <tr key={a.atencion} className="border-t border-white/[0.05]">
                <td className="py-1.5">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2 rounded-[2px]" style={{ backgroundColor: COLOR_ATENCION[a.atencion] }} />
                    {ATENCION_LABEL[a.atencion]}
                  </span>
                </td>
                <td className="py-1.5 text-right tabular-nums">
                  {formatNum(a.total)} <span className="text-muted-foreground">{formatPctCorto(ratio(a.total, g.total))}</span>
                </td>
                <td className="py-1.5 text-right tabular-nums">{formatPctCorto(ratio(a.porResultado.un_mensaje, a.total))}</td>
                <td className="py-1.5 text-right tabular-nums">{formatPctCorto(ratio(a.mockups, a.total))}</td>
                <td className="py-1.5 pl-4">
                  <div className="flex items-center gap-2">
                    <div className="h-2 flex-1 rounded-full bg-white/[0.05]">
                      <div className="h-full rounded-full" style={{ width: `${(tasa / maxTasa) * 100}%`, backgroundColor: COLOR_ATENCION[a.atencion] }} />
                    </div>
                    <span className="w-11 text-right font-medium tabular-nums">{formatPctCorto(tasa, 1)}</span>
                  </div>
                </td>
                <td className="py-1.5 text-right tabular-nums">{a.ventas > 0 ? formatArsCorto(a.ventas) : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Bloque>
  );
}
