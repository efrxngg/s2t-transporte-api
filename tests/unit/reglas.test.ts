import { describe, expect, test } from "bun:test";
import { calcularCotizacion } from "../../src/Contexts/Expedientes/Cotizaciones/domain/CalculoCotizacion";
import {
  type CargaAVerificar,
  evaluarChoferes,
  evaluarUnidades,
  reglaAplicable,
} from "../../src/Contexts/Expedientes/Verificacion/domain/EvaluadorVerificacion";
import { estadoDocumento } from "../../src/Contexts/Parametros/Flota/domain/Documentos";
import type { DatosVerificacion } from "../../src/Contexts/Parametros/Shared/application/ParametrosFacade";

const HOY = "2026-10-30";
const sello = {
  actualizadoPor: null,
  actualizadoEn: null,
  motivoEstado: null,
  estadoCambiadoPor: null,
  estadoCambiadoEn: null,
};

function datosBase(): DatosVerificacion {
  return {
    transportistas: [
      {
        id: 1,
        tipo: "PROPIO",
        razonSocial: "Propia",
        ruc: null,
        permisoOperacion: null,
        poliza: null,
        estado: "APROBADO",
        activo: true,
        ...sello,
      },
      {
        id: 2,
        tipo: "TERCERO",
        razonSocial: "Tercero",
        ruc: "1",
        permisoOperacion: null,
        poliza: null,
        estado: "EN_CALIFICACION",
        activo: true,
        ...sello,
      },
    ],
    tiposVehiculo: [
      {
        id: 1,
        nombre: "Furgón",
        carroceria: "Furgón cerrado",
        capacidadKg: null,
        volumenM3: "45.00",
        clasesPermitidas: ["GENERAL", "FRAGIL"],
        habilitableInternacional: true,
        activo: true,
        ...sello,
      },
      {
        id: 2,
        nombre: "Turbo",
        carroceria: "Turbo",
        capacidadKg: null,
        volumenM3: null,
        clasesPermitidas: ["GENERAL"],
        habilitableInternacional: false,
        activo: true,
        ...sello,
      },
    ],
    tiposDocumento: [
      {
        id: 1,
        codigo: "HABILITACION_CAN",
        nombre: "Habilitación CAN",
        aplicaA: "UNIDAD",
        obligatorio: true,
        soloInternacional: true,
        conVencimiento: true,
        diasAlerta: 30,
        orden: 1,
        activo: true,
        ...sello,
      },
      {
        id: 2,
        codigo: "MATRICULA",
        nombre: "Matrícula",
        aplicaA: "UNIDAD",
        obligatorio: true,
        soloInternacional: false,
        conVencimiento: true,
        diasAlerta: 30,
        orden: 2,
        activo: true,
        ...sello,
      },
      {
        id: 3,
        codigo: "LICENCIA",
        nombre: "Licencia",
        aplicaA: "CHOFER",
        obligatorio: true,
        soloInternacional: false,
        conVencimiento: true,
        diasAlerta: 30,
        orden: 3,
        activo: true,
        ...sello,
      },
      {
        id: 4,
        codigo: "BASC",
        nombre: "BASC",
        aplicaA: "CHOFER",
        obligatorio: true,
        soloInternacional: false,
        conVencimiento: true,
        diasAlerta: 30,
        orden: 4,
        activo: true,
        ...sello,
      },
    ],
    unidades: [
      {
        id: 1,
        placaTracto: "OK-1",
        placaRemolque: null,
        marca: null,
        anio: null,
        tipoVehiculoId: 1,
        transportistaId: 1,
        capacidadKg: "29500.00",
        volumenM3: "44.85",
        habilitacionCan: "CHEC",
        gps: "ACTIVO",
        activo: true,
        ...sello,
      },
      {
        id: 2,
        placaTracto: "SIN-CAP",
        placaRemolque: null,
        marca: null,
        anio: null,
        tipoVehiculoId: 1,
        transportistaId: 1,
        capacidadKg: null,
        volumenM3: null,
        habilitacionCan: "CHEC",
        gps: null,
        activo: true,
        ...sello,
      },
      {
        id: 3,
        placaTracto: "TERCERO",
        placaRemolque: null,
        marca: null,
        anio: null,
        tipoVehiculoId: 1,
        transportistaId: 2,
        capacidadKg: "29500.00",
        volumenM3: null,
        habilitacionCan: "CHEC",
        gps: null,
        activo: true,
        ...sello,
      },
      {
        id: 4,
        placaTracto: "SIN-CAN",
        placaRemolque: null,
        marca: null,
        anio: null,
        tipoVehiculoId: 1,
        transportistaId: 1,
        capacidadKg: "29500.00",
        volumenM3: null,
        habilitacionCan: null,
        gps: null,
        activo: true,
        ...sello,
      },
      {
        id: 5,
        placaTracto: "VENCIDA",
        placaRemolque: null,
        marca: null,
        anio: null,
        tipoVehiculoId: 1,
        transportistaId: 1,
        capacidadKg: "29500.00",
        volumenM3: null,
        habilitacionCan: "CHEC",
        gps: null,
        activo: true,
        ...sello,
      },
    ],
    choferes: [
      {
        id: 1,
        nombre: "Apto",
        documento: "1",
        nacionalidad: null,
        licenciaNumero: "E-1",
        licenciaCategoria: "E",
        experienciaAnios: null,
        transportistaId: 1,
        activo: true,
        ...sello,
      },
      {
        id: 2,
        nombre: "Licencia baja",
        documento: "2",
        nacionalidad: null,
        licenciaNumero: "C-1",
        licenciaCategoria: "C",
        experienciaAnios: null,
        transportistaId: 1,
        activo: true,
        ...sello,
      },
      {
        id: 3,
        nombre: "Sin datos",
        documento: "3",
        nacionalidad: null,
        licenciaNumero: null,
        licenciaCategoria: null,
        experienciaAnios: null,
        transportistaId: 1,
        activo: true,
        ...sello,
      },
    ],
    documentos: [
      ...[1, 2, 3, 5].map((unidadId) => ({
        id: unidadId,
        tipoDocumentoId: 1,
        unidadId,
        choferId: null,
        transportistaId: null,
        numero: "CHEC",
        vence: "2027-06-01",
        actualizadoPor: null,
        actualizadoEn: null,
      })),
      ...[1, 2, 3, 4].map((unidadId) => ({
        id: 10 + unidadId,
        tipoDocumentoId: 2,
        unidadId,
        choferId: null,
        transportistaId: null,
        numero: null,
        vence: "2027-06-01",
        actualizadoPor: null,
        actualizadoEn: null,
      })),
      {
        id: 20,
        tipoDocumentoId: 2,
        unidadId: 5,
        choferId: null,
        transportistaId: null,
        numero: null,
        vence: "2026-09-01",
        actualizadoPor: null,
        actualizadoEn: null,
      },
      ...[1, 2].flatMap((choferId) => [
        {
          id: 30 + choferId,
          tipoDocumentoId: 3,
          unidadId: null,
          choferId,
          transportistaId: null,
          numero: null,
          vence: "2027-06-01",
          actualizadoPor: null,
          actualizadoEn: null,
        },
        {
          id: 40 + choferId,
          tipoDocumentoId: 4,
          unidadId: null,
          choferId,
          transportistaId: null,
          numero: null,
          vence: "2027-06-01",
          actualizadoPor: null,
          actualizadoEn: null,
        },
      ]),
    ],
    reglas: [
      {
        id: 1,
        tipoVehiculoId: null,
        claseCarga: null,
        licenciaMinima: "E",
        experienciaMinimaAnios: null,
        documentosRequeridos: [],
        auxiliarDesdeHoras: null,
        activo: true,
        ...sello,
      },
      {
        id: 2,
        tipoVehiculoId: null,
        claseCarga: "PELIGROSA",
        licenciaMinima: "E1",
        experienciaMinimaAnios: null,
        documentosRequeridos: [],
        auxiliarDesdeHoras: null,
        activo: true,
        ...sello,
      },
    ],
  } as unknown as DatosVerificacion;
}

