import { and, asc, eq, max } from "drizzle-orm";
import type { Auditoria } from "../../../Shared/application/Auditoria";
import type { Actor } from "../../../Shared/domain/Actor";
import { type ArchivoSubido, validarArchivo } from "../../../Shared/domain/Archivo";
import { dec, usd } from "../../../Shared/domain/Dinero";
import { Conflicto, NoEncontrado, ReglaIncumplida } from "../../../Shared/domain/errors";
import { ahora, hoy } from "../../../Shared/domain/Fecha";
import type { AlmacenAdjuntos } from "../../../Shared/infrastructure/AlmacenAdjuntos";
import type { Db } from "../../../Shared/infrastructure/persistence/db";
import {
  choferes,
  clasesCarga,
  documentos,
  fotosUnidad,
  reglasChofer,
  tiposDocumento,
  tiposVehiculo,
  transportistas,
  unidades,
} from "../../Shared/infrastructure/schema";
import { validarEdadYExperiencia } from "../domain/Chofer";
import { CATEGORIAS_LICENCIA, estadoDocumento, rangoLicencia, resumirDocumentos } from "../domain/Documentos";

export type DatosTipoVehiculo = {
  nombre: string;
  carroceria: string;
  capacidadKg: string | null;
  volumenM3: string | null;
  clasesPermitidas: string[];
  habilitableInternacional: boolean;
};
export type DatosTransportista = {
  tipo: "PROPIO" | "TERCERO";
  razonSocial: string;
  ruc: string | null;
  permisoOperacion: string | null;
  poliza: string | null;
};
export type EstadoCalificacion = "EN_CALIFICACION" | "APROBADO" | "SUSPENDIDO";
export type DatosUnidad = {
  placaTracto: string;
  placaRemolque: string | null;
  marca: string | null;
  modelo: string | null;
  anio: string | null;
  color: string | null;
  vin: string | null;
  paisMatricula: string | null;
  remolqueMarca: string | null;
  remolqueTipo: string | null;
  remolqueAnio: string | null;
  remolquePais: string | null;
  remolqueHabilitacion: string | null;
  contenedorNumero: string | null;
  contenedorTipo: string | null;
  contenedorTaraKg: string | null;
  contenedorCapacidad: string | null;
  contenedorSello: string | null;
  tipoVehiculoId: number | null;
  transportistaId: number;
  capacidadKg: string | null;
  volumenM3: string | null;
  habilitacionCan: string | null;
  gps: "ACTIVO" | "INACTIVO" | null;
};
export type DatosChofer = {
  nombre: string;
  tipoDocumento: "CEDULA" | "PASAPORTE" | "OTRO";
  documento: string;
  nacionalidad: string | null;
  fechaNacimiento: string | null;
  direccion: string | null;
  telefono: string | null;
  correo: string | null;
  licenciaNumero: string | null;
  licenciaCategoria: string | null;
  licenciaPais: string | null;
  experienciaAnios: number | null;
  transportistaId: number;
};
export type DatosTipoDocumento = {
  nombre: string;
  aplicaA: "UNIDAD" | "CHOFER" | "TRANSPORTISTA" | "CLIENTE";
  obligatorio: boolean;
  soloInternacional: boolean;
  conVencimiento: boolean;
  diasAlerta: number;
};
export type DatosDocumento = {
  tipoDocumentoId: number;
  unidadId: number | null;
  choferId: number | null;
  transportistaId: number | null;
  numero: string | null;
  vence: string | null;
};
export type DatosRegla = {
  tipoVehiculoId: number | null;
  claseCarga: string | null;
  licenciaMinima: string;
  experienciaMinimaAnios: number | null;
  documentosRequeridos: number[];
  auxiliarDesdeHoras: number | null;
};

type Entidad = "tipo_vehiculo" | "transportista" | "unidad" | "chofer" | "tipo_documento" | "regla_chofer";

const medida = (v: string | null) => (v == null || v === "" ? null : usd(dec(v)));

/** Lo que se devuelve de un documento: sin la clave interna del archivo. */
function sinClave<T extends { archivoClave: string | null }>(doc: T) {
  const { archivoClave, ...resto } = doc;
  return { ...resto, tieneArchivo: archivoClave != null };
}

