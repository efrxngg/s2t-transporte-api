import { eq } from "drizzle-orm";
import type { DatosRuta } from "../../../Parametros/Rutas/application/RutasService";
import {
  type ParametrosFacade,
  paisDelTexto,
  seCotiza,
  servicioEntre,
  vigenteEn,
} from "../../../Parametros/Shared/application/ParametrosFacade";
import type { Auditoria } from "../../../Shared/application/Auditoria";
import type { Actor } from "../../../Shared/domain/Actor";
import { dec, esNumeroPositivo, usd } from "../../../Shared/domain/Dinero";
import { NoEncontrado, Prohibido, ReglaIncumplida } from "../../../Shared/domain/errors";
import { ahora, anio, diasEntre, hoy } from "../../../Shared/domain/Fecha";
import { esMotivo } from "../../../Shared/domain/Validaciones";
import type { Db } from "../../../Shared/infrastructure/persistence/db";
import { numeroCotizacion } from "../../Shared/infrastructure/Numeracion";
import {
  clientes,
  cotizaciones,
  cotizacionLineas,
  expedientes,
  type PuntoRuta,
  type RecorridoPropuesto,
  type RutaCotizada,
  solicitudes,
} from "../../Shared/infrastructure/schema";
import type { ExpedientesService } from "../../Solicitudes/application/ExpedientesService";
import { calcularCotizacion, type LineaCotizacion } from "../domain/CalculoCotizacion";

export type RutaEspecial = {
  origen: string;
  destino: string;
  tramos: string[];
  servicio: "NACIONAL" | "INTERNACIONAL";
  frontera: string | null;
  distanciaKm: number | null;
  // Punto elegido en el mapa para un extremo que no está en el catálogo.
  origenLatitud?: number | null;
  origenLongitud?: number | null;
  destinoLatitud?: number | null;
  destinoLongitud?: number | null;
};

type SolicitudGuardada = typeof solicitudes.$inferSelect;

/** Cuánto tiempo vale el recorrido de una ruta especial: lo decide Gerencia al aprobarla. */
export type VigenciaDelRecorrido = {
  uso: "UNICO" | "VIGENCIA" | "PERMANENTE";
  vigenciaDesde?: string | null;
  vigenciaHasta?: string | null;
};

type RecorridoAprobado = DatosRuta & VigenciaDelRecorrido;

const SIN_RECORRIDO = {
  recorridoPropuesto: null,
  recorridoPropuestoPor: null,
  recorridoPropuestoEn: null,
  recorridoDevueltoNota: null,
  recorridoDevueltoPor: null,
  recorridoDevueltoEn: null,
};

export type DatosCotizacion = {
  rutaId: number | null;
  rutaEspecial: RutaEspecial | null;
  tipoVehiculoId: number;
  valorAjustado: string | null;
  lineas: LineaCotizacion[];
  vigenciaDias: number | null;
  /** Condición de pago del catálogo; sin ella se busca por el nombre en formaPago. */
  condicionPagoId?: number | null;
  formaPago: string | null;
  /** Ya no se escribe: sale de la ruta o del recorrido propuesto por Operaciones. */
  transitoDias?: number | null;
};

const fechaCorta = (f: string) => f.split("-").reverse().join("/");

/** Permisos del rol con que entró el usuario; los resuelve el módulo de accesos. */
export type PermisosDe = (actor: Actor) => Promise<Set<string>>;

export class CotizacionesService {
  constructor(
    private readonly db: Db,
    private readonly auditoria: Auditoria,
    private readonly expedientes: ExpedientesService,
    private readonly parametros: ParametrosFacade,
    private readonly permisosDe: PermisosDe,
  ) {}

