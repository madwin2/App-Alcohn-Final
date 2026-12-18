'use client';

/**
 * Editor de muestras (el «Photoshop chico» de Mockups): pestañas con varias
 * muestras abiertas, herramientas para tocar el logo, chequeo de fresa en vivo
 * a cada medida y generación de la muestra.
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  Brush,
  Download,
  Eraser,
  Eye,
  EyeOff,
  Hand,
  ImageIcon,
  Lasso,
  Loader2,
  Maximize,
  MinusCircle,
  MoreHorizontal,
  MousePointer2,
  Plus,
  PlusCircle,
  Redo2,
  Sparkles,
  Square,
  Undo2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useToast } from '@/components/ui/use-toast';
import { cn } from '@/lib/utils/cn';
import { mm } from '@/lib/fresa/textos';
import { MIN_BLACK_WIDTH_MM } from '@/lib/fresa/config';
import { inkBox, machinedCoverage, mmToDocPx, type ImageCheckResult } from '@/lib/fresa/raster/checkImage';
import { CHEQUEO_REEMPLAZADO, dropImageChecks, requestImageCheck } from '@/lib/fresa/raster/imageCheckClient';
import { fetchPreciosResolverInputForCotizacion } from '@/lib/supabase/services/preciosPro.service';
import type { PreciosResolverInput } from '@/lib/precios/resolverPrecioSello';
import { resolveMockupWhatsapp, type MockupSolicitudListRow } from '@/lib/supabase/services/mockupSolicitudes.service';
import { fetchMockupAssetAsFile, resolveMockupStorageRef } from '@/lib/utils/mockupStorage';
import { fileToAiApiDataUrl } from '../mockupPageShared';
import { InkDoc, coverageFromImage, loadImageFromBlob, type Placement } from './inkDoc';
import { MuestraCanvas, type MuestraCanvasHandle, type Tool } from './MuestraCanvas';
import { MuestraPanel, type MedidaCheck } from './MuestraPanel';
import { coverageToPngBlob, generarMuestra, ladoLargoMm, medidasDeMuestra, precioDe } from './generarMuestra';
import {
  defaultMeta,
  deleteMuestra,
  listMuestras,
  saveMuestra,
  type MuestraMeta,
} from './muestrasStore';

const MAX_TABS = 8;
/** Paso de «Engrosar» / «Afinar» (mm). */
const OFFSET_STEP_MM = 0.05;
/** Hasta dónde se busca la medida sin graves (lado largo, mm). */
const MIN_LADO_TOPE_MM = 150;
const BRUSH_STEPS_MM = [0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.75, 1, 1.5, 2, 3, 5];

interface Tab {
  id: string;
  createdAt: string;
  originalName: string;
  original: Blob | null;
  originalImg: HTMLImageElement | null;
  doc: InkDoc | null;
  meta: MuestraMeta;
  busy: string | null;
  /** Qué está haciendo: leer la imagen, la IA o generar la muestra. */
  busyKind: 'leer' | 'ia' | 'generar' | null;
}

interface CheckEntry {
  version: number;
  lado: number;
  result: ImageCheckResult | null;
  error?: string;
}

const newId = () => crypto.randomUUID();

function emptyTab(): Tab {
  return {
    id: newId(),
    createdAt: new Date().toISOString(),
    originalName: '',
    original: null,
    originalImg: null,
    doc: null,
    meta: defaultMeta(),
    busy: null,
    busyKind: null,
  };
}

/** Encaja una imagen (resultado de la IA) en el lugar del logo, sin deformarla. */
function fitInside(img: HTMLImageElement, box: Placement): Placement {
  const s = Math.min(box.w / img.naturalWidth, box.h / img.naturalHeight);
  const w = Math.round(img.naturalWidth * s);
  const h = Math.round(img.naturalHeight * s);
  return { x: box.x + Math.round((box.w - w) / 2), y: box.y + Math.round((box.h - h) / 2), w, h };
}

type AiJson = { optimizedDataUrl?: string | null; error?: string; message?: string; hint?: string; details?: string };

async function runAi(endpoint: '/api/optimize-logo' | '/api/simplify-logo', file: File): Promise<Blob> {
  const imageDataUrl = await fileToAiApiDataUrl(file);
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageDataUrl }),
  });
  if (res.status === 413) throw new Error('La imagen supera el límite del servidor.');
  const text = await res.text();
  let j: AiJson = {};
  try {
    j = JSON.parse(text) as AiJson;
  } catch {
    throw new Error(`Error IA (${res.status})`);
  }
  if (!j.optimizedDataUrl) {
    throw new Error(j.hint || j.message || j.error || (typeof j.details === 'string' ? j.details.slice(0, 200) : '') || `Error IA (${res.status})`);
  }
  return (await fetch(j.optimizedDataUrl)).blob();
}