export class FlotaService {
  constructor(
    private readonly db: Db,
    private readonly auditoria: Auditoria,
    private readonly almacen: AlmacenAdjuntos,
  ) {}

  // ---------- Catálogos ----------

  clasesCarga(soloActivas = false) {
    return this.db
      .select()
      .from(clasesCarga)
      .where(soloActivas ? eq(clasesCarga.activo, true) : undefined)
      .orderBy(asc(clasesCarga.orden));
  }

  /** El código sale del nombre («Carga refrigerada» → CARGA_REFRIGERADA) y no cambia después. */
  async crearClaseCarga(actor: Actor, nombre: string) {
    const limpio = nombre.trim();
    const codigo = limpio
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");
    if (!codigo) throw new ReglaIncumplida("Escriba el nombre de la clase de carga", "NOMBRE_OBLIGATORIO");
    const [repetida] = await this.db.select().from(clasesCarga).where(eq(clasesCarga.codigo, codigo));
    if (repetida) throw new Conflicto(`Ya existe la clase de carga ${repetida.nombre}`, "CLASE_DUPLICADA");
    const [{ ultimo } = { ultimo: 0 }] = await this.db.select({ ultimo: max(clasesCarga.orden) }).from(clasesCarga);
    return this.db.transaction(async (tx) => {
      const [fila] = await tx
        .insert(clasesCarga)
        .values({
          codigo,
          nombre: limpio,
          orden: (ultimo ?? 0) + 1,
          actualizadoPor: actor.usuarioId,
          actualizadoEn: ahora(),
        })
        .returning();
      await this.auditoria.registrar(tx, actor, "clase_carga.crear", "clase_carga", codigo, null, fila);
      return fila;
    });
  }

  async editarClaseCarga(actor: Actor, codigo: string, nombre: string) {
    const anterior = await this.claseCarga(codigo);
    return this.db.transaction(async (tx) => {
      const [fila] = await tx
        .update(clasesCarga)
        .set({ nombre: nombre.trim(), actualizadoPor: actor.usuarioId, actualizadoEn: ahora() })
        .where(eq(clasesCarga.codigo, codigo))
        .returning();
      await this.auditoria.registrar(tx, actor, "clase_carga.editar", "clase_carga", codigo, anterior, fila);
      return fila;
    });
  }

  /** Una clase inactiva deja de ofrecerse en solicitudes, tipos de vehículo y reglas nuevas. */
  async cambiarEstadoClaseCarga(actor: Actor, codigo: string, activo: boolean, motivo: string) {
    const anterior = await this.claseCarga(codigo);
    if (!motivo.trim()) throw new ReglaIncumplida("El motivo es obligatorio", "MOTIVO_OBLIGATORIO");
    return this.db.transaction(async (tx) => {
      const [fila] = await tx
        .update(clasesCarga)
        .set({ activo, motivoEstado: motivo, estadoCambiadoPor: actor.usuarioId, estadoCambiadoEn: ahora() })
        .where(eq(clasesCarga.codigo, codigo))
        .returning();
      await this.auditoria.registrar(
        tx,
        actor,
        activo ? "clase_carga.activar" : "clase_carga.desactivar",
        "clase_carga",
        codigo,
        anterior,
        fila,
      );
      return fila;
    });
  }

  private async claseCarga(codigo: string) {
    const [fila] = await this.db.select().from(clasesCarga).where(eq(clasesCarga.codigo, codigo));
    if (!fila) throw new NoEncontrado("Clase de carga", codigo);
    return fila;
  }

  categoriasLicencia() {
    return [...CATEGORIAS_LICENCIA];
  }

  // ---------- Tipos de vehículo ----------

  tiposVehiculo() {
    return this.db.select().from(tiposVehiculo).orderBy(asc(tiposVehiculo.id));
  }

  async obtenerTipoVehiculo(id: number) {
    const [t] = await this.db.select().from(tiposVehiculo).where(eq(tiposVehiculo.id, id));
    if (!t) throw new NoEncontrado("Tipo de vehículo", id);
    return t;
  }

