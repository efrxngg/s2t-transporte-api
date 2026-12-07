import { describe, expect, test } from "bun:test";
import { hoy, sumarDias } from "../../src/Contexts/Shared/domain/Fecha";
import { crearApiDePrueba, solicitudBase } from "../helpers";

const fechaCargue = sumarDias(hoy(), 15);
const campos = (r: { json: { error: { detalle?: { campo: string; mensaje: string }[] } } }) =>
  r.json.error.detalle?.map((d) => d.campo) ?? [];

const chofer = (extra: Record<string, unknown> = {}) => ({
  nombre: "Luis Andrade",
  documento: "1700000043",
  transportistaId: 1,
  ...extra,
});

describe("Validaciones de entrada · accesos", () => {
  test("rechaza una cédula de usuario con dígito verificador inválido", async () => {
    const api = await crearApiDePrueba();
    const r = await api.gerencia.post("/accesos/usuarios", {
      nombre: "Nuevo Usuario",
      cedula: "1712345678",
      correo: "nuevo@transbolivariana.test",
      roles: [],
      clave: "Clave2026ok",
    });
    expect(r.status).toBe(400);
    expect(campos(r)).toEqual(["cedula"]);
    expect(r.json.error.detalle[0].mensaje).toBe("Cédula ecuatoriana inválida");
  });

  test("acepta una cédula válida", async () => {
    const api = await crearApiDePrueba();
    const r = await api.gerencia.post("/accesos/usuarios", {
      nombre: "Nuevo Usuario",
      cedula: "0400791281",
      correo: "nuevo@transbolivariana.test",
      roles: [],
      clave: "Clave2026ok",
    });
    expect(r.status).toBe(201);
  });
});

