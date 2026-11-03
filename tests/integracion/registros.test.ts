import { describe, expect, test } from "bun:test";
import { hoy, sumarDias } from "../../src/Contexts/Shared/domain/Fecha";
import { crearApiDePrueba, solicitudBase } from "../helpers";

const fechaCargue = sumarDias(hoy(), 15);
const cotizacion = { rutaId: 1, tipoVehiculoId: 1, lineas: [], vigenciaDias: 15, formaPago: "Contado" };
const pdf = (nombre = "doc.pdf", contenido = "%PDF-1.4") => {
  const form = new FormData();
  form.append("archivo", new File([contenido], nombre, { type: "application/pdf" }));
  return form;
};

describe("R28 · registro del conductor y auxiliar", () => {
  test("guarda los datos personales y la licencia del formato 5", async () => {
    const api = await crearApiDePrueba();
    const r = await api.operaciones.post("/choferes", {
      nombre: "Rosa Quilumba",
      tipoDocumento: "PASAPORTE",
      documento: "AB123456",
      nacionalidad: "Colombiana",
      fechaNacimiento: "1985-04-12",
      direccion: "Ipiales, Nariño",
      telefono: "3001234567",
      correo: "rosa@correo.test",
      licenciaNumero: "CO-998877",
      licenciaCategoria: "E",
      licenciaPais: "Colombia",
      transportistaId: 1,
    });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({
      tipoDocumento: "PASAPORTE",
      licenciaPais: "Colombia",
      fechaNacimiento: "1985-04-12",
    });
  });

  test("si el tránsito supera las horas de la regla, no se aprueba sin un auxiliar Apto", async () => {
    const api = await crearApiDePrueba();
    await api.operaciones.put("/reglas-chofer/1", {
      licenciaMinima: "E",
      documentosRequeridos: [],
      auxiliarDesdeHoras: 100,
    });

    // Segundo chofer propio con todos sus documentos al día para que pueda ser auxiliar.
    const aux = await api.operaciones.post("/choferes", {
      nombre: "Pedro Auxiliar",
      documento: "1799999999",
      licenciaNumero: "E-555",
      licenciaCategoria: "E",
      transportistaId: 1,
    });
    const tipos = (await api.operaciones.get("/tipos-documento")).json.filter(
      (t: { aplicaA: string }) => t.aplicaA === "CHOFER",
    );
    for (const t of tipos) {
      await api.operaciones.put("/documentos", {
        tipoDocumentoId: t.id,
        choferId: aux.json.id,
        vence: sumarDias(hoy(), 300),
      });
    }

    const exp = await api.comercial.post("/expedientes", solicitudBase(fechaCargue));
    await api.comercial.put(`/expedientes/${exp.json.id}/cotizacion`, cotizacion);
    await api.comercial.post(`/expedientes/${exp.json.id}/cotizacion/envio`);

    const ev = await api.operaciones.get(`/expedientes/${exp.json.id}/verificacion`);
    expect(ev.json.requisitos.requiereAuxiliar).toBe(true);

    await api.operaciones.put(`/expedientes/${exp.json.id}/asignacion`, { unidadId: 1, choferId: 1 });
    const sinAuxiliar = await api.operaciones.post(`/expedientes/${exp.json.id}/aprobacion`);
    expect(sinAuxiliar.json.error.codigo).toBe("VERIFICACION_INCOMPLETA");
    expect(sinAuxiliar.json.error.mensaje).toContain("auxiliar");

    const mismo = await api.operaciones.put(`/expedientes/${exp.json.id}/asignacion`, {
      unidadId: 1,
      choferId: 1,
      auxiliarId: 1,
    });
    expect(mismo.json.error.codigo).toBe("AUXILIAR_IGUAL_AL_CHOFER");

    await api.operaciones.put(`/expedientes/${exp.json.id}/asignacion`, {
      unidadId: 1,
      choferId: 1,
      auxiliarId: aux.json.id,
    });
    const aprobada = await api.operaciones.post(`/expedientes/${exp.json.id}/aprobacion`);
    expect(aprobada.json.estado).toBe("APROBADO");
    expect(aprobada.json.asignacion.auxiliarId).toBe(aux.json.id);
    expect(aprobada.json.asignacion.resultadoAuxiliar).toBe("CUMPLE");
  });
});

describe("R29 · registro de la unidad", () => {
  test("guarda tracto, remolque y contenedor por separado", async () => {
    const api = await crearApiDePrueba();
    const r = await api.operaciones.put("/unidades/1", {
      placaTracto: "abc-1234",
      placaRemolque: "rta-5678",
      marca: "Volvo",
      modelo: "FH 460",
      anio: "2019",
      color: "Blanco",
      vin: "yv2rt40a5ka123456",
      paisMatricula: "Ecuador",
      remolqueMarca: "Facchini",
      remolqueTipo: "Furgón",
      remolqueAnio: "2018",
      remolquePais: "Ecuador",
      remolqueHabilitacion: "CRU-55821",
      contenedorNumero: "MSKU1234567",
      contenedorTipo: "40 HC",
      contenedorTaraKg: "3.900",
      contenedorCapacidad: "76 m³",
      contenedorSello: "SL-0099",
      tipoVehiculoId: 1,
      transportistaId: 1,
      capacidadKg: "29500",
      volumenM3: "44.85",
      habilitacionCan: "CHEC-100001",
      gps: "ACTIVO",
    });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ color: "Blanco", paisMatricula: "Ecuador", remolqueHabilitacion: "CRU-55821" });
    const ok = await api.operaciones.put("/unidades/1", {
      placaTracto: "abc-1234",
      placaRemolque: "rta-5678",
      marca: "Volvo",
      modelo: "FH 460",
      anio: "2019",
      vin: "yv2rt40a5ka123456",
      remolqueMarca: "Facchini",
      remolqueAnio: "2018",
      contenedorNumero: "MSKU1234567",
      contenedorTaraKg: "3900",
      tipoVehiculoId: 1,
      transportistaId: 1,
      capacidadKg: "29500",
      volumenM3: "44.85",
    });
    expect(ok.status).toBe(200);
    expect(ok.json).toMatchObject({
      placaTracto: "ABC-1234",
      vin: "YV2RT40A5KA123456",
      remolqueMarca: "Facchini",
      contenedorTaraKg: "3900.00",
    });
    const unidades = await api.operaciones.get("/unidades");
    expect(unidades.json.find((u: { id: number }) => u.id === 1).modelo).toBe("FH 460");
  });
});

