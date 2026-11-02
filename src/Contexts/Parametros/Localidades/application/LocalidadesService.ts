import { and, asc, eq, type SQLWrapper, sql } from "drizzle-orm";
import type { Auditoria } from "../../../Shared/application/Auditoria";
import type { Actor } from "../../../Shared/domain/Actor";
import { Conflicto, NoEncontrado, ReglaIncumplida } from "../../../Shared/domain/errors";
import { ahora } from "../../../Shared/domain/Fecha";
import type { Db } from "../../../Shared/infrastructure/persistence/db";
import { localidades } from "../../Shared/infrastructure/schema";
import type { Lugar, TipoLocalidad } from "../domain/Localidad";

export type DatosLocalidad = Lugar & { tipo: TipoLocalidad; latitud: number | null; longitud: number | null };

export class LocalidadesService {
  constructor(
    private readonly db: Db,
    private readonly auditoria: Auditoria,
  ) {}

  listar(soloActivas = false) {
    return this.db
      .select()
      .from(localidades)
      .where(soloActivas ? eq(localidades.activo, true) : undefined)
      .orderBy(asc(localidades.pais), asc(localidades.ciudad));
  }

  async obtener(id: number) {
    const [fila] = await this.db.select().from(localidades).where(eq(localidades.id, id));
    if (!fila) throw new NoEncontrado("Localidad", id);
    return fila;
  }

  /** Para elegirla en una solicitud o una ruta nueva tiene que estar activa. */
  async activa(id: number) {
    const fila = await this.obtener(id);
    if (!fila.activo) throw new ReglaIncumplida(`La localidad ${fila.ciudad} no está activa`, "LOCALIDAD_INACTIVA");
    return fila;
  }

  async crear(actor: Actor, datos: DatosLocalidad) {
    const valores = this.normalizar(datos);
    await this.asegurarUnica(valores, null);
    return this.db.transaction(async (tx) => {
      const [fila] = await tx
        .insert(localidades)
        .values({ ...valores, actualizadoPor: actor.usuarioId, actualizadoEn: ahora() })
        .returning();
      if (!fila) throw new Error("No se creó la localidad");
      await this.auditoria.registrar(tx, actor, "localidad.crear", "localidad", fila.id, null, valores);
      return fila;
    });
  }

  async editar(actor: Actor, id: number, datos: DatosLocalidad) {
    const anterior = await this.obtener(id);
    const valores = this.normalizar(datos);
    await this.asegurarUnica(valores, id);
    return this.db.transaction(async (tx) => {
      const [fila] = await tx
        .update(localidades)
        .set({ ...valores, actualizadoPor: actor.usuarioId, actualizadoEn: ahora() })
        .where(eq(localidades.id, id))
        .returning();
      await this.auditoria.registrar(tx, actor, "localidad.editar", "localidad", id, anterior, valores);
      return fila;
    });
  }

  /** Una localidad inactiva deja de ofrecerse; las solicitudes y rutas que ya la usan la conservan. */
  async cambiarEstado(actor: Actor, id: number, activo: boolean, motivo: string) {
    const anterior = await this.obtener(id);
    if (!motivo.trim()) throw new ReglaIncumplida("El motivo es obligatorio", "MOTIVO_OBLIGATORIO");
    return this.db.transaction(async (tx) => {
      const [fila] = await tx
        .update(localidades)
        .set({ activo, motivoEstado: motivo, estadoCambiadoPor: actor.usuarioId, estadoCambiadoEn: ahora() })
        .where(eq(localidades.id, id))
        .returning();
      await this.auditoria.registrar(
        tx,
        actor,
        activo ? "localidad.activar" : "localidad.desactivar",
        "localidad",
        id,
        { activo: anterior.activo },
        { activo, motivo },
      );
      return fila;
    });
  }

  private normalizar(datos: DatosLocalidad): DatosLocalidad {
    if ((datos.latitud == null) !== (datos.longitud == null)) {
      throw new ReglaIncumplida("La ubicación necesita latitud y longitud juntas", "UBICACION_INCOMPLETA");
    }
    // Seis decimales: unos 10 cm, más que suficiente para ubicar una ciudad o un paso de frontera.
    const redondear = (x: number | null) => (x == null ? null : Math.round(x * 1e6) / 1e6);
    return {
      ciudad: datos.ciudad.trim(),
      provincia: datos.provincia.trim(),
      pais: datos.pais.trim(),
      tipo: datos.tipo,
      latitud: redondear(datos.latitud),
      longitud: redondear(datos.longitud),
    };
  }

  private async asegurarUnica(l: DatosLocalidad, id: number | null) {
    const igual = (columna: SQLWrapper, valor: string) => sql`lower(${columna}) = lower(${valor})`;
    const [repetida] = await this.db
      .select({ id: localidades.id })
      .from(localidades)
      .where(
        and(
          igual(localidades.ciudad, l.ciudad),
          igual(localidades.provincia, l.provincia),
          igual(localidades.pais, l.pais),
        ),
      );
    if (repetida && repetida.id !== id) {
      throw new Conflicto(`Ya existe ${l.ciudad} (${l.provincia}, ${l.pais})`, "LOCALIDAD_DUPLICADA");
    }
  }
}