describe("Validaciones de entrada · flota", () => {
  test("un chofer menor de edad no se guarda", async () => {
    const api = await crearApiDePrueba();
    const [a, m, d] = hoy().split("-").map(Number) as [number, number, number];
    const nacimiento = `${a - 17}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const r = await api.operaciones.post("/choferes", chofer({ fechaNacimiento: nacimiento }));
    expect(r.status).toBe(422);
    expect(r.json.error.codigo).toBe("CHOFER_MENOR_DE_EDAD");
  });

  test("la experiencia no puede empezar antes de los 18 años", async () => {
    const api = await crearApiDePrueba();
    const r = await api.operaciones.post("/choferes", chofer({ fechaNacimiento: "1990-01-01", experienciaAnios: 30 }));
    expect(r.status).toBe(422);
    expect(r.json.error.codigo).toBe("EXPERIENCIA_INVALIDA");
    const ok = await api.operaciones.post("/choferes", chofer({ fechaNacimiento: "1990-01-01", experienciaAnios: 10 }));
    expect(ok.status).toBe(201);
  });

  test("la cédula del chofer se valida según el tipo de documento", async () => {
    const api = await crearApiDePrueba();
    const mala = await api.operaciones.post("/choferes", chofer({ documento: "1712345678" }));
    expect(mala.status).toBe(400);
    expect(campos(mala)).toEqual(["documento"]);
    const pasaporte = await api.operaciones.post(
      "/choferes",
      chofer({ tipoDocumento: "PASAPORTE", documento: "AB123456" }),
    );
    expect(pasaporte.status).toBe(201);
  });

  test("una fecha inexistente como 31 de febrero se rechaza", async () => {
    const api = await crearApiDePrueba();
    const r = await api.operaciones.post("/choferes", chofer({ fechaNacimiento: "1990-02-31" }));
    expect(r.status).toBe(400);
    expect(campos(r)).toEqual(["fechaNacimiento"]);
  });

  test("una placa ecuatoriana mal formada se rechaza, una extranjera con otro formato se acepta", async () => {
    const api = await crearApiDePrueba();
    const mala = await api.operaciones.post("/unidades", { placaTracto: "OK-1", transportistaId: 1 });
    expect(mala.status).toBe(400);
    expect(campos(mala)).toEqual(["placaTracto"]);
    const extranjera = await api.operaciones.post("/unidades", {
      placaTracto: "ABC123",
      paisMatricula: "Colombia",
      transportistaId: 1,
    });
    expect(extranjera.status).toBe(201);
  });

  test("el año del vehículo debe estar entre 1950 y el año que viene", async () => {
    const api = await crearApiDePrueba();
    const viejo = await api.operaciones.post("/unidades", {
      placaTracto: "XYZ-1234",
      anio: "1920",
      transportistaId: 1,
    });
    expect(viejo.status).toBe(400);
    expect(campos(viejo)).toEqual(["anio"]);
    const futuro = await api.operaciones.post("/unidades", {
      placaTracto: "XYZ-1234",
      remolqueAnio: String(Number(hoy().slice(0, 4)) + 5),
      transportistaId: 1,
    });
    expect(futuro.status).toBe(400);
    expect(campos(futuro)).toEqual(["remolqueAnio"]);
  });

  test("una placa mal formada y un año fuera de rango se informan juntos", async () => {
    const api = await crearApiDePrueba();
    const r = await api.operaciones.post("/unidades", { placaTracto: "AB12", anio: "1890", transportistaId: 1 });
    expect(r.status).toBe(400);
    expect(campos(r).sort()).toEqual(["anio", "placaTracto"]);
  });

  test("el remolque no puede tener la placa del tracto", async () => {
    const api = await crearApiDePrueba();
    const r = await api.operaciones.post("/unidades", {
      placaTracto: "XYZ-1234",
      placaRemolque: "xyz1234",
      transportistaId: 1,
    });
    expect(r.status).toBe(400);
    expect(campos(r)).toEqual(["placaRemolque"]);
  });

  test("un tercero con identificación mal formada no se guarda", async () => {
    const api = await crearApiDePrueba();
    const r = await api.operaciones.post("/transportistas", {
      tipo: "TERCERO",
      razonSocial: "Carga Sur S.A.",
      ruc: "1",
    });
    expect(r.status).toBe(400);
    expect(campos(r)).toEqual(["ruc"]);
  });
});

describe("Validaciones de entrada · solicitud", () => {
  test("una fecha de cargue pasada se rechaza al crear", async () => {
    const api = await crearApiDePrueba();
    const r = await api.comercial.post("/expedientes", solicitudBase(sumarDias(hoy(), -1)));
    expect(r.status).toBe(422);
    expect(r.json.error.mensaje).toBe("La fecha de cargue no puede estar en el pasado");
    const hoyMismo = await api.comercial.post("/expedientes", solicitudBase(hoy()));
    expect(hoyMismo.status).toBe(201);
  });

  test("la fecha de cargue no puede pasar de un año ni ser inexistente", async () => {
    const api = await crearApiDePrueba();
    const lejos = await api.comercial.post("/expedientes", solicitudBase(sumarDias(hoy(), 400)));
    expect(lejos.status).toBe(422);
    const falsa = await api.comercial.post("/expedientes", solicitudBase("2030-02-31"));
    expect(falsa.status).toBe(400);
    expect(campos(falsa)).toEqual(["fechaCargue"]);
  });

  test("al editar, la fecha solo se revisa si cambia", async () => {
    const api = await crearApiDePrueba();
    const creada = await api.comercial.post("/expedientes", solicitudBase(hoy()));
    await api.db.run(`UPDATE exp_solicitudes SET fecha_cargue = '2020-01-15' WHERE expediente_id = ${creada.json.id}`);
    const igual = await api.comercial.put(
      `/expedientes/${creada.json.id}/solicitud`,
      solicitudBase("2020-01-15", { condiciones: "Cambio de texto" }),
    );
    expect(igual.status).toBe(200);
    const otra = await api.comercial.put(`/expedientes/${creada.json.id}/solicitud`, solicitudBase("2020-01-16"));
    expect(otra.status).toBe(422);
  });

  test("origen y destino no pueden ser el mismo, ni por localidad ni por texto", async () => {
    const api = await crearApiDePrueba();
    const porTexto = await api.comercial.post(
      "/expedientes",
      solicitudBase(fechaCargue, { origen: "Cali, Colombia", destino: " cali, COLOMBIA " }),
    );
    expect(porTexto.status).toBe(400);
    expect(campos(porTexto)).toEqual(["destino"]);
    const porId = await api.comercial.post(
      "/expedientes",
      solicitudBase(fechaCargue, { origenId: 1, destinoId: 1, origen: null, destino: null }),
    );
    expect(porId.status).toBe(400);
  });

  test("el peso en 0 y el volumen fuera de rango se rechazan", async () => {
    const api = await crearApiDePrueba();
    const peso = await api.comercial.post("/expedientes", solicitudBase(fechaCargue, { pesoKg: "0" }));
    expect(peso.status).toBe(400);
    expect(campos(peso)).toEqual(["pesoKg"]);
    const pesado = await api.comercial.post("/expedientes", solicitudBase(fechaCargue, { pesoKg: "100001" }));
    expect(pesado.status).toBe(400);
    const volumen = await api.comercial.post("/expedientes", solicitudBase(fechaCargue, { volumenM3: "501" }));
    expect(volumen.status).toBe(400);
    expect(campos(volumen)).toEqual(["volumenM3"]);
  });

  test("la latitud y la longitud del punto vienen juntas", async () => {
    const api = await crearApiDePrueba();
    const r = await api.comercial.post("/expedientes", solicitudBase(fechaCargue, { origenLatitud: -0.96 }));
    expect(r.status).toBe(400);
    expect(campos(r)).toEqual(["origenLongitud"]);
  });

  test("un cliente nuevo con teléfono o identificación inválidos se rechaza", async () => {
    const api = await crearApiDePrueba();
    const r = await api.comercial.post(
      "/expedientes",
      solicitudBase(fechaCargue, {
        cliente: {
          nuevo: {
            razonSocial: "Nuevo S.A.",
            identificacion: "1790000000000",
            contacto: "Ana 2",
            telefono: "0999",
            correo: "ana@nuevo.test",
          },
        },
      }),
    );
    expect(r.status).toBe(400);
    expect(campos(r).sort()).toEqual([
      "cliente.nuevo.contacto",
      "cliente.nuevo.identificacion",
      "cliente.nuevo.telefono",
    ]);
  });
});

describe("Validaciones de entrada · parámetros y cotización", () => {
  test("el recargo de una condición de pago va de 0 a 100", async () => {
    const api = await crearApiDePrueba();
    const r = await api.gerencia.post("/condiciones-pago", {
      nombre: "Crédito 90 días",
      dias: 90,
      recargoPorcentaje: "101",
    });
    expect(r.status).toBe(400);
    expect(campos(r)).toEqual(["recargoPorcentaje"]);
    const codigo = await api.gerencia.post("/condiciones-pago", {
      nombre: "Crédito 90 días",
      dias: 90,
      codigoSri: "1",
    });
    expect(codigo.status).toBe(400);
    const ok = await api.gerencia.post("/condiciones-pago", {
      nombre: "Crédito 90 días",
      dias: 90,
      recargoPorcentaje: "100",
      codigoSri: "20",
    });
    expect(ok.status).toBe(201);
  });

  test("una tarifa no puede ser 0 ni tener fechas inexistentes", async () => {
    const api = await crearApiDePrueba();
    const cero = await api.gerencia.put("/tarifas", {
      rutaId: 1,
      tipoVehiculoId: 1,
      valor: "0",
      vigenciaDesde: hoy(),
    });
    expect(cero.status).toBe(400);
    expect(campos(cero)).toEqual(["valor"]);
    const fecha = await api.gerencia.put("/tarifas", {
      rutaId: 1,
      tipoVehiculoId: 1,
      valor: "100",
      vigenciaDesde: "2026-02-31",
    });
    expect(campos(fecha)).toEqual(["vigenciaDesde"]);
  });

  test("un motivo corto o sin letras no desactiva nada", async () => {
    const api = await crearApiDePrueba();
    const corto = await api.operaciones.post("/clases-carga/GRANEL/estado", { activo: false, motivo: "no" });
    expect(corto.status).toBe(400);
    expect(campos(corto)).toEqual(["motivo"]);
    const numeros = await api.operaciones.post("/clases-carga/GRANEL/estado", { activo: false, motivo: "12345" });
    expect(numeros.status).toBe(400);
  });

  test("una línea de cotización con cantidad 0 se rechaza", async () => {
    const api = await crearApiDePrueba();
    const exp = await api.comercial.post("/expedientes", solicitudBase(fechaCargue));
    const r = await api.comercial.put(`/expedientes/${exp.json.id}/cotizacion`, {
      rutaId: 1,
      tipoVehiculoId: 1,
      lineas: [{ descripcion: "Custodia", cantidad: "0", valorUnitario: "50" }],
    });
    expect(r.status).toBe(400);
    expect(campos(r)).toEqual(["lineas.0.cantidad"]);
  });

  test("la ruta especial no puede tener el mismo origen y destino", async () => {
    const api = await crearApiDePrueba();
    const exp = await api.comercial.post("/expedientes", solicitudBase(fechaCargue));
    const r = await api.comercial.put(`/expedientes/${exp.json.id}/cotizacion`, {
      tipoVehiculoId: 1,
      rutaEspecial: { origen: "Quito", destino: "QUITO", servicio: "NACIONAL" },
    });
    expect(r.status).toBe(400);
    expect(campos(r)).toEqual(["rutaEspecial.destino"]);
  });

  test("la auditoría no admite desde posterior a hasta", async () => {
    const api = await crearApiDePrueba();
    const r = await api.gerencia.get("/auditoria?desde=2026-05-10&hasta=2026-05-01");
    expect(r.status).toBe(400);
    expect(campos(r)).toEqual(["hasta"]);
  });
});
