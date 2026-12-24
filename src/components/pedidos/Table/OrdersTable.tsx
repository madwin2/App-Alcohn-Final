import { useMemo, useState, useEffect, useDeferredValue, memo, Fragment, createElement } from 'react';
import { Button } from '@/components/ui/button';

const ORDERS_PAGE_SIZE = 40;
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  getSortedRowModel,
  SortingState,
  ColumnFiltersState,
  getFilteredRowModel,
} from '@tanstack/react-table';
import { Order, OrderItem, FabricationState, SaleState, ShippingState, StampType } from '@/lib/types/index';
import { filterOrders } from '@/lib/utils/orders.utils';
import { createUnifiedColumns } from './UnifiedColumns';
import type { MecanizadoPersonalizado } from '@/lib/pedidos/mecanizadoPersonalizado';
import { useOrdersStore } from '@/lib/state/orders.store';
import { useToast } from '@/components/ui/use-toast';
import { useSound } from '@/lib/hooks/useSound';
import { ContextMenu, ContextMenuTrigger, ContextMenuContent, ContextMenuItem, ContextMenuSeparator } from '@/components/ui/context-menu';
import { DndTableContainer } from './DndTableContainer';
import { ResizableHeader } from './ResizableHeader';
import { OrderCardsMobile } from './OrderCardsMobile';
import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { useExpandableRows } from './useExpandableRows';
import './expand-animations.css';
import { AddStampDialog } from '../AddStamp/AddStampDialog';
import { ClienteProfileDialog } from '../ClienteProfile/ClienteProfileDialog';
import { RehacerDialog } from '@/components/shared/RehacerDialog';
import { ConfirmDialog } from '@/components/programas/ConfirmDialog';
import { useOrdersActions } from '@/lib/hooks/useOrders';
import {
  createOrderStickyTask,
  deleteOrderStickyTaskByTaskId,
} from '@/lib/supabase/services/order-sticky-tasks.service';
import {
  eliminarLinkAndreani,
  reasignarLinkAndreani,
} from '@/lib/supabase/services/andreani.service';
import { supabase } from '@/lib/supabase/client';
import {
  isSelloMissingBaseAndVector,
  orderHasSelloMissingFiles,
} from '@/lib/utils/orderMissingFiles';
import { getAbecedarioItems, isAbecedarioItem } from '@/lib/abecedario/abecedarioConfig';
import { downloadAbecedarioHojaFabricacion } from '@/lib/abecedario/abecedarioFabricacionPdf';

const ROW_MISSING_FILES_BG = 'bg-red-500/[0.08] dark:bg-red-500/15';

interface OrdersTableProps {
  orders: Order[];
  onUpdate?: (orderId: string, updates: Partial<Order>) => Promise<Order>;
  onDelete?: (orderId: string) => Promise<void>;
  onAddStamp?: (orderId: string, item: Partial<any>, files?: { base?: File; vector?: File; photo?: File }) => Promise<void>;
  onDeleteStamp?: (stampId: string) => Promise<void>;
}

