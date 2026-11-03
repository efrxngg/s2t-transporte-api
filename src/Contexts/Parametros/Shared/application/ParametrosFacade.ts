import type { Actor } from "../../../Shared/domain/Actor";
import type { AccesosService } from "../../Accesos/application/AccesosService";
import type { ComercialService } from "../../Comercial/application/ComercialService";
import type { FlotaService } from "../../Flota/application/FlotaService";
import type { LocalidadesService } from "../../Localidades/application/LocalidadesService";
import type { DatosRuta, RutasService, UsoUnico } from "../../Rutas/application/RutasService";
import type { DatosTarifa, Servicio, TarifasService } from "../../Tarifas/application/TarifasService";

/**
 * Interfaz pública del módulo de parámetros. Expedientes solo pasa por aquí:
 * nunca lee las tablas de parámetros directamente.
 */
export class ParametrosFacade {
  constructor(
    private readonly rutas: RutasService,
    private readonly tarifas: TarifasService,
    private readonly flota: FlotaService,
    private readonly accesos: AccesosService,
    private readonly localidades: LocalidadesService,
    private readonly comercial: ComercialService,
  ) {}

  /** Todas las condiciones de pago (también las inactivas, que una cotización vieja puede tener). */
  condicionesPago() {
    return this.comercial.condicionesPago();
  }

  ajustesOferta() {
    return this.comercial.ajustesOferta();
  }

  ruta(id: number) {
    return this.rutas.obtener(id);
  }

  /** Recorrido que Gerencia crea al aprobar una ruta especial (de un solo uso o con vigencia). */
  crearRuta(actor: Actor, datos: DatosRuta, uso: UsoUnico | null) {
    return this.rutas.crear(actor, datos, uso);
  }

  vistaPreviaRuta(datos: DatosRuta) {
    return this.rutas.vistaPrevia(datos);
  }

  guardarTarifa(actor: Actor, datos: DatosTarifa) {
    return this.tarifas.guardar(actor, datos);
  }

  rutaEntre(origenId: number, destinoId: number) {
    return this.rutas.entre(origenId, destinoId);
  }

  localidadPorNombre(texto: string) {
    return this.localidades.porNombre(texto);
  }

  paisesDelCatalogo() {
    return this.localidades.paises();
  }

  localidad(id: number) {
    return this.localidades.obtener(id);
  }

  localidadActiva(id: number) {
    return this.localidades.activa(id);
  }

  tipoVehiculo(id: number) {
    return this.flota.obtenerTipoVehiculo(id);
  }

  tarifaVigente(rutaId: number, tipoVehiculoId: number, fecha?: string) {
    return this.tarifas.vigente(rutaId, tipoVehiculoId, fecha);
  }

  ivaVigente(servicio: Servicio) {
    return this.tarifas.ivaVigente(servicio);
  }

  clasesCarga() {
    return this.flota.clasesCarga();
  }

  datosVerificacion() {
    return this.flota.datosVerificacion();
  }

  documentosPorVencer() {
    return this.flota.documentosPorVencer();
  }

  nombresUsuarios(ids: number[]) {
    return this.accesos.nombres(ids);
  }

  usuarios(ids: number[]) {
    return this.accesos.resumenUsuarios(ids);
  }

  tiposDocumentoDe(aplicaA: "UNIDAD" | "CHOFER" | "TRANSPORTISTA" | "CLIENTE") {
    return this.flota.tiposDocumentoDe(aplicaA);
  }
}

// Reglas de documentos y licencias que la verificación aplica sobre los datos de parámetros.
export { estadoDocumento, rangoLicencia } from "../../Flota/domain/Documentos";
export { nombreLocalidad, paisDelTexto, servicioEntre } from "../../Localidades/domain/Localidad";
export { seCotiza, vencida, vigenteEn } from "../../Rutas/domain/Ruta";

export type DatosVerificacion = Awaited<ReturnType<FlotaService["datosVerificacion"]>>;
