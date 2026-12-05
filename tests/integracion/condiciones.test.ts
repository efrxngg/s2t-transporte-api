import { beforeAll, describe, expect, test } from "bun:test";
import { hoy, sumarDias } from "../../src/Contexts/Shared/domain/Fecha";
import { crearApiDePrueba, solicitudBase } from "../helpers";

let api: Awaited<ReturnType<typeof crearApiDePrueba>>;
const fechaCargue = sumarDias(hoy(), 15);
const ids: Record<string, number> = {};

beforeAll(async () => {
  api = await crearApiDePrueba();
  for (const c of (await api.gerencia.get("/condiciones-pago")).json) ids[c.nombre] = c.id;
});

const cotizar = (expId: number, extra: Record<string, unknown> = {}) =>
  api.comercial.post(`/expedientes/${expId}/cotizacion/calculo`, {
    rutaId: 1,
    tipoVehiculoId: 1,
    lineas: [],
    ...extra,
  });

describe("Condiciones de pago", () => {
  test("el catálogo trae las condiciones de partida y Gerencia agrega otras sin repetir", async () => {
    expect(Object.keys(ids)).toEqual(
      expect.arrayContaining(["Contado", "Crédito 15 días", "Crédito 30 días", "50 % anticipo y 50 % contra entrega"]),
    );
    const nueva = await api.gerencia.post("/condiciones-pago", {
      nombre: "Crédito 60 días",
      dias: 60,
      recargoPorcentaje: "3",
      codigoSri: "20",
    });
    expect(nueva.status).toBe(201);
    expect(nueva.json).toMatchObject({ dias: 60, recargoPorcentaje: "3.00" });
    ids["Crédito 60 días"] = nueva.json.id;
    const repetida = await api.gerencia.post("/condiciones-pago", { nombre: "crédito 60 días", dias: 60 });
    expect(repetida.status).toBe(409);
  });

  test("un prospecto nuevo solo tiene contado o anticipo; el crédito pasa por Gerencia", async () => {
    const exp = await api.comercial.post(
      "/expedientes",
      solicitudBase(fechaCargue, {
        cliente: {
          nuevo: {
            razonSocial: "Cliente Contado S.A.",
            identificacion: "1799999999101",
            contacto: "Ana",
            telefono: "0999123456",
            correo: "ana@contado.test",
          },
        },
      }),
    );
    const contado = await cotizar(exp.json.id, { condicionPagoId: ids.Contado });
    expect(contado.json.excepcionPago).toBeNull();
    const opciones = contado.json.opcionesPago as { nombre: string; permitida: boolean }[];
    expect(opciones.find((o) => o.nombre === "Crédito 30 días")?.permitida).toBe(false);

    const credito = await api.comercial.put(`/expedientes/${exp.json.id}/cotizacion`, {
      rutaId: 1,
      tipoVehiculoId: 1,
      lineas: [],
      condicionPagoId: ids["Crédito 30 días"],
    });
    expect(credito.json.cotizacion).toMatchObject({ formaPago: "Crédito 30 días", aprobacionManual: "PENDIENTE" });
    expect(credito.json.cotizacion.excepcionPago).toContain("no tiene autorizado");

    // Con el crédito autorizado en su ficha ya no hace falta aprobación.
    await api.gerencia.put(`/clientes/${exp.json.cliente.id}/condiciones-pago`, {
      condicionesPagoIds: [ids["Crédito 30 días"]],
    });
    const autorizado = await api.comercial.put(`/expedientes/${exp.json.id}/cotizacion`, {
      rutaId: 1,
      tipoVehiculoId: 1,
      lineas: [],
      condicionPagoId: ids["Crédito 30 días"],
    });
    expect(autorizado.json.cotizacion).toMatchObject({ excepcionPago: null, aprobacionManual: null });
  });

  test("si la ruta solo admite contado, el crédito es una excepción aunque el cliente lo tenga", async () => {
    const ruta = (await api.gerencia.get("/rutas")).json.find((r: { id: number }) => r.id === 1);
    await api.gerencia.put("/rutas/1", { ...ruta, condicionesPagoIds: [ids.Contado] });
    const exp = await api.comercial.post("/expedientes", solicitudBase(fechaCargue));
    const r = await cotizar(exp.json.id, { condicionPagoId: ids["Crédito 30 días"] });
    expect(r.json.excepcionPago).toBe("la ruta no admite crédito 30 días");
    expect(r.json.requiereAprobacion).toBe(true);
    await api.gerencia.put("/rutas/1", { ...ruta, condicionesPagoIds: [] });
  });

  test("el recargo financiero de la condición se suma al subtotal", async () => {
    await api.gerencia.put(`/clientes/1/condiciones-pago`, { condicionesPagoIds: [ids["Crédito 60 días"]] });
    const exp = await api.comercial.post("/expedientes", solicitudBase(fechaCargue));
    const r = await cotizar(exp.json.id, { condicionPagoId: ids["Crédito 60 días"] });
    expect(r.json.calculo.recargo).toBe("54.90");
    expect(r.json.calculo.subtotal).toBe("1884.90");
  });

  test("sin forma de pago la cotización se guarda, pero no se envía", async () => {
    const exp = await api.comercial.post("/expedientes", solicitudBase(fechaCargue));
    const r = await api.comercial.put(`/expedientes/${exp.json.id}/cotizacion`, {
      rutaId: 1,
      tipoVehiculoId: 1,
      lineas: [],
    });
    expect(r.status).toBe(200);
    const calculo = await cotizar(exp.json.id);
    expect(calculo.json.faltantes.join(" ")).toContain("Elija la forma de pago");
    const envio = await api.comercial.post(`/expedientes/${exp.json.id}/cotizacion/envio`);
    expect(envio.json.error.codigo).toBe("FORMA_PAGO_OBLIGATORIA");
  });

  test("una forma de pago escrita que no está en el catálogo no se acepta", async () => {
    const exp = await api.comercial.post("/expedientes", solicitudBase(fechaCargue));
    const r = await api.comercial.put(`/expedientes/${exp.json.id}/cotizacion`, {
      rutaId: 1,
      tipoVehiculoId: 1,
      lineas: [],
      formaPago: "Trueque",
    });
    expect(r.json.error.codigo).toBe("FORMA_PAGO_DESCONOCIDA");
  });
});

