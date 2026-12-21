import type { ParametrosFiscales, TramoGanancias } from './parametrosFiscales';

/** Impuesto de la escala del art. 94 para una ganancia neta imponible anual. */
export function impuestoEscala(gananciaNetaImponible: number, tramos: TramoGanancias[]): number {
  if (!(gananciaNetaImponible > 0) || tramos.length === 0) return 0;
  let tramo = tramos[0];
  for (const t of tramos) {
    if (gananciaNetaImponible > t.desde) tramo = t;
    else break;
  }
  return tramo.fijo + (gananciaNetaImponible - tramo.desde) * tramo.pct;
}

export type ProyeccionGanancias = {
  /** Resultado antes de Ganancias proyectado al año (como lo muestra Economía). */
  resultadoAnual: number;
  /** Sueldo del dueño del año que se suma de vuelta (no es deducible: es su CUIT). */
  sueldoDuenoAnual: number;
  gananciaNetaAnual: number;
  deducciones: number;
  gananciaImponible: number;
  impuestoAnual: number;
  /** Cuánto apartar por mes. */
  impuestoMensual: number;
  /** Tasa efectiva sobre la ganancia neta (0–1). */
  tasaEfectiva: number;
};

/**
 * Proyección aproximada de Ganancias (persona humana, CUIT del dueño).
 * `resultadoMensualPromedio` = resultado antes de Ganancias de Economía (con el sueldo del dueño restado como gasto).
 * `sueldoDuenoMensual` incluye su parte de aguinaldo.
 */
export function proyectarGanancias(
  resultadoMensualPromedio: number,
  sueldoDuenoMensual: number,
  p: ParametrosFiscales,
): ProyeccionGanancias {
  const resultadoAnual = resultadoMensualPromedio * 12;
  const sueldoDuenoAnual = Math.max(0, sueldoDuenoMensual) * 12;
  const gananciaNetaAnual = resultadoAnual + sueldoDuenoAnual;
  const deducciones =
    p.ganancias.gananciaNoImponible + p.ganancias.deduccionEspecial + p.ganancias.otrasDeducciones;
  const gananciaImponible = Math.max(0, gananciaNetaAnual - deducciones);
  const impuestoAnual = impuestoEscala(gananciaImponible, p.ganancias.tramos);
  return {
    resultadoAnual,
    sueldoDuenoAnual,
    gananciaNetaAnual,
    deducciones,
    gananciaImponible,
    impuestoAnual,
    impuestoMensual: impuestoAnual / 12,
    tasaEfectiva: gananciaNetaAnual > 0 ? impuestoAnual / gananciaNetaAnual : 0,
  };
}