  /**
   * Arma la cotización sin guardarla: la cotización hereda la solicitud, toma la tarifa
   * de la tabla ruta × tipo de vehículo y el IVA del tipo de servicio.
   */
  async calcular(actor: Actor, expedienteId: number, datos: DatosCotizacion) {
    const exp = await this.expedientes.expediente(expedienteId);
    const [solicitud] = await this.db.select().from(solicitudes).where(eq(solicitudes.expedienteId, expedienteId));
    if (!solicitud) throw new NoEncontrado("Solicitud", expedienteId);
    const [actual] = await this.db.select().from(cotizaciones).where(eq(cotizaciones.expedienteId, expedienteId));

    if ((datos.rutaId == null) === (datos.rutaEspecial == null)) {
      throw new ReglaIncumplida("Elija una ruta autorizada o describa una ruta especial", "RUTA_OBLIGATORIA");
    }

    const ruta = await this.resolverRuta(datos, actual?.ruta ?? null, solicitud);
    if (ruta.servicio !== solicitud.servicio) {
      throw new ReglaIncumplida(
        ruta.especial
          ? `La ruta ${ruta.nombre} es ${ruta.servicio.toLowerCase()} y la solicitud está como ${solicitud.servicio.toLowerCase()}: corrija la solicitud`
          : `La solicitud es de servicio ${solicitud.servicio.toLowerCase()} y la ruta es ${ruta.servicio.toLowerCase()}`,
        "SERVICIO_DISTINTO",
      );
    }
    // En la ruta especial, el equipo y el flete los propone Operaciones con el recorrido: lo que
    // llegue de Comercial no cuenta. Sin propuesta, el flete queda pendiente.
    const propuesta =
      ruta.especial &&
      actual?.recorridoPropuesto &&
      actual.ruta.tramos[0] === ruta.tramos[0] &&
      actual.ruta.tramos.at(-1) === ruta.tramos.at(-1)
        ? actual.recorridoPropuesto
        : null;
    if (ruta.especial) {
      datos = {
        ...datos,
        tipoVehiculoId: propuesta?.tipoVehiculoId ?? datos.tipoVehiculoId,
        valorAjustado: propuesta?.valorFlete ?? null,
      };
    }
    const tipo = await this.parametros.tipoVehiculo(datos.tipoVehiculoId);
    const mismaCombinacion =
      actual?.ruta.rutaId === ruta.rutaId && actual?.tipoVehiculoId === tipo.id && !ruta.especial;
    if (!tipo.activo && !mismaCombinacion)
      throw new ReglaIncumplida(`El tipo ${tipo.nombre} está inactivo`, "TIPO_INACTIVO");

    // Cada cotización guarda una copia de la tarifa: un cambio posterior solo afecta a las nuevas.
    let tarifaId: number | null = null;
    let valorPropuesto: string | null = null;
    if (mismaCombinacion && actual) {
      tarifaId = actual.tarifaId;
      valorPropuesto = actual.valorPropuesto;
    } else if (ruta.rutaId != null) {
      const tarifa = await this.parametros.tarifaVigente(ruta.rutaId, tipo.id, hoy());
      tarifaId = tarifa?.id ?? null;
      valorPropuesto = tarifa?.valor ?? null;
    }
    const valorManual = valorPropuesto == null;

    let valorAjustado: string | null = null;
    if (datos.valorAjustado != null && datos.valorAjustado !== "") {
      if (!esNumeroPositivo(datos.valorAjustado)) {
        throw new ReglaIncumplida("El valor del flete debe ser mayor que cero", "VALOR_INVALIDO");
      }
      valorAjustado = usd(dec(datos.valorAjustado));
      if (!valorManual && valorAjustado !== valorPropuesto) {
        const permisos = await this.permisosDe(actor);
        if (!permisos.has("cotizacion.ajustar")) {
          throw new Prohibido("Ajustar el valor propuesto requiere el permiso cotizacion.ajustar", "SIN_PERMISO");
        }
      }
      if (!valorManual && valorAjustado === valorPropuesto) valorAjustado = null;
    }

    const ivaPorcentaje =
      actual && actual.ruta.servicio === ruta.servicio && actual.ivaPorcentaje != null
        ? actual.ivaPorcentaje
        : await this.parametros.ivaVigente(ruta.servicio);

    // Forma de pago: las de contado o anticipo valen para todos; las de crédito, solo si Gerencia se
    // las autorizó al cliente. Si la ruta (o el recorrido especial) admite solo algunas, también
    // cuenta. Fuera de eso se puede ofrecer, pero pasa por la aprobación de Gerencia.
    const [cliente] = await this.db.select().from(clientes).where(eq(clientes.id, solicitud.clienteId));
    const rutaCatalogo = ruta.rutaId != null ? await this.parametros.ruta(ruta.rutaId) : null;
    const condiciones = await this.parametros.condicionesPago();
    const admitidas = ruta.especial
      ? (propuesta?.datos.condicionesPagoIds ?? [])
      : (rutaCatalogo?.condicionesPagoIds ?? []);
    const autorizadas = cliente?.condicionesPagoIds ?? [];
    const motivoNoPermitida = (c: (typeof condiciones)[number]) =>
      c.dias > 0 && !autorizadas.includes(c.id)
        ? `${cliente?.razonSocial ?? "El cliente"} no tiene autorizado ${c.nombre.toLowerCase()}`
        : admitidas.length > 0 && !admitidas.includes(c.id)
          ? `la ruta no admite ${c.nombre.toLowerCase()}`
          : null;
    const porNombre = datos.formaPago?.trim().toLowerCase();
    const elegida =
      datos.condicionPagoId != null
        ? condiciones.find((c) => c.id === datos.condicionPagoId)
        : porNombre
          ? condiciones.find((c) => c.nombre.toLowerCase() === porNombre)
          : undefined;
    if (datos.condicionPagoId != null && !elegida) throw new NoEncontrado("Condición de pago", datos.condicionPagoId);
    if (!elegida && porNombre) {
      throw new ReglaIncumplida(
        `«${datos.formaPago}» no es una condición de pago del catálogo`,
        "FORMA_PAGO_DESCONOCIDA",
      );
    }
    if (elegida && !elegida.activo && actual?.condicionPagoId !== elegida.id) {
      throw new ReglaIncumplida(`La condición de pago ${elegida.nombre} no está activa`, "CONDICION_INACTIVA");
    }
    const excepcionPago = elegida ? motivoNoPermitida(elegida) : null;
    const opcionesPago = condiciones
      .filter((c) => c.activo || c.id === elegida?.id)
      .map((c) => {
        const motivo = motivoNoPermitida(c);
        return {
          id: c.id,
          nombre: c.nombre,
          dias: c.dias,
          recargoPorcentaje: c.recargoPorcentaje,
          permitida: !motivo,
          motivo,
        };
      });

    const calculo = calcularCotizacion({
      valorPropuesto,
      valorAjustado,
      lineas: datos.lineas,
      ivaPorcentaje,
      recargoPorcentaje: elegida?.recargoPorcentaje ?? null,
    });
    const requiereAprobacion = valorManual || ruta.especial || excepcionPago != null;

    // Vigencia de la oferta: hasta el máximo de Gerencia y nunca más allá de cuando vencen la ruta
    // o la tarifa con que se cotiza.
    const fechaHoy = hoy();
    const ajustesOferta = await this.parametros.ajustesOferta();
    const tarifaHoy =
      tarifaId && ruta.rutaId != null ? await this.parametros.tarifaVigente(ruta.rutaId, tipo.id) : null;
    const vencimientos = [
      { fecha: rutaCatalogo?.vigenciaHasta ?? null, que: "la ruta" },
      { fecha: tarifaHoy?.vigenciaHasta ?? null, que: "la tarifa" },
    ].filter((v): v is { fecha: string; que: string } => !!v.fecha);
    let maxima = ajustesOferta.vigenciaMaxima;
    let motivoMaxima = "máximo fijado por Gerencia";
    for (const v of vencimientos) {
      const dias = Math.max(1, diasEntre(fechaHoy, v.fecha));
      if (dias < maxima) {
        maxima = dias;
        motivoMaxima = `${v.que} vence el ${fechaCorta(v.fecha)}`;
      }
    }
    const vigencia = {
      porDefecto: Math.min(ajustesOferta.vigenciaPorDefecto, maxima),
      maxima,
      motivo: motivoMaxima,
    };

    const faltantes: string[] = [];
    if (datos.vigenciaDias != null && datos.vigenciaDias > maxima) {
      faltantes.push(`La oferta puede valer hasta ${maxima} días (${motivoMaxima})`);
    }
    for (const v of vencimientos) {
      if (solicitud.fechaCargue > v.fecha) {
        faltantes.push(
          `La fecha de cargue (${fechaCorta(solicitud.fechaCargue)}) es posterior al vencimiento de ${v.que} (${fechaCorta(v.fecha)})`,
        );
      }
    }
    if (!elegida) faltantes.push("Elija la forma de pago: es obligatoria para enviar la cotización");
    if (excepcionPago) {
      faltantes.push(`Forma de pago fuera de lo autorizado (${excepcionPago}): necesita la aprobación de Gerencia`);
    }
    if (calculo.flete == null) {
      faltantes.push(
        ruta.especial
          ? "El equipo y el flete de la ruta especial los propone Operaciones con el recorrido"
          : "Sin tarifa vigente: ingrese el valor manual del flete",
      );
    }
    if (ivaPorcentaje == null) faltantes.push(`El IVA del servicio ${ruta.servicio.toLowerCase()} no está definido`);

    return {
      expediente: { id: exp.id, numero: exp.numero, estado: exp.estado },
      ruta,
      tipoVehiculo: { id: tipo.id, nombre: tipo.nombre, carroceria: tipo.carroceria },
      tarifaId,
      valorPropuesto,
      valorAjustado,
      valorManual,
      requiereAprobacion,
      calculo,
      // El tránsito es dato de Operaciones: el de la ruta o el del recorrido que propuso.
      transitoDias: ruta.especial ? (propuesta?.datos.transitoDias ?? null) : (rutaCatalogo?.transitoDias ?? null),
      condicionPago: elegida
        ? { id: elegida.id, nombre: elegida.nombre, recargoPorcentaje: elegida.recargoPorcentaje }
        : null,
      excepcionPago,
      opcionesPago,
      vigencia,
      faltantes,
    };
  }

