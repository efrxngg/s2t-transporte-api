export type TipoLocalidad = "CIUDAD" | "FRONTERA";

export type Lugar = { ciudad: string; provincia: string; pais: string };

/** Texto con que la localidad se muestra en solicitudes y cotizaciones: «Manta, Ecuador». */
export function nombreLocalidad(l: Lugar) {
  return `${l.ciudad}, ${l.pais}`;
}

/** Entre ciudades de países distintos el servicio es internacional. */
export function servicioEntre(origen: Lugar, destino: Lugar): "NACIONAL" | "INTERNACIONAL" {
  return origen.pais.trim().toLowerCase() === destino.pais.trim().toLowerCase() ? "NACIONAL" : "INTERNACIONAL";
}