  async guardarTipoVehiculo(actor: Actor, id: number | null, datos: DatosTipoVehiculo) {
    await this.validarClases(datos.clasesPermitidas);
    const valores = { ...datos, capacidadKg: medida(datos.capacidadKg), volumenM3: medida(datos.volumenM3) };
    const anterior = id ? await this.obtenerTipoVehiculo(id) : null;
    return this.db.transaction(async (tx) => {
      const sello = { actualizadoPor: actor.usuarioId, actualizadoEn: ahora() };
      const [fila] = id
        ? await tx
            .update(tiposVehiculo)
            .set({ ...valores, ...sello })
            .where(eq(tiposVehiculo.id, id))
            .returning()
        : await tx
            .insert(tiposVehiculo)
            .values({ ...valores, ...sello })
            .returning();
      if (!fila) throw new Error("No se guardó el tipo de vehículo");
      await this.auditar(tx, actor, "tipo_vehiculo", fila.id, anterior, valores);
      return fila;
    });
  }

  // ---------- Transportistas ----------

  async transportistas() {
    const lista = await this.db
      .select()
      .from(transportistas)
      .orderBy(asc(transportistas.tipo), asc(transportistas.razonSocial));
    const resumen = await this.resumenDocumentos("TRANSPORTISTA");
    return lista.map((t) => ({ ...t, documentos: resumen.get(t.id) ?? "POR_REVISAR" }));
  }

  async obtenerTransportista(id: number) {
    const [t] = await this.db.select().from(transportistas).where(eq(transportistas.id, id));
    if (!t) throw new NoEncontrado("Transportista", id);
    return t;
  }

  async guardarTransportista(actor: Actor, id: number | null, datos: DatosTransportista) {
    if (datos.tipo === "TERCERO" && !datos.ruc?.trim()) {
      throw new ReglaIncumplida("El RUC del transportista tercero es obligatorio", "RUC_OBLIGATORIO");
    }
    const anterior = id ? await this.obtenerTransportista(id) : null;
    return this.db.transaction(async (tx) => {
      const sello = { actualizadoPor: actor.usuarioId, actualizadoEn: ahora() };
      // La flota propia siempre califica; un tercero nuevo entra En calificación.
      const [fila] = id
        ? await tx
            .update(transportistas)
            .set({ ...datos, ...sello })
            .where(eq(transportistas.id, id))
            .returning()
        : await tx
            .insert(transportistas)
            .values({ ...datos, estado: datos.tipo === "PROPIO" ? "APROBADO" : "EN_CALIFICACION", ...sello })
            .returning();
      if (!fila) throw new Error("No se guardó el transportista");
      await this.auditar(tx, actor, "transportista", fila.id, anterior, datos);
      return fila;
    });
  }

  async calificarTransportista(actor: Actor, id: number, estado: EstadoCalificacion, motivo: string) {
    const anterior = await this.obtenerTransportista(id);
    if (anterior.tipo === "PROPIO") throw new ReglaIncumplida("La flota propia no se califica");
    if (!motivo.trim()) throw new ReglaIncumplida("El motivo es obligatorio", "MOTIVO_OBLIGATORIO");
    return this.db.transaction(async (tx) => {
      const [fila] = await tx
        .update(transportistas)
        .set({ estado, motivoEstado: motivo, estadoCambiadoPor: actor.usuarioId, estadoCambiadoEn: ahora() })
        .where(eq(transportistas.id, id))
        .returning();
      await this.auditoria.registrar(
        tx,
        actor,
        "transportista.calificar",
        "transportista",
        id,
        { estado: anterior.estado },
        { estado, motivo },
      );
      return fila;
    });
  }

  // ---------- Unidades ----------

  async unidades() {
    const lista = await this.db
      .select({ unidad: unidades, tipo: tiposVehiculo, transportista: transportistas })
      .from(unidades)
      .leftJoin(tiposVehiculo, eq(tiposVehiculo.id, unidades.tipoVehiculoId))
      .innerJoin(transportistas, eq(transportistas.id, unidades.transportistaId))
      .orderBy(asc(transportistas.tipo), asc(unidades.placaTracto));
    const resumen = await this.resumenDocumentos("UNIDAD");
    return lista.map(({ unidad, tipo, transportista }) => ({
      ...unidad,
      tipoVehiculo: tipo ? { id: tipo.id, nombre: tipo.nombre, carroceria: tipo.carroceria } : null,
      transportista: {
        id: transportista.id,
        razonSocial: transportista.razonSocial,
        tipo: transportista.tipo,
        estado: transportista.estado,
      },
      documentos: resumen.get(unidad.id) ?? "POR_REVISAR",
    }));
  }

