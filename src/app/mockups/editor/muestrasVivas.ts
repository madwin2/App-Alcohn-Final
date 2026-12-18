/**
 * Muestras en vivo: mientras se ve la vista «Muestra», cada cambio del dibujo,
 * de la medida o de lo elegido vuelve a pedir las imágenes al generador de la
 * web (vía `/api/mockup-web`), empezando por la que se está mirando. Lo ya
 * armado queda guardado por versión del dibujo + medida, así volver atrás o
 * guardar no lo pide de nuevo.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { labelMuestra } from './catalogoMuestras';

export interface ItemMuestra {
  tipo: 'material' | 'producto';
  id: string;
}

export interface ImagenMuestra extends ItemMuestra {
  label: string;
  /** data URL (JPEG) devuelto por la web. */
  url: string;
  zoomUrl: string | null;
  noEntra: boolean;
}

export interface EstadoImagen {
  /** Imagen de la versión actual, o la última que hubo mientras llega la nueva. */
  img: ImagenMuestra | null;
  /** La imagen que se ve es de una versión vieja (o no hay). */
  vieja: boolean;
  cargando: boolean;
  error: string | null;
}

export interface LogoMuestra {
  /** Dibujo «como sale» (negro sobre blanco, data URL PNG). */
  logo: string;
  /** El mismo, transparente y recortado justo a la tinta (para la vista rápida). */
  overlay: string;
  /** Ancho / alto de la tinta. */
  aspect: number;
}

export interface MedidaMuestra {
  label: string;
  anchoMm: number;
  altoMm: number;
}

/** Llama al generador de muestras de la web por el puente de la app. */
export async function llamarWeb(
  endpoint: 'generate' | 'product',
  body: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const res = await fetch('/api/mockup-web', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ endpoint, body }),
    signal,
  });
  let j: Record<string, unknown> = {};
  try {
    j = (await res.json()) as Record<string, unknown>;
  } catch {
    // respuesta sin JSON
  }
  if (!res.ok || j.success !== true) {
    const err = j.error as { message?: string } | undefined;
    throw new Error(err?.message || `El generador respondió ${res.status}`);
  }
  return j;
}

export async function pedirImagen(item: ItemMuestra, logo: string, medida: MedidaMuestra, signal?: AbortSignal): Promise<ImagenMuestra> {
  const res =
    item.tipo === 'material'
      ? await llamarWeb('generate', { logo, size: `${Math.round(medida.anchoMm)}x${Math.round(medida.altoMm)}mm`, material: item.id }, signal)
      : await llamarWeb('product', { logo, objeto: item.id, ladoMayorMm: Math.max(medida.anchoMm, medida.altoMm) }, signal);
  const url = (res.mockupUrl ?? res.imageUrl) as string | undefined;
  if (!url) throw new Error('El generador no devolvió imagen');
  return {
    ...item,
    label: labelMuestra(item.id),
    url,
    zoomUrl: typeof res.zoomUrl === 'string' ? res.zoomUrl : null,
    noEntra: res.fits === false,
  };
}

const CONCURRENCIA = 4;
const ESPERA_MS = 600;

interface Opts {
  activo: boolean;
  /** Cambia cuando cambia el dibujo o la medida (o el chequeo queda listo). */
  version: string | null;
  items: ItemMuestra[];
  prioridad: string | null;
  medida: MedidaMuestra | null;
  getLogo: () => Promise<LogoMuestra | null>;
}

