import { and, asc, eq } from "drizzle-orm";
import type { Auditoria } from "../../../Shared/application/Auditoria";
import type { Actor } from "../../../Shared/domain/Actor";
import { NoEncontrado, ReglaIncumplida } from "../../../Shared/domain/errors";
import { ahora } from "../../../Shared/domain/Fecha";
import type { Db } from "../../../Shared/infrastructure/persistence/db";
import type { LocalidadesService } from "../../Localidades/application/LocalidadesService";
import { servicioEntre } from "../../Localidades/domain/Localidad";
import { rutas } from "../../Shared/infrastructure/schema";

/** El servicio no se pide: sale de los países de origen y destino. */
export type DatosRuta = {
  origenId: number;
  destinoId: number;
  tramos: string[];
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
    private readonly localidades: LocalidadesService,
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

  /** Ruta autorizada activa entre dos localidades: la que se cotiza para esa solicitud. */
  async entre(origenId: number, destinoId: number) {
    const [ruta] = await this.db
      .select()
      .from(rutas)
      .where(and(eq(rutas.origenId, origenId), eq(rutas.destinoId, destinoId), eq(rutas.activo, true)))
      .orderBy(asc(rutas.id))
      .limit(1);
    return ruta ?? null;
  }

  async crear(actor: Actor, datos: DatosRuta) {
    const valores = await this.normalizar(datos, null);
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
    const valores = await this.normalizar(datos, anterior);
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

  private async normalizar(datos: DatosRuta, anterior: { origenId: number | null; destinoId: number | null } | null) {
    // Al editar se puede conservar una localidad que luego se desactivó; elegirla de nuevo, no.
    const lugar = (id: number, previo: number | null | undefined) =>
      id === previo ? this.localidades.obtener(id) : this.localidades.activa(id);
    const o = await lugar(datos.origenId, anterior?.origenId);
    const d = await lugar(datos.destinoId, anterior?.destinoId);
    if (o.id === d.id) throw new ReglaIncumplida("El origen y el destino son la misma ciudad", "RUTA_SIN_TRAYECTO");
    const servicio = servicioEntre(o, d);
    if (servicio === "INTERNACIONAL" && !datos.frontera?.trim()) {
      throw new ReglaIncumplida("Una ruta internacional necesita el paso de frontera", "FRONTERA_OBLIGATORIA");
    }
    const intermedios = datos.tramos.map((t) => t.trim()).filter((t) => t && t !== o.ciudad && t !== d.ciudad);
    return {
      nombre: `${o.ciudad} → ${d.ciudad}`,
      origenId: o.id,
      destinoId: d.id,
      origen: o.ciudad,
      destino: d.ciudad,
      tramos: [o.ciudad, ...intermedios, d.ciudad],
      servicio,
      frontera: servicio === "INTERNACIONAL" ? (datos.frontera?.trim() ?? null) : null,
      operacion: datos.operacion,
      distanciaKm: datos.distanciaKm,
      transitoDias: datos.transitoDias,
      paradas: datos.paradas,
    };
  }
}
