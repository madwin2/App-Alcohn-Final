'use client';

/**
 * Panel derecho del editor de muestras: datos del cliente, medidas con precio
 * y chequeo de fresa de cada una, lista de lugares a corregir y el botón para
 * generar la muestra.
 */
import { useState } from 'react';
import { CheckCircle2, ChevronDown, ExternalLink, Info, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils/cn';
import { FRESA_FINA } from '@/lib/fresa/config';
import { groupDetail, groupTitle, mm, SEVERITY_DOT, SEVERITY_LABEL } from '@/lib/fresa/textos';
import type { ImageCheckResult } from '@/lib/fresa/raster/checkImage';
import type { MedidaAlternativaCm } from '@/lib/utils/mockupPipeline';
import { formatArs } from './generarMuestra';
import type { MuestraMeta } from './muestrasStore';
import { MATERIALES_MUESTRA, PRODUCTOS_MUESTRA } from './catalogoMuestras';

export interface MedidaCheck {
  result: ImageCheckResult | null;
  /** Hay un chequeo corriendo o el resultado es de una versión vieja del dibujo. */
  pending: boolean;
  error?: string;
}

interface Props {
  meta: MuestraMeta;
  onMeta: (patch: Partial<MuestraMeta>) => void;
  medidas: MedidaAlternativaCm[];
  precios: Array<number | null>;
  checks: MedidaCheck[];
  /** Lado largo (mm) desde el que sale sin graves; `Infinity` = ni al tope. */
  minLado: { mm: number | null; running: boolean } | null;
  highlightGroupId: string | null;
  onPickGroup: (id: string) => void;
  generating: string | null;
  onGenerar: () => void;
  onNueva: () => void;
  disabled: boolean;
}

function FresaBadge({ check, idle }: { check: MedidaCheck | undefined; idle: boolean }) {
  if (idle) return null;
  if (!check || (check.pending && !check.result)) {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
        <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
        chequeando
      </span>
    );
  }
  if (check.error) return <span className="text-[10px] text-destructive">sin chequeo</span>;
  const r = check.result;
  if (!r) return <span className="text-[10px] text-muted-foreground">—</span>;
  const { alta, media } = r.counts;
  const pct = r.rellenoPct.alta + r.rellenoPct.media;
  return (
    <span
      className={cn('inline-flex items-center gap-1 text-[10px] tabular-nums', check.pending && 'opacity-60')}
      title={
        alta === 0 && media === 0
          ? 'La fresa pasa por todos lados'
          : `${alta} lugar${alta === 1 ? '' : 'es'} grave${alta === 1 ? '' : 's'}, ${media} que se nota${media === 1 ? '' : 'n'}. El % es la parte del dibujo que se rellena (baja al agrandar).`
      }
    >
      {alta === 0 && media === 0 ? (
        <>
          <CheckCircle2 className="h-3 w-3 text-emerald-400" aria-hidden />
          <span className="text-emerald-300">sale bien</span>
        </>
      ) : (
        <span className={cn('font-semibold', alta > 0 ? 'text-rose-400' : 'text-amber-300')}>
          se rellena {pct < 0.1 ? '<0,1' : mm(pct, pct < 10 ? 1 : 0)} %
        </span>
      )}
    </span>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        'rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors',
        on ? 'bg-foreground text-background' : 'bg-white/[0.06] text-muted-foreground hover:bg-white/[0.1] hover:text-foreground',
      )}
    >
      {children}
    </button>
  );
}

const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