  async obtenerUnidad(id: number) {
    const [u] = await this.db.select().from(unidades).where(eq(unidades.id, id));
    if (!u) throw new NoEncontrado("Unidad", id);
    return u;
  }

  async guardarUnidad(actor: Actor, id: number | null, datos: DatosUnidad) {
    await this.obtenerTransportista(datos.transportistaId);
    if (datos.tipoVehiculoId) await this.obtenerTipoVehiculo(datos.tipoVehiculoId);
    const placa = datos.placaTracto.trim().toUpperCase();
    const [repetida] = await this.db.select({ id: unidades.id }).from(unidades).where(eq(unidades.placaTracto, placa));
    if (repetida && repetida.id !== id) throw new Conflicto(`Ya existe la unidad ${placa}`, "PLACA_DUPLICADA");
    const valores = {
      ...datos,
      placaTracto: placa,
      placaRemolque: datos.placaRemolque?.trim().toUpperCase() || null,
      vin: datos.vin?.trim().toUpperCase() || null,
      capacidadKg: medida(datos.capacidadKg),
      volumenM3: medida(datos.volumenM3),
      contenedorTaraKg: medida(datos.contenedorTaraKg),
    };
    const anterior = id ? await this.obtenerUnidad(id) : null;
    return this.db.transaction(async (tx) => {
      const sello = { actualizadoPor: actor.usuarioId, actualizadoEn: ahora() };
      const [fila] = id
        ? await tx
            .update(unidades)
            .set({ ...valores, ...sello })
            .where(eq(unidades.id, id))
            .returning()
        : await tx
            .insert(unidades)
            .values({ ...valores, ...sello })
            .returning();
      if (!fila) throw new Error("No se guardó la unidad");
      await this.auditar(tx, actor, "unidad", fila.id, anterior, valores);
      return fila;
    });
  }

  // ---------- Choferes ----------

  async choferes() {
    const lista = await this.db
      .select({ chofer: choferes, transportista: transportistas })
      .from(choferes)
      .innerJoin(transportistas, eq(transportistas.id, choferes.transportistaId))
      .orderBy(asc(transportistas.tipo), asc(choferes.nombre));
    const resumen = await this.resumenDocumentos("CHOFER");
    const vencimientos = await this.vencimientoPorCodigo("LICENCIA");
    return lista.map(({ chofer, transportista }) => ({
      ...chofer,
      licenciaVence: vencimientos.get(chofer.id) ?? null,
      transportista: {
        id: transportista.id,
        razonSocial: transportista.razonSocial,
        tipo: transportista.tipo,
        estado: transportista.estado,
      },
      documentos: resumen.get(chofer.id) ?? "POR_REVISAR",
    }));
  }

  async obtenerChofer(id: number) {
    const [c] = await this.db.select().from(choferes).where(eq(choferes.id, id));
    if (!c) throw new NoEncontrado("Chofer", id);
    return c;
  }

  async guardarChofer(actor: Actor, id: number | null, datos: DatosChofer) {
    await this.obtenerTransportista(datos.transportistaId);
    validarEdadYExperiencia(datos, hoy());
    if (datos.licenciaCategoria && rangoLicencia(datos.licenciaCategoria) < 0) {
      throw new ReglaIncumplida(`Categoría de licencia desconocida: ${datos.licenciaCategoria}`, "LICENCIA_INVALIDA");
    }
    const [repetido] = await this.db
      .select({ id: choferes.id })
      .from(choferes)
      .where(eq(choferes.documento, datos.documento));
    if (repetido && repetido.id !== id)
      throw new Conflicto(`Ya existe el chofer ${datos.documento}`, "DOCUMENTO_DUPLICADO");
    const valores = { ...datos, licenciaCategoria: datos.licenciaCategoria?.toUpperCase() ?? null };
    const anterior = id ? await this.obtenerChofer(id) : null;
    return this.db.transaction(async (tx) => {
      const sello = { actualizadoPor: actor.usuarioId, actualizadoEn: ahora() };
      const [fila] = id
        ? await tx
            .update(choferes)
            .set({ ...valores, ...sello })
            .where(eq(choferes.id, id))
            .returning()
        : await tx
            .insert(choferes)
            .values({ ...valores, ...sello })
            .returning();
      if (!fila) throw new Error("No se guardó el chofer");
      await this.auditar(tx, actor, "chofer", fila.id, anterior, valores);
      return fila;
    });
  }

