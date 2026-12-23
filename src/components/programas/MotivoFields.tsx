import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { Motivo } from '@/lib/programas/motivos';

/** Motivo (lista) y detalle; el detalle es obligatorio si el motivo es Otro. */
export function MotivoFields({ options, value, onChange, name }: {
  options: Record<string, string>;
  value: Motivo;
  onChange: (value: Motivo) => void;
  /** Nombre del sello, para lectores de pantalla. */
  name: string;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <Select value={value.motivo} onValueChange={(motivo) => onChange({ ...value, motivo })}>
        <SelectTrigger className="h-8 w-[220px] text-xs" aria-label={`Motivo de ${name}`}><SelectValue placeholder="¿Por qué? Elegí el motivo" /></SelectTrigger>
        <SelectContent>
          {Object.entries(options).map(([id, label]) => <SelectItem key={id} value={id}>{label}</SelectItem>)}
        </SelectContent>
      </Select>
      <Input className="h-8 min-w-[10rem] flex-1 text-xs" value={value.descripcion} aria-label={`Detalle de ${name}`}
        placeholder={value.motivo === 'OTRO' ? 'Contá qué pasó (obligatorio)' : 'Detalle (opcional)'}
        onChange={(e) => onChange({ ...value, descripcion: e.target.value })} />
    </div>
  );
}
