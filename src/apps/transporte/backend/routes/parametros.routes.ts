import type { Hono } from "hono";
import type { Contenedor } from "../container";
import { documentador } from "../controllers/contrato";
import { archivoDeFormulario, descarga, type Env, idParam } from "../controllers/http";
import * as S from "../schemas";

const ENTIDADES_DE_ACCESOS = ["usuario", "rol", "permiso"];

async function conNombres<T extends { usuarioId: number }>(k: Contenedor, filas: T[]) {
  const nombres = await k.accesos.nombres(filas.map((f) => f.usuarioId));
  return filas.map((f) => ({ ...f, usuario: nombres.get(f.usuarioId) ?? `#${f.usuarioId}` }));
}

export function rutasDeAccesos(app: Hono<Env>, k: Contenedor) {
  const d = documentador("Accesos");

  app.get(
    "/accesos/contexto",
    d.op("get", "/accesos/contexto", "Usuario y permisos del rol con que entró"),
    async (c) => {
      const { usuarioId, rol } = c.get("actor");
      return c.json(await k.accesos.contexto(usuarioId, rol ?? ""));
    },
  );
  app.get("/accesos/usuarios", d.op("get", "/accesos/usuarios", "Usuarios con roles y permisos efectivos"), async (c) =>
    c.json(await k.accesos.listarUsuarios()),
  );
  app.post("/accesos/usuarios", d.json("post", "/accesos/usuarios", "Crear usuario", S.UsuarioNuevo), async (c) => {
    const { roles, clave, ...datos } = c.req.valid("json");
    return c.json(await k.accesos.crearUsuario(c.get("actor"), datos, roles, clave), 201);
  });
  app.put(
    "/accesos/usuarios/:id/clave",
    d.json("put", "/accesos/usuarios/:id/clave", "Restablecer la contraseña de un usuario", S.ClaveNueva),
    async (c) => c.json(await k.accesos.restablecerClave(c.get("actor"), idParam(c), c.req.valid("json").clave)),
  );
  app.put("/accesos/usuarios/:id", d.json("put", "/accesos/usuarios/:id", "Editar usuario", S.Usuario), async (c) =>
    c.json(await k.accesos.editarUsuario(c.get("actor"), idParam(c), c.req.valid("json"))),
  );
  app.post(
    "/accesos/usuarios/:id/estado",
    d.json("post", "/accesos/usuarios/:id/estado", "Activar o desactivar usuario", S.CambioEstado),
    async (c) => {
      const { activo, motivo } = c.req.valid("json");
      return c.json(await k.accesos.cambiarEstadoUsuario(c.get("actor"), idParam(c), activo, motivo));
    },
  );
  app.put(
    "/accesos/usuarios/:id/roles",
    d.json("put", "/accesos/usuarios/:id/roles", "Asignar roles al usuario", S.RolesDeUsuario),
    async (c) => c.json(await k.accesos.asignarRoles(c.get("actor"), idParam(c), c.req.valid("json").roles)),
  );
  app.get("/accesos/roles", d.op("get", "/accesos/roles", "Roles con sus permisos"), async (c) =>
    c.json(await k.accesos.listarRoles()),
  );
  app.post("/accesos/roles", d.json("post", "/accesos/roles", "Crear rol", S.Rol), async (c) =>
    c.json(await k.accesos.crearRol(c.get("actor"), c.req.valid("json")), 201),
  );
  app.put("/accesos/roles/:id", d.json("put", "/accesos/roles/:id", "Editar rol y sus permisos", S.Rol), async (c) =>
    c.json(await k.accesos.editarRol(c.get("actor"), idParam(c), c.req.valid("json"))),
  );
  app.get("/accesos/permisos", d.op("get", "/accesos/permisos", "Catálogo de permisos"), async (c) =>
    c.json(await k.accesos.catalogo()),
  );
  app.post(
    "/accesos/permisos",
    d.json("post", "/accesos/permisos", "Agregar un permiso propio al catálogo", S.PermisoNuevo),
    async (c) => {
      const { codigo, ...datos } = c.req.valid("json");
      return c.json(await k.accesos.crearPermiso(c.get("actor"), codigo, datos), 201);
    },
  );
  app.put(
    "/accesos/permisos/:codigo",
    d.json("put", "/accesos/permisos/:codigo", "Editar módulo, acción y descripción del permiso", S.Permiso),
    async (c) => c.json(await k.accesos.editarPermiso(c.get("actor"), c.req.param("codigo"), c.req.valid("json"))),
  );
  app.post(
    "/accesos/permisos/:codigo/estado",
    d.json("post", "/accesos/permisos/:codigo/estado", "Activar o desactivar un permiso", S.CambioEstado),
    async (c) => {
      const { activo, motivo } = c.req.valid("json");
      return c.json(await k.accesos.cambiarEstadoPermiso(c.get("actor"), c.req.param("codigo"), activo, motivo));
    },
  );
  // Auditoría de los dos dominios (o de uno, con dominio), de la más reciente a la más antigua.
  app.get(
    "/auditoria",
    d.query("get", "/auditoria", "Consultar la auditoría de parámetros y expedientes", S.ConsultaAuditoria),
    async (c) => {
      const { dominio, ...filtro } = c.req.valid("query");
      const fuentes = [k.auditoriaParametros, k.auditoriaExpedientes].filter((a) => !dominio || a.dominio === dominio);
      const filas = (await Promise.all(fuentes.map((a) => a.consultar(filtro))))
        .flat()
        .sort((x, y) => y.fecha.localeCompare(x.fecha))
        .slice(0, 500);
      return c.json(await conNombres(k, filas));
    },
  );
  // Auditoría de la parametrización: el dominio de parámetros sin usuarios, roles ni permisos.
  app.get(
    "/parametros/auditoria",
    d.query("get", "/parametros/auditoria", "Auditoría de la parametrización", S.ConsultaAuditoria),
    async (c) => {
      const { dominio: _, ...filtro } = c.req.valid("query");
      const filas = await k.auditoriaParametros.consultar({ ...filtro, excluirEntidades: ENTIDADES_DE_ACCESOS });
      return c.json(await conNombres(k, filas));
    },
  );
}

