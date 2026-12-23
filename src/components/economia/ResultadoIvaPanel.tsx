/**
 * Economía → «Resultado con IVA»: la hoja del mes como Responsable Inscripto (PLAN_ENERO_2027.md §5.2).
 * Desde el 2-ene-2027 es la real; los meses anteriores se pueden simular para comparar.
 */
import { useEffect, useMemo, useState } from 'react';
import { Estado, Panel, PanelTitle, Segmentado, Stat, formatArs, formatArsCorto, formatPct } from '@/components/economia/controlGastosUi';
import { cn } from '@/lib/utils/cn';
import type { MonthCostsBundle } from '@/lib/gastos/monthlyEconomiaCosts';
import { mesInicioRI, type ParametrosFiscales } from '@/lib/fiscal/parametrosFiscales';
import { calcularResultadoFiscal, type LineaFiscal, type VentasMesFiscal } from '@/lib/fiscal/resultadoFiscal';
import { proyectarGanancias } from '@/lib/fiscal/ganancias';
import { fetchCompras, type Compra } from '@/lib/supabase/services/fiscal.service';
import { COMPRAS_CHANGED_EVENT } from '@/components/gastos/ComprasCard';

export type MesFiscalBase = {
  key: string;
  label: string;
  ventas: VentasMesFiscal;
  fabricacion: number;
  regalosPruebasGarantias: number;
  bundle: MonthCostsBundle;
  /** Mes con cierre histórico (sin detalle de gastos): no se puede armar la hoja. */
  resumen: boolean;
  /** Costo del bronce consumido en el mes (sin IVA), para estimar su IVA a favor. */
  bronceNeto: number;
};

function rangoMes(mes: string): [string, string] {
  const [y, m] = mes.split('-').map(Number);
  const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [`${mes}-01`, `${mes}-${String(ultimo).padStart(2, '0')}`];
}

function Fila({ l, base, negativo = true }: { l: LineaFiscal; base: number; negativo?: boolean }) {
  return (
    <tr className="border-t border-white/[0.04]">
      <td className="py-1.5 pr-3">
        <span className="text-sm">{l.label}</span>
        {l.nota || l.ivaCredito ? (
          <span className="block text-xs text-muted-foreground">
            {[l.nota, l.ivaCredito ? `IVA a favor ${formatArsCorto(l.ivaCredito)}` : null].filter(Boolean).join(' · ')}
          </span>
        ) : null}
      </td>
      <td className="py-1.5 text-right tabular-nums">
        {negativo && l.monto ? '−' : ''}
        {formatArs(Math.abs(l.monto))}
      </td>
      <td className="w-16 py-1.5 text-right text-xs tabular-nums text-muted-foreground">{base > 0 ? formatPct(l.monto / base, 1) : ''}</td>
    </tr>
  );
}

function Total({ label, monto, base, fuerte }: { label: string; monto: number; base: number; fuerte?: boolean }) {
  return (
    <tr className={cn('border-t border-white/[0.12]', fuerte && 'text-base')}>
      <td className={cn('py-2 pr-3', fuerte ? 'font-semibold' : 'font-medium')}>{label}</td>
      <td className={cn('py-2 text-right tabular-nums', fuerte ? 'font-semibold' : 'font-medium', monto < 0 && 'text-red-300')}>
        {formatArs(monto)}
      </td>
      <td className="w-16 py-2 text-right text-xs tabular-nums text-muted-foreground">{base > 0 ? formatPct(monto / base, 1) : ''}</td>
    </tr>
  );
}

function Seccion({ titulo }: { titulo: string }) {
  return (
    <tr>
      <td colSpan={3} className="pt-4 pb-1 text-xs uppercase tracking-wide text-muted-foreground">
        {titulo}
      </td>
    </tr>
  );
}

