/**
 * Facturas (PLAN_ENERO_2027.md §3.5): la tanda diaria propone una factura por venta despachada;
 * Julián revisa, corrige y aprueba. Al aprobar, el servicio del VPS emite en ARCA, guarda el PDF y lo envía.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { AppMain } from '@/components/layout/AppMain';
import { Button } from '@/components/ui/button';
import { Toaster } from '@/components/ui/toaster';
import { useToast } from '@/components/ui/use-toast';
import { Estado, Panel, Segmentado, formatArs } from '@/components/economia/controlGastosUi';
import { useAuth } from '@/lib/hooks/useAuth';
import { cn } from '@/lib/utils/cn';
import {
  aprobarFacturas,
  descartarFactura,
  fetchComprobantesFactura,
  fetchFacturas,
  guardarReceptor,
  marcarCuenta,
  urlArchivoFactura,
  volverAProponer,
  type ComprobanteFactura,
  type DatosReceptor,
  type Factura,
} from '@/lib/supabase/services/facturas.service';

const ALLOWED_EMAIL = 'julian.475@hotmail.com';

type Pestana = 'aprobar' | 'datos' | 'emitidas' | 'no' | 'error';

const PESTANAS: Array<{ valor: Pestana; label: string; estados: Factura['estado'][] }> = [
  { valor: 'aprobar', label: 'Por aprobar', estados: ['propuesta'] },
  { valor: 'datos', label: 'Esperando datos', estados: ['esperando_datos'] },
  { valor: 'emitidas', label: 'Emitidas', estados: ['aprobada', 'emitiendo', 'emitida'] },
  { valor: 'no', label: 'No se facturan', estados: ['descartada'] },
  { valor: 'error', label: 'Con error', estados: ['error', 'incierta'] },
];

const CONDICIONES = [
  { id: 5, label: 'Consumidor final' },
  { id: 1, label: 'Responsable Inscripto' },
  { id: 6, label: 'Monotributo' },
  { id: 4, label: 'Exento' },
];

const DOC_LABEL: Record<number, string> = { 80: 'CUIT', 86: 'CUIL', 96: 'DNI' };
const fechaCorta = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' }) : '—');
const letra = (t: number) => (t === 1 ? 'A' : t === 6 ? 'B' : t === 3 ? 'NC A' : t === 8 ? 'NC B' : String(t));

function CuentaEstado({ f }: { f: Factura }) {
  const tono = f.cuentaDestino === 'alcohn' || f.cuentaDestino === 'web' ? 'ok' : f.cuentaDestino === 'hermana' ? 'neutro' : 'aviso';
  const etiqueta: Record<Factura['cuentaDestino'], string> = {
    alcohn: 'Pagó a Alcohn',
    web: 'Pagó por link (web)',
    hermana: 'Pagó a Catalina',
    mixta: 'Pago mixto',
    sin_confirmar: 'Cuenta sin confirmar',
  };
  return (
    <div className="min-w-0">
      <Estado tono={tono}>{etiqueta[f.cuentaDestino]}</Estado>
      {f.cuentaDetalle ? <p className="mt-0.5 truncate text-xs text-muted-foreground">{f.cuentaDetalle}</p> : null}
    </div>
  );
}

function EditorReceptor({ f, onGuardar, onCancelar }: { f: Factura; onGuardar: (d: DatosReceptor) => Promise<void>; onCancelar: () => void }) {
  const [docTipo, setDocTipo] = useState<80 | 86 | 96>((f.receptorDocTipo as 80 | 86 | 96) ?? 96);
  const [docNumero, setDocNumero] = useState(f.receptorDocNumero ?? '');
  const [nombre, setNombre] = useState(f.receptorNombre ?? f.clienteNombre);
  const [condicion, setCondicion] = useState(f.receptorCondicionIvaId ?? 5);
  const [domicilio, setDomicilio] = useState(f.receptorDomicilio ?? '');
  const [guardando, setGuardando] = useState(false);
  const limpio = docNumero.replace(/\D/g, '');
  const valido = (docTipo === 96 ? limpio.length >= 7 && limpio.length <= 8 : limpio.length === 11) && nombre.trim().length > 1;
  const input = 'h-9 rounded-lg bg-white/[0.05] px-3 text-sm outline-none focus:ring-1 focus:ring-white/20';
  return (
    <div className="mt-3 grid gap-2 rounded-2xl bg-white/[0.03] p-3 max-md:grid-cols-1 md:grid-cols-12">
      <select className={`${input} md:col-span-2`} value={docTipo} onChange={(e) => setDocTipo(Number(e.target.value) as 80 | 96)} aria-label="Tipo de documento">
        <option value={96}>DNI</option>
        <option value={80}>CUIT</option>
      </select>
      <input className={`${input} md:col-span-3`} placeholder="Número" value={docNumero} onChange={(e) => setDocNumero(e.target.value)} aria-label="Número de documento" />
      <input className={`${input} md:col-span-4`} placeholder="Nombre o razón social" value={nombre} onChange={(e) => setNombre(e.target.value)} aria-label="Nombre" />
      <select
        className={`${input} md:col-span-3`}
        value={docTipo === 96 ? 5 : condicion}
        disabled={docTipo === 96}
        onChange={(e) => setCondicion(Number(e.target.value))}
        aria-label="Condición de IVA"
      >
        {CONDICIONES.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>
      <input className={`${input} md:col-span-9`} placeholder="Domicilio (opcional)" value={domicilio} onChange={(e) => setDomicilio(e.target.value)} aria-label="Domicilio" />
      <div className="flex items-center justify-end gap-2 md:col-span-3">
        <Button type="button" variant="ghost" className="h-9 rounded-full px-3" onClick={onCancelar}>
          Cancelar
        </Button>
        <Button
          type="button"
          className="h-9 rounded-full px-4"
          disabled={!valido || guardando}
          onClick={async () => {
            setGuardando(true);
            try {
              await onGuardar({ docTipo, docNumero: limpio, nombre: nombre.trim(), condicionIvaId: docTipo === 96 ? 5 : condicion, domicilio: domicilio.trim() || null });
            } finally {
              setGuardando(false);
            }
          }}
        >
          Guardar
        </Button>
      </div>
      <p className="text-xs text-muted-foreground md:col-span-12">
        Con CUIT, antes de emitir se consulta en ARCA: el nombre y la condición de IVA salen de ahí (Responsable Inscripto → Factura A; el resto, B). Queda guardado en el cliente para las próximas compras.
      </p>
    </div>
  );
}

function Comprobantes({ facturaId }: { facturaId: string }) {
  const [lista, setLista] = useState<Array<ComprobanteFactura & { url: string | null }> | null>(null);
  useEffect(() => {
    let cancel = false;
    fetchComprobantesFactura(facturaId)
      .then(async (cs) => {
        const conUrl = await Promise.all(cs.map(async (c) => ({ ...c, url: c.archivoPath ? await urlArchivoFactura(c.archivoPath).catch(() => null) : null })));
        if (!cancel) setLista(conUrl);
      })
      .catch(() => !cancel && setLista([]));
    return () => {
      cancel = true;
    };
  }, [facturaId]);
  if (!lista) return <p className="mt-3 text-xs text-muted-foreground">Cargando comprobantes…</p>;
  if (!lista.length) return <p className="mt-3 text-xs text-muted-foreground">No se encontraron comprobantes en el chat ni en la web.</p>;
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {lista.map((c) => (
        <a key={c.id} href={c.url ?? undefined} target="_blank" rel="noreferrer" className="block rounded-2xl bg-white/[0.03] p-2 hover:bg-white/[0.06]">
          {c.url && !c.archivoPath?.endsWith('.pdf') ? (
            <img src={c.url} alt="Comprobante" className="h-40 w-full rounded-xl object-contain" />
          ) : (
            <div className="flex h-40 items-center justify-center rounded-xl bg-white/[0.04] text-xs text-muted-foreground">PDF · abrir</div>
          )}
          <p className="mt-2 truncate text-xs">{c.titularDestino ?? 'Titular ilegible'}</p>
          <p className="text-xs text-muted-foreground">
            {c.monto != null ? formatArs(c.monto) : '—'} · {c.fechaPago ?? fechaCorta(c.recibidoAt)} · {c.fuente === 'web' ? 'web' : 'WhatsApp'}
          </p>
        </a>
      ))}
    </div>
  );
}

export default function FacturasPage() {
  const { user, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const isAllowed = user?.email?.toLowerCase() === ALLOWED_EMAIL;
  const [facturas, setFacturas] = useState<Factura[] | null | undefined>(undefined);
  const [pestana, setPestana] = useState<Pestana>('aprobar');
  const [abierta, setAbierta] = useState<string | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setFacturas(await fetchFacturas());
    } catch (e) {
      toast({ title: 'No se pudieron cargar las facturas', description: e instanceof Error ? e.message : String(e), variant: 'destructive' });
      setFacturas([]);
    }
  }, [toast]);

  useEffect(() => {
    if (isAllowed) void cargar();
  }, [isAllowed, cargar]);

  const porPestana = useMemo(() => {
    const out: Record<Pestana, Factura[]> = { aprobar: [], datos: [], emitidas: [], no: [], error: [] };
    for (const f of facturas ?? []) {
      const p = PESTANAS.find((x) => x.estados.includes(f.estado));
      if (p) out[p.valor].push(f);
    }
    return out;
  }, [facturas]);

  const accion = async (fn: () => Promise<void>, ok: string) => {
    setOcupado(true);
    try {
      await fn();
      toast({ title: ok });
      await cargar();
    } catch (e) {
      toast({ title: 'No se pudo', description: e instanceof Error ? e.message : String(e), variant: 'destructive' });
    } finally {
      setOcupado(false);
    }
  };

  if (authLoading) return null;
  if (!isAllowed) return <Navigate to="/" replace />;

  const lista = porPestana[pestana];
  const listasParaAprobar = porPestana.aprobar.filter((f) =>
      (f.cuentaDestino === 'alcohn' || f.cuentaDestino === 'web') &&
      // CUIT dudoso o sin condición de IVA confirmada por ARCA: se aprueba de a una, después de mirarla.
      !/no informa la condición|no se pudo verificar|revisar:/i.test(f.notas ?? ''),
  );

  return (
    <AppMain className="flex min-h-screen flex-col">
      <div className="w-full max-w-[1600px] flex-1 space-y-4 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Facturas</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Cada noche se arma la tanda con las ventas despachadas. Nada se emite hasta que lo aprobás.
            </p>
          </div>
          <Segmentado<Pestana>
            valor={pestana}
            onChange={(v) => {
              setPestana(v);
              setAbierta(null);
              setEditando(null);
            }}
            opciones={PESTANAS.map((p) => ({ valor: p.valor, label: `${p.label} ${porPestana[p.valor].length || ''}`.trim() }))}
          />
        </header>

        {facturas === null ? (
          <Panel>
            <Estado tono="aviso">Falta crear las tablas de facturación en la base (migración pendiente).</Estado>
          </Panel>
        ) : facturas === undefined ? (
          <Panel>
            <p className="text-sm text-muted-foreground">Cargando…</p>
          </Panel>
        ) : (
          <>
            {pestana === 'aprobar' && listasParaAprobar.length > 0 ? (
              <Panel className="flex flex-wrap items-center justify-between gap-3 bg-emerald-500/[0.05]">
                <p className="text-sm">
                  {listasParaAprobar.length} listas: pagaron a la cuenta de Alcohn y tienen sus datos. Total{' '}
                  {formatArs(listasParaAprobar.reduce((s, f) => s + f.importeTotal, 0))}.
                </p>
                <Button
                  type="button"
                  className="h-9 rounded-full px-5"
                  disabled={ocupado}
                  onClick={() => void accion(() => aprobarFacturas(listasParaAprobar.map((f) => f.id), user?.id ?? null), 'Aprobadas: se emiten en ARCA')}
                >
                  Aprobar las {listasParaAprobar.length} listas
                </Button>
              </Panel>
            ) : null}

            {lista.length === 0 ? (
              <Panel>
                <p className="text-sm text-muted-foreground">Nada acá por ahora.</p>
              </Panel>
            ) : (
              <div className="space-y-2">
                {lista.map((f) => (
                  <Panel key={f.id} className="p-4 sm:p-5">
                    <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                      <div className="w-56 min-w-0 max-md:w-full">
                        <p className="truncate font-medium">{f.clienteNombre}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          Venta {fechaCorta(f.ventaCreatedAt)} ·{' '}
                          {f.receptorDocNumero ? `${DOC_LABEL[f.receptorDocTipo ?? 96] ?? 'Doc'} ${f.receptorDocNumero}` : 'sin CUIT/DNI'}
                        </p>
                      </div>
                      <div className="w-44 max-md:w-full">
                        <p className="font-medium tabular-nums">
                          Factura {letra(f.tipoComprobante)} · {formatArs(f.importeTotal)}
                        </p>
                        <p className="text-xs text-muted-foreground tabular-nums">IVA {formatArs(f.importeIva)}</p>
                      </div>
                      <div className="min-w-[220px] flex-1 max-md:basis-full">
                        {f.estado === 'emitida' ? (
                          <Estado tono="ok">
                            N° {String(f.puntoVenta).padStart(5, '0')}-{String(f.numero).padStart(8, '0')} · CAE {f.cae}
                            {f.enviadaAt ? ' · enviada' : ''}
                          </Estado>
                        ) : f.estado === 'aprobada' || f.estado === 'emitiendo' ? (
                          <Estado tono="aviso">Emitiendo en ARCA…</Estado>
                        ) : f.estado === 'descartada' ? (
                          <Estado tono="neutro">{f.descartadaMotivo ?? 'No se factura'}</Estado>
                        ) : f.estado === 'error' || f.estado === 'incierta' ? (
                          <Estado tono="mal">{f.errorMensaje ?? 'Error'}</Estado>
                        ) : (
                          <CuentaEstado f={f} />
                        )}
                        {f.notas && ['propuesta', 'esperando_datos', 'aprobada'].includes(f.estado) ? (
                          <p className={`mt-0.5 truncate text-xs ${/verificado|tomado del chat$/i.test(f.notas) && !/revisar:/i.test(f.notas) ? 'text-muted-foreground' : 'text-amber-300'}`} title={f.notas}>
                            {f.notas}
                          </p>
                        ) : null}
                      </div>
                      <div className="ml-auto flex flex-wrap items-center gap-2 max-md:ml-0 max-md:[&>button]:h-10">
                        <Button type="button" variant="ghost" className="h-8 rounded-full px-3 text-xs" onClick={() => setAbierta(abierta === f.id ? null : f.id)}>
                          {abierta === f.id ? 'Ocultar' : 'Detalle y comprobantes'}
                        </Button>
                        {f.estado === 'emitida' && f.pdfPath ? (
                          <Button
                            type="button"
                            variant="ghost"
                            className="h-8 rounded-full px-3 text-xs"
                            onClick={async () => window.open(await urlArchivoFactura(f.pdfPath!), '_blank')}
                          >
                            PDF
                          </Button>
                        ) : null}
                        {['propuesta', 'esperando_datos'].includes(f.estado) ? (
                          <Button type="button" variant="ghost" className="h-8 rounded-full px-3 text-xs" onClick={() => setEditando(editando === f.id ? null : f.id)}>
                            {f.estado === 'esperando_datos' ? 'Cargar CUIT/DNI' : 'Editar datos'}
                          </Button>
                        ) : null}
                        {f.estado === 'propuesta' && (f.cuentaDestino === 'sin_confirmar' || f.cuentaDestino === 'mixta') ? (
                          <>
                            <Button
                              type="button"
                              variant="ghost"
                              className="h-8 rounded-full px-3 text-xs"
                              disabled={ocupado}
                              onClick={() => void accion(() => marcarCuenta(f.id, 'alcohn', 'Confirmado por Julián: pagó a Alcohn'), 'Marcada como cuenta de Alcohn')}
                            >
                              Es de Alcohn
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              className="h-8 rounded-full px-3 text-xs"
                              disabled={ocupado}
                              onClick={() => void accion(() => descartarFactura(f.id, 'Pagó a la cuenta de Catalina Moreno (confirmado por Julián)'), 'No se factura')}
                            >
                              Es de Catalina
                            </Button>
                          </>
                        ) : null}
                        {f.estado === 'propuesta' ? (
                          <>
                            <Button
                              type="button"
                              variant="ghost"
                              className="h-8 rounded-full px-3 text-xs"
                              disabled={ocupado}
                              onClick={() => {
                                const motivo = window.prompt('¿Por qué no se factura? (ej.: pagó en efectivo, ya se facturó por fuera)');
                                if (motivo && motivo.trim()) void accion(() => descartarFactura(f.id, motivo.trim()), 'Marcada como no se factura');
                              }}
                            >
                              No facturar
                            </Button>
                            <Button
                              type="button"
                              className={cn('h-8 rounded-full px-4 text-xs')}
                              disabled={ocupado || f.cuentaDestino === 'sin_confirmar' || f.cuentaDestino === 'mixta'}
                              title={f.cuentaDestino === 'sin_confirmar' || f.cuentaDestino === 'mixta' ? 'Primero confirmá a qué cuenta pagó' : undefined}
                              onClick={() => void accion(() => aprobarFacturas([f.id], user?.id ?? null), 'Aprobada: se emite en ARCA')}
                            >
                              Aprobar
                            </Button>
                          </>
                        ) : null}
                        {f.estado === 'descartada' ? (
                          <Button
                            type="button"
                            variant="ghost"
                            className="h-8 rounded-full px-3 text-xs"
                            disabled={ocupado}
                            onClick={() => void accion(() => volverAProponer(f.id, !!f.receptorDocNumero), 'Volvió a «Por aprobar»')}
                          >
                            Sí se factura
                          </Button>
                        ) : null}
                        {f.estado === 'error' ? (
                          <Button
                            type="button"
                            className="h-8 rounded-full px-4 text-xs"
                            disabled={ocupado}
                            onClick={() => void accion(() => aprobarFacturas([f.id], user?.id ?? null), 'Se reintenta la emisión')}
                          >
                            Reintentar
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    {editando === f.id ? (
                      <EditorReceptor
                        f={f}
                        onCancelar={() => setEditando(null)}
                        onGuardar={async (d) => {
                          await accion(() => guardarReceptor(f, d), 'Datos guardados');
                          setEditando(null);
                        }}
                      />
                    ) : null}

                    {abierta === f.id ? (
                      <div className="mt-3 border-t border-white/[0.06] pt-3">
                        <table className="w-full text-sm">
                          <tbody>
                            {f.items.map((it, i) => (
                              <tr key={i} className="border-t border-white/[0.04] first:border-0">
                                <td className="py-1">{it.descripcion}</td>
                                <td className="py-1 text-right tabular-nums">{formatArs(it.totalConIva)}</td>
                              </tr>
                            ))}
                            <tr className="border-t border-white/[0.1] text-xs text-muted-foreground">
                              <td className="py-1">Neto {formatArs(f.importeNeto)} + IVA {formatArs(f.importeIva)}</td>
                              <td className="py-1 text-right font-medium text-foreground tabular-nums">{formatArs(f.importeTotal)}</td>
                            </tr>
                          </tbody>
                        </table>
                        {f.receptorNombre ? (
                          <p className="mt-2 text-xs text-muted-foreground">
                            A nombre de {f.receptorNombre}
                            {f.receptorDomicilio ? ` · ${f.receptorDomicilio}` : ''}
                          </p>
                        ) : null}
                        <Comprobantes facturaId={f.id} />
                      </div>
                    ) : null}
                  </Panel>
                ))}
              </div>
            )}
          </>
        )}
      </div>
      <Toaster />
    </AppMain>
  );
}
