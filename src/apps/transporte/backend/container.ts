import { AprobacionService } from "../../../Contexts/Expedientes/Aprobacion/application/AprobacionService";
import { ClientesService } from "../../../Contexts/Expedientes/Clientes/application/ClientesService";
import { CotizacionesService } from "../../../Contexts/Expedientes/Cotizaciones/application/CotizacionesService";
import { ExpedientesService } from "../../../Contexts/Expedientes/Solicitudes/application/ExpedientesService";
import { TableroService } from "../../../Contexts/Expedientes/Tablero/application/TableroService";
import { VerificacionService } from "../../../Contexts/Expedientes/Verificacion/application/VerificacionService";
import { AccesosService } from "../../../Contexts/Parametros/Accesos/application/AccesosService";
import { AutenticacionService } from "../../../Contexts/Parametros/Accesos/application/AutenticacionService";
import { ComercialService } from "../../../Contexts/Parametros/Comercial/application/ComercialService";
import { FlotaService } from "../../../Contexts/Parametros/Flota/application/FlotaService";
import { LocalidadesService } from "../../../Contexts/Parametros/Localidades/application/LocalidadesService";
import { RutasService } from "../../../Contexts/Parametros/Rutas/application/RutasService";
import { ParametrosFacade } from "../../../Contexts/Parametros/Shared/application/ParametrosFacade";
import { TarifasService } from "../../../Contexts/Parametros/Tarifas/application/TarifasService";
import { Auditoria } from "../../../Contexts/Shared/application/Auditoria";
import type { AlmacenAdjuntos } from "../../../Contexts/Shared/infrastructure/AlmacenAdjuntos";
import type { Db } from "../../../Contexts/Shared/infrastructure/persistence/db";
import { expAuditoria, parAuditoria } from "../../../Contexts/Shared/infrastructure/persistence/schema";

export function crearContenedor(db: Db, almacen: AlmacenAdjuntos, opciones: { secretoAuth: string }) {
  // Una auditoría por dominio, cada una en su tabla.
  const auditoriaParametros = new Auditoria(db, parAuditoria, "PARAMETROS");
  const auditoriaExpedientes = new Auditoria(db, expAuditoria, "EXPEDIENTES");

  const accesos = new AccesosService(db, auditoriaParametros);
  const autenticacion = new AutenticacionService(db, accesos, { secreto: opciones.secretoAuth });
  const localidades = new LocalidadesService(db, auditoriaParametros);
  const rutas = new RutasService(db, auditoriaParametros, localidades);
  const tarifas = new TarifasService(db, auditoriaParametros);
  const flota = new FlotaService(db, auditoriaParametros, almacen);
  const comercial = new ComercialService(db, auditoriaParametros);
  const parametros = new ParametrosFacade(rutas, tarifas, flota, accesos, localidades, comercial);

  const clientes = new ClientesService(db, auditoriaExpedientes, parametros, almacen);
  const expedientes = new ExpedientesService(db, auditoriaExpedientes, clientes, parametros, almacen);
  const cotizaciones = new CotizacionesService(db, auditoriaExpedientes, expedientes, parametros, async (actor) => {
    if (!actor.rol) return new Set();
    return new Set((await accesos.contexto(actor.usuarioId, actor.rol)).permisos);
  });
  const verificacion = new VerificacionService(db, auditoriaExpedientes, expedientes, parametros);
  const aprobacion = new AprobacionService(db, auditoriaExpedientes, expedientes, verificacion);
  const tablero = new TableroService(db, parametros, clientes);

  return {
    auditoriaParametros,
    auditoriaExpedientes,
    accesos,
    autenticacion,
    localidades,
    rutas,
    tarifas,
    flota,
    comercial,
    clientes,
    expedientes,
    cotizaciones,
    verificacion,
    aprobacion,
    tablero,
  };
}

export type Contenedor = ReturnType<typeof crearContenedor>;
