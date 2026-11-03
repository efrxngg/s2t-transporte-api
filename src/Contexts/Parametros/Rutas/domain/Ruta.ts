/** Lo que decide si una ruta se ofrece para cotizar. */
type UsoDeRuta = {
  activo: boolean;
  vigenciaDesde: string | null;
  vigenciaHasta: string | null;
  expedienteId: number | null;
};

/** Sin fechas no vence; las fechas son AAAA-MM-DD y se comparan como texto. */
export const vigenteEn = (r: Pick<UsoDeRuta, "vigenciaDesde" | "vigenciaHasta">, fecha: string) =>
  (!r.vigenciaDesde || r.vigenciaDesde <= fecha) && (!r.vigenciaHasta || r.vigenciaHasta >= fecha);

export const vencida = (r: Pick<UsoDeRuta, "vigenciaHasta">, fecha: string) =>
  !!r.vigenciaHasta && r.vigenciaHasta < fecha;

/** Una ruta se cotiza si está activa, vigente y no es el recorrido de un solo uso de otro expediente. */
export const seCotiza = (r: UsoDeRuta, fecha: string, expedienteId?: number) =>
  r.activo && vigenteEn(r, fecha) && (r.expedienteId == null || r.expedienteId === expedienteId);

type RutaDelPar = { id: number; origen: string; destino: string; frontera: string | null; tramos: string[] };

const paradasDe = (r: RutaDelPar) => r.tramos.slice(1, -1).join(" · ");

/**
 * Nombres de las rutas que unen el mismo origen y destino. Si es una sola, «Manta → Cali»; si hay
 * varias, cada una dice por dónde va: el paso de frontera («vía Rumichaca»), si eso no basta todas
 * sus paradas, y «(directa)» la que no tiene. Se cuentan también las inactivas, para que el nombre
 * no cambie al desactivar una.
 */
export function nombresDelPar(hermanas: RutaDelPar[]): Map<number, string> {
  const base = (r: RutaDelPar) => `${r.origen} → ${r.destino}`;
  if (hermanas.length <= 1) return new Map(hermanas.map((r) => [r.id, base(r)]));

  const corto = (r: RutaDelPar) => r.frontera || paradasDe(r);
  const repetidos = (lista: string[]) => (valor: string) => lista.filter((x) => x === valor).length > 1;
  const cortoRepetido = repetidos(hermanas.map(corto));
  const vias = hermanas.map((r) => (cortoRepetido(corto(r)) ? paradasDe(r) : corto(r)));
  const nombres = hermanas.map((r, i) => (vias[i] ? `${base(r)} vía ${vias[i]}` : `${base(r)} (directa)`));

  // Mismas paradas (cambia la operación o la distancia): se numeran en orden de creación.
  const nombreRepetido = repetidos(nombres);
  const cuenta = new Map<string, number>();
  return new Map(
    hermanas.map((r, i) => {
      const nombre = nombres[i] as string;
      if (!nombreRepetido(nombre)) return [r.id, nombre];
      const n = (cuenta.get(nombre) ?? 0) + 1;
      cuenta.set(nombre, n);
      return [r.id, `${nombre} (${n})`];
    }),
  );
}