export function ResultadoIvaPanel({
  meses,
  params,
  sinTabla,
  mesActual,
}: {
  meses: MesFiscalBase[];
  params: ParametrosFiscales;
  sinTabla: boolean;
  mesActual: string;
}) {
  const inicio = mesInicioRI(params);
  const elegibles = useMemo(() => meses.filter((m) => !m.resumen).sort((a, b) => b.key.localeCompare(a.key)), [meses]);
  const [mesSel, setMesSel] = useState<string>(() => {
    const actual = elegibles.find((m) => m.key === mesActual);
    // Antes de enero conviene ver el último mes cerrado simulado.
    const cerrado = elegibles.find((m) => m.key < mesActual);
    return (mesActual >= inicio ? actual?.key : cerrado?.key) ?? elegibles[0]?.key ?? mesActual;
  });
  const mes = elegibles.find((m) => m.key === mesSel) ?? elegibles[0];
  const esRealRI = !!mes && mes.key >= inicio;
  const [vista, setVista] = useState<'ri' | 'hoy'>('ri');
  const simular = !esRealRI && vista === 'ri';

  const [compras, setCompras] = useState<Compra[] | null>([]);
  useEffect(() => {
    if (!mes) return;
    let cancel = false;
    const cargar = () => {
      const [d, h] = rangoMes(mes.key);
      fetchCompras(d, h)
        .then((c) => !cancel && setCompras(c))
        .catch(() => !cancel && setCompras([]));
    };
    cargar();
    window.addEventListener(COMPRAS_CHANGED_EVENT, cargar);
    return () => {
      cancel = true;
      window.removeEventListener(COMPRAS_CHANGED_EVENT, cargar);
    };
  }, [mes]);

  const r = useMemo(() => {
    if (!mes) return null;
    return calcularResultadoFiscal({
      ventas: mes.ventas,
      fabricacion: mes.fabricacion,
      regalosPruebasGarantias: mes.regalosPruebasGarantias,
      bundle: mes.bundle,
      compras: (compras ?? []).map((c) => ({ total: c.total, iva: c.iva, facturaA: c.facturaA, enCostoPorItem: c.enCostoPorItem, esBronce: c.rubro === 'bronce' })),
      bronceNeto: mes.bronceNeto,
      params,
      esMesRI: esRealRI || simular,
      simular,
    });
  }, [mes, compras, params, esRealRI, simular]);

  const sinIva = useMemo(() => {
    if (!mes || esRealRI) return null;
    return calcularResultadoFiscal({
      ventas: mes.ventas,
      fabricacion: mes.fabricacion,
      regalosPruebasGarantias: mes.regalosPruebasGarantias,
      bundle: mes.bundle,
      compras: (compras ?? []).map((c) => ({ total: c.total, iva: c.iva, facturaA: c.facturaA, enCostoPorItem: c.enCostoPorItem, esBronce: c.rubro === 'bronce' })),
      bronceNeto: mes.bronceNeto,
      params,
      esMesRI: false,
    });
  }, [mes, compras, params, esRealRI]);

  const gan = useMemo(
    () => (r && r.esMesRI ? proyectarGanancias(r.resultadoAntesGanancias, r.sueldoDuenoMensual, params) : null),
    [r, params],
  );

  const aFavor = r
    ? [
        ...[...r.costosDirectos, ...r.estructura]
          .filter((l) => (l.ivaCredito ?? 0) > 0)
          .map((l) => ({ label: l.label, iva: l.ivaCredito ?? 0 })),
        ...(r.iva.creditoCompras > 0 ? [{ label: 'Compras con Factura A', iva: r.iva.creditoCompras }] : []),
        ...(r.iva.creditoBronceEstimado > 0
          ? [{ label: 'Bronce usado en el mes (estimado hasta cargar las compras)', iva: r.iva.creditoBronceEstimado }]
          : []),
        ...(r.iva.retenciones > 0 ? [{ label: 'Retenciones y percepciones', iva: r.iva.retenciones }] : []),
      ]
    : [];
  const totalAFavor = aFavor.reduce((s, a) => s + a.iva, 0);
  const totalPotencial = r ? r.ivaPotencial.reduce((s, x) => s + x.iva, 0) : 0;

  if (!mes || !r) {
    return (
      <Panel>
        <p className="text-sm text-muted-foreground">Todavía no hay meses con detalle de gastos.</p>
      </Panel>
    );
  }

  const base = r.ventaNeta;
  const resultadoFinal = r.resultadoAntesGanancias - (gan?.impuestoMensual ?? 0);

  return (
    <div className="space-y-4">
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[15px] font-medium">Resultado con IVA</h3>
            <p className="mt-0.5 text-[13px] text-muted-foreground">
              Todo sobre la venta neta (sin IVA). Desde el {params.inicioRI.split('-').reverse().join('/')} es el resultado real;
              los meses anteriores se pueden ver simulados con los precios que tenían.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {!esRealRI ? (
              <Segmentado<'ri' | 'hoy'>
                valor={vista}
                onChange={setVista}
                opciones={[
                  { valor: 'ri', label: 'Simulado con IVA' },
                  { valor: 'hoy', label: 'Como fue (sin IVA)' },
                ]}
              />
            ) : null}
            <select
              aria-label="Mes"
              className="h-9 rounded-lg bg-white/[0.06] px-3 text-sm outline-none"
              value={mes.key}
              onChange={(e) => setMesSel(e.target.value)}
            >
              {elegibles.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                  {m.key >= inicio ? '' : ' (simulable)'}
                </option>
              ))}
            </select>
          </div>
        </div>
        {sinTabla ? (
          <Estado tono="aviso" className="mt-3">
            Usando los parámetros por defecto (la tabla de parámetros fiscales todavía no está creada).
          </Estado>
        ) : null}
        {simular && sinIva ? (
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <Stat label="Como fue (sin IVA)" value={formatArsCorto(sinIva.resultadoAntesGanancias)} hint="Resultado del mes" />
            <Stat
              label="Mismos precios, con IVA"
              value={<span className={r.resultadoAntesGanancias < 0 ? 'text-red-300' : ''}>{formatArsCorto(r.resultadoAntesGanancias)}</span>}
              hint="Antes de Ganancias"
            />
            <Stat
              label="Diferencia"
              value={formatArsCorto(r.resultadoAntesGanancias - sinIva.resultadoAntesGanancias)}
              hint="Lo que se lleva el IVA y los impuestos nuevos"
            />
          </div>
        ) : null}
      </Panel>

      <div className="grid gap-4 xl:grid-cols-12 xl:items-start">
        <Panel className="xl:col-span-7">
          <table className="w-full text-sm">
            <tbody>
              <Seccion titulo="Ventas" />
              <tr>
                <td className="py-1.5 pr-3">
                  Cobrado a clientes (precio final)
                  <span className="block text-xs text-muted-foreground">{mes.ventas.sellos} sellos</span>
                </td>
                <td className="py-1.5 text-right tabular-nums">{formatArs(r.ventasFinal)}</td>
                <td />
              </tr>
              {r.esMesRI ? (
                <Fila l={{ key: 'iva', label: `IVA de las ventas, ${formatPct(params.ivaVentasPct, 1)} (es de ARCA)`, monto: r.ivaVentas }} base={0} />
              ) : null}
              <Total label="Venta neta" monto={r.ventaNeta} base={base} fuerte />

              <Seccion titulo="Costos directos (sin IVA)" />
              {r.costosDirectos.map((l) => (
                <Fila key={l.key} l={l} base={base} />
              ))}
              {r.impuestosVenta.length ? <Seccion titulo="Impuestos sobre la venta" /> : null}
              {r.impuestosVenta.map((l) => (
                <Fila key={l.key} l={l} base={base} />
              ))}
              <Total label="Margen de contribución" monto={r.margenContribucion} base={base} />

              <Seccion titulo="Gastos de estructura" />
              {r.estructura.map((l) => (
                <Fila key={l.key} l={l} base={base} />
              ))}
              <Total label="Resultado antes de Ganancias" monto={r.resultadoAntesGanancias} base={base} fuerte />
              {gan ? (
                <>
                  <Fila
                    l={{ key: 'ganancias', label: 'Ganancias proyectado (1/12 del año)', monto: gan.impuestoMensual, nota: 'aproximado' }}
                    base={base}
                  />
                  <Total label="Resultado final" monto={resultadoFinal} base={base} fuerte />
                </>
              ) : null}
            </tbody>
          </table>
          {compras === null ? (
            <p className="mt-3 text-xs text-muted-foreground">Las compras se suman cuando esté creada la tabla de compras.</p>
          ) : null}
        </Panel>

        <div className="space-y-4 xl:col-span-5">
          {r.esMesRI ? (
            <Panel>
              <PanelTitle title="IVA del mes" sub="No es gasto ni ganancia: se cobra para ARCA y se paga el mes siguiente" />
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">IVA cobrado en ventas (débito)</dt>
                  <dd className="tabular-nums">{formatArs(r.iva.debito)}</dd>
                </div>
                <div className="pt-2 text-xs uppercase tracking-wide text-muted-foreground">IVA a favor</div>
                {aFavor.map((a) => (
                  <div key={a.label} className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">− {a.label}</dt>
                    <dd className="tabular-nums">{formatArs(a.iva)}</dd>
                  </div>
                ))}
                {aFavor.length === 0 ? <p className="text-xs text-muted-foreground">Nada con Factura A este mes.</p> : null}
                <div className="flex justify-between gap-3 font-medium">
                  <dt>Total a favor</dt>
                  <dd className="tabular-nums">
                    {formatArs(totalAFavor)}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                      {r.iva.debito > 0 ? `${formatPct(totalAFavor / r.iva.debito, 1)} del IVA cobrado` : ''}
                    </span>
                  </dd>
                </div>
                <div className="flex justify-between gap-3 border-t border-white/[0.08] pt-2 font-medium">
                  <dt>{r.iva.saldo >= 0 ? 'A pagar a ARCA' : 'Saldo a favor'}</dt>
                  <dd className="tabular-nums">
                    {formatArs(Math.abs(r.iva.saldo))}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                      {r.ventaNeta > 0 ? `${formatPct(Math.max(0, r.iva.saldo) / r.ventaNeta, 1)} de la venta neta` : ''}
                    </span>
                  </dd>
                </div>
              </dl>
              {r.ivaPotencial.length ? (
                <div className="mt-4 rounded-2xl bg-white/[0.03] p-3">
                  <p className="text-[13px]">
                    Podrías sumar {formatArsCorto(totalPotencial)} más a favor
                    <span className="text-muted-foreground"> si estos gastos vinieran con Factura A (o el contador confirma que se recupera):</span>
                  </p>
                  <dl className="mt-2 space-y-1 text-xs">
                    {r.ivaPotencial.map((x) => (
                      <div key={x.key} className="flex justify-between gap-3">
                        <dt className="text-muted-foreground">{x.label}</dt>
                        <dd className="tabular-nums">{formatArs(x.iva)}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="mt-2 text-xs text-muted-foreground">Se marca en Gastos → IVA e impuestos → Gastos con Factura A.</p>
                </div>
              ) : null}
              {params.supuestos.ivaServiciosDigitales ? (
                <p className="mt-3 text-xs text-muted-foreground">
                  {params.rubrosFacturaA.publicidad || params.rubrosFacturaA.automatizaciones
                    ? 'El IVA de Meta, Google y las IA se toma como recuperable: supuesto, falta que lo confirme el contador.'
                    : 'El IVA de Meta, Google y servicios digitales se toma como no recuperable hasta que lo confirme el contador.'}
                </p>
              ) : null}
            </Panel>
          ) : null}

          {r.esMesRI ? (
            <Panel>
              <PanelTitle title="Plata para apartar" sub="Lo que entra pero no es tuyo: separalo para no gastarlo" />
              <p className="text-4xl font-semibold tabular-nums tracking-tight">
                {formatArsCorto(r.plataParaApartar + (gan?.impuestoMensual ?? 0))}
              </p>
              <dl className="mt-4 space-y-1.5 text-xs">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">IVA a pagar</dt>
                  <dd className="tabular-nums">{formatArsCorto(Math.max(0, r.iva.saldo))}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Ingresos Brutos + cheque</dt>
                  <dd className="tabular-nums">{formatArsCorto(r.plataParaApartar - Math.max(0, r.iva.saldo))}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Ganancias (1/12)</dt>
                  <dd className="tabular-nums">{formatArsCorto(gan?.impuestoMensual ?? 0)}</dd>
                </div>
              </dl>
            </Panel>
          ) : null}

          {gan ? (
            <Panel>
              <PanelTitle title="Ganancias proyectado" sub="Si todo el año fuera como este mes · aproximado, lo confirma el contador" />
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Resultado del año (×12)</dt>
                  <dd className="tabular-nums">{formatArsCorto(gan.resultadoAnual)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">+ Tu sueldo del año (no se descuenta)</dt>
                  <dd className="tabular-nums">{formatArsCorto(gan.sueldoDuenoAnual)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">− Deducciones personales</dt>
                  <dd className="tabular-nums">{formatArsCorto(gan.deducciones)}</dd>
                </div>
                <div className="flex justify-between gap-3 border-t border-white/[0.08] pt-2">
                  <dt className="text-muted-foreground">Ganancia imponible</dt>
                  <dd className="tabular-nums">{formatArsCorto(gan.gananciaImponible)}</dd>
                </div>
                <div className="flex justify-between gap-3 font-medium">
                  <dt>Impuesto del año</dt>
                  <dd className="tabular-nums">{formatArsCorto(gan.impuestoAnual)}</dd>
                </div>
                <div className="flex justify-between gap-3 text-muted-foreground">
                  <dt>Por mes · tasa efectiva</dt>
                  <dd className="tabular-nums">
                    {formatArsCorto(gan.impuestoMensual)} · {formatPct(gan.tasaEfectiva, 1)}
                  </dd>
                </div>
              </dl>
              {!params.sueldoDuenoNombre ? (
                <Estado tono="aviso" className="mt-3">
                  Elegí tu fila de sueldo en Gastos → IVA e impuestos.
                </Estado>
              ) : r.sueldoDuenoMensual === 0 ? (
                <Estado tono="aviso" className="mt-3">
                  No encontré «{params.sueldoDuenoNombre}» en los sueldos de este mes.
                </Estado>
              ) : null}
            </Panel>
          ) : null}
        </div>
      </div>
    </div>
  );
}
