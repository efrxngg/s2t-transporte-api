export type TipoLocalidad = "CIUDAD" | "FRONTERA";

export type Lugar = { ciudad: string; provincia: string; pais: string };

const MAX_ETIQUETAS = 12;
const MAX_LARGO_ETIQUETA = 30;

/**
 * Etiquetas de una localidad tal como se guardan: sin espacios de más, con mayúscula inicial y sin
 * repetir (sin importar tildes ni mayúsculas). Se descartan las vacías.
 */
export function normalizarEtiquetas(etiquetas: string[]) {
  const clave = (x: string) =>
    x
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase();
  const vistas = new Set<string>();
  const resultado: string[] = [];
  for (const cruda of etiquetas) {
    const limpia = cruda.trim().replace(/\s+/g, " ");
    if (!limpia || vistas.has(clave(limpia))) continue;
    if (limpia.length > MAX_LARGO_ETIQUETA) {
      throw new Error(`La etiqueta «${limpia}» supera ${MAX_LARGO_ETIQUETA} caracteres`);
    }
    vistas.add(clave(limpia));
    resultado.push(limpia.charAt(0).toLocaleUpperCase("es") + limpia.slice(1));
  }
  if (resultado.length > MAX_ETIQUETAS) throw new Error(`Una localidad admite hasta ${MAX_ETIQUETAS} etiquetas`);
  return resultado;
}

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
