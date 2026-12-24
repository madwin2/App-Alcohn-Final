import { useEffect, useMemo } from 'react';
import { useOrdersActions, useOrdersState } from '@/lib/hooks/useOrders';
import { Search, Filter, ArrowUpDown, Plus, Image, Download, FileUp, Database } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { StateChips } from './StateChips';
import { useOrdersStore } from '@/lib/state/orders.store';
import { getFabricationCounts, filterOrders, MIN_SEARCH_CHARS_FULL_DATABASE } from '@/lib/utils/orders.utils';
import { FabricationState, Order } from '@/lib/types/index';

interface OrdersHeaderProps {
  orders: Order[];
  onNewOrder: () => void;
  onFilters: () => void;
  onSort: () => void;
  onUploadPhotos?: () => void;
  onUploadTracking?: () => void;
  onExportVentas?: () => void;
  onStateFilter: (state: FabricationState) => void;
  activeStates: FabricationState[];
}

export function OrdersHeader({ 
  orders,
  onNewOrder, 
  onFilters, 
  onSort,
  onUploadPhotos,
  onUploadTracking,
  onExportVentas,
  onStateFilter,
  activeStates 
}: OrdersHeaderProps) {
  const { searchQuery, setSearchQuery, searchAcrossDatabase, setSearchAcrossDatabase, filters, sort } = useOrdersStore();
  const { ensureFullCatalog } = useOrdersActions();
  const { loadingFullCatalog, fullCatalogLoaded } = useOrdersState();

  useEffect(() => {
    if (!searchAcrossDatabase) return;
    const q = searchQuery.trim();
    if (q.length >= MIN_SEARCH_CHARS_FULL_DATABASE || !fullCatalogLoaded) {
      void ensureFullCatalog();
    }
  }, [searchAcrossDatabase, searchQuery, ensureFullCatalog, fullCatalogLoaded]);

  // Filtrar pedidos según los filtros aplicados
  const filteredOrders = useMemo(() => {
    return filterOrders(orders, searchQuery, filters, sort, searchAcrossDatabase);
  }, [orders, searchQuery, filters, sort, searchAcrossDatabase]);

  const normalizedSearchKey = searchQuery.toLowerCase().trim().replace(/\s+/g, ' ');

  const activeOrdersCount = filteredOrders.length;
  const counts = getFabricationCounts(filteredOrders);

  return (
    <div className="space-y-4">
      {/* Título y búsqueda */}
      <div className="flex items-center justify-between max-md:flex-col max-md:items-stretch max-md:gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold">
            Pedidos
          </h1>
          <p className="text-xs text-gray-400">
            Total: {activeOrdersCount} • Sin hacer: {counts['SIN_HACER']} • Hecho: {counts['HECHO']}
          </p>
        </div>
        
        <div className="flex items-center gap-2 max-md:flex-wrap">
          {/* Buscador */}
          <div className="relative max-md:min-w-0 max-md:flex-1">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder={
                searchAcrossDatabase
                  ? `Buscar en toda la base (mín. ${MIN_SEARCH_CHARS_FULL_DATABASE} letras)...`
                  : 'Buscar pedidos...'
              }
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10 w-64 max-md:w-full"
            />
          </div>

          {/* En celular estas acciones van en una fila que se desliza; en escritorio `contents` no cambia nada. */}
          <div className="fila-deslizable contents max-md:order-last max-md:-mx-4 max-md:flex max-md:w-[calc(100%+2rem)] max-md:gap-2 max-md:px-4 [&>button]:max-md:h-10 [&>button]:max-md:shrink-0">
          <Button
            variant={searchAcrossDatabase ? 'default' : 'outline'}
            size="sm"
            onClick={() => {
              const next = !searchAcrossDatabase;
              setSearchAcrossDatabase(next);
              if (next) void ensureFullCatalog();
            }}
            className="gap-2"
            title="Con 4+ caracteres en el buscador: búsqueda en toda la base sin filtros. Con menos: misma vista que con filtros."
            disabled={loadingFullCatalog}
          >
            <Database className="h-4 w-4" />
            {loadingFullCatalog ? 'Cargando…' : 'Toda la base'}
          </Button>

          {/* Ordenar */}
          <Button
            variant="outline"
            size="sm"
            onClick={onSort}
            className="gap-2"
          >
            <ArrowUpDown className="h-4 w-4" />
            Ordenar
          </Button>

          {/* Filtros */}
          <Button
            variant="outline"
            size="sm"
            onClick={onFilters}
            className="gap-2"
          >
            <Filter className="h-4 w-4" />
            Filtros
          </Button>

          {/* Subir Fotos */}
          {onUploadPhotos && (
            <Button
              variant="outline"
              size="sm"
              onClick={onUploadPhotos}
              className="gap-2"
            >
              <Image className="h-4 w-4" />
              Subir Fotos
            </Button>
          )}

          {onUploadTracking && (
            <Button
              variant="outline"
              size="sm"
              onClick={onUploadTracking}
              className="gap-2"
            >
              <FileUp className="h-4 w-4" />
              Subir seguimientos
            </Button>
          )}

          {/* Exportar ventas */}
          {onExportVentas && (
            <Button
              variant="outline"
              size="sm"
              onClick={onExportVentas}
              className="gap-2"
            >
              <Download className="h-4 w-4" />
              Exportar ventas
            </Button>
          )}

          </div>

          {/* Nuevo Pedido */}
          <Button
            onClick={onNewOrder}
            className="gap-2"
          >
            <Plus className="h-4 w-4" />
            Nuevo
          </Button>
        </div>
      </div>
      {searchAcrossDatabase &&
      normalizedSearchKey.length > 0 &&
      normalizedSearchKey.length < MIN_SEARCH_CHARS_FULL_DATABASE ? (
        <p className="text-xs text-muted-foreground">
          Con menos de {MIN_SEARCH_CHARS_FULL_DATABASE} caracteres seguís viendo la vista con filtros;
          escribí al menos {MIN_SEARCH_CHARS_FULL_DATABASE} para buscar en toda la base (sin filtros).
        </p>
      ) : null}

    </div>
  );
}
