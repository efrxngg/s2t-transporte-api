import { type Context, Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import * as v from "valibot";
import type { Contenedor } from "./container";
import { documentador, ErrorDeEntrada } from "./controllers/contrato";
import { actorDesdeToken, type Env, manejarErrores } from "./controllers/http";
import { rutasDeExpedientes } from "./routes/expedientes.routes";
import { rutasDeAccesos, rutasDeParametros } from "./routes/parametros.routes";
import * as S from "./schemas";

export function crearApp(k: Contenedor, opciones: { corsOrigin?: string; log?: boolean } = {}) {
  const app = new Hono<Env>();
  app.onError(manejarErrores);
  if (opciones.log) app.use(logger());
  if (opciones.corsOrigin) app.use(cors({ origin: opciones.corsOrigin }));

  const publico = documentador("Público");
  app.get("/salud", publico.op("get", "/salud", "Estado del servicio", { publica: true }), (c) => c.json({ ok: true }));

  // ---------- OAuth 2.0: servidor de autorización (público) ----------
  const oauth = documentador("Autenticación");

  /** El cuerpo de las peticiones OAuth llega como formulario (RFC 6749) o como JSON. */
  const leerCuerpo = async <T extends v.GenericSchema>(c: Context, esquema: T): Promise<v.InferOutput<T>> => {
    const tipo = c.req.header("content-type") ?? "";
    const crudo = tipo.includes("application/x-www-form-urlencoded")
      ? Object.fromEntries(Object.entries(await c.req.parseBody()).map(([k2, x]) => [k2, String(x)]))
      : await c.req.json().catch(() => ({}));
    const r = v.safeParse(esquema, crudo);
    if (!r.success) throw new ErrorDeEntrada(r.issues);
    return r.output;
  };

  app.post(
    "/oauth/token",
    oauth.op("post", "/oauth/token", "Obtener tokens con correo y contraseña, o renovarlos con el de refresco", {
      publica: true,
      cuerpo: S.TokenSolicitud,
    }),
    async (c) => {
      const datos = await leerCuerpo(c, S.TokenSolicitud);
      // Las respuestas con tokens no se guardan en ninguna caché.
      c.header("Cache-Control", "no-store");
      c.header("Pragma", "no-cache");
      if (datos.grant_type === "refresh_token") return c.json(await k.autenticacion.renovar(datos.refresh_token));
      const rol = datos.scope
        ?.split(/\s+/)
        .find((s) => s.startsWith("rol:"))
        ?.slice(4);
      return c.json(await k.autenticacion.iniciarSesion(datos.username, datos.password, rol));
    },
  );

  app.post(
    "/oauth/revoke",
    oauth.op("post", "/oauth/revoke", "Cerrar la sesión: revoca el token de refresco", {
      publica: true,
      cuerpo: S.RevocarSolicitud,
    }),
    async (c) => {
      const { token } = await leerCuerpo(c, S.RevocarSolicitud);
      await k.autenticacion.revocar(token);
      return c.body(null, 200);
    },
  );

  app.use(
    "*",
    actorDesdeToken((token) => k.autenticacion.leerAcceso(token)),
  );
  rutasDeAccesos(app, k);
  rutasDeParametros(app, k);
  rutasDeExpedientes(app, k);

  app.notFound((c) => c.json({ error: { codigo: "NO_ENCONTRADO", mensaje: "Ruta no encontrada" } }, 404));
  return app;
}
