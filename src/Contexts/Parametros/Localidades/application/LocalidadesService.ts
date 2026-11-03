import { and, asc, eq, isNotNull, isNull, type SQL, type SQLWrapper, sql } from "drizzle-orm";
import type { Auditoria } from "../../../Shared/application/Auditoria";
import type { Actor } from "../../../Shared/domain/Actor";
import { Conflicto, NoEncontrado, ReglaIncumplida } from "../../../Shared/domain/errors";
import { ahora } from "../../../Shared/domain/Fecha";
import type { Db } from "../../../Shared/infrastructure/persistence/db";
import { localidades } from "../../Shared/infrastructure/schema";
import { type Lugar, normalizarEtiquetas, type TipoLocalidad } from "../domain/Localidad";

export type DatosLocalidad = Lugar & {
  tipo: TipoLocalidad;
  latitud: number | null;
  longitud: number | null;
  /** Sin etiquetas al editar se conservan las que tenía. */
  etiquetas?: string[];
};

export type FiltroLocalidades = {
  /** Texto en el nombre, la provincia o el país, sin importar tildes ni mayúsculas. */
  q?: string;
  tipo?: TipoLocalidad;
  pais?: string;
  estado?: "ACTIVAS" | "INACTIVAS";
  ubicacion?: "CON" | "SIN";
  /** Solo las que tienen esta etiqueta, sin importar tildes ni mayúsculas. */
  etiqueta?: string;
  pagina: number;
  tamano: number;
};

const sinTildes = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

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

  /** La localidad cuyo nombre es el texto («Manta, Ecuador» o «Manta»); null si no hay una sola. */
  async porNombre(texto: string) {
    const q = sinTildes(texto.trim());
    if (!q) return null;
    const todas = await this.listar();
    const exacta = todas.find((l) => sinTildes(`${l.ciudad}, ${l.pais}`) === q);
    if (exacta) return exacta;
    const porCiudad = todas.filter((l) => sinTildes(l.ciudad) === q);
    return porCiudad.length === 1 ? (porCiudad[0] ?? null) : null;
  }

  /** Etiquetas en uso con cuántas localidades las tienen, las más usadas primero (para sugerirlas). */
  async etiquetas() {
    const cuenta = new Map<string, number>();
    for (const l of await this.listar()) {
      for (const e of l.etiquetas) cuenta.set(e, (cuenta.get(e) ?? 0) + 1);
    }
    return [...cuenta]
      .map(([nombre, localidades]) => ({ nombre, localidades }))
      .sort((a, b) => b.localidades - a.localidades || a.nombre.localeCompare(b.nombre, "es"));
  }

  /** Países del catálogo, para reconocer el país de una ciudad escrita. */
  async paises() {
    const filas = await this.db.selectDistinct({ pais: localidades.pais }).from(localidades);
    return filas.map((f) => f.pais);
  }

  /**
   * Página del catálogo con sus filtros, para la pantalla de parametrización. El texto se compara
   * sin tildes, por eso se filtra después de leer; el catálogo es de cientos de filas, no miles.
   */
  async buscar(f: FiltroLocalidades) {
    const condiciones = [
      f.tipo && eq(localidades.tipo, f.tipo),
      f.pais && eq(localidades.pais, f.pais),
      f.estado && eq(localidades.activo, f.estado === "ACTIVAS"),
      f.ubicacion === "CON" && isNotNull(localidades.latitud),
      f.ubicacion === "SIN" && isNull(localidades.latitud),
    ].filter((c): c is SQL => !!c);
    const filas = await this.db
      .select()
      .from(localidades)
      .where(condiciones.length ? and(...condiciones) : undefined)
      .orderBy(asc(localidades.pais), asc(localidades.ciudad));
    const q = sinTildes(f.q?.trim() ?? "");
    const etiqueta = sinTildes(f.etiqueta?.trim() ?? "");
    const coinciden = filas.filter(
      (l) =>
        (!q || sinTildes(`${l.ciudad} ${l.provincia} ${l.pais} ${l.etiquetas.join(" ")}`).includes(q)) &&
        (!etiqueta || l.etiquetas.some((x) => sinTildes(x) === etiqueta)),
    );
    const paginas = Math.max(1, Math.ceil(coinciden.length / f.tamano));
    const pagina = Math.min(f.pagina, paginas);
    const paises = await this.db
      .selectDistinct({ pais: localidades.pais })
      .from(localidades)
      .orderBy(asc(localidades.pais));
    return {
      items: coinciden.slice((pagina - 1) * f.tamano, pagina * f.tamano),
      total: coinciden.length,
      pagina,
      paginas,
      tamano: f.tamano,
      paises: paises.map((p) => p.pais),
    };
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
    const valores = this.normalizar(datos, []);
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
    const valores = this.normalizar(datos, anterior.etiquetas);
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

  private normalizar(datos: DatosLocalidad, etiquetasAnteriores: string[]) {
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
      etiquetas: this.etiquetasValidas(datos.etiquetas ?? etiquetasAnteriores),
    };
  }

  private etiquetasValidas(etiquetas: string[]) {
    try {
      return normalizarEtiquetas(etiquetas);
    } catch (e) {
      throw new ReglaIncumplida((e as Error).message, "ETIQUETA_INVALIDA");
    }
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
