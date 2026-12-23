/**
 * Gastos → «IVA e impuestos»: qué rubros traen Factura A y los parámetros con los que
 * Economía y la calculadora separan IVA, Ingresos Brutos, cheque, Openpay, autónomos y Ganancias.
 * Cada «Guardar» crea una versión nueva en `fiscal_parametros`.
 */
import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Estado, Panel, formatArsCorto } from '@/components/economia/controlGastosUi';
import { Grupo, MontoInput } from '@/components/gastos/GastosUi';
import { cn } from '@/lib/utils/cn';
import {
  RUBROS_IVA,
  type ParametrosFiscales,
  type SupuestoKey,
} from '@/lib/fiscal/parametrosFiscales';

type Props = {
  params: ParametrosFiscales;
  effectiveFrom: string | null;
  sinTabla: boolean;
  loading: boolean;
  /** Nombres de las filas de Sueldos del mes (para elegir cuál es el del dueño). */
  nombresSueldos: string[];
  onGuardar: (p: ParametrosFiscales) => Promise<void>;
};

function Pct({
  label,
  hint,
  value,
  onChange,
  supuesto,
}: {
  label: string;
  hint?: string;
  value: number;
  onChange: (v: number) => void;
  supuesto?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 py-1.5">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm">
          {label}
          {supuesto ? <span className="ml-2 text-xs text-amber-300/90">supuesto</span> : null}
        </p>
        {hint ? <p className="truncate text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      <MontoInput
        className="w-28 shrink-0"
        ariaLabel={label}
        prefijo="%"
        value={Math.round(value * 10000) / 100}
        onChange={(n) => onChange(n / 100)}
      />
    </div>
  );
}

function Pesos({ label, hint, value, onChange, supuesto }: { label: string; hint?: string; value: number; onChange: (v: number) => void; supuesto?: boolean }) {
  return (
    <div className="flex items-center gap-3 py-1.5">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm">
          {label}
          {supuesto ? <span className="ml-2 text-xs text-amber-300/90">supuesto</span> : null}
        </p>
        {hint ? <p className="truncate text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      <MontoInput className="w-40 shrink-0" ariaLabel={label} value={value} onChange={onChange} />
    </div>
  );
}

export function ImpuestosIvaCard({ params, effectiveFrom, sinTabla, loading, nombresSueldos, onGuardar }: Props) {
  const [abierto, setAbierto] = useState(false);
  const [draft, setDraft] = useState<ParametrosFiscales>(params);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setDraft(params), [params]);

  const cambiado = JSON.stringify(draft) !== JSON.stringify(params);
  const set = (patch: Partial<ParametrosFiscales>) => setDraft((d) => ({ ...d, ...patch }));
  const setSupuesto = (k: SupuestoKey, v: boolean) => setDraft((d) => ({ ...d, supuestos: { ...d.supuestos, [k]: v } }));
  const setGan = (patch: Partial<ParametrosFiscales['ganancias']>) =>
    setDraft((d) => ({ ...d, ganancias: { ...d.ganancias, ...patch } }));

  const supuestosActivos = (Object.entries(draft.supuestos) as Array<[SupuestoKey, boolean]>).filter(([, v]) => v);
  const etiquetaSupuesto: Record<SupuestoKey, string> = {
    iibb: 'Ingresos Brutos',
    cheque: 'impuesto al cheque',
    autonomos: 'autónomos',
    ganancias: 'deducciones de Ganancias',
    ivaServiciosDigitales: 'IVA de Meta, Google y servicios digitales',
  };

  const guardar = async () => {
    setGuardando(true);
    setError(null);
    try {
      await onGuardar(draft);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Panel>
      <button type="button" onClick={() => setAbierto((v) => !v)} className="flex w-full items-center justify-between gap-4 text-left">
        <div>
          <h3 className="text-[15px] font-medium">IVA e impuestos</h3>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            Qué gastos traen Factura A, Ingresos Brutos, cheque, Openpay, autónomos y Ganancias · se usan en Economía y en la
            calculadora de precios
            {effectiveFrom ? ` · vigentes desde ${new Date(effectiveFrom).toLocaleDateString('es-AR')}` : ''}
          </p>
          {supuestosActivos.length ? (
            <Estado tono="aviso" className="mt-2">
              Sin confirmar por el contador: {supuestosActivos.map(([k]) => etiquetaSupuesto[k]).join(', ')}.
            </Estado>
          ) : null}
        </div>
        <ChevronDown className={cn('size-5 shrink-0 text-muted-foreground transition-transform', abierto && 'rotate-180')} aria-hidden />
      </button>

      {abierto ? (
        <div className="mt-6 space-y-6">
          {sinTabla ? (
            <Estado tono="aviso">
              Falta crear la tabla en la base (migración pendiente): se muestran los valores por defecto y todavía no se pueden
              guardar cambios.
            </Estado>
          ) : null}

          <div className="grid gap-x-10 gap-y-2 md:grid-cols-2 xl:grid-cols-3">
            <Grupo titulo="Gastos con Factura A">
              <p className="pb-2 text-xs text-muted-foreground">
                En Gastos se carga lo que pagaste. Si el rubro trae Factura A, desde enero Economía separa el IVA (lo recuperás) y
                usa el monto sin IVA.
              </p>
              {RUBROS_IVA.map((r) => (
                <label key={r.key} className="flex cursor-pointer items-center justify-between gap-3 py-1.5 text-sm">
                  <span className="min-w-0 truncate">{r.label}</span>
                  <input
                    type="checkbox"
                    className="size-4 accent-amber-500"
                    checked={draft.rubrosFacturaA[r.key]}
                    onChange={(e) => set({ rubrosFacturaA: { ...draft.rubrosFacturaA, [r.key]: e.target.checked } })}
                  />
                </label>
              ))}
            </Grupo>

            <Grupo titulo="Impuestos y comisiones">
              <Pct
                label="IVA de las ventas"
                hint="Por el tipo de producto; gastos y compras siguen en 21 %"
                value={draft.ivaVentasPct}
                onChange={(v) => set({ ivaVentasPct: v })}
              />
              <Pct
                label="Ingresos Brutos"
                hint="Sobre la venta neta"
                value={draft.iibbPct}
                onChange={(v) => set({ iibbPct: v })}
                supuesto={draft.supuestos.iibb}
              />
              <Pct
                label="Impuesto al cheque"
                hint="Sobre lo cobrado (entra y sale de las cuentas)"
                value={draft.chequePct}
                onChange={(v) => set({ chequePct: v })}
                supuesto={draft.supuestos.cheque}
              />
              <Pct
                label="Comisión Openpay (sin IVA)"
                hint="6,99 % las 3 cuotas + 3 % acreditación a 10 días"
                value={draft.openpayComisionPct}
                onChange={(v) => set({ openpayComisionPct: v })}
              />
              <Pct
                label="Recargo del precio link"
                hint="Sobre el precio de transferencia"
                value={draft.recargoLinkPct}
                onChange={(v) => set({ recargoLinkPct: v })}
              />
              <Pct
                label="Ventas de la app cobradas por link"
                hint="Estimado; las de la web con Openpay se toman solas"
                value={draft.linkFueraWebPct}
                onChange={(v) => set({ linkFueraWebPct: v })}
              />
              <Pesos
                label="Autónomos por mes"
                hint="Reemplaza tu monotributo"
                value={draft.autonomosMensual}
                onChange={(v) => set({ autonomosMensual: v })}
                supuesto={draft.supuestos.autonomos}
              />
              <Pesos
                label="Monotributos de Juli y Fede"
                hint="Por mes · se usa al simular meses anteriores a enero"
                value={draft.monotributosEquipoMensual}
                onChange={(v) => set({ monotributosEquipoMensual: v })}
              />
            </Grupo>

            <Grupo titulo="Ganancias (proyección)">
              <div className="flex items-center gap-3 py-1.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">Tu sueldo en Gastos</p>
                  <p className="truncate text-xs text-muted-foreground">Para Ganancias no se descuenta: se suma de vuelta</p>
                </div>
                <select
                  aria-label="Fila de sueldo del dueño"
                  className="h-9 w-40 shrink-0 rounded-lg bg-white/[0.04] px-2 text-sm outline-none"
                  value={draft.sueldoDuenoNombre}
                  onChange={(e) => set({ sueldoDuenoNombre: e.target.value })}
                >
                  <option value="">Ninguno</option>
                  {[...new Set([draft.sueldoDuenoNombre, ...nombresSueldos].filter(Boolean))].map((nombre) => (
                    <option key={nombre} value={nombre}>
                      {nombre}
                    </option>
                  ))}
                </select>
              </div>
              <Pesos
                label="Ganancia no imponible"
                hint="Anual"
                value={draft.ganancias.gananciaNoImponible}
                onChange={(v) => setGan({ gananciaNoImponible: v })}
                supuesto={draft.supuestos.ganancias}
              />
              <Pesos
                label="Deducción especial (autónomo)"
                hint="Anual"
                value={draft.ganancias.deduccionEspecial}
                onChange={(v) => setGan({ deduccionEspecial: v })}
                supuesto={draft.supuestos.ganancias}
              />
              <Pesos
                label="Otras deducciones"
                hint="Anual: cargas de familia, etc."
                value={draft.ganancias.otrasDeducciones}
                onChange={(v) => setGan({ otrasDeducciones: v })}
              />
              <p className="pt-2 text-xs text-muted-foreground">
                Escala: {draft.ganancias.periodo}. Del 5 % hasta {formatArsCorto(draft.ganancias.tramos[1]?.desde ?? 0)} al 35 %
                desde {formatArsCorto(draft.ganancias.tramos[draft.ganancias.tramos.length - 1]?.desde ?? 0)}.
              </p>
            </Grupo>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl bg-white/[0.03] p-4">
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">Marcá lo que ya confirmó el contador:</p>
              <div className="flex flex-wrap gap-x-5 gap-y-1">
                {(Object.keys(etiquetaSupuesto) as SupuestoKey[]).map((k) => (
                  <label key={k} className="flex cursor-pointer items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      className="size-3.5 accent-emerald-500"
                      checked={!draft.supuestos[k]}
                      onChange={(e) => setSupuesto(k, !e.target.checked)}
                    />
                    {etiquetaSupuesto[k]}
                  </label>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-3">
              {error ? <span className="text-xs text-red-300">{error}</span> : null}
              {cambiado ? (
                <Button type="button" variant="ghost" className="h-9 rounded-full px-4" onClick={() => setDraft(params)}>
                  Descartar
                </Button>
              ) : null}
              <Button type="button" className="h-9 rounded-full px-5" onClick={guardar} disabled={!cambiado || guardando || sinTabla || loading}>
                {guardando ? 'Guardando…' : 'Guardar nueva versión'}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </Panel>
  );
}