  async guardar(actor: Actor, expedienteId: number, datos: DatosCotizacion) {
    const exp = await this.expedientes.expediente(expedienteId);
    if (exp.estado !== "SOLICITADO") {
      throw new ReglaIncumplida(
        "La cotización solo se edita mientras el expediente está Solicitado",
        "ESTADO_INVALIDO",
      );
    }
    const [actual] = await this.db.select().from(cotizaciones).where(eq(cotizaciones.expedienteId, expedienteId));
    if (actual && actual.estado !== "BORRADOR") {
      throw new ReglaIncumplida("La cotización ya se envió al cliente", "ESTADO_INVALIDO");
    }
    const r = await this.calcular(actor, expedienteId, datos);
    if (datos.vigenciaDias != null && datos.vigenciaDias > r.vigencia.maxima) {
      throw new ReglaIncumplida(
        `La oferta puede valer hasta ${r.vigencia.maxima} días (${r.vigencia.motivo})`,
        "VIGENCIA_EXCEDIDA",
      );
    }

    let aprobacionManual: "PENDIENTE" | "APROBADO" | "RECHAZADO" | null = null;
    if (r.requiereAprobacion) {
      const mismoValor =
        actual?.aprobacionManual === "APROBADO" &&
        actual.valorAjustado === r.valorAjustado &&
        JSON.stringify(actual.ruta) === JSON.stringify(r.ruta) &&
        actual.tipoVehiculoId === r.tipoVehiculo.id &&
        actual.condicionPagoId === (r.condicionPago?.id ?? null);
      aprobacionManual = mismoValor ? "APROBADO" : "PENDIENTE";
    }

    const mismaEspecial =
      !!actual?.ruta.especial &&
      r.ruta.especial &&
      actual.ruta.tramos[0] === r.ruta.tramos[0] &&
      actual.ruta.tramos.at(-1) === r.ruta.tramos.at(-1);

    const momento = ahora();
    const valores = {
      ruta: r.ruta,
      tipoVehiculoId: r.tipoVehiculo.id,
      tipoVehiculoNombre: r.tipoVehiculo.nombre,
      tarifaId: r.tarifaId,
      valorPropuesto: r.valorPropuesto,
      valorAjustado: r.valorAjustado,
      valorManual: r.valorManual,
      aprobacionManual,
      ...(aprobacionManual === "APROBADO"
        ? {}
        : { aprobacionManualPor: null, aprobacionManualEn: null, aprobacionManualNota: null }),
      // El recorrido propuesto vale mientras la ruta especial una los mismos extremos.
      ...(mismaEspecial ? {} : SIN_RECORRIDO),
      ivaPorcentaje: r.calculo.ivaPorcentaje,
      subtotal: r.calculo.subtotal,
      iva: r.calculo.iva,
      total: r.calculo.total,
      vigenciaDias: datos.vigenciaDias,
      condicionPagoId: r.condicionPago?.id ?? null,
      formaPago: r.condicionPago?.nombre ?? null,
      recargoPorcentaje: r.condicionPago?.recargoPorcentaje ?? null,
      recargo: r.calculo.recargo,
      excepcionPago: r.excepcionPago,
      transitoDias: r.transitoDias,
      actualizadoEn: momento,
    };

    await this.db.transaction(async (tx) => {
      let cotizacionId: number;
      if (actual) {
        await tx.update(cotizaciones).set(valores).where(eq(cotizaciones.id, actual.id));
        cotizacionId = actual.id;
      } else {
        const numero = await numeroCotizacion(tx, anio(hoy()));
        const [nueva] = await tx
          .insert(cotizaciones)
          .values({
            ...valores,
            expedienteId,
            numero,
            estado: "BORRADOR",
            creadoPor: actor.usuarioId,
            creadoEn: momento,
          })
          .returning();
        if (!nueva) throw new Error("No se creó la cotización");
        cotizacionId = nueva.id;
      }
      await tx.delete(cotizacionLineas).where(eq(cotizacionLineas.cotizacionId, cotizacionId));
      if (r.calculo.lineas.length) {
        await tx
          .insert(cotizacionLineas)
          .values(r.calculo.lineas.map((l, i) => ({ ...l, cotizacionId, orden: i + 1 })));
      }
      await tx.update(expedientes).set({ actualizadoEn: momento }).where(eq(expedientes.id, expedienteId));
      await this.auditoria.registrar(
        tx,
        actor,
        actual ? "cotizacion.editar" : "cotizacion.crear",
        "expediente",
        expedienteId,
        actual ?? null,
        { ...valores, lineas: r.calculo.lineas },
      );
    });
    return this.expedientes.detalle(expedienteId);
  }

