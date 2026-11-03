import type { Hono } from "hono";
import type { Contenedor } from "../container";
import { documentador } from "../controllers/contrato";
import { archivoDeFormulario, descarga, type Env, idParam } from "../controllers/http";
import * as S from "../schemas";

export function rutasDeExpedientes(app: Hono<Env>, k: Contenedor) {
  const d = documentador("Expedientes");

  app.get(
    "/tablero",
    d.query("get", "/tablero", "Solicitudes por estado y lo que requiere atención", S.ConsultaTablero),
    async (c) => c.json(await k.tablero.resumen(c.req.valid("query"))),
  );

  const cl = documentador("Clientes");
  app.get(
    "/clientes",
    cl.op("get", "/clientes", "Buscar clientes (q, estado) con el resumen de sus documentos"),
    async (c) => {
      const estado = c.req.query("estado");
      return c.json(
        await k.clientes.buscar(
          c.req.query("q"),
          estado === "PROSPECTO" || estado === "REGISTRADO" ? estado : undefined,
        ),
      );
    },
  );
  app.post("/clientes", cl.json("post", "/clientes", "Registrar cliente como prospecto", S.ClienteNuevo), async (c) =>
    c.json(await k.clientes.crear(c.get("actor"), c.req.valid("json")), 201),
  );
  app.get("/clientes/:id", cl.op("get", "/clientes/:id", "Ficha del cliente con sus documentos"), async (c) =>
    c.json(await k.clientes.ficha(idParam(c))),
  );
  app.get(
    "/clientes/:id/rutas-recientes",
    cl.op("get", "/clientes/:id/rutas-recientes", "Últimas rutas distintas que pidió el cliente"),
    async (c) => c.json(await k.expedientes.rutasRecientes(idParam(c))),
  );
  app.get(
    "/clientes/:id/ultimas-condiciones",
    cl.op(
      "get",
      "/clientes/:id/ultimas-condiciones",
      "Vigencia, forma de pago y tránsito de la última cotización al cliente (excluir=id de expediente)",
    ),
    async (c) => {
      const excluir = Number(c.req.query("excluir"));
      return c.json(
        await k.expedientes.ultimasCondiciones(idParam(c), Number.isInteger(excluir) ? excluir : undefined),
      );
    },
  );
  app.put("/clientes/:id", cl.json("put", "/clientes/:id", "Editar datos del cliente", S.ClienteNuevo), async (c) =>
    c.json(await k.clientes.editar(c.get("actor"), idParam(c), c.req.valid("json"))),
  );
  app.put(
    "/clientes/:id/condiciones-pago",
    cl.json(
      "put",
      "/clientes/:id/condiciones-pago",
      "Condiciones de pago a crédito autorizadas al cliente (Gerencia)",
      S.CondicionesCliente,
    ),
    async (c) =>
      c.json(
        await k.clientes.guardarCondicionesPago(c.get("actor"), idParam(c), c.req.valid("json").condicionesPagoIds),
      ),
  );
  app.put(
    "/clientes/:id/documentos",
    cl.json("put", "/clientes/:id/documentos", "Registrar número y vencimiento de un documento", S.DocumentoCliente),
    async (c) => c.json(await k.clientes.guardarDocumento(c.get("actor"), idParam(c), c.req.valid("json"))),
  );
  app.post(
    "/clientes/:id/documentos/:tipoDocumentoId/archivo",
    cl.op(
      "post",
      "/clientes/:id/documentos/:tipoDocumentoId/archivo",
      "Subir el archivo del documento (PDF o imagen)",
      {
        multipart: { archivo: "archivo" },
      },
    ),
    async (c) => {
      const { archivo } = await archivoDeFormulario(c);
      return c.json(await k.clientes.subirArchivo(c.get("actor"), idParam(c), idParam(c, "tipoDocumentoId"), archivo));
    },
  );
  app.get(
    "/clientes/:id/documentos/:tipoDocumentoId/archivo",
    cl.op("get", "/clientes/:id/documentos/:tipoDocumentoId/archivo", "Descargar el archivo del documento", {
      binaria: true,
    }),
    async (c) => descarga(c, await k.clientes.descargarArchivo(idParam(c), idParam(c, "tipoDocumentoId"))),
  );
  app.post(
    "/clientes/:id/registro",
    cl.op("post", "/clientes/:id/registro", "Pasar el prospecto a Registrado con sus documentos completos"),
    async (c) => c.json(await k.clientes.registrar(c.get("actor"), idParam(c))),
  );

  app.post(
    "/expedientes",
    d.json("post", "/expedientes", "Registrar solicitud y abrir expediente", S.Solicitud),
    async (c) => {
      const { cliente, ...datos } = c.req.valid("json");
      return c.json(await k.expedientes.crear(c.get("actor"), cliente, datos), 201);
    },
  );
  app.get(
    "/expedientes/numero/:numero",
    d.op("get", "/expedientes/numero/:numero", "Buscar expediente por número"),
    async (c) => c.json({ id: await k.expedientes.idPorNumero(c.req.param("numero")) }),
  );
  app.get("/expedientes/:id", d.op("get", "/expedientes/:id", "Detalle del expediente"), async (c) =>
    c.json(await k.expedientes.detalle(idParam(c))),
  );
  app.put(
    "/expedientes/:id/solicitud",
    d.json("put", "/expedientes/:id/solicitud", "Editar la solicitud", S.Solicitud),
    async (c) => {
      const { cliente, ...datos } = c.req.valid("json");
      return c.json(await k.expedientes.editarSolicitud(c.get("actor"), idParam(c), cliente, datos));
    },
  );

  app.post(
    "/expedientes/:id/adjuntos",
    d.op("post", "/expedientes/:id/adjuntos", "Adjuntar el respaldo de la solicitud (PDF o .eml)", {
      multipart: { archivo: "archivo" },
    }),
    async (c) => {
      const { archivo } = await archivoDeFormulario(c);
      return c.json(await k.expedientes.adjuntar(c.get("actor"), idParam(c), "SOLICITUD", archivo), 201);
    },
  );
  app.get(
    "/expedientes/:id/adjuntos/:adjuntoId",
    d.op("get", "/expedientes/:id/adjuntos/:adjuntoId", "Descargar adjunto", { binaria: true }),
    async (c) => {
      const a = await k.expedientes.descargarAdjunto(idParam(c), idParam(c, "adjuntoId"));
      return c.body(a.contenido, 200, {
        "Content-Type": a.mime,
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(a.nombreArchivo)}`,
      });
    },
  );

  app.post(
    "/expedientes/:id/cotizacion/calculo",
    d.json("post", "/expedientes/:id/cotizacion/calculo", "Calcular la cotización sin guardarla", S.Cotizacion),
    async (c) => c.json(await k.cotizaciones.calcular(c.get("actor"), idParam(c), c.req.valid("json"))),
  );
  app.put(
    "/expedientes/:id/cotizacion",
    d.json("put", "/expedientes/:id/cotizacion", "Guardar la cotización", S.Cotizacion),
    async (c) => c.json(await k.cotizaciones.guardar(c.get("actor"), idParam(c), c.req.valid("json"))),
  );
  app.post(
    "/expedientes/:id/cotizacion/valor-manual",
    d.json(
      "post",
      "/expedientes/:id/cotizacion/valor-manual",
      "Aprobar o rechazar el valor manual; la ruta especial se aprueba con el recorrido propuesto y su vigencia",
      S.DecisionValorManual,
    ),
    async (c) => {
      const { aprobado, nota, vigencia } = c.req.valid("json");
      return c.json(await k.cotizaciones.decidirValorManual(c.get("actor"), idParam(c), aprobado, nota, vigencia));
    },
  );
  app.put(
    "/expedientes/:id/cotizacion/recorrido",
    d.json(
      "put",
      "/expedientes/:id/cotizacion/recorrido",
      "Proponer el recorrido, el equipo y el flete de la ruta especial (Operaciones)",
      S.PropuestaRecorrido,
    ),
    async (c) => c.json(await k.cotizaciones.proponerRecorrido(c.get("actor"), idParam(c), c.req.valid("json"))),
  );
  app.post(
    "/expedientes/:id/cotizacion/recorrido/devolucion",
    d.json(
      "post",
      "/expedientes/:id/cotizacion/recorrido/devolucion",
      "Devolver el recorrido propuesto a Operaciones con el motivo",
      S.Motivo,
    ),
    async (c) => c.json(await k.cotizaciones.devolverRecorrido(c.get("actor"), idParam(c), c.req.valid("json").motivo)),
  );
  app.post(
    "/expedientes/:id/cotizacion/envio",
    d.op("post", "/expedientes/:id/cotizacion/envio", "Enviar la cotización al cliente"),
    async (c) => c.json(await k.cotizaciones.enviar(c.get("actor"), idParam(c))),
  );
  app.post(
    "/expedientes/:id/cotizacion/aceptacion",
    d.op("post", "/expedientes/:id/cotizacion/aceptacion", "Registrar la aceptación del cliente con su respaldo", {
      multipart: { archivo: "archivo" },
    }),
    async (c) => {
      const { archivo } = await archivoDeFormulario(c);
      return c.json(await k.cotizaciones.registrarAceptacion(c.get("actor"), idParam(c), archivo));
    },
  );

  app.get(
    "/expedientes/:id/verificacion",
    d.op("get", "/expedientes/:id/verificacion", "Evaluar unidades y choferes contra la carga"),
    async (c) => c.json(await k.verificacion.evaluar(idParam(c))),
  );
  app.put(
    "/expedientes/:id/asignacion",
    d.json("put", "/expedientes/:id/asignacion", "Elegir unidad y chofer", S.Asignacion),
    async (c) => {
      const { unidadId, choferId, auxiliarId } = c.req.valid("json");
      return c.json(await k.verificacion.asignar(c.get("actor"), idParam(c), unidadId, choferId, auxiliarId));
    },
  );
  app.post(
    "/expedientes/:id/aprobacion",
    d.op("post", "/expedientes/:id/aprobacion", "Aprobar la solicitud"),
    async (c) => c.json(await k.aprobacion.aprobar(c.get("actor"), idParam(c))),
  );
  app.post(
    "/expedientes/:id/rechazo",
    d.json("post", "/expedientes/:id/rechazo", "Rechazar la solicitud con motivo", S.Motivo),
    async (c) => c.json(await k.aprobacion.rechazar(c.get("actor"), idParam(c), c.req.valid("json").motivo)),
  );
}
