import { vValidator } from "@hono/valibot-validator";
import type { MiddlewareHandler } from "hono";
import type { GenericSchema } from "valibot";

export type Metodo = "get" | "post" | "put" | "patch" | "delete";

export type Operacion = {
  metodo: Metodo;
  ruta: string;
  resumen: string;
  tag: string;
  cuerpo?: GenericSchema;
  consulta?: GenericSchema;
  multipart?: Record<string, "archivo" | "texto">;
  publica?: boolean;
  binaria?: boolean;
};

/** Operaciones registradas por las rutas; el generador de OpenAPI las recorre. */
export const CONTRATO: Operacion[] = [];

const pasar: MiddlewareHandler = (_c, next) => next();

/** Registra cada operación en el contrato mientras se declaran las rutas de Hono. */
export function documentador(tag: string) {
  const registrar = (o: Omit<Operacion, "tag">) => {
    if (!CONTRATO.some((x) => x.metodo === o.metodo && x.ruta === o.ruta)) CONTRATO.push({ ...o, tag });
  };
  return {
    op(metodo: Metodo, ruta: string, resumen: string, extra: Partial<Operacion> = {}) {
      registrar({ metodo, ruta, resumen, ...extra });
      return pasar;
    },
    json<S extends GenericSchema>(metodo: Metodo, ruta: string, resumen: string, cuerpo: S) {
      registrar({ metodo, ruta, resumen, cuerpo });
      return vValidator("json", cuerpo, (r) => {
        if (!r.success) throw new ErrorDeEntrada(r.issues);
      });
    },
    query<S extends GenericSchema>(metodo: Metodo, ruta: string, resumen: string, consulta: S) {
      registrar({ metodo, ruta, resumen, consulta });
      return vValidator("query", consulta, (r) => {
        if (!r.success) throw new ErrorDeEntrada(r.issues);
      });
    },
  };
}

export class ErrorDeEntrada extends Error {
  readonly campos: { campo: string; mensaje: string }[];
  constructor(issues: readonly { message: string; path?: readonly { key: unknown }[] }[]) {
    super("Datos inválidos");
    this.campos = issues.map((i) => ({
      campo: (i.path ?? []).map((p) => String(p.key)).join("."),
      mensaje: i.message,
    }));
  }
}
