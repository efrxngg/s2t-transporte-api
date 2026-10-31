import { ReglaIncumplida } from "./errors";

export type ArchivoSubido = { nombre: string; mime: string; contenido: ArrayBuffer };

const TIPOS = {
  pdf: { mime: "application/pdf", extension: ".pdf" },
  eml: { mime: "message/rfc822", extension: ".eml" },
  jpg: { mime: "image/jpeg", extension: ".jpg" },
  png: { mime: "image/png", extension: ".png" },
} as const;

export type TipoArchivo = keyof typeof TIPOS;

const POR_EXTENSION: Record<string, TipoArchivo> = {
  ".pdf": "pdf",
  ".eml": "eml",
  ".jpg": "jpg",
  ".jpeg": "jpg",
  ".png": "png",
};
const MAX_BYTES = 10 * 1024 * 1024;

/** Valida tipo y tamaño (hasta 10 MB) y devuelve el tipo MIME y la extensión con que se guarda. */
export function validarArchivo(archivo: ArchivoSubido, permitidos: TipoArchivo[]) {
  const nombre = archivo.nombre.trim() || "archivo";
  const extension = nombre.toLowerCase().slice(nombre.lastIndexOf("."));
  const tipo =
    permitidos.find((t) => TIPOS[t].mime === archivo.mime) ?? permitidos.find((t) => t === POR_EXTENSION[extension]);
  if (!tipo) {
    const lista = permitidos.map((t) => (t === "eml" ? ".eml" : t.toUpperCase())).join(", ");
    throw new ReglaIncumplida(`Solo se aceptan archivos ${lista}`, "TIPO_ARCHIVO_INVALIDO");
  }
  if (archivo.contenido.byteLength === 0) throw new ReglaIncumplida("El archivo está vacío", "ARCHIVO_VACIO");
  if (archivo.contenido.byteLength > MAX_BYTES) throw new ReglaIncumplida("El archivo supera 10 MB", "ARCHIVO_GRANDE");
  return { nombre, mime: TIPOS[tipo].mime, extension: TIPOS[tipo].extension, tamano: archivo.contenido.byteLength };
}
