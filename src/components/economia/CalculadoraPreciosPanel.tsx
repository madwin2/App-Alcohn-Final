/**
 * Economía → «Calculadora de precios» (PLAN_ENERO_2027.md §4.3, D23).
 * Precio final con IVA por grupo de medidas; todo se recalcula al mover un parámetro y nada se guarda.
 */
import { useEffect, useMemo, useState } from 'react';
import { Estado, Panel, PanelTitle, Segmentado, Stat, formatArs, formatArsCorto, formatPct } from '@/components/economia/controlGastosUi';
import { MontoInput } from '@/components/gastos/GastosUi';
import { cn } from '@/lib/utils/cn';
import type { Order } from '@/lib/types';
import { orderBusinessMonthKey } from '@/lib/utils/argentinaDate';
import { itemCuentaComoVenta, ordenCuentaComoVenta } from '@/lib/pedidos/tipoPedido';
import { clasificarGrupoSelloRectangularMm } from '@/lib/precios/cotizacionMedida';
import type { SelloGrupoCodigo } from '@/lib/precios/resolverPrecioSello';
import { fetchPreciosFormStateReadOnly, type PreciosFormState } from '@/lib/supabase/services/preciosPro.service';
import { fetchLatestFabricacionParams } from '@/lib/supabase/services/fabricacionParametros.service';
import {
  cancelarListaProgramada,
  fetchCostosEnvioActivos,
  fetchUltimaListaProgramada,
  programarListaPrecios,
  type ListaPreciosNueva,
  type ListaProgramada,
} from '@/lib/supabase/services/fiscal.service';
import { Button } from '@/components/ui/button';
import { DEFAULT_VARIABLE_COSTS, type VariableCostsState } from '@/lib/gastos/variableCosts';
import type { AccesorioKey, ParametrosFiscales } from '@/lib/fiscal/parametrosFiscales';
import { calcularResultadoFiscal } from '@/lib/fiscal/resultadoFiscal';
import {
  calcularPrecios,
  costoAbecedario,
  costoAccesorio,
  costoFabricacionSello,
  diametroMaxRangoMm,
  precioOtroProducto,
  precioPorGanancia,
  redondear,
  type ProductoCalculadora,
  type RepartoFijos,
} from '@/lib/fiscal/calculadoraPrecio';
import type { MesFiscalBase } from '@/components/economia/ResultadoIvaPanel';

/** Lo que se carga en la calculadora queda guardado en esta compu (sobrevive a recargar la página). */
const STORAGE_PREFIX = 'alcohn-calculadora-precios-v1:';

function useGuardado<T>(clave: string, inicial: T): [T, (v: T | ((prev: T) => T)) => void] {
  const [valor, setValor] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_PREFIX + clave);
      return raw != null ? (JSON.parse(raw) as T) : inicial;
    } catch {
      return inicial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PREFIX + clave, JSON.stringify(valor));
    } catch {
      /* sin espacio o modo privado: solo se pierde al recargar */
    }
  }, [clave, valor]);
  return [valor, setValor];
}

