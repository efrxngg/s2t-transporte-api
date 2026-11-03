import { desc, eq } from "drizzle-orm";
import type { ParametrosFacade } from "../../../Parametros/Shared/application/ParametrosFacade";
import type { Db } from "../../../Shared/infrastructure/persistence/db";
import type { ClientesService } from "../../Clientes/application/ClientesService";
import { asignaciones, clientes, cotizaciones, expedientes, solicitudes } from "../../Shared/infrastructure/schema";

export const ESTADOS = ["SOLICITADO", "COTIZADO", "APROBADO", "RECHAZADO"] as const;
export type Estado = (typeof ESTADOS)[number];

export type FiltroTablero = {
  q?: string;
  estado?: Estado;
  /** Solo las solicitudes de este usuario (rol sin tablero.ver_todo). */
  creadoPor?: number;
};

const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export class TableroService {
  constructor(
    private readonly db: Db,
    private readonly parametros: ParametrosFacade,
    private readonly clientes: ClientesService,
  ) {}

  async resumen(filtro: FiltroTablero) {
    const filas = await this.db
      .select({ exp: expedientes, sol: solicitudes, cli: clientes, cot: cotizaciones, asig: asignaciones })
      .from(expedientes)
      .innerJoin(solicitudes, eq(solicitudes.expedienteId, expedientes.id))
      .innerJoin(clientes, eq(clientes.id, solicitudes.clienteId))
      .leftJoin(cotizaciones, eq(cotizaciones.expedienteId, expedientes.id))
      .leftJoin(asignaciones, eq(asignaciones.expedienteId, expedientes.id))
      .where(filtro.creadoPor ? eq(expedientes.creadoPor, filtro.creadoPor) : undefined)
      .orderBy(desc(expedientes.id));

    const nombres = await this.parametros.nombresUsuarios(filas.map((f) => f.exp.creadoPor));
    // Solicitudes sin cotizar y sin ruta autorizada: la ruta especial empieza en Operaciones.
    const sinRuta = new Set<number>();
    for (const { exp, sol, cot } of filas) {
      if (exp.estado !== "SOLICITADO" || cot) continue;
      const ruta =
        sol.origenId != null && sol.destinoId != null
          ? await this.parametros.rutaEntre(sol.origenId, sol.destinoId)
          : null;
      if (!ruta) sinRuta.add(exp.id);
    }
    const lista = filas.map(({ exp, sol, cli, cot, asig }) => {
      const detalle = asig?.detalle as
        | {
            unidad?: { placaTracto: string; placaRemolque: string | null };
            chofer?: { nombre: string };
            requisitos?: { requiereAuxiliar?: boolean };
          }
        | undefined;
      const auxiliarOk = asig?.auxiliarId
        ? asig.resultadoAuxiliar === "CUMPLE"
        : !detalle?.requisitos?.requiereAuxiliar;
      return {
        id: exp.id,
        numero: exp.numero,
        estado: exp.estado,
        abiertoEn: exp.abiertoEn,
        actualizadoEn: exp.actualizadoEn,
        fechaCargue: sol.fechaCargue,
        creadoPor: { id: exp.creadoPor, nombre: nombres.get(exp.creadoPor) ?? `#${exp.creadoPor}` },
        cliente: { id: cli.id, razonSocial: cli.razonSocial, estado: cli.estado },
        servicio: sol.servicio,
        sinRutaAutorizada: sinRuta.has(exp.id),
        ruta: cot?.ruta.nombre ?? `${sol.origen} → ${sol.destino}`,
        rutaEspecial: cot?.ruta.especial ?? false,
        tipoCarga: sol.tipoCarga,
        pesoKg: sol.pesoKg,
        cotizacion: cot
          ? {
              numero: cot.numero,
              estado: cot.estado,
              total: cot.total,
              aprobacionManual: cot.aprobacionManual,
              // Ruta especial: SIN propuesta, PROPUESTO (lo ve Gerencia) o DEVUELTO a Operaciones.
              recorrido: !cot.ruta.especial
                ? null
                : !cot.recorridoPropuesto
                  ? ("SIN" as const)
                  : cot.recorridoDevueltoNota
                    ? ("DEVUELTO" as const)
                    : ("PROPUESTO" as const),
            }
          : null,
        verificacion: asig
          ? {
              unidad: detalle?.unidad?.placaTracto ?? null,
              remolque: detalle?.unidad?.placaRemolque ?? null,
              chofer: detalle?.chofer?.nombre ?? null,
              resultadoUnidad: asig.resultadoUnidad,
              resultadoChofer: asig.resultadoChofer,
              // Unidad Cumple, chofer Apto y, si la regla lo exige, auxiliar Apto (R11, R28).
              completa: asig.resultadoUnidad === "CUMPLE" && asig.resultadoChofer === "CUMPLE" && auxiliarOk,
            }
          : null,
      };
    });

    const q = filtro.q?.trim() ? normalizar(filtro.q.trim()) : null;
    const buscados = q
      ? lista.filter((e) =>
          [e.numero, e.cliente.razonSocial, e.ruta, e.cotizacion?.numero ?? "", e.verificacion?.unidad ?? ""].some(
            (v) => normalizar(v).includes(q),
          ),
        )
      : lista;

    const conteos = Object.fromEntries(
      ESTADOS.map((s) => [s, buscados.filter((e) => e.estado === s).length]),
    ) as Record<Estado, number>;
    const expedientesFiltrados = filtro.estado ? buscados.filter((e) => e.estado === filtro.estado) : buscados;

    const abiertos = lista.filter((e) => e.estado === "SOLICITADO" || e.estado === "COTIZADO");
    const atencion = {
      porVerificar: abiertos.filter((e) => e.cotizacion && !e.verificacion?.completa),
      porAprobar: abiertos.filter((e) => e.estado === "COTIZADO" && e.verificacion?.completa === true),
      // A Gerencia le llega cuando hay algo que decidir: el valor manual o el recorrido propuesto.
      valoresManuales: abiertos.filter(
        (e) =>
          e.cotizacion?.aprobacionManual === "PENDIENTE" &&
          (e.cotizacion.recorrido == null || e.cotizacion.recorrido === "PROPUESTO"),
      ),
      // A Operaciones: rutas especiales sin recorrido o con el recorrido devuelto por Gerencia.
      recorridosPorDefinir: abiertos.filter(
        (e) =>
          (e.cotizacion == null && e.sinRutaAutorizada) ||
          (e.cotizacion?.aprobacionManual === "PENDIENTE" &&
            (e.cotizacion.recorrido === "SIN" || e.cotizacion.recorrido === "DEVUELTO")),
      ),
      documentosPorVencer: [
        ...(await this.parametros.documentosPorVencer()),
        ...(await this.clientes.documentosPorVencer()),
      ].sort((a, b) => a.vence.localeCompare(b.vence)),
    };

    return { conteos, total: buscados.length, expedientes: expedientesFiltrados, atencion };
  }
}
