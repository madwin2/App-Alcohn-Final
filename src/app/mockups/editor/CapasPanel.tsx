'use client';

/**
 * Lista de capas (abajo a la derecha del lienzo): las de arriba tapan a las de
 * abajo; el «Dibujo» (píxeles del logo) va siempre al fondo. Cada capa se puede
 * elegir para editarla, ocultar, subir/bajar, pasar al dibujo o borrar.
 */
import { useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, Eye, EyeOff, Layers, Merge, PenTool, Shapes, Trash2, Type } from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import type { Capa } from './capas';
import { nombreObjeto } from './objetos';

interface Props {
  capas: Capa[];
  capaSel: string | null;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
  onCombinar: (id: string) => void;
  onMover: (id: string, dir: -1 | 1) => void;
}

const ICON = { texto: Type, forma: Shapes, pluma: PenTool } as const;

export function CapasPanel(props: Props) {
  const [abierto, setAbierto] = useState(true);
  const lista = [...props.capas].reverse(); // la de más arriba primero
  return (
    <div
      className="absolute bottom-9 right-2 z-10 w-56 rounded-xl border border-white/10 bg-black/80 text-xs shadow-lg backdrop-blur"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button type="button" className="flex w-full items-center gap-1.5 px-2.5 py-1.5 font-medium" onClick={() => setAbierto((v) => !v)}>
        <Layers className="h-3.5 w-3.5" aria-hidden />
        Capas
        <span className="text-muted-foreground">({props.capas.length})</span>
        <ChevronDown className={cn('ml-auto h-3.5 w-3.5 transition-transform', !abierto && '-rotate-90')} aria-hidden />
      </button>
      {abierto ? (
        <ul className="max-h-56 space-y-0.5 overflow-y-auto px-1 pb-1">
          {lista.map((c, i) => {
            const Icon = ICON[c.objeto.kind];
            const sel = c.id === props.capaSel;
            return (
              <li
                key={c.id}
                className={cn('group flex items-center gap-1 rounded-md px-1.5 py-1', sel ? 'bg-blue-500/25' : 'hover:bg-white/[0.06]')}
              >
                <button type="button" className="flex min-w-0 flex-1 items-center gap-1.5 text-left" onClick={() => props.onSelect(c.id)} title="Editar esta capa">
                  <Icon className={cn('h-3.5 w-3.5 shrink-0', c.objeto.borrar ? 'text-rose-300' : 'text-muted-foreground')} aria-hidden />
                  <span className={cn('truncate', !c.visible && 'text-muted-foreground line-through')}>{nombreObjeto(c.objeto)}</span>
                </button>
                <span className="flex shrink-0 items-center opacity-60 group-hover:opacity-100">
                  <button type="button" className="rounded p-0.5 hover:bg-white/10 disabled:opacity-30" disabled={i === 0} onClick={() => props.onMover(c.id, 1)} title="Subir">
                    <ArrowUp className="h-3 w-3" aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="rounded p-0.5 hover:bg-white/10 disabled:opacity-30"
                    disabled={i === lista.length - 1}
                    onClick={() => props.onMover(c.id, -1)}
                    title="Bajar"
                  >
                    <ArrowDown className="h-3 w-3" aria-hidden />
                  </button>
                  <button type="button" className="rounded p-0.5 hover:bg-white/10" onClick={() => props.onToggle(c.id)} title={c.visible ? 'Ocultar' : 'Mostrar'}>
                    {c.visible ? <Eye className="h-3 w-3" aria-hidden /> : <EyeOff className="h-3 w-3" aria-hidden />}
                  </button>
                  <button
                    type="button"
                    className="rounded p-0.5 hover:bg-white/10"
                    onClick={() => props.onCombinar(c.id)}
                    title="Pasar al dibujo (para retocarla con pincel o goma; deja de ser capa)"
                  >
                    <Merge className="h-3 w-3" aria-hidden />
                  </button>
                  <button type="button" className="rounded p-0.5 hover:bg-white/10 hover:text-rose-300" onClick={() => props.onDelete(c.id)} title="Borrar capa">
                    <Trash2 className="h-3 w-3" aria-hidden />
                  </button>
                </span>
              </li>
            );
          })}
          <li className="flex items-center gap-1.5 px-1.5 py-1 text-muted-foreground">
            <span className="h-3.5 w-3.5 shrink-0 rounded-sm border border-white/30 bg-white/80" />
            Dibujo (logo, pincel y goma)
          </li>
        </ul>
      ) : null}
    </div>
  );
}
