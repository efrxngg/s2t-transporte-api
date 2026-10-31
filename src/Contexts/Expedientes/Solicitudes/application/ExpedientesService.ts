import { asc, eq } from "drizzle-orm";
import type { ParametrosFacade } from "../../../Parametros/Shared/application/ParametrosFacade";
import type { Auditoria } from "../../../Shared/application/Auditoria";
import type { Actor } from "../../../Shared/domain/Actor";
import { dec, esNumeroPositivo } from "../../../Shared/domain/Dinero";
import { NoEncontrado, ReglaIncumplida } from "../../../Shared/domain/errors";
import { ahora, anio, hoy } from "../../../Shared/domain/Fecha";
import type { Db } from "../../../Shared/infrastructure/persistence/db";
import type { ClientesService, DatosClienteNuevo } from "../../Clientes/application/ClientesService";
import type { AlmacenAdjuntos } from "../../Shared/infrastructure/AlmacenAdjuntos";
import { numeroExpediente } from "../../Shared/infrastructure/Numeracion";
import {
  adjuntos,
  asignaciones,
  cotizaciones,
  cotizacionLineas,
  expedientes,
  solicitudes,
} from "../../Shared/infrastructure/schema";

export type DatosSolicitud = {
  canal: "CORREO" | "TELEFONO" | "WHATSAPP" | "PORTAL";
  servicio: "NACIONAL" | "INTERNACIONAL";
  origen: string;
  destino: string;
  exportador: string | null;
  direccionCargue: string | null;
  fechaCargue: string;
  tipoCarga: string;
  claseCarga: string;
  pesoKg: string;
  volumenM3: string;
  bultos: string | null;
  valorMercancia: string | null;
  requiereCustodia: boolean;
  condiciones: string | null;
};

export type ClienteDeSolicitud = { id: number } | { nuevo: DatosClienteNuevo };

const TIPOS_ADJUNTO = new Map([
  ["application/pdf", ".pdf"],
  ["message/rfc822", ".eml"],
]);
const MAX_ADJUNTO = 10 * 1024 * 1024;

export class ExpedientesService {
  constructor(
    private readonly db: Db,
    private readonly auditoria: Auditoria,
    private readonly clientes: ClientesService,
    private readonly parametros: ParametrosFacade,
    private readonly almacen: AlmacenAdjuntos,
  ) {}

  /** Al guardar, la solicitud abre su expediente con número EXP-AAAA-NNNN en estado Solicitado. */
  async crear(actor: Actor, cliente: ClienteDeSolicitud, datos: DatosSolicitud) {
    await this.validarSolicitud(datos);
    if ("id" in cliente) await this.clientes.obtener(cliente.id);
    const id = await this.db.transaction(async (tx) => {
      const clienteId =
        "id" in cliente ? cliente.id : (await this.clientes.crearProspecto(tx, actor, cliente.nuevo)).id;
      const momento = ahora();
      const numero = await numeroExpediente(tx, anio(hoy()));
      const [exp] = await tx
        .insert(expedientes)
        .values({
          numero,
          estado: "SOLICITADO",
          abiertoEn: momento,
          creadoPor: actor.usuarioId,
          actualizadoEn: momento,
        })
        .returning();
      if (!exp) throw new Error("No se creó el expediente");
      await tx
        .insert(solicitudes)
        .values({ ...datos, expedienteId: exp.id, clienteId, actualizadoPor: actor.usuarioId, actualizadoEn: momento });
      await this.auditoria.registrar(tx, actor, "solicitud.crear", "expediente", exp.id, null, {
        numero,
        clienteId,
        ...datos,
      });
      return exp.id;
    });
    return this.detalle(id);
  }

  /** La solicitud se corrige mientras la cotización no se haya enviado. */
  async editarSolicitud(actor: Actor, expedienteId: number, cliente: ClienteDeSolicitud, datos: DatosSolicitud) {
    const exp = await this.expediente(expedienteId);
    if (exp.estado !== "SOLICITADO") {
      throw new ReglaIncumplida("Solo se edita una solicitud en estado Solicitado", "ESTADO_INVALIDO");
    }
    await this.validarSolicitud(datos);
    const [anterior] = await this.db.select().from(solicitudes).where(eq(solicitudes.expedienteId, expedienteId));
    await this.db.transaction(async (tx) => {
      const clienteId =
        "id" in cliente ? cliente.id : (await this.clientes.crearProspecto(tx, actor, cliente.nuevo)).id;
      await tx
        .update(solicitudes)
        .set({ ...datos, clienteId, actualizadoPor: actor.usuarioId, actualizadoEn: ahora() })
        .where(eq(solicitudes.expedienteId, expedienteId));
      await tx.update(expedientes).set({ actualizadoEn: ahora() }).where(eq(expedientes.id, expedienteId));
      await this.auditoria.registrar(tx, actor, "solicitud.editar", "expediente", expedienteId, anterior, {
        clienteId,
        ...datos,
      });
    });
    return this.detalle(expedienteId);
  }