  /**
   * Operaciones propone el recorrido real de una ruta especial (localidades del catálogo,
   * paradas, frontera y tránsito). No crea la ruta: queda en la cotización para que Gerencia la
   * apruebe o la devuelva. Proponer de nuevo reemplaza la propuesta y borra la devolución.
   */
  async proponerRecorrido(
    actor: Actor,
    expedienteId: number,
    entrada: DatosRuta & { tipoVehiculoId: number; valorFlete: string },
  ) {
    const cot = await this.especialPendiente(expedienteId);
    const permisos = await this.permisosDe(actor);
    if (!permisos.has("param.rutas.editar")) {
      throw new Prohibido("Proponer el recorrido requiere el permiso param.rutas.editar", "SIN_PERMISO");
    }
    const { tipoVehiculoId, valorFlete, ...datos } = entrada;
    if (!esNumeroPositivo(valorFlete)) {
      throw new ReglaIncumplida("El flete debe ser mayor que cero", "VALOR_INVALIDO");
    }
    const tipo = await this.parametros.tipoVehiculo(tipoVehiculoId);
    if (!tipo.activo) throw new ReglaIncumplida(`El tipo ${tipo.nombre} está inactivo`, "TIPO_INACTIVO");
    const vista = await this.parametros.vistaPreviaRuta({ ...datos, vigenciaDesde: null, vigenciaHasta: null });
    if (vista.servicio !== cot.ruta.servicio) {
      throw new ReglaIncumplida(
        `El recorrido es ${vista.servicio.toLowerCase()} y la cotización es ${cot.ruta.servicio.toLowerCase()}`,
        "SERVICIO_DISTINTO",
      );
    }
    const propuesta: RecorridoPropuesto = {
      datos: {
        origenId: vista.origenId,
        destinoId: vista.destinoId,
        intermedioIds: vista.intermedioIds,
        operacion: vista.operacion,
        distanciaKm: vista.distanciaKm,
        transitoDias: vista.transitoDias,
        paradas: vista.paradas,
        condicionesPagoIds: vista.condicionesPagoIds,
      },
      nombre: vista.nombre,
      tramos: vista.tramos,
      puntos: vista.puntos,
      servicio: vista.servicio,
      frontera: vista.frontera,
      tipoVehiculoId: tipo.id,
      tipoVehiculoNombre: tipo.nombre,
      valorFlete: usd(dec(valorFlete)),
    };
    await this.db.transaction(async (tx) => {
      await tx
        .update(cotizaciones)
        .set({
          ...SIN_RECORRIDO,
          recorridoPropuesto: propuesta,
          recorridoPropuestoPor: actor.usuarioId,
          recorridoPropuestoEn: ahora(),
        })
        .where(eq(cotizaciones.id, cot.id));
      await this.auditoria.registrar(
        tx,
        actor,
        "cotizacion.recorrido.proponer",
        "expediente",
        expedienteId,
        cot.recorridoPropuesto
          ? {
              recorrido: cot.recorridoPropuesto.tramos,
              tipoVehiculo: cot.recorridoPropuesto.tipoVehiculoNombre,
              flete: cot.recorridoPropuesto.valorFlete,
            }
          : null,
        {
          recorrido: propuesta.tramos,
          transitoDias: propuesta.datos.transitoDias,
          tipoVehiculo: propuesta.tipoVehiculoNombre,
          flete: propuesta.valorFlete,
        },
      );
    });
    // Los valores de Operaciones pasan a la cotización (equipo, flete, tránsito y totales).
    await this.guardar(actor, expedienteId, await this.datosActuales(cot, propuesta));
    return this.expedientes.detalle(expedienteId);
  }

