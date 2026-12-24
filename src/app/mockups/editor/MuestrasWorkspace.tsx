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
  FilePlus2,
  History,
  Palette,
  PenTool,
  Shapes,
  Type,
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
import {
  resolveMockupWhatsapp,
  type MockupSolicitudListRow,
  type MockupSolicitudRow,
} from '@/lib/supabase/services/mockupSolicitudes.service';
import { muestraIdDe, validacionDe, versionDe, type ProyectoMuestra } from './versiones';
import { VersionesPanel } from './VersionesPanel';
import { fetchMockupAssetAsFile, resolveMockupStorageRef } from '@/lib/utils/mockupStorage';
import { fileToAiApiDataUrl } from '../mockupPageShared';
import { InkDoc, coverageFromImage, loadImageFromBlob, nextVersion, type Placement } from './inkDoc';
import { componer, nuevaCapaId, type Capa } from './capas';
import { CapasPanel } from './CapasPanel';
import { MuestraCanvas, type MuestraCanvasHandle, type Tool } from './MuestraCanvas';
import { MuestraPanel, type MedidaCheck } from './MuestraPanel';
import { MuestraVista } from './MuestraVista';
import { ObjetoBar } from './ObjetoBar';
import { ColoresPanel } from './ColoresPanel';
import { coberturaDesdeColores, extraerColores, type ColorLogo } from './colores';
import { aplicarMascara, DEFAULTS, objetoVacio, rasterizarObjeto, type Objeto, type ObjetoDefaults, type ObjetoKind } from './objetos';
import { useMuestrasVivas, type ItemMuestra, type LogoMuestra } from './muestrasVivas';
import { coberturaAPng, coverageToPngBlob, generarMuestra, ladoLargoMm, medidasDeMuestra, precioDe } from './generarMuestra';
import {
  defaultMeta,
  normalizeMeta,
  deleteMuestra,
  listMuestras,
  saveMuestra,
  type MuestraMeta,
  type OrigenMuestra,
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
  /** Texto, formas y trazados como vector, encima del dibujo (de abajo hacia arriba). */
  capas: Capa[];
  /** Muestra guardada de la que viene: «Guardar» hace la versión siguiente. */
  origen: OrigenMuestra | null;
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
    capas: [],
    origen: null,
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
  /** Capa elegida (la que se edita en azul). */
  const [capaSel, setCapaSel] = useState<string | null>(null);
  /** Re-render cuando cambia el historial de deshacer combinado. */
  const [, setHistTick] = useState(0);
  const [objDefaults, setObjDefaults] = useState<ObjetoDefaults>(DEFAULTS);
  /** Re-dibujar cuando termina de cargar una fuente. */
  const [, setFuenteTick] = useState(0);
  /** Panel de colores abierto (y si ya se aplicó un cambio, para poder volverlo atrás). */
  const [coloresSes, setColoresSes] = useState<{ colores: ColorLogo[]; aplicado: boolean } | null>(null);
  const [vistaColor, setVistaColor] = useState(false);
  /** Centro: editar el dibujo o ver la muestra en grande. */
  const [vista, setVista] = useState<'editar' | 'muestra'>('editar');
  const [muestraSel, setMuestraSel] = useState<string | null>(null);
  const [verVersiones, setVerVersiones] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<MuestraCanvasHandle>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const saveTimers = useRef(new Map<string, number>());
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;

  const tab = tabs.find((t) => t.id === activeId) ?? null;
  const doc = tab?.doc ?? null;
  const docRef = useRef(doc);
  docRef.current = doc;
  const capas = useMemo(() => tab?.capas ?? [], [tab?.capas]);
  const capasRef = useRef(capas);
  capasRef.current = capas;
  const capaSelRef = useRef(capaSel);
  capaSelRef.current = capaSel;
  const objeto: Objeto | null = (capaSel && capas.find((c) => c.id === capaSel)?.objeto) || null;
  const objetoRef = useRef(objeto);
  objetoRef.current = objeto;
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;
  const objDefaultsRef = useRef(objDefaults);
  objDefaultsRef.current = objDefaults;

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
            capas: t.capas,
            origen: t.origen,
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
            capas: rec.capas ?? [],
            origen: rec.origen ?? null,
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

  // ------------------------------------------------------------------ dibujo compuesto

  /**
   * Dibujo + capas visibles: lo que se chequea, se muestra en la muestra y se
   * guarda. Sin capas es la misma cobertura del documento (sin copiar).
   */
  const [comp, setComp] = useState<{ tabId: string; doc: InkDoc; version: number; cov: Uint8Array } | null>(null);
  useEffect(() => {
    if (!doc || !tab) {
      setComp(null);
      return;
    }
    const id = tab.id;
    const conCapas = capas.some((c) => c.visible);
    const make = () =>
      setComp({
        tabId: id,
        doc,
        version: conCapas ? nextVersion() : doc.version,
        cov: componer(doc.cov, doc.width, doc.height, capas, pxPerMmRef.current),
      });
    if (!conCapas) {
      make();
      return;
    }
    const t = window.setTimeout(make, 120);
    return () => window.clearTimeout(t);
  }, [doc, tab?.id, docState.version, capas]); // eslint-disable-line react-hooks/exhaustive-deps
  const compOk = comp && tab && comp.tabId === tab.id && comp.doc === doc ? comp : null;
  const compVersion = compOk?.version ?? -1;
  const compVerRef = useRef(compVersion);
  compVerRef.current = compVersion;
  const compRef = useRef(compOk);
  compRef.current = compOk;

  /** Caja de la tinta (dibujo + capas) del documento activo (para la proporción y la escala). */
  const box = useMemo(() => (compOk && doc ? inkBox(compOk.cov, doc.width, doc.height) : null), [compOk, compVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const ratio = box ? (box.maxX - box.minX) / Math.max(1, box.maxY - box.minY) : 1;
  const medidas = useMemo(() => (tab ? medidasDeMuestra(tab.meta, ratio) : []), [tab?.meta.medidaModo, tab?.meta.anchoCm, ratio]); // eslint-disable-line react-hooks/exhaustive-deps
  const activeMedida = tab ? Math.min(tab.meta.medidaActiva, Math.max(0, medidas.length - 1)) : 0;
  const lados = medidas.map(ladoLargoMm);
  const docMmPerPx = box && lados[activeMedida] ? lados[activeMedida] / Math.max(box.maxX - box.minX, box.maxY - box.minY) : null;
  const brushRadiusPx = docMmPerPx ? Math.max(0.6, brushMm / 2 / docMmPerPx) : 8;

  // ------------------------------------------------------------------ chequeo de fresa

  const ladosKey = lados.map((l) => l.toFixed(2)).join('|');
  useEffect(() => {
    if (!doc || !tab || !box || !compOk) return;
    const id = tab.id;
    const version = compVersion;
    const cov = compOk.cov;
    const order = [activeMedida, ...lados.map((_, i) => i).filter((i) => i !== activeMedida)];
    const t = window.setTimeout(() => {
      for (const i of order) {
        const lado = lados[i];
        void requestImageCheck(`${id}:${i}`, () => ({ cov, width: doc.width, height: doc.height, longSideMm: lado }))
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
  }, [doc, tab?.id, compVersion, ladosKey, activeMedida]); // eslint-disable-line react-hooks/exhaustive-deps

  // Con graves en alguna medida: buscar desde qué medida sale sin graves
  // (búsqueda binaria de a medio centímetro, después de los chequeos normales).
  const checksDone = medidas.length > 0 && medidas.every((_, i) => {
    const e = tab ? checks[tab.id]?.[i] : undefined;
    return e && e.version === compVersion && Math.abs(e.lado - lados[i]) < 0.01;
  });
  useEffect(() => {
    if (!doc || !tab || !checksDone || !compOk) return;
    const id = tab.id;
    const version = compVersion;
    const cov = compOk.cov;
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
        const r = await requestImageCheck(`${id}:min`, () => ({ cov, width: doc.width, height: doc.height, longSideMm: lado }));
        return (r?.counts.alta ?? 0) > 0;
      };
      try {
        // Se busca por encima de la medida más grande que todavía tiene graves.
        let lo = Math.max(...conGraves);
        const arriba = sinGraves.filter((l) => l > lo);
        let hi = arriba.length ? Math.min(...arriba) : MIN_LADO_TOPE_MM;
        if (!arriba.length && (hi <= lo || (await graves(hi)))) hi = Infinity;
        while (Number.isFinite(hi) && hi - lo > 5 && !cancelled && compVerRef.current === version) {
          const mid = (lo + hi) / 2;
          if (await graves(mid)) lo = mid;
          else hi = mid;
        }
        if (cancelled || compVerRef.current !== version) return;
        setMinLado((prev) => ({ ...prev, [id]: { version, mm: Number.isFinite(hi) ? Math.ceil(hi / 5) * 5 : Infinity, running: false } }));
      } catch {
        if (!cancelled) setMinLado((prev) => ({ ...prev, [id]: { version, mm: null, running: false } }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [checksDone, doc, tab?.id, compVersion, ladosKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const minLadoTab = tab && minLado[tab.id]?.version === compVersion ? minLado[tab.id] : null;

  const tabChecks: MedidaCheck[] = medidas.map((_, i) => {
    const e = tab ? checks[tab.id]?.[i] : undefined;
    if (!e) return { result: null, pending: true };
    const sameLado = Math.abs(e.lado - lados[i]) < 0.01;
    return { result: sameLado ? e.result : null, pending: !sameLado || e.version !== compVersion, error: e.error };
  });
  const activeCheck = tabChecks[activeMedida]?.result ?? null;

  // ------------------------------------------------------------------ texto, formas y pluma

  /** Píxeles por mm del sello a la medida marcada (sin dibujo: el documento ocupa ~80 % de la medida). */
  const pxPerMm = docMmPerPx
    ? 1 / docMmPerPx
    : doc && lados[activeMedida]
      ? (Math.max(doc.width, doc.height) * 0.8) / lados[activeMedida]
      : 10;
  const pxPerMmRef = useRef(pxPerMm);
  pxPerMmRef.current = pxPerMm;

  const nuevoObjeto = useCallback((kind: ObjetoKind, pt: { x: number; y: number }): Objeto => {
    const d = objDefaultsRef.current;
    const ppm = pxPerMmRef.current;
    if (kind === 'texto') return { ...d.texto, ppm, x: pt.x, y: pt.y, text: '' };
    if (kind === 'forma') return { ...d.forma, ppm, x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y };
    return { ...d.pluma, ppm, puntos: [{ x: pt.x, y: pt.y, hx: 0, hy: 0 }], cerrado: false };
  }, []);

  // ---------------------------------------------------------- deshacer (dibujo + capas)

  /**
   * Un solo historial por muestra que mezcla los pasos del dibujo (los guarda el
   * documento) con los cambios de capas (fotos de la lista de capas).
   */
  type PasoHist = { doc?: boolean; capas?: Capa[] };
  const hist = useRef(new Map<string, { atras: PasoHist[]; adelante: PasoHist[]; docDepth: number }>());
  const histDe = (id: string) => {
    let h = hist.current.get(id);
    if (!h) {
      h = { atras: [], adelante: [], docDepth: 0 };
      hist.current.set(id, h);
    }
    return h;
  };
  /** Mientras se deshace/rehace o se combina, los pasos del documento no se anotan solos. */
  const sinAnotar = useRef(false);

  // Cada paso nuevo del documento (pincel, IA, etc.) entra al historial.
  useEffect(() => {
    if (!doc || !tab) return;
    const h = histDe(tab.id);
    h.docDepth = doc.undoDepth;
    return doc.subscribe(() => {
      const depth = doc.undoDepth;
      if (depth > h.docDepth && !sinAnotar.current) {
        h.atras.push({ doc: true });
        if (h.atras.length > 120) h.atras.shift();
        h.adelante = [];
        setHistTick((n) => n + 1);
      }
      h.docDepth = depth;
    });
  }, [doc, tab?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Cambia las capas de la muestra activa; `anotar` guarda cómo estaban para deshacer. */
  const setCapas = useCallback(
    (next: Capa[] | ((prev: Capa[]) => Capa[]), anotar: Capa[] | null) => {
      const id = activeIdRef.current;
      if (!id) return;
      if (anotar) {
        const h = histDe(id);
        h.atras.push({ capas: anotar });
        h.adelante = [];
        setHistTick((n) => n + 1);
      }
      updateTab(id, (t) => ({ capas: typeof next === 'function' ? next(t.capas) : next }));
      persist(id);
    },
    [persist, updateTab],
  );

  /** Cómo estaban las capas cuando se eligió la que se edita (para deshacer toda la edición junta). */
  const sesionAntes = useRef<Capa[] | null>(null);

  /** Elegir una capa para editarla (termina la edición de la anterior). */
  const elegirCapa = useCallback((id: string | null) => {
    const prev = capaSelRef.current;
    if (prev === id) return;
    if (prev) {
      // Termina la edición: si quedó vacía, se borra; si cambió, queda un paso para deshacer.
      const antes = sesionAntes.current;
      const actual = capasRef.current;
      const c = actual.find((x) => x.id === prev);
      if (c && objetoVacio(c.objeto)) setCapas(actual.filter((x) => x.id !== prev), null);
      if (antes && antes !== actual) {
        const h = histDe(activeIdRef.current ?? '');
        h.atras.push({ capas: antes });
        h.adelante = [];
        setHistTick((n) => n + 1);
      }
    }
    sesionAntes.current = id ? capasRef.current : null;
    capaSelRef.current = id;
    setCapaSel(id);
  }, [setCapas]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Lo que devuelve el lienzo o la barra: cambia la capa elegida o crea una nueva. */
  const onObjeto = useCallback(
    (o: Objeto | null) => {
      const sel = capaSelRef.current;
      if (!o) {
        if (sel) {
          setCapas((prev) => prev.filter((c) => c.id !== sel), null);
          capaSelRef.current = null;
          setCapaSel(null);
        }
        return;
      }
      if (sel && capasRef.current.some((c) => c.id === sel)) {
        const next = capasRef.current.map((c) => (c.id === sel ? { ...c, objeto: o } : c));
        capasRef.current = next;
        setCapas(next, null);
        return;
      }
      const capa: Capa = { id: nuevaCapaId(), visible: true, objeto: o };
      sesionAntes.current = capasRef.current;
      const next = [...capasRef.current, capa];
      capasRef.current = next;
      setCapas(next, null);
      capaSelRef.current = capa.id;
      setCapaSel(capa.id);
    },
    [setCapas],
  );

  /** «Listo»: deja de editar la capa (sigue siendo capa). */
  const commitObjeto = useCallback(() => elegirCapa(null), [elegirCapa]);

  const borrarCapa = useCallback(
    (id: string) => {
      // Si se borra la que se estaba editando, deshacer vuelve a antes de editarla.
      const eraLaElegida = capaSelRef.current === id;
      const antes = eraLaElegida && sesionAntes.current ? sesionAntes.current : capasRef.current;
      if (eraLaElegida) {
        capaSelRef.current = null;
        setCapaSel(null);
      }
      sesionAntes.current = null;
      setCapas((prev) => prev.filter((c) => c.id !== id), antes);
    },
    [setCapas],
  );

  /** Pasa la capa al dibujo de píxeles (para retocarla con pincel o goma). Se deshace en un paso. */
  const combinarCapa = useCallback(
    (id: string) => {
      const d = docRef.current;
      const c = capasRef.current.find((x) => x.id === id);
      if (!d || !c) return;
      elegirCapa(null);
      const antes = capasRef.current;
      const r = c.visible ? rasterizarObjeto(c.objeto, d.width, d.height, pxPerMmRef.current) : null;
      if (r) {
        sinAnotar.current = true;
        d.edit((cov) => {
          aplicarMascara(cov, d.width, r.mask, r.rect, c.objeto.borrar);
          return r.rect;
        });
        sinAnotar.current = false;
        histDe(activeIdRef.current ?? '').docDepth = d.undoDepth;
      }
      const h = histDe(activeIdRef.current ?? '');
      h.atras.push({ capas: antes, doc: Boolean(r) });
      h.adelante = [];
      setHistTick((n) => n + 1);
      setCapas(antes.filter((x) => x.id !== id), null);
    },
    [elegirCapa, setCapas],
  );

  const deshacer = useCallback(() => {
    const id = activeIdRef.current;
    const d = docRef.current;
    if (!id || !d) return;
    elegirCapa(null);
    const h = histDe(id);
    const paso = h.atras.pop();
    if (!paso) {
      d.undo();
      return;
    }
    const vuelta: PasoHist = { doc: paso.doc, capas: paso.capas ? capasRef.current : undefined };
    sinAnotar.current = true;
    if (paso.doc) d.undo();
    sinAnotar.current = false;
    h.docDepth = d.undoDepth;
    if (paso.capas) setCapas(paso.capas, null);
    h.adelante.push(vuelta);
    setHistTick((n) => n + 1);
  }, [elegirCapa, setCapas]); // eslint-disable-line react-hooks/exhaustive-deps

  const rehacer = useCallback(() => {
    const id = activeIdRef.current;
    const d = docRef.current;
    if (!id || !d) return;
    elegirCapa(null);
    const h = histDe(id);
    const paso = h.adelante.pop();
    if (!paso) {
      d.redo();
      return;
    }
    const vuelta: PasoHist = { doc: paso.doc, capas: paso.capas ? capasRef.current : undefined };
    sinAnotar.current = true;
    if (paso.doc) d.redo();
    sinAnotar.current = false;
    h.docDepth = d.undoDepth;
    if (paso.capas) setCapas(paso.capas, null);
    h.atras.push(vuelta);
    setHistTick((n) => n + 1);
  }, [elegirCapa, setCapas]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleCapa = useCallback(
    (id: string) => setCapas((prev) => prev.map((c) => (c.id === id ? { ...c, visible: !c.visible } : c)), capasRef.current),
    [setCapas],
  );
  const moverCapa = useCallback(
    (id: string, dir: -1 | 1) =>
      setCapas((prev) => {
        const i = prev.findIndex((c) => c.id === id);
        const j = i + dir;
        if (i < 0 || j < 0 || j >= prev.length) return prev;
        const next = prev.slice();
        [next[i], next[j]] = [next[j], next[i]];
        return next;
      }, capasRef.current),
    [setCapas],
  );

  const histActual = tab ? hist.current.get(tab.id) : undefined;
  const puedeDeshacer = Boolean(histActual?.atras.length) || docState.canUndo;
  const puedeRehacer = Boolean(histActual?.adelante.length) || docState.canRedo;

  // Al cambiar de herramienta, la capa que se editaba queda lista; al cambiar de muestra, igual.
  useEffect(() => {
    if (objetoRef.current && objetoRef.current.kind !== tool) commitObjeto();
  }, [tool, commitObjeto]);
  useEffect(() => {
    capaSelRef.current = null;
    sesionAntes.current = null;
    setCapaSel(null);
    setColoresSes(null);
    setVistaColor(false);
  }, [activeId]);

  // ------------------------------------------------------------------ colores

  const abrirColores = useCallback(() => {
    if (!tab?.originalImg) return;
    setColoresSes({ colores: extraerColores(tab.originalImg), aplicado: false });
    setVistaColor(true);
    setVista('editar');
    setTool((t) => (t === 'texto' || t === 'forma' || t === 'pluma' ? 'mover' : t));
  }, [tab?.originalImg]);

  const cambiarColores = useCallback(
    (colores: ColorLogo[]) => {
      const d = docRef.current;
      if (!d || !tab?.originalImg || !coloresSes) return;
      if (coloresSes.aplicado) d.undo();
      d.replaceAll(coberturaDesdeColores(tab.originalImg, d.width, d.height, d.placement, colores));
      setColoresSes({ colores, aplicado: true });
      setVistaColor(false);
    },
    [coloresSes, tab?.originalImg],
  );

  const cerrarColores = useCallback(
    (cancelar: boolean) => {
      if (cancelar && coloresSes?.aplicado) docRef.current?.undo();
      setColoresSes(null);
      setVistaColor(false);
    },
    [coloresSes],
  );

  // ------------------------------------------------------------------ muestra en vivo

  const itemsMuestra = useMemo<ItemMuestra[]>(
    () =>
      tab
        ? [
            ...tab.meta.materiales.map((id) => ({ tipo: 'material' as const, id })),
            ...tab.meta.productos.map((id) => ({ tipo: 'producto' as const, id })),
          ]
        : [],
    [tab?.meta.materiales, tab?.meta.productos], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const medidaM = medidas[activeMedida] ?? null;
  const medidaMuestra = medidaM ? { label: medidaM.label, anchoMm: medidaM.anchoCm * 10, altoMm: medidaM.altoCm * 10 } : null;
  const chkActivo = tabChecks[activeMedida];
  const muestraLista = Boolean(doc && box && chkActivo?.result && !chkActivo.pending);
  const versionMuestra = muestraLista && tab ? `${tab.id}|${compVersion}|${(lados[activeMedida] ?? 0).toFixed(2)}` : null;
  const logoSrc = useRef<{ doc: InkDoc | null; cov: Uint8Array | null; result: ImageCheckResult | null }>({ doc: null, cov: null, result: null });
  logoSrc.current = { doc, cov: compOk?.cov ?? null, result: muestraLista ? chkActivo!.result : null };

  /** Dibujo «como sale» a la medida marcada: lo que la fresa no saca, rellenado. */
  const getLogo = useCallback(async (): Promise<LogoMuestra | null> => {
    const { doc: d, cov: base, result: r } = logoSrc.current;
    if (!d || !r || !base) return null;
    const cov = machinedCoverage(base, d.width, d.height, r);
    const toUrl = (b: Blob) =>
      new Promise<string>((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result));
        fr.onerror = () => reject(fr.error);
        fr.readAsDataURL(b);
      });
    const [logo, overlay] = await Promise.all([
      coverageToPngBlob(cov, d.width, d.height).then(toUrl),
      coverageToPngBlob(cov, d.width, d.height, 900, { transparente: true, sinMargen: true }).then(toUrl),
    ]);
    const b = inkBox(cov, d.width, d.height);
    return { logo, overlay, aspect: b ? (b.maxX - b.minX) / Math.max(1, b.maxY - b.minY) : 1 };
  }, []);

  const vivas = useMuestrasVivas({
    activo: vista === 'muestra',
    version: versionMuestra,
    items: itemsMuestra,
    prioridad: muestraSel,
    medida: medidaMuestra,
    getLogo,
  });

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
    async (id: string, file: Blob, name: string, meta?: Partial<MuestraMeta>, enBlanco = false, origen: OrigenMuestra | null = null) => {
      updateTab(id, { busy: 'Leyendo la imagen…', busyKind: 'leer' });
      try {
        const img = await loadImageFromBlob(file);
        const leido = await InkDoc.fromImage(img);
        const d = enBlanco ? new InkDoc(leido.width, leido.height, new Uint8Array(leido.width * leido.height), leido.placement) : leido;
        updateTab(id, (t) => ({
          doc: d,
          original: file,
          originalImg: img,
          originalName: name || 'logo.png',
          busy: null,
          busyKind: null,
          meta: { ...t.meta, ...meta, resultado: null, usoIa: 'ninguna' },
          capas: [],
          origen,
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
    (file: Blob, name: string, meta?: Partial<MuestraMeta>, origen: OrigenMuestra | null = null) => {
      if (!file.type.startsWith('image/')) {
        toast({ title: 'Archivo inválido', description: 'Subí una imagen (PNG, JPG, WEBP).', variant: 'destructive' });
        return;
      }
      const cur = tabsRef.current.find((t) => t.id === activeId);
      const target = cur && !cur.doc && !cur.busy ? cur.id : addTab();
      if (target) void loadIntoTab(target, file, name, meta, false, origen);
    },
    [activeId, addTab, loadIntoTab, toast],
  );

  /** Muestra sin logo (solo texto y formas): una hoja en blanco de 3:2. */
  const empezarEnBlanco = useCallback(() => {
    const c = document.createElement('canvas');
    c.width = 1500;
    c.height = 1000;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    c.toBlob((b) => {
      if (!b) return;
      const cur = tabsRef.current.find((t) => t.id === activeId);
      const target = cur && !cur.doc && !cur.busy ? cur.id : addTab();
      if (target) void loadIntoTab(target, b, 'en-blanco.png', undefined, true);
      setTool('texto');
    }, 'image/png');
  }, [activeId, addTab, loadIntoTab]);

  /**
   * Abre una muestra guardada en una pestaña nueva. Si tiene proyecto, vuelve tal
   * cual (dibujo, capas, materiales); si es vieja, se carga su dibujo. Queda ligada
   * a su muestra: «Guardar» hace la versión siguiente y no toca esta.
   */
  const abrirFila = useCallback(
    async (row: MockupSolicitudRow) => {
      const v = validacionDe(row);
      const origen: OrigenMuestra = { muestraId: muestraIdDe(row), version: versionDe(row), solicitudId: row.id };
      try {
        if (v.proyecto?.json_url && v.proyecto.base_url) {
          const id = addTab();
          if (!id) return;
          updateTab(id, { busy: 'Abriendo la versión…', busyKind: 'leer' });
          try {
            const [pj, baseBlob, origBlob] = await Promise.all([
              fetch(v.proyecto.json_url).then((r) => r.json() as Promise<ProyectoMuestra>),
              fetch(v.proyecto.base_url).then((r) => r.blob()),
              row.archivo_base_url ? fetch(row.archivo_base_url).then((r) => r.blob()) : Promise.resolve(null),
            ]);
            const original = origBlob ?? baseBlob;
            const [d, img] = await Promise.all([InkDoc.fromStorage(baseBlob, pj.placement), loadImageFromBlob(original)]);
            updateTab(id, {
              doc: d,
              original,
              originalImg: img,
              originalName: pj.originalName || 'logo.png',
              capas: pj.capas ?? [],
              origen,
              meta: normalizeMeta({ ...pj.meta, resultado: null }),
              busy: null,
              busyKind: null,
            });
            persist(id);
          } catch (e) {
            updateTab(id, { busy: null, busyKind: null });
            throw e;
          }
          return;
        }
        const kind = resolveMockupStorageRef(row, 'optimized') ? 'optimized' : 'base';
        const file = await fetchMockupAssetAsFile(row, kind, `${row.nombre_slug || 'muestra'}.png`);
        openFile(
          file,
          file.name,
          {
            nombre: row.nombre_muestra ?? '',
            whatsapp: resolveMockupWhatsapp(row as MockupSolicitudListRow) ?? '',
            materiales: row.material === 'cuero' ? ['cuero'] : row.material === 'madera' ? ['madera'] : ['cuero', 'madera'],
          },
          origen,
        );
      } catch (e) {
        toast({ title: 'No se pudo abrir', description: e instanceof Error ? e.message : '', variant: 'destructive' });
      }
    },
    [addTab, openFile, persist, toast, updateTab],
  );

  useImperativeHandle(
    ref,
    () => ({
      openFromHistory: (row) => void abrirFila(row),
    }),
    [abrirFila],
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
    tab.doc.commitFloating();
    const c = compRef.current;
    const blob = c ? await coberturaAPng(c.cov, tab.doc.width, tab.doc.height, 'transparent') : await tab.doc.toPngBlob('transparent');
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

  /** Guarda la muestra: usa las imágenes de la vista «Muestra» (pide las que falten). */
  const generar = useCallback(async () => {
    if (!tab?.doc || !tab.original) return;
    const id = tab.id;
    const d = tab.doc;
    if (objetoRef.current || d.floating) {
      commitObjeto();
      d.commitFloating();
      toast({ title: 'Se aplicó lo que estabas armando', description: 'Esperá que termine el chequeo y guardá de nuevo.' });
      return;
    }
    if (!versionMuestra || !medidaM) {
      toast({ title: 'Esperá un segundo', description: 'Está terminando el chequeo de fresa a esa medida.' });
      return;
    }
    if (!itemsMuestra.length) {
      toast({ title: 'Elegí al menos un material o producto', variant: 'destructive' });
      return;
    }
    setVista('muestra');
    updateTab(id, { busy: 'Armando las imágenes…', busyKind: 'generar' });
    try {
      const { imagenes, fallidas } = await vivas.obtenerTodas();
      if (!imagenes.length) throw new Error(fallidas[0] ?? 'No se pudo armar ninguna imagen');
      const c = compRef.current;
      const dibujo = c ? await coberturaAPng(c.cov, d.width, d.height, 'white') : await d.toPngBlob('white');
      const base = await d.toStorageBlob();
      const out = await generarMuestra({
        meta: tab.meta,
        original: tab.original,
        originalName: tab.originalName,
        dibujo,
        base,
        capas: tab.capas,
        placement: d.placement,
        docSize: { width: d.width, height: d.height },
        origen: tab.origen,
        imagenes,
        medidaLabel: medidaM.label,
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
      updateTab(id, (t) => ({ origen: out.origen, meta: { ...t.meta, nombre: out.nombre || t.meta.nombre, resultado: out.resultado } }));
      persist(id);
      onHistoryRefresh();
      toast({
        title: `${fallidas.length ? 'Muestra guardada, con faltantes' : 'Muestra guardada'}${out.origen.version > 1 ? ` (versión ${out.origen.version})` : ''}`,
        description: fallidas.length
          ? `No se pudo armar: ${fallidas.join(' · ')}`
          : out.resultado.whatsappAviso === 'enviado'
            ? 'Se le mandó al cliente por WhatsApp con las medidas y precios.'
            : 'Quedó en el historial.',
        variant: fallidas.length ? 'destructive' : undefined,
      });
    } catch (e) {
      toast({ title: 'No se pudo guardar', description: e instanceof Error ? e.message : '', variant: 'destructive' });
    } finally {
      updateTab(id, { busy: null, busyKind: null });
    }
  }, [commitObjeto, itemsMuestra.length, medidaM, medidas, onHistoryRefresh, persist, precios, tab, tabChecks, toast, updateTab, versionMuestra, vivas]);

  // ------------------------------------------------------------------ teclado

  useEffect(() => {
    if (!active) return;
    const inEditor = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t?.isContentEditable) return false;
      return !t || t === document.body || !(t instanceof Node) || Boolean(rootRef.current?.contains(t));
    };
    const onDown = (e: KeyboardEvent) => {
      if (!inEditor(e)) return;
      const d = tabsRef.current.find((t) => t.id === activeId)?.doc;
      const ctrl = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      let handled = true;
      const obj = objetoRef.current;
      if (obj && e.key === 'Enter') commitObjeto();
      else if (obj && e.key === 'Escape') commitObjeto();
      else if (obj?.kind === 'pluma' && !obj.cerrado && (e.key === 'Backspace' || e.key === 'Delete')) {
        onObjeto(obj.puntos.length > 1 ? { ...obj, puntos: obj.puntos.slice(0, -1) } : null);
      } else if (obj && capaSelRef.current && (e.key === 'Backspace' || e.key === 'Delete')) {
        borrarCapa(capaSelRef.current);
      } else if (e.key === ' ') setPanHeld(true);
      else if (e.key === 'Alt') setAltHeld(true);
      else if (ctrl && k === 'z' && !e.shiftKey) deshacer();
      else if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) rehacer();
      else if (ctrl && k === 'a') d?.selectAll();
      else if (ctrl && k === 'd') d?.setSelection(null);
      else if (ctrl) handled = false;
      else if (k === 'v') setTool('mover');
      else if (k === 'm') setTool('rect');
      else if (k === 'l') setTool('lazo');
      else if (k === 'b') setTool('pincel');
      else if (k === 'e') setTool('goma');
      else if (k === 'h') setTool('mano');
      else if (k === 't') setTool('texto');
      else if (k === 'u') setTool('forma');
      else if (k === 'p') setTool('pluma');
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
  }, [active, activeId, commitObjeto, onObjeto, borrarCapa, deshacer, rehacer]);

  // ------------------------------------------------------------------ vista

  const busy = tab?.busy ?? null;
  const generating = tab?.busyKind === 'generar' ? busy : null;

  return (
    <div
      ref={rootRef}
      data-mockup-editor
      className="relative flex h-full min-h-0 w-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.05] shadow-[0_8px_32px_-12px_rgba(0,0,0,0.45)] backdrop-blur-xl"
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
              {t.origen ? <span className="shrink-0 rounded bg-white/10 px-1 text-[9px] tabular-nums text-muted-foreground">v{t.origen.version}</span> : null}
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
        {tab?.origen ? (
          <button
            type="button"
            onClick={() => setVerVersiones((v) => !v)}
            className={cn(
              'mb-1 ml-auto flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-xs',
              verVersiones ? 'bg-foreground text-background' : 'bg-black/30 text-muted-foreground hover:text-foreground',
            )}
            title="Ver todas las versiones de esta muestra (quién y cuándo) y abrir cualquiera"
          >
            <History className="h-3.5 w-3.5" aria-hidden />
            Versiones · v{tab.origen.version}
          </button>
        ) : null}
        {doc ? (
          <div className={cn('mb-1 flex shrink-0 rounded-lg bg-black/30 p-0.5 text-xs', !tab?.origen && 'ml-auto')}>
            {([
              ['editar', 'Editar'],
              ['muestra', 'Ver muestra'],
            ] as const).map(([v, label]) => (
              <button
                key={v}
                type="button"
                onClick={() => {
                  if (v === 'muestra') commitObjeto();
                  setVista(v);
                }}
                className={cn('rounded-md px-3 py-1', vista === v ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}
                title={v === 'muestra' ? 'Ver las imágenes de la muestra en grande (se actualizan solas)' : 'Volver a editar el dibujo'}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="flex min-h-0 flex-1 max-md:flex-col">
        {/* Herramientas (en el celular, una fila que se desliza) */}
        <div className="flex w-11 shrink-0 flex-col items-center gap-1 border-r border-white/[0.06] py-2 max-md:w-full max-md:flex-row max-md:overflow-x-auto max-md:border-b max-md:border-r-0 max-md:px-2 max-md:py-1.5 max-md:[&>*]:shrink-0">
          <ToolBtn current={tool} onPick={setTool} t="mover" icon={MousePointer2} label="Mover (arrastrá lo seleccionado; sin selección, mueve la vista)" keyHint="V" />
          <ToolBtn current={tool} onPick={setTool} t="rect" icon={Square} label="Seleccionar rectángulo" keyHint="M" />
          <ToolBtn current={tool} onPick={setTool} t="lazo" icon={Lasso} label="Lazo: seleccionar a mano alzada" keyHint="L" />
          <ToolBtn current={tool} onPick={setTool} t="pincel" icon={Brush} label="Pincel (Alt: borra)" keyHint="B" />
          <ToolBtn current={tool} onPick={setTool} t="goma" icon={Eraser} label="Goma (Alt: pinta)" keyHint="E" />
          <ToolBtn current={tool} onPick={setTool} t="mano" icon={Hand} label="Mano (o mantener Espacio)" keyHint="H" />
          <ToolBtn current={tool} onPick={setTool} t="texto" icon={Type} label="Texto (recto o en arco, con fuentes)" keyHint="T" />
          <ToolBtn current={tool} onPick={setTool} t="forma" icon={Shapes} label="Forma: rectángulo, círculo o línea" keyHint="U" />
          <ToolBtn current={tool} onPick={setTool} t="pluma" icon={PenTool} label="Pluma: trazado con curvas" keyHint="P" />
          <IconBtn
            onClick={() => (coloresSes ? cerrarColores(false) : abrirColores())}
            icon={Palette}
            label="Colores: ver el original en colores y elegir cuáles quedan en negro y cuáles en blanco"
            pressed={Boolean(coloresSes)}
            disabled={!tab?.originalImg || !doc}
          />
          <div className="my-1 h-px w-6 bg-white/10 max-md:mx-1 max-md:my-0 max-md:h-6 max-md:w-px" />
          <button
            type="button"
            className="w-9 rounded-md px-0.5 py-1 text-center text-[10px] leading-tight text-muted-foreground hover:bg-white/[0.08] hover:text-foreground"
            title="Tamaño del pincel y la goma, en mm del sello ([ y ] lo cambian)"
            onClick={() => setBrushMm((b) => BRUSH_STEPS_MM.find((x) => x > b + 1e-6) ?? BRUSH_STEPS_MM[0])}
          >
            <span className="block font-semibold tabular-nums text-foreground">{mm(brushMm, brushMm < 1 ? 2 : 1)}</span>
            mm
          </button>
          <div className="my-1 h-px w-6 bg-white/10 max-md:mx-1 max-md:my-0 max-md:h-6 max-md:w-px" />
          <IconBtn onClick={deshacer} icon={Undo2} label="Deshacer (Ctrl+Z)" disabled={!puedeDeshacer} />
          <IconBtn onClick={rehacer} icon={Redo2} label="Rehacer (Ctrl+Y)" disabled={!puedeRehacer} />
          <div className="my-1 h-px w-6 bg-white/10 max-md:mx-1 max-md:my-0 max-md:h-6 max-md:w-px" />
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
          <div className="my-1 h-px w-6 bg-white/10 max-md:mx-1 max-md:my-0 max-md:h-6 max-md:w-px" />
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
          {doc && tab && vista === 'muestra' ? (
            <MuestraVista
              items={itemsMuestra}
              estado={vivas.estado}
              seleccion={muestraSel}
              onSeleccion={setMuestraSel}
              medida={medidaMuestra}
              logo={vivas.logo}
            />
          ) : doc && tab ? (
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
              vistaColor={vistaColor}
              capas={capas}
              capaSel={capaSel}
              onSelectCapa={elegirCapa}
              objeto={objeto}
              pxPerMm={pxPerMm}
              onObjeto={onObjeto}
              onCommitObjeto={commitObjeto}
              nuevoObjeto={nuevoObjeto}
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
                  <div className="mt-2 flex gap-2 max-md:flex-wrap max-md:justify-center">
                    <Button type="button" variant="outline" size="sm" className="rounded-full px-5" onClick={() => fileInputRef.current?.click()}>
                      Elegir imagen
                    </Button>
                    <Button type="button" variant="ghost" size="sm" className="rounded-full px-4" onClick={empezarEnBlanco}>
                      <FilePlus2 className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                      Empezar en blanco (solo texto)
                    </Button>
                  </div>
                </>
              )}
            </div>
          )}
          {doc && vista === 'editar' && (tool === 'texto' || tool === 'forma' || tool === 'pluma') ? (
            <ObjetoBar
              kind={tool}
              objeto={objeto}
              defaults={objDefaults}
              onObjeto={onObjeto}
              onDefaults={setObjDefaults}
              onAplicar={commitObjeto}
              onCancelar={() => capaSel && borrarCapa(capaSel)}
              pxPerMm={pxPerMm}
              onFuenteLista={() => setFuenteTick((n) => n + 1)}
            />
          ) : null}
          {doc && vista === 'editar' && capas.length > 0 && !coloresSes ? (
            <CapasPanel
              capas={capas}
              capaSel={capaSel}
              onSelect={(id) => {
                const c = capas.find((x) => x.id === id);
                if (c) setTool(c.objeto.kind);
                elegirCapa(id);
              }}
              onToggle={toggleCapa}
              onDelete={borrarCapa}
              onCombinar={combinarCapa}
              onMover={moverCapa}
            />
          ) : null}
          {doc && vista === 'editar' && coloresSes ? (
            <ColoresPanel
              colores={coloresSes.colores}
              onChange={cambiarColores}
              vistaColor={vistaColor}
              onVistaColor={setVistaColor}
              onListo={() => cerrarColores(false)}
              onCancelar={() => cerrarColores(true)}
            />
          ) : null}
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
          {doc && vista === 'editar' && docMmPerPx && activeCheck ? (
            <div className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-black/60 px-2 py-1 text-[10px] tabular-nums text-white/85">
              Dibujo {mm(activeCheck.designMm.width / 10, 1)} × {mm(activeCheck.designMm.height / 10, 1)} cm ·{' '}
              {tool === 'pincel' || tool === 'goma' ? `pincel ${mm(brushMm)} mm · ` : ''}rueda: zoom · espacio: mover
            </div>
          ) : null}
        </div>

        {/* Panel */}
        <div className="w-[min(22rem,34vw)] shrink-0 border-l border-white/[0.06] p-3 max-md:h-[46%] max-md:w-full max-md:overflow-y-auto max-md:border-l-0 max-md:border-t">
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
              sinTinta={Boolean(doc) && !box}
            />
          ) : null}
        </div>
      </div>

      {verVersiones && tab?.origen ? (
        <VersionesPanel
          muestraId={tab.origen.muestraId}
          actualId={tab.origen.solicitudId}
          onAbrir={(row) => {
            setVerVersiones(false);
            void abrirFila(row);
          }}
          onClose={() => setVerVersiones(false)}
        />
      ) : null}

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
