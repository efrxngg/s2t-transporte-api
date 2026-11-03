import { and, asc, desc, eq } from "drizzle-orm";
import type { Auditoria } from "../../../Shared/application/Auditoria";
import type { Actor } from "../../../Shared/domain/Actor";
import { NoEncontrado, ReglaIncumplida } from "../../../Shared/domain/errors";
import { ahora, hoy } from "../../../Shared/domain/Fecha";
import type { Db } from "../../../Shared/infrastructure/persistence/db";
import type { LocalidadesService } from "../../Localidades/application/LocalidadesService";
import { servicioEntre } from "../../Localidades/domain/Localidad";
import { rutas } from "../../Shared/infrastructure/schema";
import { nombresDelPar, seCotiza, vencida } from "../domain/Ruta";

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
  vigenciaDesde?: string | null;
  vigenciaHasta?: string | null;
  /** Condiciones de pago con que la ruta es viable; vacía = todas. */
  condicionesPagoIds?: number[];
};

/** Recorrido de un solo uso: el expediente cuya ruta especial lo originó. */
export type UsoUnico = { expedienteId: number; expedienteNumero: string };

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Par = { origenId: number | null; destinoId: number | null };

export class RutasService {
  constructor(
    private readonly db: Db,
    private readonly auditoria: Auditoria,
    private readonly localidades: LocalidadesService,
  ) {}

  /**
   * Todas las rutas o, para cotizar, solo las que se ofrecen hoy: activas, vigentes y sin las de un
   * solo uso de otros expedientes (con expedienteId se incluye la de ese expediente).
   */
  async listar(soloActivas = false, expedienteId?: number) {
    const filas = await this.db.select().from(rutas).orderBy(asc(rutas.nombre));
    const fecha = hoy();
    return soloActivas ? filas.filter((r) => seCotiza(r, fecha, expedienteId)) : filas;
  }

  async obtener(id: number) {
    const [ruta] = await this.db.select().from(rutas).where(eq(rutas.id, id));
    if (!ruta) throw new NoEncontrado("Ruta", id);
    return ruta;
  }

  /** Ruta autorizada activa entre dos localidades: la preferida, que es la que se cotiza para esa solicitud. */
  async entre(origenId: number, destinoId: number) {
    const [ruta] = await this.alternativas(origenId, destinoId);
    return ruta ?? null;
  }

  /** Rutas que se ofrecen hoy entre dos localidades: primero la preferida y luego por antigüedad. */
  async alternativas(origenId: number, destinoId: number) {
    const filas = await this.db
      .select()
      .from(rutas)
      .where(and(eq(rutas.origenId, origenId), eq(rutas.destinoId, destinoId), eq(rutas.activo, true)))
      .orderBy(desc(rutas.preferida), asc(rutas.id));
    const fecha = hoy();
    return filas.filter((r) => seCotiza(r, fecha));
  }

  /** La ruta pasa a ser la que se sugiere entre su origen y su destino; las demás dejan de serlo. */
  async marcarPreferida(actor: Actor, id: number) {
    const ruta = await this.obtener(id);
    if (!ruta.activo) throw new ReglaIncumplida("Una ruta inactiva no puede ser la preferida", "RUTA_INACTIVA");
    if (ruta.expedienteId != null) {
      throw new ReglaIncumplida("Un recorrido de un solo uso no se sugiere a otras solicitudes", "RUTA_DE_UN_USO");
    }
    if (vencida(ruta, hoy())) throw new ReglaIncumplida("Una ruta vencida no puede ser la preferida", "RUTA_VENCIDA");
    return this.db.transaction(async (tx) => {
      await this.ordenarPar(tx, actor, ruta, { preferidaId: id, accion: "ruta.preferida" });
      return this.leer(tx, id);
    });
  }