  // ---------- Desactivar sin borrar ----------

  async cambiarEstado(actor: Actor, entidad: Entidad, id: number, activo: boolean, motivo: string) {
    if (!motivo.trim()) throw new ReglaIncumplida("El motivo es obligatorio", "MOTIVO_OBLIGATORIO");
    const tabla = {
      tipo_vehiculo: tiposVehiculo,
      transportista: transportistas,
      unidad: unidades,
      chofer: choferes,
      tipo_documento: tiposDocumento,
      regla_chofer: reglasChofer,
    }[entidad];
    const [fila] = await this.db
      .update(tabla)
      .set({ activo, motivoEstado: motivo, estadoCambiadoPor: actor.usuarioId, estadoCambiadoEn: ahora() })
      .where(eq(tabla.id, id))
      .returning({ id: tabla.id });
    if (!fila) throw new NoEncontrado(entidad, id);
    await this.auditoria.registrar(
      this.db,
      actor,
      `${entidad}.${activo ? "activar" : "desactivar"}`,
      entidad,
      id,
      null,
      {
        activo,
        motivo,
      },
    );
    return { id, activo };
  }

  // ---------- Documentos ----------

  /** Tipos activos de documento de un titular; Expedientes los usa para los documentos del cliente. */
  async tiposDocumentoDe(aplicaA: "UNIDAD" | "CHOFER" | "TRANSPORTISTA" | "CLIENTE") {
    return (await this.tiposDocumento()).filter((t) => t.aplicaA === aplicaA && t.activo);
  }

  tiposDocumento() {
    return this.db.select().from(tiposDocumento).orderBy(asc(tiposDocumento.aplicaA), asc(tiposDocumento.orden));
  }

  async guardarTipoDocumento(actor: Actor, id: number | null, datos: DatosTipoDocumento) {
    if (datos.diasAlerta < 0) throw new ReglaIncumplida("Los días de alerta no pueden ser negativos");
    const anterior = id ? (await this.db.select().from(tiposDocumento).where(eq(tiposDocumento.id, id)))[0] : null;
    if (id && !anterior) throw new NoEncontrado("Tipo de documento", id);
    return this.db.transaction(async (tx) => {
      const sello = { actualizadoPor: actor.usuarioId, actualizadoEn: ahora() };
      const [fila] = id
        ? await tx
            .update(tiposDocumento)
            .set({ ...datos, ...sello })
            .where(eq(tiposDocumento.id, id))
            .returning()
        : await tx
            .insert(tiposDocumento)
            .values({ ...datos, orden: 99, ...sello })
            .returning();
      if (!fila) throw new Error("No se guardó el tipo de documento");
      await this.auditar(tx, actor, "tipo_documento", fila.id, anterior ?? null, datos);
      return fila;
    });
  }

  async documentosDe(titular: { unidadId?: number; choferId?: number; transportistaId?: number }) {
    const aplica = titular.unidadId ? "UNIDAD" : titular.choferId ? "CHOFER" : "TRANSPORTISTA";
    const tipos = (await this.tiposDocumento()).filter((t) => t.aplicaA === aplica && t.activo);
    const docs = await this.db
      .select()
      .from(documentos)
      .where(
        titular.unidadId
          ? eq(documentos.unidadId, titular.unidadId)
          : titular.choferId
            ? eq(documentos.choferId, titular.choferId)
            : eq(documentos.transportistaId, titular.transportistaId ?? -1),
      );
    const fecha = hoy();
    return tipos.map((tipo) => {
      const doc = docs.find((d) => d.tipoDocumentoId === tipo.id);
      return { tipo, documento: doc ? sinClave(doc) : null, estado: estadoDocumento(tipo, doc, fecha, fecha) };
    });
  }