export function useMuestrasVivas(o: Opts) {
  const cache = useRef(new Map<string, ImagenMuestra>());
  const ultima = useRef(new Map<string, ImagenMuestra>());
  const errores = useRef(new Map<string, string>());
  const enCurso = useRef(new Map<string, Promise<ImagenMuestra>>());
  const logos = useRef(new Map<string, Promise<LogoMuestra | null>>());
  const [, bump] = useState(0);
  const [logoActual, setLogoActual] = useState<LogoMuestra | null>(null);
  const optsRef = useRef(o);
  optsRef.current = o;

  const keyOf = (version: string, id: string) => `${version}|${id}`;

  const logoDe = useCallback((version: string) => {
    let p = logos.current.get(version);
    if (!p) {
      p = optsRef.current.getLogo().catch(() => null);
      logos.current.set(version, p);
      if (logos.current.size > 6) logos.current.delete(logos.current.keys().next().value as string);
    }
    return p;
  }, []);

  /** Una imagen de esta versión: del caché, en curso o pedida ahora. */
  const obtener = useCallback(
    (version: string, item: ItemMuestra): Promise<ImagenMuestra> => {
      const key = keyOf(version, item.id);
      const hit = cache.current.get(key);
      if (hit) return Promise.resolve(hit);
      const running = enCurso.current.get(key);
      if (running) return running;
      const medida = optsRef.current.medida;
      const p = (async () => {
        const logo = await logoDe(version);
        if (!logo || !medida) throw new Error('El dibujo no está listo');
        return pedirImagen(item, logo.logo, medida);
      })();
      enCurso.current.set(key, p);
      bump((n) => n + 1);
      p.then(
        (img) => {
          cache.current.set(key, img);
          // Las imágenes pesan (~0,5 MB): quedan las últimas.
          while (cache.current.size > 48) cache.current.delete(cache.current.keys().next().value as string);
          ultima.current.set(item.id, img);
          errores.current.delete(key);
        },
        (e: unknown) => errores.current.set(key, e instanceof Error ? e.message : 'Error'),
      ).finally(() => {
        enCurso.current.delete(key);
        bump((n) => n + 1);
      });
      return p;
    },
    [logoDe],
  );

  const itemsKey = o.items.map((i) => i.id).join(',');
  useEffect(() => {
    if (!o.activo || !o.version || !o.medida) return;
    const version = o.version;
    let cancel = false;
    const t = setTimeout(() => {
      void logoDe(version).then((l) => {
        if (!cancel) setLogoActual(l);
      });
      const orden = [...optsRef.current.items].sort((a, b) => (a.id === optsRef.current.prioridad ? -1 : b.id === optsRef.current.prioridad ? 1 : 0));
      let i = 0;
      const worker = async () => {
        while (!cancel && i < orden.length) {
          const item = orden[i++];
          await obtener(version, item).catch(() => undefined);
        }
      };
      for (let k = 0; k < CONCURRENCIA; k++) void worker();
    }, ESPERA_MS);
    return () => {
      cancel = true;
      clearTimeout(t);
    };
  }, [o.activo, o.version, itemsKey, o.prioridad, o.medida?.label, logoDe, obtener]); // eslint-disable-line react-hooks/exhaustive-deps

  const estado = (id: string): EstadoImagen => {
    const v = o.version;
    const key = v ? keyOf(v, id) : '';
    const actual = v ? cache.current.get(key) : undefined;
    return {
      img: actual ?? ultima.current.get(id) ?? null,
      vieja: !actual,
      cargando: Boolean(v && enCurso.current.has(key)) || (Boolean(o.activo) && !actual && !errores.current.has(key)),
      error: v ? (errores.current.get(key) ?? null) : null,
    };
  };

  /** Todas las imágenes de la versión actual (pide las que falten). */
  const obtenerTodas = useCallback(async (): Promise<{ imagenes: ImagenMuestra[]; fallidas: string[] }> => {
    const { version, items } = optsRef.current;
    if (!version) throw new Error('El dibujo no está listo');
    const res = await Promise.allSettled(items.map((it) => obtener(version, it)));
    const imagenes: ImagenMuestra[] = [];
    const fallidas: string[] = [];
    res.forEach((r, k) => {
      if (r.status === 'fulfilled') imagenes.push(r.value);
      else fallidas.push(`${labelMuestra(items[k].id)}: ${r.reason instanceof Error ? r.reason.message : 'error'}`);
    });
    return { imagenes, fallidas };
  }, [obtener]);

  return { estado, obtenerTodas, logo: logoActual };
}