function ToolBtn({
  t,
  current,
  onPick,
  icon: Icon,
  label,
  keyHint,
}: {
  t: Tool;
  current: Tool;
  onPick: (t: Tool) => void;
  icon: typeof Brush;
  label: string;
  keyHint: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onPick(t)}
      className={cn(
        'flex h-8 w-8 items-center justify-center rounded-lg transition-colors',
        current === t ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-white/[0.08] hover:text-foreground',
      )}
      title={`${label} (${keyHint})`}
      aria-label={label}
      aria-pressed={current === t}
    >
      <Icon className="h-4 w-4" aria-hidden />
    </button>
  );
}

function IconBtn({
  onClick,
  icon: Icon,
  label,
  disabled,
  pressed,
}: {
  onClick: () => void;
  icon: typeof Brush;
  label: string;
  disabled?: boolean;
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-white/[0.08] hover:text-foreground disabled:pointer-events-none disabled:opacity-35',
        pressed && 'bg-white/[0.12] text-foreground',
      )}
      title={label}
      aria-label={label}
    >
      <Icon className="h-4 w-4" aria-hidden />
    </button>
  );
}

export interface MuestrasWorkspaceHandle {
  openFromHistory: (row: MockupSolicitudListRow) => void;
}

interface Props {
  /** La hoja de creación está a la vista (pegar con Ctrl+V va acá). */
  active: boolean;
  onHistoryRefresh: () => void;
}

