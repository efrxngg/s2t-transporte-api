import { and, asc, eq, like, or } from "drizzle-orm";
import { estadoDocumento, type ParametrosFacade } from "../../../Parametros/Shared/application/ParametrosFacade";
import type { Auditoria } from "../../../Shared/application/Auditoria";
import type { Actor } from "../../../Shared/domain/Actor";
import { type ArchivoSubido, validarArchivo } from "../../../Shared/domain/Archivo";
import { Conflicto, NoEncontrado, ReglaIncumplida } from "../../../Shared/domain/errors";
import { ahora, hoy } from "../../../Shared/domain/Fecha";
import type { AlmacenAdjuntos } from "../../../Shared/infrastructure/AlmacenAdjuntos";
import type { Db, DbOTx } from "../../../Shared/infrastructure/persistence/db";
import { clienteDocumentos, clientes } from "../../Shared/infrastructure/schema";

export type DatosClienteNuevo = {
  razonSocial: string;
  identificacion: string;
  direccion: string | null;
  contacto: string;
  telefono: string;
  correo: string;
};

export type DatosDocumentoCliente = { tipoDocumentoId: number; numero: string | null; vence: string | null };

type FilaDocumento = typeof clienteDocumentos.$inferSelect;

function sinClave(doc: FilaDocumento) {
  const { archivoClave, ...resto } = doc;
  return { ...resto, tieneArchivo: archivoClave != null };
}

export class ClientesService {
  constructor(
    private readonly db: Db,
    private readonly auditoria: Auditoria,
    private readonly parametros: ParametrosFacade,
    private readonly almacen: AlmacenAdjuntos,
  ) {}

  /** Búsqueda para la solicitud y el registro de clientes, con el resumen de sus documentos. */
  async buscar(texto?: string, estado?: "PROSPECTO" | "REGISTRADO") {
    const q = texto?.trim();
    const filtroTexto = q
      ? or(like(clientes.razonSocial, `%${q}%`), like(clientes.identificacion, `%${q}%`))
      : undefined;
    const lista = await this.db
      .select()
      .from(clientes)
      .where(and(filtroTexto, estado ? eq(clientes.estado, estado) : undefined))
      .orderBy(asc(clientes.razonSocial))
      .limit(q ? 30 : 500);
    const tipos = (await this.parametros.tiposDocumentoDe("CLIENTE")).filter((t) => t.obligatorio);
    const docs = await this.db.select().from(clienteDocumentos);
    const fecha = hoy();
    return lista.map((c) => {
      const estados = tipos.map((t) =>
        estadoDocumento(
          t,
          docs.find((d) => d.clienteId === c.id && d.tipoDocumentoId === t.id),
          fecha,
          fecha,
        ),
      );
      return {
        ...c,
        documentos: {
          total: tipos.length,
          vigentes: estados.filter((e) => e === "VIGENTE" || e === "POR_VENCER").length,
          vencidos: estados.filter((e) => e === "VENCIDO").length,
        },
      };
    });
  }

  async obtener(id: number, db: DbOTx = this.db) {
    const [c] = await db.select().from(clientes).where(eq(clientes.id, id));
    if (!c) throw new NoEncontrado("Cliente", id);
    return c;
  }

  /** Ficha del cliente (formato 4) con sus documentos, el estado de cada uno y si puede pasar a Registrado. */
  async ficha(id: number) {
    const cliente = await this.obtener(id);
    const tipos = await this.parametros.tiposDocumentoDe("CLIENTE");
    const docs = await this.db.select().from(clienteDocumentos).where(eq(clienteDocumentos.clienteId, id));
    const fecha = hoy();
    const documentos = tipos.map((tipo) => {
      const doc = docs.find((d) => d.tipoDocumentoId === tipo.id);
      return { tipo, documento: doc ? sinClave(doc) : null, estado: estadoDocumento(tipo, doc, fecha, fecha) };
    });
    const faltantes = documentos
      .filter((d) => d.tipo.obligatorio)
      .filter((d) => !d.documento?.tieneArchivo || !["VIGENTE", "POR_VENCER"].includes(d.estado))
      .map((d) => d.tipo.nombre);
    const nombres = await this.parametros.nombresUsuarios(
      [cliente.registradoPor, cliente.creadoPor].filter((x) => x != null),
    );
    return {
      ...cliente,
      registradoPorNombre: cliente.registradoPor ? (nombres.get(cliente.registradoPor) ?? null) : null,
      documentos,
      faltantesParaRegistrar: faltantes,
    };
  }

