import type { Context, ErrorHandler, MiddlewareHandler } from "hono";
import type { Actor } from "../../../../Contexts/Shared/domain/Actor";
import { DomainError } from "../../../../Contexts/Shared/domain/errors";
import { ErrorDeEntrada } from "./contrato";

export type Env = { Variables: { actor: Actor } };

export function error(
  c: Context,
  status: 400 | 401 | 403 | 404 | 409 | 422 | 500,
  codigo: string,
  mensaje: string,
  detalle?: unknown,
) {
  return c.json({ error: { codigo, mensaje, ...(detalle === undefined ? {} : { detalle }) } }, status);
}

export const manejarErrores: ErrorHandler = (err, c) => {
  if (err instanceof ErrorDeEntrada) return error(c, 400, "DATOS_INVALIDOS", err.message, err.campos);
  if (err instanceof DomainError) return error(c, err.status, err.code, err.message, err.detalle);
  console.error(err);
  return error(c, 500, "ERROR_INTERNO", "Ocurrió un error inesperado");
};

/**
 * Seguridad simulada del MVP: el BFF manda el usuario elegido en X-User y el rol con que
 * entró en X-Role. La API no autentica; usa estos datos para auditoría y separación de funciones.
 */
export const actorDesdeCabeceras: MiddlewareHandler<Env> = async (c, next) => {
  const usuario = c.req.header("X-User");
  const rol = c.req.header("X-Role");
  if (!usuario || !/^\d+$/.test(usuario) || !rol) {
    return error(c, 401, "SIN_USUARIO", "Faltan las cabeceras X-User y X-Role");
  }
  c.set("actor", { usuarioId: Number(usuario), rol });
  await next();
};

export function idParam(c: Context, nombre = "id"): number {
  const valor = Number(c.req.param(nombre));
  if (!Number.isInteger(valor) || valor < 1)
    throw new ErrorDeEntrada([{ message: "Identificador inválido", path: [{ key: nombre }] }]);
  return valor;
}

/** Respuesta de descarga con el nombre original del archivo. */
export function descarga(c: Context, archivo: { nombre: string; mime: string; contenido: ArrayBuffer }) {
  return c.body(archivo.contenido, 200, {
    "Content-Type": archivo.mime,
    "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(archivo.nombre)}`,
  });
}

/** Lee un archivo de un formulario multipart. */
export async function archivoDeFormulario(c: Context, campo = "archivo") {
  const form = await c.req.formData().catch(() => null);
  const archivo = form?.get(campo);
  if (!(archivo instanceof File)) {
    throw new ErrorDeEntrada([{ message: "Adjunte un archivo", path: [{ key: campo }] }]);
  }
  return { form, archivo: { nombre: archivo.name, mime: archivo.type, contenido: await archivo.arrayBuffer() } };
}
