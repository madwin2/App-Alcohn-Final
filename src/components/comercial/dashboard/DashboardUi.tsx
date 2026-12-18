/**
 * Piezas visuales del dashboard de Comercial. Misma estética que Economía/Gastos (controlGastosUi):
 * superficies sólidas, números grandes, bronce para lo comercial.
 * Paletas validadas con el validador de dataviz sobre fondo #0a0a0a (2026-12-03):
 *  - Resultado del chat (ordinal, un solo tono bronce): monotónica, contraste del extremo 2,8:1.
 *  - Quién atendió (categórica, 3 tonos): daltonismo ΔE ≥ 12,8, visión normal ΔE ≥ 19,4.
 */
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';
import type { Atencion, ResultadoChat } from '@/lib/comercial/dashboard';

export const COLOR_RESULTADO: Record<ResultadoChat, string> = {
  un_mensaje: '#7d4d2a',
  dos_tres: '#a35a24',
  charlo: '#cf6f2a',
  mockup: '#f29a4a',
  compro: '#f6d08b',
};

export const COLOR_ATENCION: Record<Atencion, string> = {
  francisco: '#338ced',
  mixto: '#e76624',
  chicos: '#00a888',
  sin_respuesta: 'rgba(255,255,255,0.22)',
};

export const formatPctCorto = (v: number | null, d = 0) =>
  v == null ? '—' : `${new Intl.NumberFormat('es-AR', { maximumFractionDigits: d, minimumFractionDigits: d }).format(v * 100)} %`;

export const formatNum = (v: number) => new Intl.NumberFormat('es-AR').format(Math.round(v));

