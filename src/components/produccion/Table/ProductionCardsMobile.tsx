import { createElement, useEffect, useState, type ReactNode } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { Campo, ESTADOS_EN_TARJETA, MenuTarjeta } from '@/components/shared/MobileCard';
import type { ProductionItem } from '@/lib/types/index';
import { cn } from '@/lib/utils/cn';

const POR_PAGINA = 40;

interface ProductionCardsMobileProps {
  items: ProductionItem[];
  /** Mismas columnas que la tabla: las tarjetas reutilizan sus celdas y su lógica. */
  columns: ColumnDef<ProductionItem>[];
  selected: Set<string>;
  onSelectedChange: (next: Set<string>) => void;
  onDownloadHojaAbc: (item: ProductionItem) => void;
  onUploadBase: (item: ProductionItem) => void;
  onDownloadBase: (item: ProductionItem) => void;
  onDownloadVector: (item: ProductionItem) => void;
}

function celda(columns: ColumnDef<ProductionItem>[], id: string, item: ProductionItem): ReactNode {
  const cell = columns.find((c) => c.id === id)?.cell;
  if (!cell) return null;
  const props = { row: { original: item, id: `${item.id}-${id}` } };
  return typeof cell === 'function'
    ? (cell as unknown as (p: typeof props) => ReactNode)(props)
    : createElement(cell as never, props);
}

/** Lista de producción para celular: una tarjeta por sello en lugar de la tabla ancha. */
export function ProductionCardsMobile({
  items,
  columns,
  selected,
  onSelectedChange,
  onDownloadHojaAbc,
  onUploadBase,
  onDownloadBase,
  onDownloadVector,
}: ProductionCardsMobileProps) {
  const [cantidad, setCantidad] = useState(POR_PAGINA);
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set());
  const seleccionando = selected.size > 0;

  // Al buscar o filtrar cambia el total: volver al principio de la lista.
  useEffect(() => setCantidad(POR_PAGINA), [items.length]);

  const alternar = (set: Set<string>, id: string) => {
    const next = new Set(set);
    if (!next.delete(id)) next.add(id);
    return next;
  };

  if (items.length === 0) {
    return (
      <p className="px-4 py-12 text-center text-sm text-muted-foreground">
        No se encontraron items de producción.
      </p>
    );
  }

  return (
    <>
      {seleccionando && (
        <div className="sticky top-2 z-20 mb-3 flex items-center justify-between gap-2 rounded-2xl border bg-zinc-900 py-1.5 pl-4 pr-2 shadow-lg">
          <p className="text-sm">
            {selected.size} {selected.size === 1 ? 'seleccionado' : 'seleccionados'}
          </p>
          <Button size="sm" variant="ghost" onClick={() => onSelectedChange(new Set())}>
            Cancelar
          </Button>
        </div>
      )}
      <ul className="space-y-3">
        {items.slice(0, cantidad).map((item) => {
          const abierto = abiertos.has(item.id);
          const marcado = selected.has(item.id);
          const c = (id: string) => celda(columns, id, item);
          return (
            <li
              key={item.id}
              data-row
              className={cn(
                'rounded-2xl border bg-card px-4 pb-1 pt-2',
                marcado && 'bg-primary/10 ring-1 ring-primary/40',
              )}
            >
              <div className="flex items-center gap-2">
                {seleccionando && (
                  <label className="-ml-3 flex h-11 w-11 shrink-0 items-center justify-center">
                    <span className="sr-only">Seleccionar {item.designName}</span>
                    <Checkbox
                      checked={marcado}
                      onCheckedChange={() => onSelectedChange(alternar(selected, item.id))}
                    />
                  </label>
                )}
                <div className="min-w-0 flex-1">{c('disenio')}</div>
                <div className="w-10 shrink-0">{c('tipo')}</div>
                <MenuTarjeta label="Opciones del sello">
                  <DropdownMenuItem onSelect={() => onSelectedChange(alternar(selected, item.id))}>
                    {marcado ? 'Quitar de la selección' : 'Seleccionar'}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {item.itemType === 'ABECEDARIO' && (
                    <DropdownMenuItem onSelect={() => onDownloadHojaAbc(item)}>
                      Descargar hoja de fabricación
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onSelect={() => onUploadBase(item)}>
                    {item.files?.baseUrl ? 'Reemplazar archivo base' : 'Subir archivo base'}
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={!item.files?.baseUrl} onSelect={() => onDownloadBase(item)}>
                    Descargar archivo base
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={!item.files?.vectorUrl} onSelect={() => onDownloadVector(item)}>
                    Descargar vector
                  </DropdownMenuItem>
                </MenuTarjeta>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                {c('medida')}
                {c('fecha')}
                {c('multiplesItems')}
                {item.isPriority && <div className="[&>div]:h-auto">{c('prioridad')}</div>}
              </div>

              <div className={cn('mt-1 grid grid-cols-2', ESTADOS_EN_TARJETA)}>
                {c('fabricacion')}
                {c('vectorizado')}
              </div>

              {item.notes && <div className="border-t py-1">{c('notas')}</div>}

              {abierto && (
                <div className="mt-1 space-y-4 border-t pb-2 pt-3">
                  <div className="grid grid-cols-2 gap-3 [&_.h-12]:h-auto [&_.h-12]:justify-start">
                    <Campo label="Programa">{c('programa')}</Campo>
                    <Campo label="Máquina">{c('maquina')}</Campo>
                    <Campo label="Fecha límite">{c('fechaLimite')}</Campo>
                    <Campo label="Tareas" className="[&_button]:min-h-9 [&_button]:min-w-9 [&_button_svg]:h-4 [&_button_svg]:w-4">
                      {c('tarea')}
                    </Campo>
                    <Campo label="Archivo base">{c('archivoBase')}</Campo>
                    <Campo label="Vector">{c('vector')}</Campo>
                  </div>
                </div>
              )}

              <button
                type="button"
                aria-expanded={abierto}
                onClick={() => setAbiertos((prev) => alternar(prev, item.id))}
                className="flex h-11 w-full items-center justify-center gap-1 border-t text-xs font-medium text-muted-foreground"
              >
                {abierto ? 'Cerrar' : 'Detalle'}
                <ChevronDown className={cn('h-4 w-4 transition-transform', abierto && 'rotate-180')} />
              </button>
            </li>
          );
        })}
      </ul>
      {cantidad < items.length && (
        <Button variant="outline" className="mt-4 h-11 w-full" onClick={() => setCantidad((n) => n + POR_PAGINA)}>
          Cargar más ({cantidad} de {items.length})
        </Button>
      )}
    </>
  );
}