  /** Un documento por tipo y titular: registrar uno nuevo reemplaza número y vencimiento. */
  async guardarDocumento(actor: Actor, datos: DatosDocumento) {
    const [tipo] = await this.db.select().from(tiposDocumento).where(eq(tiposDocumento.id, datos.tipoDocumentoId));
    if (!tipo) throw new NoEncontrado("Tipo de documento", datos.tipoDocumentoId);
    const titulares = [datos.unidadId, datos.choferId, datos.transportistaId].filter((x) => x != null);
    if (titulares.length !== 1) throw new ReglaIncumplida("El documento debe tener un solo titular");
    if (tipo.aplicaA === "CLIENTE") throw new ReglaIncumplida(`${tipo.nombre} se registra en la ficha del cliente`);
    const esperado = { UNIDAD: datos.unidadId, CHOFER: datos.choferId, TRANSPORTISTA: datos.transportistaId }[
      tipo.aplicaA
    ];
    if (esperado == null) throw new ReglaIncumplida(`${tipo.nombre} se registra para ${tipo.aplicaA.toLowerCase()}`);
    if (tipo.conVencimiento && !datos.vence) {
      throw new ReglaIncumplida(`${tipo.nombre} necesita fecha de vencimiento`, "VENCIMIENTO_OBLIGATORIO");
    }
    if (datos.unidadId) await this.obtenerUnidad(datos.unidadId);
    if (datos.choferId) await this.obtenerChofer(datos.choferId);
    if (datos.transportistaId) await this.obtenerTransportista(datos.transportistaId);

    const filtroTitular = datos.unidadId
      ? eq(documentos.unidadId, datos.unidadId)
      : datos.choferId
        ? eq(documentos.choferId, datos.choferId)
        : eq(documentos.transportistaId, datos.transportistaId ?? -1);
    const [anterior] = await this.db
      .select()
      .from(documentos)
      .where(and(eq(documentos.tipoDocumentoId, tipo.id), filtroTitular));
    return this.db.transaction(async (tx) => {
      const sello = { actualizadoPor: actor.usuarioId, actualizadoEn: ahora() };
      const valores = { numero: datos.numero, vence: tipo.conVencimiento ? datos.vence : null, ...sello };
      const [fila] = anterior
        ? await tx.update(documentos).set(valores).where(eq(documentos.id, anterior.id)).returning()
        : await tx
            .insert(documentos)
            .values({ ...datos, ...valores })
            .returning();
      if (!fila) throw new Error("No se guardó el documento");
      await this.auditoria.registrar(tx, actor, "documento.guardar", "documento", fila.id, anterior ?? null, valores);
      return sinClave(fila);
    });
  }

  /** Guarda el archivo del documento (PDF o imagen); uno nuevo reemplaza al anterior. */
  async subirArchivoDocumento(actor: Actor, documentoId: number, archivo: ArchivoSubido) {
    const [doc] = await this.db.select().from(documentos).where(eq(documentos.id, documentoId));
    if (!doc) throw new NoEncontrado("Documento", documentoId);
    const { nombre, mime, extension, tamano } = validarArchivo(archivo, ["pdf", "jpg", "png"]);
    const clave = `documentos/${documentoId}/${crypto.randomUUID()}${extension}`;
    await this.almacen.guardar(clave, archivo.contenido);
    const valores = {
      archivoClave: clave,
      archivoNombre: nombre,
      archivoMime: mime,
      archivoTamano: tamano,
      archivoSubidoPor: actor.usuarioId,
      archivoSubidoEn: ahora(),
    };
    const [fila] = await this.db.update(documentos).set(valores).where(eq(documentos.id, documentoId)).returning();
    if (!fila) throw new Error("No se guardó el archivo");
    await this.auditoria.registrar(this.db, actor, "documento.archivo", "documento", documentoId, doc.archivoNombre, {
      nombre,
      tamano,
    });
    return sinClave(fila);
  }

  async descargarArchivoDocumento(documentoId: number) {
    const [doc] = await this.db.select().from(documentos).where(eq(documentos.id, documentoId));
    if (!doc?.archivoClave) throw new NoEncontrado("Archivo del documento", documentoId);
    const contenido = await this.almacen.leer(doc.archivoClave);
    if (!contenido) throw new NoEncontrado("Archivo del documento", documentoId);
    return { nombre: doc.archivoNombre ?? "documento", mime: doc.archivoMime ?? "application/octet-stream", contenido };
  }

  // ---------- Fotos de la unidad ----------

  async fotosDe(unidadId: number) {
    await this.obtenerUnidad(unidadId);
    const filas = await this.db
      .select()
      .from(fotosUnidad)
      .where(eq(fotosUnidad.unidadId, unidadId))
      .orderBy(asc(fotosUnidad.id));
    return filas.map(({ clave: _clave, ...f }) => f);
  }

