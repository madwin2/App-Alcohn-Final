import type { ReactNode } from 'react';
import { MoreVertical } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils/cn';

/**
 * Los desplegables de estado se diseñaron para celdas de tabla: acá se centran
 * y quedan con un alto cómodo para el dedo.
 */
export const ESTADOS_EN_TARJETA =
  '[&_button[role=combobox]]:h-11 [&_button[role=combobox]]:justify-center [&_button[role=combobox]]:p-0';

/** Dato con su nombre, para el detalle de las tarjetas de celular. */
export function Campo({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('min-w-0', className)}>
      <p className="mb-1 text-[11px] text-muted-foreground">{label}</p>
      <div className="flex min-h-7 min-w-0 items-center">{children}</div>
    </div>
  );
}

/** Botón «⋯»: en celular reemplaza al clic derecho de las tablas. */
export function MenuTarjeta({ label, children }: { label: string; children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground active:bg-white/10"
        >
          <MoreVertical className="h-5 w-5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56 [&_[role=menuitem]]:min-h-11">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
