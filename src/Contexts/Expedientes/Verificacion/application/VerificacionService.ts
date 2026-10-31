import { and, eq, ne } from "drizzle-orm";
import type { ParametrosFacade } from "../../../Parametros/Shared/application/ParametrosFacade";
import type { Auditoria } from "../../../Shared/application/Auditoria";
import type { Actor } from "../../../Shared/domain/Actor";
import { Conflicto, NoEncontrado, ReglaIncumplida } from "../../../Shared/domain/errors";
import { ahora, hoy, sumarDias } from "../../../Shared/domain/Fecha";
import type { Db } from "../../../Shared/infrastructure/persistence/db";
import { asignaciones, cotizaciones, expedientes, solicitudes } from "../../Shared/infrastructure/schema";
import type { ExpedientesService } from "../../Solicitudes/application/ExpedientesService";
import {
  type CargaAVerificar,
  evaluarChoferes,
  evaluarUnidades,
  type Ocupacion,
  requisitosDeLaCarga,
} from "../domain/EvaluadorVerificacion";

export class VerificacionService {
  constructor(
    private readonly db: Db,
    private readonly auditoria: Auditoria,
    private readonly expedientes: ExpedientesService,
    private readonly parametros: ParametrosFacade,
  ) {}

  /** Evalúa cada unidad y cada chofer contra lo que pide la carga de este expediente. */
  async evaluar(expedienteId: number) {
    const exp = await this.expedientes.expediente(expedienteId);
    const carga = await this.carga(expedienteId);
    const datos = await this.parametros.datosVerificacion();
    const ocupacion = await this.ocupacion(expedienteId, carga.fechaCargue, carga.transitoDias);
    const fecha = hoy();
    const [asignacion] = await this.db.select().from(asignaciones).where(eq(asignaciones.expedienteId, expedienteId));
    return {
      expediente: { id: exp.id, numero: exp.numero, estado: exp.estado },
      requisitos: requisitosDeLaCarga(carga, datos),
      unidades: evaluarUnidades(datos, carga, ocupacion, fecha),
      choferes: evaluarChoferes(datos, carga, ocupacion, fecha),
      asignacion: asignacion
        ? {
            unidadId: asignacion.unidadId,
            choferId: asignacion.choferId,
            auxiliarId: asignacion.auxiliarId,
            resultadoUnidad: asignacion.resultadoUnidad,
            resultadoChofer: asignacion.resultadoChofer,
            resultadoAuxiliar: asignacion.resultadoAuxiliar,
            verificadoEn: asignacion.verificadoEn,
          }
        : null,
    };
  }

  /** Guarda la unidad y el chofer elegidos con lo que la verificación mostró en ese momento. */
  async asignar(
    actor: Actor,
    expedienteId: number,
    unidadId: number,
    choferId: number,
    auxiliarId: number | null = null,
  ) {
    const exp = await this.expedientes.expediente(expedienteId);
    if (exp.estado !== "SOLICITADO" && exp.estado !== "COTIZADO") {
      throw new ReglaIncumplida("El expediente ya tiene una decisión", "ESTADO_INVALIDO");
    }
    const ev = await this.evaluar(expedienteId);
    const unidad = ev.unidades.find((u) => u.unidadId === unidadId);
    const chofer = ev.choferes.find((c) => c.choferId === choferId);
    if (!unidad) throw new NoEncontrado("Unidad activa", unidadId);
    if (!chofer) throw new NoEncontrado("Chofer activo", choferId);
    if (!unidad.seleccionable)
      throw new ReglaIncumplida(`La unidad ${unidad.placaTracto} no cumple`, "UNIDAD_NO_ELEGIBLE");
    if (!chofer.seleccionable) throw new ReglaIncumplida(`El chofer ${chofer.nombre} no cumple`, "CHOFER_NO_ELEGIBLE");
    let auxiliar: (typeof ev.choferes)[number] | null = null;
    if (auxiliarId != null) {
      if (auxiliarId === choferId) {
        throw new ReglaIncumplida("El auxiliar debe ser otra persona", "AUXILIAR_IGUAL_AL_CHOFER");
      }
      auxiliar = ev.choferes.find((c) => c.choferId === auxiliarId) ?? null;
      if (!auxiliar) throw new NoEncontrado("Chofer activo", auxiliarId);
      if (!auxiliar.seleccionable) {
        throw new ReglaIncumplida(`El auxiliar ${auxiliar.nombre} no cumple`, "AUXILIAR_NO_ELEGIBLE");
      }
    }

    const valores = {
      unidadId,
      choferId,
      resultadoUnidad: unidad.resultado,
      resultadoChofer: chofer.resultado,
      auxiliarId,
      resultadoAuxiliar: auxiliar?.resultado ?? null,
      detalle: { requisitos: ev.requisitos, unidad, chofer, auxiliar },
      verificadoPor: actor.usuarioId,
      verificadoEn: ahora(),
    };
    await this.db.transaction(async (tx) => {
      await tx
        .insert(asignaciones)
        .values({ expedienteId, ...valores })
        .onConflictDoUpdate({ target: asignaciones.expedienteId, set: valores });
      await tx.update(expedientes).set({ actualizadoEn: ahora() }).where(eq(expedientes.id, expedienteId));
      await this.auditoria.registrar(tx, actor, "verificacion.asignar", "expediente", expedienteId, ev.asignacion, {
        unidadId,
        choferId,
        resultadoUnidad: unidad.resultado,
        resultadoChofer: chofer.resultado,
        auxiliarId,
        resultadoAuxiliar: auxiliar?.resultado ?? null,
      });
    });
    return this.expedientes.detalle(expedienteId);
  }