describe("R30 · registro de clientes con sus 9 documentos", () => {
  test("un prospecto pasa a Registrado solo con sus documentos cargados y vigentes", async () => {
    const api = await crearApiDePrueba();
    const nuevo = await api.comercial.post("/clientes", {
      razonSocial: "Importadora Andina S.A.",
      identificacion: "1799999999001",
      direccion: "Av. de los Shyris N34-123 y Naciones Unidas, Quito",
      contacto: "Juan Pérez",
      telefono: "0991234567",
      correo: "jperez@importadoraandina.test",
    });
    expect(nuevo.status).toBe(201);
    expect(nuevo.json.estado).toBe("PROSPECTO");
    expect(nuevo.json.documentos).toHaveLength(9);
    const id = nuevo.json.id;

    const antes = await api.comercial.post(`/clientes/${id}/registro`);
    expect(antes.json.error.codigo).toBe("DOCUMENTOS_INCOMPLETOS");

    type Fila = { tipo: { id: number; conVencimiento: boolean } };
    for (const { tipo } of nuevo.json.documentos as Fila[]) {
      await api.comercial.put(`/clientes/${id}/documentos`, {
        tipoDocumentoId: tipo.id,
        numero: "N-1",
        vence: tipo.conVencimiento ? sumarDias(hoy(), 200) : null,
      });
    }
    const sinArchivos = await api.comercial.post(`/clientes/${id}/registro`);
    expect(sinArchivos.json.error.codigo).toBe("DOCUMENTOS_INCOMPLETOS");

    for (const { tipo } of nuevo.json.documentos as Fila[]) {
      await api.comercial.post(`/clientes/${id}/documentos/${tipo.id}/archivo`, pdf());
    }
    const registrado = await api.comercial.post(`/clientes/${id}/registro`);
    expect(registrado.json.estado).toBe("REGISTRADO");
    expect(registrado.json.registradoPorNombre).toBe("Andrea Comercial");
  });

  test("un documento vencido del cliente aparece en el tablero", async () => {
    const api = await crearApiDePrueba();
    const ficha = await api.comercial.get("/clientes/1");
    const cedula = ficha.json.documentos.find((d: { tipo: { conVencimiento: boolean } }) => d.tipo.conVencimiento);
    await api.comercial.put("/clientes/1/documentos", { tipoDocumentoId: cedula.tipo.id, vence: sumarDias(hoy(), 5) });
    const tablero = await api.gerencia.get("/tablero");
    const alerta = tablero.json.atencion.documentosPorVencer.find(
      (d: { titular: { clase: string } }) => d.titular.clase === "CLIENTE",
    );
    expect(alerta.titular.nombre).toBe("Importaciones Herrapartes S.A.S");
  });
});

describe("R31 · archivos de documentos y fotos", () => {
  test("el documento de una unidad guarda su PDF y se descarga", async () => {
    const api = await crearApiDePrueba();
    const docs = await api.operaciones.get("/unidades/1/documentos");
    const matricula = docs.json.find((d: { tipo: { codigo: string } }) => d.tipo.codigo === "MATRICULA");
    const subida = await api.operaciones.post(
      `/documentos/${matricula.documento.id}/archivo`,
      pdf("matricula.pdf", "%PDF matricula"),
    );
    expect(subida.json).toMatchObject({ archivoNombre: "matricula.pdf", tieneArchivo: true });
    expect(subida.json.archivoClave).toBeUndefined();
    const bajada = await api.operaciones.get(`/documentos/${matricula.documento.id}/archivo`);
    expect(new TextDecoder().decode(bajada.json)).toBe("%PDF matricula");

    const texto = new FormData();
    texto.append("archivo", new File(["hola"], "nota.txt", { type: "text/plain" }));
    expect((await api.operaciones.post(`/documentos/${matricula.documento.id}/archivo`, texto)).status).toBe(422);
  });

  test("la unidad guarda fotos JPG o PNG", async () => {
    const api = await crearApiDePrueba();
    const form = new FormData();
    form.append("archivo", new File([new Uint8Array([0xff, 0xd8, 0xff])], "frente.jpg", { type: "image/jpeg" }));
    const subida = await api.operaciones.post("/unidades/1/fotos", form);
    expect(subida.status).toBe(201);
    const fotos = await api.operaciones.get("/unidades/1/fotos");
    expect(fotos.json).toHaveLength(1);
    const bajada = await api.operaciones.get(`/unidades/1/fotos/${subida.json.id}`);
    expect(bajada.status).toBe(200);
    expect((await api.operaciones.post("/unidades/1/fotos", pdf())).status).toBe(422);
  });
});
