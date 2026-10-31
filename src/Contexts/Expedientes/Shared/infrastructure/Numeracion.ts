import { eq, sql } from "drizzle-orm";
import type { DbOTx } from "../../../Shared/infrastructure/persistence/db";
import { secuencias } from "./schema";

/** Correlativo fijo por año (MVP). Debe llamarse dentro de la transacción que guarda el documento. */
export async function siguienteNumero(tx: DbOTx, prefijo: string, anio: string, digitos: number): Promise<string> {
  const clave = `${prefijo}${anio}`;
  await tx
    .insert(secuencias)
    .values({ clave, ultimo: 1 })
    .onConflictDoUpdate({ target: secuencias.clave, set: { ultimo: sql`${secuencias.ultimo} + 1` } });
  const [fila] = await tx.select().from(secuencias).where(eq(secuencias.clave, clave));
  return `${clave}-${String(fila?.ultimo ?? 1).padStart(digitos, "0")}`;
}

export const numeroExpediente = (tx: DbOTx, anio: string) => siguienteNumero(tx, "EXP-", anio, 4);
export const numeroCotizacion = (tx: DbOTx, anio: string) => siguienteNumero(tx, "COT-TB", anio, 3);
