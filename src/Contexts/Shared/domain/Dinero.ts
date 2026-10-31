import Decimal from "decimal.js";

export { Decimal };

export function dec(valor: string | number | null | undefined): Decimal {
  return new Decimal(valor ?? 0);
}

/** Monto en USD con dos decimales, redondeo comercial. */
export function usd(valor: Decimal): string {
  return valor.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}

export function esNumeroPositivo(valor: string | null | undefined): boolean {
  if (valor == null || valor === "") return false;
  try {
    return new Decimal(valor).greaterThan(0);
  } catch {
    return false;
  }
}
