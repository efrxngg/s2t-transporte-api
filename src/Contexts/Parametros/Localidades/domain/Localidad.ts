export type TipoLocalidad = "CIUDAD" | "FRONTERA";

export type Lugar = { ciudad: string; provincia: string; pais: string };

/** Texto con que la localidad se muestra en solicitudes y cotizaciones: «Manta, Ecuador». */
export function nombreLocalidad(l: Lugar) {
  return `${l.ciudad}, ${l.pais}`;
}

const sinTildes = (x: string) =>
  x
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .toLowerCase();

/** Entre ciudades de países distintos el servicio es internacional. */
export function servicioEntre(origen: Pick<Lugar, "pais">, destino: Pick<Lugar, "pais">): "NACIONAL" | "INTERNACIONAL" {
  return sinTildes(origen.pais) === sinTildes(destino.pais) ? "NACIONAL" : "INTERNACIONAL";
}

/**
 * País de una ciudad que no está en el catálogo, escrita como «Guaranda, Ecuador» (así llega
 * cuando se elige en el mapa). Solo cuenta si es un país del catálogo; si no, no se sabe.
 */
export function paisDelTexto(texto: string, paises: string[]): string | null {
  const partes = texto.split(",");
  if (partes.length < 2) return null;
  const ultimo = sinTildes(partes.at(-1) ?? "");
  return paises.find((p) => sinTildes(p) === ultimo) ?? null;
}
