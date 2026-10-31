import {
  type DatosVerificacion,
  estadoDocumento,
  rangoLicencia,
} from "../../../Parametros/Shared/application/ParametrosFacade";
import { dec } from "../../../Shared/domain/Dinero";
import { maxFecha } from "../../../Shared/domain/Fecha";
import { fechaTexto, numeroTexto } from "../../../Shared/domain/Texto";

// Cómo decide la verificación (PRD, «Modelo flexible»):
// Cumple si pasa todo; No cumple si falla una regla; Por confirmar si falta un dato.
// Un dato vacío nunca cuenta como cumplido.

export type Resultado = "CUMPLE" | "POR_CONFIRMAR" | "NO_CUMPLE";
export type ResultadoCriterio = Resultado | "NO_APLICA";
export type Criterio = { resultado: ResultadoCriterio; detalle: string };

export type CargaAVerificar = {
  pesoKg: string;
  volumenM3: string;
  claseCarga: string;
  internacional: boolean;
  fechaCargue: string;
  tipoVehiculoId: number;
  /** Días de tránsito de la cotización; con ellos se decide si hace falta auxiliar. */
  transitoDias?: number;
};

/** Unidades y choferes ya comprometidos en otros expedientes aprobados que se cruzan en fecha. */
export type Ocupacion = { unidades: Map<number, string>; choferes: Map<number, string> };

const CODIGO_HABILITACION = "HABILITACION_CAN";
const CODIGO_LICENCIA = "LICENCIA";
const CODIGO_BASC = "BASC";

export function combinar(criterios: ResultadoCriterio[]): Resultado {
  if (criterios.includes("NO_CUMPLE")) return "NO_CUMPLE";
  if (criterios.includes("POR_CONFIRMAR")) return "POR_CONFIRMAR";
  return "CUMPLE";
}

const cumple = (detalle: string): Criterio => ({ resultado: "CUMPLE", detalle });
const noCumple = (detalle: string): Criterio => ({ resultado: "NO_CUMPLE", detalle });
const porConfirmar = (detalle: string): Criterio => ({ resultado: "POR_CONFIRMAR", detalle });
const noAplica = (detalle = "No aplica"): Criterio => ({ resultado: "NO_APLICA", detalle });

type Transportista = DatosVerificacion["transportistas"][number];

function criterioTransportista(t: Transportista | undefined): Criterio {
  if (!t) return porConfirmar("Sin transportista");
  if (!t.activo) return noCumple(`${t.razonSocial} está desactivado`);
  if (t.tipo === "PROPIO") return cumple("Flota propia");
  if (t.estado === "APROBADO") return cumple(`Tercero aprobado · ${t.razonSocial}`);
  return noCumple(`Tercero ${t.estado === "SUSPENDIDO" ? "suspendido" : "en calificación"} · ${t.razonSocial}`);
}

function criterioDocumento(
  datos: DatosVerificacion,
  codigo: string,
  titular: { unidadId?: number; choferId?: number },
  referencia: string,
  hoy: string,
  faltante: Criterio,
): Criterio {
  const tipo = datos.tiposDocumento.find((t) => t.codigo === codigo);
  if (!tipo) return porConfirmar("Tipo de documento no configurado");
  const doc = datos.documentos.find(
    (d) =>
      d.tipoDocumentoId === tipo.id &&
      (titular.unidadId ? d.unidadId === titular.unidadId : d.choferId === titular.choferId),
  );
  const estado = estadoDocumento(tipo, doc, referencia, hoy);
  const numero = doc?.numero ? `${doc.numero} · ` : "";
  if (estado === "FALTANTE") return faltante;
  if (estado === "SIN_FECHA") return porConfirmar(`${numero}sin fecha de vencimiento`);
  if (estado === "VENCIDO") return noCumple(`${numero}vencido el ${fechaTexto(doc?.vence)}`);
  return cumple(`${numero}vence ${fechaTexto(doc?.vence)}`);
}

function criterioDocumentos(
  datos: DatosVerificacion,
  aplicaA: "UNIDAD" | "CHOFER",
  titular: { unidadId?: number; choferId?: number },
  internacional: boolean,
  referencia: string,
  hoy: string,
  excluir: string[],
  adicionales: number[] = [],
): Criterio {
  const tipos = datos.tiposDocumento.filter(
    (t) =>
      t.aplicaA === aplicaA &&
      !excluir.includes(t.codigo ?? "") &&
      ((t.obligatorio && (!t.soloInternacional || internacional)) || adicionales.includes(t.id)),
  );
  if (!tipos.length) return noAplica("Sin documentos obligatorios");
  const vencidos: string[] = [];
  const faltantes: string[] = [];
  for (const tipo of tipos) {
    const doc = datos.documentos.find(
      (d) =>
        d.tipoDocumentoId === tipo.id &&
        (titular.unidadId ? d.unidadId === titular.unidadId : d.choferId === titular.choferId),
    );
    const estado = estadoDocumento(tipo, doc, referencia, hoy);
    if (estado === "VENCIDO") vencidos.push(`${tipo.nombre} (${fechaTexto(doc?.vence)})`);
    if (estado === "FALTANTE" || estado === "SIN_FECHA") faltantes.push(tipo.nombre);
  }
  if (vencidos.length) return noCumple(`Vencidos: ${vencidos.join(", ")}`);
  if (faltantes.length) return porConfirmar(`Sin dato: ${faltantes.join(", ")}`);
  return cumple("Vigentes");
}