  /** Los datos con que se guardó la cotización especial, con lo que propuso Operaciones. */
  private async datosActuales(
    cot: Awaited<ReturnType<CotizacionesService["cotizacion"]>>,
    propuesta: RecorridoPropuesto,
  ): Promise<DatosCotizacion> {
    const lineas = await this.db.select().from(cotizacionLineas).where(eq(cotizacionLineas.cotizacionId, cot.id));
    const t = cot.ruta.tramos;
    const extremo = (i: number) => cot.ruta.puntos?.at(i);
    return {
      rutaId: null,
      rutaEspecial: {
        origen: t[0] ?? "",
        destino: t.at(-1) ?? "",
        tramos: t.slice(1, -1),
        servicio: cot.ruta.servicio,
        frontera: cot.ruta.frontera,
        distanciaKm: propuesta.datos.distanciaKm ?? cot.ruta.distanciaKm,
        origenLatitud: extremo(0)?.latitud ?? null,
        origenLongitud: extremo(0)?.longitud ?? null,
        destinoLatitud: extremo(-1)?.latitud ?? null,
        destinoLongitud: extremo(-1)?.longitud ?? null,
      },
      tipoVehiculoId: propuesta.tipoVehiculoId,
      valorAjustado: propuesta.valorFlete,
      lineas: lineas.map((l) => ({ descripcion: l.descripcion, cantidad: l.cantidad, valorUnitario: l.valorUnitario })),
      vigenciaDias: cot.vigenciaDias,
      condicionPagoId: cot.condicionPagoId,
      formaPago: cot.formaPago,
      transitoDias: propuesta.datos.transitoDias ?? cot.transitoDias,
    };
  }

  /** Gerencia devuelve el recorrido propuesto a Operaciones con el motivo para corregirlo. */
  async devolverRecorrido(actor: Actor, expedienteId: number, motivo: string) {
    const cot = await this.especialPendiente(expedienteId);
    if (!cot.recorridoPropuesto) {
      throw new ReglaIncumplida("No hay un recorrido propuesto que devolver", "RECORRIDO_PENDIENTE");
    }
    if (!motivo.trim()) throw new ReglaIncumplida("La devolución exige un motivo", "MOTIVO_OBLIGATORIO");
    await this.db.transaction(async (tx) => {
      await tx
        .update(cotizaciones)
        .set({ recorridoDevueltoNota: motivo, recorridoDevueltoPor: actor.usuarioId, recorridoDevueltoEn: ahora() })
        .where(eq(cotizaciones.id, cot.id));
      await this.auditoria.registrar(
        tx,
        actor,
        "cotizacion.recorrido.devolver",
        "expediente",
        expedienteId,
        { recorrido: cot.recorridoPropuesto?.tramos },
        { motivo },
      );
    });
    return this.expedientes.detalle(expedienteId);
  }

