'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, PenTool, Search } from 'lucide-react';
import { AppMain } from '@/components/layout/AppMain';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { Toaster } from '@/components/ui/toaster';
import { useToast } from '@/components/ui/use-toast';
import { cn } from '@/lib/utils/cn';
import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { downloadMockupAsset, hasMockupHistoryPreview, resolveMockupStorageRef } from '@/lib/utils/mockupStorage';
import { listMockupSolicitudes, resolveMockupWhatsapp, type MockupSolicitudListRow } from '@/lib/supabase/services/mockupSolicitudes.service';
import { MockupStorageImage } from './MockupStorageImage';
import { MuestrasWorkspace, type MuestrasWorkspaceHandle } from './editor/MuestrasWorkspace';
import {
  MOCKUP_STRIP_SHEET_MS,
  StripCardAtmosphere,
  stripFadeKindForPage,
} from './StripCardAtmosphere';
const WHEEL_COOLDOWN_MS = 750;

/** Traemos más filas y filtramos las vacías para llenar el historial con muestras reales. */
const HISTORY_FETCH_LIMIT = 500;
const HISTORY_DISPLAY_LIMIT = 180;

const MOCKUPS_SHEET_TWEEN =
  'transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform';

type MockupThumbKind = 'mockup_cuero' | 'mockup_madera' | 'optimized' | 'base';

function thumbKind(item: MockupSolicitudListRow): MockupThumbKind | null {
  if (resolveMockupStorageRef(item, 'mockup_cuero')) return 'mockup_cuero';
  if (resolveMockupStorageRef(item, 'mockup_madera')) return 'mockup_madera';
  if (resolveMockupStorageRef(item, 'optimized')) return 'optimized';
  if (resolveMockupStorageRef(item, 'base')) return 'base';
  return null;
}

function optimizedDownloadFilename(item: MockupSolicitudListRow): string {
  const slug = (item.nombre_slug || item.nombre_muestra || `muestra-${item.id.slice(0, 8)}`)
    .trim()
    .replace(/[^\w.-]+/g, '_');
  return `${slug}_optimizado.png`;
}

function hasOptimizedAsset(item: MockupSolicitudListRow): boolean {
  return Boolean(resolveMockupStorageRef(item, 'optimized'));
}

function hasBaseAsset(item: MockupSolicitudListRow): boolean {
  return Boolean(resolveMockupStorageRef(item, 'base'));
}

function baseDownloadFilename(item: MockupSolicitudListRow): string {
  const slug = (item.nombre_slug || item.nombre_muestra || `muestra-${item.id.slice(0, 8)}`)
    .trim()
    .replace(/[^\w.-]+/g, '_');
  const ext = item.archivo_base_path?.split('.').pop()?.toLowerCase() || 'png';
  return `${slug}_original.${ext}`;
}

async function downloadOptimizedMockupFile(item: MockupSolicitudListRow): Promise<void> {
  await downloadMockupAsset(item, 'optimized', optimizedDownloadFilename(item));
}

async function downloadBaseMockupFile(item: MockupSolicitudListRow): Promise<void> {
  await downloadMockupAsset(item, 'base', baseDownloadFilename(item));
}

