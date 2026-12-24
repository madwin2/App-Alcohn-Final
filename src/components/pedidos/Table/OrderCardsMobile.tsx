import { createElement, type ReactNode } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Check, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { Campo, ESTADOS_EN_TARJETA, MenuTarjeta } from '@/components/shared/MobileCard';
import { getAbecedarioItems, isAbecedarioItem } from '@/lib/abecedario/abecedarioConfig';
import type { Order, OrderItem } from '@/lib/types/index';
import { cn } from '@/lib/utils/cn';
import { isSelloMissingBaseAndVector, orderHasSelloMissingFiles } from '@/lib/utils/orderMissingFiles';

interface OrderCardsMobileProps {
  orders: Order[];
  /** Mismas columnas que la tabla: las tarjetas reutilizan sus celdas y su lógica. */
  columns: ColumnDef<Order>[];
  subitemColumns: ColumnDef<Order>[];
  editingRowId: string | null;
  isExpanded: (orderId: string) => boolean;
  onToggle: (orderId: string) => void;
  onEdit: (orderId: string | null) => void;
  onDownloadHojaAbc: (order: Order, item?: OrderItem) => void;
  onAddStamp?: (order: Order, asGift: boolean) => void;
  canSumarRegalo: (order: Order) => boolean;
  onQuitarLinkAndreani: (orderId: string) => void;
  onReasignarLinkAndreani: (orderId: string) => void;
  onDeleteOrder: (order: Order) => void;
  onDeleteStamp?: (item: OrderItem) => void;
}

function celda(columns: ColumnDef<Order>[], id: string, order: Order): ReactNode {
  const cell = columns.find((c) => c.id === id)?.cell;
  if (!cell) return null;
  const props = { row: { original: order, id: `${order.id}-${id}` } };
  return typeof cell === 'function'
    ? (cell as unknown as (p: typeof props) => ReactNode)(props)
    : createElement(cell as never, props);
}

const EDITABLES =
  '[&_[contenteditable]]:min-h-8 [&_[contenteditable]]:min-w-16 [&_[contenteditable]]:max-w-full [&_[contenteditable]]:overflow-x-auto [&_[contenteditable]]:border-b [&_[contenteditable]]:border-white/30 [&_[contenteditable]]:!text-base';

