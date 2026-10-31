const ZONA = "America/Guayaquil";

/** Fecha de hoy en Ecuador como AAAA-MM-DD. */
export function hoy(ahoraMs = Date.now()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONA }).format(new Date(ahoraMs));
}

export function ahora(): string {
  return new Date().toISOString();
}

export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function diasEntre(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);
}

export function maxFecha(a: string, b: string): string {
  return a > b ? a : b;
}

export function anio(fecha: string): string {
  return fecha.slice(0, 4);
}