  /**
   * Condiciones de pago a crédito que Gerencia le autoriza al cliente (su límite de crédito). Las
   * de contado o anticipo valen siempre y no hace falta marcarlas.
   */
  async guardarCondicionesPago(actor: Actor, id: number, condicionesPagoIds: number[]) {
    const anterior = await this.obtener(id);
    const catalogo = await this.parametros.condicionesPago();
    const ids = [...new Set(condicionesPagoIds)];
    const desconocida = ids.find((x) => !catalogo.some((c) => c.id === x));
    if (desconocida != null) throw new NoEncontrado("Condición de pago", desconocida);
    await this.db.transaction(async (tx) => {
      await tx
        .update(clientes)
        .set({ condicionesPagoIds: ids, actualizadoPor: actor.usuarioId, actualizadoEn: ahora() })
        .where(eq(clientes.id, id));
      await this.auditoria.registrar(
        tx,
        actor,
        "cliente.condiciones_pago",
        "cliente",
        id,
        { condicionesPagoIds: anterior.condicionesPagoIds },
        { condicionesPagoIds: ids },
      );
    });
    return this.ficha(id);
  }

  async crear(actor: Actor, datos: DatosClienteNuevo) {
    const cliente = await this.db.transaction((tx) => this.crearProspecto(tx, actor, datos));
    return this.ficha(cliente.id);
  }

  /** Un cliente nuevo entra como prospecto; sus documentos se piden en el registro de cliente. */
  async crearProspecto(tx: DbOTx, actor: Actor, datos: DatosClienteNuevo) {
    const identificacion = datos.identificacion.trim();
    const [existe] = await tx.select().from(clientes).where(eq(clientes.identificacion, identificacion));
    if (existe) {
      throw new Conflicto(
        `${existe.razonSocial} ya está registrado con la identificación ${identificacion}`,
        "CLIENTE_DUPLICADO",
      );
    }
    const [cliente] = await tx
      .insert(clientes)
      .values({ ...datos, identificacion, estado: "PROSPECTO", creadoPor: actor.usuarioId, creadoEn: ahora() })
      .returning();
    if (!cliente) throw new Error("No se creó el cliente");
    await this.auditoria.registrar(tx, actor, "cliente.crear", "cliente", cliente.id, null, datos);
    return cliente;
  }

  async editar(actor: Actor, id: number, datos: DatosClienteNuevo) {
    const anterior = await this.obtener(id);
    const identificacion = datos.identificacion.trim();
    if (identificacion !== anterior.identificacion) {
      const [otro] = await this.db.select().from(clientes).where(eq(clientes.identificacion, identificacion));
      if (otro)
        throw new Conflicto(`${otro.razonSocial} ya usa la identificación ${identificacion}`, "CLIENTE_DUPLICADO");
    }
    await this.db.transaction(async (tx) => {
      await tx
        .update(clientes)
        .set({ ...datos, identificacion, actualizadoPor: actor.usuarioId, actualizadoEn: ahora() })
        .where(eq(clientes.id, id));
      await this.auditoria.registrar(tx, actor, "cliente.editar", "cliente", id, anterior, datos);
    });
    return this.ficha(id);
  }

  /** Número y vencimiento de un documento del cliente; uno por tipo. */
  async guardarDocumento(actor: Actor, clienteId: number, datos: DatosDocumentoCliente) {
    await this.obtener(clienteId);
    const tipo = await this.tipoCliente(datos.tipoDocumentoId);
    if (tipo.conVencimiento && !datos.vence) {
      throw new ReglaIncumplida(`${tipo.nombre} necesita fecha de vencimiento`, "VENCIMIENTO_OBLIGATORIO");
    }
    const valores = {
      numero: datos.numero,
      vence: tipo.conVencimiento ? datos.vence : null,
      actualizadoPor: actor.usuarioId,
      actualizadoEn: ahora(),
    };
    const anterior = await this.documento(clienteId, tipo.id);
    await this.db.transaction(async (tx) => {
      if (anterior) await tx.update(clienteDocumentos).set(valores).where(eq(clienteDocumentos.id, anterior.id));
      else await tx.insert(clienteDocumentos).values({ clienteId, tipoDocumentoId: tipo.id, ...valores });
      await this.auditoria.registrar(tx, actor, "cliente.documento", "cliente", clienteId, anterior ?? null, {
        tipo: tipo.nombre,
        ...valores,
      });
    });
    return this.ficha(clienteId);
  }