export function evaluarUnidades(datos: DatosVerificacion, carga: CargaAVerificar, ocupacion: Ocupacion, hoy: string) {
  const referencia = maxFecha(hoy, carga.fechaCargue);
  const tipoCotizado = datos.tiposVehiculo.find((t) => t.id === carga.tipoVehiculoId);
  const peso = dec(carga.pesoKg);
  const volumen = dec(carga.volumenM3);

  return datos.unidades.map((u) => {
    const tipo = datos.tiposVehiculo.find((t) => t.id === u.tipoVehiculoId);
    const transportista = datos.transportistas.find((t) => t.id === u.transportistaId);

    const capacidad: Criterio =
      u.capacidadKg == null
        ? porConfirmar("Sin capacidad registrada")
        : dec(u.capacidadKg).gte(peso)
          ? cumple(`${numeroTexto(u.capacidadKg)} kg`)
          : noCumple(`${numeroTexto(u.capacidadKg)} kg no alcanza para ${numeroTexto(carga.pesoKg)} kg`);

    const volUnidad = u.volumenM3 ?? tipo?.volumenM3 ?? null;
    const volumenCrit: Criterio =
      volUnidad == null
        ? porConfirmar("Sin volumen registrado")
        : dec(volUnidad).gte(volumen)
          ? cumple(`${numeroTexto(volUnidad)} m³`)
          : noCumple(`${numeroTexto(volUnidad)} m³ no alcanza para ${numeroTexto(carga.volumenM3)} m³`);

    const carroceria: Criterio = !tipo
      ? porConfirmar("Sin tipo de unidad")
      : !tipoCotizado || tipo.carroceria === tipoCotizado.carroceria
        ? cumple(tipo.carroceria)
        : noCumple(`${tipo.carroceria}; la cotización pide ${tipoCotizado.carroceria}`);

    const clase: Criterio = !tipo
      ? porConfirmar("Sin tipo de unidad")
      : tipo.clasesPermitidas.includes(carga.claseCarga)
        ? cumple("Clase de carga permitida")
        : noCumple(`El tipo ${tipo.nombre} no admite carga ${carga.claseCarga.toLowerCase()}`);

    let habilitacion: Criterio = noAplica("Ruta nacional");
    if (carga.internacional) {
      if (tipo && !tipo.habilitableInternacional) habilitacion = noCumple("Solo nacional");
      else
        habilitacion = criterioDocumento(
          datos,
          CODIGO_HABILITACION,
          { unidadId: u.id },
          referencia,
          hoy,
          noCumple("No registrada"),
        );
    }

    const documentos = criterioDocumentos(datos, "UNIDAD", { unidadId: u.id }, carga.internacional, referencia, hoy, [
      CODIGO_HABILITACION,
    ]);

    const ocupada = ocupacion.unidades.get(u.id);
    const disponibilidad = ocupada ? noCumple(`Asignada a ${ocupada}`) : cumple("Disponible");

    const criterios = {
      transportista: criterioTransportista(transportista),
      capacidad,
      volumen: volumenCrit,
      carroceria,
      claseCarga: clase,
      habilitacion,
      documentos,
      disponibilidad,
    };
    const resultado = combinar(Object.values(criterios).map((c) => c.resultado));
    return {
      unidadId: u.id,
      placaTracto: u.placaTracto,
      placaRemolque: u.placaRemolque,
      descripcion: [
        [u.marca, u.modelo, u.anio].filter(Boolean).join(" "),
        [u.remolqueMarca, u.remolqueAnio].filter(Boolean).join(" "),
        u.contenedorNumero ? `contenedor ${u.contenedorNumero}` : null,
        tipo?.nombre,
      ]
        .filter(Boolean)
        .join(" · "),
      habilitacionCan: u.habilitacionCan,
      flota: transportista
        ? { tipo: transportista.tipo, razonSocial: transportista.razonSocial, estado: transportista.estado }
        : null,
      criterios,
      resultado,
      seleccionable: resultado !== "NO_CUMPLE",
    };
  });
}

type Regla = DatosVerificacion["reglas"][number];

