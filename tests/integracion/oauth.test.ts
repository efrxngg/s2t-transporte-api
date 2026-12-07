import { describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { sign } from "hono/jwt";
import { LimiteDeIntentos } from "../../src/Contexts/Parametros/Accesos/application/LimiteDeIntentos";
import { CLAVE_DEMO, crearApiDePrueba, SECRETO_PRUEBAS } from "../helpers";

const COMERCIAL = "comercial@transbolivariana.test";
const ASISTENTE = "asistente@transbolivariana.test"; // tiene dos roles

type Api = Awaited<ReturnType<typeof crearApiDePrueba>>;

// biome-ignore lint/suspicious/noExplicitAny: las pruebas leen respuestas JSON arbitrarias
const leer = (r: Response): Promise<any> => r.json();

const json = (cuerpo: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(cuerpo),
});

async function token(api: Api, cuerpo: Record<string, unknown>) {
  const r = await api.cruda("/oauth/token", json(cuerpo));
  return { status: r.status, cabeceras: r.headers, json: await leer(r) };
}

const entrar = (api: Api, username = COMERCIAL, password = CLAVE_DEMO, scope?: string) =>
  token(api, { grant_type: "password", username, password, ...(scope ? { scope } : {}) });

const conToken = (api: Api, accessToken: string, ruta = "/accesos/contexto") =>
  api.cruda(ruta, { headers: { Authorization: `Bearer ${accessToken}` } });

describe("OAuth 2.0 · grant password", () => {
  test("correo y contraseña dan un token de acceso que sirve para llamar a la API", async () => {
    const api = await crearApiDePrueba();
    const r = await entrar(api);
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ token_type: "Bearer", expires_in: 900, scope: "rol:COMERCIAL" });
    expect(r.json.access_token.split(".")).toHaveLength(3);
    expect(r.json.refresh_token.length).toBeGreaterThan(30);
    expect(r.cabeceras.get("cache-control")).toBe("no-store");

    const ctx = await conToken(api, r.json.access_token);
    expect(ctx.status).toBe(200);
    expect(await leer(ctx)).toMatchObject({ usuario: { correo: COMERCIAL }, rol: { codigo: "COMERCIAL" } });
  });

  test("acepta el cuerpo como formulario (application/x-www-form-urlencoded)", async () => {
    const api = await crearApiDePrueba();
    const r = await api.cruda("/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "password", username: COMERCIAL, password: CLAVE_DEMO }),
    });
    expect(r.status).toBe(200);
    expect((await leer(r)).scope).toBe("rol:COMERCIAL");
  });

  test("el correo no distingue mayúsculas", async () => {
    const api = await crearApiDePrueba();
    expect((await entrar(api, ` ${COMERCIAL.toUpperCase()} `)).status).toBe(200);
  });

  test("contraseña o correo incorrectos dan el mismo error", async () => {
    const api = await crearApiDePrueba();
    const mala = await entrar(api, COMERCIAL, "OtraClave123");
    const sinUsuario = await entrar(api, "nadie@transbolivariana.test", CLAVE_DEMO);
    for (const r of [mala, sinUsuario]) {
      expect(r.status).toBe(401);
      expect(r.json.error).toEqual({ codigo: "CREDENCIALES_INVALIDAS", mensaje: "Correo o contraseña incorrectos" });
    }
  });

  test("faltan campos o el grant no existe: 400", async () => {
    const api = await crearApiDePrueba();
    expect((await token(api, { grant_type: "password", username: COMERCIAL })).status).toBe(400);
    expect((await token(api, { grant_type: "implicit" })).status).toBe(400);
    expect((await token(api, {})).status).toBe(400);
  });

  test("un usuario con dos roles debe elegir uno; el scope lo fija en el token", async () => {
    const api = await crearApiDePrueba();
    const sin = await entrar(api, ASISTENTE);
    expect(sin.status).toBe(422);
    expect(sin.json.error.codigo).toBe("ROL_REQUERIDO");
    expect(sin.json.error.detalle.roles.map((r: { codigo: string }) => r.codigo)).toEqual(["COMERCIAL", "OPERACIONES"]);

    const con = await entrar(api, ASISTENTE, CLAVE_DEMO, "rol:OPERACIONES");
    expect(con.status).toBe(200);
    const ctx = await leer(await conToken(api, con.json.access_token));
    expect(ctx.rol.codigo).toBe("OPERACIONES");

    const ajeno = await entrar(api, ASISTENTE, CLAVE_DEMO, "rol:GERENCIA");
    expect(ajeno.status).toBe(403);
    expect(ajeno.json.error.codigo).toBe("ROL_NO_ASIGNADO");
  });

  test("un usuario sin contraseña asignada no entra", async () => {
    const api = await crearApiDePrueba();
    await api.db.run(sql`UPDATE par_usuarios SET clave_hash = NULL WHERE correo = ${COMERCIAL}`);
    expect((await entrar(api)).status).toBe(401);
  });

  test("tras cinco fallos seguidos bloquea el correo, aun con la contraseña buena", async () => {
    const api = await crearApiDePrueba();
    for (let i = 0; i < 5; i++) expect((await entrar(api, COMERCIAL, "Incorrecta123")).status).toBe(401);
    const bloqueado = await entrar(api);
    expect(bloqueado.status).toBe(429);
    expect(bloqueado.json.error.codigo).toBe("DEMASIADOS_INTENTOS");
    expect(bloqueado.json.error.detalle.reintentarEnS).toBeGreaterThan(0);
    // Otro correo no se ve afectado.
    expect((await entrar(api, "operaciones@transbolivariana.test")).status).toBe(200);
  });

  test("el límite de intentos se levanta con el tiempo y un acierto lo reinicia", () => {
    let ahora = 0;
    const l = new LimiteDeIntentos(3, 1000, () => ahora);
    l.fallo("a");
    l.fallo("a");
    l.acierto("a");
    l.fallo("a");
    l.fallo("a");
    expect(l.espera("a")).toBe(0);
    l.fallo("a");
    expect(l.espera("a")).toBe(1);
    ahora = 1500;
    expect(l.espera("a")).toBe(0);
  });
});

