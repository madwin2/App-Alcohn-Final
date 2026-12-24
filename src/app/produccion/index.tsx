import { useState, useEffect, useMemo } from 'react';
import { AppMain } from '@/components/layout/AppMain';
import { ProductionHeader } from '@/components/produccion/Header/ProductionHeader';
import { ProductionTable } from '@/components/produccion/Table/ProductionTable';
import { ProductionFiltersDialog } from '@/components/produccion/Filters/ProductionFiltersDialog';
import { ProductionSorterDialog } from '@/components/produccion/Sorter/ProductionSorterDialog';
import { Toaster } from '@/components/ui/toaster';
import { useProduction } from '@/lib/hooks/useProduction';
import { useProductionStore } from '@/lib/state/production.store';
import { useTableViewPersistence } from '@/lib/hooks/useTableViewPersistence';

export default function ProduccionPage() {
  const { items, loading, error, updateItem, fetchItems } = useProduction();
  const [showFilters, setShowFilters] = useState(false);
  const [showSorter, setShowSorter] = useState(false);
  
  const store = useProductionStore();
  const {
    configLoaded,
    loadConfig,
    getConfigForSave,
  } = store;

  const itemCountByOrderId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      counts.set(item.orderId, (counts.get(item.orderId) ?? 0) + 1);
    }
    return counts;
  }, [items]);

  // Marcar como cargado si no hay usuario (para evitar esperar)
  useEffect(() => {
    if (!configLoaded) {
      store.setConfigLoaded(true);
    }
  }, [configLoaded, store]);

  // Persistir configuración de la tabla
  useTableViewPersistence(
    'produccion',
    getConfigForSave(),
    loadConfig,
    configLoaded
  );

  return (
    <AppMain className="flex flex-col">
        {/* Header */}
        <div className="border-b bg-background p-6 max-md:px-4 max-md:py-4">
          {!loading && !error && (
            <ProductionHeader
              items={items}
              onFilters={() => setShowFilters(true)}
              onSort={() => setShowSorter(true)}
            />
          )}
        </div>

        {/* Table */}
        <div className="flex-1 p-6 overflow-hidden max-md:px-3 max-md:py-4">
          {loading ? (
            <div className="flex items-center justify-center h-full">
              <p className="text-muted-foreground">Cargando items de producción...</p>
            </div>
          ) : error ? (
            <div className="flex items-center justify-center h-full">
              <p className="text-destructive">Error: {error.message}</p>
            </div>
          ) : (
            <ProductionTable
              items={items}
              onUpdateItem={updateItem}
              onRefreshItems={fetchItems}
              itemCountByOrderId={itemCountByOrderId}
            />
          )}
        </div>

      {/* Dialogs */}
      <ProductionFiltersDialog
        open={showFilters}
        onOpenChange={setShowFilters}
      />
      
      <ProductionSorterDialog
        open={showSorter}
        onOpenChange={setShowSorter}
      />
      

      {/* Toast notifications */}
      <Toaster />
    </AppMain>
  );
}