  async carga(expedienteId: number): Promise<CargaAVerificar & { transitoDias: number }> {
    const [solicitud] = await this.db.select().from(solicitudes).where(eq(solicitudes.expedienteId, expedienteId));
    if (!solicitud) throw new NoEncontrado("Solicitud", expedienteId);
    const [cot] = await this.db.select().from(cotizaciones).where(eq(cotizaciones.expedienteId, expedienteId));
    if (!cot) {
      throw new Conflicto(
        "Primero arme la cotización: la verificación usa su ruta y su tipo de vehículo",
        "SIN_COTIZACION",
      );
    }
    return {
      pesoKg: solicitud.pesoKg,
      volumenM3: solicitud.volumenM3,
      claseCarga: solicitud.claseCarga,
      internacional: cot.ruta.servicio === "INTERNACIONAL",
      fechaCargue: solicitud.fechaCargue,
      tipoVehiculoId: cot.tipoVehiculoId,
      transitoDias: cot.transitoDias ?? 1,
    };
  }

  /** Unidades y choferes de otros expedientes aprobados cuyo viaje se cruza con estas fechas. */
  private async ocupacion(expedienteId: number, fechaCargue: string, transitoDias: number): Promise<Ocupacion> {
    const fin = sumarDias(fechaCargue, Math.max(transitoDias, 1));
    const filas = await this.db
      .select({
        numero: expedientes.numero,
        unidadId: asignaciones.unidadId,
        choferId: asignaciones.choferId,
        auxiliarId: asignaciones.auxiliarId,
        fechaCargue: solicitudes.fechaCargue,
        transitoDias: cotizaciones.transitoDias,
      })
      .from(asignaciones)
      .innerJoin(expedientes, eq(expedientes.id, asignaciones.expedienteId))
      .innerJoin(solicitudes, eq(solicitudes.expedienteId, asignaciones.expedienteId))
      .innerJoin(cotizaciones, eq(cotizaciones.expedienteId, asignaciones.expedienteId))
      .where(and(eq(expedientes.estado, "APROBADO"), ne(expedientes.id, expedienteId)));
    const ocupacion: Ocupacion = { unidades: new Map(), choferes: new Map() };
    for (const f of filas) {
      const finOtro = sumarDias(f.fechaCargue, Math.max(f.transitoDias ?? 1, 1));
      if (f.fechaCargue <= fin && fechaCargue <= finOtro) {
        ocupacion.unidades.set(f.unidadId, f.numero);
        ocupacion.choferes.set(f.choferId, f.numero);
        if (f.auxiliarId != null) ocupacion.choferes.set(f.auxiliarId, f.numero);
      }
    }
    return ocupacion;
  }
}