const carga: CargaAVerificar = {
  pesoKg: "2743.39",
  volumenM3: "42",
  claseCarga: "FRAGIL",
  internacional: true,
  fechaCargue: "2026-11-15",
  tipoVehiculoId: 1,
};
const libre = { unidades: new Map<number, string>(), choferes: new Map<number, string>() };

describe("Verificación de unidades (R09, R15, R23, R25)", () => {
  const resultado = (placa: string, c = carga, d = datosBase(), o = libre) =>
    evaluarUnidades(d, c, o, HOY).find((u) => u.placaTracto === placa);

  test("una unidad propia con datos y documentos al día cumple", () => {
    expect(resultado("OK-1")?.resultado).toBe("CUMPLE");
  });

  test("una unidad sin capacidad cargada queda Por confirmar, nunca Cumple", () => {
    const u = resultado("SIN-CAP");
    expect(u?.criterios.capacidad.resultado).toBe("POR_CONFIRMAR");
    expect(u?.resultado).toBe("POR_CONFIRMAR");
    expect(u?.seleccionable).toBe(true);
  });

  test("las unidades de un tercero que no está Aprobado no son elegibles", () => {
    const u = resultado("TERCERO");
    expect(u?.criterios.transportista.resultado).toBe("NO_CUMPLE");
    expect(u?.seleccionable).toBe(false);
  });

  test("una unidad sin habilitación CAN no es elegible en ruta internacional", () => {
    expect(resultado("SIN-CAN")?.criterios.habilitacion.resultado).toBe("NO_CUMPLE");
    expect(resultado("SIN-CAN", { ...carga, internacional: false })?.criterios.habilitacion.resultado).toBe(
      "NO_APLICA",
    );
  });

  test("un documento obligatorio vencido deja la unidad como No cumple", () => {
    const u = resultado("VENCIDA");
    expect(u?.criterios.documentos.resultado).toBe("NO_CUMPLE");
    expect(u?.resultado).toBe("NO_CUMPLE");
  });

  test("la capacidad y el volumen se comparan con el peso y el volumen de la carga", () => {
    expect(resultado("OK-1", { ...carga, pesoKg: "30000" })?.criterios.capacidad.resultado).toBe("NO_CUMPLE");
    expect(resultado("OK-1", { ...carga, volumenM3: "50" })?.criterios.volumen.resultado).toBe("NO_CUMPLE");
  });

  test("la clase de carga debe estar permitida por el tipo", () => {
    expect(resultado("OK-1", { ...carga, claseCarga: "PELIGROSA" })?.criterios.claseCarga.resultado).toBe("NO_CUMPLE");
  });

  test("una unidad asignada a otro viaje aprobado en esas fechas no está disponible", () => {
    const ocupada = { unidades: new Map([[1, "EXP-2026-0009"]]), choferes: new Map() };
    expect(resultado("OK-1", carga, datosBase(), ocupada)?.criterios.disponibilidad.resultado).toBe("NO_CUMPLE");
  });
});

