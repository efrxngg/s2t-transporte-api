import { beforeAll, describe, expect, test } from "bun:test";
import { hoy, sumarDias } from "../../src/Contexts/Shared/domain/Fecha";
import { crearApiDePrueba, solicitudBase } from "../helpers";

let api: Awaited<ReturnType<typeof crearApiDePrueba>>;
const fechaCargue = sumarDias(hoy(), 15);
const ids: Record<string, number> = {};

beforeAll(async () => {
  api = await crearApiDePrueba();
  const r = await api.comercial.get("/localidades?activas=true");
  for (const l of r.json) ids[l.ciudad] = l.id;
});

/** Solicitud con origen y destino elegidos del catálogo, sin servicio ni texto libre. */
const conLocalidades = (origen: string, destino: string, extra: Record<string, unknown> = {}) =>
  solicitudBase(fechaCargue, {
    servicio: null,
    origen: null,
    destino: null,
    origenId: ids[origen],
    destinoId: ids[destino],
    ...extra,
  });

describe("Localidades: origen y destino del catálogo", () => {
  test("el catálogo base trae las ciudades de las rutas autorizadas", () => {
    for (const ciudad of ["Manta", "Cali", "Tulcán", "Guayaquil", "Lima"]) expect(ids[ciudad]).toBeNumber();
  });

  test("la solicitud toma el nombre de la localidad, deduce el servicio y sugiere la ruta autorizada", async () => {
    const r = await api.comercial.post(
      "/expedientes",
      conLocalidades("Manta", "Cali", { servicio: "NACIONAL", direccionEntrega: "Bodega Yumbo" }),
    );
    expect(r.status).toBe(201);
    expect(r.json.solicitud).toMatchObject({
      origen: "Manta, Ecuador",
      destino: "Cali, Colombia",
      servicio: "INTERNACIONAL",
      direccionEntrega: "Bodega Yumbo",
    });
    expect(r.json.rutaSugerida).toMatchObject({ id: 1, nombre: "Manta → Cali", frontera: "Rumichaca" });
  });

  test("entre ciudades del mismo país el servicio es nacional y, sin ruta autorizada, no hay sugerencia", async () => {
    const r = await api.comercial.post("/expedientes", conLocalidades("Quito", "Cuenca"));
    expect(r.status).toBe(201);
    expect(r.json.solicitud.servicio).toBe("NACIONAL");
    expect(r.json.rutaSugerida).toBeNull();
  });

  test("una ciudad no catalogada se acepta como texto, pero entonces hay que indicar el servicio", async () => {
    const sinServicio = await api.comercial.post(
      "/expedientes",
      conLocalidades("Manta", "Cali", { destinoId: null, destino: "Yumbo, Colombia" }),
    );
    expect(sinServicio.status).toBe(422);
    expect(sinServicio.json.error.codigo).toBe("SERVICIO_OBLIGATORIO");

    const r = await api.comercial.post(
      "/expedientes",
      conLocalidades("Manta", "Cali", { destinoId: null, destino: "Yumbo, Colombia", servicio: "INTERNACIONAL" }),
    );
    expect(r.status).toBe(201);
    expect(r.json.solicitud).toMatchObject({ destinoId: null, destino: "Yumbo, Colombia" });
    expect(r.json.rutaSugerida).toBeNull();
  });

  test("sin localidad ni texto, el origen es obligatorio", async () => {
    const r = await api.comercial.post("/expedientes", conLocalidades("Manta", "Cali", { origenId: null }));
    expect(r.status).toBe(422);
    expect(r.json.error.codigo).toBe("ORIGEN_OBLIGATORIO");
  });

  test("la ruta sugerida también se consulta antes de guardar", async () => {
    const r = await api.comercial.get(`/rutas/sugerida?origenId=${ids.Tulcán}&destinoId=${ids.Guayaquil}`);
    expect(r.json).toMatchObject({ nombre: "Tulcán → Guayaquil", servicio: "NACIONAL" });
    const ninguna = await api.comercial.get(`/rutas/sugerida?origenId=${ids.Guayaquil}&destinoId=${ids.Tulcán}`);
    expect(ninguna.json).toBeNull();
  });

  test("las rutas recientes del cliente salen sin repetir, la más nueva primero", async () => {
    const r = await api.comercial.get("/clientes/1/rutas-recientes");
    expect(r.json.map((x: { origen: string; destino: string }) => `${x.origen} → ${x.destino}`)).toEqual([
      "Quito, Ecuador → Cuenca, Ecuador",
      "Manta, Ecuador → Cali, Colombia",
    ]);
  });

  test("Gerencia crea localidades sin duplicar y una inactiva ya no se elige", async () => {
    const nueva = await api.gerencia.post("/localidades", {
      ciudad: "Yumbo",
      provincia: "Valle del Cauca",
      pais: "Colombia",
    });
    expect(nueva.status).toBe(201);
    const repetida = await api.gerencia.post("/localidades", {
      ciudad: "yumbo",
      provincia: "Valle del Cauca",
      pais: "colombia",
    });
    expect(repetida.status).toBe(409);

    await api.gerencia.post(`/localidades/${nueva.json.id}/estado`, { activo: false, motivo: "Sin operación" });
    const r = await api.comercial.post("/expedientes", conLocalidades("Manta", "Cali", { destinoId: nueva.json.id }));
    expect(r.status).toBe(422);
    expect(r.json.error.codigo).toBe("LOCALIDAD_INACTIVA");
  });

  test("una ruta nueva se arma con localidades y su servicio sale de los países", async () => {
    const r = await api.gerencia.post("/rutas", { origenId: ids.Guayaquil, destinoId: ids.Quito, transitoDias: 1 });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ nombre: "Guayaquil → Quito", servicio: "NACIONAL", tramos: ["Guayaquil", "Quito"] });

    const sinFrontera = await api.gerencia.post("/rutas", { origenId: ids.Guayaquil, destinoId: ids.Lima });
    expect(sinFrontera.json.error.codigo).toBe("FRONTERA_OBLIGATORIA");
    const misma = await api.gerencia.post("/rutas", { origenId: ids.Quito, destinoId: ids.Quito });
    expect(misma.json.error.codigo).toBe("RUTA_SIN_TRAYECTO");
  });
});