  /** La cotización del expediente, si es una ruta especial que espera la decisión de Gerencia. */
  private async especialPendiente(expedienteId: number) {
    const exp = await this.expedientes.expediente(expedienteId);
    const cot = await this.cotizacion(expedienteId);
    if (exp.estado !== "SOLICITADO" || cot.estado !== "BORRADOR") {
      throw new ReglaIncumplida("La cotización ya no se puede cambiar", "ESTADO_INVALIDO");
    }
    if (!cot.ruta.especial) throw new ReglaIncumplida("La cotización no es una ruta especial", "RUTA_NO_ESPECIAL");
    if (cot.aprobacionManual !== "PENDIENTE") {
      throw new ReglaIncumplida("La ruta especial ya no espera la aprobación de Gerencia", "ESTADO_INVALIDO");
    }
    return cot;
  }

  /**
   * Gerencia aprueba o rechaza el valor manual. Una ruta especial se aprueba con el recorrido que
   * propuso Operaciones (otra persona) y Gerencia decide cuánto tiempo vale: de un solo uso, solo
   * para este expediente; con vigencia por fechas, o sin vencimiento. Las dos últimas entran al
   * catálogo con la tarifa aprobada para el tipo de vehículo. La cotización pasa a usar ese recorrido.
   */
  async decidirValorManual(
    actor: Actor,
    expedienteId: number,
    aprobado: boolean,
    nota: string | null,
    vigencia: VigenciaDelRecorrido | null = null,
  ) {
    const cot = await this.cotizacion(expedienteId);
    if (cot.aprobacionManual !== "PENDIENTE") {
      throw new ReglaIncumplida("La cotización no tiene un valor manual pendiente de aprobación", "ESTADO_INVALIDO");
    }
    if (!aprobado && !esMotivo(nota ?? "")) {
      throw new ReglaIncumplida(
        "El rechazo exige un motivo de al menos 5 caracteres, con letras",
        "MOTIVO_OBLIGATORIO",
      );
    }
    let recorrido: RecorridoAprobado | null = null;
    if (aprobado && cot.ruta.especial) {
      if (!cot.recorridoPropuesto) {
        throw new ReglaIncumplida(
          "Operaciones todavía no propone el recorrido de la ruta especial",
          "RECORRIDO_PENDIENTE",
        );
      }
      if (cot.recorridoDevueltoNota) {
        throw new ReglaIncumplida(
          "El recorrido se devolvió a Operaciones y espera su corrección",
          "RECORRIDO_DEVUELTO",
        );
      }
      if (cot.recorridoPropuestoPor === actor.usuarioId) {
        throw new Prohibido("Quien propuso el recorrido no puede aprobarlo", "SEPARACION_FUNCIONES");
      }
      if (!vigencia) {
        throw new ReglaIncumplida("Indique cuánto tiempo vale el recorrido", "VIGENCIA_OBLIGATORIA");
      }
      recorrido = { ...cot.recorridoPropuesto.datos, ...vigencia };
    }
    const nueva = recorrido ? await this.crearRecorrido(actor, expedienteId, cot, recorrido) : null;
    await this.db.transaction(async (tx) => {
      await tx
        .update(cotizaciones)
        .set({
          aprobacionManual: aprobado ? "APROBADO" : "RECHAZADO",
          aprobacionManualPor: actor.usuarioId,
          aprobacionManualEn: ahora(),
          aprobacionManualNota: nota,
          // La cotización pasa al recorrido; si no tenía tránsito, toma el del recorrido.
          ...(nueva ? { ruta: nueva.foto, transitoDias: cot.transitoDias ?? nueva.transitoDias } : {}),
        })
        .where(eq(cotizaciones.id, cot.id));
      await this.auditoria.registrar(
        tx,
        actor,
        aprobado ? "cotizacion.valor_manual.aprobar" : "cotizacion.valor_manual.rechazar",
        "expediente",
        expedienteId,
        { aprobacionManual: cot.aprobacionManual, ruta: cot.ruta.nombre },
        {
          valor: cot.valorAjustado,
          ruta: nueva?.foto.nombre ?? cot.ruta.nombre,
          nota,
          recorrido: nueva?.resumen ?? null,
        },
      );
    });
    return this.expedientes.detalle(expedienteId);
  }