/** La regla más específica para el tipo de equipo y la clase de carga; con empate, la más exigente. */
export function reglaAplicable(reglas: Regla[], tipoVehiculoId: number, claseCarga: string): Regla | null {
  const candidatas = reglas
    .filter(
      (r) =>
        (r.tipoVehiculoId == null || r.tipoVehiculoId === tipoVehiculoId) &&
        (r.claseCarga == null || r.claseCarga === claseCarga),
    )
    .map((r) => ({
      r,
      especificidad: (r.tipoVehiculoId != null ? 2 : 0) + (r.claseCarga != null ? 1 : 0),
    }))
    .sort(
      (a, b) =>
        b.especificidad - a.especificidad || rangoLicencia(b.r.licenciaMinima) - rangoLicencia(a.r.licenciaMinima),
    );
  return candidatas[0]?.r ?? null;
}

export function evaluarChoferes(datos: DatosVerificacion, carga: CargaAVerificar, ocupacion: Ocupacion, hoy: string) {
  const referencia = maxFecha(hoy, carga.fechaCargue);
  const regla = reglaAplicable(datos.reglas, carga.tipoVehiculoId, carga.claseCarga);

  return datos.choferes.map((c) => {
    const transportista = datos.transportistas.find((t) => t.id === c.transportistaId);

    let licencia: Criterio;
    if (!regla) licencia = porConfirmar("Sin regla de calificación para esta carga");
    else if (!c.licenciaCategoria) licencia = porConfirmar("Sin categoría de licencia");
    else if (rangoLicencia(c.licenciaCategoria) < rangoLicencia(regla.licenciaMinima))
      licencia = noCumple(`Tipo ${c.licenciaCategoria}; la carga pide ${regla.licenciaMinima}`);
    else licencia = cumple(`Tipo ${c.licenciaCategoria}${c.licenciaNumero ? ` · ${c.licenciaNumero}` : ""}`);

    const vigencia = criterioDocumento(
      datos,
      CODIGO_LICENCIA,
      { choferId: c.id },
      referencia,
      hoy,
      porConfirmar("Sin dato"),
    );
    const basc = criterioDocumento(datos, CODIGO_BASC, { choferId: c.id }, referencia, hoy, porConfirmar("Sin dato"));

    let experiencia: Criterio = noAplica("La regla no pide experiencia");
    if (regla?.experienciaMinimaAnios != null) {
      if (c.experienciaAnios == null) experiencia = porConfirmar("Sin dato");
      else if (c.experienciaAnios < regla.experienciaMinimaAnios)
        experiencia = noCumple(`${c.experienciaAnios} años; la regla pide ${regla.experienciaMinimaAnios}`);
      else experiencia = cumple(`${c.experienciaAnios} años`);
    }

    const documentos = criterioDocumentos(
      datos,
      "CHOFER",
      { choferId: c.id },
      carga.internacional,
      referencia,
      hoy,
      [CODIGO_LICENCIA, CODIGO_BASC],
      regla?.documentosRequeridos ?? [],
    );

    const ocupado = ocupacion.choferes.get(c.id);
    const disponibilidad = ocupado ? noCumple(`Asignado a ${ocupado}`) : cumple("Disponible");

    const criterios = {
      transportista: criterioTransportista(transportista),
      licencia,
      vigencia,
      basc,
      experiencia,
      documentos,
      disponibilidad,
    };
    const resultado = combinar(Object.values(criterios).map((x) => x.resultado));
    return {
      choferId: c.id,
      nombre: c.nombre,
      documento: c.documento,
      licenciaNumero: c.licenciaNumero,
      licenciaCategoria: c.licenciaCategoria,
      flota: transportista
        ? { tipo: transportista.tipo, razonSocial: transportista.razonSocial, estado: transportista.estado }
        : null,
      criterios,
      resultado,
      seleccionable: resultado !== "NO_CUMPLE",
    };
  });
}

export function requisitosDeLaCarga(carga: CargaAVerificar, datos: DatosVerificacion) {
  const tipo = datos.tiposVehiculo.find((t) => t.id === carga.tipoVehiculoId);
  const regla = reglaAplicable(datos.reglas, carga.tipoVehiculoId, carga.claseCarga);
  return {
    pesoKg: carga.pesoKg,
    volumenM3: carga.volumenM3,
    claseCarga: carga.claseCarga,
    carroceria: tipo?.carroceria ?? null,
    tipoVehiculo: tipo?.nombre ?? null,
    internacional: carga.internacional,
    fechaCargue: carga.fechaCargue,
    licenciaMinima: regla?.licenciaMinima ?? null,
    auxiliarDesdeHoras: regla?.auxiliarDesdeHoras ?? null,
    requiereAuxiliar: requiereAuxiliar(regla, carga.transitoDias),
  };
}

/** El auxiliar es obligatorio cuando las horas de tránsito superan las de la regla (R28). */
export function requiereAuxiliar(regla: Regla | null, transitoDias: number | undefined): boolean {
  if (regla?.auxiliarDesdeHoras == null || transitoDias == null) return false;
  return transitoDias * 24 > regla.auxiliarDesdeHoras;
}