  async adjuntar(
    actor: Actor,
    expedienteId: number,
    tipo: "SOLICITUD" | "ACEPTACION",
    archivo: { nombre: string; mime: string; contenido: ArrayBuffer },
  ) {
    await this.expediente(expedienteId);
    const nombre = archivo.nombre.trim() || "adjunto";
    const extension = nombre.toLowerCase().slice(nombre.lastIndexOf("."));
    const mime = TIPOS_ADJUNTO.has(archivo.mime)
      ? archivo.mime
      : extension === ".eml"
        ? "message/rfc822"
        : extension === ".pdf"
          ? "application/pdf"
          : null;
    if (!mime) throw new ReglaIncumplida("Solo se aceptan archivos PDF o .eml", "TIPO_ADJUNTO_INVALIDO");
    if (archivo.contenido.byteLength === 0) throw new ReglaIncumplida("El archivo está vacío", "ADJUNTO_VACIO");
    if (archivo.contenido.byteLength > MAX_ADJUNTO)
      throw new ReglaIncumplida("El archivo supera 10 MB", "ADJUNTO_GRANDE");
    const clave = `${expedienteId}/${crypto.randomUUID()}${TIPOS_ADJUNTO.get(mime)}`;
    await this.almacen.guardar(clave, archivo.contenido);
    const [fila] = await this.db
      .insert(adjuntos)
      .values({
        expedienteId,
        tipo,
        nombreArchivo: nombre,
        mime,
        tamano: archivo.contenido.byteLength,
        clave,
        subidoPor: actor.usuarioId,
        subidoEn: ahora(),
      })
      .returning();
    if (!fila) throw new Error("No se guardó el adjunto");
    await this.auditoria.registrar(this.db, actor, "adjunto.subir", "expediente", expedienteId, null, {
      adjuntoId: fila.id,
      tipo,
      nombre,
    });
    return fila;
  }

  async descargarAdjunto(expedienteId: number, adjuntoId: number) {
    const [fila] = await this.db.select().from(adjuntos).where(eq(adjuntos.id, adjuntoId));
    if (!fila || fila.expedienteId !== expedienteId) throw new NoEncontrado("Adjunto", adjuntoId);
    const contenido = await this.almacen.leer(fila.clave);
    if (!contenido) throw new NoEncontrado("Archivo del adjunto", adjuntoId);
    return { ...fila, contenido };
  }

  async expediente(id: number) {
    const [exp] = await this.db.select().from(expedientes).where(eq(expedientes.id, id));
    if (!exp) throw new NoEncontrado("Expediente", id);
    return exp;
  }

  async idPorNumero(numero: string) {
    const [exp] = await this.db.select({ id: expedientes.id }).from(expedientes).where(eq(expedientes.numero, numero));
    if (!exp) throw new NoEncontrado("Expediente", numero);
    return exp.id;
  }

  /** Vista completa del expediente: solicitud, cliente, cotización, asignación y adjuntos. */
  async detalle(id: number) {
    const exp = await this.expediente(id);
    const [solicitud] = await this.db.select().from(solicitudes).where(eq(solicitudes.expedienteId, id));
    if (!solicitud) throw new NoEncontrado("Solicitud del expediente", id);
    const cliente = await this.clientes.obtener(solicitud.clienteId);
    const [cot] = await this.db.select().from(cotizaciones).where(eq(cotizaciones.expedienteId, id));
    const lineas = cot
      ? await this.db
          .select()
          .from(cotizacionLineas)
          .where(eq(cotizacionLineas.cotizacionId, cot.id))
          .orderBy(asc(cotizacionLineas.orden))
      : [];
    const [asignacion] = await this.db.select().from(asignaciones).where(eq(asignaciones.expedienteId, id));
    const listaAdjuntos = await this.db
      .select()
      .from(adjuntos)
      .where(eq(adjuntos.expedienteId, id))
      .orderBy(asc(adjuntos.id));
    const nombres = await this.parametros.nombresUsuarios(
      [
        exp.creadoPor,
        exp.decididoPor,
        cot?.creadoPor,
        cot?.enviadaPor,
        cot?.aceptadaPor,
        cot?.aprobacionManualPor,
        asignacion?.verificadoPor,
        ...listaAdjuntos.map((a) => a.subidoPor),
      ].filter((x): x is number => x != null),
    );
    const usuario = (uid: number | null | undefined) =>
      uid == null ? null : { id: uid, nombre: nombres.get(uid) ?? `#${uid}` };
    return {
      id: exp.id,
      numero: exp.numero,
      estado: exp.estado,
      abiertoEn: exp.abiertoEn,
      actualizadoEn: exp.actualizadoEn,
      creadoPor: usuario(exp.creadoPor),
      motivoRechazo: exp.motivoRechazo,
      decididoPor: usuario(exp.decididoPor),
      decididoEn: exp.decididoEn,
      cliente,
      solicitud,
      cotizacion: cot
        ? {
            ...cot,
            lineas,
            creadoPor: usuario(cot.creadoPor),
            enviadaPor: usuario(cot.enviadaPor),
            aceptadaPor: usuario(cot.aceptadaPor),
            aprobacionManualPor: usuario(cot.aprobacionManualPor),
          }
        : null,
      asignacion: asignacion ? { ...asignacion, verificadoPor: usuario(asignacion.verificadoPor) } : null,
      adjuntos: listaAdjuntos.map(({ clave: _clave, ...a }) => ({ ...a, subidoPor: usuario(a.subidoPor) })),
    };
  }

  private async validarSolicitud(datos: DatosSolicitud) {
    if (!esNumeroPositivo(datos.pesoKg))
      throw new ReglaIncumplida("El tonelaje debe ser mayor que cero", "PESO_INVALIDO");
    if (!esNumeroPositivo(datos.volumenM3)) {
      throw new ReglaIncumplida("El volumen debe ser mayor que cero", "VOLUMEN_INVALIDO");
    }
    if (datos.valorMercancia != null && dec(datos.valorMercancia).isNegative()) {
      throw new ReglaIncumplida("El valor de la mercancía no puede ser negativo");
    }
    const clases = await this.parametros.clasesCarga();
    if (!clases.some((c) => c.codigo === datos.claseCarga)) {
      throw new ReglaIncumplida(`Clase de carga desconocida: ${datos.claseCarga}`, "CLASE_INVALIDA");
    }
  }
}

export type DetalleExpediente = Awaited<ReturnType<ExpedientesService["detalle"]>>;