  async crear(actor: Actor, datos: DatosRuta, uso: UsoUnico | null = null) {
    const valores = await this.normalizar(datos, null);
    return this.db.transaction(async (tx) => {
      const [ruta] = await tx
        .insert(rutas)
        .values({ ...valores, ...uso, actualizadoPor: actor.usuarioId, actualizadoEn: ahora() })
        .returning();
      if (!ruta) throw new Error("No se creó la ruta");
      await this.ordenarPar(tx, actor, ruta, { sinAuditar: ruta.id });
      const final = await this.leer(tx, ruta.id);
      await this.auditoria.registrar(tx, actor, "ruta.crear", "ruta", ruta.id, null, final);
      return final;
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
      if (!ruta) throw new NoEncontrado("Ruta", id);
      const cambioDePar = anterior.origenId !== ruta.origenId || anterior.destinoId !== ruta.destinoId;
      if (cambioDePar && ruta.preferida) {
        await tx.update(rutas).set({ preferida: false }).where(eq(rutas.id, id));
      }
      await this.ordenarPar(tx, actor, ruta, { sinAuditar: id });
      if (cambioDePar) await this.ordenarPar(tx, actor, anterior);
      const final = await this.leer(tx, id);
      await this.auditoria.registrar(tx, actor, "ruta.editar", "ruta", id, anterior, final);
      return final;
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
      if (!ruta) throw new NoEncontrado("Ruta", id);
      await this.auditoria.registrar(
        tx,
        actor,
        activo ? "ruta.activar" : "ruta.desactivar",
        "ruta",
        id,
        { activo: anterior.activo },
        { activo, motivo },
      );
      // Si se desactiva la preferida, otra activa del mismo origen y destino toma su lugar.
      await this.ordenarPar(tx, actor, ruta);
      return this.leer(tx, id);
    });
  }

  /**
   * Cómo quedaría una ruta con estos datos, sin crearla: valida las localidades, el servicio y la
   * frontera, y trae las coordenadas de cada tramo. Sirve para proponer un recorrido.
   */
  async vistaPrevia(datos: DatosRuta) {
    const valores = await this.normalizar(datos, null);
    const ids = [valores.origenId, ...valores.intermedioIds, valores.destinoId];
    const puntos = await Promise.all(
      valores.tramos.map(async (nombre, i) => {
        const l = await this.localidades.obtener(ids[i] as number);
        return { nombre, latitud: l.latitud, longitud: l.longitud };
      }),
    );
    return { ...valores, puntos };
  }

  private async leer(tx: Tx, id: number) {
    const [ruta] = await tx.select().from(rutas).where(eq(rutas.id, id));
    if (!ruta) throw new NoEncontrado("Ruta", id);
    return ruta;
  }

  /**
   * Deja en orden las rutas de un origen y destino: una sola preferida entre las activas (la
   * indicada, la que ya lo era o la más antigua) y nombres que se distinguen con «vía …» cuando hay
   * más de una. Cada ajuste queda en la auditoría, salvo el de la ruta que ya se está auditando.
   */
  private async ordenarPar(
    tx: Tx,
    actor: Actor,
    par: Par,
    opciones: { preferidaId?: number; accion?: string; sinAuditar?: number } = {},
  ) {
    if (par.origenId == null || par.destinoId == null) return;
    // Los recorridos de un solo uso no cuentan: ni se sugieren ni cambian el nombre de las demás.
    const hermanas = (
      await tx
        .select()
        .from(rutas)
        .where(and(eq(rutas.origenId, par.origenId), eq(rutas.destinoId, par.destinoId)))
        .orderBy(asc(rutas.id))
    ).filter((r) => r.expedienteId == null);
    const fecha = hoy();
    const activas = hermanas.filter((r) => r.activo && !vencida(r, fecha));
    const preferidaId = opciones.preferidaId ?? (activas.find((r) => r.preferida) ?? activas[0])?.id ?? null;
    const nombres = nombresDelPar(hermanas);
    for (const r of hermanas) {
      const cambio = { nombre: nombres.get(r.id) ?? r.nombre, preferida: r.id === preferidaId };
      if (cambio.nombre === r.nombre && cambio.preferida === r.preferida) continue;
      await tx.update(rutas).set(cambio).where(eq(rutas.id, r.id));
      if (r.id === opciones.sinAuditar) continue;
      await this.auditoria.registrar(
        tx,
        actor,
        opciones.accion ?? "ruta.ajustar",
        "ruta",
        r.id,
        { nombre: r.nombre, preferida: r.preferida },
        cambio,
      );
    }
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
    const vigenciaDesde = datos.vigenciaDesde ?? null;
    const vigenciaHasta = datos.vigenciaHasta ?? null;
    if (vigenciaDesde && vigenciaHasta && vigenciaHasta < vigenciaDesde) {
      throw new ReglaIncumplida("La vigencia termina antes de empezar", "VIGENCIA_INVALIDA");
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
      vigenciaDesde,
      vigenciaHasta,
      condicionesPagoIds: [...new Set(datos.condicionesPagoIds ?? [])],
    };
  }
}