describe("Paradas de la ruta: localidades del catálogo en orden", () => {
  test("la ruta sembrada tiene sus paradas enlazadas y la frontera sale de ellas", async () => {
    const mantaCali = (await api.gerencia.get("/rutas")).json.find((r: { id: number }) => r.id === 1);
    expect(mantaCali.intermedioIds).toEqual([ids.Tulcán, ids.Rumichaca, ids.Ipiales]);
    expect(mantaCali.frontera).toBe("Rumichaca");
  });

  test("las paradas arman los tramos en su orden y el paso de frontera fija la frontera", async () => {
    const r = await api.gerencia.post("/rutas", {
      origenId: ids.Guayaquil,
      destinoId: ids.Lima,
      intermedioIds: [ids.Machala, ids["Huaquillas – Aguas Verdes"], ids.Tumbes],
    });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({
      servicio: "INTERNACIONAL",
      frontera: "Huaquillas – Aguas Verdes",
      tramos: ["Guayaquil", "Machala", "Huaquillas – Aguas Verdes", "Tumbes", "Lima"],
    });
  });

  test("una ruta internacional sin paso de frontera entre sus paradas no se guarda", async () => {
    const r = await api.gerencia.post("/rutas", {
      origenId: ids.Quito,
      destinoId: ids.Bogotá,
      intermedioIds: [ids.Tulcán, ids.Ipiales],
    });
    expect(r.json.error.codigo).toBe("FRONTERA_OBLIGATORIA");
  });

  test("una parada no se repite ni coincide con el origen o el destino", async () => {
    const repetida = await api.gerencia.post("/rutas", {
      origenId: ids.Quito,
      destinoId: ids.Cuenca,
      intermedioIds: [ids.Ambato, ids.Ambato],
    });
    expect(repetida.json.error.codigo).toBe("PARADA_REPETIDA");
    const origen = await api.gerencia.post("/rutas", {
      origenId: ids.Quito,
      destinoId: ids.Cuenca,
      intermedioIds: [ids.Quito],
    });
    expect(origen.json.error.codigo).toBe("PARADA_REPETIDA");
  });

  test("los pasos de frontera son localidades de tipo FRONTERA", async () => {
    const r = await api.gerencia.post("/localidades", {
      ciudad: "Puente Mataje",
      provincia: "Esmeraldas",
      pais: "Ecuador",
      tipo: "FRONTERA",
    });
    expect(r.status).toBe(201);
    expect(r.json.tipo).toBe("FRONTERA");
    const ciudad = await api.gerencia.post("/localidades", {
      ciudad: "Yantzaza",
      provincia: "Zamora",
      pais: "Ecuador",
    });
    expect(ciudad.json.tipo).toBe("CIUDAD");
  });
});

