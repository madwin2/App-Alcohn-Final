import { supabase } from '@/lib/supabase/client';
import {
  DEFAULT_CONTROL_GASTOS_CONFIG,
  completarPagosAutomaticos,
  publicidadArsAUsd,
  type ControlGastosConfig,
  type CotizacionDia,
  type GastoAutoCategoria,
  type GastoMoneda,
  type GastoProveedor,
  type GastoRegistro,
  type PagoUsd,
} from '@/lib/gastos/gastosAuto';
import { normalizeMonthsFromUnknown } from '@/lib/gastos/monthlyEconomiaCosts';
import type { AnuncioPauta, ChatFila, CompraAnuncio, GastosMesInput } from '@/lib/comercial/dashboard';
import { todayArgentinaDateKey } from '@/lib/utils/argentinaDate';

export const COMERCIAL_DASHBOARD_FN = 'comercial-dashboard';

type Parte<T> = ({ ok: true } & T) | { ok: false; error: string };

export type ComercialDashboardRaw = {
  rango: { desde: string; hasta: string; mes: string };
  generadoAt: string;
  chats: Parte<{ filas: ChatFila[]; comprasPorAnuncio?: CompraAnuncio[]; datosDesde: string }>;
  pauta: Parte<{ disponible: boolean; motivo: string | null; moneda: string | null; anuncios: AnuncioPauta[] }>;
  gastos: Parte<GastosMesInput>;
  /** Mes anterior al del período: referencia de costos para la pauta mientras el mes está en curso. */
  gastosAnterior?: Parte<GastosMesInput>;
};

/* eslint-disable @typescript-eslint/no-explicit-any -- filas crudas de la edge */
function mapGastos(g: any, mes: string): GastosMesInput {
  const config: ControlGastosConfig = g.config
    ? {
        objetivoRentabilidad: Number(g.config.objetivo_rentabilidad),
        ivaPct: Number(g.config.iva_pct),
        otrosImpuestosUsdPct: Number(g.config.otros_impuestos_usd_pct),
        fechaInicio: g.config.fecha_inicio,
      }
    : DEFAULT_CONTROL_GASTOS_CONFIG;
  const registros: GastoRegistro[] = (g.registros ?? []).map((r: any) => ({
    id: r.id,
    fecha: r.fecha,
    proveedor: r.proveedor as GastoProveedor,
    categoria: r.categoria as GastoAutoCategoria,
    concepto: r.concepto,
    externalRef: r.external_ref,
    moneda: r.moneda as GastoMoneda,
    monto: Number(r.monto) || 0,
    ivaAplica: !!r.iva_aplica,
  }));
  const pagos: PagoUsd[] = (g.pagos ?? []).map((r: any) => ({
    id: r.id,
    mes: r.mes,
    fecha: r.fecha,
    usd: Number(r.usd) || 0,
    cotizacion: Number(r.cotizacion) || 0,
    nota: r.nota,
  }));
  const cotizaciones: CotizacionDia[] = (g.cotizaciones ?? []).map((r: any) => ({
    fecha: r.fecha,
    blue: Number(r.blue_venta) || 0,
    oficial: r.oficial_venta != null ? Number(r.oficial_venta) : null,
  }));
  const blueHoy = g.ultimaCotizacion ? Number(g.ultimaCotizacion.blue_venta) || null : null;
  const metaArsInformado = registros
    .filter((r) => r.proveedor === 'meta_ads' && r.moneda === 'ARS' && r.fecha.startsWith(mes))
    .reduce((s, r) => s + r.monto, 0);
  // Mismo circuito que Gastos: Meta/Google en pesos → USD al oficial; mes sin pago → pago automático del día 10.
  const registrosUsd = publicidadArsAUsd(registros, cotizaciones, blueHoy);
  const pagosCompletos = completarPagosAutomaticos(registrosUsd, pagos, cotizaciones, todayArgentinaDateKey());
  const bundle = g.bundle ? normalizeMonthsFromUnknown({ [mes]: g.bundle })[mes] ?? null : null;
  return {
    mes,
    config,
    registros: registrosUsd,
    pagos: pagosCompletos,
    blueHoy,
    bundle,
    legacyFixedScalar: Number(g.legacyFixedScalar) || 0,
    cotizaciones,
    metaArsInformado,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export async function fetchComercialDashboardData(params: { desde: string; hasta: string; mes: string }): Promise<ComercialDashboardRaw> {
  const { data, error } = await supabase.functions.invoke(COMERCIAL_DASHBOARD_FN, { body: params });
  if (error) throw error;
  const raw = data as ComercialDashboardRaw;
  if (raw.gastos.ok) {
    raw.gastos = { ok: true, ...mapGastos(raw.gastos, raw.rango.mes) };
  }
  if (raw.gastosAnterior?.ok) {
    const g = raw.gastosAnterior as unknown as { mes: string };
    raw.gastosAnterior = { ok: true, ...mapGastos(raw.gastosAnterior, g.mes) };
  }
  return raw;
}
