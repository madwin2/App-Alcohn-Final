'use client';

/**
 * Versiones de la muestra abierta: todas, de la primera a la última, con quién
 * la hizo, cuándo y sus imágenes. «Abrir» la trae en una pestaña nueva para
 * seguir desde ahí: lo que se guarde es una versión nueva y no toca esta.
 */
import { useEffect, useState } from 'react';
import { ExternalLink, Loader2, X } from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import type { MockupSolicitudRow } from '@/lib/supabase/services/mockupSolicitudes.service';
import { listarVersiones, validacionDe, type VersionMuestra } from './versiones';

interface Props {
  muestraId: string;
  /** Versión de la que parte la pestaña. */
  actualId: string | null;
  onAbrir: (row: MockupSolicitudRow) => void;
  onClose: () => void;
}

const fecha = (iso: string) =>
  new Date(iso).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function VersionesPanel(props: Props) {
  const [lista, setLista] = useState<VersionMuestra[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;
    setLista(null);
    setError(null);
    listarVersiones(props.muestraId)
      .then((l) => !cancel && setLista(l))
      .catch((e: Error) => !cancel && setError(e.message));
    return () => {
      cancel = true;
    };
  }, [props.muestraId]);

  return (
    <div
      className="absolute right-2 top-10 z-30 w-[22rem] rounded-xl border border-white/10 bg-neutral-950/95 p-2.5 text-xs shadow-2xl backdrop-blur"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="mb-2 flex items-center justify-between">
        <p className="font-medium">Versiones de esta muestra</p>
        <button type="button" className="rounded p-0.5 text-muted-foreground hover:bg-white/10 hover:text-foreground" onClick={props.onClose} aria-label="Cerrar">
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>
      <p className="mb-2 text-[10px] leading-snug text-muted-foreground">
        Cada vez que alguien guarda, queda una versión nueva; ninguna se borra. Abrí una para seguir desde ahí.
      </p>
      {error ? (
        <p className="text-destructive">No se pudieron cargar: {error}</p>
      ) : !lista ? (
        <p className="flex items-center gap-1.5 text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          Cargando…
        </p>
      ) : (
        <ol className="max-h-[60vh] space-y-1.5 overflow-y-auto">
          {[...lista].reverse().map((v) => {
            const muestras = validacionDe(v.row).muestras ?? [];
            const esta = v.row.id === props.actualId;
            return (
              <li key={v.row.id} className={cn('rounded-lg border p-2', esta ? 'border-blue-400/40 bg-blue-500/10' : 'border-white/[0.08] bg-white/[0.03]')}>
                <div className="flex items-start gap-2">
                  {v.thumb ? <img src={v.thumb} alt="" className="h-12 w-[4.5rem] shrink-0 rounded object-cover" loading="lazy" /> : null}
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      Versión {v.version}
                      {esta ? <span className="ml-1 font-normal text-blue-300">(de acá partiste)</span> : null}
                    </p>
                    <p className="truncate text-[10px] text-muted-foreground">
                      {fecha(v.row.created_at)} · {v.autor ?? 'sin nombre'}
                    </p>
                    <p className="truncate text-[10px] text-muted-foreground">{v.row.nombre_muestra || 'Sin nombre'}</p>
                  </div>
                  <button
                    type="button"
                    className="shrink-0 rounded-md bg-foreground px-2 py-1 text-[11px] font-medium text-background"
                    onClick={() => props.onAbrir(v.row)}
                    title={v.editable ? 'Abrir con sus capas, para seguir desde esta versión' : 'Abrir su dibujo (es una muestra vieja, sin capas)'}
                  >
                    Abrir
                  </button>
                </div>
                {muestras.length ? (
                  <div className="mt-1.5 flex gap-1 overflow-x-auto">
                    {muestras.map((m) => (
                      <a key={m.url} href={m.url} target="_blank" rel="noreferrer" className="group relative shrink-0" title={m.label}>
                        <img src={m.url} alt={m.label} className="h-9 w-14 rounded object-cover" loading="lazy" />
                        <ExternalLink className="absolute right-0.5 top-0.5 h-2.5 w-2.5 text-white opacity-0 group-hover:opacity-100" aria-hidden />
                      </a>
                    ))}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