  async subirFoto(actor: Actor, unidadId: number, archivo: ArchivoSubido) {
    await this.obtenerUnidad(unidadId);
    const { nombre, mime, extension, tamano } = validarArchivo(archivo, ["jpg", "png"]);
    const clave = `unidades/${unidadId}/${crypto.randomUUID()}${extension}`;
    await this.almacen.guardar(clave, archivo.contenido);
    const [fila] = await this.db
      .insert(fotosUnidad)
      .values({ unidadId, nombre, mime, tamano, clave, subidoPor: actor.usuarioId, subidoEn: ahora() })
      .returning();
    if (!fila) throw new Error("No se guardó la foto");
    await this.auditoria.registrar(this.db, actor, "unidad.foto", "unidad", unidadId, null, {
      fotoId: fila.id,
      nombre,
    });
    const { clave: _clave, ...foto } = fila;
    return foto;
  }

  async descargarFoto(unidadId: number, fotoId: number) {
    const [foto] = await this.db.select().from(fotosUnidad).where(eq(fotosUnidad.id, fotoId));
    if (!foto || foto.unidadId !== unidadId) throw new NoEncontrado("Foto", fotoId);
    const contenido = await this.almacen.leer(foto.clave);
    if (!contenido) throw new NoEncontrado("Archivo de la foto", fotoId);
    return { nombre: foto.nombre, mime: foto.mime, contenido };
  }

  /** Documentos que entraron en su ventana de alerta o ya vencieron, con su unidad o chofer. */
  async documentosPorVencer(fecha = hoy()) {
    const tipos = await this.db.select().from(tiposDocumento).where(eq(tiposDocumento.activo, true));
    const docs = await this.db.select().from(documentos);
    const listaUnidades = await this.db.select().from(unidades).where(eq(unidades.activo, true));
    const listaChoferes = await this.db.select().from(choferes).where(eq(choferes.activo, true));
    const listaTransportistas = await this.db.select().from(transportistas).where(eq(transportistas.activo, true));
    const alertas: {
      documentoId: number;
      tipo: string;
      numero: string | null;
      vence: string;
      estado: "POR_VENCER" | "VENCIDO";
      titular: { clase: "UNIDAD" | "CHOFER" | "TRANSPORTISTA"; id: number; nombre: string };
    }[] = [];
    for (const doc of docs) {
      const tipo = tipos.find((t) => t.id === doc.tipoDocumentoId);
      if (!tipo?.conVencimiento || !doc.vence) continue;
      const estado = estadoDocumento(tipo, doc, fecha, fecha);
      if (estado !== "POR_VENCER" && estado !== "VENCIDO") continue;
      const titular = doc.unidadId
        ? listaUnidades.find((u) => u.id === doc.unidadId) && {
            clase: "UNIDAD" as const,
            id: doc.unidadId,
            nombre: listaUnidades.find((u) => u.id === doc.unidadId)?.placaTracto ?? "",
          }
        : doc.choferId
          ? listaChoferes.find((c) => c.id === doc.choferId) && {
              clase: "CHOFER" as const,
              id: doc.choferId,
              nombre: listaChoferes.find((c) => c.id === doc.choferId)?.nombre ?? "",
            }
          : listaTransportistas.find((t) => t.id === doc.transportistaId) && {
              clase: "TRANSPORTISTA" as const,
              id: doc.transportistaId ?? 0,
              nombre: listaTransportistas.find((t) => t.id === doc.transportistaId)?.razonSocial ?? "",
            };
      if (!titular) continue;
      alertas.push({ documentoId: doc.id, tipo: tipo.nombre, numero: doc.numero, vence: doc.vence, estado, titular });
    }
    return alertas.sort((a, b) => a.vence.localeCompare(b.vence));
  }

  // ---------- Reglas de calificación del chofer ----------

  reglas() {
    return this.db.select().from(reglasChofer).orderBy(asc(reglasChofer.id));
  }

