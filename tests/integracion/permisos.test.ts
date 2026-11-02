import { beforeAll, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { AccesosService } from "../../src/Contexts/Parametros/Accesos/application/AccesosService";
import { Auditoria } from "../../src/Contexts/Shared/application/Auditoria";
import { parAuditoria, permisos } from "../../src/Contexts/Shared/infrastructure/persistence/schema";
import { crearApiDePrueba } from "../helpers";

let api: Awaited<ReturnType<typeof crearApiDePrueba>>;
let comercial: { id: number; permisos: string[]; nombre: string; descripcion: string };

beforeAll(async () => {
  api = await crearApiDePrueba();
  comercial = (await api.gerencia.get("/accesos/roles")).json.find((r: { codigo: string }) => r.codigo === "COMERCIAL");
});

const permisosDeComercial = async (): Promise<string[]> => (await api.comercial.get("/accesos/contexto")).json.permisos;
const guardarComercial = (lista: string[]) =>
  api.gerencia.put(`/accesos/roles/${comercial.id}`, {
    nombre: comercial.nombre,
    descripcion: comercial.descripcion,
    permisos: lista,
  });

describe("Catálogo de permisos administrable", () => {
  test("los permisos sembrados son del sistema y están activos", async () => {
    const catalogo = (await api.gerencia.get("/accesos/permisos")).json;
    expect(catalogo.length).toBe(20);
    expect(catalogo.every((p: { sistema: boolean; activo: boolean }) => p.sistema && p.activo)).toBe(true);
  });

  test("Gerencia agrega un permiso propio con código módulo.acción", async () => {
    const r = await api.gerencia.post("/accesos/permisos", {
      codigo: "Flota.Exportar",
      modulo: "Flota",
      accion: "Exportar",
      descripcion: "Descargar la flota a Excel",
    });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ codigo: "flota.exportar", sistema: false, activo: true, orden: 21 });

    const repetido = await api.gerencia.post("/accesos/permisos", {
      codigo: "flota.exportar",
      modulo: "Flota",
      accion: "Exportar",
      descripcion: "Otra vez",
    });
    expect(repetido.status).toBe(409);
    const invalido = await api.gerencia.post("/accesos/permisos", {
      codigo: "exportar flota",
      modulo: "Flota",
      accion: "Exportar",
      descripcion: "Sin punto",
    });
    expect(invalido.json.error.codigo).toBe("CODIGO_INVALIDO");
  });

  test("se edita su descripción pero no su código", async () => {
    const r = await api.gerencia.put("/accesos/permisos/flota.exportar", {
      modulo: "Flota",
      accion: "Exportar a Excel",
      descripcion: "Descargar unidades y choferes",
    });
    expect(r.json).toMatchObject({ codigo: "flota.exportar", accion: "Exportar a Excel" });
  });

  test("asignado a un rol, cuenta en los permisos de quien entra con ese rol", async () => {
    expect((await guardarComercial([...comercial.permisos, "flota.exportar"])).status).toBe(200);
    expect(await permisosDeComercial()).toContain("flota.exportar");
  });

  test("al desactivarlo deja de contar, aunque el rol lo conserve", async () => {
    const r = await api.gerencia.post("/accesos/permisos/flota.exportar/estado", {
      activo: false,
      motivo: "Se pospone la exportación",
    });
    expect(r.json.activo).toBe(false);
    expect(await permisosDeComercial()).not.toContain("flota.exportar");
    const rol = (await api.gerencia.get("/accesos/roles")).json.find((x: { id: number }) => x.id === comercial.id);
    expect(rol.permisos).toContain("flota.exportar");
  });

  test("un rol conserva el permiso desactivado, pero no se agrega a otro", async () => {
    expect((await guardarComercial([...comercial.permisos, "flota.exportar"])).status).toBe(200);
    const operaciones = (await api.gerencia.get("/accesos/roles")).json.find(
      (r: { codigo: string }) => r.codigo === "OPERACIONES",
    );
    const r = await api.gerencia.put(`/accesos/roles/${operaciones.id}`, {
      nombre: operaciones.nombre,
      descripcion: operaciones.descripcion,
      permisos: [...operaciones.permisos, "flota.exportar"],
    });
    expect(r.json.error.codigo).toBe("PERMISO_INACTIVO");
  });

  test("desactivar un permiso del sistema quita esa acción a todos los roles", async () => {
    expect(await permisosDeComercial()).toContain("cotizacion.ajustar");
    await api.gerencia.post("/accesos/permisos/cotizacion.ajustar/estado", { activo: false, motivo: "Auditoría" });
    expect(await permisosDeComercial()).not.toContain("cotizacion.ajustar");
    await api.gerencia.post("/accesos/permisos/cotizacion.ajustar/estado", { activo: true, motivo: "Fin auditoría" });
    expect(await permisosDeComercial()).toContain("cotizacion.ajustar");
  });

  test("los permisos de seguridad no se desactivan", async () => {
    for (const codigo of ["seguridad.usuarios", "seguridad.roles"]) {
      const r = await api.gerencia.post(`/accesos/permisos/${codigo}/estado`, { activo: false, motivo: "Prueba" });
      expect(r.json.error.codigo).toBe("PERMISO_PROTEGIDO");
    }
  });

  test("al arrancar se agregan los permisos del sistema que falten en la base", async () => {
    await api.db.delete(permisos).where(eq(permisos.codigo, "tablero.ver_todo"));
    const { agregados } = await new AccesosService(
      api.db,
      new Auditoria(api.db, parAuditoria, "PARAMETROS"),
    ).sincronizarCatalogo();
    expect(agregados).toEqual(["tablero.ver_todo"]);
    const [fila] = await api.db.select().from(permisos).where(eq(permisos.codigo, "tablero.ver_todo"));
    expect(fila).toMatchObject({ sistema: true, activo: true });
  });
});
