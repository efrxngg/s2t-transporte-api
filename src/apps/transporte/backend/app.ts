import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import type { Contenedor } from "./container";
import { documentador } from "./controllers/contrato";
import { actorDesdeCabeceras, type Env, manejarErrores } from "./controllers/http";
import { rutasDeExpedientes } from "./routes/expedientes.routes";
import { rutasDeAccesos, rutasDeParametros } from "./routes/parametros.routes";

export function crearApp(k: Contenedor, opciones: { corsOrigin?: string; log?: boolean } = {}) {
  const app = new Hono<Env>();
  app.onError(manejarErrores);
  if (opciones.log) app.use(logger());
  if (opciones.corsOrigin) app.use(cors({ origin: opciones.corsOrigin }));

  const publico = documentador("Público");
  app.get("/salud", publico.op("get", "/salud", "Estado del servicio", { publica: true }), (c) => c.json({ ok: true }));
  app.get(
    "/accesos/ingreso/usuarios",
    publico.op("get", "/accesos/ingreso/usuarios", "Usuarios activos para el selector de ingreso", { publica: true }),
    async (c) => c.json(await k.accesos.usuariosParaIngreso()),
  );

  app.use("*", actorDesdeCabeceras);
  rutasDeAccesos(app, k);
  rutasDeParametros(app, k);
  rutasDeExpedientes(app, k);

  app.notFound((c) => c.json({ error: { codigo: "NO_ENCONTRADO", mensaje: "Ruta no encontrada" } }, 404));
  return app;
}