  async guardarRegla(actor: Actor, id: number | null, datos: DatosRegla) {
    if (rangoLicencia(datos.licenciaMinima) < 0) {
      throw new ReglaIncumplida(`Categoría de licencia desconocida: ${datos.licenciaMinima}`, "LICENCIA_INVALIDA");
    }
    if (datos.tipoVehiculoId) await this.obtenerTipoVehiculo(datos.tipoVehiculoId);
    if (datos.claseCarga) await this.validarClases([datos.claseCarga]);
    const valores = { ...datos, licenciaMinima: datos.licenciaMinima.toUpperCase() };
    const anterior = id ? (await this.db.select().from(reglasChofer).where(eq(reglasChofer.id, id)))[0] : null;
    if (id && !anterior) throw new NoEncontrado("Regla", id);
    return this.db.transaction(async (tx) => {
      const sello = { actualizadoPor: actor.usuarioId, actualizadoEn: ahora() };
      const [fila] = id
        ? await tx
            .update(reglasChofer)
            .set({ ...valores, ...sello })
            .where(eq(reglasChofer.id, id))
            .returning()
        : await tx
            .insert(reglasChofer)
            .values({ ...valores, ...sello })
            .returning();
      if (!fila) throw new Error("No se guardó la regla");
      await this.auditar(tx, actor, "regla_chofer", fila.id, anterior ?? null, valores);
      return fila;
    });
  }

  // ---------- Datos para la verificación ----------

  /** Todo lo que la verificación necesita, en una sola lectura. */
  async datosVerificacion() {
    const [listaUnidades, listaChoferes, listaTransportistas, tipos, tiposDoc, docs, listaReglas] = await Promise.all([
      this.db.select().from(unidades).where(eq(unidades.activo, true)),
      this.db.select().from(choferes).where(eq(choferes.activo, true)),
      this.db.select().from(transportistas),
      this.db.select().from(tiposVehiculo),
      this.db.select().from(tiposDocumento).where(eq(tiposDocumento.activo, true)),
      this.db.select().from(documentos),
      this.db.select().from(reglasChofer).where(eq(reglasChofer.activo, true)),
    ]);
    return {
      unidades: listaUnidades,
      choferes: listaChoferes,
      transportistas: listaTransportistas,
      tiposVehiculo: tipos,
      tiposDocumento: tiposDoc,
      documentos: docs,
      reglas: listaReglas,
    };
  }

  // ---------- Internos ----------

  private async resumenDocumentos(aplicaA: "UNIDAD" | "CHOFER" | "TRANSPORTISTA") {
    const tipos = (await this.tiposDocumento()).filter((t) => t.aplicaA === aplicaA && t.activo && t.obligatorio);
    const docs = await this.db.select().from(documentos);
    const titularDe = (d: typeof documentos.$inferSelect) =>
      aplicaA === "UNIDAD" ? d.unidadId : aplicaA === "CHOFER" ? d.choferId : d.transportistaId;
    const ids = new Set(docs.map(titularDe).filter((x): x is number => x != null));
    const fecha = hoy();
    const mapa = new Map<number, ReturnType<typeof resumirDocumentos>>();
    for (const id of ids) {
      const estados = tipos.map((t) =>
        estadoDocumento(
          t,
          docs.find((d) => d.tipoDocumentoId === t.id && titularDe(d) === id),
          fecha,
          fecha,
        ),
      );
      mapa.set(id, resumirDocumentos(estados));
    }
    return mapa;
  }

  private async vencimientoPorCodigo(codigo: string) {
    const [tipo] = await this.db.select().from(tiposDocumento).where(eq(tiposDocumento.codigo, codigo));
    if (!tipo) return new Map<number, string | null>();
    const docs = await this.db.select().from(documentos).where(eq(documentos.tipoDocumentoId, tipo.id));
    return new Map(docs.filter((d) => d.choferId != null).map((d) => [d.choferId as number, d.vence]));
  }

  private async validarClases(codigos: string[]) {
    const validas = new Set((await this.clasesCarga()).map((c) => c.codigo));
    const invalidas = codigos.filter((c) => !validas.has(c));
    if (invalidas.length) throw new ReglaIncumplida(`Clases de carga desconocidas: ${invalidas.join(", ")}`);
  }

  private auditar(
    tx: Parameters<Auditoria["registrar"]>[0],
    actor: Actor,
    entidad: Entidad,
    id: number,
    anterior: unknown,
    nuevo: unknown,
  ) {
    return this.auditoria.registrar(
      tx,
      actor,
      `${entidad}.${anterior ? "editar" : "crear"}`,
      entidad,
      id,
      anterior,
      nuevo,
    );
  }
}
