import { Decimal, dec, usd } from "../../../Shared/domain/Dinero";

export type LineaCotizacion = { descripcion: string; cantidad: string; valorUnitario: string };

export type EntradaCalculo = {
  valorPropuesto: string | null;
  valorAjustado: string | null;
  lineas: LineaCotizacion[];
  ivaPorcentaje: string | null;
};

export type ResultadoCalculo = {
  flete: string | null;
  lineas: (LineaCotizacion & { total: string })[];
  subtotal: string | null;
  ivaPorcentaje: string | null;
  iva: string | null;
  total: string | null;
};

/**
 * Flete (ajustado si existe, si no el propuesto por la tarifa) más los recargos manuales;
 * el IVA sale del parámetro por tipo de servicio. Sin flete o sin IVA definido no hay total.
 */
export function calcularCotizacion(entrada: EntradaCalculo): ResultadoCalculo {
  const lineas = entrada.lineas.map((l) => ({
    descripcion: l.descripcion,
    cantidad: dec(l.cantidad).toString(),
    valorUnitario: usd(dec(l.valorUnitario)),
    total: usd(dec(l.cantidad).times(dec(l.valorUnitario))),
  }));
  const fleteTexto = entrada.valorAjustado ?? entrada.valorPropuesto;
  if (fleteTexto == null) {
    return { flete: null, lineas, subtotal: null, ivaPorcentaje: entrada.ivaPorcentaje, iva: null, total: null };
  }
  const flete = dec(fleteTexto);
  const subtotal = lineas.reduce((acc, l) => acc.plus(dec(l.total)), new Decimal(flete));
  if (entrada.ivaPorcentaje == null) {
    return { flete: usd(flete), lineas, subtotal: usd(subtotal), ivaPorcentaje: null, iva: null, total: null };
  }
  const iva = subtotal.times(dec(entrada.ivaPorcentaje)).dividedBy(100);
  const subtotalRedondeado = dec(usd(subtotal));
  const ivaRedondeado = dec(usd(iva));
  return {
    flete: usd(flete),
    lineas,
    subtotal: usd(subtotalRedondeado),
    ivaPorcentaje: entrada.ivaPorcentaje,
    iva: usd(ivaRedondeado),
    total: usd(subtotalRedondeado.plus(ivaRedondeado)),
  };
}
