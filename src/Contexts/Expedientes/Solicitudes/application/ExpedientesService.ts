import { and, asc, desc, eq, isNotNull } from "drizzle-orm";
import {
  nombreLocalidad,
  type ParametrosFacade,
  paisDelTexto,
  servicioEntre,
} from "../../../Parametros/Shared/application/ParametrosFacade";
import type { Auditoria } from "../../../Shared/application/Auditoria";
import type { Actor } from "../../../Shared/domain/Actor";
import { type ArchivoSubido, validarArchivo } from "../../../Shared/domain/Archivo";
import { dec, esNumeroPositivo } from "../../../Shared/domain/Dinero";
import { NoEncontrado, ReglaIncumplida } from "../../../Shared/domain/errors";
import { ahora, anio, hoy, sumarDias } from "../../../Shared/domain/Fecha";
import { normalizarTexto } from "../../../Shared/domain/Validaciones";
import type { AlmacenAdjuntos } from "../../../Shared/infrastructure/AlmacenAdjuntos";
import type { Db } from "../../../Shared/infrastructure/persistence/db";
import type { ClientesService, DatosClienteNuevo } from "../../Clientes/application/ClientesService";
import { numeroExpediente } from "../../Shared/infrastructure/Numeracion";
import {
  adjuntos,
  asignaciones,
  cotizaciones,
  cotizacionLineas,
  expedientes,
  solicitudes,
} from "../../Shared/infrastructure/schema";

type Servicio = "NACIONAL" | "INTERNACIONAL";