  private async crearRecorrido(
    actor: Actor,
    expedienteId: number,
    cot: Awaited<ReturnType<CotizacionesService["cotizacion"]>>,
    recorrido: RecorridoAprobado,
  ) {
    const { uso, ...datos } = recorrido;
    if (uso === "VIGENCIA" && !datos.vigenciaHasta) {
      throw new ReglaIncumplida("Indique hasta cuándo vale el recorrido", "VIGENCIA_OBLIGATORIA");
    }
    const desde = uso === "VIGENCIA" ? (datos.vigenciaDesde ?? hoy()) : null;
    const hasta = uso === "VIGENCIA" ? (datos.vigenciaHasta ?? null) : null;
    // El recorrido debe ser del mismo servicio que la cotización (y que la solicitud).
    const [o, d] = await Promise.all([
      this.parametros.localidad(datos.origenId),
      this.parametros.localidad(datos.destinoId),
    ]);
    const servicio = servicioEntre(o, d);
    if (servicio !== cot.ruta.servicio) {
      throw new ReglaIncumplida(
        `El recorrido es ${servicio.toLowerCase()} y la cotización es ${cot.ruta.servicio.toLowerCase()}`,
        "SERVICIO_DISTINTO",
      );
    }
    const exp = await this.expedientes.expediente(expedienteId);
    const ruta = await this.parametros.crearRuta(
      actor,
      { ...datos, vigenciaDesde: desde, vigenciaHasta: hasta },
      uso === "UNICO" ? { expedienteId, expedienteNumero: exp.numero } : null,
    );
    // Con vigencia o sin vencimiento, la próxima cotización de este recorrido ya tiene tarifa.
    const tarifa =
      uso !== "UNICO" && cot.valorAjustado
        ? await this.parametros.guardarTarifa(actor, {
            rutaId: ruta.id,
            tipoVehiculoId: cot.tipoVehiculoId,
            valor: cot.valorAjustado,
            vigenciaDesde: desde ?? hoy(),
            vigenciaHasta: hasta,
          })
        : null;
    return {
      foto: await this.fotoDeRuta(ruta),
      transitoDias: ruta.transitoDias,
      resumen: {
        rutaId: ruta.id,
        nombre: ruta.nombre,
        uso,
        vigenciaDesde: desde,
        vigenciaHasta: hasta,
        tarifaId: tarifa?.id ?? null,
      },
    };
  }

  /** Enviar deja el expediente en Cotizado y marca la fecha de envío (métrica de tiempo de cotización). */
  async enviar(actor: Actor, expedienteId: number) {
    const cot = await this.cotizacion(expedienteId);
    if (cot.estado !== "BORRADOR") throw new ReglaIncumplida("La cotización ya se envió", "ESTADO_INVALIDO");
    if (cot.total == null) {
      throw new ReglaIncumplida(
        cot.ivaPorcentaje == null ? "El IVA de este servicio no está definido" : "Falta el valor del flete",
        "COTIZACION_INCOMPLETA",
      );
    }
    // La forma de pago es parte de la oferta: sin ella no se envía.
    if (cot.condicionPagoId == null) {
      throw new ReglaIncumplida("Elija la forma de pago antes de enviar la cotización", "FORMA_PAGO_OBLIGATORIA");
    }
    if (cot.aprobacionManual != null && cot.aprobacionManual !== "APROBADO") {
      throw new ReglaIncumplida(
        "El valor manual o la ruta especial necesitan la aprobación de Gerencia antes de enviar",
        "APROBACION_PENDIENTE",
      );
    }
    const momento = ahora();
    await this.db.transaction(async (tx) => {
      await tx
        .update(cotizaciones)
        .set({ estado: "ENVIADA", enviadaPor: actor.usuarioId, enviadaEn: momento, actualizadoEn: momento })
        .where(eq(cotizaciones.id, cot.id));
      await tx
        .update(expedientes)
        .set({ estado: "COTIZADO", actualizadoEn: momento })
        .where(eq(expedientes.id, expedienteId));
      await this.auditoria.registrar(
        tx,
        actor,
        "cotizacion.enviar",
        "expediente",
        expedienteId,
        { estado: "BORRADOR" },
        {
          estado: "ENVIADA",
          numero: cot.numero,
          total: cot.total,
        },
      );
    });
    return this.expedientes.detalle(expedienteId);
  }

  /** La aceptación del cliente se registra con su correo o firma adjunta. */
  async registrarAceptacion(
    actor: Actor,
    expedienteId: number,
    archivo: { nombre: string; mime: string; contenido: ArrayBuffer },
  ) {
    const cot = await this.cotizacion(expedienteId);
    if (cot.estado !== "ENVIADA") {
      throw new ReglaIncumplida("Solo se registra la aceptación de una cotización enviada", "ESTADO_INVALIDO");
    }
    const exp = await this.expedientes.expediente(expedienteId);
    if (exp.estado !== "COTIZADO") throw new ReglaIncumplida("El expediente ya no está Cotizado", "ESTADO_INVALIDO");
    const adjunto = await this.expedientes.adjuntar(actor, expedienteId, "ACEPTACION", archivo);
    const momento = ahora();
    await this.db.transaction(async (tx) => {
      await tx
        .update(cotizaciones)
        .set({ estado: "ACEPTADA", aceptadaPor: actor.usuarioId, aceptadaEn: momento, actualizadoEn: momento })
        .where(eq(cotizaciones.id, cot.id));
      await tx.update(expedientes).set({ actualizadoEn: momento }).where(eq(expedientes.id, expedienteId));
      await this.auditoria.registrar(
        tx,
        actor,
        "cotizacion.aceptar",
        "expediente",
        expedienteId,
        { estado: "ENVIADA" },
        {
          estado: "ACEPTADA",
          adjuntoId: adjunto.id,
        },
      );
    });
    return this.expedientes.detalle(expedienteId);
  }