function HistoryItemCell({ item, onOpenInEditor }: { item: MockupSolicitudListRow; onOpenInEditor: () => void }) {
  const { toast } = useToast();
  const isMobile = useIsMobile();
  const thumb = thumbKind(item);
  const canDownloadOptimized = hasOptimizedAsset(item);
  const canDownloadBase = hasBaseAsset(item);
  const name = item.nombre_muestra || item.nombre_slug || 'Sin nombre';
  /** Versión de la muestra (editor de muestras); las viejas no tienen. */
  const version = (item.validacion as { version?: number } | null)?.version ?? null;
  const phone = resolveMockupWhatsapp(item);
  const dateStr = new Date(item.created_at).toLocaleString('es-AR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

  const handleDownloadOptimized = async () => {
    if (!canDownloadOptimized) {
      toast({
        title: 'Sin archivo optimizado',
        description: 'Esta muestra no tiene imagen optimizada guardada.',
        variant: 'destructive',
      });
      return;
    }
    try {
      await downloadOptimizedMockupFile(item);
      toast({
        title: 'Descarga iniciada',
        description: 'Se está descargando el archivo optimizado.',
      });
    } catch (error) {
      toast({
        title: 'Error al descargar',
        description: error instanceof Error ? error.message : 'No se pudo descargar el archivo optimizado',
        variant: 'destructive',
      });
    }
  };

  const handleDownloadBase = async () => {
    if (!canDownloadBase) {
      toast({
        title: 'Sin archivo base',
        description: 'Esta muestra no tiene logo original guardado.',
        variant: 'destructive',
      });
      return;
    }
    try {
      await downloadBaseMockupFile(item);
      toast({
        title: 'Descarga iniciada',
        description: 'Se está descargando el archivo base.',
      });
    } catch (error) {
      toast({
        title: 'Error al descargar',
        description: error instanceof Error ? error.message : 'No se pudo descargar el archivo base',
        variant: 'destructive',
      });
    }
  };

  const shell = (
    <div className="relative w-full min-w-0 max-w-full aspect-[4/3] overflow-hidden rounded-3xl bg-muted/25 shadow-[0_14px_44px_-14px_rgba(0,0,0,0.55)]">
      {thumb ? (
        <MockupStorageImage
          row={item}
          kind={thumb}
          alt=""
          className="relative z-0 block h-full w-full object-contain object-center transition-transform duration-300 ease-out group-hover:[transform:scale(1,1.03)]"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-muted/45 text-[10px] text-muted-foreground">
          Sin vista previa
        </div>
      )}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/88 via-black/48 to-transparent px-3 pb-2.5 pt-12">
        <p className="truncate text-[11px] font-semibold leading-tight tracking-tight text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)] sm:text-xs">
          {name}
          {version && version > 1 ? <span className="ml-1 rounded bg-white/10 px-1 text-[9px] tabular-nums text-muted-foreground">v{version}</span> : null}
        </p>
        <p className="truncate text-[10px] text-white/90 drop-shadow-[0_1px_1px_rgba(0,0,0,0.5)]">{phone ?? 'Sin teléfono'}</p>
        <p className="text-[9px] tabular-nums text-white/78 drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)] sm:text-[10px]">{dateStr}</p>
      </div>
    </div>
  );

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          title="Clic derecho: abrir en el editor o descargar archivos"
          onClick={(e) => {
            // En el celular no hay clic derecho: un toque abre el mismo menú.
            if (!isMobile) return;
            e.currentTarget.dispatchEvent(
              new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY }),
            );
          }}
          className={cn(
            'group block w-full min-w-0 max-w-full rounded-3xl outline-none [-webkit-tap-highlight-color:transparent] ring-offset-0 focus-visible:ring-2 focus-visible:ring-white/35 focus-visible:ring-offset-0',
          )}
        >
          {shell}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="z-[200]">
        <ContextMenuItem disabled={!canDownloadOptimized && !canDownloadBase} onSelect={onOpenInEditor}>
          <PenTool className="mr-2 h-4 w-4" aria-hidden />
          Abrir en el editor (guardar hace una versión nueva)
        </ContextMenuItem>
        <ContextMenuItem
          disabled={!canDownloadBase}
          onSelect={() => void handleDownloadBase()}
        >
          <Download className="mr-2 h-4 w-4" aria-hidden />
          Descargar archivo base
        </ContextMenuItem>
        <ContextMenuItem
          disabled={!canDownloadOptimized}
          onSelect={() => void handleDownloadOptimized()}
        >
          <Download className="mr-2 h-4 w-4" aria-hidden />
          Descargar archivo optimizado
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