/** Número grande con etiqueta y una línea de contexto. */
export function Kpi({
  label,
  value,
  hint,
  destacado,
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  destacado?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('min-w-0 rounded-2xl bg-white/[0.035] px-4 py-3.5', destacado && 'bg-[#e0812f]/[0.09]', className)}>
      <p className="text-[12px] text-muted-foreground">{label}</p>
      <p className={cn('mt-1 truncate text-2xl font-semibold tabular-nums tracking-tight text-foreground', destacado && 'text-[#f6c46b]')}>
        {value}
      </p>
      {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export type Segmento = { key: string; label: string; valor: number; color: string };

/**
 * Barra apilada al 100 % con separación de 2 px entre segmentos y tooltip por segmento.
 * Los segmentos en 0 no se dibujan.
 */
export function BarraApilada({ segmentos, alto = 'h-3', className }: { segmentos: Segmento[]; alto?: string; className?: string }) {
  const total = segmentos.reduce((s, x) => s + x.valor, 0);
  if (total <= 0) return <div className={cn('w-full rounded-full bg-white/[0.05]', alto, className)} />;
  return (
    <div className={cn('flex w-full gap-[2px] overflow-hidden rounded-full', alto, className)} role="img"
      aria-label={segmentos.map((s) => `${s.label}: ${s.valor}`).join(', ')}>
      {segmentos
        .filter((s) => s.valor > 0)
        .map((s) => (
          <div
            key={s.key}
            className="h-full transition-[flex-grow] duration-500 first:rounded-l-full last:rounded-r-full hover:brightness-125"
            style={{ flexGrow: s.valor, flexBasis: 0, backgroundColor: s.color, minWidth: 3 }}
            title={`${s.label}: ${formatNum(s.valor)} (${formatPctCorto(s.valor / total)})`}
          />
        ))}
    </div>
  );
}

export function Leyenda({ items, className }: { items: Array<{ key: string; label: string; color: string }>; className?: string }) {
  return (
    <div className={cn('flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground', className)}>
      {items.map((i) => (
        <span key={i.key} className="inline-flex items-center gap-1.5">
          <span className="size-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: i.color }} aria-hidden />
          {i.label}
        </span>
      ))}
    </div>
  );
}

/** Embudo horizontal: cada paso con su número y el % respecto del anterior. */
export function Embudo({ pasos }: { pasos: Array<{ label: string; valor: number; nota?: string }> }) {
  const max = Math.max(1, ...pasos.map((p) => p.valor));
  return (
    <div className="flex flex-col gap-2.5">
      {pasos.map((p, i) => {
        const prev = i > 0 ? pasos[i - 1].valor : null;
        return (
          <div key={p.label} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3">
            <span className="truncate text-[13px] text-muted-foreground">{p.label}</span>
            <div className="h-6 rounded-md bg-white/[0.04]">
              <div
                className="flex h-full items-center rounded-md bg-gradient-to-r from-[#8a4a1c] to-[#e0812f] px-2 text-xs font-semibold tabular-nums text-white transition-[width] duration-700"
                style={{ width: `${Math.max(p.valor > 0 ? 6 : 0, (p.valor / max) * 100)}%` }}
                title={`${p.label}: ${formatNum(p.valor)}`}
              >
                {p.valor > 0 ? formatNum(p.valor) : ''}
              </div>
            </div>
            <span className="w-24 text-right text-xs tabular-nums text-muted-foreground">
              {prev != null ? `${formatPctCorto(prev > 0 ? p.valor / prev : null, 1)} ${p.nota ?? ''}` : p.nota ?? ''}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function SeccionTitulo({ titulo, sub, right }: { titulo: string; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-lg font-semibold tracking-tight text-foreground">{titulo}</h2>
        {sub ? <p className="mt-0.5 max-w-3xl text-[13px] text-muted-foreground">{sub}</p> : null}
      </div>
      {right}
    </div>
  );
}

export function AvisoError({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl bg-red-500/10 px-4 py-3 text-sm text-red-300">{children}</div>;
}

// ─── Piezas compactas (vista de una pantalla) ─────────────────────────────

/** KPI chico para la tira superior: etiqueta, número, una línea y (opcional) un minigráfico. */
export function MiniKpi({
  label,
  value,
  hint,
  destacado,
  malo,
  children,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  destacado?: boolean;
  malo?: boolean;
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col rounded-xl bg-white/[0.035] px-3 py-2.5',
        destacado && 'bg-[#e0812f]/[0.09]',
        malo && 'bg-red-500/[0.08]',
      )}
    >
      <p className="truncate text-[11px] text-muted-foreground">{label}</p>
      <p className={cn('truncate text-xl font-semibold leading-tight tabular-nums tracking-tight', destacado && 'text-[#f6c46b]', malo && 'text-red-300')}>
        {value}
      </p>
      {hint ? <p className="truncate text-[11px] text-muted-foreground">{hint}</p> : null}
      {children ? <div className="mt-1">{children}</div> : null}
    </div>
  );
}

/** Minigráfico de línea (2 px) con tooltip por día. */
export function Sparkline({
  puntos,
  formato = formatNum,
  className,
}: {
  puntos: Array<{ fecha: string; valor: number }>;
  formato?: (v: number) => string;
  className?: string;
}) {
  if (puntos.length < 2) return <div className={cn('h-7', className)} />;
  const W = 100;
  const H = 28;
  const max = Math.max(1, ...puntos.map((p) => p.valor));
  const x = (i: number) => (i / (puntos.length - 1)) * W;
  const y = (v: number) => H - 2 - (v / max) * (H - 4);
  const linea = puntos.map((p, i) => `${x(i)},${y(p.valor)}`).join(' ');
  const paso = W / (puntos.length - 1);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={cn('h-7 w-full overflow-visible', className)}>
      <polygon points={`0,${H} ${linea} ${W},${H}`} fill="#e0812f" opacity={0.12} />
      <polyline points={linea} fill="none" stroke="#e0812f" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      {puntos.map((p, i) => (
        <rect key={p.fecha} x={x(i) - paso / 2} y={0} width={paso} height={H} fill="transparent" className="hover:fill-white/10">
          <title>{`${Number(p.fecha.slice(8, 10))}/${Number(p.fecha.slice(5, 7))}: ${formato(p.valor)}`}</title>
        </rect>
      ))}
    </svg>
  );
}

/** Torta (anillo) con 2 px de separación entre partes, total en el centro y tooltip por parte. */
export function Anillo({
  partes,
  centro,
  sub,
  formato,
  size = 132,
}: {
  partes: Array<{ key: string; label: string; valor: number; color: string }>;
  centro: string;
  sub?: string;
  formato: (v: number) => string;
  size?: number;
}) {
  const total = partes.reduce((s, p) => s + Math.max(0, p.valor), 0);
  const r = 42;
  const C = 2 * Math.PI * r;
  const gap = partes.filter((p) => p.valor > 0).length > 1 ? 1.2 : 0;
  let acum = 0;
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className="shrink-0 -rotate-90">
      <circle cx={50} cy={50} r={r} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth={12} />
      {total > 0
        ? partes
            .filter((p) => p.valor > 0)
            .map((p) => {
              const largo = (p.valor / total) * C;
              const el = (
                <circle
                  key={p.key}
                  cx={50}
                  cy={50}
                  r={r}
                  fill="none"
                  stroke={p.color}
                  strokeWidth={12}
                  strokeDasharray={`${Math.max(0.5, largo - gap)} ${C}`}
                  strokeDashoffset={-acum}
                  className="transition-opacity hover:opacity-80"
                >
                  <title>{`${p.label}: ${formato(p.valor)} (${formatPctCorto(p.valor / total)})`}</title>
                </circle>
              );
              acum += largo;
              return el;
            })
        : null}
      <g className="rotate-90" style={{ transformOrigin: '50px 50px' }}>
        <text x={50} y={sub ? 49 : 53} textAnchor="middle" className="fill-foreground text-[11px] font-semibold">
          {centro}
        </text>
        {sub ? (
          <text x={50} y={61} textAnchor="middle" className="fill-muted-foreground text-[7px]">
            {sub}
          </text>
        ) : null}
      </g>
    </svg>
  );
}

/** Panel compacto con título en una línea. */
export function Bloque({
  titulo,
  sub,
  right,
  className,
  children,
}: {
  titulo: string;
  sub?: ReactNode;
  right?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn('flex min-w-0 flex-col rounded-2xl bg-white/[0.035] p-4', className)}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-medium text-foreground">{titulo}</h3>
          {sub ? <p className="text-[11px] leading-snug text-muted-foreground">{sub}</p> : null}
        </div>
        {right ? <div className="shrink-0">{right}</div> : null}
      </div>
      {children}
    </section>
  );
}
