import { and, asc, eq } from "drizzle-orm";
import type { Auditoria } from "../../../Shared/application/Auditoria";
import type { Actor } from "../../../Shared/domain/Actor";
import { NoEncontrado, ReglaIncumplida } from "../../../Shared/domain/errors";
import { ahora } from "../../../Shared/domain/Fecha";
import type { Db } from "../../../Shared/infrastructure/persistence/db";
import type { LocalidadesService } from "../../Localidades/application/LocalidadesService";
import { servicioEntre } from "../../Localidades/domain/Localidad";
import { rutas } from "../../Shared/infrastructure/schema";

/**
 * Origen, destino y paradas intermedias son localidades del catálogo. El servicio sale de los
 * países y la frontera, de las paradas que son paso de frontera.
 */
export type DatosRuta = {
  origenId: number;
  destinoId: number;
  intermedioIds: number[];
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

  private async normalizar(
    datos: DatosRuta,
    anterior: { origenId: number | null; destinoId: number | null; intermedioIds: number[] } | null,
  ) {
    // Al editar se puede conservar una localidad que luego se desactivó; elegirla de nuevo, no.
    const yaEstaba = new Set([anterior?.origenId, anterior?.destinoId, ...(anterior?.intermedioIds ?? [])]);
    const lugar = (id: number) => (yaEstaba.has(id) ? this.localidades.obtener(id) : this.localidades.activa(id));
    const o = await lugar(datos.origenId);
    const d = await lugar(datos.destinoId);
    if (o.id === d.id) throw new ReglaIncumplida("El origen y el destino son la misma ciudad", "RUTA_SIN_TRAYECTO");
    const intermedios: Awaited<ReturnType<LocalidadesService["obtener"]>>[] = [];
    for (const id of datos.intermedioIds) {
      if (id === o.id || id === d.id || intermedios.some((x) => x.id === id)) {
        throw new ReglaIncumplida("Una parada no se repite ni coincide con el origen o el destino", "PARADA_REPETIDA");
      }
      intermedios.push(await lugar(id));
    }
    const servicio = servicioEntre(o, d);
    const fronteras = intermedios.filter((l) => l.tipo === "FRONTERA").map((l) => l.ciudad);
    if (servicio === "INTERNACIONAL" && !fronteras.length) {
      throw new ReglaIncumplida(
        "Una ruta internacional necesita un paso de frontera entre sus paradas",
        "FRONTERA_OBLIGATORIA",
      );
    }
    return {
      nombre: `${o.ciudad} → ${d.ciudad}`,
      origenId: o.id,
      destinoId: d.id,
      origen: o.ciudad,
      destino: d.ciudad,
      intermedioIds: intermedios.map((l) => l.id),
      tramos: [o.ciudad, ...intermedios.map((l) => l.ciudad), d.ciudad],
      servicio,
      frontera: servicio === "INTERNACIONAL" ? fronteras.join(" · ") : null,
      operacion: datos.operacion,
      distanciaKm: datos.distanciaKm,
      transitoDias: datos.transitoDias,
      paradas: datos.paradas,
    };
  }
}
