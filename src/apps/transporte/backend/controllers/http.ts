import type { Context, ErrorHandler, MiddlewareHandler } from "hono";
import type { Actor } from "../../../../Contexts/Shared/domain/Actor";
import { DomainError } from "../../../../Contexts/Shared/domain/errors";
import { ErrorDeEntrada } from "./contrato";

export type Env = { Variables: { actor: Actor } };

export function error(
  c: Context,
  status: 400 | 401 | 403 | 404 | 409 | 422 | 429 | 500,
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
 * El actor sale del token de acceso de OAuth 2.0 (`Authorization: Bearer`): lo firma esta misma
 * API en /oauth/token y lleva el usuario y el rol con que entró.
 */
export function actorDesdeToken(leer: (token: string) => Promise<Actor | null>): MiddlewareHandler<Env> {
  return async (c, next) => {
    const encabezado = c.req.header("Authorization") ?? "";
    const token = /^Bearer\s+(\S+)$/i.exec(encabezado)?.[1];
    if (!token) {
      c.header("WWW-Authenticate", 'Bearer realm="s2t-transporte"');
      return error(c, 401, "SIN_TOKEN", "Falta el token de acceso (Authorization: Bearer)");
    }
    const actor = await leer(token);
    if (!actor) {
      c.header("WWW-Authenticate", 'Bearer realm="s2t-transporte", error="invalid_token"');
      return error(c, 401, "TOKEN_INVALIDO", "El token de acceso no es válido o venció");
    }
    c.set("actor", actor);
    await next();
  };
}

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