describe("OAuth 2.0 · token de acceso", () => {
  test("sin token, con un token roto o con otro secreto: 401", async () => {
    const api = await crearApiDePrueba();
    expect((await api.cruda("/accesos/contexto")).status).toBe(401);
    expect((await conToken(api, "no-es-un-jwt")).status).toBe(401);
    const ajeno = await sign(
      {
        iss: "s2t-transporte-api",
        aud: "s2t-transporte",
        sub: "1",
        rol: "GERENCIA",
        exp: Math.floor(Date.now() / 1000) + 60,
      },
      "otro-secreto",
      "HS256",
    );
    const r = await conToken(api, ajeno);
    expect(r.status).toBe(401);
    expect((await leer(r)).error.codigo).toBe("TOKEN_INVALIDO");
    expect(r.headers.get("www-authenticate")).toContain("invalid_token");
  });

  test("un token vencido no sirve", async () => {
    const api = await crearApiDePrueba();
    const vencido = await api.k.autenticacion.firmarAcceso({ usuarioId: 1, rol: "GERENCIA" }, -10);
    expect((await conToken(api, vencido)).status).toBe(401);
  });

  test("el token firmado para otra audiencia o sin rol no sirve", async () => {
    const api = await crearApiDePrueba();
    const base = { iss: "s2t-transporte-api", sub: "1", exp: Math.floor(Date.now() / 1000) + 60 };
    const otraAudiencia = await sign({ ...base, aud: "otro", rol: "GERENCIA" }, SECRETO_PRUEBAS, "HS256");
    const sinRol = await sign({ ...base, aud: "s2t-transporte" }, SECRETO_PRUEBAS, "HS256");
    expect((await conToken(api, otraAudiencia)).status).toBe(401);
    expect((await conToken(api, sinRol)).status).toBe(401);
  });

  test("las cabeceras X-User y X-Role ya no identifican a nadie", async () => {
    const api = await crearApiDePrueba();
    const r = await api.cruda("/tablero", { headers: { "X-User": "1", "X-Role": "GERENCIA" } });
    expect(r.status).toBe(401);
  });
});