export default function MockupsPage() {
  const isMobile = useIsMobile();
  const [history, setHistory] = useState<MockupSolicitudListRow[]>([]);

  /** 0 = carril en página de creaciones. 1 = carril en historial (misma transición vertical que entre páginas de muestras). */
  const [tanda, setTanda] = useState(0);
  const [historyPage, setHistoryPage] = useState(0);
  const [historyQuery, setHistoryQuery] = useState('');
  const [slotsPerPage, setSlotsPerPage] = useState(12);
  const [historyGridCols, setHistoryGridCols] = useState(6);
  const [historyGridRows, setHistoryGridRows] = useState(2);
  const [historyPagePx, setHistoryPagePx] = useState(400);

  const workspaceRef = useRef<MuestrasWorkspaceHandle>(null);
  const historyViewportRef = useRef<HTMLDivElement>(null);
  const wheelCooldownRef = useRef(false);

  const refreshHistory = useCallback(async () => {
    const { data, error } = await listMockupSolicitudes(HISTORY_FETCH_LIMIT);
    if (error) {
      console.warn(error);
      return;
    }
    setHistory(
      data.filter(hasMockupHistoryPreview).slice(0, HISTORY_DISPLAY_LIMIT),
    );
  }, []);

  useEffect(() => {
    void refreshHistory();
  }, [refreshHistory]);

  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    if (!q) return history;
    return history.filter((item) => {
      const name = (item.nombre_muestra || item.nombre_slug || '').toLowerCase();
      const wa = (resolveMockupWhatsapp(item) || '').toLowerCase();
      return name.includes(q) || wa.includes(q) || item.id.toLowerCase().includes(q);
    });
  }, [history, historyQuery]);

  const historyChunks = useMemo(() => {
    const n = Math.max(slotsPerPage, 1);
    const out: MockupSolicitudListRow[][] = [];
    for (let i = 0; i < filteredHistory.length; i += n) {
      out.push(filteredHistory.slice(i, i + n));
    }
    return out;
  }, [filteredHistory, slotsPerPage]);

  /** Páginas del carril bajo “Creaciones”: vacío sin datos, vacío por búsqueda, o grillas por chunk. */
  const historyStripPages = useMemo(() => {
    if (filteredHistory.length === 0) {
      return [{ kind: 'empty' as const, message: 'No hay solicitudes guardadas todavía.' }];
    }
    if (historyChunks.length === 0) {
      return [{ kind: 'empty' as const, message: 'Nada coincide con la búsqueda.' }];
    }
    return historyChunks.map((chunk) => ({ kind: 'grid' as const, chunk }));
  }, [filteredHistory.length, historyChunks]);

  const totalPages = Math.max(1, historyStripPages.length);

  const stripOffsetIndex = tanda === 0 ? 0 : 1 + historyPage;

  const prevStripOffsetRef = useRef(stripOffsetIndex);
  const sheetAnimClearRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [sheetAnim, setSheetAnim] = useState<{ from: number; to: number } | null>(null);

  useEffect(() => {
    const prev = prevStripOffsetRef.current;
    if (stripOffsetIndex === prev) return;
    if (sheetAnimClearRef.current) {
      clearTimeout(sheetAnimClearRef.current);
      sheetAnimClearRef.current = null;
    }
    setSheetAnim({ from: prev, to: stripOffsetIndex });
    prevStripOffsetRef.current = stripOffsetIndex;
    sheetAnimClearRef.current = setTimeout(() => {
      setSheetAnim(null);
      sheetAnimClearRef.current = null;
    }, MOCKUP_STRIP_SHEET_MS + 90);
  }, [stripOffsetIndex]);

  useEffect(() => {
    return () => {
      if (sheetAnimClearRef.current) {
        clearTimeout(sheetAnimClearRef.current);
        sheetAnimClearRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    setHistoryPage((p) => Math.min(p, Math.max(0, totalPages - 1)));
  }, [totalPages]);

  useLayoutEffect(() => {
    const el = historyViewportRef.current;
    if (!el) return;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      const h = rect.height;
      const w = rect.width;
      if (h < 40 || w < 40) return;
      setHistoryPagePx(Math.max(220, Math.round(h)));

      // Celular: dos columnas y la página se desliza con el dedo.
      if (isMobile) {
        setHistoryGridCols(2);
        setHistoryGridRows(8);
        setSlotsPerPage(16);
        return;
      }

      const gapX = 12;
      const gapY = 16;
      const minColW = 100;
      const maxCols = Math.min(12, Math.max(4, Math.floor((w + gapX) / (minColW + gapX))));

      let bestCols = 6;
      let bestRows = 2;
      let bestWaste = Number.POSITIVE_INFINITY;
      let bestSlots = 12;
      let found = false;

      for (let cols = 4; cols <= maxCols; cols++) {
        const colW = (w - gapX * (cols - 1)) / cols;
        if (colW < minColW - 4) continue;
        found = true;
        const cellH = colW * (3 / 4);
        const rows = Math.max(1, Math.floor((h + gapY) / (cellH + gapY)));
        const usedH = rows * cellH + Math.max(0, rows - 1) * gapY;
        const waste = h - usedH;
        const slots = cols * rows;
        if (waste < bestWaste - 0.5 || (Math.abs(waste - bestWaste) <= 0.5 && slots > bestSlots)) {
          bestWaste = waste;
          bestCols = cols;
          bestRows = rows;
          bestSlots = slots;
        }
      }

      if (!found) {
        const cols = Math.min(6, maxCols);
        const colW = (w - gapX * (cols - 1)) / cols;
        const cellH = Math.max(64, colW * (3 / 4));
        const rows = Math.max(1, Math.floor((h + gapY) / (cellH + gapY)));
        bestCols = cols;
        bestRows = rows;
        bestSlots = cols * rows;
      }

      const slots = Math.min(180, Math.max(6, bestCols * bestRows));
      setHistoryGridCols(bestCols);
      setHistoryGridRows(bestRows);
      setSlotsPerPage(slots);
    };

    measure();
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    const t = window.setTimeout(measure, 360);
    return () => {
      window.clearTimeout(t);
      ro.disconnect();
    };
  }, [filteredHistory.length, tanda, isMobile]);

  useEffect(() => {
    const bumpCooldown = () => {
      wheelCooldownRef.current = true;
      window.setTimeout(() => {
        wheelCooldownRef.current = false;
      }, WHEEL_COOLDOWN_MS);
    };

    const shouldIgnoreWheelForFocus = (e: WheelEvent) => {
      // El editor usa la rueda para el zoom.
      if (e.target instanceof Element && e.target.closest('[data-mockup-editor]')) return true;
      const ae = document.activeElement;
      if (ae instanceof HTMLTextAreaElement) return true;
      if (ae instanceof HTMLInputElement && ae.closest('[data-mockup-history-search]')) return true;
      return false;
    };

    const handleWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 5) return;
      if (shouldIgnoreWheelForFocus(e)) return;

      e.preventDefault();
      if (wheelCooldownRef.current) return;
      bumpCooldown();

      if (e.deltaY > 0) {
        if (tanda === 0) {
          setTanda(1);
          setHistoryPage(0);
        } else {
          setHistoryPage((p) => Math.min(p + 1, totalPages - 1));
        }
      } else {
        if (tanda === 1 && historyPage > 0) {
          setHistoryPage((p) => p - 1);
        } else if (tanda === 1) {
          setTanda(0);
        }
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const t = e.target;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) {
        return;
      }
      // En la hoja del editor las flechas y Inicio son del editor.
      if (tanda === 0 && e.key !== 'PageDown' && e.key !== 'PageUp') return;
      if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault();
        if (wheelCooldownRef.current) return;
        bumpCooldown();
        if (tanda === 0) {
          setTanda(1);
          setHistoryPage(0);
        } else {
          setHistoryPage((p) => Math.min(p + 1, totalPages - 1));
        }
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        if (wheelCooldownRef.current) return;
        bumpCooldown();
        if (tanda === 1 && historyPage > 0) setHistoryPage((p) => p - 1);
        else if (tanda === 1) setTanda(0);
      } else if (e.key === 'Home') {
        e.preventDefault();
        setTanda(0);
        setHistoryPage(0);
      }
    };

    window.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [tanda, historyPage, totalPages]);

  return (
    <AppMain className="flex h-dvh min-h-0 flex-col overflow-hidden bg-transparent p-0">
      <main className="relative flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-transparent px-4 py-3 sm:px-6 sm:py-4 max-w-[1920px]">
        <div className="relative z-10 flex min-h-0 flex-1 flex-col bg-transparent">
          <div className="flex shrink-0 flex-wrap items-start justify-between gap-3 pb-3 max-md:flex-nowrap max-md:items-center max-md:pb-2">
            <div className="min-w-0 space-y-0.5 rounded-lg bg-black/25 px-1 py-0.5 backdrop-blur-md sm:bg-black/20">
              <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Generador de Mockups</h1>
              <p
                className="text-xs text-muted-foreground sm:text-sm max-w-2xl line-clamp-2 max-md:hidden"
              >
                Retocá el logo hasta que la fresa pase por todos lados y generá la muestra. El historial está abajo (rueda fuera
                del editor, Av Pág o «Historial»).
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0"
              onClick={() => {
                if (isMobile && tanda === 1) {
                  setTanda(0);
                  return;
                }
                setTanda(1);
                setHistoryPage(0);
              }}
            >
              {isMobile && tanda === 1 ? 'Volver al editor' : 'Historial'}
            </Button>
          </div>

          <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
            <div
              className={cn(
                'flex shrink-0 items-end justify-between gap-2 px-0.5 pb-2 pt-1 transition-opacity duration-300 ease-out',
                tanda === 0 ? 'pointer-events-none opacity-0 max-md:hidden' : 'opacity-100',
              )}
              aria-hidden={tanda === 0}
            >
              <h2 className="text-sm font-semibold tracking-tight text-foreground/90">Historial</h2>
              <p className="text-[11px] text-muted-foreground tabular-nums">
                Página {historyPage + 1} de {totalPages}
                {filteredHistory.length > 0 ? (
                  <span className="text-muted-foreground/70"> · {filteredHistory.length} muestras</span>
                ) : null}
              </p>
              <div className="flex gap-1 md:hidden">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Página anterior"
                  disabled={historyPage === 0}
                  onClick={() => setHistoryPage((p) => Math.max(p - 1, 0))}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Página siguiente"
                  disabled={historyPage >= totalPages - 1}
                  onClick={() => setHistoryPage((p) => Math.min(p + 1, totalPages - 1))}
                >
                  <ChevronRight className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            </div>

            <div
              ref={historyViewportRef}
              className={cn('relative min-h-0 flex-1 overflow-hidden px-0.5 pb-28', tanda === 0 ? 'max-md:pb-2' : 'max-md:pb-16')}
            >
              <div
                className={cn('flex flex-col', MOCKUPS_SHEET_TWEEN)}
                style={{
                  transform: `translateY(-${stripOffsetIndex * historyPagePx}px)`,
                }}
              >
                <div
                  className={cn('shrink-0', stripOffsetIndex !== 0 && 'pointer-events-none')}
                  style={{ height: historyPagePx }}
                  aria-hidden={stripOffsetIndex !== 0}
                >
                  <StripCardAtmosphere
                    kind={stripFadeKindForPage(0, sheetAnim)}
                    className="flex h-full min-h-0 w-full min-w-0 max-w-full rounded-2xl"
                  >
                    <MuestrasWorkspace ref={workspaceRef} active={tanda === 0} onHistoryRefresh={refreshHistory} />
                  </StripCardAtmosphere>
                </div>

                {historyStripPages.map((page, pi) => {
                  const pageIndex = 1 + pi;
                  const active = stripOffsetIndex === pageIndex;
                  const pageFade = stripFadeKindForPage(pageIndex, sheetAnim);
                  const cols = historyGridCols;
                  const rowsThisPage =
                    page.kind === 'grid'
                      ? Math.min(historyGridRows, Math.max(1, Math.ceil(page.chunk.length / cols)))
                      : 1;
                  return (
                    <div
                      key={page.kind === 'grid' ? `g-${pi}` : `e-${page.message}`}
                      className={cn('shrink-0 px-0.5', !active && 'pointer-events-none')}
                      style={{ height: historyPagePx }}
                      aria-hidden={!active}
                    >
                      {page.kind === 'empty' ? (
                        <StripCardAtmosphere kind={pageFade} className="h-full min-h-0 rounded-lg">
                          <p className="text-sm text-muted-foreground">{page.message}</p>
                        </StripCardAtmosphere>
                      ) : (
                        <div className="h-full min-h-0 w-full overflow-x-hidden overflow-y-auto">
                          <div
                            className="grid w-full min-w-0 content-start justify-items-stretch gap-x-3 gap-y-4 sm:gap-x-3 sm:gap-y-4"
                            style={{
                              gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                            }}
                          >
                            {page.chunk.map((item, idx) => {
                              const rowTop = Math.floor(idx / cols);
                              const rowFromBottom = rowsThisPage - 1 - rowTop;
                              return (
                                <StripCardAtmosphere
                                  key={item.id}
                                  variant="history"
                                  kind={pageFade}
                                  rowTop={rowTop}
                                  rowFromBottom={rowFromBottom}
                                  rowsInPage={rowsThisPage}
                                  className="w-full min-w-0 max-w-full rounded-3xl"
                                >
                                  <HistoryItemCell
                                    item={item}
                                    onOpenInEditor={() => {
                                      workspaceRef.current?.openFromHistory(item);
                                      setTanda(0);
                                    }}
                                  />
                                </StripCardAtmosphere>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div
          className={cn(
            'pointer-events-none fixed bottom-6 z-40 flex justify-center transition-opacity duration-500 ease-out',
            'max-md:bottom-[calc(4.5rem+env(safe-area-inset-bottom))] max-md:z-30',
            tanda >= 1 ? 'opacity-100' : 'opacity-0',
          )}
          style={{ left: isMobile ? '1rem' : 'max(1rem, calc(5rem + 1rem))', right: '1rem' }}
        >
          <div
            data-mockup-history-search
            className={cn(
              'flex w-full max-w-lg items-center gap-2 rounded-full border border-border/45 bg-background/48 px-3 py-2 shadow-[0_8px_32px_-8px_rgba(0,0,0,0.45)] backdrop-blur-xl supports-[backdrop-filter]:bg-background/38',
              tanda >= 1 ? 'pointer-events-auto' : 'pointer-events-none',
            )}
          >
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            <Input
              value={historyQuery}
              onChange={(e) => {
                setHistoryQuery(e.target.value);
                setHistoryPage(0);
              }}
              placeholder="Buscar por nombre, WhatsApp o ID…"
              className="h-9 border-0 bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
              aria-label="Buscar en historial de mockups"
            />
          </div>
        </div>
      </main>
      <Toaster />
    </AppMain>
  );
}