describe("Vigencia de la oferta y tránsito", () => {
  test("la vigencia no pasa del máximo de Gerencia ni del vencimiento de la ruta", async () => {
    const exp = await api.comercial.post("/expedientes", solicitudBase(fechaCargue));
    const largo = await api.comercial.put(`/expedientes/${exp.json.id}/cotizacion`, {
      rutaId: 1,
      tipoVehiculoId: 1,
      lineas: [],
      vigenciaDias: 40,
    });
    expect(largo.json.error.codigo).toBe("VIGENCIA_EXCEDIDA");

    await api.gerencia.put("/ofertas/vigencia", { vigenciaPorDefecto: 10, vigenciaMaxima: 20 });
    const ruta = (await api.gerencia.get("/rutas")).json.find((r: { id: number }) => r.id === 1);
    await api.gerencia.put("/rutas/1", { ...ruta, vigenciaHasta: sumarDias(hoy(), 5) });
    const r = await cotizar(exp.json.id);
    expect(r.json.vigencia).toMatchObject({ porDefecto: 5, maxima: 5 });
    expect(r.json.vigencia.motivo).toContain("la ruta vence");
    // La fecha de cargue (en 15 días) cae después de que vence la ruta: se avisa.
    expect(r.json.faltantes.join(" ")).toContain("posterior al vencimiento de la ruta");
    await api.gerencia.put("/rutas/1", { ...ruta, vigenciaHasta: null });
    await api.gerencia.put("/ofertas/vigencia", { vigenciaPorDefecto: 15, vigenciaMaxima: 30 });
  });

  test("el tránsito sale de la ruta aunque Comercial envíe otro", async () => {
    const exp = await api.comercial.post("/expedientes", solicitudBase(fechaCargue));
    const r = await api.comercial.put(`/expedientes/${exp.json.id}/cotizacion`, {
      rutaId: 1,
      tipoVehiculoId: 1,
      lineas: [],
      transitoDias: 30,
    });
    expect(r.json.cotizacion.transitoDias).toBe(7);
  });

  test("Gerencia no deja una vigencia sugerida mayor que la máxima", async () => {
    const r = await api.gerencia.put("/ofertas/vigencia", { vigenciaPorDefecto: 40, vigenciaMaxima: 30 });
    expect(r.json.error.codigo).toBe("VIGENCIA_INVALIDA");
  });
});
