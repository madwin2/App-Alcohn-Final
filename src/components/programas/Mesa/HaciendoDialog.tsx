import { useEffect, useState } from 'react';
import { Loader2, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { MOTIVOS_NO_SE_HACE, motivoCompleto, SIN_MOTIVO, type Motivo } from '@/lib/programas/motivos';
import type { ProgramStamp } from '@/lib/types/index';
import { cn } from '@/lib/utils/cn';
import { MotivoFields } from '../MotivoFields';
import { StampThumb } from '../StampThumb';

export interface NoSeHace extends Motivo { instanceId: string }

/**
 * Confirmación del botón HACIENDO: todos los sellos se están haciendo salvo los
 * que se marquen, y cada uno de esos pide el motivo.
 */
export function HaciendoDialog({ open, onOpenChange, programName, stamps, sections, notes, busy, onConfirm }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  programName: string;
  stamps: ProgramStamp[];
  sections: { label: string; stampIds: string[] }[];
  /** Lo que conviene saber antes de confirmar (sin Aspire, cambios sin guardar). */
  notes: string[];
  busy: boolean;
  onConfirm: (noSeHacen: NoSeHace[]) => void;
}) {
  const [out, setOut] = useState<Record<string, Motivo>>({});
  useEffect(() => { if (open) setOut({}); }, [open]);

  const skipped = stamps.filter((s) => out[s.id]);
  const making = stamps.length - skipped.length;
  const missing = skipped.filter((s) => !motivoCompleto(out[s.id])).length;
  const toggle = (id: string, skip: boolean) => setOut(({ [id]: current, ...rest }) => skip ? { ...rest, [id]: current ?? SIN_MOTIVO } : rest);

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o); }}>
      <DialogContent className="flex max-h-[85vh] flex-col overflow-hidden sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>¿Se están haciendo todos los sellos?</DialogTitle>
          <DialogDescription>
            «{programName}» pasa a Haciendo. Si alguno no se está haciendo, marcalo y poné por qué: sale del programa y vuelve a la cola.
          </DialogDescription>
        </DialogHeader>
        {notes.map((n) => <p key={n} className="rounded-md bg-amber-400/10 px-3 py-2 text-xs text-amber-200">{n}</p>)}

        <div className="flex-1 space-y-3 overflow-y-auto py-1 pr-1">
          {sections.map((section) => {
            const list = section.stampIds.flatMap((id) => stamps.filter((s) => s.id === id));
            return list.length ? (
              <section key={section.label} className="space-y-2">
                <h4 className="text-sm font-medium">{section.label} <span className="font-normal text-muted-foreground">· {list.length} {list.length === 1 ? 'sello' : 'sellos'}</span></h4>
                {list.map((s) => {
                  const motivo = out[s.id];
                  return (
                    <div key={s.id} className="space-y-2 rounded-md border border-border p-2">
                      <div className="flex items-center gap-3">
                        <StampThumb stamp={s} className="h-10 w-10" />
                        <span className={cn('min-w-0 flex-1 truncate text-sm font-medium', motivo && 'text-muted-foreground line-through')}>{s.designName}</span>
                        <div className="flex shrink-0 gap-1.5" role="group" aria-label={`Estado de ${s.designName}`}>
                          {([[false, 'Haciendo'], [true, 'No se hace']] as const).map(([skip, label]) => (
                            <button key={label} type="button" aria-pressed={!!motivo === skip} disabled={busy} onClick={() => toggle(s.id, skip)}
                              className={cn('rounded border px-2.5 py-1 text-xs transition-colors',
                                !!motivo !== skip ? 'border-border bg-muted/40 text-muted-foreground hover:bg-muted'
                                  : skip ? 'border-amber-500 bg-amber-500 text-white' : 'border-sky-600 bg-sky-600 text-white')}>
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                      {motivo ? <MotivoFields name={s.designName} options={MOTIVOS_NO_SE_HACE} value={motivo} onChange={(m) => setOut((o) => ({ ...o, [s.id]: m }))} /> : null}
                    </div>
                  );
                })}
              </section>
            ) : null;
          })}
        </div>

        <DialogFooter className="items-center gap-2">
          <span className="mr-auto text-xs text-muted-foreground" aria-live="polite">
            {!making ? 'Tiene que haber al menos un sello haciéndose.' : missing ? `Falta el motivo de ${missing} ${missing === 1 ? 'sello' : 'sellos'}.` : null}
          </span>
          <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button disabled={busy || !making || missing > 0} onClick={() => onConfirm(skipped.map((s) => ({ instanceId: s.id, ...out[s.id] })))}>
            {busy ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <Play className="mr-1.5 size-4" />}
            {skipped.length ? `Haciendo ${making} de ${stamps.length}` : 'Sí, haciendo todos'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
