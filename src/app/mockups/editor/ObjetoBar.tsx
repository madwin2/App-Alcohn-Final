'use client';

/**
 * Barra de opciones de texto, forma y pluma (arriba del lienzo). Cambia el
 * objeto que se está armando o, si no hay ninguno, lo que van a tener los
 * próximos. «Aplicar» (o Enter) lo pasa a la tinta.
 */
import { useEffect, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import type { FormaObj, Objeto, ObjetoDefaults, ObjetoKind, PlumaObj, TextoObj } from './objetos';
import { cargarFuente, FUENTES_GOOGLE, FUENTES_SISTEMA, fuentesDeLaCompu, subirFuente } from './fuentes';

interface Props {
  kind: ObjetoKind;
  objeto: Objeto | null;
  defaults: ObjetoDefaults;
  onObjeto: (o: Objeto) => void;
  onDefaults: (d: ObjetoDefaults) => void;
  onAplicar: () => void;
  onCancelar: () => void;
  /** La fuente terminó de cargar: hay que volver a dibujar. */
  onFuenteLista: () => void;
  /** Píxeles por mm a la medida marcada (las capas guardan los suyos). */
  pxPerMm: number;
}

/** Campos en mm: se muestran a la medida marcada aunque la capa se haya hecho a otra. */
const MM_FIELDS = ['altoMm', 'espacioMm', 'radioMm', 'trazoMm', 'esquinaMm'] as const;

const field = 'h-7 rounded-md border border-white/10 bg-black/40 px-1.5 text-xs text-foreground outline-none focus:border-white/30';

function Seg<T extends string>({ value, options, onChange }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-md bg-black/40 p-0.5">
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          className={cn('rounded px-1.5 py-0.5 text-[11px]', value === v ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Num({ label, value, onChange, step = 0.1, min = 0, suffix = 'mm' }: { label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; suffix?: string }) {
  const [txt, setTxt] = useState(String(value).replace('.', ','));
  useEffect(() => setTxt(String(Math.round(value * 100) / 100).replace('.', ',')), [value]);
  return (
    <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
      {label}
      <input
        className={cn(field, 'w-14 text-center tabular-nums')}
        inputMode="decimal"
        value={txt}
        onChange={(e) => {
          setTxt(e.target.value);
          const n = Number(e.target.value.replace(',', '.'));
          if (Number.isFinite(n) && n >= min) onChange(n);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            onChange(Math.max(min, Math.round((value + (e.key === 'ArrowUp' ? step : -step)) * 1000) / 1000));
          }
        }}
      />
      {suffix}
    </label>
  );
}

export function ObjetoBar(props: Props) {
  const { kind, objeto, defaults } = props;
  const [extra, setExtra] = useState<string[]>([]);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Lo que se muestra: el objeto que se arma, o lo que van a tener los próximos.
  const propio = objeto?.kind === kind ? objeto : null;
  const f = propio?.ppm && props.pxPerMm > 0 ? propio.ppm / props.pxPerMm : 1;
  const escalar = <T extends Record<string, unknown>>(o: T, k: number): T => {
    const out: Record<string, unknown> = { ...o };
    for (const key of MM_FIELDS) if (typeof out[key] === 'number') out[key] = (out[key] as number) * k;
    return out as T;
  };
  const cur = (propio ? escalar(propio as unknown as Record<string, unknown>, f) : defaults[kind]) as unknown as
    | Objeto
    | (ObjetoDefaults[ObjetoKind] & { kind: ObjetoKind });
  const set = (patch: Partial<TextoObj> | Partial<FormaObj> | Partial<PlumaObj>) => {
    if (propio) props.onObjeto({ ...propio, ...escalar(patch as Record<string, unknown>, 1 / f) } as Objeto);
    // Lo elegido queda para los próximos (salvo posición y texto).
    const { x: _x, y: _y, text: _t, x0: _a, y0: _b, x1: _c, y1: _d, puntos: _p, cerrado: _e, ...rest } = patch as Record<string, unknown>;
    props.onDefaults({ ...defaults, [kind]: { ...defaults[kind], ...rest } });
  };

  const texto = kind === 'texto' ? (cur as TextoObj) : null;
  useEffect(() => {
    if (!texto) return;
    void cargarFuente(texto.font, texto.bold, texto.italic).then(props.onFuenteLista);
  }, [texto?.font, texto?.bold, texto?.italic]); // eslint-disable-line react-hooks/exhaustive-deps
  // Texto nuevo: el cursor va directo al campo.
  useEffect(() => {
    if (objeto?.kind === 'texto' && !objeto.text) textRef.current?.focus();
  }, [objeto]);

  return (
    <div
      className="absolute left-2 right-2 top-2 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-black/75 px-2.5 py-1.5 text-xs shadow-lg backdrop-blur"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {texto ? (
        <>
          <textarea
            ref={textRef}
            rows={1}
            placeholder={objeto?.kind === 'texto' ? 'Escribí el texto' : 'Tocá el lienzo para poner texto'}
            disabled={objeto?.kind !== 'texto'}
            className={cn(field, 'h-7 w-44 resize-none py-1 leading-tight')}
            value={objeto?.kind === 'texto' ? objeto.text : ''}
            onChange={(e) => objeto?.kind === 'texto' && props.onObjeto({ ...objeto, text: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.blur();
                props.onAplicar();
              } else if (e.key === 'Escape') {
                e.currentTarget.blur();
                props.onAplicar();
              }
            }}
            title="Enter: aplicar · Shift+Enter: otra línea"
          />
          <select className={cn(field, 'max-w-[9rem]')} value={texto.font} onChange={(e) => set({ font: e.target.value })} style={{ fontFamily: texto.font }}>
            <optgroup label="Fuentes">
              {FUENTES_GOOGLE.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </optgroup>
            <optgroup label="Básicas">
              {FUENTES_SISTEMA.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </optgroup>
            {extra.length ? (
              <optgroup label="De la compu / subidas">
                {extra.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </optgroup>
            ) : null}
            {[...FUENTES_GOOGLE, ...FUENTES_SISTEMA, ...extra].includes(texto.font) ? null : <option value={texto.font}>{texto.font}</option>}
          </select>
          <button
            type="button"
            className="text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            title="Usar las fuentes instaladas en esta computadora (el navegador pide permiso)"
            onClick={async () => {
              const list = await fuentesDeLaCompu();
              if (list) setExtra((x) => [...new Set([...x, ...list])]);
              else fileRef.current?.click();
            }}
          >
            Más fuentes…
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".ttf,.otf,.woff,.woff2"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.currentTarget.value = '';
              if (!f) return;
              const fam = await subirFuente(f);
              setExtra((x) => [...new Set([...x, fam])]);
              set({ font: fam });
            }}
          />
          <button
            type="button"
            className="text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            onClick={() => fileRef.current?.click()}
            title="Subir un archivo de fuente (.ttf, .otf, .woff)"
          >
            Subir
          </button>
          <Seg value={texto.bold ? 'b' : 'n'} options={[['n', 'Normal'], ['b', 'Negrita']]} onChange={(v) => set({ bold: v === 'b' })} />
          <button
            type="button"
            className={cn('rounded px-1.5 py-0.5 text-[11px] italic', texto.italic ? 'bg-foreground text-background' : 'bg-black/40 text-muted-foreground')}
            onClick={() => set({ italic: !texto.italic })}
          >
            Itálica
          </button>
          <Num label="Alto" value={texto.altoMm} onChange={(v) => set({ altoMm: v })} min={0.3} />
          <Num label="Espacio" value={texto.espacioMm} onChange={(v) => set({ espacioMm: v })} min={-5} step={0.05} />
          <Seg
            value={texto.curva}
            options={[
              ['recta', 'Recto'],
              ['arriba', 'Arco ⌒'],
              ['abajo', 'Arco ⌣'],
            ]}
            onChange={(v) => set({ curva: v })}
          />
          {texto.curva === 'recta' ? (
            <Num label="Giro" value={texto.giro} onChange={(v) => set({ giro: v })} min={-360} step={1} suffix="°" />
          ) : (
            <Num label="Radio" value={texto.radioMm} onChange={(v) => set({ radioMm: v })} min={1} step={0.5} />
          )}
        </>
      ) : null}

      {kind === 'forma' ? (
        <>
          <Seg
            value={(cur as FormaObj).shape}
            options={[
              ['rect', 'Rectángulo'],
              ['elipse', 'Círculo'],
              ['linea', 'Línea'],
            ]}
            onChange={(v) => set({ shape: v })}
          />
          {(cur as FormaObj).shape !== 'linea' ? (
            <Seg value={(cur as FormaObj).relleno ? 'r' : 'c'} options={[['c', 'Contorno'], ['r', 'Relleno']]} onChange={(v) => set({ relleno: v === 'r' })} />
          ) : null}
          {!(cur as FormaObj).relleno || (cur as FormaObj).shape === 'linea' ? (
            <Num label="Grosor" value={(cur as FormaObj).trazoMm} onChange={(v) => set({ trazoMm: v })} min={0.1} step={0.05} />
          ) : null}
          {(cur as FormaObj).shape === 'rect' ? <Num label="Esquinas" value={(cur as FormaObj).esquinaMm} onChange={(v) => set({ esquinaMm: v })} step={0.5} /> : null}
          <span className="text-[10px] text-muted-foreground">Arrastrá en el lienzo · Shift: cuadrado/círculo</span>
        </>
      ) : null}

      {kind === 'pluma' ? (
        <>
          <Seg value={(cur as PlumaObj).relleno ? 'r' : 'c'} options={[['c', 'Trazo'], ['r', 'Relleno']]} onChange={(v) => set({ relleno: v === 'r' })} />
          {!(cur as PlumaObj).relleno || (objeto?.kind === 'pluma' && !objeto.cerrado) ? (
            <Num label="Grosor" value={(cur as PlumaObj).trazoMm} onChange={(v) => set({ trazoMm: v })} min={0.1} step={0.05} />
          ) : null}
          {objeto?.kind === 'pluma' && !objeto.cerrado && objeto.puntos.length >= 3 ? (
            <button type="button" className="rounded bg-black/40 px-1.5 py-0.5 text-[11px]" onClick={() => props.onObjeto({ ...objeto, cerrado: true })}>
              Cerrar
            </button>
          ) : null}
          <span className="text-[10px] text-muted-foreground">Clic: punto · arrastrar: curva · clic en el primero (amarillo): cerrar · Retroceso: borra el último</span>
        </>
      ) : null}

      <div className="ml-auto flex items-center gap-1.5">
        <Seg value={cur.borrar ? 'b' : 'p'} options={[['p', 'Pinta'], ['b', 'Borra']]} onChange={(v) => set({ borrar: v === 'b' })} />
        <button
          type="button"
          disabled={!objeto}
          onClick={props.onAplicar}
          className="flex items-center gap-1 rounded-md bg-foreground px-2 py-1 text-[11px] font-medium text-background disabled:opacity-40"
          title="Listo (Enter). Queda como capa: la podés volver a tocar desde Capas."
        >
          <Check className="h-3 w-3" aria-hidden />
          Listo
        </button>
        <button
          type="button"
          disabled={!objeto}
          onClick={props.onCancelar}
          className="flex items-center gap-1 rounded-md bg-black/40 px-2 py-1 text-[11px] text-muted-foreground disabled:opacity-40"
          title="Borrar esta capa"
        >
          <X className="h-3 w-3" aria-hidden />
        </button>
      </div>
    </div>
  );
}