describe("OAuth 2.0 · grant refresh_token", () => {
  const renovar = (api: Api, refresh_token: string) => token(api, { grant_type: "refresh_token", refresh_token });

  test("renueva el acceso y entrega un refresco nuevo; el anterior ya no sirve", async () => {
    const api = await crearApiDePrueba();
    const a = (await entrar(api)).json;
    const b = await renovar(api, a.refresh_token);
    expect(b.status).toBe(200);
    expect(b.json.refresh_token).not.toBe(a.refresh_token);
    expect((await conToken(api, b.json.access_token)).status).toBe(200);
    expect((await renovar(api, a.refresh_token)).status).toBe(401);
  });

  test("reusar un refresco ya gastado cierra toda la familia", async () => {
    const api = await crearApiDePrueba();
    const a = (await entrar(api)).json;
    const b = (await renovar(api, a.refresh_token)).json;
    const robado = await renovar(api, a.refresh_token);
    expect(robado.status).toBe(401);
    expect(robado.json.error.codigo).toBe("REFRESCO_INVALIDO");
    // El refresco legítimo más nuevo también quedó revocado.
    expect((await renovar(api, b.refresh_token)).status).toBe(401);
  });

  test("un refresco inventado o vencido no sirve", async () => {
    const api = await crearApiDePrueba();
    expect((await renovar(api, "inventado")).status).toBe(401);
    const a = (await entrar(api)).json;
    await api.db.run(sql`UPDATE par_tokens_refresco SET expira_en = 1`);
    expect((await renovar(api, a.refresh_token)).status).toBe(401);
  });

  test("los refrescos se guardan con hash, no en claro", async () => {
    const api = await crearApiDePrueba();
    const a = (await entrar(api)).json;
    const filas = await api.db.all<{ hash: string }>(sql`SELECT hash FROM par_tokens_refresco`);
    expect(filas.length).toBeGreaterThan(0);
    expect(filas.map((f) => f.hash)).not.toContain(a.refresh_token);
  });

  test("si el usuario se desactiva, su refresco deja de servir", async () => {
    const api = await crearApiDePrueba();
    const a = (await entrar(api, "operaciones@transbolivariana.test")).json;
    const r = await api.gerencia.post("/accesos/usuarios/3/estado", { activo: false, motivo: "Salió de la empresa" });
    expect(r.status).toBe(200);
    expect((await renovar(api, a.refresh_token)).status).toBe(401);
  });
});

describe("OAuth 2.0 · revocación", () => {
  test("revocar cierra la sesión: el refresco ya no sirve y la respuesta no delata nada", async () => {
    const api = await crearApiDePrueba();
    const a = (await entrar(api)).json;
    const rev = await api.cruda("/oauth/revoke", json({ token: a.refresh_token }));
    expect(rev.status).toBe(200);
    expect((await token(api, { grant_type: "refresh_token", refresh_token: a.refresh_token })).status).toBe(401);
    // Un token que no existe también responde 200 (RFC 7009).
    expect((await api.cruda("/oauth/revoke", json({ token: "no-existe" }))).status).toBe(200);
  });
});

describe("Contraseñas de los usuarios", () => {
  test("un usuario nuevo entra con la contraseña que le puso el administrador", async () => {
    const api = await crearApiDePrueba();
    const nuevo = await api.gerencia.post("/accesos/usuarios", {
      nombre: "Nuevo Usuario",
      cedula: "0400791281",
      correo: "nuevo@transbolivariana.test",
      roles: [2],
      clave: "Clave2026ok",
    });
    expect(nuevo.status).toBe(201);
    expect(nuevo.json.claveHash).toBeUndefined();
    expect(JSON.stringify(nuevo.json)).not.toContain("argon2");
    expect((await entrar(api, "nuevo@transbolivariana.test", "Clave2026ok")).status).toBe(200);
  });

  test("la contraseña débil se rechaza al crear el usuario", async () => {
    const api = await crearApiDePrueba();
    for (const clave of ["corta1", "sinnumeros", "12345678901"]) {
      const r = await api.gerencia.post("/accesos/usuarios", {
        nombre: "Nuevo Usuario",
        cedula: "0400791281",
        correo: "nuevo@transbolivariana.test",
        roles: [],
        clave,
      });
      expect(r.status, clave).toBe(400);
      expect(r.json.error.detalle[0].campo).toBe("clave");
    }
  });

  test("restablecer la contraseña cierra las sesiones abiertas y la anterior deja de valer", async () => {
    const api = await crearApiDePrueba();
    const a = (await entrar(api)).json;
    const r = await api.gerencia.put("/accesos/usuarios/2/clave", { clave: "NuevaClave2026" });
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.json)).not.toContain("argon2");
    expect((await entrar(api)).status).toBe(401);
    expect((await entrar(api, COMERCIAL, "NuevaClave2026")).status).toBe(200);
    expect((await token(api, { grant_type: "refresh_token", refresh_token: a.refresh_token })).status).toBe(401);
  });

  test("restablecer la contraseña queda auditado, sin la contraseña", async () => {
    const api = await crearApiDePrueba();
    expect((await api.gerencia.put("/accesos/usuarios/3/clave", { clave: "NuevaClave2026" })).status).toBe(200);
    const filas = await api.db.all(sql`SELECT * FROM par_auditoria WHERE accion = 'usuario.clave'`);
    expect(filas).toHaveLength(1);
    expect(JSON.stringify(filas[0])).not.toContain("NuevaClave2026");
  });
});