function OrdersTableInner({ orders, onUpdate, onDelete, onAddStamp, onDeleteStamp }: OrdersTableProps) {
  const { 
    searchQuery, 
    searchAcrossDatabase,
    setEditingRow, 
    editingRowId, 
    columns, 
    setColumnSize, 
    reorderColumns,
    filters,
    sort
  } = useOrdersStore();
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState[]>([] as any);
  const isMobile = useIsMobile();
  const { toast } = useToast();
  const { playSound } = useSound();
  const { toggleRow, isExpanded, isCollapsing, isExpanding } = useExpandableRows();
  const [addStampDialogOpen, setAddStampDialogOpen] = useState(false);
  /** Pedido esperando el «Sí» del cartel de confirmación antes de eliminarse. */
  const [orderToDelete, setOrderToDelete] = useState<Order | null>(null);
  const [selectedOrderForStamp, setSelectedOrderForStamp] = useState<Order | null>(null);
  /** true = diálogo abierto como "Sumar regalo" (fuerza isGift). */
  const [addStampAsGift, setAddStampAsGift] = useState(false);
  const [clienteProfileOrder, setClienteProfileOrder] = useState<Order | null>(null);
  const [rehacerOpen, setRehacerOpen] = useState(false);
  const [rehacerSelloIds, setRehacerSelloIds] = useState<string[]>([]);
  const [visibleCount, setVisibleCount] = useState(ORDERS_PAGE_SIZE);
  const { fetchOrders } = useOrdersActions();

  const openAddStamp = (order: Order, asGift = false) => {
    setSelectedOrderForStamp(order);
    setAddStampAsGift(asGift);
    setAddStampDialogOpen(true);
  };

  /** Sumar regalo solo en ventas (en Regalo todo ítem ya es regalo; en Prueba no aplica). */
  const canSumarRegalo = (order: Order) =>
    Boolean(onAddStamp) && (order.orderType ?? 'VENTA') === 'VENTA';

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditingRow(null);
    };
    const onDblClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('[data-row]')) setEditingRow(null);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('dblclick', onDblClickOutside);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('dblclick', onDblClickOutside);
    };
  }, [setEditingRow]);

  const deferredOrders = useDeferredValue(orders);

  // Solo resetear al cambiar búsqueda/filtros/orden — no al actualizar un pedido
  // (antes deferredOrders en las deps volvía la lista a los primeros 40 tras cada edit).
  useEffect(() => {
    setVisibleCount(ORDERS_PAGE_SIZE);
  }, [searchQuery, filters, sort, searchAcrossDatabase]);

  const filteredOrders = useMemo(() => {
    return filterOrders(deferredOrders, searchQuery, filters, sort, searchAcrossDatabase);
  }, [deferredOrders, searchQuery, filters, sort, searchAcrossDatabase]);

  const visibleOrders = useMemo(
    () => filteredOrders.slice(0, visibleCount),
    [filteredOrders, visibleCount],
  );
  const hasMoreOrders = visibleCount < filteredOrders.length;

  const isStale = deferredOrders !== orders;

  const handleUpdate = async (orderId: string, patch: Partial<Order>) => {
    if (!onUpdate) {
      toast({ title: 'Error', description: 'Función de actualización no disponible', variant: 'destructive' });
      return;
    }
    
    try {
      const updated = await onUpdate(orderId, patch);
      toast({ title: 'Pedido actualizado', description: 'Los cambios se guardaron correctamente' });
      return updated;
    } catch (error) {
      console.error('Error updating order:', error);
      toast({ 
        title: 'Error al actualizar', 
        description: error instanceof Error ? error.message : 'No se pudo guardar los cambios',
        variant: 'destructive' 
      });
    }
  };

  const handleDelete = async (orderId: string) => {
    if (!onDelete) {
      toast({ title: 'Error', description: 'Función de eliminación no disponible', variant: 'destructive' });
      return;
    }
    
    try {
      await onDelete(orderId);
      toast({ title: 'Pedido eliminado', description: 'El pedido se eliminó correctamente' });
    } catch (error) {
      console.error('Error deleting order:', error);
      toast({ 
        title: 'Error al eliminar', 
        description: error instanceof Error ? error.message : 'No se pudo eliminar el pedido',
        variant: 'destructive' 
      });
    }
  };

  const handleDownloadHojaAbc = async (order: Order, item?: OrderItem) => {
    try {
      const targets = item && isAbecedarioItem(item) ? [item] : getAbecedarioItems(order);
      await downloadAbecedarioHojaFabricacion(order, targets);
    } catch (error) {
      console.error('Error downloading hoja de fabricacion:', error);
      toast({
        title: 'Error al descargar',
        description: error instanceof Error ? error.message : 'No se pudo generar la hoja de fabricación',
        variant: 'destructive',
      });
    }
  };

  const hojaAbcMenuItem = (order: Order, item?: OrderItem) => {
    const abcItems = getAbecedarioItems(order);
    if (abcItems.length === 0) return null;
    if (item && !isAbecedarioItem(item)) return null;
    return (
      <ContextMenuItem onSelect={() => void handleDownloadHojaAbc(order, item)}>
        Descargar hoja de fabricación
      </ContextMenuItem>
    );
  };

  const handleTipoChange = async (orderId: string, newTipo: StampType, itemId?: string) => {
    const order = orders.find(o => o.id === orderId);
    if (!order) return;
    
    // Si se especifica un itemId, solo actualizar ese item
    if (itemId) {
      const item = order.items.find(i => i.id === itemId);
      if (item) {
        await handleUpdate(orderId, { items: [{ id: itemId, stampType: newTipo }] as any });
      }
    } else {
      // Si no se especifica itemId, actualizar todos los items (comportamiento anterior)
      const updatedItems = order.items.map(item => ({ id: item.id, stampType: newTipo }));
      await handleUpdate(orderId, { items: updatedItems as any });
    }
  };

  const handleMecanizadoChange = async (orderId: string, itemIds: string[], mecanizado: MecanizadoPersonalizado) => {
    if (!itemIds.length) return;
    await handleUpdate(orderId, {
      items: itemIds.map((id) => ({ id, stampType: 'PERSONALIZADO', itemConfig: { mecanizado } })) as any,
    });
  };

  const handleFabricacionChange = async (orderId: string, newState: FabricationState, itemId?: string) => {
    const order = orders.find(o => o.id === orderId);
    if (!order) return;
    
    // Si se especifica un itemId, solo actualizar ese item específico
    if (itemId) {
      const item = order.items.find(i => i.id === itemId);
      if (item) {
        // Solo actualizar el sello específico, no todos los sellos
        await handleUpdate(orderId, { items: [{ id: itemId, fabricationState: newState }] as any });
      }
    } else {
      // Si no se especifica itemId (cambio desde la fila resumen), actualizar todos los items
      const updatedItems = order.items.map(item => ({ id: item.id, fabricationState: newState }));
      await handleUpdate(orderId, { items: updatedItems as any });
    }
  };

  const handleVentaChange = async (orderId: string, newState: SaleState, itemId?: string) => {
    const order = orders.find(o => o.id === orderId);
    if (!order) return;
    
    // Reproducir sonido satisfactorio cuando se marca como "Transferido"
    if (newState === 'TRANSFERIDO') {
      playSound('transfer');
    }
    
    // Si se especifica un itemId, solo actualizar ese item
    if (itemId) {
      const item = order.items.find(i => i.id === itemId);
      if (item) {
        await handleUpdate(orderId, { items: [{ id: itemId, saleState: newState }] as any });
      }
    } else {
      // Si no se especifica itemId, actualizar TODOS los sellos del pedido
      const updatedItems = order.items.map(item => ({ id: item.id, saleState: newState }));
      await handleUpdate(orderId, { items: updatedItems as any });
    }
  };

  const handleEnvioEstadoChange = async (orderId: string, newState: ShippingState, itemId?: string) => {
    const order = orders.find(o => o.id === orderId);
    if (!order) return;

    // Si se especifica un itemId, solo actualizar ese item
    if (itemId) {
      const item = order.items.find(i => i.id === itemId);
      if (item) {
        await handleUpdate(orderId, { items: [{ id: itemId, shippingState: newState }] as any });
      }
    } else {
      // Si no se especifica itemId, actualizar todos los items (comportamiento anterior)
      const updatedItems = order.items.map(item => ({ id: item.id, shippingState: newState }));
      await handleUpdate(orderId, { items: updatedItems as any });
    }
  };
  const handleDateChange = async (orderId: string, newDate: Date) => {
    await handleUpdate(orderId, { orderDate: newDate.toISOString() });
  };

  const handleDeadlineChange = async (orderId: string, deadline: Date | null) => {
    try {
      await handleUpdate(orderId, { 
        deadlineAt: deadline ? deadline.toISOString() : null
      });
      toast({ title: 'Fecha límite actualizada', description: deadline ? `Fecha límite establecida para el pedido` : 'Fecha límite eliminada' });
    } catch (error) {
      toast({ title: 'Error', description: 'No se pudo actualizar la fecha límite', variant: 'destructive' });
    }
  };

  const handleTaskCreate = async (orderId: string, title: string, description?: string, dueDate?: Date) => {
    try {
      const { createTask } = await import('@/lib/supabase/services/orders.service');
      const createdTask = await createTask(orderId, title, description, dueDate);

      // Tomar siempre el owner real de la orden desde BD.
      // Evita depender del mapeo de takenBy (que puede venir null si falta el perfil visible).
      let visibleForUserId: string | null = null;
      const { data: orderOwnerRow } = await supabase
        .from('ordenes')
        .select('taken_by')
        .eq('id', orderId)
        .single();
      visibleForUserId = (orderOwnerRow as { taken_by?: string | null } | null)?.taken_by ?? null;

      // Fallback por compatibilidad con datos ya cargados en memoria
      if (!visibleForUserId) {
        const relatedOrder = orders.find((o) => o.id === orderId);
        visibleForUserId = relatedOrder?.takenBy?.id ?? null;
      }

      const {
        data: { user },
      } = await supabase.auth.getUser();
      const creatorUserId = user?.id;

      if (visibleForUserId && creatorUserId) {
        try {
          await createOrderStickyTask({
            orderId,
            taskId: createdTask.id,
            assignedToUserId: visibleForUserId,
            createdByUserId: creatorUserId,
            text: title,
          });
        } catch (stickyError) {
          console.warn('No se pudo crear el post-it global de la tarea:', stickyError);
        }
      } else {
        console.warn(
          'No se pudo vincular post-it global: la orden no tiene taken_by o no hay usuario autenticado creador.'
        );
      }
      
      // Refrescar la orden para obtener las tareas actualizadas
      if (onUpdate) {
        await onUpdate(orderId, {});
      }
      
      const dueDateText = dueDate ? ` con fecha límite ${dueDate.toLocaleDateString('es-ES')}` : '';
      toast({ title: 'Tarea creada', description: `"${title}" agregada al pedido${dueDateText}` });
    } catch (error) {
      toast({ title: 'Error', description: 'No se pudo crear la tarea', variant: 'destructive' });
    }
  };

  const handleTaskUpdate = async (taskId: string, updates: any) => {
    try {
      const { updateTask } = await import('@/lib/supabase/services/orders.service');
      await updateTask(taskId, updates);

      if (updates?.status === 'COMPLETED') {
        try {
          await deleteOrderStickyTaskByTaskId(taskId);
        } catch (stickyError) {
          console.warn('No se pudo eliminar el post-it global de la tarea:', stickyError);
        }
      }
      
      // Encontrar la orden que contiene esta tarea y refrescarla
      const orderWithTask = orders.find(order => order.tasks?.some(task => task.id === taskId));
      if (orderWithTask && onUpdate) {
        await onUpdate(orderWithTask.id, {});
      }
      
      toast({ title: 'Tarea actualizada', description: 'Tarea modificada correctamente' });
    } catch (error) {
      toast({ title: 'Error', description: 'No se pudo actualizar la tarea', variant: 'destructive' });
    }
  };

  const handleTaskDelete = async (taskId: string) => {
    try {
      const { deleteTask } = await import('@/lib/supabase/services/orders.service');
      await deleteTask(taskId);

      try {
        await deleteOrderStickyTaskByTaskId(taskId);
      } catch (stickyError) {
        console.warn('No se pudo eliminar el post-it global de la tarea:', stickyError);
      }
      
      // Encontrar la orden que contiene esta tarea y refrescarla
      const orderWithTask = orders.find(order => order.tasks?.some(task => task.id === taskId));
      if (orderWithTask && onUpdate) {
        await onUpdate(orderWithTask.id, {});
      }
      
      toast({ title: 'Tarea eliminada', description: 'Tarea removida correctamente' });
    } catch (error) {
      toast({ title: 'Error', description: 'No se pudo eliminar la tarea', variant: 'destructive' });
    }
  };

  const handleEnvioChange = async (orderId: string, newCarrier: any, newService?: any) => {
    const order = orders.find(o => o.id === orderId);
    if (!order) return;
    
    const updated = await handleUpdate(orderId, { 
      shipping: { 
        ...order.shipping, 
        carrier: newCarrier,
        service: newService !== undefined ? newService : order.shipping.service
      } 
    });

    if (newCarrier === 'ANDREANI' && updated && !updated.andreaniLinkUrl) {
      toast({
        title: 'Sin links Andreani',
        description: 'Sin links Andreani disponibles — generá más',
        variant: 'destructive',
      });
    }
  };

  const handleQuitarLinkAndreani = async (orderId: string) => {
    if (!onUpdate) return;
    try {
      await eliminarLinkAndreani(orderId);
      await onUpdate(orderId, {});
      toast({ title: 'Link quitado', description: 'El link se borró de la base de datos' });
    } catch (error) {
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'No se pudo quitar el link',
        variant: 'destructive',
      });
    }
  };

  const handleReasignarLinkAndreani = async (orderId: string) => {
    if (!onUpdate) return;
    try {
      const url = await reasignarLinkAndreani(orderId);
      await onUpdate(orderId, {});
      if (!url) {
        toast({
          title: 'Sin links Andreani',
          description: 'Sin links Andreani disponibles — generá más',
          variant: 'destructive',
        });
        return;
      }
      try {
        await navigator.clipboard.writeText(url);
      } catch {
        /* ignore */
      }
      toast({
        title: 'Link reasignado',
        description: 'Nuevo link copiado al portapapeles',
      });
    } catch (error) {
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'No se pudo reasignar el link',
        variant: 'destructive',
      });
    }
  };


  const handleRequestRehacer = (selloIds: string[]) => {
    if (!selloIds.length) return;
    setRehacerSelloIds(selloIds);
    setRehacerOpen(true);
  };

  const tableColumns = useMemo(() => {
    return createUnifiedColumns({
      onTipoChange: handleTipoChange,
      onMecanizadoChange: handleMecanizadoChange,
      onFabricacionChange: handleFabricacionChange,
      onRequestRehacer: handleRequestRehacer,
      onVentaChange: handleVentaChange,
      onEnvioEstadoChange: handleEnvioEstadoChange,
      onEnvioChange: handleEnvioChange,
      onDateChange: handleDateChange,
      onDeadlineChange: handleDeadlineChange,
      onTaskCreate: handleTaskCreate,
      onTaskUpdate: handleTaskUpdate,
      onTaskDelete: handleTaskDelete,
      editingRowId,
      onUpdate: handleUpdate,
      onExpand: toggleRow,
      onOpenClienteProfile: setClienteProfileOrder,
      isSubitem: false
    });
  }, [editingRowId, toggleRow, onUpdate]);

  const subitemColumns = useMemo(() => {
    return createUnifiedColumns({
      onTipoChange: handleTipoChange,
      onMecanizadoChange: handleMecanizadoChange,
      onFabricacionChange: handleFabricacionChange,
      onRequestRehacer: handleRequestRehacer,
      onVentaChange: handleVentaChange,
      onEnvioEstadoChange: handleEnvioEstadoChange,
      onEnvioChange: handleEnvioChange,
      onDateChange: handleDateChange,
      onDeadlineChange: handleDeadlineChange,
      onTaskCreate: handleTaskCreate,
      onTaskUpdate: handleTaskUpdate,
      onTaskDelete: handleTaskDelete,
      editingRowId,
      onUpdate: handleUpdate,
      onExpand: toggleRow,
      isSubitem: true
    });
  }, [editingRowId, toggleRow, onUpdate]);

  // Sistema unificado de columnas con redimensionamiento y reordenamiento
  const sortedColumns = useMemo(() => {
    return columns
      .sort((a, b) => a.order - b.order)
      .filter(col => !col.hidden) // Filtrar columnas ocultas
      .map(col => {
        const tableCol = tableColumns.find(tc => tc.id === col.id);
        return tableCol ? { ...tableCol, size: col.size } : null;
      })
      .filter((col): col is NonNullable<typeof col> => col !== null);
  }, [columns, tableColumns]);

  const sortedSubitemColumns = useMemo(() => {
    return columns
      .sort((a, b) => a.order - b.order)
      .filter(col => !col.hidden) // Filtrar columnas ocultas
      .map(col => {
        const tableCol = subitemColumns.find(tc => tc.id === col.id);
        return tableCol ? { ...tableCol, size: col.size } : null;
      })
      .filter((col): col is NonNullable<typeof col> => col !== null);
  }, [columns, subitemColumns]);

  const columnStateMap = useMemo(() => {
    return new Map(columns.map((col) => [col.id, col]));
  }, [columns]);

  const columnIds = columns.map(col => col.id);

  const table = useReactTable({
    data: visibleOrders,
    columns: sortedColumns,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters as any,
    state: {
      sorting,
      columnFilters: columnFilters as any,
    },
    enableColumnResizing: false, // Deshabilitar redimensionamiento de TanStack
    enableHiding: false, // Deshabilitar ocultar columnas
  });

  const handleDeleteStampMobile = async (item: OrderItem) => {
    if (!onDeleteStamp) return;
    try {
      await onDeleteStamp(item.id);
      toast({ title: 'Sello eliminado', description: `Sello "${item.designName}" eliminado del pedido` });
    } catch {
      toast({ title: 'Error', description: 'No se pudo eliminar el sello', variant: 'destructive' });
    }
  };

  const handleRowDoubleClick = (orderId: string) => setEditingRow(orderId);

  return (
    <div
      className={`rounded-md border bg-card max-md:border-0 max-md:bg-transparent transition-opacity duration-150 ${isStale ? 'opacity-70 pointer-events-none' : ''}`}
    >
      <DndTableContainer 
        columnIds={columnIds} 
        onReorder={reorderColumns}
      >
            {isMobile ? (
              <OrderCardsMobile
                orders={visibleOrders}
                columns={tableColumns}
                subitemColumns={subitemColumns}
                editingRowId={editingRowId}
                isExpanded={isExpanded}
                onToggle={toggleRow}
                onEdit={setEditingRow}
                onDownloadHojaAbc={(order, item) => void handleDownloadHojaAbc(order, item)}
                onAddStamp={onAddStamp ? openAddStamp : undefined}
                canSumarRegalo={canSumarRegalo}
                onQuitarLinkAndreani={(id) => void handleQuitarLinkAndreani(id)}
                onReasignarLinkAndreani={(id) => void handleReasignarLinkAndreani(id)}
                onDeleteOrder={setOrderToDelete}
                onDeleteStamp={onDeleteStamp ? (item) => void handleDeleteStampMobile(item) : undefined}
              />
            ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
            <thead className="border-b bg-card">
              {table.getHeaderGroups().map((headerGroup) => (
                <tr key={headerGroup.id}>
                  {headerGroup.headers.map((header) => {
                    const columnState = columnStateMap.get(header.column.id);
                    const align = (header.column.columnDef.meta as any)?.align || 'left';
                    const isContacto = header.id === 'contacto';
                    const isRestante = header.id === 'restante';
                    const isStateColumn = ['fabricacion', 'venta', 'envioEstado'].includes(header.id);
                    const paddingClass = isStateColumn ? 'px-0' : 'px-2';
                    
                    return (
                      <ResizableHeader
                        key={header.id}
                        id={header.column.id}
                        header=""
                        size={columnState?.size || 100}
                        onResize={setColumnSize}
                        className={`${paddingClass} py-4 text-xs font-medium text-muted-foreground uppercase tracking-wider relative ${isContacto ? 'border-r border-border/30' : ''} ${isRestante ? 'border-r border-border/30' : ''} ${align === 'center' ? 'text-center' : align === 'right' ? 'text-right' : 'text-left'}`}
                      >
                        {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                      </ResizableHeader>
                    );
                  })}
                </tr>
              ))}
            </thead>
          <tbody className="divide-y divide-border">
            {visibleOrders.map((order) => {
              const hasMultipleItems = order.items.length > 1;
              const isExpandedState = isExpanded(order.id);
              
              if (!hasMultipleItems) {
                const missingFiles =
                  order.items[0] != null && isSelloMissingBaseAndVector(order.items[0]);
                // Si solo tiene un item, mostrar la fila normal
                return (
                  <ContextMenu key={order.id}>
                  <ContextMenuTrigger asChild>
                      <tr 
                        data-row 
                        onDoubleClick={() => handleRowDoubleClick(order.id)} 
                        className={`hover:bg-muted/50 transition-colors ${missingFiles ? ROW_MISSING_FILES_BG : ''} ${editingRowId === order.id ? 'ring-1 ring-primary/40' : ''}`}
                      >
                        {(() => {
                          const mockRow = {
                            original: order, // Pasar el pedido completo con todos los items
                            id: `${order.id}-${order.items[0].id}`,
                            getVisibleCells: () => [],
                            cell: {} as any,
                            column: {} as any,
                            getValue: () => null,
                            renderValue: () => null,
                            table: {} as any,
                          } as any;

                          return sortedColumns.map((column) => {
                          if (!column.id) return null;
                          const columnState = columnStateMap.get(column.id);
                          const align = (column.meta as any)?.align || 'left';
                          const isContacto = column.id === 'contacto';
                          const isRestante = column.id === 'restante';
                          const isStateColumn = ['fabricacion', 'venta', 'envioEstado'].includes(column.id);
                          const isTextColumn = ['cliente', 'contacto'].includes(column.id);
                          const isDisenioColumn = column.id === 'disenio';
                          const paddingClass = isStateColumn ? 'px-0' : 'px-2';
                          const textOverflowClass = isTextColumn ? 'overflow-hidden' : isDisenioColumn ? 'overflow-hidden' : 'overflow-hidden text-ellipsis whitespace-nowrap';
                          
                        return (
                            <td 
                              key={`${order.id}-${order.items[0].id}-${column.id}`} 
                              className={`${paddingClass} py-2 h-14 align-middle ${textOverflowClass} text-sm relative ${isContacto ? 'border-r border-border/30' : ''} ${isRestante ? 'border-r border-border/30' : ''} ${align === 'center' ? 'text-center' : align === 'right' ? 'text-right' : 'text-left'}`} 
                              style={{ width: `${columnState?.size || 100}px` }}
                            >
                              {typeof column.cell === 'function' 
                                ? column.cell({ row: mockRow } as any) 
                                : column.cell ? createElement(column.cell as any, { row: mockRow } as any) : null}
                          </td>
                        );
                        });
                        })()}
                    </tr>
                  </ContextMenuTrigger>
                  <ContextMenuContent>
                      <ContextMenuItem onSelect={() => setEditingRow(order.id)}>Editar pedido</ContextMenuItem>
                      {hojaAbcMenuItem(order, order.items[0])}
                      {onAddStamp && (
                        <ContextMenuItem onSelect={() => openAddStamp(order, false)}>
                          Agregar sello
                        </ContextMenuItem>
                      )}
                      {canSumarRegalo(order) && (
                        <ContextMenuItem onSelect={() => openAddStamp(order, true)}>
                          Sumar regalo
                        </ContextMenuItem>
                      )}
                      {order.shipping?.carrier === 'ANDREANI' ? (
                        <>
                          <ContextMenuSeparator />
                          {order.andreaniLinkUrl ? (
                            <ContextMenuItem onSelect={() => void handleQuitarLinkAndreani(order.id)}>
                              Quitar link Andreani
                            </ContextMenuItem>
                          ) : null}
                          <ContextMenuItem onSelect={() => void handleReasignarLinkAndreani(order.id)}>
                            Reasignar link Andreani
                          </ContextMenuItem>
                        </>
                      ) : null}
                    <ContextMenuSeparator />
                      <ContextMenuItem className="text-red-500" onSelect={() => setOrderToDelete(order)}>Eliminar pedido</ContextMenuItem>
                  </ContextMenuContent>
                </ContextMenu>
                );
              }
              
              const summaryMissingFiles = orderHasSelloMissingFiles(order);
              // Si tiene múltiples items, mostrar fila expandible
              return (
                <Fragment key={order.id}>
                  {/* Fila resumen con animación mejorada */}
                  <ContextMenu>
                  <ContextMenuTrigger asChild>
                  <tr className={`border-b hover:bg-primary/5 transition-colors duration-150 cursor-pointer group ${summaryMissingFiles ? ROW_MISSING_FILES_BG : ''} ${isExpandedState ? 'summary-row-expanded' : ''} ${isCollapsing(order.id) ? 'summary-row-collapsing' : ''} ${isExpanding(order.id) ? 'summary-row-expanding' : ''}`}>
                    {(() => {
                      const mockRow = {
                        original: order, // Usar el pedido completo
                        id: `${order.id}-summary`,
                        getVisibleCells: () => [],
                        cell: {} as any,
                        column: {} as any,
                        getValue: () => null,
                        renderValue: () => null,
                        table: {} as any,
                      } as any;

                      return sortedColumns.map((column) => {
                      if (!column.id) return null;
                      const columnState = columnStateMap.get(column.id);
                      const align = (column.meta as any)?.align || 'left';
                      const isContacto = column.id === 'contacto';
                      const isRestante = column.id === 'restante';
                      const isStateColumn = ['fabricacion', 'venta', 'envioEstado'].includes(column.id);
                      const isTextColumn = ['cliente', 'contacto'].includes(column.id);
                      const isDisenioColumn = column.id === 'disenio';
                      const paddingClass = isStateColumn ? 'px-0' : 'px-2';
                      const textOverflowClass = isTextColumn ? 'overflow-hidden' : isDisenioColumn ? 'overflow-hidden' : 'overflow-hidden text-ellipsis whitespace-nowrap';
                      
                      return (
                        <td 
                          key={`${order.id}-summary-${column.id}`} 
                          className={`${paddingClass} py-3 h-12 align-middle ${textOverflowClass} text-sm relative ${isContacto ? 'border-r border-border/30' : ''} ${isRestante ? 'border-r border-border/30' : ''} ${align === 'center' ? 'text-center' : align === 'right' ? 'text-right' : 'text-left'}`} 
                          style={{ width: `${columnState?.size || 100}px` }}
                        >
                          {/* Usar el mismo componente de celda que las filas individuales */}
                          {typeof column.cell === 'function' 
                            ? column.cell({ row: mockRow } as any) 
                            : column.cell ? createElement(column.cell as any, { row: mockRow } as any) : null}
                        </td>
                      );
                      });
                    })()}
                  </tr>
                  </ContextMenuTrigger>
                  <ContextMenuContent>
                    <ContextMenuItem onSelect={() => setEditingRow(order.id)}>Editar pedido</ContextMenuItem>
                    {hojaAbcMenuItem(order)}
                    {onAddStamp && (
                      <ContextMenuItem onSelect={() => openAddStamp(order, false)}>
                        Agregar sello
                      </ContextMenuItem>
                    )}
                    {canSumarRegalo(order) && (
                      <ContextMenuItem onSelect={() => openAddStamp(order, true)}>
                        Sumar regalo
                      </ContextMenuItem>
                    )}
                    <ContextMenuSeparator />
                    <ContextMenuItem className="text-red-500" onSelect={() => setOrderToDelete(order)}>Eliminar pedido</ContextMenuItem>
                  </ContextMenuContent>
                  </ContextMenu>
                  
                  {/* Filas expandidas */}
                  {isExpandedState && order.items.map((item, index) => {
                    const itemMissingFiles = isSelloMissingBaseAndVector(item);
                    return (
                    <ContextMenu key={`${order.id}-${item.id}`}>
                      <ContextMenuTrigger asChild>
                         <tr 
                           data-row 
                           onDoubleClick={() => handleRowDoubleClick(order.id)} 
                           className={`hover:bg-muted/30 transition-colors duration-150 relative ${itemMissingFiles ? ROW_MISSING_FILES_BG : 'bg-muted/5'} ${editingRowId === order.id ? 'ring-1 ring-primary/40' : ''} ${isCollapsing(order.id) ? 'expandable-item-exit' : 'expandable-item-enter'}`}
                           style={{
                             animationDelay: '0ms',
                             marginBottom: index < order.items.length - 1 ? '2px' : '0px',
                             borderLeft: itemMissingFiles ? '2px solid rgb(248 113 113)' : '2px solid #d1d5db',
                           }}
                         >
                          {(() => {
                            const mockRow = {
                              original: { ...order, items: [item] }, // Solo el item actual para filas expandidas
                              id: `${order.id}-${item.id}`,
                              getVisibleCells: () => [],
                              cell: {} as any,
                              column: {} as any,
                              getValue: () => null,
                              renderValue: () => null,
                              table: {} as any,
                            } as any;

                            return sortedSubitemColumns.map((column) => {
                            if (!column.id) return null;
                            
                            // Columnas que deben estar vacías en las filas expandidas
                            const columnsToHideInExpandedView = ['fecha', 'cliente', 'contacto', 'envio', 'envioEstado', 'seguimiento'];
                            const shouldHideColumn = columnsToHideInExpandedView.includes(column.id);
                            const columnState = columnStateMap.get(column.id);
                            const align = (column.meta as any)?.align || 'left';
                            const isContacto = column.id === 'contacto';
                            const isRestante = column.id === 'restante';
                            const isStateColumn = ['fabricacion', 'venta', 'envioEstado'].includes(column.id);
                            const isTextColumn = ['cliente', 'contacto'].includes(column.id);
                            const isDisenioColumn = column.id === 'disenio';
                            const paddingClass = isStateColumn ? 'px-0' : 'px-2';
                            const textOverflowClass = isTextColumn ? 'overflow-hidden' : isDisenioColumn ? 'overflow-hidden' : 'overflow-hidden text-ellipsis whitespace-nowrap';
                            
                            return (
                              <td 
                                key={`${order.id}-${item.id}-${column.id}`} 
                                className={`${paddingClass} py-2 h-14 align-middle ${textOverflowClass} text-sm relative ${isContacto ? 'border-r border-border/30' : ''} ${isRestante ? 'border-r border-border/30' : ''} ${align === 'center' ? 'text-center' : align === 'right' ? 'text-right' : 'text-left'}`} 
                                style={{ width: `${columnState?.size || 100}px` }}
                              >
                                {shouldHideColumn ? (
                                  // Mostrar celda vacía para columnas ocultas en filas expandidas
                                  <span className="text-muted-foreground/60 text-xs">—</span>
                                ) : (
                                  // Mostrar contenido normal para otras columnas
                                  typeof column.cell === 'function' 
                                    ? column.cell({ row: mockRow } as any) 
                                    : column.cell ? createElement(column.cell as any, { row: mockRow } as any) : null
                                )}
                              </td>
                            );
                            });
                          })()}
                        </tr>
                      </ContextMenuTrigger>
                      <ContextMenuContent>
                        <ContextMenuItem onSelect={() => setEditingRow(order.id)}>Editar pedido</ContextMenuItem>
                        {hojaAbcMenuItem(order, item)}
                        {onAddStamp && (
                          <ContextMenuItem onSelect={() => openAddStamp(order, false)}>
                            Agregar sello
                          </ContextMenuItem>
                        )}
                        {canSumarRegalo(order) && (
                          <ContextMenuItem onSelect={() => openAddStamp(order, true)}>
                            Sumar regalo
                          </ContextMenuItem>
                        )}
                        {onDeleteStamp && order.items.length > 1 && (
                          <>
                            <ContextMenuSeparator />
                            <ContextMenuItem 
                              className="text-red-500" 
                              onSelect={async () => {
                                if (item.id && onDeleteStamp) {
                                  try {
                                    await onDeleteStamp(item.id);
                                    toast({ title: 'Sello eliminado', description: `Sello "${item.designName}" eliminado del pedido` });
                                  } catch (error) {
                                    toast({ title: 'Error', description: 'No se pudo eliminar el sello', variant: 'destructive' });
                                  }
                                }
                              }}
                            >
                              Eliminar sello
                            </ContextMenuItem>
                          </>
                        )}
                        {order.shipping?.carrier === 'ANDREANI' ? (
                          <>
                            <ContextMenuSeparator />
                            {order.andreaniLinkUrl ? (
                              <ContextMenuItem onSelect={() => void handleQuitarLinkAndreani(order.id)}>
                                Quitar link Andreani
                              </ContextMenuItem>
                            ) : null}
                            <ContextMenuItem onSelect={() => void handleReasignarLinkAndreani(order.id)}>
                              Reasignar link Andreani
                            </ContextMenuItem>
                          </>
                        ) : null}
                        <ContextMenuSeparator />
                        <ContextMenuItem className="text-red-500" onSelect={() => setOrderToDelete(order)}>Eliminar pedido</ContextMenuItem>
                      </ContextMenuContent>
                    </ContextMenu>
                  );
                  })}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
            )}
      {hasMoreOrders && (
        <div className="flex items-center justify-between border-t px-4 py-3 text-sm text-muted-foreground max-md:mt-4 max-md:flex-col max-md:gap-3 max-md:border-t-0 max-md:p-0">
          <span>
            Mostrando {visibleOrders.length} de {filteredOrders.length} pedidos
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="max-md:h-11 max-md:w-full"
            onClick={() => setVisibleCount((n) => n + ORDERS_PAGE_SIZE)}
          >
            Cargar más ({Math.min(ORDERS_PAGE_SIZE, filteredOrders.length - visibleCount)})
          </Button>
        </div>
      )}
      </DndTableContainer>
      
      {/* Diálogo para agregar sello */}
      {selectedOrderForStamp && onAddStamp && (
        <AddStampDialog
          open={addStampDialogOpen}
          onOpenChange={(open) => {
            setAddStampDialogOpen(open);
            if (!open) {
              setSelectedOrderForStamp(null);
              setAddStampAsGift(false);
            }
          }}
          order={selectedOrderForStamp}
          forceGift={addStampAsGift}
          onAddStamp={async (orderId, item, files) => {
            await onAddStamp(orderId, item, files);
            setAddStampDialogOpen(false);
            setSelectedOrderForStamp(null);
            setAddStampAsGift(false);
          }}
        />
      )}

      <ClienteProfileDialog
        open={Boolean(clienteProfileOrder?.customer.id)}
        onOpenChange={(open) => {
          if (!open) setClienteProfileOrder(null);
        }}
        clienteId={clienteProfileOrder?.customer.id ?? null}
        fallbackName={[clienteProfileOrder?.customer.firstName, clienteProfileOrder?.customer.lastName]
          .filter(Boolean)
          .join(' ')
          .trim()}
      />

      <ConfirmDialog
        open={orderToDelete != null}
        onOpenChange={(open) => {
          if (!open) setOrderToDelete(null);
        }}
        title="¿Estás seguro de que querés eliminar?"
        description={
          orderToDelete
            ? `Se va a eliminar el pedido de ${
                [orderToDelete.customer.firstName, orderToDelete.customer.lastName]
                  .filter(Boolean)
                  .join(' ')
                  .trim() || 'este cliente'
              } con todos sus sellos. No se puede deshacer.`
            : ''
        }
        confirmLabel="Sí"
        cancelLabel="No"
        variant="destructive"
        onConfirm={() => {
          if (orderToDelete) void handleDelete(orderToDelete.id);
        }}
      />

      <RehacerDialog
        open={rehacerOpen}
        selloIds={rehacerSelloIds}
        onOpenChange={(open) => {
          setRehacerOpen(open);
          if (!open) setRehacerSelloIds([]);
        }}
        onConfirmed={() => {
          void fetchOrders({ silent: true });
        }}
      />
    </div>
  );
}

export const OrdersTable = memo(OrdersTableInner);
