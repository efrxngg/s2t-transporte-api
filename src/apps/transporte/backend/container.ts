import { AprobacionService } from "../../../Contexts/Expedientes/Aprobacion/application/AprobacionService";
import { ClientesService } from "../../../Contexts/Expedientes/Clientes/application/ClientesService";
import { CotizacionesService } from "../../../Contexts/Expedientes/Cotizaciones/application/CotizacionesService";
import { ExpedientesService } from "../../../Contexts/Expedientes/Solicitudes/application/ExpedientesService";
import { TableroService } from "../../../Contexts/Expedientes/Tablero/application/TableroService";
import { VerificacionService } from "../../../Contexts/Expedientes/Verificacion/application/VerificacionService";
import { AccesosService } from "../../../Contexts/Parametros/Accesos/application/AccesosService";
import { FlotaService } from "../../../Contexts/Parametros/Flota/application/FlotaService";
import { LocalidadesService } from "../../../Contexts/Parametros/Localidades/application/LocalidadesService";
import { RutasService } from "../../../Contexts/Parametros/Rutas/application/RutasService";
import { ParametrosFacade } from "../../../Contexts/Parametros/Shared/application/ParametrosFacade";
import { TarifasService } from "../../../Contexts/Parametros/Tarifas/application/TarifasService";
import { Auditoria } from "../../../Contexts/Shared/application/Auditoria";
import type { AlmacenAdjuntos } from "../../../Contexts/Shared/infrastructure/AlmacenAdjuntos";
import type { Db } from "../../../Contexts/Shared/infrastructure/persistence/db";

export function crearContenedor(db: Db, almacen: AlmacenAdjuntos) {
  const auditoria = new Auditoria(db);

  const accesos = new AccesosService(db, auditoria);
  const localidades = new LocalidadesService(db, auditoria);
  const rutas = new RutasService(db, auditoria, localidades);
  const tarifas = new TarifasService(db, auditoria);
  const flota = new FlotaService(db, auditoria, almacen);
  const parametros = new ParametrosFacade(rutas, tarifas, flota, accesos, localidades);

  const clientes = new ClientesService(db, auditoria, parametros, almacen);
  const expedientes = new ExpedientesService(db, auditoria, clientes, parametros, almacen);
  const cotizaciones = new CotizacionesService(db, auditoria, expedientes, parametros, async (actor) => {
    if (!actor.rol) return new Set();
    return new Set((await accesos.contexto(actor.usuarioId, actor.rol)).permisos);
  });
  const verificacion = new VerificacionService(db, auditoria, expedientes, parametros);
  const aprobacion = new AprobacionService(db, auditoria, expedientes, verificacion);
  const tablero = new TableroService(db, parametros, clientes);

  return {
    auditoria,
    accesos,
    localidades,
    rutas,
    tarifas,
    flota,
    clientes,
    expedientes,
    cotizaciones,
    verificacion,
    aprobacion,
    tablero,
  };
}

export type Contenedor = ReturnType<typeof crearContenedor>;
