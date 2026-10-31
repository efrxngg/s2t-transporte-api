import { eq } from "drizzle-orm";
import type { Auditoria } from "../../../Shared/application/Auditoria";
import type { Actor } from "../../../Shared/domain/Actor";
import { Prohibido, ReglaIncumplida } from "../../../Shared/domain/errors";
import { ahora } from "../../../Shared/domain/Fecha";
import type { Db } from "../../../Shared/infrastructure/persistence/db";
import { asignaciones, expedientes } from "../../Shared/infrastructure/schema";
import type { ExpedientesService } from "../../Solicitudes/application/ExpedientesService";
import type { VerificacionService } from "../../Verificacion/application/VerificacionService";

export class AprobacionService {
  constructor(
    private readonly db: Db,
    private readonly auditoria: Auditoria,
    private readonly expedientes: ExpedientesService,
    private readonly verificacion: VerificacionService,
  ) {}

  /**
   * Solo se aprueba con unidad Cumple y chofer Apto, verificados de nuevo al momento de aprobar,
   * y nunca por el usuario que creó la solicitud aunque tenga el permiso.
   */
  async aprobar(actor: Actor, expedienteId: number) {
    const exp = await this.expedientes.expediente(expedienteId);
    if (exp.creadoPor === actor.usuarioId) {
      throw new Prohibido("Nadie aprueba una solicitud que creó (separación de funciones)", "SEPARACION_FUNCIONES");
    }
    if (exp.estado !== "COTIZADO") {
      throw new ReglaIncumplida(
        exp.estado === "SOLICITADO" ? "Primero envíe la cotización al cliente" : "El expediente ya tiene una decisión",
        "ESTADO_INVALIDO",
      );
    }
    const [asignacion] = await this.db.select().from(asignaciones).where(eq(asignaciones.expedienteId, expedienteId));
    if (!asignacion) throw new ReglaIncumplida("Falta verificar el transportista", "SIN_VERIFICACION");

    const ev = await this.verificacion.evaluar(expedienteId);
    const unidad = ev.unidades.find((u) => u.unidadId === asignacion.unidadId);
    const chofer = ev.choferes.find((c) => c.choferId === asignacion.choferId);
    const problemas: string[] = [];
    if (unidad?.resultado !== "CUMPLE")
      problemas.push(`La unidad ${unidad?.placaTracto ?? asignacion.unidadId} no cumple`);
    if (chofer?.resultado !== "CUMPLE")
      problemas.push(`El chofer ${chofer?.nombre ?? asignacion.choferId} no está apto`);
    const auxiliar = asignacion.auxiliarId ? ev.choferes.find((c) => c.choferId === asignacion.auxiliarId) : undefined;
    if (ev.requisitos.requiereAuxiliar && !asignacion.auxiliarId) {
      problemas.push(`la ruta exige conductor auxiliar (más de ${ev.requisitos.auxiliarDesdeHoras} horas de tránsito)`);
    } else if (asignacion.auxiliarId && auxiliar?.resultado !== "CUMPLE") {
      problemas.push(`El auxiliar ${auxiliar?.nombre ?? asignacion.auxiliarId} no está apto`);
    }
    if (problemas.length) {
      throw new ReglaIncumplida(
        `${problemas.join(" y ")}: la solicitud no se puede aprobar`,
        "VERIFICACION_INCOMPLETA",
        {
          unidad: unidad?.criterios,
          chofer: chofer?.criterios,
          auxiliar: auxiliar?.criterios,
        },
      );
    }

    const momento = ahora();
    await this.db.transaction(async (tx) => {
      await tx
        .update(asignaciones)
        .set({
          resultadoUnidad: "CUMPLE",
          resultadoChofer: "CUMPLE",
          resultadoAuxiliar: auxiliar ? "CUMPLE" : null,
          detalle: { requisitos: ev.requisitos, unidad, chofer, auxiliar: auxiliar ?? null },
        })
        .where(eq(asignaciones.id, asignacion.id));
      await tx
        .update(expedientes)
        .set({ estado: "APROBADO", decididoPor: actor.usuarioId, decididoEn: momento, actualizadoEn: momento })
        .where(eq(expedientes.id, expedienteId));
      await this.auditoria.registrar(
        tx,
        actor,
        "solicitud.aprobar",
        "expediente",
        expedienteId,
        { estado: exp.estado },
        {
          estado: "APROBADO",
          unidadId: asignacion.unidadId,
          choferId: asignacion.choferId,
          auxiliarId: asignacion.auxiliarId,
        },
      );
    });
    return this.expedientes.detalle(expedienteId);
  }

  async rechazar(actor: Actor, expedienteId: number, motivo: string) {
    const exp = await this.expedientes.expediente(expedienteId);
    if (exp.estado !== "SOLICITADO" && exp.estado !== "COTIZADO") {
      throw new ReglaIncumplida("El expediente ya tiene una decisión", "ESTADO_INVALIDO");
    }
    if (!motivo.trim()) throw new ReglaIncumplida("El rechazo exige motivo", "MOTIVO_OBLIGATORIO");
    const momento = ahora();
    await this.db.transaction(async (tx) => {
      await tx
        .update(expedientes)
        .set({
          estado: "RECHAZADO",
          motivoRechazo: motivo.trim(),
          decididoPor: actor.usuarioId,
          decididoEn: momento,
          actualizadoEn: momento,
        })
        .where(eq(expedientes.id, expedienteId));
      await this.auditoria.registrar(
        tx,
        actor,
        "solicitud.rechazar",
        "expediente",
        expedienteId,
        { estado: exp.estado },
        {
          estado: "RECHAZADO",
          motivo: motivo.trim(),
        },
      );
    });
    return this.expedientes.detalle(expedienteId);
  }
}
