import { beforeAll, describe, expect, test } from "bun:test";
import { hoy, sumarDias } from "../../src/Contexts/Shared/domain/Fecha";
import { CLAVE_DEMO, crearApiDePrueba, solicitudBase, USUARIOS } from "../helpers";

let api: Awaited<ReturnType<typeof crearApiDePrueba>>;
const fechaCargue = sumarDias(hoy(), 15);
const cotizacionMantaCali = {
  rutaId: 1,
  tipoVehiculoId: 1,
  lineas: [{ descripcion: "Seguro de mercancías", cantidad: "1", valorUnitario: "217.09" }],
  vigenciaDias: 15,
  formaPago: "Crédito 30 días",
};

beforeAll(async () => {
  api = await crearApiDePrueba();
});

describe("Flujo del MVP: solicitud → cotización → verificación → aprobación", () => {
  let expId: number;

  test("R03 · no se guarda sin tipo de carga, tonelaje, volumen, origen, destino y fecha", async () => {
    const { tipoCarga: _t, pesoKg: _p, ...incompleta } = solicitudBase(fechaCargue);
    const r = await api.comercial.post("/expedientes", incompleta);
    expect(r.status).toBe(400);
    const campos = r.json.error.detalle.map((d: { campo: string }) => d.campo);
    expect(campos).toContain("tipoCarga");
    expect(campos).toContain("pesoKg");
  });

  test("R03 · al guardar recibe número de expediente y estado Solicitado", async () => {
    const r = await api.comercial.post("/expedientes", solicitudBase(fechaCargue));
    expect(r.status).toBe(201);
    expect(r.json.numero).toMatch(/^EXP-\d{4}-0001$/);
    expect(r.json.estado).toBe("SOLICITADO");
    expect(r.json.cliente.razonSocial).toBe("Importaciones Herrapartes S.A.S");
    expId = r.json.id;
  });

  test("R04 · un cliente nuevo queda como prospecto y exige sus datos de contacto", async () => {
    const sinContacto = await api.comercial.post(
      "/expedientes",
      solicitudBase(fechaCargue, {
        cliente: { nuevo: { razonSocial: "Nuevo S.A.", identificacion: "1799999999001" } },
      }),
    );
    expect(sinContacto.status).toBe(400);
    const r = await api.comercial.post(
      "/expedientes",
      solicitudBase(fechaCargue, {
        cliente: {
          nuevo: {
            razonSocial: "Nuevo S.A.",
            identificacion: "1799999999001",
            contacto: "Ana",
            telefono: "0999123456",
            correo: "ana@nuevo.test",
          },
        },
      }),
    );
    expect(r.status).toBe(201);
    expect(r.json.cliente.estado).toBe("PROSPECTO");
  });

  test("R05 · el respaldo PDF queda en el expediente y se descarga", async () => {
    const form = new FormData();
    form.append("archivo", new File(["%PDF-1.4 correo"], "correo-cliente.pdf", { type: "application/pdf" }));
    const r = await api.comercial.post(`/expedientes/${expId}/adjuntos`, form);
    expect(r.status).toBe(201);
    const descarga = await api.comercial.get(`/expedientes/${expId}/adjuntos/${r.json.id}`);
    expect(descarga.status).toBe(200);
    expect(new TextDecoder().decode(descarga.json)).toBe("%PDF-1.4 correo");

    const txt = new FormData();
    txt.append("archivo", new File(["hola"], "nota.txt", { type: "text/plain" }));
    expect((await api.comercial.post(`/expedientes/${expId}/adjuntos`, txt)).status).toBe(422);
  });

  test("R06/R07 · la cotización hereda la solicitud y precarga la tarifa de la ruta y el tipo", async () => {
    const r = await api.comercial.post(`/expedientes/${expId}/cotizacion/calculo`, cotizacionMantaCali);
    expect(r.status).toBe(200);
    expect(r.json.valorPropuesto).toBe("1830.00");
    expect(r.json.calculo.total).toBe("2047.09");
    expect(r.json.transitoDias).toBe(7);

    const sinTarifa = await api.comercial.post(`/expedientes/${expId}/cotizacion/calculo`, {
      ...cotizacionMantaCali,
      tipoVehiculoId: 2,
    });
    expect(sinTarifa.json.valorPropuesto).toBeNull();
    expect(sinTarifa.json.valorManual).toBe(true);
    expect(sinTarifa.json.calculo.total).toBeNull();
  });

  test("R08 · ajustar el valor exige cotizacion.ajustar y no cambia la tarifa autorizada", async () => {
    const sinPermiso = await api.operaciones.post(`/expedientes/${expId}/cotizacion/calculo`, {
      ...cotizacionMantaCali,
      valorAjustado: "1750",
    });
    expect(sinPermiso.status).toBe(403);

    const r = await api.comercial.put(`/expedientes/${expId}/cotizacion`, {
      ...cotizacionMantaCali,
      valorAjustado: "1750",
    });
    expect(r.status).toBe(200);
    expect(r.json.cotizacion.numero).toMatch(/^COT-TB\d{4}-001$/);
    expect(r.json.cotizacion.valorPropuesto).toBe("1830.00");
    expect(r.json.cotizacion.valorAjustado).toBe("1750.00");
    expect(
      (await api.comercial.get("/tarifas")).json.filas.find((f: { ruta: { id: number } }) => f.ruta.id === 1).celdas[0]
        .tarifa.valor,
    ).toBe("1830.00");

    const final = await api.comercial.put(`/expedientes/${expId}/cotizacion`, cotizacionMantaCali);
    expect(final.json.cotizacion.total).toBe("2047.09");
  });

  test("R14 · un cambio de tarifa aplica a cotizaciones nuevas; la existente conserva su copia", async () => {
    const r = await api.gerencia.put("/tarifas", {
      rutaId: 1,
      tipoVehiculoId: 1,
      valor: "1900",
      vigenciaDesde: `${hoy().slice(0, 4)}-01-01`,
    });
    expect(r.status).toBe(200);
    const historial = await api.gerencia.get(`/tarifas/${r.json.id}/historial`);
    expect(historial.json[0].valorAnterior).toBe("1830.00");
    expect(historial.json[0].usuario).toBe("Ing. Johann Benítez");

    const recalculo = await api.comercial.put(`/expedientes/${expId}/cotizacion`, cotizacionMantaCali);
    expect(recalculo.json.cotizacion.valorPropuesto).toBe("1830.00");
  });

  test("R11 · no se aprueba antes de enviar la cotización ni sin verificación", async () => {
    const r = await api.operaciones.post(`/expedientes/${expId}/aprobacion`);
    expect(r.status).toBe(422);
    const envio = await api.comercial.post(`/expedientes/${expId}/cotizacion/envio`);
    expect(envio.status).toBe(200);
    expect(envio.json.estado).toBe("COTIZADO");
    expect(envio.json.cotizacion.enviadaEn).toBeTruthy();
    const sinVerificar = await api.operaciones.post(`/expedientes/${expId}/aprobacion`);
    expect(sinVerificar.json.error.codigo).toBe("SIN_VERIFICACION");
  });

  test("las condiciones de la última cotización al cliente se sugieren en la siguiente", async () => {
    const r = await api.comercial.get("/clientes/1/ultimas-condiciones");
    expect(r.json).toMatchObject({ vigenciaDias: 15, formaPago: "Crédito 30 días", estado: "ENVIADA" });
    expect(r.json.numero).toBeTruthy();
    const sinLaMisma = await api.comercial.get(`/clientes/1/ultimas-condiciones?excluir=${expId}`);
    expect(sinLaMisma.json).toBeNull();
  });

  test("R09/R10/R23 · la verificación muestra Cumple, Por confirmar o No cumple por unidad y chofer", async () => {
    const r = await api.operaciones.get(`/expedientes/${expId}/verificacion`);
    expect(r.status).toBe(200);
    const unidad = (placa: string) => r.json.unidades.find((u: { placaTracto: string }) => u.placaTracto === placa);
    const chofer = (nombre: string) => r.json.choferes.find((c: { nombre: string }) => c.nombre.startsWith(nombre));
    expect(unidad("ABC-1234").resultado).toBe("CUMPLE");
    expect(unidad("PBQ8977").resultado).toBe("NO_CUMPLE");
    expect(unidad("PBQ8977").criterios.habilitacion.detalle).toBe("No registrada");
    expect(unidad("HBY0506").criterios.transportista.resultado).toBe("NO_CUMPLE");
    expect(chofer("Carlos").resultado).toBe("CUMPLE");
    expect(chofer("Miguel").resultado).toBe("NO_CUMPLE");
    expect(r.json.requisitos.licenciaMinima).toBe("E");
  });

  test("R11 · el rechazo exige motivo", async () => {
    const r = await api.operaciones.post(`/expedientes/${expId}/rechazo`, { motivo: "  " });
    expect(r.status).toBe(400);
  });

  test("R11 · con unidad Cumple y chofer Apto se aprueba y se registra usuario y fecha", async () => {
    const noElegible = await api.operaciones.put(`/expedientes/${expId}/asignacion`, { unidadId: 2, choferId: 1 });
    expect(noElegible.json.error.codigo).toBe("UNIDAD_NO_ELEGIBLE");
    const asignacion = await api.operaciones.put(`/expedientes/${expId}/asignacion`, { unidadId: 1, choferId: 1 });
    expect(asignacion.status).toBe(200);
    const r = await api.operaciones.post(`/expedientes/${expId}/aprobacion`);
    expect(r.status).toBe(200);
    expect(r.json.estado).toBe("APROBADO");
    expect(r.json.decididoPor.id).toBe(USUARIOS.operaciones);
    expect(r.json.decididoEn).toBeTruthy();
  });

  test("la unidad aprobada queda ocupada para otro viaje en las mismas fechas", async () => {
    const otro = await api.comercial.post("/expedientes", solicitudBase(fechaCargue));
    await api.comercial.put(`/expedientes/${otro.json.id}/cotizacion`, cotizacionMantaCali);
    const r = await api.operaciones.get(`/expedientes/${otro.json.id}/verificacion`);
    const abc = r.json.unidades.find((u: { placaTracto: string }) => u.placaTracto === "ABC-1234");
    expect(abc.criterios.disponibilidad.resultado).toBe("NO_CUMPLE");
  });
});