/** Lo que llega del formulario: cada extremo es una localidad del catálogo o una ciudad escrita. */
export type EntradaSolicitud = {
  canal: "CORREO" | "TELEFONO" | "WHATSAPP" | "PORTAL";
  servicio: Servicio | null;
  origenId: number | null;
  origen: string | null;
  destinoId: number | null;
  destino: string | null;
  // Punto elegido en el mapa para una ciudad no catalogada; con localidad del catálogo se ignora.
  origenLatitud?: number | null;
  origenLongitud?: number | null;
  destinoLatitud?: number | null;
  destinoLongitud?: number | null;
  exportador: string | null;
  direccionCargue: string | null;
  direccionEntrega: string | null;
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

export class ExpedientesService {
  constructor(
    private readonly db: Db,
    private readonly auditoria: Auditoria,
    private readonly clientes: ClientesService,
    private readonly parametros: ParametrosFacade,
    private readonly almacen: AlmacenAdjuntos,
  ) {}

  /** Al guardar, la solicitud abre su expediente con número EXP-AAAA-NNNN en estado Solicitado. */
  async crear(actor: Actor, cliente: ClienteDeSolicitud, entrada: EntradaSolicitud) {
    const datos = await this.validarSolicitud(entrada, null);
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
  async editarSolicitud(actor: Actor, expedienteId: number, cliente: ClienteDeSolicitud, entrada: EntradaSolicitud) {
    const exp = await this.expediente(expedienteId);
    if (exp.estado !== "SOLICITADO") {
      throw new ReglaIncumplida("Solo se edita una solicitud en estado Solicitado", "ESTADO_INVALIDO");
    }
    const [anterior] = await this.db.select().from(solicitudes).where(eq(solicitudes.expedienteId, expedienteId));
    const datos = await this.validarSolicitud(entrada, anterior ?? null);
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

  async adjuntar(actor: Actor, expedienteId: number, tipo: "SOLICITUD" | "ACEPTACION", archivo: ArchivoSubido) {
    await this.expediente(expedienteId);
    const { nombre, mime, extension, tamano } = validarArchivo(archivo, ["pdf", "eml"]);
    const clave = `${expedienteId}/${crypto.randomUUID()}${extension}`;
    await this.almacen.guardar(clave, archivo.contenido);
    const [fila] = await this.db
      .insert(adjuntos)
      .values({
        expedienteId,
        tipo,
        nombreArchivo: nombre,
        mime,
        tamano,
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

  /**
   * Condiciones comerciales de la última cotización enviada al cliente (o de la última que tenga
   * alguna), para sugerirlas en una cotización nueva. excluir deja fuera el expediente que se cotiza.
   */
  async ultimasCondiciones(clienteId: number, excluir?: number) {
    const filas = await this.db
      .select({
        expedienteId: cotizaciones.expedienteId,
        numero: cotizaciones.numero,
        estado: cotizaciones.estado,
        vigenciaDias: cotizaciones.vigenciaDias,
        condicionPagoId: cotizaciones.condicionPagoId,
        formaPago: cotizaciones.formaPago,
        transitoDias: cotizaciones.transitoDias,
        fecha: cotizaciones.actualizadoEn,
      })
      .from(cotizaciones)
      .innerJoin(solicitudes, eq(solicitudes.expedienteId, cotizaciones.expedienteId))
      .where(eq(solicitudes.clienteId, clienteId))
      .orderBy(desc(cotizaciones.actualizadoEn), desc(cotizaciones.id));
    const candidatas = filas.filter(
      (f) => f.expedienteId !== excluir && (f.vigenciaDias != null || f.formaPago || f.transitoDias != null),
    );
    const ultima = candidatas.find((f) => f.estado !== "BORRADOR") ?? candidatas[0];
    if (!ultima) return null;
    const { expedienteId: _, ...condiciones } = ultima;
    return condiciones;
  }

  /** Últimas rutas distintas que pidió el cliente, para elegirlas de un clic en una solicitud nueva. */
  async rutasRecientes(clienteId: number, limite = 5) {
    const filas = await this.db
      .select({
        origenId: solicitudes.origenId,
        origen: solicitudes.origen,
        destinoId: solicitudes.destinoId,
        destino: solicitudes.destino,
        servicio: solicitudes.servicio,
        fecha: expedientes.abiertoEn,
      })
      .from(solicitudes)
      .innerJoin(expedientes, eq(expedientes.id, solicitudes.expedienteId))
      .where(
        and(eq(solicitudes.clienteId, clienteId), isNotNull(solicitudes.origenId), isNotNull(solicitudes.destinoId)),
      )
      .orderBy(desc(expedientes.abiertoEn), desc(expedientes.id))
      .limit(100);
    const vistas = new Set<string>();
    return filas
      .filter((f) => {
        const clave = `${f.origenId}-${f.destinoId}`;
        if (vistas.has(clave)) return false;
        vistas.add(clave);
        return true;
      })
      .slice(0, limite);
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
    const rutaSugerida =
      solicitud.origenId != null && solicitud.destinoId != null
        ? await this.parametros.rutaEntre(solicitud.origenId, solicitud.destinoId)
        : null;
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
    const nombres = await this.parametros.usuarios(
      [
        exp.creadoPor,
        exp.decididoPor,
        cot?.creadoPor,
        cot?.enviadaPor,
        cot?.aceptadaPor,
        cot?.aprobacionManualPor,
        cot?.recorridoPropuestoPor,
        cot?.recorridoDevueltoPor,
        asignacion?.verificadoPor,
        ...listaAdjuntos.map((a) => a.subidoPor),
      ].filter((x): x is number => x != null),
    );
    const usuario = (uid: number | null | undefined) =>
      uid == null
        ? null
        : { id: uid, nombre: nombres.get(uid)?.nombre ?? `#${uid}`, cargo: nombres.get(uid)?.cargo ?? "" };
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
      // Ruta autorizada activa entre las localidades de la solicitud; la cotización parte de ella.
      rutaSugerida: rutaSugerida && {
        id: rutaSugerida.id,
        nombre: rutaSugerida.nombre,
        origenId: rutaSugerida.origenId,
        intermedioIds: rutaSugerida.intermedioIds,
        destinoId: rutaSugerida.destinoId,
        tramos: rutaSugerida.tramos,
        servicio: rutaSugerida.servicio,
        frontera: rutaSugerida.frontera,
        distanciaKm: rutaSugerida.distanciaKm,
        transitoDias: rutaSugerida.transitoDias,
      },
      cotizacion: cot
        ? {
            ...cot,
            lineas,
            creadoPor: usuario(cot.creadoPor),
            enviadaPor: usuario(cot.enviadaPor),
            aceptadaPor: usuario(cot.aceptadaPor),
            aprobacionManualPor: usuario(cot.aprobacionManualPor),
            recorridoPropuestoPor: usuario(cot.recorridoPropuestoPor),
            recorridoDevueltoPor: usuario(cot.recorridoDevueltoPor),
          }
        : null,
      asignacion: asignacion ? { ...asignacion, verificadoPor: usuario(asignacion.verificadoPor) } : null,
      adjuntos: listaAdjuntos.map(({ clave: _clave, ...a }) => ({ ...a, subidoPor: usuario(a.subidoPor) })),
    };
  }

  private async validarSolicitud(entrada: EntradaSolicitud, anterior: SolicitudGuardada | null) {
    // Al editar se conserva una localidad que luego se desactivó; elegirla de nuevo, no.
    const lugar = async (id: number | null, texto: string | null, previo: number | null | undefined, que: string) => {
      if (id != null) {
        const l = await (id === previo ? this.parametros.localidad(id) : this.parametros.localidadActiva(id));
        return { id: l.id, texto: nombreLocalidad(l), localidad: l };
      }
      if (!texto?.trim()) throw new ReglaIncumplida(`Indique el ${que}`, `${que.toUpperCase()}_OBLIGATORIO`);
      return { id: null, texto: texto.trim(), localidad: null };
    };
    const o = await lugar(entrada.origenId, entrada.origen, anterior?.origenId, "origen");
    const d = await lugar(entrada.destinoId, entrada.destino, anterior?.destinoId, "destino");
    if ((o.id != null && o.id === d.id) || normalizarTexto(o.texto) === normalizarTexto(d.texto)) {
      throw new ReglaIncumplida("El origen y el destino no pueden ser el mismo", "ORIGEN_IGUAL_DESTINO");
    }
    // Al editar, la fecha solo se revisa si cambió: una solicitud vieja puede conservar la suya.
    if (!anterior || anterior.fechaCargue !== entrada.fechaCargue) {
      const hoyEc = hoy();
      if (entrada.fechaCargue < hoyEc) {
        throw new ReglaIncumplida("La fecha de cargue no puede estar en el pasado", "FECHA_CARGUE_PASADA");
      }
      if (entrada.fechaCargue > sumarDias(hoyEc, 365)) {
        throw new ReglaIncumplida("La fecha de cargue no puede superar un año desde hoy", "FECHA_CARGUE_LEJANA");
      }
    }
    // El servicio sale de los países cuando se conocen: del catálogo o del texto «Ciudad, País».
    const paises = o.localidad && d.localidad ? [] : await this.parametros.paisesDelCatalogo();
    const paisDe = (x: typeof o) => x.localidad?.pais ?? paisDelTexto(x.texto, paises);
    const po = paisDe(o);
    const pd = paisDe(d);
    const servicio = po && pd ? servicioEntre({ pais: po }, { pais: pd }) : entrada.servicio;
    if (!servicio) {
      throw new ReglaIncumplida("Indique si el servicio es nacional o internacional", "SERVICIO_OBLIGATORIO");
    }
    // La ubicación de cada extremo: la de la localidad o, si es una ciudad escrita, el punto que llegó.
    const redondear = (x: number) => Math.round(x * 1e6) / 1e6;
    const ubicacion = (x: typeof o, latitud?: number | null, longitud?: number | null) =>
      x.localidad
        ? { latitud: x.localidad.latitud, longitud: x.localidad.longitud }
        : latitud != null && longitud != null
          ? { latitud: redondear(latitud), longitud: redondear(longitud) }
          : { latitud: null, longitud: null };
    const uo = ubicacion(o, entrada.origenLatitud, entrada.origenLongitud);
    const ud = ubicacion(d, entrada.destinoLatitud, entrada.destinoLongitud);
    const datos = {
      ...entrada,
      servicio,
      origenId: o.id,
      origen: o.texto,
      origenLatitud: uo.latitud,
      origenLongitud: uo.longitud,
      destinoId: d.id,
      destino: d.texto,
      destinoLatitud: ud.latitud,
      destinoLongitud: ud.longitud,
    };
    if (!esNumeroPositivo(datos.pesoKg))
      throw new ReglaIncumplida("El tonelaje debe ser mayor que cero", "PESO_INVALIDO");
    if (!esNumeroPositivo(datos.volumenM3)) {
      throw new ReglaIncumplida("El volumen debe ser mayor que cero", "VOLUMEN_INVALIDO");
    }
    if (datos.valorMercancia != null && dec(datos.valorMercancia).isNegative()) {
      throw new ReglaIncumplida("El valor de la mercancía no puede ser negativo");
    }
    // Una clase desactivada se conserva en la solicitud que ya la tenía, pero no se elige de nuevo.
    const clase = (await this.parametros.clasesCarga()).find((c) => c.codigo === datos.claseCarga);
    if (!clase) throw new ReglaIncumplida(`Clase de carga desconocida: ${datos.claseCarga}`, "CLASE_INVALIDA");
    if (!clase.activo && anterior?.claseCarga !== datos.claseCarga) {
      throw new ReglaIncumplida(`La clase de carga ${clase.nombre} no está activa`, "CLASE_INACTIVA");
    }
    return datos;
  }
}

type SolicitudGuardada = typeof solicitudes.$inferSelect;

export type DetalleExpediente = Awaited<ReturnType<ExpedientesService["detalle"]>>;