/** Lista de pedidos para celular: una tarjeta por pedido en lugar de la tabla ancha. */
export function OrderCardsMobile({
  orders,
  columns,
  subitemColumns,
  editingRowId,
  isExpanded,
  onToggle,
  onEdit,
  onDownloadHojaAbc,
  onAddStamp,
  canSumarRegalo,
  onQuitarLinkAndreani,
  onReasignarLinkAndreani,
  onDeleteOrder,
  onDeleteStamp,
}: OrderCardsMobileProps) {
  if (orders.length === 0) {
    return <p className="px-4 py-12 text-center text-sm text-muted-foreground">No se encontraron pedidos.</p>;
  }

  return (
    <ul className="space-y-3">
      {orders.map((order) => {
        const varios = order.items.length > 1;
        const editando = editingRowId === order.id;
        const abierto = isExpanded(order.id) || editando;
        const faltanArchivos = varios
          ? orderHasSelloMissingFiles(order)
          : order.items[0] != null && isSelloMissingBaseAndVector(order.items[0]);
        const c = (id: string) => celda(columns, id, order);

        return (
          <li
            key={order.id}
            data-row
            className={cn(
              'rounded-2xl border bg-card px-4 pb-1 pt-2',
              faltanArchivos && 'border-red-500/30 bg-red-500/15',
              editando && 'ring-1 ring-primary/60',
              editando && EDITABLES,
            )}
          >
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">{c('cliente')}</div>
              <div className="shrink-0">{c('fecha')}</div>
              <MenuTarjeta label="Opciones del pedido">
                <DropdownMenuItem onSelect={() => onEdit(order.id)}>Editar pedido</DropdownMenuItem>
                {getAbecedarioItems(order).length > 0 && (
                  <DropdownMenuItem onSelect={() => onDownloadHojaAbc(order)}>
                    Descargar hoja de fabricación
                  </DropdownMenuItem>
                )}
                {onAddStamp && (
                  <DropdownMenuItem onSelect={() => onAddStamp(order, false)}>Agregar sello</DropdownMenuItem>
                )}
                {onAddStamp && canSumarRegalo(order) && (
                  <DropdownMenuItem onSelect={() => onAddStamp(order, true)}>Sumar regalo</DropdownMenuItem>
                )}
                {order.shipping?.carrier === 'ANDREANI' && (
                  <>
                    <DropdownMenuSeparator />
                    {order.andreaniLinkUrl && (
                      <DropdownMenuItem onSelect={() => onQuitarLinkAndreani(order.id)}>
                        Quitar link Andreani
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onSelect={() => onReasignarLinkAndreani(order.id)}>
                      Reasignar link Andreani
                    </DropdownMenuItem>
                  </>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem className="text-red-500" onSelect={() => onDeleteOrder(order)}>
                  Eliminar pedido
                </DropdownMenuItem>
              </MenuTarjeta>
            </div>

            <div className="mt-1 flex items-center gap-2">
              <div className="min-w-0 flex-1">{c('disenio')}</div>
              <div className="w-10 shrink-0">{c('tipo')}</div>
            </div>

            <div className={cn('mt-1 grid grid-cols-3', ESTADOS_EN_TARJETA)}>
              {c('fabricacion')}
              {c('venta')}
              {c('envioEstado')}
            </div>

            {abierto && (
              <div className="mt-2 space-y-4 border-t pb-2 pt-3">
                <div className="grid grid-cols-3 gap-3">
                  <Campo label="Valor">{c('valor')}</Campo>
                  <Campo label="Seña">{c('sena')}</Campo>
                  <Campo label="Restante">{c('restante')}</Campo>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Campo label="Contacto">{c('contacto')}</Campo>
                  <Campo label="Seguimiento" className="[&_span]:break-all">
                    {c('seguimiento')}
                  </Campo>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Campo label="Prioridad">{c('prioridad')}</Campo>
                  <Campo label="Tareas y fecha límite" className="[&_button]:min-h-9 [&_button]:min-w-9 [&_button_svg]:h-4 [&_button_svg]:w-4">
                    {c('indicadores')}
                  </Campo>
                </div>

                {varios ? (
                  <ul className="space-y-3">
                    {order.items.map((item) => (
                      <SelloMobile
                        key={item.id}
                        order={order}
                        item={item}
                        columns={subitemColumns}
                        onDownloadHojaAbc={onDownloadHojaAbc}
                        onDeleteStamp={onDeleteStamp}
                      />
                    ))}
                  </ul>
                ) : (
                  <Archivos columns={columns} order={order} />
                )}
              </div>
            )}

            <div className="mt-1 flex min-h-11 items-center gap-2 border-t">
              <div className="shrink-0 [&>div]:justify-start">{c('envio')}</div>
              {!abierto && <div className="min-w-0 flex-1 text-right">{c('restante')}</div>}
              {editando ? (
                <Button size="sm" className="ml-auto gap-2" onClick={() => onEdit(null)}>
                  <Check className="h-4 w-4" />
                  Listo
                </Button>
              ) : (
                <button
                  type="button"
                  aria-expanded={abierto}
                  onClick={() => onToggle(order.id)}
                  className="-mr-2 ml-auto flex h-11 shrink-0 items-center gap-1 px-2 text-xs font-medium text-muted-foreground"
                >
                  {abierto ? 'Cerrar' : 'Detalle'}
                  <ChevronDown className={cn('h-4 w-4 transition-transform', abierto && 'rotate-180')} />
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Archivos({ columns, order }: { columns: ColumnDef<Order>[]; order: Order }) {
  return (
    <div className="grid grid-cols-3 gap-3">
      <Campo label="Base">{celda(columns, 'base', order)}</Campo>
      <Campo label="Vector">{celda(columns, 'vector', order)}</Campo>
      <Campo label="Foto">{celda(columns, 'foto', order)}</Campo>
    </div>
  );
}

/** Un sello dentro de un pedido con varios: equivale a la fila expandida de la tabla. */
function SelloMobile({
  order,
  item,
  columns,
  onDownloadHojaAbc,
  onDeleteStamp,
}: {
  order: Order;
  item: OrderItem;
  columns: ColumnDef<Order>[];
  onDownloadHojaAbc: (order: Order, item?: OrderItem) => void;
  onDeleteStamp?: (item: OrderItem) => void;
}) {
  const soloEste: Order = { ...order, items: [item] };
  const c = (id: string) => celda(columns, id, soloEste);
  const esAbc = isAbecedarioItem(item);

  return (
    <li
      className={cn(
        'rounded-xl bg-white/[0.04] p-3',
        isSelloMissingBaseAndVector(item) && 'bg-red-500/15',
      )}
    >
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">{c('disenio')}</div>
        <div className="w-10 shrink-0">{c('tipo')}</div>
        {(esAbc || onDeleteStamp) && (
          <MenuTarjeta label="Opciones del sello">
            {esAbc && (
              <DropdownMenuItem onSelect={() => onDownloadHojaAbc(order, item)}>
                Descargar hoja de fabricación
              </DropdownMenuItem>
            )}
            {onDeleteStamp && (
              <DropdownMenuItem className="text-red-500" onSelect={() => onDeleteStamp(item)}>
                Eliminar sello
              </DropdownMenuItem>
            )}
          </MenuTarjeta>
        )}
      </div>
      <div className={cn('grid grid-cols-2', ESTADOS_EN_TARJETA)}>
        {c('fabricacion')}
        {c('venta')}
      </div>
      <div className="mb-3 mt-1 grid grid-cols-3 gap-3">
        <Campo label="Valor">{c('valor')}</Campo>
        <Campo label="Seña">{c('sena')}</Campo>
        <Campo label="Restante">{c('restante')}</Campo>
      </div>
      <Archivos columns={columns} order={soloEste} />
    </li>
  );
}