describe("Reglas de control", () => {
  test("R12 · quien creó la solicitud no la aprueba aunque tenga el permiso", async () => {
    const api2 = await crearApiDePrueba();
    const exp = await api2.asistenteComercial.post("/expedientes", solicitudBase(fechaCargue));
    await api2.asistenteComercial.put(`/expedientes/${exp.json.id}/cotizacion`, cotizacionMantaCali);
    await api2.asistenteComercial.post(`/expedientes/${exp.json.id}/cotizacion/envio`);
    await api2.asistenteOperaciones.put(`/expedientes/${exp.json.id}/asignacion`, { unidadId: 1, choferId: 1 });
    const r = await api2.asistenteOperaciones.post(`/expedientes/${exp.json.id}/aprobacion`);
    expect(r.status).toBe(403);
    expect(r.json.error.codigo).toBe("SEPARACION_FUNCIONES");
    const otro = await api2.operaciones.post(`/expedientes/${exp.json.id}/aprobacion`);
    expect(otro.json.estado).toBe("APROBADO");
  });

  test("R24 · sin tarifa vigente, el valor manual necesita aprobación de Gerencia antes de enviar", async () => {
    const api2 = await crearApiDePrueba();
    const exp = await api2.comercial.post("/expedientes", solicitudBase(fechaCargue, { claseCarga: "GENERAL" }));
    const guardada = await api2.comercial.put(`/expedientes/${exp.json.id}/cotizacion`, {
      ...cotizacionMantaCali,
      tipoVehiculoId: 2,
      valorAjustado: "2100",
    });
    expect(guardada.json.cotizacion.aprobacionManual).toBe("PENDIENTE");
    const envio = await api2.comercial.post(`/expedientes/${exp.json.id}/cotizacion/envio`);
    expect(envio.json.error.codigo).toBe("APROBACION_PENDIENTE");
    const tablero = await api2.gerencia.get("/tablero");
    expect(tablero.json.atencion.valoresManuales).toHaveLength(1);
    await api2.gerencia.post(`/expedientes/${exp.json.id}/cotizacion/valor-manual`, { aprobado: true });
    expect((await api2.comercial.post(`/expedientes/${exp.json.id}/cotizacion/envio`)).json.estado).toBe("COTIZADO");
  });

  test("R13 · una ruta inactiva no aparece para cotizar", async () => {
    const api2 = await crearApiDePrueba();
    await api2.operaciones.post("/rutas/1/estado", { activo: false, motivo: "Frontera cerrada" });
    const activas = await api2.comercial.get("/rutas?activas=true");
    expect(activas.json.map((r: { id: number }) => r.id)).not.toContain(1);
    const exp = await api2.comercial.post("/expedientes", solicitudBase(fechaCargue));
    const r = await api2.comercial.put(`/expedientes/${exp.json.id}/cotizacion`, cotizacionMantaCali);
    expect(r.json.error.codigo).toBe("RUTA_INACTIVA");
  });

  test("R15 · un documento obligatorio vencido deja la unidad fuera de la verificación", async () => {
    const api2 = await crearApiDePrueba();
    const exp = await api2.comercial.post("/expedientes", solicitudBase(fechaCargue));
    await api2.comercial.put(`/expedientes/${exp.json.id}/cotizacion`, cotizacionMantaCali);
    await api2.operaciones.put("/documentos", { tipoDocumentoId: 1, unidadId: 1, vence: sumarDias(hoy(), -1) });
    const r = await api2.operaciones.get(`/expedientes/${exp.json.id}/verificacion`);
    const abc = r.json.unidades.find((u: { placaTracto: string }) => u.placaTracto === "ABC-1234");
    expect(abc.resultado).toBe("NO_CUMPLE");
    expect(abc.criterios.documentos.detalle).toContain("Matrícula");
  });

  test("R01 · el tablero cuenta por estado y busca por expediente, cliente o ruta", async () => {
    const api2 = await crearApiDePrueba();
    await api2.comercial.post("/expedientes", solicitudBase(fechaCargue));
    await api2.asistenteComercial.post("/expedientes", solicitudBase(fechaCargue, { cliente: { id: 2 } }));
    const propio = await api2.comercial.get(`/tablero?creadoPor=${USUARIOS.comercial}`);
    expect(propio.json.expedientes).toHaveLength(1);
    const todo = await api2.gerencia.get("/tablero");
    expect(todo.json.conteos.SOLICITADO).toBe(2);
    expect((await api2.gerencia.get("/tablero?q=novopan")).json.expedientes).toHaveLength(1);
    expect((await api2.gerencia.get("/tablero?q=EXP")).json.expedientes).toHaveLength(2);
  });

  test("R02 · los documentos en su ventana de alerta aparecen con unidad o chofer y fecha", async () => {
    const r = await api.gerencia.get("/tablero");
    const alerta = r.json.atencion.documentosPorVencer.find((d: { tipo: string }) => d.tipo === "Póliza de seguro");
    expect(alerta.titular.nombre).toBe("ABC-1234");
    expect(alerta.vence).toBeTruthy();
  });

  test("R16 · usuario desactivado no entra; sus permisos efectivos muestran el rol de origen", async () => {
    const api2 = await crearApiDePrueba();
    const usuarios = await api2.gerencia.get("/accesos/usuarios");
    const lucia = usuarios.json.find((u: { id: number }) => u.id === USUARIOS.asistente);
    expect(lucia.conflictoFunciones).toBe(true);
    // El hash de la contraseña no sale por la API.
    expect(lucia.claveHash).toBeUndefined();
    expect(lucia.tieneClave).toBe(true);
    expect(lucia.permisosEfectivos.find((p: { codigo: string }) => p.codigo === "solicitud.ver").origen).toEqual([
      "Comercial",
      "Operaciones",
    ]);
    await api2.gerencia.post(`/accesos/usuarios/${USUARIOS.asistente}/estado`, {
      activo: false,
      motivo: "Salió de la empresa",
    });
    const ctx = await api2.asistenteComercial.get("/accesos/contexto");
    expect(ctx.status).toBe(403);
    const entrar = await api2.cruda("/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grant_type: "password",
        username: lucia.correo,
        password: CLAVE_DEMO,
        scope: "rol:COMERCIAL",
      }),
    });
    expect(entrar.status).toBe(403);
    expect(((await entrar.json()) as { error: { codigo: string } }).error.codigo).toBe("USUARIO_INACTIVO");
  });

  test("siempre queda un usuario activo que administra usuarios", async () => {
    const api2 = await crearApiDePrueba();
    const quitarGerencia = await api2.gerencia.put(`/accesos/usuarios/${USUARIOS.gerencia}/roles`, { roles: [1] });
    expect(quitarGerencia.status).toBe(422);
    expect(quitarGerencia.json.error.codigo).toBe("SIN_ADMINISTRADOR");
    const vaciarRol = await api2.gerencia.put("/accesos/roles/3", {
      nombre: "Gerencia",
      permisos: ["tablero.ver_todo"],
    });
    expect(vaciarRol.json.error.codigo).toBe("SIN_ADMINISTRADOR");
  });

  test("auditoría registra aprobaciones, tarifas y roles con usuario y fecha", async () => {
    const r = await api.gerencia.get("/auditoria?accion=tarifa");
    expect(r.json[0].accion).toBe("tarifa.cambiar");
    expect(r.json[0].usuario).toBe("Ing. Johann Benítez");
    const aprob = await api.gerencia.get("/auditoria?accion=solicitud.aprobar");
    expect(aprob.json).toHaveLength(1);
  });

  test("sin token la API rechaza la llamada", async () => {
    const r = await api.llamar("GET", "/tablero", null, null);
    expect(r.status).toBe(401);
    expect(r.json.error.codigo).toBe("SIN_TOKEN");
  });
});