  private async cotizacion(expedienteId: number) {
    const [cot] = await this.db.select().from(cotizaciones).where(eq(cotizaciones.expedienteId, expedienteId));
    if (!cot) throw new NoEncontrado("Cotización del expediente", expedienteId);
    return cot;
  }

  /**
   * Ubicación de un tramo de la ruta especial: el punto que llegó, la localidad del catálogo con
   * ese nombre o, si es el origen o el destino de la solicitud, el punto que se guardó con ella.
   */
  private async ubicar(
    nombre: string,
    punto: { latitud?: number | null; longitud?: number | null },
    solicitud: SolicitudGuardada,
  ): Promise<PuntoRuta> {
    if (punto.latitud != null && punto.longitud != null) {
      return { nombre, latitud: punto.latitud, longitud: punto.longitud };
    }
    const l = await this.parametros.localidadPorNombre(nombre);
    if (l?.latitud != null && l.longitud != null) return { nombre, latitud: l.latitud, longitud: l.longitud };
    if (nombre === solicitud.origen) {
      return { nombre, latitud: solicitud.origenLatitud, longitud: solicitud.origenLongitud };
    }
    if (nombre === solicitud.destino) {
      return { nombre, latitud: solicitud.destinoLatitud, longitud: solicitud.destinoLongitud };
    }
    return { nombre, latitud: null, longitud: null };
  }

  private async resolverRuta(
    datos: DatosCotizacion,
    anterior: RutaCotizada | null,
    solicitud: SolicitudGuardada,
  ): Promise<RutaCotizada> {
    if (datos.rutaEspecial) {
      const e = datos.rutaEspecial;
      const origen = e.origen.trim();
      const destino = e.destino.trim();
      if (!origen || !destino) throw new ReglaIncumplida("La ruta especial necesita origen y destino");
      // Si se reconocen los países de origen y destino, mandan sobre el servicio que llega.
      const paises = await this.parametros.paisesDelCatalogo();
      const po = paisDelTexto(origen, paises);
      const pd = paisDelTexto(destino, paises);
      const servicio = po && pd ? servicioEntre({ pais: po }, { pais: pd }) : e.servicio;
      const intermedios = e.tramos.map((t) => t.trim()).filter((t) => t && t !== origen && t !== destino);
      const puntos = [
        await this.ubicar(origen, { latitud: e.origenLatitud, longitud: e.origenLongitud }, solicitud),
        ...(await Promise.all(intermedios.map((t) => this.ubicar(t, {}, solicitud)))),
        await this.ubicar(destino, { latitud: e.destinoLatitud, longitud: e.destinoLongitud }, solicitud),
      ];
      return {
        rutaId: null,
        nombre: `${origen} → ${destino}`,
        tramos: [origen, ...intermedios, destino],
        puntos,
        servicio,
        frontera: servicio === "INTERNACIONAL" ? (e.frontera?.trim() ?? null) : null,
        distanciaKm: e.distanciaKm,
        especial: true,
      };
    }
    const ruta = await this.parametros.ruta(datos.rutaId as number);
    // Una ruta que ya no se ofrece (inactiva, fuera de vigencia o de un solo uso de otro
    // expediente) sigue en la cotización que ya la tenía, pero no se elige de nuevo.
    if (anterior?.rutaId !== ruta.id && !seCotiza(ruta, hoy(), solicitud.expedienteId)) {
      if (!ruta.activo) throw new ReglaIncumplida(`La ruta ${ruta.nombre} no está activa`, "RUTA_INACTIVA");
      if (!vigenteEn(ruta, hoy())) {
        throw new ReglaIncumplida(`La ruta ${ruta.nombre} no está vigente hoy`, "RUTA_NO_VIGENTE");
      }
      throw new ReglaIncumplida(
        `La ruta ${ruta.nombre} es el recorrido de ${ruta.expedienteNumero ?? "otro expediente"}`,
        "RUTA_DE_OTRO_EXPEDIENTE",
      );
    }
    return this.fotoDeRuta(ruta);
  }

  /** Copia de la ruta del catálogo tal como se cotiza, con las coordenadas de cada parada. */
  private async fotoDeRuta(ruta: Awaited<ReturnType<ParametrosFacade["ruta"]>>): Promise<RutaCotizada> {
    // Las coordenadas de cada parada se copian del catálogo tal como están al cotizar.
    const ids = [ruta.origenId, ...ruta.intermedioIds, ruta.destinoId];
    const puntos = await Promise.all(
      ruta.tramos.map(async (nombre, i) => {
        const id = ids[i];
        const l = id != null ? await this.parametros.localidad(id) : null;
        return { nombre, latitud: l?.latitud ?? null, longitud: l?.longitud ?? null };
      }),
    );
    return {
      rutaId: ruta.id,
      nombre: ruta.nombre,
      tramos: ruta.tramos,
      puntos,
      servicio: ruta.servicio,
      frontera: ruta.frontera,
      distanciaKm: ruta.distanciaKm,
      especial: false,
    };
  }
}