  /** El PDF o la imagen del documento; uno nuevo reemplaza al anterior (R31). */
  async subirArchivo(actor: Actor, clienteId: number, tipoDocumentoId: number, archivo: ArchivoSubido) {
    await this.obtener(clienteId);
    const tipo = await this.tipoCliente(tipoDocumentoId);
    const { nombre, mime, extension, tamano } = validarArchivo(archivo, ["pdf", "jpg", "png"]);
    const clave = `clientes/${clienteId}/${crypto.randomUUID()}${extension}`;
    await this.almacen.guardar(clave, archivo.contenido);
    const valores = {
      archivoClave: clave,
      archivoNombre: nombre,
      archivoMime: mime,
      archivoTamano: tamano,
      archivoSubidoPor: actor.usuarioId,
      archivoSubidoEn: ahora(),
    };
    const anterior = await this.documento(clienteId, tipo.id);
    if (anterior) await this.db.update(clienteDocumentos).set(valores).where(eq(clienteDocumentos.id, anterior.id));
    else await this.db.insert(clienteDocumentos).values({ clienteId, tipoDocumentoId: tipo.id, ...valores });
    await this.auditoria.registrar(this.db, actor, "cliente.documento.archivo", "cliente", clienteId, null, {
      tipo: tipo.nombre,
      nombre,
      tamano,
    });
    return this.ficha(clienteId);
  }

  async descargarArchivo(clienteId: number, tipoDocumentoId: number) {
    const doc = await this.documento(clienteId, tipoDocumentoId);
    if (!doc?.archivoClave) throw new NoEncontrado("Archivo del documento", tipoDocumentoId);
    const contenido = await this.almacen.leer(doc.archivoClave);
    if (!contenido) throw new NoEncontrado("Archivo del documento", tipoDocumentoId);
    return { nombre: doc.archivoNombre ?? "documento", mime: doc.archivoMime ?? "application/octet-stream", contenido };
  }

  /** Un prospecto pasa a Registrado solo con sus documentos obligatorios cargados y vigentes (R30). */
  async registrar(actor: Actor, clienteId: number) {
    const ficha = await this.ficha(clienteId);
    if (ficha.estado === "REGISTRADO") throw new ReglaIncumplida("El cliente ya está registrado", "ESTADO_INVALIDO");
    if (ficha.faltantesParaRegistrar.length) {
      throw new ReglaIncumplida(
        `Faltan documentos cargados y vigentes: ${ficha.faltantesParaRegistrar.join(", ")}`,
        "DOCUMENTOS_INCOMPLETOS",
        ficha.faltantesParaRegistrar,
      );
    }
    await this.db.transaction(async (tx) => {
      await tx
        .update(clientes)
        .set({ estado: "REGISTRADO", registradoPor: actor.usuarioId, registradoEn: ahora() })
        .where(eq(clientes.id, clienteId));
      await this.auditoria.registrar(
        tx,
        actor,
        "cliente.registrar",
        "cliente",
        clienteId,
        { estado: "PROSPECTO" },
        {
          estado: "REGISTRADO",
        },
      );
    });
    return this.ficha(clienteId);
  }

  /** Documentos de clientes en su ventana de alerta, para el panel del tablero. */
  async documentosPorVencer(fecha = hoy()) {
    const tipos = await this.parametros.tiposDocumentoDe("CLIENTE");
    const filas = await this.db
      .select({ doc: clienteDocumentos, cliente: clientes })
      .from(clienteDocumentos)
      .innerJoin(clientes, eq(clientes.id, clienteDocumentos.clienteId));
    return filas.flatMap(({ doc, cliente }) => {
      const tipo = tipos.find((t) => t.id === doc.tipoDocumentoId);
      if (!tipo?.conVencimiento || !doc.vence) return [];
      const estado = estadoDocumento(tipo, doc, fecha, fecha);
      if (estado !== "POR_VENCER" && estado !== "VENCIDO") return [];
      return [
        {
          documentoId: doc.id,
          tipo: tipo.nombre,
          numero: doc.numero,
          vence: doc.vence,
          estado,
          titular: { clase: "CLIENTE" as const, id: cliente.id, nombre: cliente.razonSocial },
        },
      ];
    });
  }

  private async documento(clienteId: number, tipoDocumentoId: number) {
    const [doc] = await this.db
      .select()
      .from(clienteDocumentos)
      .where(and(eq(clienteDocumentos.clienteId, clienteId), eq(clienteDocumentos.tipoDocumentoId, tipoDocumentoId)));
    return doc ?? null;
  }

  private async tipoCliente(tipoDocumentoId: number) {
    const tipo = (await this.parametros.tiposDocumentoDe("CLIENTE")).find((t) => t.id === tipoDocumentoId);
    if (!tipo) throw new NoEncontrado("Tipo de documento de cliente", tipoDocumentoId);
    return tipo;
  }
}
