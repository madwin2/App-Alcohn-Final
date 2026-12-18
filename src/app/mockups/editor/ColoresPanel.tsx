'use client';

/**
 * Panel de «Colores»: los colores del logo original, cada uno a negro (queda en
 * el sello) o a blanco (se borra). Cada cambio se ve al momento en el dibujo.
 */
import { cn } from '@/lib/utils/cn';
import type { ColorLogo } from './colores';

interface Props {
  colores: ColorLogo[];
  onChange: (colores: ColorLogo[]) => void;
  vistaColor: boolean;
  onVistaColor: (v: boolean) => void;
  onListo: () => void;
  onCancelar: () => void;
}

export function ColoresPanel(props: Props) {
  const { colores } = props;
  return (
    <div
      className="absolute right-2 top-2 z-10 w-60 space-y-2 rounded-xl border border-white/10 bg-black/80 p-2.5 text-xs shadow-lg backdrop-blur"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between">
        <p className="font-medium">Colores del logo</p>
        <div className="flex rounded-md bg-black/40 p-0.5">
          {([
            [true, 'Colores'],
            [false, 'Resultado'],
          ] as const).map(([v, label]) => (
            <button
              key={label}
              type="button"
              onClick={() => props.onVistaColor(v)}
              className={cn('rounded px-1.5 py-0.5 text-[11px]', props.vistaColor === v ? 'bg-foreground text-background' : 'text-muted-foreground')}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className="text-[10px] leading-snug text-muted-foreground">
        Elegí qué colores quedan en el sello (negro) y cuáles se borran (blanco). Lo transparente siempre es blanco.
      </p>
      {colores.length === 0 ? (
        <p className="text-[11px] text-muted-foreground">No se encontraron colores en el original.</p>
      ) : (
        <ul className="space-y-1">
          {colores.map((c, i) => (
            <li key={i} className="flex items-center gap-2">
              <span className="h-5 w-5 shrink-0 rounded border border-white/20" style={{ background: `rgb(${c.r},${c.g},${c.b})` }} />
              <span className="w-10 text-[10px] tabular-nums text-muted-foreground">{Math.max(1, Math.round(c.share * 100))} %</span>
              <div className="ml-auto flex rounded-md bg-black/40 p-0.5">
                {([
                  [true, 'Negro'],
                  [false, 'Blanco'],
                ] as const).map(([v, label]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => props.onChange(colores.map((x, k) => (k === i ? { ...x, negro: v } : x)))}
                    className={cn(
                      'rounded px-1.5 py-0.5 text-[11px]',
                      c.negro === v ? (v ? 'bg-white text-black' : 'bg-white/25 text-white') : 'text-muted-foreground',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-1.5 pt-1">
        <button type="button" onClick={props.onListo} className="flex-1 rounded-md bg-foreground px-2 py-1 text-[11px] font-medium text-background">
          Listo
        </button>
        <button type="button" onClick={props.onCancelar} className="rounded-md bg-black/40 px-2 py-1 text-[11px] text-muted-foreground">
          Cancelar
        </button>
      </div>
    </div>
  );
}
