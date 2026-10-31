// Licencias profesionales de la ANT, de menor a mayor. E1 habilita carga peligrosa.
export const CATEGORIAS_LICENCIA = ["C1", "C", "D1", "D", "E", "E1"] as const;

export function rangoLicencia(categoria: string | null | undefined): number {
  if (!categoria) return -1;
  return CATEGORIAS_LICENCIA.indexOf(categoria.trim().toUpperCase() as (typeof CATEGORIAS_LICENCIA)[number]);
}

export type EstadoDocumento = "VIGENTE" | "POR_VENCER" | "VENCIDO" | "FALTANTE" | "SIN_FECHA";

export type TipoDocumentoRegla = {
  id: number;
  obligatorio: boolean;
  soloInternacional: boolean;
  conVencimiento: boolean;
  diasAlerta: number;
};

/** Estado de un documento frente a una fecha de referencia y la ventana de alerta de su tipo. */
export function estadoDocumento(
  tipo: TipoDocumentoRegla,
  doc: { vence: string | null } | undefined,
  referencia: string,
  hoy: string,
): EstadoDocumento {
  if (!doc) return "FALTANTE";
  if (!tipo.conVencimiento) return "VIGENTE";
  if (!doc.vence) return "SIN_FECHA";
  if (doc.vence < referencia) return "VENCIDO";
  const limiteAlerta = new Date(`${hoy}T00:00:00Z`);
  limiteAlerta.setUTCDate(limiteAlerta.getUTCDate() + tipo.diasAlerta);
  if (doc.vence <= limiteAlerta.toISOString().slice(0, 10)) return "POR_VENCER";
  return "VIGENTE";
}

export type ResumenDocumentos = "VIGENTES" | "POR_REVISAR" | "VENCIDOS";

export function resumirDocumentos(estados: EstadoDocumento[]): ResumenDocumentos {
  if (estados.includes("VENCIDO")) return "VENCIDOS";
  if (estados.some((e) => e !== "VIGENTE")) return "POR_REVISAR";
  return "VIGENTES";
}
