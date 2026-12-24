/**
 * Gastos → «Compras e insumos»: cada compra se carga al hacerla, con o sin Factura A.
 * Las de insumos que ya están en el costo por ítem (bronce, packaging, mangos…) solo suman crédito de IVA;
 * el resto entra en Economía como gasto (sin IVA si vino con Factura A).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Estado, Panel, PanelTitle, formatArsCorto } from '@/components/economia/controlGastosUi';
import { BotonQuitar, MontoInput } from '@/components/gastos/GastosUi';
import {
  RUBROS_COMPRA,
  deleteCompra,
  fetchCompras,
  insertCompra,
  type Compra,
  type RubroCompra,
} from '@/lib/supabase/services/fiscal.service';
import { todayArgentinaDateKey } from '@/lib/utils/argentinaDate';

export const COMPRAS_CHANGED_EVENT = 'alcohn-compras-changed';

function rangoMes(mes: string): [string, string] {
  const [y, m] = mes.split('-').map(Number);
  const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [`${mes}-01`, `${mes}-${String(ultimo).padStart(2, '0')}`];
}

function nuevaVacia(m: string) {
  const hoy = todayArgentinaDateKey();
  return {
    fecha: hoy.startsWith(m) ? hoy : `${m}-01`,
    proveedor: '',
    rubro: 'insumos_fabricacion' as RubroCompra,
    descripcion: '',
    total: 0,
    facturaA: true,
    iva: 0,
    ivaManual: false,
  };
}

const inputCls = 'h-9 rounded-lg bg-white/[0.04] px-3 text-sm outline-none focus:ring-1 focus:ring-white/20';

export function ComprasCard({ mes, etiquetaMes }: { mes: string; etiquetaMes: string }) {
  const [compras, setCompras] = useState<Compra[] | null>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState(() => nuevaVacia(mes));
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const [desde, hasta] = rangoMes(mes);
      setCompras(await fetchCompras(desde, hasta));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [mes]);

  useEffect(() => {
    void cargar();
    setForm(nuevaVacia(mes));
  }, [cargar, mes]);

  // IVA sugerido 21 % del neto (total ÷ 1,21), editable para facturas con 10,5 % u otros conceptos.
  const ivaSugerido = Math.round((form.total - form.total / 1.21) * 100) / 100;
  const iva = form.facturaA ? (form.ivaManual ? form.iva : ivaSugerido) : 0;
  const rubroDef = RUBROS_COMPRA.find((r) => r.key === form.rubro)!;

  const totales = useMemo(() => {
    const list = compras ?? [];
    return {
      total: list.reduce((s, c) => s + c.total, 0),
      iva: list.reduce((s, c) => s + c.iva, 0),
    };
  }, [compras]);

  const agregar = async () => {
    if (!form.proveedor.trim() || !(form.total > 0)) {
      setError('Completá proveedor y total.');
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      await insertCompra({
        fecha: form.fecha,
        proveedor: form.proveedor,
        rubro: form.rubro,
        descripcion: form.descripcion || null,
        total: form.total,
        facturaA: form.facturaA,
        iva,
        enCostoPorItem: rubroDef.enCosto,
      });
      setForm(nuevaVacia(mes));
      await cargar();
      window.dispatchEvent(new CustomEvent(COMPRAS_CHANGED_EVENT));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setGuardando(false);
    }
  };

  const quitar = async (id: string) => {
    try {
      await deleteCompra(id);
      await cargar();
      window.dispatchEvent(new CustomEvent(COMPRAS_CHANGED_EVENT));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Panel>
      <PanelTitle
        title="Compras e insumos"
        sub={`Cada compra de ${etiquetaMes}, con o sin Factura A · el IVA de las Factura A se recupera`}
        right={
          <div className="text-right">
            <span className="text-lg font-semibold tabular-nums">{formatArsCorto(totales.total)}</span>
            {totales.iva > 0 ? <p className="text-xs text-muted-foreground">IVA a favor {formatArsCorto(totales.iva)}</p> : null}
          </div>
        }
      />

      {compras === null ? (
        <Estado tono="aviso">Falta crear la tabla de compras en la base (migración pendiente).</Estado>
      ) : (
        <>
          <div className="grid gap-2 rounded-2xl bg-white/[0.03] p-3 max-md:grid-cols-1 sm:grid-cols-12">
            <input type="date" aria-label="Fecha" className={`${inputCls} sm:col-span-3`} value={form.fecha} onChange={(e) => setForm({ ...form, fecha: e.target.value })} />
            <input aria-label="Proveedor" placeholder="Proveedor" className={`${inputCls} sm:col-span-4`} value={form.proveedor} onChange={(e) => setForm({ ...form, proveedor: e.target.value })} />
            <select aria-label="Rubro" className={`${inputCls} sm:col-span-5`} value={form.rubro} onChange={(e) => setForm({ ...form, rubro: e.target.value as RubroCompra })}>
              {RUBROS_COMPRA.map((r) => (
                <option key={r.key} value={r.key}>
                  {r.label}
                </option>
              ))}
            </select>
            <input aria-label="Detalle" placeholder="Detalle (opcional)" className={`${inputCls} sm:col-span-5`} value={form.descripcion} onChange={(e) => setForm({ ...form, descripcion: e.target.value })} />
            <MontoInput className="sm:col-span-3" ariaLabel="Total pagado" value={form.total} onChange={(n) => setForm({ ...form, total: n })} />
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" className="size-4 accent-amber-500" checked={form.facturaA} onChange={(e) => setForm({ ...form, facturaA: e.target.checked })} />
              Factura A
            </label>
            <div className="sm:col-span-2">
              <MontoInput
                ariaLabel="IVA de la factura"
                prefijo="IVA"
                disabled={!form.facturaA}
                value={iva}
                onChange={(n) => setForm({ ...form, iva: n, ivaManual: true })}
              />
            </div>
            <p className="text-xs text-muted-foreground sm:col-span-9 sm:self-center">
              {rubroDef.enCosto
                ? 'Ya está en el costo de cada sello: no se resta otra vez, solo suma IVA a favor.'
                : 'Entra en Economía como gasto del mes.'}
              {form.facturaA ? ' IVA sugerido 21 %; cambialo si la factura dice otro.' : ''}
            </p>
            <Button type="button" className="h-9 gap-1.5 rounded-full sm:col-span-3" onClick={agregar} disabled={guardando}>
              <Plus className="size-4" aria-hidden />
              {guardando ? 'Guardando…' : 'Agregar compra'}
            </Button>
          </div>

          {error ? <p className="mt-2 text-xs text-red-300">{error}</p> : null}

          <div className="mt-4 divide-y divide-white/[0.04]">
            {loading ? (
              <p className="py-2 text-sm text-muted-foreground">Cargando…</p>
            ) : compras.length === 0 ? (
              <p className="py-2 text-sm text-muted-foreground">Sin compras cargadas este mes.</p>
            ) : (
              compras.map((c) => (
                <div key={c.id} className="flex items-center gap-3 py-2 text-sm">
                  <span className="w-20 shrink-0 tabular-nums text-muted-foreground">{c.fecha.slice(8, 10)}/{c.fecha.slice(5, 7)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{c.proveedor}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {RUBROS_COMPRA.find((r) => r.key === c.rubro)?.label ?? c.rubro}
                      {c.descripcion ? ` · ${c.descripcion}` : ''}
                      {c.facturaA ? ` · Factura A, IVA ${formatArsCorto(c.iva)}` : ' · sin Factura A'}
                    </p>
                  </div>
                  <span className="shrink-0 tabular-nums">{formatArsCorto(c.total)}</span>
                  <div className="w-6 shrink-0">
                    <BotonQuitar onClick={() => void quitar(c.id)} label="Quitar compra" />
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </Panel>
  );
}
