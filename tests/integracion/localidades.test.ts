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

  test("una ciudad no catalogada se acepta como texto; sin país conocido hay que indicar el servicio", async () => {
    const sinServicio = await api.comercial.post(
      "/expedientes",
      conLocalidades("Manta", "Cali", { destinoId: null, destino: "Yumbo" }),
    );
    expect(sinServicio.status).toBe(422);
    expect(sinServicio.json.error.codigo).toBe("SERVICIO_OBLIGATORIO");

    const r = await api.comercial.post(
      "/expedientes",
      conLocalidades("Manta", "Cali", { destinoId: null, destino: "Yumbo, Colombia" }),
    );
    expect(r.status).toBe(201);
    expect(r.json.solicitud).toMatchObject({ destinoId: null, destino: "Yumbo, Colombia", servicio: "INTERNACIONAL" });
    expect(r.json.rutaSugerida).toBeNull();
  });

  test("con el país en el texto, el servicio sale de los países aunque se marque otro", async () => {
    const r = await api.comercial.post(
      "/expedientes",
      conLocalidades("Manta", "Cali", { destinoId: null, destino: "Guaranda, Ecuador", servicio: "INTERNACIONAL" }),
    );
    expect(r.status).toBe(201);
    expect(r.json.solicitud.servicio).toBe("NACIONAL");

    // La ruta especial de la cotización también se reconoce: Ecuador → Colombia no es nacional.
    const cot = await api.comercial.post(`/expedientes/${r.json.id}/cotizacion/calculo`, {
      rutaId: null,
      rutaEspecial: {
        origen: "Manta, Ecuador",
        destino: "Cali, Colombia",
        tramos: [],
        servicio: "NACIONAL",
        frontera: null,
        distanciaKm: null,
      },
      tipoVehiculoId: 1,
      lineas: [],
    });
    expect(cot.status).toBe(422);
    expect(cot.json.error.codigo).toBe("SERVICIO_DISTINTO");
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

describe("Varias rutas entre el mismo origen y destino", () => {
  let porSanMiguel: { id: number; nombre: string; preferida: boolean };

  test("la segunda ruta se distingue con «vía …» y la primera sigue siendo la preferida", async () => {
    const r = await api.gerencia.post("/rutas", {
      origenId: ids.Manta,
      destinoId: ids.Cali,
      intermedioIds: [ids["San Miguel"]],
      transitoDias: 9,
    });
    expect(r.status).toBe(201);
    porSanMiguel = r.json;
    expect(porSanMiguel).toMatchObject({ nombre: "Manta → Cali vía San Miguel", preferida: false });
    const primera = await api.gerencia.get("/rutas");
    expect(primera.json.find((x: { id: number }) => x.id === 1)).toMatchObject({
      nombre: "Manta → Cali vía Rumichaca",
      preferida: true,
    });
    const sugerida = await api.comercial.get(`/rutas/sugerida?origenId=${ids.Manta}&destinoId=${ids.Cali}`);
    expect(sugerida.json.id).toBe(1);
  });

  test("las alternativas salen con la preferida primero y su tarifa del tipo de vehículo", async () => {
    const r = await api.comercial.get(
      `/rutas/alternativas?origenId=${ids.Manta}&destinoId=${ids.Cali}&tipoVehiculoId=1`,
    );
    expect(r.json.map((x: { id: number }) => x.id)).toEqual([1, porSanMiguel.id]);
    expect(r.json[0].tarifa.valor).toBeTruthy();
    expect(r.json[1].tarifa).toBeNull();
  });

  test("Gerencia elige la preferida y, si se desactiva, otra toma su lugar", async () => {
    const r = await api.gerencia.post(`/rutas/${porSanMiguel.id}/preferida`);
    expect(r.json.preferida).toBe(true);
    const sugerida = await api.comercial.get(`/rutas/sugerida?origenId=${ids.Manta}&destinoId=${ids.Cali}`);
    expect(sugerida.json.id).toBe(porSanMiguel.id);
    const auditoria = await api.gerencia.get(`/auditoria?entidad=ruta&entidadId=${porSanMiguel.id}`);
    expect(JSON.stringify(auditoria.json)).toContain("ruta.preferida");

    await api.gerencia.post(`/rutas/${porSanMiguel.id}/estado`, { activo: false, motivo: "Vía cerrada" });
    const otra = await api.comercial.get(`/rutas/sugerida?origenId=${ids.Manta}&destinoId=${ids.Cali}`);
    expect(otra.json.id).toBe(1);
    const inactiva = await api.gerencia.post(`/rutas/${porSanMiguel.id}/preferida`);
    expect(inactiva.json.error.codigo).toBe("RUTA_INACTIVA");
    // El nombre no cambia al desactivar: la inactiva sigue contando.
    expect((await api.gerencia.get("/rutas")).json.find((x: { id: number }) => x.id === 1).nombre).toBe(
      "Manta → Cali vía Rumichaca",
    );
    await api.gerencia.post(`/rutas/${porSanMiguel.id}/estado`, { activo: true, motivo: "Vía abierta" });
  });
});

describe("Coordenadas de la solicitud y de la ruta cotizada", () => {
  test("la solicitud guarda el punto del mapa de una ciudad no catalogada y copia el del catálogo", async () => {
    const r = await api.comercial.post(
      "/expedientes",
      conLocalidades("Manta", "Cali", {
        destinoId: null,
        destino: "Guaranda, Ecuador",
        destinoLatitud: -1.5926391,
        destinoLongitud: -79.0004713,
      }),
    );
    expect(r.status).toBe(201);
    expect(r.json.solicitud).toMatchObject({
      origenLatitud: -0.9677,
      origenLongitud: -80.7089,
      destinoLatitud: -1.592639,
      destinoLongitud: -79.000471,
    });

    // La ruta especial toma el punto de la solicitud para Guaranda y el del catálogo para Manta.
    const cot = await api.comercial.post(`/expedientes/${r.json.id}/cotizacion/calculo`, {
      rutaId: null,
      rutaEspecial: {
        origen: "Manta, Ecuador",
        destino: "Guaranda, Ecuador",
        tramos: ["Echeandía"],
        servicio: "NACIONAL",
        frontera: null,
        distanciaKm: null,
      },
      tipoVehiculoId: 1,
      lineas: [],
    });
    expect(cot.json.ruta.puntos).toEqual([
      { nombre: "Manta, Ecuador", latitud: -0.9677, longitud: -80.7089 },
      { nombre: "Echeandía", latitud: null, longitud: null },
      { nombre: "Guaranda, Ecuador", latitud: -1.592639, longitud: -79.000471 },
    ]);
  });

  test("una ruta autorizada se cotiza con las coordenadas de cada parada", async () => {
    const r = await api.comercial.post("/expedientes", conLocalidades("Manta", "Cali"));
    const cot = await api.comercial.post(`/expedientes/${r.json.id}/cotizacion/calculo`, {
      rutaId: 1,
      tipoVehiculoId: 1,
      lineas: [],
    });
    expect(cot.json.ruta.puntos.map((p: { nombre: string }) => p.nombre)).toEqual(cot.json.ruta.tramos);
    expect(cot.json.ruta.puntos[0]).toEqual({ nombre: "Manta", latitud: -0.9677, longitud: -80.7089 });
    expect(cot.json.ruta.puntos.every((p: { latitud: number | null }) => p.latitud != null)).toBe(true);
  });
});

describe("Ruta especial: Operaciones propone el recorrido y Gerencia lo aprueba", () => {
  let guaranda: number;

  /** Solicitud de Manta a Guaranda (no catalogada) cotizada como ruta especial con valor manual. */
  async function especialAGuaranda() {
    const exp = await api.comercial.post(
      "/expedientes",
      conLocalidades("Manta", "Cali", { destinoId: null, destino: "Guaranda, Ecuador" }),
    );
    const cot = await api.comercial.put(`/expedientes/${exp.json.id}/cotizacion`, {
      rutaId: null,
      rutaEspecial: {
        origen: "Manta, Ecuador",
        destino: "Guaranda, Ecuador",
        tramos: [],
        servicio: "NACIONAL",
        frontera: null,
        distanciaKm: null,
      },
      tipoVehiculoId: 1,
      valorAjustado: "950",
      lineas: [],
    });
    expect(cot.json.cotizacion.aprobacionManual).toBe("PENDIENTE");
    return exp.json as { id: number; numero: string };
  }

  const proponer = (id: number, extra: Record<string, unknown> = {}) =>
    api.operaciones.put(`/expedientes/${id}/cotizacion/recorrido`, {
      origenId: ids.Manta,
      destinoId: guaranda,
      intermedioIds: [ids.Quevedo],
      transitoDias: 2,
      tipoVehiculoId: 1,
      valorFlete: "950",
      ...extra,
    });
  const aprobar = (id: number, vigencia: Record<string, unknown>) =>
    api.gerencia.post(`/expedientes/${id}/cotizacion/valor-manual`, { aprobado: true, vigencia });

  test("sin recorrido propuesto, Gerencia no aprueba; Operaciones lo propone y Gerencia lo ve", async () => {
    const nueva = await api.operaciones.post("/localidades", {
      ciudad: "Guaranda",
      provincia: "Bolívar",
      pais: "Ecuador",
    });
    guaranda = nueva.json.id;
    const exp = await especialAGuaranda();
    const antes = await aprobar(exp.id, { uso: "UNICO" });
    expect(antes.json.error.codigo).toBe("RECORRIDO_PENDIENTE");
    const tablero = await api.operaciones.get("/tablero");
    expect(tablero.json.atencion.recorridosPorDefinir.map((e: { id: number }) => e.id)).toContain(exp.id);
    expect(tablero.json.atencion.valoresManuales.map((e: { id: number }) => e.id)).not.toContain(exp.id);

    const r = await proponer(exp.id);
    expect(r.status).toBe(200);
    expect(r.json.cotizacion.recorridoPropuesto).toMatchObject({ tramos: ["Manta", "Quevedo", "Guaranda"] });
    expect(r.json.cotizacion.recorridoPropuesto.puntos[0]).toMatchObject({ nombre: "Manta", latitud: -0.9677 });
    expect(r.json.cotizacion.recorridoPropuestoPor.nombre).toBeTruthy();
    // El equipo y el flete de Operaciones pasan a la cotización; la ruta sigue especial.
    expect(r.json.cotizacion).toMatchObject({ valorAjustado: "950.00", tipoVehiculoId: 1, transitoDias: 2 });
    expect(r.json.cotizacion.subtotal).toBe("950.00");
    expect(r.json.cotizacion.ruta.especial).toBe(true);
    expect((await api.comercial.get(`/rutas/sugerida?origenId=${ids.Manta}&destinoId=${guaranda}`)).json).toBeNull();
    const despues = await api.gerencia.get("/tablero");
    expect(despues.json.atencion.valoresManuales.map((e: { id: number }) => e.id)).toContain(exp.id);
  });

  test("Comercial no propone recorridos y el recorrido debe ser del servicio de la cotización", async () => {
    const exp = await especialAGuaranda();
    const comercial = await api.comercial.put(`/expedientes/${exp.id}/cotizacion/recorrido`, {
      origenId: ids.Manta,
      destinoId: guaranda,
      tipoVehiculoId: 1,
      valorFlete: "950",
    });
    expect(comercial.status).toBe(403);
    const otro = await proponer(exp.id, { destinoId: ids.Cali, intermedioIds: [ids.Rumichaca] });
    expect(otro.json.error.codigo).toBe("SERVICIO_DISTINTO");
  });

  test("Gerencia devuelve el recorrido; corregido, lo aprueba de un solo uso", async () => {
    const exp = await especialAGuaranda();
    await proponer(exp.id, { intermedioIds: [] });
    const devuelto = await api.gerencia.post(`/expedientes/${exp.id}/cotizacion/recorrido/devolucion`, {
      motivo: "Debe pasar por Quevedo",
    });
    expect(devuelto.json.cotizacion.recorridoDevueltoNota).toBe("Debe pasar por Quevedo");
    expect((await aprobar(exp.id, { uso: "UNICO" })).json.error.codigo).toBe("RECORRIDO_DEVUELTO");

    await proponer(exp.id);
    const r = await aprobar(exp.id, { uso: "UNICO" });
    expect(r.status).toBe(200);
    const ruta = r.json.cotizacion.ruta;
    expect(ruta).toMatchObject({ especial: false, tramos: ["Manta", "Quevedo", "Guaranda"] });
    expect(r.json.cotizacion.aprobacionManual).toBe("APROBADO");
    expect(r.json.cotizacion.transitoDias).toBe(2);

    const propias = await api.comercial.get(`/rutas?activas=true&expedienteId=${exp.id}`);
    expect(propias.json.map((x: { id: number }) => x.id)).toContain(ruta.rutaId);
    const otras = await api.comercial.get("/rutas?activas=true");
    expect(otras.json.map((x: { id: number }) => x.id)).not.toContain(ruta.rutaId);
    const otra = await api.comercial.post("/expedientes", conLocalidades("Manta", "Cali", { destinoId: guaranda }));
    const ajena = await api.comercial.put(`/expedientes/${otra.json.id}/cotizacion`, {
      rutaId: ruta.rutaId,
      tipoVehiculoId: 1,
      valorAjustado: "950",
      lineas: [],
    });
    expect(ajena.json.error.codigo).toBe("RUTA_DE_OTRO_EXPEDIENTE");
  });

  test("quien propuso el recorrido no lo aprueba", async () => {
    const exp = await especialAGuaranda();
    await api.gerencia.put(`/expedientes/${exp.id}/cotizacion/recorrido`, {
      origenId: ids.Manta,
      destinoId: guaranda,
      tipoVehiculoId: 1,
      valorFlete: "900",
    });
    const r = await aprobar(exp.id, { uso: "UNICO" });
    expect(r.status).toBe(403);
    expect(r.json.error.codigo).toBe("SEPARACION_FUNCIONES");
  });

  test("con vigencia: entra al catálogo con la tarifa aprobada y se sugiere mientras vale", async () => {
    const exp = await especialAGuaranda();
    await proponer(exp.id, { intermedioIds: [] });
    const r = await aprobar(exp.id, { uso: "VIGENCIA", vigenciaHasta: "2099-12-31" });
    expect(r.status).toBe(200);
    const rutaId = r.json.cotizacion.ruta.rutaId;
    const sugerida = await api.comercial.get(`/rutas/sugerida?origenId=${ids.Manta}&destinoId=${guaranda}`);
    expect(sugerida.json).toMatchObject({ id: rutaId, vigenciaHasta: "2099-12-31" });
    const alternativas = await api.comercial.get(
      `/rutas/alternativas?origenId=${ids.Manta}&destinoId=${guaranda}&tipoVehiculoId=1`,
    );
    expect(alternativas.json[0].tarifa.valor).toBe("950.00");

    const ruta = (await api.gerencia.get("/rutas")).json.find((x: { id: number }) => x.id === rutaId);
    await api.gerencia.put(`/rutas/${rutaId}`, { ...ruta, vigenciaDesde: "2020-01-01", vigenciaHasta: "2020-12-31" });
    const despues = await api.comercial.get(`/rutas/sugerida?origenId=${ids.Manta}&destinoId=${guaranda}`);
    expect(despues.json).toBeNull();
  });

  test("Comercial no cambia el flete de la ruta especial: manda lo que propuso Operaciones", async () => {
    const exp = await especialAGuaranda();
    await proponer(exp.id);
    const r = await api.comercial.put(`/expedientes/${exp.id}/cotizacion`, {
      rutaId: null,
      rutaEspecial: {
        origen: "Manta, Ecuador",
        destino: "Guaranda, Ecuador",
        tramos: [],
        servicio: "NACIONAL",
        frontera: null,
        distanciaKm: null,
      },
      tipoVehiculoId: 2,
      valorAjustado: "5000",
      lineas: [],
    });
    expect(r.json.cotizacion).toMatchObject({ valorAjustado: "950.00", tipoVehiculoId: 1 });
    expect(r.json.cotizacion.recorridoPropuesto).not.toBeNull();
  });

  test("si Comercial cambia los extremos de la ruta especial, la propuesta se descarta", async () => {
    const exp = await especialAGuaranda();
    await proponer(exp.id);
    const cambio = await api.comercial.put(`/expedientes/${exp.id}/cotizacion`, {
      rutaId: null,
      rutaEspecial: {
        origen: "Quevedo, Ecuador",
        destino: "Guaranda, Ecuador",
        tramos: [],
        servicio: "NACIONAL",
        frontera: null,
        distanciaKm: null,
      },
      tipoVehiculoId: 1,
      valorAjustado: "950",
      lineas: [],
    });
    expect(cambio.json.cotizacion.recorridoPropuesto).toBeNull();
  });
});

describe("Etiquetas de las localidades", () => {
  test("se guardan sin repetir, con mayúscula inicial, y se conservan al editar sin enviarlas", async () => {
    const r = await api.gerencia.post("/localidades", {
      ciudad: "La Maná",
      provincia: "Cotopaxi",
      pais: "Ecuador",
      etiquetas: [" hotel ", "Gasolinera", "HOTEL", "", "báscula  pública"],
    });
    expect(r.status).toBe(201);
    expect(r.json.etiquetas).toEqual(["Hotel", "Gasolinera", "Báscula pública"]);
    const editada = await api.gerencia.put(`/localidades/${r.json.id}`, {
      ciudad: "La Maná",
      provincia: "Cotopaxi",
      pais: "Ecuador",
    });
    expect(editada.json.etiquetas).toEqual(["Hotel", "Gasolinera", "Báscula pública"]);
    const sinEtiquetas = await api.gerencia.put(`/localidades/${r.json.id}`, {
      ciudad: "La Maná",
      provincia: "Cotopaxi",
      pais: "Ecuador",
      etiquetas: ["Hotel"],
    });
    expect(sinEtiquetas.json.etiquetas).toEqual(["Hotel"]);
  });

  test("se sugieren las más usadas y se filtra el catálogo por etiqueta", async () => {
    await api.gerencia.post("/localidades", {
      ciudad: "Pedernales",
      provincia: "Manabí",
      pais: "Ecuador",
      etiquetas: ["Hotel", "Restaurante"],
    });
    const sugeridas = await api.comercial.get("/localidades/etiquetas");
    expect(sugeridas.json[0]).toEqual({ nombre: "Hotel", localidades: 2 });
    const filtradas = await api.comercial.get("/localidades/buscar?etiqueta=hotel");
    expect(filtradas.json.items.map((l: { ciudad: string }) => l.ciudad).sort()).toEqual(["La Maná", "Pedernales"]);
    const porTexto = await api.comercial.get("/localidades/buscar?q=restaurante");
    expect(porTexto.json.items.map((l: { ciudad: string }) => l.ciudad)).toEqual(["Pedernales"]);
  });

  test("una etiqueta muy larga no se guarda", async () => {
    const r = await api.gerencia.post("/localidades", {
      ciudad: "Jama",
      provincia: "Manabí",
      pais: "Ecuador",
      etiquetas: ["x".repeat(31)],
    });
    expect(r.status).toBe(400);
  });
});