export function rutasDeParametros(app: Hono<Env>, k: Contenedor) {
  const l = documentador("Localidades");

  app.get("/localidades", l.op("get", "/localidades", "Localidades (activas=true para elegir)"), async (c) =>
    c.json(await k.localidades.listar(c.req.query("activas") === "true")),
  );
  app.get(
    "/localidades/buscar",
    l.query("get", "/localidades/buscar", "Página del catálogo de localidades con filtros", S.ConsultaLocalidades),
    async (c) => c.json(await k.localidades.buscar(c.req.valid("query"))),
  );
  app.get(
    "/localidades/etiquetas",
    l.op("get", "/localidades/etiquetas", "Etiquetas en uso (hotel, gasolinera…) con cuántas localidades las tienen"),
    async (c) => c.json(await k.localidades.etiquetas()),
  );
  app.post("/localidades", l.json("post", "/localidades", "Crear localidad", S.Localidad), async (c) =>
    c.json(await k.localidades.crear(c.get("actor"), c.req.valid("json")), 201),
  );
  app.put("/localidades/:id", l.json("put", "/localidades/:id", "Editar localidad", S.Localidad), async (c) =>
    c.json(await k.localidades.editar(c.get("actor"), idParam(c), c.req.valid("json"))),
  );
  app.post(
    "/localidades/:id/estado",
    l.json("post", "/localidades/:id/estado", "Activar o desactivar localidad", S.CambioEstado),
    async (c) => {
      const { activo, motivo } = c.req.valid("json");
      return c.json(await k.localidades.cambiarEstado(c.get("actor"), idParam(c), activo, motivo));
    },
  );

  const r = documentador("Rutas y tarifas");

  app.get(
    "/rutas",
    r.op("get", "/rutas", "Rutas autorizadas (activas=true: las que se cotizan hoy; expedienteId suma su recorrido)"),
    async (c) => {
      const expedienteId = Number(c.req.query("expedienteId"));
      return c.json(
        await k.rutas.listar(
          c.req.query("activas") === "true",
          Number.isInteger(expedienteId) ? expedienteId : undefined,
        ),
      );
    },
  );
  app.get(
    "/rutas/sugerida",
    r.query("get", "/rutas/sugerida", "Ruta autorizada activa entre dos localidades (o null)", S.ConsultaRutaSugerida),
    async (c) => {
      const { origenId, destinoId } = c.req.valid("query");
      return c.json(await k.rutas.entre(origenId, destinoId));
    },
  );
  app.get(
    "/rutas/alternativas",
    r.query(
      "get",
      "/rutas/alternativas",
      "Rutas activas entre dos localidades, la preferida primero, con la tarifa vigente del tipo de vehículo",
      S.ConsultaAlternativas,
    ),
    async (c) => {
      const { origenId, destinoId, tipoVehiculoId } = c.req.valid("query");
      const lista = await k.rutas.alternativas(origenId, destinoId);
      return c.json(
        await Promise.all(
          lista.map(async (ruta) => {
            const t = tipoVehiculoId ? await k.tarifas.vigente(ruta.id, tipoVehiculoId) : null;
            return { ...ruta, tarifa: t && { valor: t.valor, vigenciaHasta: t.vigenciaHasta } };
          }),
        ),
      );
    },
  );
  app.post(
    "/rutas/:id/preferida",
    r.op("post", "/rutas/:id/preferida", "Marcar la ruta como la que se sugiere entre su origen y su destino"),
    async (c) => c.json(await k.rutas.marcarPreferida(c.get("actor"), idParam(c))),
  );
  app.post("/rutas", r.json("post", "/rutas", "Crear ruta", S.Ruta), async (c) =>
    c.json(await k.rutas.crear(c.get("actor"), c.req.valid("json")), 201),
  );
  app.put("/rutas/:id", r.json("put", "/rutas/:id", "Editar ruta", S.Ruta), async (c) =>
    c.json(await k.rutas.editar(c.get("actor"), idParam(c), c.req.valid("json"))),
  );
  app.post(
    "/rutas/:id/estado",
    r.json("post", "/rutas/:id/estado", "Activar o desactivar ruta", S.CambioEstado),
    async (c) => {
      const { activo, motivo } = c.req.valid("json");
      return c.json(await k.rutas.cambiarEstado(c.get("actor"), idParam(c), activo, motivo));
    },
  );
  const cm = documentador("Condiciones comerciales");
  app.get(
    "/condiciones-pago",
    cm.op("get", "/condiciones-pago", "Condiciones de pago (activas=true para ofrecer)"),
    async (c) => c.json(await k.comercial.condicionesPago(c.req.query("activas") === "true")),
  );
  app.post(
    "/condiciones-pago",
    cm.json("post", "/condiciones-pago", "Crear condición de pago", S.CondicionPago),
    async (c) => c.json(await k.comercial.crearCondicionPago(c.get("actor"), c.req.valid("json")), 201),
  );
  app.put(
    "/condiciones-pago/:id",
    cm.json("put", "/condiciones-pago/:id", "Editar condición de pago", S.CondicionPago),
    async (c) => c.json(await k.comercial.editarCondicionPago(c.get("actor"), idParam(c), c.req.valid("json"))),
  );
  app.post(
    "/condiciones-pago/:id/estado",
    cm.json("post", "/condiciones-pago/:id/estado", "Activar o desactivar condición de pago", S.CambioEstado),
    async (c) => {
      const { activo, motivo } = c.req.valid("json");
      return c.json(await k.comercial.cambiarEstadoCondicionPago(c.get("actor"), idParam(c), activo, motivo));
    },
  );
  app.get(
    "/ofertas/vigencia",
    cm.op("get", "/ofertas/vigencia", "Vigencia sugerida y máxima de las ofertas"),
    async (c) => c.json(await k.comercial.ajustesOferta()),
  );
  app.put(
    "/ofertas/vigencia",
    cm.json("put", "/ofertas/vigencia", "Cambiar la vigencia sugerida y máxima de las ofertas", S.AjustesOferta),
    async (c) => c.json(await k.comercial.guardarAjustesOferta(c.get("actor"), c.req.valid("json"))),
  );

  app.get("/tarifas", r.op("get", "/tarifas", "Tabla ruta × tipo de vehículo"), async (c) =>
    c.json(await k.tarifas.matriz()),
  );
  app.put("/tarifas", r.json("put", "/tarifas", "Cambiar tarifa autorizada", S.Tarifa), async (c) =>
    c.json(await k.tarifas.guardar(c.get("actor"), c.req.valid("json"))),
  );
  app.get(
    "/tarifas/:id/historial",
    r.op("get", "/tarifas/:id/historial", "Historial de cambios de la tarifa"),
    async (c) => {
      const filas = await k.tarifas.historial(idParam(c));
      const nombres = await k.accesos.nombres(filas.map((f) => f.usuarioId));
      return c.json(filas.map((f) => ({ ...f, usuario: nombres.get(f.usuarioId) ?? `#${f.usuarioId}` })));
    },
  );
  app.get("/impuestos", r.op("get", "/impuestos", "IVA por tipo de servicio"), async (c) =>
    c.json(await k.tarifas.listarImpuestos()),
  );
  app.put(
    "/impuestos/:servicio",
    r.json("put", "/impuestos/:servicio", "Cambiar IVA de un servicio", S.Impuesto),
    async (c) => {
      const servicio = c.req.param("servicio") === "NACIONAL" ? "NACIONAL" : "INTERNACIONAL";
      return c.json(await k.tarifas.guardarImpuesto(c.get("actor"), servicio, c.req.valid("json").porcentaje));
    },
  );

  const f = documentador("Flota");

  app.get("/clases-carga", f.op("get", "/clases-carga", "Clases de carga (activas=true para elegir)"), async (c) =>
    c.json(await k.flota.clasesCarga(c.req.query("activas") === "true")),
  );
  app.post("/clases-carga", f.json("post", "/clases-carga", "Crear clase de carga", S.ClaseCarga), async (c) =>
    c.json(await k.flota.crearClaseCarga(c.get("actor"), c.req.valid("json").nombre), 201),
  );
  app.put(
    "/clases-carga/:codigo",
    f.json("put", "/clases-carga/:codigo", "Cambiar el nombre de la clase de carga", S.ClaseCarga),
    async (c) =>
      c.json(await k.flota.editarClaseCarga(c.get("actor"), c.req.param("codigo"), c.req.valid("json").nombre)),
  );
  app.post(
    "/clases-carga/:codigo/estado",
    f.json("post", "/clases-carga/:codigo/estado", "Activar o desactivar clase de carga", S.CambioEstado),
    async (c) => {
      const { activo, motivo } = c.req.valid("json");
      return c.json(await k.flota.cambiarEstadoClaseCarga(c.get("actor"), c.req.param("codigo"), activo, motivo));
    },
  );
  app.get("/licencias", f.op("get", "/licencias", "Categorías de licencia, de menor a mayor"), (c) =>
    c.json(k.flota.categoriasLicencia()),
  );

  app.get("/tipos-vehiculo", f.op("get", "/tipos-vehiculo", "Tipos de vehículo"), async (c) =>
    c.json(await k.flota.tiposVehiculo()),
  );
  app.post("/tipos-vehiculo", f.json("post", "/tipos-vehiculo", "Crear tipo de vehículo", S.TipoVehiculo), async (c) =>
    c.json(await k.flota.guardarTipoVehiculo(c.get("actor"), null, c.req.valid("json")), 201),
  );
  app.put(
    "/tipos-vehiculo/:id",
    f.json("put", "/tipos-vehiculo/:id", "Editar tipo de vehículo", S.TipoVehiculo),
    async (c) => c.json(await k.flota.guardarTipoVehiculo(c.get("actor"), idParam(c), c.req.valid("json"))),
  );

  app.get("/transportistas", f.op("get", "/transportistas", "Transportistas propios y terceros"), async (c) =>
    c.json(await k.flota.transportistas()),
  );
  app.post("/transportistas", f.json("post", "/transportistas", "Crear transportista", S.Transportista), async (c) =>
    c.json(await k.flota.guardarTransportista(c.get("actor"), null, c.req.valid("json")), 201),
  );
  app.put(
    "/transportistas/:id",
    f.json("put", "/transportistas/:id", "Editar transportista", S.Transportista),
    async (c) => c.json(await k.flota.guardarTransportista(c.get("actor"), idParam(c), c.req.valid("json"))),
  );
  app.post(
    "/transportistas/:id/calificacion",
    f.json("post", "/transportistas/:id/calificacion", "Calificar transportista tercero", S.Calificacion),
    async (c) => {
      const { estado, motivo } = c.req.valid("json");
      return c.json(await k.flota.calificarTransportista(c.get("actor"), idParam(c), estado, motivo));
    },
  );

  app.get("/unidades", f.op("get", "/unidades", "Unidades con tipo, flota y documentos"), async (c) =>
    c.json(await k.flota.unidades()),
  );
  app.post("/unidades", f.json("post", "/unidades", "Crear unidad", S.Unidad), async (c) =>
    c.json(await k.flota.guardarUnidad(c.get("actor"), null, c.req.valid("json")), 201),
  );
  app.put("/unidades/:id", f.json("put", "/unidades/:id", "Editar unidad", S.Unidad), async (c) =>
    c.json(await k.flota.guardarUnidad(c.get("actor"), idParam(c), c.req.valid("json"))),
  );

  app.get("/choferes", f.op("get", "/choferes", "Choferes con flota y documentos"), async (c) =>
    c.json(await k.flota.choferes()),
  );
  app.post("/choferes", f.json("post", "/choferes", "Crear chofer", S.Chofer), async (c) =>
    c.json(await k.flota.guardarChofer(c.get("actor"), null, c.req.valid("json")), 201),
  );
  app.put("/choferes/:id", f.json("put", "/choferes/:id", "Editar chofer", S.Chofer), async (c) =>
    c.json(await k.flota.guardarChofer(c.get("actor"), idParam(c), c.req.valid("json"))),
  );

  app.get("/unidades/:id/documentos", f.op("get", "/unidades/:id/documentos", "Documentos de la unidad"), async (c) =>
    c.json(await k.flota.documentosDe({ unidadId: idParam(c) })),
  );
  app.get("/choferes/:id/documentos", f.op("get", "/choferes/:id/documentos", "Documentos del chofer"), async (c) =>
    c.json(await k.flota.documentosDe({ choferId: idParam(c) })),
  );
  app.get(
    "/transportistas/:id/documentos",
    f.op("get", "/transportistas/:id/documentos", "Documentos del transportista"),
    async (c) => c.json(await k.flota.documentosDe({ transportistaId: idParam(c) })),
  );
  app.put("/documentos", f.json("put", "/documentos", "Registrar o renovar un documento", S.Documento), async (c) =>
    c.json(await k.flota.guardarDocumento(c.get("actor"), c.req.valid("json"))),
  );
  app.post(
    "/documentos/:id/archivo",
    f.op("post", "/documentos/:id/archivo", "Subir el archivo del documento (PDF o imagen)", {
      multipart: { archivo: "archivo" },
    }),
    async (c) => {
      const { archivo } = await archivoDeFormulario(c);
      return c.json(await k.flota.subirArchivoDocumento(c.get("actor"), idParam(c), archivo));
    },
  );
  app.get(
    "/documentos/:id/archivo",
    f.op("get", "/documentos/:id/archivo", "Descargar el archivo del documento", { binaria: true }),
    async (c) => descarga(c, await k.flota.descargarArchivoDocumento(idParam(c))),
  );
  app.get("/unidades/:id/fotos", f.op("get", "/unidades/:id/fotos", "Fotos de la unidad"), async (c) =>
    c.json(await k.flota.fotosDe(idParam(c))),
  );
  app.post(
    "/unidades/:id/fotos",
    f.op("post", "/unidades/:id/fotos", "Subir una foto de la unidad (JPG o PNG)", {
      multipart: { archivo: "archivo" },
    }),
    async (c) => {
      const { archivo } = await archivoDeFormulario(c);
      return c.json(await k.flota.subirFoto(c.get("actor"), idParam(c), archivo), 201);
    },
  );
  app.get(
    "/unidades/:id/fotos/:fotoId",
    f.op("get", "/unidades/:id/fotos/:fotoId", "Descargar una foto de la unidad", { binaria: true }),
    async (c) => descarga(c, await k.flota.descargarFoto(idParam(c), idParam(c, "fotoId"))),
  );
  app.get(
    "/documentos/por-vencer",
    f.op("get", "/documentos/por-vencer", "Documentos en su ventana de alerta"),
    async (c) => c.json(await k.flota.documentosPorVencer()),
  );

  app.get("/tipos-documento", f.op("get", "/tipos-documento", "Tipos de documento obligatorios"), async (c) =>
    c.json(await k.flota.tiposDocumento()),
  );
  app.post(
    "/tipos-documento",
    f.json("post", "/tipos-documento", "Crear tipo de documento", S.TipoDocumento),
    async (c) => c.json(await k.flota.guardarTipoDocumento(c.get("actor"), null, c.req.valid("json")), 201),
  );
  app.put(
    "/tipos-documento/:id",
    f.json("put", "/tipos-documento/:id", "Editar tipo de documento", S.TipoDocumento),
    async (c) => c.json(await k.flota.guardarTipoDocumento(c.get("actor"), idParam(c), c.req.valid("json"))),
  );

  app.get("/reglas-chofer", f.op("get", "/reglas-chofer", "Reglas de calificación del chofer"), async (c) =>
    c.json(await k.flota.reglas()),
  );
  app.post("/reglas-chofer", f.json("post", "/reglas-chofer", "Crear regla de calificación", S.Regla), async (c) =>
    c.json(await k.flota.guardarRegla(c.get("actor"), null, c.req.valid("json")), 201),
  );
  app.put(
    "/reglas-chofer/:id",
    f.json("put", "/reglas-chofer/:id", "Editar regla de calificación", S.Regla),
    async (c) => c.json(await k.flota.guardarRegla(c.get("actor"), idParam(c), c.req.valid("json"))),
  );

  // Desactivar sin borrar, con motivo, usuario y fecha.
  const entidades = {
    "tipos-vehiculo": "tipo_vehiculo",
    transportistas: "transportista",
    unidades: "unidad",
    choferes: "chofer",
    "tipos-documento": "tipo_documento",
    "reglas-chofer": "regla_chofer",
  } as const;
  for (const [segmento, entidad] of Object.entries(entidades)) {
    const ruta = `/${segmento}/:id/estado`;
    app.post(ruta, f.json("post", ruta, "Activar o desactivar", S.CambioEstado), async (c) => {
      const { activo, motivo } = c.req.valid("json");
      return c.json(await k.flota.cambiarEstado(c.get("actor"), entidad, idParam(c), activo, motivo));
    });
  }
}
