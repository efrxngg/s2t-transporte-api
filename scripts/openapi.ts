import { toJsonSchema } from "@valibot/to-json-schema";
import type { GenericSchema } from "valibot";
import { stringify } from "yaml";
import paquete from "../package.json";
import { crearApp } from "../src/apps/transporte/backend/app";
import type { Contenedor } from "../src/apps/transporte/backend/container";
import { CONTRATO } from "../src/apps/transporte/backend/controllers/contrato";

const esquema = (s: GenericSchema) => {
  const { $schema: _, ...json } = toJsonSchema(s, { errorMode: "ignore" }) as Record<string, unknown>;
  return json;
};

/** Contrato OpenAPI armado desde las rutas registradas y sus esquemas Valibot. */
export function construirOpenApi() {
  // Registrar las rutas no ejecuta los servicios: basta un contenedor vacío.
  crearApp({} as Contenedor);
  const paths: Record<string, Record<string, unknown>> = {};
  for (const op of CONTRATO) {
    const ruta = op.ruta.replace(/:(\w+)/g, "{$1}");
    const parametros: unknown[] = [...op.ruta.matchAll(/:(\w+)/g)].map(([, nombre]) => ({
      name: nombre,
      in: "path",
      required: true,
      schema: { type: "string" },
    }));
    if (!op.publica)
      parametros.push({ $ref: "#/components/parameters/XUser" }, { $ref: "#/components/parameters/XRole" });
    if (op.consulta) {
      const props = (esquema(op.consulta).properties ?? {}) as Record<string, unknown>;
      for (const [name, schema] of Object.entries(props))
        parametros.push({ name, in: "query", required: false, schema });
    }
    const operacion: Record<string, unknown> = {
      tags: [op.tag],
      summary: op.resumen,
      operationId: `${op.metodo}${ruta.replace(/[{}]/g, "").replace(/[^a-zA-Z0-9]+(.)?/g, (_m, c: string) => (c ? c.toUpperCase() : ""))}`,
      parameters: parametros,
      responses: {
        [op.metodo === "post" && op.cuerpo ? "201" : "200"]: op.binaria
          ? {
              description: "Archivo",
              content: { "application/octet-stream": { schema: { type: "string", format: "binary" } } },
            }
          : { description: "OK", content: { "application/json": { schema: {} } } },
        "400": { $ref: "#/components/responses/Error" },
        "401": { $ref: "#/components/responses/Error" },
        "403": { $ref: "#/components/responses/Error" },
        "404": { $ref: "#/components/responses/Error" },
        "422": { $ref: "#/components/responses/Error" },
      },
    };
    if (op.cuerpo) {
      operacion.requestBody = { required: true, content: { "application/json": { schema: esquema(op.cuerpo) } } };
    }
    if (op.multipart) {
      operacion.requestBody = {
        required: true,
        content: {
          "multipart/form-data": {
            schema: {
              type: "object",
              required: Object.keys(op.multipart),
              properties: Object.fromEntries(
                Object.entries(op.multipart).map(([k, t]) => [
                  k,
                  t === "archivo" ? { type: "string", format: "binary" } : { type: "string" },
                ]),
              ),
            },
          },
        },
      };
    }
    paths[ruta] = { ...paths[ruta], [op.metodo]: operacion };
  }

  return {
    openapi: "3.1.0",
    info: {
      title: "s2t-transporte-api",
      version: paquete.version,
      description:
        "Módulos expedientes y parámetros del Módulo de Transporte SCRUM2TRANS. Solo la llama s2t-consola-bff, que envía el usuario y el rol en X-User y X-Role.",
    },
    servers: [{ url: "http://localhost:3002" }],
    paths,
    components: {
      parameters: {
        XUser: { name: "X-User", in: "header", required: true, schema: { type: "string", pattern: "^d+$" } },
        XRole: { name: "X-Role", in: "header", required: true, schema: { type: "string" } },
      },
      schemas: {
        Error: {
          type: "object",
          required: ["error"],
          properties: {
            error: {
              type: "object",
              required: ["codigo", "mensaje"],
              properties: { codigo: { type: "string" }, mensaje: { type: "string" }, detalle: {} },
            },
          },
        },
      },
      responses: {
        Error: {
          description: "Error",
          content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
        },
      },
    },
  };
}

export const openApiYaml = () => stringify(construirOpenApi(), { lineWidth: 0 });