export const MuestrasWorkspace = forwardRef<MuestrasWorkspaceHandle, Props>(function MuestrasWorkspace(
  { active, onHistoryRefresh },
  ref,
) {
  const { toast } = useToast();
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [tool, setTool] = useState<Tool>('pincel');
  const [brushMm, setBrushMm] = useState(0.3);
  const [panHeld, setPanHeld] = useState(false);
  const [altHeld, setAltHeld] = useState(false);
  const [showProblems, setShowProblems] = useState(true);
  const [showOriginal, setShowOriginal] = useState(false);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [checks, setChecks] = useState<Record<string, Record<number, CheckEntry>>>({});
  /** Desde qué lado largo (mm) el dibujo sale sin graves, por pestaña y versión. */
  const [minLado, setMinLado] = useState<Record<string, { version: number; mm: number | null; running: boolean }>>({});
  const [precios, setPrecios] = useState<PreciosResolverInput | null>(null);
  const [dragOver, setDragOver] = useState(false);
  /** Re-render cuando cambia la tinta o la selección del documento activo. */
  const [docState, setDocState] = useState({ version: 0, hasSel: false, canUndo: false, canRedo: false });

  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<MuestraCanvasHandle>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const saveTimers = useRef(new Map<string, number>());
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;

  const tab = tabs.find((t) => t.id === activeId) ?? null;
  const doc = tab?.doc ?? null;

  useEffect(() => {
    void fetchPreciosResolverInputForCotizacion()
      .then(setPrecios)
      .catch(() => setPrecios(null));
  }, []);

  // ------------------------------------------------------------------ borradores

  const persist = useCallback((id: string) => {
    const timers = saveTimers.current;
    window.clearTimeout(timers.get(id));
    timers.set(
      id,
      window.setTimeout(() => {
        timers.delete(id);
        const t = tabsRef.current.find((x) => x.id === id);
        if (!t?.doc || !t.original || t.doc.floating) return;
        void t.doc.toStorageBlob().then((inkPng) =>
          saveMuestra({
            id: t.id,
            createdAt: t.createdAt,
            updatedAt: new Date().toISOString(),
            originalName: t.originalName,
            original: t.original!,
            inkPng,
            placement: t.doc!.placement,
            meta: t.meta,
          }),
        );
      }, 1200),
    );
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const recs = await listMuestras();
      const restored: Tab[] = [];
      for (const rec of recs) {
        try {
          const [d, img] = await Promise.all([InkDoc.fromStorage(rec.inkPng, rec.placement), loadImageFromBlob(rec.original)]);
          restored.push({
            id: rec.id,
            createdAt: rec.createdAt,
            originalName: rec.originalName,
            original: rec.original,
            originalImg: img,
            doc: d,
            meta: rec.meta,
            busy: null,
            busyKind: null,
          });
        } catch {
          void deleteMuestra(rec.id);
        }
      }
      if (cancelled) return;
      const list = restored.length ? restored : [emptyTab()];
      setTabs(list);
      setActiveId(list[list.length - 1].id);
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const updateTab = useCallback((id: string, patch: Partial<Tab> | ((t: Tab) => Partial<Tab>)) => {
    setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, ...(typeof patch === 'function' ? patch(t) : patch) } : t)));
  }, []);

  const updateMeta = useCallback(
    (id: string, patch: Partial<MuestraMeta>) => {
      updateTab(id, (t) => ({ meta: { ...t.meta, ...patch } }));
      persist(id);
    },
    [persist, updateTab],
  );

  // ------------------------------------------------------------------ documento activo

  useEffect(() => {
    if (!doc || !tab) return;
    const sync = () =>
      setDocState((prev) => {
        const next = { version: doc.version, hasSel: Boolean(doc.selection), canUndo: doc.canUndo, canRedo: doc.canRedo };
        return prev.version === next.version && prev.hasSel === next.hasSel && prev.canUndo === next.canUndo && prev.canRedo === next.canRedo
          ? prev
          : next;
      });
    sync();
    let lastVersion = doc.version;
    const id = tab.id;
    return doc.subscribe(() => {
      sync();
      if (doc.version !== lastVersion) {
        lastVersion = doc.version;
        persist(id);
      }
    });
  }, [doc, tab?.id, persist]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Caja de la tinta del documento activo (para la proporción y la escala). */
  const box = useMemo(() => (doc ? inkBox(doc.cov, doc.width, doc.height) : null), [doc, docState.version]); // eslint-disable-line react-hooks/exhaustive-deps
  const ratio = box ? (box.maxX - box.minX) / Math.max(1, box.maxY - box.minY) : 1;
  const medidas = useMemo(() => (tab ? medidasDeMuestra(tab.meta, ratio) : []), [tab?.meta.medidaModo, tab?.meta.anchoCm, ratio]); // eslint-disable-line react-hooks/exhaustive-deps
  const activeMedida = tab ? Math.min(tab.meta.medidaActiva, Math.max(0, medidas.length - 1)) : 0;
  const lados = medidas.map(ladoLargoMm);
  const docMmPerPx = box && lados[activeMedida] ? lados[activeMedida] / Math.max(box.maxX - box.minX, box.maxY - box.minY) : null;
  const brushRadiusPx = docMmPerPx ? Math.max(0.6, brushMm / 2 / docMmPerPx) : 8;

  // ------------------------------------------------------------------ chequeo de fresa

  const ladosKey = lados.map((l) => l.toFixed(2)).join('|');
  useEffect(() => {
    if (!doc || !tab || !box) return;
    const id = tab.id;
    const version = doc.version;
    const order = [activeMedida, ...lados.map((_, i) => i).filter((i) => i !== activeMedida)];
    const t = window.setTimeout(() => {
      for (const i of order) {
        const lado = lados[i];
        void requestImageCheck(`${id}:${i}`, () => ({ cov: doc.cov, width: doc.width, height: doc.height, longSideMm: lado }))
          .then((result) =>
            setChecks((prev) => ({ ...prev, [id]: { ...prev[id], [i]: { version, lado, result } } })),
          )
          .catch((e: Error) => {
            if (e.message === CHEQUEO_REEMPLAZADO) return;
            setChecks((prev) => ({ ...prev, [id]: { ...prev[id], [i]: { version, lado, result: null, error: e.message } } }));
          });
      }
    }, 350);
    return () => window.clearTimeout(t);
  }, [doc, tab?.id, docState.version, ladosKey, activeMedida]); // eslint-disable-line react-hooks/exhaustive-deps

  // Con graves en alguna medida: buscar desde qué medida sale sin graves
  // (búsqueda binaria de a medio centímetro, después de los chequeos normales).
  const checksDone = medidas.length > 0 && medidas.every((_, i) => {
    const e = tab ? checks[tab.id]?.[i] : undefined;
    return e && e.version === docState.version && Math.abs(e.lado - lados[i]) < 0.01;
  });
  useEffect(() => {
    if (!doc || !tab || !checksDone) return;
    const id = tab.id;
    const version = doc.version;
    const entries = lados.map((lado, i) => ({ lado, alta: checks[id]?.[i]?.result?.counts.alta ?? 0 }));
    if (minLado[id]?.version === version) return;
    const conGraves = entries.filter((e) => e.alta > 0).map((e) => e.lado);
    if (!conGraves.length) {
      // Sale bien en todas: no hace falta buscar.
      setMinLado((prev) => ({ ...prev, [id]: { version, mm: null, running: false } }));
      return;
    }
    let cancelled = false;
    setMinLado((prev) => ({ ...prev, [id]: { version, mm: null, running: true } }));
    const sinGraves = entries.filter((e) => e.alta === 0).map((e) => e.lado);
    void (async () => {
      const graves = async (lado: number) => {
        const r = await requestImageCheck(`${id}:min`, () => ({ cov: doc.cov, width: doc.width, height: doc.height, longSideMm: lado }));
        return (r?.counts.alta ?? 0) > 0;
      };
      try {
        // Se busca por encima de la medida más grande que todavía tiene graves.
        let lo = Math.max(...conGraves);
        const arriba = sinGraves.filter((l) => l > lo);
        let hi = arriba.length ? Math.min(...arriba) : MIN_LADO_TOPE_MM;
        if (!arriba.length && (hi <= lo || (await graves(hi)))) hi = Infinity;
        while (Number.isFinite(hi) && hi - lo > 5 && !cancelled && doc.version === version) {
          const mid = (lo + hi) / 2;
          if (await graves(mid)) lo = mid;
          else hi = mid;
        }
        if (cancelled || doc.version !== version) return;
        setMinLado((prev) => ({ ...prev, [id]: { version, mm: Number.isFinite(hi) ? Math.ceil(hi / 5) * 5 : Infinity, running: false } }));
      } catch {
        if (!cancelled) setMinLado((prev) => ({ ...prev, [id]: { version, mm: null, running: false } }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [checksDone, doc, tab?.id, docState.version, ladosKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const minLadoTab = tab && minLado[tab.id]?.version === docState.version ? minLado[tab.id] : null;

  const tabChecks: MedidaCheck[] = medidas.map((_, i) => {
    const e = tab ? checks[tab.id]?.[i] : undefined;
    if (!e) return { result: null, pending: true };
    const sameLado = Math.abs(e.lado - lados[i]) < 0.01;
    return { result: sameLado ? e.result : null, pending: !sameLado || e.version !== docState.version, error: e.error };
  });
  const activeCheck = tabChecks[activeMedida]?.result ?? null;

  useEffect(() => setHighlight(null), [activeId, activeMedida]);

  const pickGroup = useCallback(
    (gid: string | null) => {
      setHighlight(gid);
      const r = activeCheck;
      const g = r?.groups.find((x) => x.id === gid);
      if (!r || !g) return;
      const a = mmToDocPx(r, { x: g.bounds.minX, y: g.bounds.minY });
      const b = mmToDocPx(r, { x: g.bounds.maxX, y: g.bounds.maxY });
      canvasRef.current?.zoomToDocRect({ minX: a.x, minY: a.y, maxX: b.x, maxY: b.y });
    },
    [activeCheck],
  );

  // ------------------------------------------------------------------ cargar imágenes

  const loadIntoTab = useCallback(
    async (id: string, file: Blob, name: string, meta?: Partial<MuestraMeta>) => {
      updateTab(id, { busy: 'Leyendo la imagen…', busyKind: 'leer' });
      try {
        const img = await loadImageFromBlob(file);
        const d = await InkDoc.fromImage(img);
        updateTab(id, (t) => ({
          doc: d,
          original: file,
          originalImg: img,
          originalName: name || 'logo.png',
          busy: null,
          busyKind: null,
          meta: { ...t.meta, ...meta, resultado: null, usoIa: 'ninguna' },
        }));
        persist(id);
      } catch (e) {
        updateTab(id, { busy: null, busyKind: null });
        toast({ title: 'No se pudo abrir la imagen', description: e instanceof Error ? e.message : '', variant: 'destructive' });
      }
    },
    [persist, toast, updateTab],
  );

  const addTab = useCallback((): string | null => {
    if (tabsRef.current.length >= MAX_TABS) {
      toast({ title: 'Demasiadas muestras abiertas', description: `Cerrá alguna (máximo ${MAX_TABS}).`, variant: 'destructive' });
      return null;
    }
    const t = emptyTab();
    setTabs((prev) => [...prev, t]);
    setActiveId(t.id);
    return t.id;
  }, [toast]);

  /** Imagen nueva: va a la pestaña activa si está vacía; si no, a una pestaña nueva. */
  const openFile = useCallback(
    (file: Blob, name: string, meta?: Partial<MuestraMeta>) => {
      if (!file.type.startsWith('image/')) {
        toast({ title: 'Archivo inválido', description: 'Subí una imagen (PNG, JPG, WEBP).', variant: 'destructive' });
        return;
      }
      const cur = tabsRef.current.find((t) => t.id === activeId);
      const target = cur && !cur.doc && !cur.busy ? cur.id : addTab();
      if (target) void loadIntoTab(target, file, name, meta);
    },
    [activeId, addTab, loadIntoTab, toast],
  );

  useImperativeHandle(
    ref,
    () => ({
      openFromHistory: (row) => {
        void (async () => {
          try {
            const kind = resolveMockupStorageRef(row, 'optimized') ? 'optimized' : 'base';
            const file = await fetchMockupAssetAsFile(row, kind, `${row.nombre_slug || 'muestra'}.png`);
            openFile(file, file.name, {
              nombre: row.nombre_muestra ?? '',
              whatsapp: resolveMockupWhatsapp(row) ?? '',
              materiales:
                row.material === 'cuero' ? ['cuero'] : row.material === 'madera' ? ['madera'] : ['cuero', 'madera'],
            });
          } catch (e) {
            toast({ title: 'No se pudo abrir', description: e instanceof Error ? e.message : '', variant: 'destructive' });
          }
        })();
      },
    }),
    [openFile, toast],
  );

  useEffect(() => {
    if (!active) return;
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) return;
      for (const item of Array.from(e.clipboardData?.items ?? [])) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) {
            e.preventDefault();
            openFile(f, f.name || 'pegado.png');
            toast({ title: 'Imagen pegada' });
          }
          return;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [active, openFile, toast]);

  const closeTab = useCallback(
    (id: string) => {
      const t = tabsRef.current.find((x) => x.id === id);
      if (t?.doc && !t.meta.resultado && !window.confirm('¿Cerrar esta muestra? Se pierde lo editado (no se generó).')) return;
      dropImageChecks(`${id}:`);
      void deleteMuestra(id);
      const prev = tabsRef.current;
      const idx = prev.findIndex((x) => x.id === id);
      const rest = prev.filter((x) => x.id !== id);
      const list = rest.length ? rest : [emptyTab()];
      setTabs(list);
      setActiveId((cur) => (cur === id ? (list[Math.max(0, idx - 1)] ?? list[0]).id : cur));
    },
    [],
  );

  // ------------------------------------------------------------------ IA y acciones

  const aiAction = useCallback(
    async (kind: 'limpiar' | 'simplificar') => {
      if (!tab?.doc || !tab.original) return;
      const id = tab.id;
      const d = tab.doc;
      updateTab(id, { busy: kind === 'limpiar' ? 'Limpiando con IA…' : 'Simplificando con IA…', busyKind: 'ia' });
      try {
        const blob = await runAi(
          kind === 'limpiar' ? '/api/optimize-logo' : '/api/simplify-logo',
          new File([tab.original], tab.originalName || 'logo.png', { type: tab.original.type || 'image/png' }),
        );
        const img = await loadImageFromBlob(blob);
        d.replaceAll(coverageFromImage(img, d.width, d.height, fitInside(img, d.placement)));
        updateMeta(id, { usoIa: kind });
        toast({ title: kind === 'limpiar' ? 'Logo limpio' : 'Logo simplificado', description: 'Si no te gusta, Ctrl+Z vuelve atrás.' });
      } catch (e) {
        toast({ title: 'La IA no respondió', description: e instanceof Error ? e.message.slice(0, 200) : '', variant: 'destructive' });
      } finally {
        updateTab(id, { busy: null, busyKind: null });
      }
    },
    [tab, toast, updateMeta, updateTab],
  );

  const volverAlOriginal = useCallback(() => {
    if (!tab?.doc || !tab.originalImg) return;
    const d = tab.doc;
    d.replaceAll(coverageFromImage(tab.originalImg, d.width, d.height, d.placement));
    updateMeta(tab.id, { usoIa: 'ninguna' });
  }, [tab, updateMeta]);

  const descargarDibujo = useCallback(async () => {
    if (!tab?.doc) return;
    const blob = await tab.doc.toPngBlob('transparent');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(tab.meta.nombre || 'muestra').trim().replace(/[^\w.-]+/g, '_')}_dibujo.png`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }, [tab]);

  const offsetBy = useCallback(
    (sign: 1 | -1) => {
      if (!doc || !docMmPerPx) return;
      // Como la corrección de vectores: afinar nunca deja un trazo de menos de 0,4 mm.
      doc.offset((sign * OFFSET_STEP_MM) / docMmPerPx, MIN_BLACK_WIDTH_MM / 2 / docMmPerPx);
    },
    [doc, docMmPerPx],
  );

  // ------------------------------------------------------------------ generar

  const generar = useCallback(async () => {
    if (!tab?.doc || !tab.original) return;
    const id = tab.id;
    const d = tab.doc;
    if (d.floating) d.commitFloating();
    const chk = tabChecks[activeMedida];
    const medidaMuestra = medidas[activeMedida];
    if (!medidaMuestra || !chk?.result || chk.pending) {
      toast({ title: 'Esperá un segundo', description: 'Está terminando el chequeo de fresa a esa medida.' });
      return;
    }
    if (tab.meta.materiales.length + tab.meta.productos.length === 0) {
      toast({ title: 'Elegí al menos un material o producto', variant: 'destructive' });
      return;
    }
    updateTab(id, { busy: 'Preparando…', busyKind: 'generar' });
    try {
      const dibujo = await d.toPngBlob('white');
      // Lo que la fresa no saca a esta medida queda rellenado: la muestra es como sale.
      const comoSale = await coverageToPngBlob(machinedCoverage(d.cov, d.width, d.height, chk.result), d.width, d.height);
      const out = await generarMuestra({
        meta: tab.meta,
        original: tab.original,
        originalName: tab.originalName,
        dibujo,
        comoSale,
        medidaMuestra,
        medidas,
        precios,
        fresa: medidas.map((m, i) => ({
          label: m.label,
          graves: tabChecks[i]?.result?.counts.alta ?? -1,
          seNota: tabChecks[i]?.result?.counts.media ?? -1,
          rellenoPct: tabChecks[i]?.result ? Math.round(tabChecks[i].result!.rellenoPct.total * 10) / 10 : null,
        })),
        onPaso: (texto) => updateTab(id, { busy: texto }),
      });
      updateTab(id, (t) => ({ meta: { ...t.meta, nombre: out.nombre || t.meta.nombre, resultado: out.resultado } }));
      persist(id);
      onHistoryRefresh();
      toast({
        title: out.fallidas.length ? 'Muestra lista, con faltantes' : 'Muestra lista',
        description: out.fallidas.length
          ? `No se pudo armar: ${out.fallidas.join(' · ')}`
          : out.resultado.whatsappAviso === 'enviado'
            ? 'Se le mandó al cliente por WhatsApp con las medidas y precios.'
            : out.resultado.whatsappAviso === 'error'
              ? 'Se guardó, pero no se pudo mandar por WhatsApp.'
              : 'Se guardó en el historial.',
        variant: out.fallidas.length ? 'destructive' : undefined,
      });
    } catch (e) {
      toast({ title: 'No se pudo generar', description: e instanceof Error ? e.message : '', variant: 'destructive' });
    } finally {
      updateTab(id, { busy: null, busyKind: null });
    }
  }, [activeMedida, medidas, onHistoryRefresh, persist, precios, tab, tabChecks, toast, updateTab]);

  // ------------------------------------------------------------------ teclado

  useEffect(() => {
    if (!active) return;
    const inEditor = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t?.isContentEditable) return false;
      return !t || t === document.body || Boolean(rootRef.current?.contains(t));
    };
    const onDown = (e: KeyboardEvent) => {
      if (!inEditor(e)) return;
      const d = tabsRef.current.find((t) => t.id === activeId)?.doc;
      const ctrl = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      let handled = true;
      if (e.key === ' ') setPanHeld(true);
      else if (e.key === 'Alt') setAltHeld(true);
      else if (ctrl && k === 'z' && !e.shiftKey) d?.undo();
      else if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) d?.redo();
      else if (ctrl && k === 'a') d?.selectAll();
      else if (ctrl && k === 'd') d?.setSelection(null);
      else if (ctrl) handled = false;
      else if (k === 'v') setTool('mover');
      else if (k === 'm') setTool('rect');
      else if (k === 'l') setTool('lazo');
      else if (k === 'b') setTool('pincel');
      else if (k === 'e') setTool('goma');
      else if (k === 'h') setTool('mano');
      else if (k === 'f') setShowProblems((v) => !v);
      else if (k === '0') canvasRef.current?.fit();
      else if (k === '1') canvasRef.current?.actualSize();
      else if (k === '+' || k === '=') canvasRef.current?.zoomBy(1.25);
      else if (k === '-') canvasRef.current?.zoomBy(0.8);
      else if (e.key === '[') setBrushMm((b) => [...BRUSH_STEPS_MM].reverse().find((x) => x < b - 1e-6) ?? BRUSH_STEPS_MM[0]);
      else if (e.key === ']') setBrushMm((b) => BRUSH_STEPS_MM.find((x) => x > b + 1e-6) ?? BRUSH_STEPS_MM[BRUSH_STEPS_MM.length - 1]);
      else if ((e.key === 'Delete' || e.key === 'Backspace') && d?.selection) d.deleteSelection();
      else if (e.key === 'Escape') {
        if (d?.floating) d.commitFloating();
        else d?.setSelection(null);
      } else if (e.key === 'Enter' && d?.floating) d.commitFloating();
      else if (e.key.startsWith('Arrow') && d?.selection) {
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        d.moveSelection(dx, dy);
      } else handled = false;
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.key === ' ') setPanHeld(false);
      if (e.key === 'Alt') setAltHeld(false);
    };
    const onBlur = () => {
      setPanHeld(false);
      setAltHeld(false);
    };
    // En captura: así la página no usa las flechas para cambiar de hoja.
    window.addEventListener('keydown', onDown, true);
    window.addEventListener('keyup', onUp, true);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown, true);
      window.removeEventListener('keyup', onUp, true);
      window.removeEventListener('blur', onBlur);
    };
  }, [active, activeId]);

  // ------------------------------------------------------------------ vista

  const busy = tab?.busy ?? null;
  const generating = tab?.busyKind === 'generar' ? busy : null;

  return (
    <div
      ref={rootRef}
      data-mockup-editor
      className="flex h-full min-h-0 w-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.05] shadow-[0_8px_32px_-12px_rgba(0,0,0,0.45)] backdrop-blur-xl"
      onDragOver={(e) => {
        if (Array.from(e.dataTransfer.types).includes('Files')) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (!rootRef.current?.contains(e.relatedTarget as Node)) setDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f) openFile(f, f.name);
      }}
    >
      {/* Pestañas */}
      <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-white/[0.06] px-2 pt-1.5">
        {tabs.map((t, i) => (
          <div
            key={t.id}
            className={cn(
              'group flex max-w-[12rem] shrink-0 items-center gap-1.5 rounded-t-lg border border-b-0 px-2.5 py-1.5 text-xs',
              t.id === activeId ? 'border-white/12 bg-white/[0.08] text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            <button type="button" className="flex min-w-0 items-center gap-1.5" onClick={() => setActiveId(t.id)}>
              {t.busy ? (
                <Loader2 className="h-3 w-3 shrink-0 animate-spin" aria-hidden />
              ) : t.meta.resultado ? (
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" aria-label="Generada" />
              ) : null}
              <span className="truncate">{t.meta.nombre.trim() || (t.doc ? t.originalName || `Muestra ${i + 1}` : 'Nueva muestra')}</span>
            </button>
            <button
              type="button"
              className="rounded p-0.5 opacity-50 hover:bg-white/10 hover:opacity-100"
              onClick={() => closeTab(t.id)}
              aria-label="Cerrar muestra"
              title="Cerrar muestra"
            >
              <X className="h-3 w-3" aria-hidden />
            </button>
          </div>
        ))}
        <button
          type="button"
          className="ml-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-white/[0.08] hover:text-foreground"
          onClick={() => addTab()}
          title="Nueva muestra"
          aria-label="Nueva muestra"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Herramientas */}
        <div className="flex w-11 shrink-0 flex-col items-center gap-1 border-r border-white/[0.06] py-2">
          <ToolBtn current={tool} onPick={setTool} t="mover" icon={MousePointer2} label="Mover (arrastrá lo seleccionado; sin selección, mueve la vista)" keyHint="V" />
          <ToolBtn current={tool} onPick={setTool} t="rect" icon={Square} label="Seleccionar rectángulo" keyHint="M" />
          <ToolBtn current={tool} onPick={setTool} t="lazo" icon={Lasso} label="Lazo: seleccionar a mano alzada" keyHint="L" />
          <ToolBtn current={tool} onPick={setTool} t="pincel" icon={Brush} label="Pincel (Alt: borra)" keyHint="B" />
          <ToolBtn current={tool} onPick={setTool} t="goma" icon={Eraser} label="Goma (Alt: pinta)" keyHint="E" />
          <ToolBtn current={tool} onPick={setTool} t="mano" icon={Hand} label="Mano (o mantener Espacio)" keyHint="H" />
          <div className="my-1 h-px w-6 bg-white/10" />
          <button
            type="button"
            className="w-9 rounded-md px-0.5 py-1 text-center text-[10px] leading-tight text-muted-foreground hover:bg-white/[0.08] hover:text-foreground"
            title="Tamaño del pincel y la goma, en mm del sello ([ y ] lo cambian)"
            onClick={() => setBrushMm((b) => BRUSH_STEPS_MM.find((x) => x > b + 1e-6) ?? BRUSH_STEPS_MM[0])}
          >
            <span className="block font-semibold tabular-nums text-foreground">{mm(brushMm, brushMm < 1 ? 2 : 1)}</span>
            mm
          </button>
          <div className="my-1 h-px w-6 bg-white/10" />
          <IconBtn onClick={() => doc?.undo()} icon={Undo2} label="Deshacer (Ctrl+Z)" disabled={!docState.canUndo} />
          <IconBtn onClick={() => doc?.redo()} icon={Redo2} label="Rehacer (Ctrl+Y)" disabled={!docState.canRedo} />
          <div className="my-1 h-px w-6 bg-white/10" />
          <IconBtn
            onClick={() => offsetBy(1)}
            icon={PlusCircle}
            label={`Engrosar ${mm(OFFSET_STEP_MM)} mm ${docState.hasSel ? 'lo seleccionado' : 'todo'} (cierra espacios)`}
            disabled={!doc || !docMmPerPx}
          />
          <IconBtn
            onClick={() => offsetBy(-1)}
            icon={MinusCircle}
            label={`Afinar ${mm(OFFSET_STEP_MM)} mm ${docState.hasSel ? 'lo seleccionado' : 'todo'} (abre espacios y ojos; no afina trazos de menos de ${mm(MIN_BLACK_WIDTH_MM, 1)} mm)`}
            disabled={!doc || !docMmPerPx}
          />
          <div className="my-1 h-px w-6 bg-white/10" />
          <IconBtn
            onClick={() => setShowProblems((v) => !v)}
            icon={showProblems ? Eye : EyeOff}
            label={showProblems ? 'Ocultar el chequeo de fresa (F)' : 'Mostrar el chequeo de fresa (F)'}
            pressed={showProblems}
          />
          <IconBtn
            onClick={() => setShowOriginal((v) => !v)}
            icon={ImageIcon}
            label={showOriginal ? 'Ocultar el original de fondo' : 'Ver el original de fondo'}
            pressed={showOriginal}
            disabled={!tab?.originalImg}
          />
          <IconBtn onClick={() => canvasRef.current?.fit()} icon={Maximize} label="Ver todo (0)" disabled={!doc} />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-white/[0.08] hover:text-foreground"
                title="Más"
                aria-label="Más acciones"
              >
                <MoreHorizontal className="h-4 w-4" aria-hidden />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="right" align="end" className="z-[200]">
              <DropdownMenuItem disabled={!doc || Boolean(busy)} onSelect={() => void aiAction('limpiar')}>
                <Sparkles className="mr-2 h-4 w-4" aria-hidden />
                Limpiar con IA (desde el original)
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!doc || Boolean(busy)} onSelect={() => void aiAction('simplificar')}>
                <Sparkles className="mr-2 h-4 w-4" aria-hidden />
                Simplificar con IA (desde el original)
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={!doc} onSelect={() => doc?.invert()}>
                Invertir (logo en negativo)
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!doc} onSelect={volverAlOriginal}>
                Volver al original
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!doc} onSelect={() => fileInputRef.current?.click()}>
                Cambiar el logo…
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={!doc} onSelect={() => void descargarDibujo()}>
                <Download className="mr-2 h-4 w-4" aria-hidden />
                Descargar dibujo (PNG)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Lienzo */}
        <div className="relative min-h-0 min-w-0 flex-1">
          {doc && tab ? (
            <MuestraCanvas
              ref={canvasRef}
              doc={doc}
              tool={tool}
              brushRadiusPx={brushRadiusPx}
              panHeld={panHeld}
              altHeld={altHeld}
              showProblems={showProblems}
              originalImg={tab.originalImg}
              showOriginal={showOriginal}
              check={activeCheck}
              highlightGroupId={highlight}
              onPickGroup={pickGroup}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
              {busy || !loaded ? (
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden />
              ) : (
                <>
                  <p className="text-base font-medium text-foreground/90">Logo del cliente</p>
                  <p className="max-w-sm text-xs text-muted-foreground">
                    Arrastralo acá, pegalo con Ctrl+V o elegí un archivo. Sirve un PNG exportado de Photoshop con fondo transparente,
                    o cualquier imagen con fondo liso.
                  </p>
                  <Button type="button" variant="outline" size="sm" className="mt-2 rounded-full px-5" onClick={() => fileInputRef.current?.click()}>
                    Elegir imagen
                  </Button>
                </>
              )}
            </div>
          )}
          {dragOver ? (
            <div className="pointer-events-none absolute inset-2 flex items-center justify-center rounded-xl border-2 border-dashed border-primary/60 bg-primary/10 text-sm font-medium">
              Soltá la imagen para abrirla
            </div>
          ) : null}
          {busy && doc && !generating ? (
            <div className="pointer-events-none absolute left-1/2 top-3 flex -translate-x-1/2 items-center gap-2 rounded-full bg-black/70 px-3 py-1.5 text-xs text-white">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              {busy}
            </div>
          ) : null}
          {doc && docMmPerPx && activeCheck ? (
            <div className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-black/60 px-2 py-1 text-[10px] tabular-nums text-white/85">
              Dibujo {mm(activeCheck.designMm.width / 10, 1)} × {mm(activeCheck.designMm.height / 10, 1)} cm ·{' '}
              {tool === 'pincel' || tool === 'goma' ? `pincel ${mm(brushMm)} mm · ` : ''}rueda: zoom · espacio: mover
            </div>
          ) : null}
        </div>

        {/* Panel */}
        <div className="w-[min(22rem,34vw)] shrink-0 border-l border-white/[0.06] p-3">
          {tab ? (
            <MuestraPanel
              meta={tab.meta}
              onMeta={(patch) => updateMeta(tab.id, patch)}
              medidas={medidas}
              precios={medidas.map((m) => precioDe(m, precios))}
              checks={tabChecks}
              minLado={minLadoTab ? { mm: minLadoTab.mm, running: minLadoTab.running } : null}
              highlightGroupId={highlight}
              onPickGroup={(gid) => pickGroup(gid)}
              generating={generating}
              onGenerar={() => void generar()}
              onNueva={() => addTab()}
              disabled={!doc || Boolean(busy)}
            />
          ) : null}
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.currentTarget.value = '';
          if (!f) return;
          if (tab?.doc) {
            // «Cambiar el logo»: misma pestaña, datos del cliente se mantienen.
            void loadIntoTab(tab.id, f, f.name);
          } else openFile(f, f.name);
        }}
      />
    </div>
  );
});