export function MuestraPanel(props: Props) {
  const { meta, onMeta, medidas, checks } = props;
  const active = Math.min(meta.medidaActiva, Math.max(0, medidas.length - 1));
  const activeCheck = checks[active];
  const r = activeCheck?.result ?? null;
  const [verProductos, setVerProductos] = useState(meta.productos.length > 0);


  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
      <div className="grid shrink-0 grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label htmlFor="muestra-nombre" className="text-[11px] text-muted-foreground">
            Nombre
          </Label>
          <Input
            id="muestra-nombre"
            className="h-8 border-white/10 bg-black/20 text-sm"
            value={meta.nombre}
            onChange={(e) => onMeta({ nombre: e.target.value })}
            placeholder="La IA sugiere uno"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="muestra-wa" className="text-[11px] text-muted-foreground">
            WhatsApp
          </Label>
          <Input
            id="muestra-wa"
            className="h-8 border-white/10 bg-black/20 text-sm"
            value={meta.whatsapp}
            onChange={(e) => onMeta({ whatsapp: e.target.value })}
            placeholder="+54 9 …"
            title="Se guarda con la muestra. Por ahora no se le manda nada al cliente."
          />
        </div>
      </div>

      <div className="shrink-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-0.5 text-[11px] text-muted-foreground">Materiales</span>
          {MATERIALES_MUESTRA.map((m) => (
            <Chip key={m.id} on={meta.materiales.includes(m.id)} onClick={() => onMeta({ materiales: toggle(meta.materiales, m.id) })}>
              {m.label}
            </Chip>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setVerProductos((v) => !v)}
          className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
        >
          <ChevronDown className={cn('h-3 w-3 transition-transform', !verProductos && '-rotate-90')} aria-hidden />
          En productos{meta.productos.length ? ` · ${meta.productos.length} elegido${meta.productos.length === 1 ? '' : 's'}` : ''}
        </button>
        {verProductos ? (
          <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg bg-black/15 p-1.5">
            {PRODUCTOS_MUESTRA.map((g) => (
              <div key={g.grupo} className="flex flex-wrap items-center gap-1">
                <span className="w-full text-[10px] text-muted-foreground/80">{g.grupo}</span>
                {g.productos.map((pr) => (
                  <Chip key={pr.id} on={meta.productos.includes(pr.id)} onClick={() => onMeta({ productos: toggle(meta.productos, pr.id) })}>
                    {pr.label}
                  </Chip>
                ))}
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <div className="shrink-0 space-y-2 rounded-xl border border-white/[0.08] bg-white/[0.04] p-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-foreground/90">Medidas</p>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onMeta({ medidaModo: 'estandar' })}
              className={cn(
                'rounded-full px-2 py-0.5 text-[10px] font-medium',
                meta.medidaModo === 'estandar' ? 'bg-foreground text-background' : 'bg-white/[0.06] text-muted-foreground',
              )}
              title="Lado largo de 4, 6 y 8 cm"
            >
              4 · 6 · 8
            </button>
            <button
              type="button"
              onClick={() => onMeta({ medidaModo: 'ancho' })}
              className={cn(
                'rounded-full px-2 py-0.5 text-[10px] font-medium',
                meta.medidaModo === 'ancho' ? 'bg-foreground text-background' : 'bg-white/[0.06] text-muted-foreground',
              )}
              title="Un ancho a medida, con una opción 1 cm más chica y una 1 cm más grande"
            >
              Ancho
            </button>
            {meta.medidaModo === 'ancho' ? (
              <Input
                aria-label="Ancho en centímetros"
                className="h-6 w-14 border-white/10 bg-black/20 px-1.5 text-center text-xs tabular-nums"
                inputMode="decimal"
                value={meta.anchoCm}
                onChange={(e) => onMeta({ anchoCm: e.target.value })}
                placeholder="cm"
              />
            ) : null}
          </div>
        </div>
        <ul className="space-y-1">
          {medidas.map((m, i) => {
            const isActive = i === active;
            return (
              <li
                key={`${m.label}-${i}`}
                className={cn(
                  'flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors',
                  isActive ? 'bg-white/[0.1] ring-1 ring-white/20' : 'hover:bg-white/[0.05]',
                )}
                onClick={() => onMeta({ medidaActiva: i })}
                title="Clic: ver el chequeo de fresa a esta medida"
              >
                <Checkbox
                  checked={meta.enviar[i] !== false}
                  onClick={(e) => e.stopPropagation()}
                  onCheckedChange={(v) => {
                    const next = medidas.map((_, k) => meta.enviar[k] !== false);
                    next[i] = v === true;
                    onMeta({ enviar: next });
                  }}
                  aria-label={`Mandar ${m.label} al cliente`}
                  title="Mandar esta medida al cliente"
                />
                <span className="min-w-0 flex-1">
                  <span className="font-medium tabular-nums">{m.label}</span>
                  <span className="text-muted-foreground">
                    {' '}
                    — {props.precios[i] != null ? formatArs(props.precios[i]!) : 'sin cotización'}
                  </span>
                </span>
                <FresaBadge check={checks[i]} idle={props.disabled && !checks[i]?.result} />
              </li>
            );
          })}
        </ul>
        {props.minLado && !props.disabled ? (
          <p className="px-1 text-[10px] leading-snug text-muted-foreground">
            {props.minLado.running ? (
              <span className="inline-flex items-center gap-1">
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                Buscando desde qué medida sale sin graves…
              </span>
            ) : props.minLado.mm == null ? null : !Number.isFinite(props.minLado.mm) ? (
              <span className="text-rose-300">
                Ni a 15 cm sale sin graves. Corregilo, o generá igual: en la muestra lo pintado sale rellenado.
              </span>
            ) : (
              <>
                Sin graves desde <span className="font-semibold text-foreground">{mm(props.minLado.mm / 10, 1)} cm</span> de lado largo
                (así como está el dibujo).
              </>
            )}
          </p>
        ) : null}
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.03]">
        <div className="shrink-0 border-b border-white/[0.06] px-2.5 py-2">
          <p className="text-xs font-medium text-foreground/90">
            Fresa a {medidas[active]?.label ?? '—'}
            {activeCheck?.pending ? <Loader2 className="ml-1.5 inline h-3 w-3 animate-spin text-muted-foreground" aria-hidden /> : null}
          </p>
          <p className="mt-0.5 text-[10px] leading-snug text-muted-foreground">
            Pintado: lo que la fresa no saca (rojo grave, naranja se nota). En la muestra sale rellenado. Con repaso: espacios desde{' '}
            {mm(FRESA_FINA.markLimits!.gapOkMm)} mm, ojos desde {mm(FRESA_FINA.markLimits!.eyeOkMm)} mm.
          </p>
          {r?.lowResolution ? (
            <p className="mt-1 flex items-start gap-1 text-[10px] leading-snug text-amber-300">
              <Info className="mt-px h-3 w-3 shrink-0" aria-hidden />
              La imagen tiene poca resolución para esta medida ({mm(r.docMmPerPx, 3)} mm por píxel): el chequeo es aproximado.
            </p>
          ) : null}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-1.5 py-1.5">
          {activeCheck?.error ? (
            <p className="px-1 py-2 text-xs text-destructive">No se pudo chequear: {activeCheck.error}</p>
          ) : !r ? (
            <p className="px-1 py-2 text-xs text-muted-foreground">{props.disabled ? 'Cargá un logo para chequearlo.' : 'Chequeando…'}</p>
          ) : r.groups.length === 0 ? (
            <p className="flex items-center gap-1.5 px-1 py-2 text-xs text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
              Sale bien a esta medida: la fresa pasa por todos lados.
            </p>
          ) : (
            <ol className="space-y-1">
              {r.groups.map((g, idx) => (
                <li key={g.id}>
                  <button
                    type="button"
                    onClick={() => props.onPickGroup(g.id)}
                    className={cn(
                      'flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left transition-colors',
                      props.highlightGroupId === g.id ? 'bg-white/[0.1]' : 'hover:bg-white/[0.05]',
                    )}
                    title={SEVERITY_LABEL[g.severity]}
                  >
                    <span
                      className={cn(
                        'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-semibold text-white',
                        SEVERITY_DOT[g.severity],
                      )}
                    >
                      {idx + 1}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-medium">{groupTitle(g)}</span>
                      <span className="block text-[10px] leading-snug text-muted-foreground">{groupDetail(g, FRESA_FINA)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>

      {meta.resultado ? (
        <div className="shrink-0 space-y-2 rounded-xl border border-emerald-400/20 bg-emerald-400/[0.06] p-2.5">
          <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-200">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
            Muestra generada{meta.resultado.medidaLabel ? ` a ${meta.resultado.medidaLabel}` : ''}
            {meta.resultado.whatsappAviso === 'enviado'
              ? ' y mandada por WhatsApp'
              : meta.resultado.whatsappAviso === 'error'
                ? ' (no se pudo mandar por WhatsApp)'
                : ''}
          </p>
          <div className="grid max-h-44 grid-cols-3 gap-1.5 overflow-y-auto">
            {(meta.resultado.muestras?.length
              ? meta.resultado.muestras
              : [
                  { id: 'cuero', label: 'Cuero', url: meta.resultado.mockupCueroUrl, noEntra: false },
                  { id: 'madera', label: 'Madera', url: meta.resultado.mockupMaderaUrl, noEntra: false },
                ]
            ).map((mu) =>
              mu.url ? (
                <a key={mu.id} href={mu.url} target="_blank" rel="noreferrer" className="group block" title={mu.noEntra ? 'A esta medida no entra en el producto' : mu.label}>
                  <img src={mu.url} alt={`Muestra: ${mu.label}`} className="aspect-[3/2] w-full rounded-md object-cover" loading="lazy" />
                  <span className="mt-0.5 flex items-center gap-0.5 truncate text-[10px] text-muted-foreground group-hover:text-foreground">
                    {mu.noEntra ? <span className="text-amber-300">no entra · </span> : null}
                    {mu.label}
                    <ExternalLink className="h-2.5 w-2.5 shrink-0" aria-hidden />
                  </span>
                </a>
              ) : null,
            )}
          </div>
          <Button type="button" variant="outline" size="sm" className="h-8 w-full text-xs" onClick={props.onNueva}>
            Nueva muestra
          </Button>
        </div>
      ) : null}

      <div className="shrink-0 space-y-1.5">
        {r && (r.counts.alta > 0 || r.counts.media > 0) && !props.generating ? (
          <p className="px-1 text-[10px] leading-snug text-muted-foreground">
            A {medidas[active]?.label} la fresa no saca el {mm(r.rellenoPct.alta + r.rellenoPct.media, 1)} % del dibujo: en la muestra
            se ve rellenado, como va a quedar el sello.
          </p>
        ) : null}
        {props.generating ? (
          <div className="flex h-10 items-center justify-center gap-2 rounded-lg border border-primary/30 bg-black/25 text-sm">
            <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden />
            {props.generating}
          </div>
        ) : (
          <Button
            type="button"
            className="h-10 w-full rounded-lg text-sm font-medium"
            disabled={
              props.disabled ||
              !medidas.some((_, i) => meta.enviar[i] !== false) ||
              meta.materiales.length + meta.productos.length === 0
            }
            onClick={props.onGenerar}
            title="Las imágenes se arman a la medida marcada en la lista (clic en una medida para cambiarla)"
          >
            {meta.resultado ? 'Generar otra vez' : 'Generar muestra'} a {medidas[active]?.label ?? '—'}
          </Button>
        )}
      </div>
    </div>
  );
}
