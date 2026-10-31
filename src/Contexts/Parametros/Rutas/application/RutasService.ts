import { asc, eq } from "drizzle-orm";
import type { Auditoria } from "../../../Shared/application/Auditoria";
import type { Actor } from "../../../Shared/domain/Actor";
import { NoEncontrado, ReglaIncumplida } from "../../../Shared/domain/errors";
import { ahora } from "../../../Shared/domain/Fecha";
import type { Db } from "../../../Shared/infrastructure/persistence/db";
import { rutas } from "../../Shared/infrastructure/schema";

export type DatosRuta = {
  origen: string;
  destino: string;
  tramos: string[];
  servicio: "NACIONAL" | "INTERNACIONAL";
  frontera: string | null;
  operacion: "PROPIA" | "SUBCONTRATADA" | "MIXTA";
  distanciaKm: number | null;
  transitoDias: number | null;
  paradas: number | null;
};

export class RutasService {
  constructor(
    private readonly db: Db,
    private readonly auditoria: Auditoria,
  ) {}

  listar(soloActivas = false) {
    return this.db
      .select()
      .from(rutas)
      .where(soloActivas ? eq(rutas.activo, true) : undefined)
      .orderBy(asc(rutas.nombre));
  }

  async obtener(id: number) {
    const [ruta] = await this.db.select().from(rutas).where(eq(rutas.id, id));
    if (!ruta) throw new NoEncontrado("Ruta", id);
    return ruta;
  }

  async crear(actor: Actor, datos: DatosRuta) {
    const valores = this.normalizar(datos);
    return this.db.transaction(async (tx) => {
      const [ruta] = await tx
        .insert(rutas)
        .values({ ...valores, actualizadoPor: actor.usuarioId, actualizadoEn: ahora() })
        .returning();
      if (!ruta) throw new Error("No se creó la ruta");
      await this.auditoria.registrar(tx, actor, "ruta.crear", "ruta", ruta.id, null, valores);
      return ruta;
    });
  }

  async editar(actor: Actor, id: number, datos: DatosRuta) {
    const anterior = await this.obtener(id);
    const valores = this.normalizar(datos);
    return this.db.transaction(async (tx) => {
      const [ruta] = await tx
        .update(rutas)
        .set({ ...valores, actualizadoPor: actor.usuarioId, actualizadoEn: ahora() })
        .where(eq(rutas.id, id))
        .returning();
      await this.auditoria.registrar(tx, actor, "ruta.editar", "ruta", id, anterior, valores);
      return ruta;
    });
  }

  /** Una ruta inactiva deja de aparecer en cotizaciones nuevas; las existentes guardan su copia. */
  async cambiarEstado(actor: Actor, id: number, activo: boolean, motivo: string) {
    const anterior = await this.obtener(id);
    if (!motivo.trim()) throw new ReglaIncumplida("El motivo es obligatorio", "MOTIVO_OBLIGATORIO");
    return this.db.transaction(async (tx) => {
      const [ruta] = await tx
        .update(rutas)
        .set({ activo, motivoEstado: motivo, estadoCambiadoPor: actor.usuarioId, estadoCambiadoEn: ahora() })
        .where(eq(rutas.id, id))
        .returning();
      await this.auditoria.registrar(
        tx,
        actor,
        activo ? "ruta.activar" : "ruta.desactivar",
        "ruta",
        id,
        { activo: anterior.activo },
        { activo, motivo },
      );
      return ruta;
    });
  }

  private normalizar(datos: DatosRuta) {
    const origen = datos.origen.trim();
    const destino = datos.destino.trim();
    const intermedios = datos.tramos.map((t) => t.trim()).filter((t) => t && t !== origen && t !== destino);
    if (datos.servicio === "INTERNACIONAL" && !datos.frontera?.trim()) {
      throw new ReglaIncumplida("Una ruta internacional necesita el paso de frontera", "FRONTERA_OBLIGATORIA");
    }
    return {
      nombre: `${origen} → ${destino}`,
      origen,
      destino,
      tramos: [origen, ...intermedios, destino],
      servicio: datos.servicio,
      frontera: datos.servicio === "INTERNACIONAL" ? (datos.frontera?.trim() ?? null) : null,
      operacion: datos.operacion,
      distanciaKm: datos.distanciaKm,
      transitoDias: datos.transitoDias,
      paradas: datos.paradas,
    };
  }
}
