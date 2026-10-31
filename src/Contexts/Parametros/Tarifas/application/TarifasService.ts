import { and, asc, desc, eq, gte, isNull, lte, or } from "drizzle-orm";
import type { Auditoria } from "../../../Shared/application/Auditoria";
import type { Actor } from "../../../Shared/domain/Actor";
import { dec, esNumeroPositivo, usd } from "../../../Shared/domain/Dinero";
import { NoEncontrado, ReglaIncumplida } from "../../../Shared/domain/errors";
import { ahora, hoy } from "../../../Shared/domain/Fecha";
import type { Db } from "../../../Shared/infrastructure/persistence/db";
import { impuestos, rutas, tarifaHistorial, tarifas, tiposVehiculo } from "../../Shared/infrastructure/schema";

export type DatosTarifa = {
  rutaId: number;
  tipoVehiculoId: number;
  valor: string;
  vigenciaDesde: string;
  vigenciaHasta: string | null;
};

export type Servicio = "NACIONAL" | "INTERNACIONAL";

export class TarifasService {
  constructor(
    private readonly db: Db,
    private readonly auditoria: Auditoria,
  ) {}

  /** Tarifa vigente para la combinación ruta × tipo de equipo en una fecha. */
  async vigente(rutaId: number, tipoVehiculoId: number, fecha = hoy()) {
    const [tarifa] = await this.db
      .select()
      .from(tarifas)
      .where(
        and(
          eq(tarifas.rutaId, rutaId),
          eq(tarifas.tipoVehiculoId, tipoVehiculoId),
          lte(tarifas.vigenciaDesde, fecha),
          or(isNull(tarifas.vigenciaHasta), gte(tarifas.vigenciaHasta, fecha)),
        ),
      )
      .orderBy(desc(tarifas.vigenciaDesde))
      .limit(1);
    return tarifa ?? null;
  }

  /** Tabla ruta × tipo de vehículo con la tarifa vigente hoy en cada celda. */
  async matriz() {
    const listaRutas = await this.db.select().from(rutas).orderBy(asc(rutas.nombre));
    const tipos = await this.db
      .select()
      .from(tiposVehiculo)
      .where(eq(tiposVehiculo.activo, true))
      .orderBy(asc(tiposVehiculo.id));
    const todas = await this.db.select().from(tarifas).orderBy(desc(tarifas.vigenciaDesde));
    const fecha = hoy();
    return {
      tipos: tipos.map((t) => ({ id: t.id, nombre: t.nombre })),
      filas: listaRutas.map((r) => ({
        ruta: { id: r.id, nombre: r.nombre, servicio: r.servicio, activo: r.activo },
        celdas: tipos.map((t) => {
          const vig = todas.find(
            (x) =>
              x.rutaId === r.id &&
              x.tipoVehiculoId === t.id &&
              x.vigenciaDesde <= fecha &&
              (x.vigenciaHasta == null || x.vigenciaHasta >= fecha),
          );
          return { tipoVehiculoId: t.id, tarifa: vig ?? null };
        }),
      })),
    };
  }

  /** Solo Gerencia la cambia; cada cambio guarda el valor anterior, el usuario y la fecha. */
  async guardar(actor: Actor, datos: DatosTarifa) {
    if (!esNumeroPositivo(datos.valor))
      throw new ReglaIncumplida("La tarifa debe ser mayor que cero", "VALOR_INVALIDO");
    if (datos.vigenciaHasta && datos.vigenciaHasta < datos.vigenciaDesde) {
      throw new ReglaIncumplida("La vigencia termina antes de empezar", "VIGENCIA_INVALIDA");
    }
    const [ruta] = await this.db.select({ id: rutas.id }).from(rutas).where(eq(rutas.id, datos.rutaId));
    if (!ruta) throw new NoEncontrado("Ruta", datos.rutaId);
    const [tipo] = await this.db
      .select({ id: tiposVehiculo.id })
      .from(tiposVehiculo)
      .where(eq(tiposVehiculo.id, datos.tipoVehiculoId));
    if (!tipo) throw new NoEncontrado("Tipo de vehículo", datos.tipoVehiculoId);

    const valor = usd(dec(datos.valor));
    const actual = await this.vigente(datos.rutaId, datos.tipoVehiculoId);
    return this.db.transaction(async (tx) => {
      const cambios = {
        valor,
        vigenciaDesde: datos.vigenciaDesde,
        vigenciaHasta: datos.vigenciaHasta,
        actualizadoPor: actor.usuarioId,
        actualizadoEn: ahora(),
      };
      const [tarifa] = actual
        ? await tx.update(tarifas).set(cambios).where(eq(tarifas.id, actual.id)).returning()
        : await tx
            .insert(tarifas)
            .values({ rutaId: datos.rutaId, tipoVehiculoId: datos.tipoVehiculoId, ...cambios })
            .returning();
      if (!tarifa) throw new Error("No se guardó la tarifa");
      await tx.insert(tarifaHistorial).values({
        tarifaId: tarifa.id,
        valorAnterior: actual?.valor ?? null,
        valorNuevo: valor,
        vigenciaDesde: datos.vigenciaDesde,
        vigenciaHasta: datos.vigenciaHasta,
        usuarioId: actor.usuarioId,
        fecha: ahora(),
      });
      await this.auditoria.registrar(
        tx,
        actor,
        "tarifa.cambiar",
        "tarifa",
        tarifa.id,
        actual
          ? { valor: actual.valor, vigenciaDesde: actual.vigenciaDesde, vigenciaHasta: actual.vigenciaHasta }
          : null,
        { rutaId: datos.rutaId, tipoVehiculoId: datos.tipoVehiculoId, valor, vigenciaDesde: datos.vigenciaDesde },
      );
      return tarifa;
    });
  }

  historial(tarifaId: number) {
    return this.db
      .select()
      .from(tarifaHistorial)
      .where(eq(tarifaHistorial.tarifaId, tarifaId))
      .orderBy(desc(tarifaHistorial.id));
  }

  listarImpuestos() {
    return this.db.select().from(impuestos);
  }

  /** null = el IVA de ese servicio no está definido y no se puede cotizar. */
  async ivaVigente(servicio: Servicio): Promise<string | null> {
    const [fila] = await this.db.select().from(impuestos).where(eq(impuestos.servicio, servicio));
    return fila?.porcentaje ?? null;
  }

  async guardarImpuesto(actor: Actor, servicio: Servicio, porcentaje: string | null) {
    if (porcentaje != null) {
      const n = Number(porcentaje);
      if (Number.isNaN(n) || n < 0 || n > 100)
        throw new ReglaIncumplida("El IVA debe estar entre 0 y 100", "VALOR_INVALIDO");
    }
    const [anterior] = await this.db.select().from(impuestos).where(eq(impuestos.servicio, servicio));
    const valor = porcentaje == null ? null : usd(dec(porcentaje));
    const cambios = { porcentaje: valor, vigenteDesde: hoy(), actualizadoPor: actor.usuarioId, actualizadoEn: ahora() };
    return this.db.transaction(async (tx) => {
      const [fila] = await tx
        .insert(impuestos)
        .values({ servicio, ...cambios })
        .onConflictDoUpdate({ target: impuestos.servicio, set: cambios })
        .returning();
      await this.auditoria.registrar(tx, actor, "impuesto.cambiar", "impuesto", servicio, anterior ?? null, {
        porcentaje: valor,
      });
      return fila;
    });
  }
}
