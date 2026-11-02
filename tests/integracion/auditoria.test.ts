import { beforeAll, describe, expect, test } from "bun:test";
import { hoy, sumarDias } from "../../src/Contexts/Shared/domain/Fecha";
import { expAuditoria, parAuditoria } from "../../src/Contexts/Shared/infrastructure/persistence/schema";
import { crearApiDePrueba, solicitudBase } from "../helpers";

let api: Awaited<ReturnType<typeof crearApiDePrueba>>;

beforeAll(async () => {
  api = await crearApiDePrueba();
});

type Fila = {
  entidad: string;
  accion: string;
  antes: Record<string, unknown> | null;
  despues: Record<string, unknown>;
};

describe("Auditoría por dominio", () => {
  test("un cambio de parámetros va a par_auditoria con el registro antes y después", async () => {
    await api.gerencia.put("/rutas/2", { origenId: 20, destinoId: 6, transitoDias: 2 });
    const filas = await api.db.select().from(parAuditoria);
    const fila = filas.find((f) => f.accion === "ruta.editar") as unknown as Fila;
    expect(fila.entidad).toBe("ruta");
    expect(fila.antes).toMatchObject({ transitoDias: null });
    expect(fila.despues).toMatchObject({ transitoDias: 2 });
    expect(await api.db.select().from(expAuditoria)).toHaveLength(0);
  });

  test("una solicitud va a exp_auditoria", async () => {
    const r = await api.comercial.post("/expedientes", solicitudBase(sumarDias(hoy(), 10)));
    const filas = await api.db.select().from(expAuditoria);
    expect(filas.map((f) => f.accion)).toEqual(["solicitud.crear"]);
    expect(filas[0]?.entidadId).toBe(String(r.json.id));
  });

  test("la consulta junta los dos dominios o filtra uno", async () => {
    const todo = (await api.gerencia.get("/auditoria")).json;
    expect(new Set(todo.map((f: { dominio: string }) => f.dominio))).toEqual(new Set(["PARAMETROS", "EXPEDIENTES"]));
    const soloExp = (await api.gerencia.get("/auditoria?dominio=EXPEDIENTES")).json;
    expect(soloExp.every((f: { dominio: string }) => f.dominio === "EXPEDIENTES")).toBe(true);
    expect(soloExp[0]).toMatchObject({ usuario: "Andrea Comercial", antes: null });
  });

  test("la auditoría de parametrización no muestra usuarios, roles ni permisos", async () => {
    const comercial = (await api.gerencia.get("/accesos/roles")).json.find(
      (r: { codigo: string }) => r.codigo === "COMERCIAL",
    );
    await api.gerencia.put(`/accesos/roles/${comercial.id}`, { ...comercial, descripcion: "Cambio de prueba" });
    const filas = (await api.gerencia.get("/parametros/auditoria")).json;
    expect(filas.some((f: { entidad: string }) => f.entidad === "rol")).toBe(false);
    expect(filas.some((f: { entidad: string }) => f.entidad === "ruta")).toBe(true);
    const deLaRuta = (await api.gerencia.get("/parametros/auditoria?entidad=ruta&entidadId=2")).json;
    expect(deLaRuta).toHaveLength(1);
  });
});

describe("Clases de carga administrables", () => {
  test("se crean con código derivado del nombre y no se repiten", async () => {
    const r = await api.operaciones.post("/clases-carga", { nombre: "Carga sobredimensionada" });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ codigo: "CARGA_SOBREDIMENSIONADA", activo: true, orden: 7 });
    const repetida = await api.operaciones.post("/clases-carga", { nombre: "carga sobredimensionada" });
    expect(repetida.status).toBe(409);
  });

  test("se renombran sin cambiar el código y el cambio queda auditado", async () => {
    const r = await api.operaciones.put("/clases-carga/CARGA_SOBREDIMENSIONADA", { nombre: "Sobredimensionada" });
    expect(r.json).toMatchObject({ codigo: "CARGA_SOBREDIMENSIONADA", nombre: "Sobredimensionada" });
    const filas = (await api.gerencia.get("/parametros/auditoria?entidad=clase_carga")).json;
    expect(filas[0]).toMatchObject({
      accion: "clase_carga.editar",
      antes: { nombre: "Carga sobredimensionada" },
      despues: { nombre: "Sobredimensionada" },
    });
  });

  test("una clase desactivada no se ofrece ni se elige en una solicitud nueva", async () => {
    await api.operaciones.post("/clases-carga/GRANEL/estado", { activo: false, motivo: "No se transporta granel" });
    const activas = (await api.comercial.get("/clases-carga?activas=true")).json;
    expect(activas.map((c: { codigo: string }) => c.codigo)).not.toContain("GRANEL");
    const r = await api.comercial.post("/expedientes", solicitudBase(sumarDias(hoy(), 10), { claseCarga: "GRANEL" }));
    expect(r.json.error.codigo).toBe("CLASE_INACTIVA");
  });
});

describe("Gerencia administra toda la parametrización", () => {
  test("su rol trae param.operacion.editar", async () => {
    const r = await api.gerencia.get("/accesos/contexto");
    expect(r.json.permisos).toContain("param.operacion.editar");
  });
});
