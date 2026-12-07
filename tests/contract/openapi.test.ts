import { describe, expect, test } from "bun:test";
import Ajv from "ajv";
import addFormats from "ajv-formats";
import { parse } from "yaml";
import { openApiYaml } from "../../scripts/openapi";
import { solicitudBase } from "../helpers";

const archivo = await Bun.file("contract/openapi.yaml").text();
const contrato = parse(archivo);
const ajv = new Ajv({ strict: false, allErrors: true });
addFormats(ajv);

const cuerpo = (ruta: string, metodo: string) =>
  contrato.paths[ruta][metodo].requestBody.content["application/json"].schema;

describe("Contrato OpenAPI", () => {
  test("contract/openapi.yaml está al día con las rutas y esquemas Valibot (bun run contract)", () => {
    expect(archivo).toBe(openApiYaml());
  });

  test("todos los esquemas de entrada compilan con ajv", () => {
    for (const [ruta, metodos] of Object.entries<
      Record<string, { requestBody?: { content: Record<string, { schema: object }> } }>
    >(contrato.paths)) {
      for (const [metodo, op] of Object.entries(metodos)) {
        const schema = op.requestBody?.content["application/json"]?.schema;
        if (schema) expect(() => ajv.compile(schema), `${metodo} ${ruta}`).not.toThrow();
      }
    }
  });

  test("las operaciones protegidas piden el token Bearer y las de /oauth son públicas", () => {
    expect(contrato.paths["/tablero"].get.security).toEqual([{ bearerAuth: [] }]);
    expect(contrato.components.securitySchemes.bearerAuth).toMatchObject({ type: "http", scheme: "bearer" });
    expect(contrato.paths["/oauth/token"].post.security).toBeUndefined();
    expect(contrato.paths["/oauth/revoke"].post.security).toBeUndefined();
  });

  test("una solicitud completa cumple el contrato y una sin tonelaje no", () => {
    const validar = ajv.compile(cuerpo("/expedientes", "post"));
    expect(validar(solicitudBase("2026-11-15"))).toBe(true);
    const { pesoKg: _, ...sinPeso } = solicitudBase("2026-11-15");
    expect(validar(sinPeso)).toBe(false);
  });

  test("la tarifa exige valor decimal y vigencia en fecha ISO", () => {
    const validar = ajv.compile(cuerpo("/tarifas", "put"));
    expect(validar({ rutaId: 1, tipoVehiculoId: 1, valor: "1830.00", vigenciaDesde: "2026-01-01" })).toBe(true);
    expect(validar({ rutaId: 1, tipoVehiculoId: 1, valor: "1.830,00", vigenciaDesde: "01/01/2026" })).toBe(false);
  });
});
