// Permisos del sistema: uno por acción que el código exige en cada pantalla. Se cargan al
// arrancar la API (los que falten se agregan) y se asignan a roles, nunca directo a una persona.
// Desde la consola se agregan permisos propios y se desactivan los que no se usen.
export const CATALOGO_PERMISOS = [
  ["tablero.ver_propio", "Tablero", "Ver solo lo propio", "Solicitudes que el usuario creó"],
  ["tablero.ver_todo", "Tablero", "Ver todo", "Todas las solicitudes y alertas"],
  ["solicitud.ver", "Solicitud", "Ver", "Consultar solicitudes"],
  ["solicitud.crear", "Solicitud", "Crear", "Registrar una solicitud de cotización"],
  ["solicitud.editar", "Solicitud", "Editar", "Modificar una solicitud no aprobada"],
  ["solicitud.aprobar", "Solicitud", "Aprobar o rechazar", "Después de verificar el transportista"],
  ["cotizacion.ver", "Cotización", "Ver", "Consultar cotizaciones"],
  ["cotizacion.crear", "Cotización", "Crear", "Armar la cotización con ruta y tipo de vehículo"],
  ["cotizacion.ajustar", "Cotización", "Ajustar valor", "Cambiar el valor propuesto en una cotización puntual"],
  ["cotizacion.enviar", "Cotización", "Enviar", "Enviar al cliente y registrar su aceptación"],
  ["transportista.ver", "Verificar transportista", "Ver", "Consultar el resultado de la verificación"],
  ["transportista.verificar", "Verificar transportista", "Ejecutar", "Elegir vehículo y chofer para la carga"],
  ["param.rutas.ver", "Parametrización", "Ver rutas", "Rutas autorizadas"],
  ["param.rutas.editar", "Parametrización", "Editar rutas", "Crear, editar o desactivar rutas"],
  ["param.tarifas.ver", "Parametrización", "Ver tarifas", "Tarifas por ruta y tipo de vehículo"],
  [
    "param.tarifas.editar",
    "Parametrización",
    "Editar tarifas",
    "Cambiar la tarifa autorizada y aprobar valores manuales",
  ],
  ["param.operacion.ver", "Parametrización", "Ver paradas, vehículos y choferes", "Consultar parámetros operativos"],
  [
    "param.operacion.editar",
    "Parametrización",
    "Editar paradas, vehículos y choferes",
    "Cambiar parámetros operativos",
  ],
  ["seguridad.usuarios", "Usuarios y roles", "Administrar usuarios", "Crear, editar y desactivar usuarios"],
  [
    "seguridad.roles",
    "Usuarios y roles",
    "Administrar roles y permisos",
    "Crear roles, asignar permisos y consultar la auditoría",
  ],
] as const;

export type CodigoPermiso = (typeof CATALOGO_PERMISOS)[number][0];

export const PERMISOS_POR_ROL: Record<string, { nombre: string; descripcion: string; permisos: CodigoPermiso[] }> = {
  COMERCIAL: {
    nombre: "Comercial",
    descripcion: "Registra solicitudes y arma cotizaciones",
    permisos: [
      "tablero.ver_propio",
      "solicitud.ver",
      "solicitud.crear",
      "solicitud.editar",
      "cotizacion.ver",
      "cotizacion.crear",
      "cotizacion.ajustar",
      "cotizacion.enviar",
      "transportista.ver",
      "param.rutas.ver",
      "param.tarifas.ver",
      "param.operacion.ver",
    ],
  },
  OPERACIONES: {
    nombre: "Operaciones",
    descripcion: "Verifica transportista, aprueba solicitudes y mantiene la parametrización operativa",
    permisos: [
      "tablero.ver_todo",
      "solicitud.ver",
      "solicitud.aprobar",
      "cotizacion.ver",
      "transportista.ver",
      "transportista.verificar",
      "param.rutas.ver",
      "param.rutas.editar",
      "param.tarifas.ver",
      "param.operacion.ver",
      "param.operacion.editar",
    ],
  },
  GERENCIA: {
    nombre: "Gerencia",
    descripcion: "Aprueba tarifas, administra la parametrización y los usuarios y roles",
    permisos: [
      "tablero.ver_todo",
      "solicitud.ver",
      "solicitud.aprobar",
      "cotizacion.ver",
      "transportista.ver",
      "param.rutas.ver",
      "param.rutas.editar",
      "param.tarifas.ver",
      "param.tarifas.editar",
      "param.operacion.ver",
      "param.operacion.editar",
      "seguridad.usuarios",
      "seguridad.roles",
    ],
  },
};

/** Sin ellos nadie podría administrar usuarios ni roles: no se desactivan. */
export const PERMISOS_PROTEGIDOS: readonly string[] = ["seguridad.usuarios", "seguridad.roles"];

/** Formato del código: módulo y acción en minúsculas, separados por punto («flota.exportar»). */
export const FORMATO_CODIGO_PERMISO = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;

/** Puede crear y aprobar solicitudes: el sistema igual le bloquea aprobar las suyas. */
export function tieneConflictoDeFunciones(permisos: Iterable<string>): boolean {
  const set = new Set(permisos);
  return set.has("solicitud.crear") && set.has("solicitud.aprobar");
}
