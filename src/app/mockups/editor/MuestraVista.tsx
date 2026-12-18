'use client';

/**
 * Vista «Muestra»: la imagen elegida en grande en el centro y abajo una tira
 * con todas (materiales y productos). En productos, mientras llega la de
 * verdad, se ve al instante la foto del producto con el logo superpuesto a la
 * medida y en el lugar exactos (igual que en la web).
 */
import { useMemo, useState } from 'react';
import { AlertTriangle, Loader2, ZoomIn } from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import { MOCKUP_PRODUCTS, PRODUCT_PHOTO, resolveProductPlacement } from '@/lib/mockupWeb/products';
import { labelMuestra } from './catalogoMuestras';
import type { EstadoImagen, ItemMuestra, LogoMuestra, MedidaMuestra } from './muestrasVivas';

const WEB_BASE = 'https://www.alcohnsellos.com/mockup-scenes/';

interface Props {
  items: ItemMuestra[];
  estado: (id: string) => EstadoImagen;
  seleccion: string | null;
  onSeleccion: (id: string) => void;
  medida: MedidaMuestra | null;
  logo: LogoMuestra | null;
}

/** Foto del producto con el logo encima, a escala (mientras se arma la real). */
function VistaRapida({ id, logo, medida }: { id: string; logo: LogoMuestra | null; medida: MedidaMuestra | null }) {
  const product = MOCKUP_PRODUCTS[id];
  if (!product) return null;
  const place =
    logo && medida ? resolveProductPlacement(product, logo.aspect, { widthMm: medida.anchoMm, heightMm: medida.altoMm }) : null;
  const ppm = product.pxPerMm;
  return (
    <div className="relative h-full w-full">
      <img src={`${WEB_BASE}${product.file}`} alt="" className="h-full w-full object-cover" />
      {logo && place ? (
        <img
          src={logo.overlay}
          alt=""
          className="pointer-events-none absolute opacity-80 mix-blend-multiply"
          style={{
            left: `${((place.cx - (place.wMm * ppm) / 2) / PRODUCT_PHOTO.w) * 100}%`,
            top: `${((place.cy - (place.hMm * ppm) / 2) / PRODUCT_PHOTO.h) * 100}%`,
            width: `${((place.wMm * ppm) / PRODUCT_PHOTO.w) * 100}%`,
            height: `${((place.hMm * ppm) / PRODUCT_PHOTO.h) * 100}%`,
          }}
        />
      ) : null}
    </div>
  );
}

export function MuestraVista(props: Props) {
  const { items } = props;
  const sel = props.seleccion && items.some((i) => i.id === props.seleccion) ? props.seleccion : items[0]?.id ?? null;
  const item = items.find((i) => i.id === sel) ?? null;
  const est = sel ? props.estado(sel) : null;
  const [detalle, setDetalle] = useState(false);
  const verDetalle = detalle && Boolean(est?.img?.zoomUrl);
  const bigSrc = est?.img ? (verDetalle ? est.img.zoomUrl! : est.img.url) : null;
  const esProducto = item?.tipo === 'producto';
  const rapida = useMemo(() => esProducto && (!est?.img || est.vieja), [esProducto, est?.img, est?.vieja]);

  if (!items.length) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">
        Elegí materiales o productos en el panel de la derecha.
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 p-3">
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-xl bg-black/30" style={{ containerType: 'size' }}>
        {/* Caja 3:2 lo más grande que entra (las fotos de la web son 3:2). */}
        <div className="relative aspect-[3/2] overflow-hidden rounded-lg" style={{ width: 'min(100cqw, 150cqh)' }}>
          {rapida && sel && !verDetalle ? (
            <VistaRapida id={sel} logo={props.logo} medida={props.medida} />
          ) : bigSrc ? (
            <img src={bigSrc} alt={item ? labelMuestra(item.id) : ''} className={cn('h-full w-full object-contain transition-opacity', est?.vieja && 'opacity-60')} />
          ) : null}
          {est?.cargando ? (
            <div className="absolute right-2 top-2 flex items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-1 text-[11px] text-white">
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
              {rapida ? 'Vista rápida · armando la muestra…' : 'Armando…'}
            </div>
          ) : null}
          {est?.error && !est.cargando ? (
            <div className="absolute inset-x-3 bottom-3 flex items-start gap-1.5 rounded-lg bg-rose-950/85 px-2.5 py-1.5 text-[11px] text-rose-100">
              <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
              No se pudo armar: {est.error}
            </div>
          ) : null}
        </div>
        <div className="absolute left-3 top-3 flex items-center gap-2 rounded-full bg-black/70 px-3 py-1 text-xs text-white">
          <span className="font-medium">{item ? labelMuestra(item.id) : ''}</span>
          {props.medida ? <span className="text-white/70">· {props.medida.label}</span> : null}
          {est?.img?.noEntra && !est.vieja ? <span className="text-amber-300">· a esta medida no entra</span> : null}
        </div>
        {est?.img?.zoomUrl ? (
          <button
            type="button"
            onClick={() => setDetalle((d) => !d)}
            className={cn('absolute bottom-3 right-3 flex items-center gap-1 rounded-full px-3 py-1 text-xs', verDetalle ? 'bg-white text-black' : 'bg-black/70 text-white')}
          >
            <ZoomIn className="h-3.5 w-3.5" aria-hidden />
            Detalle
          </button>
        ) : null}
      </div>
      <div className="flex shrink-0 gap-2 overflow-x-auto pb-1">
        {items.map((it) => {
          const e = props.estado(it.id);
          return (
            <button
              key={it.id}
              type="button"
              onClick={() => props.onSeleccion(it.id)}
              className={cn(
                'relative h-20 w-[7.5rem] shrink-0 overflow-hidden rounded-lg border bg-black/30 text-left',
                it.id === sel ? 'border-white/80' : 'border-white/10 hover:border-white/30',
              )}
              title={labelMuestra(it.id)}
            >
              {e.img ? (
                <img src={e.img.url} alt="" className={cn('h-full w-full object-cover', e.vieja && 'opacity-50')} loading="lazy" />
              ) : it.tipo === 'producto' && MOCKUP_PRODUCTS[it.id] ? (
                <img src={`${WEB_BASE}${MOCKUP_PRODUCTS[it.id].file}`} alt="" className="h-full w-full object-cover opacity-40" loading="lazy" />
              ) : null}
              <span className="absolute inset-x-0 bottom-0 truncate bg-black/65 px-1.5 py-0.5 text-[10px] text-white">
                {e.img?.noEntra && !e.vieja ? '⚠ ' : ''}
                {labelMuestra(it.id)}
              </span>
              {e.cargando ? <Loader2 className="absolute right-1 top-1 h-3.5 w-3.5 animate-spin text-white" aria-hidden /> : null}
              {e.error && !e.cargando ? <AlertTriangle className="absolute right-1 top-1 h-3.5 w-3.5 text-rose-400" aria-hidden /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