/** "1×1, 2.5×2.5, 9×1" → medidas en cm. */
function parseMedidas(texto: string): Array<{ ancho: number; largo: number }> {
  return texto
    .split(',')
    .map((t) => t.trim().replace(/,/g, '.'))
    .map((t) => t.match(/^(\d+(?:\.\d+)?)\s*[x×X*]\s*(\d+(?:\.\d+)?)$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => ({ ancho: Number(m[1]), largo: Number(m[2]) }));
}

function Control({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-[13px] text-muted-foreground">{label}</p>
      <div className="mt-1.5">{children}</div>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function Deslizador({
  value,
  onChange,
  min,
  max,
  step,
  format,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
}) {
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        className="w-full accent-amber-500"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="w-20 shrink-0 text-right text-sm tabular-nums">{format(value)}</span>
    </div>
  );
}

export function CalculadoraPreciosPanel({
  meses,
  orders,
  params,
  mesActual,
}: {
  meses: MesFiscalBase[];
  orders: Order[];
  params: ParametrosFiscales;
  mesActual: string;
}) {
  const [precios, setPrecios] = useState<PreciosFormState | null>(null);
  const [fab, setFab] = useState<VariableCostsState>(DEFAULT_VARIABLE_COSTS);
  const [fabDesde, setFabDesde] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;
    Promise.all([fetchPreciosFormStateReadOnly(), fetchLatestFabricacionParams()])
      .then(([p, f]) => {
        if (cancel) return;
        setPrecios(p);
        if (f) {
          setFab(f.params);
          setFabDesde(f.effectiveFrom);
        }
      })
      .catch((e) => !cancel && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancel = true;
    };
  }, []);

  // ---- Base: últimos 3 meses cerrados con detalle
  const base = useMemo(() => {
    const cerrados = meses.filter((m) => m.key < mesActual && !m.resumen).slice(-3);
    const keys = new Set(cerrados.map((m) => m.key));
    const n = Math.max(1, cerrados.length);
    // Mix de sellos por grupo y lo que pesan en la venta.
    const porGrupo: Record<SelloGrupoCodigo, number> = { chicos: 0, medianos: 0, grandes: 0, xl: 0 };
    let ventasSellosGrupo = 0;
    let ventasTotal = 0;
    for (const o of orders) {
      if (!ordenCuentaComoVenta(o) || !keys.has(orderBusinessMonthKey(o))) continue;
      for (const it of o.items) {
        if (!itemCuentaComoVenta(o, it)) continue;
        const valor = Number(it.itemValue || 0);
        ventasTotal += valor;
        const tipo = it.itemType ?? 'SELLO';
        if (tipo !== 'SELLO' || ['3MM', 'LACRE', 'ALIMENTO', 'ABC'].includes(String(it.stampType))) continue;
        const g = clasificarGrupoSelloRectangularMm(Number(it.requestedWidthMm) || 0, Number(it.requestedHeightMm) || 0);
        if (!g) continue;
        porGrupo[g] += 1;
        ventasSellosGrupo += valor;
      }
    }
    // Fijos y ganancia de esos meses, con las reglas de RI (autónomos, Factura A sin IVA).
    let fijos = 0;
    let gananciaHoy = 0;
    let creditoIva = 0;
    for (const m of cerrados) {
      const comun = {
        ventas: m.ventas,
        fabricacion: m.fabricacion,
        regalosPruebasGarantias: m.regalosPruebasGarantias,
        bundle: m.bundle,
        compras: [],
        params,
        bronceNeto: m.bronceNeto,
      };
      const ri = calcularResultadoFiscal({ ...comun, esMesRI: true, simular: true });
      const envios = ri.costosDirectos.find((l) => l.key === 'envios')?.monto ?? 0;
      fijos += ri.totalEstructura + envios + m.regalosPruebasGarantias;
      creditoIva += ri.iva.creditoGastos + ri.iva.creditoComisiones + ri.iva.creditoBronceEstimado;
      gananciaHoy += calcularResultadoFiscal({ ...comun, esMesRI: false }).resultadoAntesGanancias;
    }
    const sellosMes = Object.values(porGrupo).reduce((a, b) => a + b, 0) / n;
    return {
      meses: cerrados.map((m) => m.label),
      porGrupo: Object.fromEntries(Object.entries(porGrupo).map(([k, v]) => [k, v / n])) as Record<SelloGrupoCodigo, number>,
      sellosMes,
      fijosMes: fijos / n,
      gananciaHoyMes: gananciaHoy / n,
      creditoIvaMes: creditoIva / n,
      partSellos: ventasTotal > 0 ? ventasSellosGrupo / ventasTotal : 1,
    };
  }, [meses, orders, params, mesActual]);

  const [volumen, setVolumen] = useGuardado<number | null>('volumen', null);
  const [ganancia, setGanancia] = useGuardado<number | null>('ganancia', null);
  const [fijosOverride, setFijosOverride] = useGuardado<number | null>('fijos', null);
  const [partSellos, setPartSellos] = useGuardado<number | null>('partSellos', null);
  const [reparto, setReparto] = useGuardado<RepartoFijos>('reparto', 'proporcional');
  const [redondeo, setRedondeo] = useGuardado<number>('redondeo', 500);
  const [iibb, setIibb] = useGuardado<number | null>('iibb', null);
  const [cheque, setCheque] = useGuardado<number | null>('cheque', null);

  const volumenV = volumen ?? Math.round(base.sellosMes);
  const gananciaV = ganancia ?? Math.max(0, Math.round(base.gananciaHoyMes / 10000) * 10000);
  const fijosV = fijosOverride ?? Math.round(base.fijosMes);
  const partV = partSellos ?? Math.round(base.partSellos * 100) / 100;
  const fiscalV = useMemo(
    () => ({ ...params, iibbPct: iibb ?? params.iibbPct, chequePct: cheque ?? params.chequePct }),
    [params, iibb, cheque],
  );

  const productos = useMemo<ProductoCalculadora[]>(() => {
    if (!precios) return [];
    return precios.sellosGrupos.map((g) => ({
      key: g.codigo,
      label: g.titulo,
      medidas: parseMedidas(g.medidas),
      precioHoy: g.precioTransferencia,
      unidadesMes: base.porGrupo[g.codigo] ?? 0,
    }));
  }, [precios, base.porGrupo]);

  const res = useMemo(
    () =>
      calcularPrecios({
        productos,
        fab,
        fiscal: fiscalV,
        volumenMes: volumenV,
        fijosMes: fijosV * partV,
        gananciaMes: gananciaV * partV,
        reparto,
        redondeo,
      }),
    [productos, fab, fiscalV, volumenV, fijosV, partV, gananciaV, reparto, redondeo],
  );

  // Medidas con precio propio: misma parte de fijos que el grupo al que pertenecen.
  const otras = useMemo(() => {
    if (!precios) return [];
    return precios.otrasMedidas.map((m) => {
      const grupo = clasificarGrupoSelloRectangularMm(m.ancho * 10, m.largo * 10);
      const fila = res.filas.find((f) => f.key === grupo);
      const fabricacion = costoFabricacionSello(m.ancho, m.largo, fab);
      const divisor = 1 - res.factorImpuestos;
      // Proporcional: la parte de gastos sigue al precio de hoy de la medida, no al del grupo.
      const w = reparto === 'proporcional' && fila && fila.precioHoy > 0 ? m.precioTransferencia / fila.precioHoy : 1;
      const neto = (fabricacion + ((fila?.fijosPorSello ?? 0) + (fila?.gananciaPorSello ?? 0)) * w) / divisor;
      const final = Math.ceil((neto * (1 + fiscalV.ivaVentasPct)) / redondeo) * redondeo;
      return { ...m, fabricacion, final, grupo };
    });
  }, [precios, res, fab, fiscalV.ivaVentasPct, redondeo, reparto]);

  // Accesorios, abecedarios y redondos: su fabricación + la misma parte de gastos y ganancia por peso de precio.
  const otrosProductos = useMemo(() => {
    if (!precios) return [];
    const fila = (grupo: string, label: string, fabricacion: number, precioHoy: number, ref: string) => {
      const { precioFinal, diferenciaPct } = precioOtroProducto(fabricacion, precioHoy, res, fiscalV.ivaVentasPct, redondeo);
      return {
        ref,
        grupo,
        label,
        fabricacion,
        precioHoy,
        precioFinal,
        diferenciaPct,
        precioLink: redondear(precioFinal * (1 + fiscalV.recargoLinkPct), redondeo),
      };
    };
    return [
      ...precios.abecedarios.map((a) =>
        fila('Abecedarios', `${a.categoria} · ${a.detalle}`, costoAbecedario(a.categoria, fab), a.precioTransferencia, a.id),
      ),
      ...precios.sellosRedondos.flatMap((r) => {
        const d = diametroMaxRangoMm(r.rango) / 10;
        const costo = costoFabricacionSello(d, d, fab);
        return [
          fila('Sellos redondos', `${r.rango} · simple`, costo, r.simple, `${r.id}|simple`),
          fila('Sellos redondos', `${r.rango} · intermedio`, costo, r.intermedio, `${r.id}|intermedio`),
          fila('Sellos redondos', `${r.rango} · complejo`, costo, r.complejo, `${r.id}|complejo`),
        ];
      }),
    ].filter((f) => f.precioHoy > 0);
  }, [precios, res, fab, fiscalV.ivaVentasPct, fiscalV.recargoLinkPct, redondeo]);

  // Accesorios: el precio sale de la ganancia que se quiere por unidad.
  const [gananciaAcc, setGananciaAcc] = useGuardado<Partial<Record<AccesorioKey, number>>>('gananciaAccesorios', {});
  const accesorios = useMemo(() => {
    if (!precios) return [];
    const defs: Array<{ key: AccesorioKey; label: string; precioHoy: number }> = [
      { key: 'soldador', label: 'Soldador 200 W', precioHoy: precios.accesorios.soldador },
      { key: 'base_remachadora', label: 'Base remachadora', precioHoy: precios.accesorios.baseRemachadora },
      { key: 'mango_golpe', label: 'Mango de golpe', precioHoy: precios.accesorios.mangoGolpe },
    ];
    return defs.map((d) => {
      const costo = costoAccesorio(d.key, fab);
      const ganancia = gananciaAcc[d.key] ?? params.gananciaAccesorios[d.key];
      const r = precioPorGanancia(costo, ganancia, res.factorImpuestos, fiscalV.ivaVentasPct, redondeo);
      return {
        ...d,
        costo,
        ganancia,
        ...r,
        // Hoy (sin IVA) el precio entero era venta.
        gananciaHoy: d.precioHoy - costo,
        diferenciaPct: d.precioHoy > 0 ? r.precioFinal / d.precioHoy - 1 : 0,
        precioLink: redondear(r.precioFinal * (1 + fiscalV.recargoLinkPct), redondeo),
      };
    });
  }, [precios, fab, gananciaAcc, params.gananciaAccesorios, res.factorImpuestos, fiscalV.ivaVentasPct, fiscalV.recargoLinkPct, redondeo]);

  // ---- Envío Correo: el que se cobra pasa a llevar IVA (D17).
  const [envios, setEnvios] = useState<Array<{ empresa: string; servicio: string; costo: number }>>([]);
  const [lista, setLista] = useState<ListaProgramada | null | undefined>(null);
  const [listaCargando, setListaCargando] = useState(true);
  const recargarLista = () => {
    setListaCargando(true);
    fetchUltimaListaProgramada()
      .then(setLista)
      .catch(() => setLista(null))
      .finally(() => setListaCargando(false));
  };
  useEffect(() => {
    fetchCostosEnvioActivos()
      .then(setEnvios)
      .catch(() => setEnvios([]));
    recargarLista();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const enviosNuevos = useMemo(
    () =>
      envios
        .filter((e) => e.empresa === 'Correo Argentino' && e.costo > 0)
        .map((e) => ({ ...e, nuevo: Math.round((e.costo * (1 + fiscalV.ivaVentasPct)) / 10) * 10 })),
    [envios, fiscalV.ivaVentasPct],
  );

  // ---- Lista nueva con todo lo que muestra la calculadora
  const listaNueva = useMemo<ListaPreciosNueva | null>(() => {
    if (!precios) return null;
    const redondos = precios.sellosRedondos.map((r) => {
      const v = (nivel: string, hoy: number) => otrosProductos.find((o) => o.ref === `${r.id}|${nivel}`)?.precioFinal ?? hoy;
      return { id: r.id, simple: v('simple', r.simple), intermedio: v('intermedio', r.intermedio), complejo: v('complejo', r.complejo) };
    });
    return {
      grupos: res.filas.map((f) => ({ codigo: f.key, precio: f.precioFinal })),
      medidasFijas: otras.map((o) => ({ ancho: o.ancho, largo: o.largo, precio: o.final })),
      accesorios: accesorios.map((a) => ({ codigo: a.key, precio: a.precioFinal })),
      abecedarios: precios.abecedarios
        .map((a) => ({ id: a.id, precio: otrosProductos.find((o) => o.ref === a.id)?.precioFinal ?? 0 }))
        .filter((a) => a.precio > 0),
      redondos,
      envios: enviosNuevos.map((e) => ({ empresa: e.empresa, servicio: e.servicio, costo: e.nuevo })),
    };
  }, [precios, res.filas, otras, accesorios, otrosProductos, enviosNuevos]);

  const [confirmando, setConfirmando] = useState(false);
  const [programando, setProgramando] = useState(false);
  const [errorLista, setErrorLista] = useState<string | null>(null);
  const vigenteDesdeIso = `${params.inicioRI}T00:00:00-03:00`;
  const programar = async () => {
    if (!listaNueva) return;
    setProgramando(true);
    setErrorLista(null);
    try {
      await programarListaPrecios(listaNueva, vigenteDesdeIso);
      setConfirmando(false);
      recargarLista();
    } catch (e) {
      setErrorLista(e instanceof Error ? e.message : String(e));
    } finally {
      setProgramando(false);
    }
  };
  const cancelar = async () => {
    if (!lista || lista.estado !== 'programada') return;
    try {
      await cancelarListaProgramada(lista.id);
      recargarLista();
    } catch (e) {
      setErrorLista(e instanceof Error ? e.message : String(e));
    }
  };

  if (error) {
    return (
      <Panel>
        <Estado tono="mal">No se pudo cargar la lista de precios: {error}</Estado>
      </Panel>
    );
  }
  if (!precios) {
    return (
      <Panel>
        <p className="text-sm text-muted-foreground">Cargando lista de precios y costos…</p>
      </Panel>
    );
  }

  const difMes = res.resumen.gananciaMesSugerido - res.resumen.gananciaMesHoy;
  // IVA con los precios sugeridos, para todo Alcohn (los sellos son la parte `partV` de las ventas).
  const ventasSugeridas = res.filas.reduce((s, f) => s + f.precioFinal * f.unidadesMes, 0) / Math.max(0.01, partV);
  const ivaDebito = ventasSugeridas - ventasSugeridas / (1 + fiscalV.ivaVentasPct);
  const ivaAPagar = Math.max(0, ivaDebito - base.creditoIvaMes);

  return (
    <div className="space-y-4">
      <Panel>
        <PanelTitle
          title="Calculadora de precios"
          sub={`Precio final con IVA para ganar lo que buscás. Arranca con el promedio de ${base.meses.join(', ') || 'los últimos meses'}. Lo que cargues queda guardado en esta compu; la lista de precios no cambia hasta que la programes.`}
          right={
            <button
              type="button"
              className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              onClick={() => {
                setVolumen(null);
                setGanancia(null);
                setFijosOverride(null);
                setPartSellos(null);
                setIibb(null);
                setCheque(null);
                setReparto('proporcional');
                setRedondeo(500);
                setGananciaAcc({});
              }}
            >
              Volver al promedio
            </button>
          }
        />
        <div className="grid gap-x-8 gap-y-5 md:grid-cols-2 xl:grid-cols-4">
          <Control label="Sellos por mes" hint={`Promedio real: ${Math.round(base.sellosMes)}`}>
            <Deslizador value={volumenV} onChange={setVolumen} min={50} max={500} step={5} format={(v) => String(v)} />
          </Control>
          <Control label="Ganancia buscada por mes" hint={`Antes de Ganancias · los últimos meses dieron ${formatArsCorto(base.gananciaHoyMes)}`}>
            <MontoInput ariaLabel="Ganancia buscada" value={gananciaV} onChange={(n) => setGanancia(Math.max(0, n))} />
          </Control>
          <Control label="Gastos de estructura por mes" hint="Sin IVA: sueldos, alquiler, publicidad, autónomos, envíos, regalos…">
            <MontoInput ariaLabel="Gastos de estructura" value={fijosV} onChange={(n) => setFijosOverride(Math.max(0, n))} />
          </Control>
          <Control label="Parte que cubren los sellos" hint={`El resto lo cubren accesorios, abecedarios y otros · real ${formatPct(base.partSellos)}`}>
            <Deslizador value={partV} onChange={setPartSellos} min={0.5} max={1} step={0.01} format={(v) => formatPct(v)} />
          </Control>
          <Control label="Ingresos Brutos" hint={params.supuestos.iibb ? 'Supuesto, falta el contador' : undefined}>
            <Deslizador value={fiscalV.iibbPct} onChange={setIibb} min={0} max={0.05} step={0.0025} format={(v) => formatPct(v, 2)} />
          </Control>
          <Control label="Impuesto al cheque" hint={params.supuestos.cheque ? 'Supuesto, falta el contador' : undefined}>
            <Deslizador value={fiscalV.chequePct} onChange={setCheque} min={0} max={0.02} step={0.001} format={(v) => formatPct(v, 1)} />
          </Control>
          <Control label="Reparto de los gastos" hint="Proporcional mantiene la escala de precios entre grupos">
            <Segmentado<RepartoFijos>
              valor={reparto}
              onChange={setReparto}
              opciones={[
                { valor: 'proporcional', label: 'Proporcional' },
                { valor: 'igual', label: 'Igual por sello' },
              ]}
            />
          </Control>
          <Control label="Redondeo del precio">
            <Segmentado<string>
              valor={String(redondeo)}
              onChange={(v) => setRedondeo(Number(v))}
              opciones={[
                { valor: '100', label: '$ 100' },
                { valor: '500', label: '$ 500' },
                { valor: '1000', label: '$ 1.000' },
              ]}
            />
          </Control>
        </div>
      </Panel>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Panel>
          <Stat
            label="Con los precios de hoy, ya con IVA"
            value={<span className={res.resumen.gananciaMesHoy < 0 ? 'text-red-300' : ''}>{formatArsCorto(res.resumen.gananciaMesHoy / partV)}</span>}
            hint="Ganancia del mes antes de Ganancias, estimada para todo Alcohn"
          />
        </Panel>
        <Panel>
          <Stat
            label="Con los precios sugeridos"
            value={formatArsCorto(res.resumen.gananciaMesSugerido / partV)}
            hint={`${difMes >= 0 ? '+' : '−'}${formatArsCorto(Math.abs(difMes / partV))} por mes`}
          />
        </Panel>
        <Panel>
          <Stat
            label="Suba promedio"
            value={formatPct(
              res.filas.reduce((s, f) => s + f.precioFinal * f.unidadesMes, 0) /
                Math.max(1, res.filas.reduce((s, f) => s + f.precioHoy * f.unidadesMes, 0)) -
                1,
              1,
            )}
            hint="Ponderada por lo que se vende de cada grupo"
          />
        </Panel>
        <Panel>
          <Stat
            label="IVA a pagar por mes"
            value={formatArsCorto(ivaAPagar)}
            hint={`Cobrás ${formatArsCorto(ivaDebito)} de IVA y tenés ${formatArsCorto(base.creditoIvaMes)} a favor (${formatPct(
              ivaDebito > 0 ? base.creditoIvaMes / ivaDebito : 0,
              0,
            )}). Pagás de verdad el ${formatPct(ventasSugeridas > 0 ? ivaAPagar / (ventasSugeridas / (1 + fiscalV.ivaVentasPct)) : 0, 1)} de la venta neta.`}
          />
        </Panel>
      </div>

      <Panel className="bg-amber-500/[0.05]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h3 className="text-[15px] font-medium">Lista nueva desde el {params.inicioRI.split('-').reverse().join('/')}</h3>
            <p className="mt-0.5 text-[13px] text-muted-foreground">
              Guarda todos los precios de abajo (sellos, medidas con precio propio, accesorios, abecedarios, redondos) y el
              envío por Correo con IVA. Se aplican solos ese día a las 00:00; hasta entonces la lista de hoy no cambia. Los
              pedidos ya cargados conservan su precio.
            </p>
            {enviosNuevos.length ? (
              <p className="mt-2 text-xs text-muted-foreground">
                Envío Correo con IVA:{' '}
                {enviosNuevos.map((e) => `${e.servicio.toLowerCase()} ${formatArs(e.costo)} → ${formatArs(e.nuevo)}`).join(' · ')}
              </p>
            ) : null}
            <div className="mt-3">
              {listaCargando ? (
                <span className="text-xs text-muted-foreground">Revisando…</span>
              ) : lista === undefined ? (
                <Estado tono="aviso">Falta crear la tabla de listas programadas en la base (migración pendiente).</Estado>
              ) : lista?.estado === 'programada' ? (
                <Estado tono="ok">
                  Lista programada el {new Date(lista.createdAt).toLocaleString('es-AR')} para el{' '}
                  {new Date(lista.vigenteDesde).toLocaleDateString('es-AR')}. Si cambiás algo, programala de nuevo y la reemplaza.
                </Estado>
              ) : lista?.estado === 'aplicada' ? (
                <Estado tono="ok">Lista aplicada el {new Date(lista.aplicadaAt ?? lista.vigenteDesde).toLocaleString('es-AR')}.</Estado>
              ) : lista?.estado === 'error' ? (
                <Estado tono="mal">No se pudo aplicar: {lista.error}</Estado>
              ) : (
                <Estado tono="neutro">Todavía no hay lista programada.</Estado>
              )}
            </div>
            {errorLista ? <p className="mt-2 text-xs text-red-300">{errorLista}</p> : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {lista?.estado === 'programada' && !confirmando ? (
              <Button type="button" variant="ghost" className="h-9 rounded-full px-4" onClick={() => void cancelar()}>
                Cancelar la programada
              </Button>
            ) : null}
            {confirmando ? (
              <>
                <Button type="button" variant="ghost" className="h-9 rounded-full px-4" onClick={() => setConfirmando(false)}>
                  Volver
                </Button>
                <Button type="button" className="h-9 rounded-full px-5" onClick={() => void programar()} disabled={programando}>
                  {programando ? 'Guardando…' : `Sí, usar estos precios desde el ${params.inicioRI.split('-').reverse().join('/')}`}
                </Button>
              </>
            ) : (
              <Button
                type="button"
                className="h-9 rounded-full px-5"
                onClick={() => setConfirmando(true)}
                disabled={!listaNueva || lista === undefined || listaCargando}
              >
                {lista?.estado === 'programada' ? 'Reemplazar con estos precios' : 'Programar esta lista'}
              </Button>
            )}
          </div>
        </div>
      </Panel>

      <Panel>
        <PanelTitle
          title="Precio por grupo"
          sub={`Costo de fabricación con los parámetros vigentes${fabDesde ? ` desde ${new Date(fabDesde).toLocaleDateString('es-AR')}` : ''} (promedio de las medidas del grupo)`}
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-2 text-left font-normal">Grupo</th>
                <th className="py-2 text-right font-normal">Sellos/mes</th>
                <th className="py-2 text-right font-normal">Fabricación</th>
                <th className="py-2 text-right font-normal">Gastos</th>
                <th className="py-2 text-right font-normal">Ganancia</th>
                <th className="py-2 text-right font-normal">Impuestos</th>
                <th className="py-2 text-right font-normal">Neto</th>
                <th className="py-2 text-right font-normal">Precio hoy</th>
                <th className="py-2 text-right font-medium text-foreground">Precio final (IVA inc.)</th>
                <th className="py-2 text-right font-normal">Link +{formatPct(params.recargoLinkPct)}</th>
              </tr>
            </thead>
            <tbody>
              {res.filas.map((f) => (
                <tr key={f.key} className="border-t border-white/[0.04]">
                  <td className="py-2">{f.label}</td>
                  <td className="py-2 text-right tabular-nums text-muted-foreground">{Math.round(f.unidadesMes)}</td>
                  <td className="py-2 text-right tabular-nums" title={`De ${formatArs(f.fabricacionMin)} a ${formatArs(f.fabricacionMax)}`}>
                    {formatArs(f.fabricacion)}
                  </td>
                  <td className="py-2 text-right tabular-nums">{formatArs(f.fijosPorSello)}</td>
                  <td className="py-2 text-right tabular-nums">{formatArs(f.gananciaPorSello)}</td>
                  <td className="py-2 text-right tabular-nums">{formatArs(f.impuestos)}</td>
                  <td className="py-2 text-right tabular-nums">{formatArs(f.precioNeto)}</td>
                  <td className="py-2 text-right tabular-nums text-muted-foreground">{formatArs(f.precioHoy)}</td>
                  <td className="py-2 text-right text-base font-semibold tabular-nums">
                    {formatArs(f.precioFinal)}
                    <span className={cn('ml-2 text-xs font-normal', f.diferenciaPct > 0 ? 'text-amber-300' : 'text-emerald-300')}>
                      {f.diferenciaPct >= 0 ? '+' : '−'}
                      {formatPct(Math.abs(f.diferenciaPct), 1)}
                    </span>
                  </td>
                  <td className="py-2 text-right tabular-nums text-muted-foreground">{formatArs(f.precioLink)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Con el precio de hoy, cada sello deja (después de fabricación, impuestos y su parte de gastos):{' '}
          {res.filas.map((f) => `${f.label.replace('Sellos ', '')} ${formatArsCorto(f.gananciaHoyPorSello)}`).join(' · ')}.
          La comisión de Openpay la cubre el recargo del link, por eso no entra en el precio de transferencia.
        </p>
      </Panel>

      {accesorios.length ? (
        <Panel>
          <PanelTitle
            title="Accesorios"
            sub="El precio sale de cuánto querés ganar por unidad: lo que te queda después del costo, Ingresos Brutos y cheque (sin IVA)"
          />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th className="py-2 text-left font-normal">Producto</th>
                  <th className="py-2 text-right font-normal">Costo</th>
                  <th className="py-2 text-right font-normal">Hoy te deja</th>
                  <th className="py-2 text-right font-normal">Ganancia por unidad</th>
                  <th className="py-2 text-right font-normal">Precio hoy</th>
                  <th className="py-2 text-right font-medium text-foreground">Precio final (IVA inc.)</th>
                  <th className="py-2 text-right font-normal">Link +{formatPct(params.recargoLinkPct)}</th>
                </tr>
              </thead>
              <tbody>
                {accesorios.map((a) => (
                  <tr key={a.key} className="border-t border-white/[0.04]">
                    <td className="py-2">{a.label}</td>
                    <td className="py-2 text-right tabular-nums">{formatArs(a.costo)}</td>
                    <td className="py-2 text-right tabular-nums text-muted-foreground">{formatArs(a.gananciaHoy)}</td>
                    <td className="py-2">
                      <MontoInput
                        className="ml-auto w-32"
                        ariaLabel={`Ganancia por unidad ${a.label}`}
                        value={a.ganancia}
                        onChange={(n) => setGananciaAcc((g) => ({ ...g, [a.key]: Math.max(0, n) }))}
                      />
                    </td>
                    <td className="py-2 text-right tabular-nums text-muted-foreground">{formatArs(a.precioHoy)}</td>
                    <td className="py-2 text-right font-semibold tabular-nums">
                      {formatArs(a.precioFinal)}
                      <span className={cn('ml-2 text-xs font-normal', a.diferenciaPct > 0 ? 'text-amber-300' : 'text-emerald-300')}>
                        {a.diferenciaPct >= 0 ? '+' : '−'}
                        {formatPct(Math.abs(a.diferenciaPct), 1)}
                      </span>
                    </td>
                    <td className="py-2 text-right tabular-nums text-muted-foreground">{formatArs(a.precioLink)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : null}

      {['Abecedarios', 'Sellos redondos'].map((grupo) => {
        const filas = otrosProductos.filter((f) => f.grupo === grupo);
        if (!filas.length) return null;
        return (
          <Panel key={grupo}>
            <PanelTitle
              title={grupo}
              sub="Costo con los parámetros vigentes · misma parte de gastos y ganancia por peso de precio que los sellos"
            />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="text-xs text-muted-foreground">
                  <tr>
                    <th className="py-2 text-left font-normal">Producto</th>
                    <th className="py-2 text-right font-normal">Costo</th>
                    <th className="py-2 text-right font-normal">Precio hoy</th>
                    <th className="py-2 text-right font-medium text-foreground">Precio final (IVA inc.)</th>
                    <th className="py-2 text-right font-normal">Link +{formatPct(params.recargoLinkPct)}</th>
                  </tr>
                </thead>
                <tbody>
                  {filas.map((f) => (
                    <tr key={f.label} className="border-t border-white/[0.04]">
                      <td className="py-2">{f.label}</td>
                      <td className="py-2 text-right tabular-nums">{formatArs(f.fabricacion)}</td>
                      <td className="py-2 text-right tabular-nums text-muted-foreground">{formatArs(f.precioHoy)}</td>
                      <td className="py-2 text-right font-semibold tabular-nums">
                        {formatArs(f.precioFinal)}
                        <span className={cn('ml-2 text-xs font-normal', f.diferenciaPct > 0 ? 'text-amber-300' : 'text-emerald-300')}>
                          {f.diferenciaPct >= 0 ? '+' : '−'}
                          {formatPct(Math.abs(f.diferenciaPct), 1)}
                        </span>
                      </td>
                      <td className="py-2 text-right tabular-nums text-muted-foreground">{formatArs(f.precioLink)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        );
      })}

      {otras.length ? (
        <Panel>
          <PanelTitle title="Medidas con precio propio" sub="Misma parte de gastos y ganancia que su grupo; cambia solo la fabricación" />
          <div className="grid gap-x-8 gap-y-1 sm:grid-cols-2 xl:grid-cols-3">
            {otras.map((o) => (
              <div key={`${o.ancho}x${o.largo}`} className="flex items-center justify-between gap-3 border-t border-white/[0.04] py-1.5 text-sm">
                <span>
                  {o.etiqueta || `${o.ancho}×${o.largo}`}
                  <span className="ml-2 text-xs text-muted-foreground">hoy {formatArsCorto(o.precioTransferencia)}</span>
                </span>
                <span className="font-medium tabular-nums">{formatArs(o.final)}</span>
              </div>
            ))}
          </div>
        </Panel>
      ) : null}
    </div>
  );
}