describe("Ubicación de las localidades", () => {
  test("el catálogo base trae sus coordenadas", async () => {
    const lista = (await api.comercial.get("/localidades?activas=true")).json;
    const manta = lista.find((l: { ciudad: string }) => l.ciudad === "Manta");
    expect(manta).toMatchObject({ latitud: -0.9677, longitud: -80.7089 });
    // Las del catálogo base (las que había al empezar); las creadas en estas pruebas no se ubicaron.
    const base = lista.filter((l: { id: number }) => Object.values(ids).includes(l.id));
    expect(base.length).toBe(40);
    expect(base.every((l: { latitud: number | null }) => l.latitud != null)).toBe(true);
  });

  test("una localidad nueva guarda latitud y longitud, redondeadas a seis decimales", async () => {
    const r = await api.gerencia.post("/localidades", {
      ciudad: "Montecristi",
      provincia: "Manabí",
      pais: "Ecuador",
      latitud: -1.045612345,
      longitud: -80.658798765,
    });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ latitud: -1.045612, longitud: -80.658799 });
  });

  test("la ubicación va completa y dentro del rango", async () => {
    const media = await api.gerencia.post("/localidades", {
      ciudad: "Jipijapa",
      provincia: "Manabí",
      pais: "Ecuador",
      latitud: -1.35,
    });
    expect(media.json.error.codigo).toBe("UBICACION_INCOMPLETA");
    const fuera = await api.gerencia.post("/localidades", {
      ciudad: "Jipijapa",
      provincia: "Manabí",
      pais: "Ecuador",
      latitud: -95,
      longitud: -80.6,
    });
    expect(fuera.status).toBe(400);
  });

  test("la ruta sugerida trae sus paradas para dibujarla", async () => {
    const r = await api.comercial.post("/expedientes", conLocalidades("Manta", "Cali"));
    expect(r.json.rutaSugerida).toMatchObject({
      origenId: ids.Manta,
      destinoId: ids.Cali,
      intermedioIds: [ids.Tulcán, ids.Rumichaca, ids.Ipiales],
    });
  });
});

describe("Búsqueda paginada del catálogo", () => {
  test("pagina de 10 en 10 por defecto, con el total y los países para filtrar", async () => {
    const r = await api.gerencia.get("/localidades/buscar");
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ pagina: 1, tamano: 10 });
    expect(r.json.items).toHaveLength(10);
    expect(r.json.paginas).toBe(Math.ceil(r.json.total / 10));
    expect(r.json.paises).toEqual(expect.arrayContaining(["Colombia", "Ecuador", "Perú"]));
  });

  test("el texto no distingue tildes y se combina con tipo, país, estado y ubicación", async () => {
    const tulcan = (await api.gerencia.get("/localidades/buscar?q=tulcan")).json;
    expect(tulcan.items.map((l: { ciudad: string }) => l.ciudad)).toEqual(["Tulcán"]);
    const fronteras = (await api.gerencia.get("/localidades/buscar?tipo=FRONTERA&tamano=50")).json;
    expect(fronteras.items.every((l: { tipo: string }) => l.tipo === "FRONTERA")).toBe(true);
    const peru = (await api.gerencia.get("/localidades/buscar?pais=Per%C3%BA&tamano=50")).json;
    expect(peru.total).toBe(6);
    const inactivas = (await api.gerencia.get("/localidades/buscar?estado=INACTIVAS&tamano=50")).json;
    expect(inactivas.items.every((l: { activo: boolean }) => !l.activo)).toBe(true);
    const sinUbicar = (await api.gerencia.get("/localidades/buscar?ubicacion=SIN&tamano=50")).json;
    expect(sinUbicar.items.every((l: { latitud: number | null }) => l.latitud == null)).toBe(true);
  });

  test("una página fuera de rango devuelve la última y un tamaño inválido se rechaza", async () => {
    const r = (await api.gerencia.get("/localidades/buscar?pagina=999&tamano=25")).json;
    expect(r.pagina).toBe(r.paginas);
    expect(r.items.length).toBeGreaterThan(0);
    expect((await api.gerencia.get("/localidades/buscar?tamano=500")).status).toBe(400);
  });
});