describe("Verificación de choferes (R10, R26)", () => {
  const resultado = (nombre: string, c = carga) =>
    evaluarChoferes(datosBase(), c, libre, HOY).find((x) => x.nombre === nombre);

  test("un chofer con licencia E vigente y BASC es apto para carga general", () => {
    expect(resultado("Apto")?.resultado).toBe("CUMPLE");
  });

  test("un chofer con licencia inferior a la mínima de la regla no cumple", () => {
    expect(resultado("Licencia baja")?.criterios.licencia.resultado).toBe("NO_CUMPLE");
    expect(resultado("Licencia baja")?.resultado).toBe("NO_CUMPLE");
  });

  test("la carga peligrosa exige licencia E1", () => {
    expect(resultado("Apto", { ...carga, claseCarga: "PELIGROSA" })?.criterios.licencia.resultado).toBe("NO_CUMPLE");
  });

  test("un chofer sin datos queda Por confirmar con el dato que falta", () => {
    const c = resultado("Sin datos");
    expect(c?.resultado).toBe("POR_CONFIRMAR");
    expect(c?.criterios.vigencia.detalle).toBe("Sin dato");
    expect(c?.criterios.basc.detalle).toBe("Sin dato");
  });

  test("gana la regla más específica", () => {
    const reglas = datosBase().reglas;
    expect(reglaAplicable(reglas, 1, "PELIGROSA")?.licenciaMinima).toBe("E1");
    expect(reglaAplicable(reglas, 1, "GENERAL")?.licenciaMinima).toBe("E");
  });
});

describe("Documentos y días de alerta", () => {
  const tipo = { id: 1, obligatorio: true, soloInternacional: false, conVencimiento: true, diasAlerta: 30 };
  test("entra en alerta dentro de su ventana y vence antes de la fecha de referencia", () => {
    expect(estadoDocumento(tipo, { vence: "2026-11-20" }, HOY, HOY)).toBe("POR_VENCER");
    expect(estadoDocumento(tipo, { vence: "2027-01-20" }, HOY, HOY)).toBe("VIGENTE");
    expect(estadoDocumento(tipo, { vence: "2026-11-10" }, "2026-11-15", HOY)).toBe("VENCIDO");
    expect(estadoDocumento(tipo, undefined, HOY, HOY)).toBe("FALTANTE");
    expect(estadoDocumento(tipo, { vence: null }, HOY, HOY)).toBe("SIN_FECHA");
  });
});

describe("Cálculo de la cotización", () => {
  test("flete 1.830 más seguro 217,09 con IVA 0 % da USD 2.047,09 (factura 834)", () => {
    const r = calcularCotizacion({
      valorPropuesto: "1830.00",
      valorAjustado: null,
      lineas: [{ descripcion: "Seguro de mercancías", cantidad: "1", valorUnitario: "217.09" }],
      ivaPorcentaje: "0.00",
    });
    expect(r.subtotal).toBe("2047.09");
    expect(r.iva).toBe("0.00");
    expect(r.total).toBe("2047.09");
  });

  test("el valor ajustado reemplaza al propuesto sin tocar la tarifa", () => {
    const r = calcularCotizacion({
      valorPropuesto: "1830.00",
      valorAjustado: "1750.00",
      lineas: [],
      ivaPorcentaje: "15",
    });
    expect(r.flete).toBe("1750.00");
    expect(r.iva).toBe("262.50");
    expect(r.total).toBe("2012.50");
  });

  test("sin flete o sin IVA definido no hay total", () => {
    expect(
      calcularCotizacion({ valorPropuesto: null, valorAjustado: null, lineas: [], ivaPorcentaje: "0" }).total,
    ).toBeNull();
    expect(
      calcularCotizacion({ valorPropuesto: "100", valorAjustado: null, lineas: [], ivaPorcentaje: null }).total,
    ).toBeNull();
  });
});
