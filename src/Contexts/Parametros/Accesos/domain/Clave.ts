/** Reglas y hash de la contraseña. */

export const MENSAJE_CLAVE = "La contraseña debe tener entre 8 y 100 caracteres, con al menos una letra y un número";

export function esClaveValida(clave: string): boolean {
  return clave.length >= 8 && clave.length <= 100 && /\p{L}/u.test(clave) && /\d/.test(clave);
}

// Argon2id con los mínimos que recomienda OWASP (19 MiB, 2 pasadas). En las pruebas, más liviano.
const COSTO = process.env.NODE_ENV === "test" ? { memoryCost: 1024, timeCost: 1 } : { memoryCost: 19456, timeCost: 2 };

export function hashClave(clave: string): Promise<string> {
  return Bun.password.hash(clave, { algorithm: "argon2id", ...COSTO });
}

export function verificarClave(clave: string, hash: string): Promise<boolean> {
  return Bun.password.verify(clave, hash).catch(() => false);
}

// Hash de una contraseña que nadie conoce: se verifica cuando el correo no existe, para que
// responder «no existe» no tarde menos que responder «contraseña incorrecta».
let falso: Promise<string> | null = null;
export function hashFalso(): Promise<string> {
  falso ??= hashClave(crypto.randomUUID());
  return falso;
}
