import { sign, verify } from "hono/jwt";
import type { Actor } from "../../../Shared/domain/Actor";

/** Token de acceso de OAuth 2.0: un JWT HS256 de vida corta que lleva el usuario y el rol. */

export const EMISOR = "s2t-transporte-api";
export const AUDIENCIA = "s2t-transporte";
export const VIDA_ACCESO_S = 15 * 60;
export const VIDA_REFRESCO_S = 8 * 60 * 60;

export const ahoraS = () => Math.floor(Date.now() / 1000);

export function firmarAcceso(secreto: string, actor: { usuarioId: number; rol: string }, ttlS = VIDA_ACCESO_S) {
  const iat = ahoraS();
  return sign(
    { iss: EMISOR, aud: AUDIENCIA, sub: String(actor.usuarioId), rol: actor.rol, iat, nbf: iat, exp: iat + ttlS },
    secreto,
    "HS256",
  );
}

/** El actor del token, o null si la firma, el emisor, la audiencia o la vigencia no cuadran. */
export async function leerAcceso(secreto: string, token: string): Promise<Actor | null> {
  try {
    const p = await verify(token, secreto, { alg: "HS256", iss: EMISOR, aud: AUDIENCIA });
    const usuarioId = Number(p.sub);
    if (!Number.isInteger(usuarioId) || usuarioId < 1 || typeof p.rol !== "string" || !p.rol) return null;
    return { usuarioId, rol: p.rol };
  } catch {
    return null;
  }
}

export function sha256(texto: string): string {
  return new Bun.CryptoHasher("sha256").update(texto).digest("hex");
}

/** 32 bytes aleatorios en base64url. */
export function tokenAleatorio(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Buffer.from(bytes).toString("base64url");
}
