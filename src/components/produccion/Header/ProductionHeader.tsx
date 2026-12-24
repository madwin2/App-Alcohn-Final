import { Search, Filter, ArrowUpDown, Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useProductionStore } from '@/lib/state/production.store';
import { ProductionItem } from '@/lib/types/index';

interface ProductionHeaderProps {
  items: ProductionItem[];
  onFilters: () => void;
  onSort: () => void;
}

export function ProductionHeader({ 
  items,
  onFilters, 
  onSort
}: ProductionHeaderProps) {
  const { searchQuery, setSearchQuery, showPreviews, setShowPreviews } = useProductionStore();
  
  const activeItemsCount = items.length;
  const pendingCount = items.filter(item => item.productionState === 'PENDIENTE').length;
  const completedCount = items.filter(item => item.productionState === 'COMPLETADO').length;

  return (
    <div className="space-y-4">
      {/* Título y búsqueda */}
      <div className="flex items-center justify-between max-md:flex-col max-md:items-stretch max-md:gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold">
            Producción
          </h1>
          <p className="text-xs text-gray-400">
            Total: {activeItemsCount} • Pendientes: {pendingCount} • Completados: {completedCount}
          </p>
        </div>
        
        <div className="flex items-center gap-2 max-md:flex-wrap">
          {/* Buscador */}
          <div className="relative max-md:min-w-0 max-md:flex-1">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar producción..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10 w-64 max-md:w-full"
            />
          </div>

          {/* En celular estas acciones van en una fila propia; en escritorio `contents` no cambia nada. */}
          <div className="fila-deslizable contents max-md:order-last max-md:-mx-4 max-md:flex max-md:w-[calc(100%+2rem)] max-md:gap-2 max-md:px-4 [&>button]:max-md:h-10 [&>button]:max-md:shrink-0">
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

          {/* Toggle Previsualizaciones */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const newValue = !showPreviews;
              console.log('ProductionHeader - Cambiando showPreviews de', showPreviews, 'a', newValue);
              setShowPreviews(newValue);
            }}
            className="gap-2 max-md:hidden"
          >
            {showPreviews ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            {showPreviews ? 'Ocultar' : 'Mostrar'}
          </Button>
          </div>

        </div>
      </div>

    </div>
  );
}
