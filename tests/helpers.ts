import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crearApp } from "../src/apps/transporte/backend/app";
import { crearContenedor } from "../src/apps/transporte/backend/container";
import type { AlmacenAdjuntos } from "../src/Contexts/Shared/infrastructure/AlmacenAdjuntos";
import { abrirBaseDeDatos } from "../src/Contexts/Shared/infrastructure/persistence/db";
import { CLAVE_DEMO, sembrar } from "../src/Contexts/Shared/infrastructure/persistence/semilla";

export const SECRETO_PRUEBAS = "secreto-de-las-pruebas";
export { CLAVE_DEMO };
export const USUARIOS = { gerencia: 1, comercial: 2, operaciones: 3, asistente: 4 } as const;

class AlmacenEnMemoria implements AlmacenAdjuntos {
  private readonly archivos = new Map<string, ArrayBuffer>();
  async guardar(clave: string, contenido: ArrayBuffer) {
    this.archivos.set(clave, contenido);
  }
  async leer(clave: string) {
    return this.archivos.get(clave) ?? null;
  }
}

/** API con una base SQLite nueva en un archivo temporal, sembrada con los valores iniciales. */
export async function crearApiDePrueba(opciones: { conEjemplo?: boolean } = {}) {
  const carpeta = mkdtempSync(join(tmpdir(), "s2t-api-"));
  const db = await abrirBaseDeDatos(`file:${join(carpeta, "prueba.db").replaceAll("\\", "/")}`);
  await sembrar(db, opciones);
  const k = crearContenedor(db, new AlmacenEnMemoria(), { secretoAuth: SECRETO_PRUEBAS });
  const app = crearApp(k);

  const llamar = async (metodo: string, ruta: string, usuario: number | null, rol: string | null, cuerpo?: unknown) => {
    const headers: Record<string, string> = {};
    if (usuario != null && rol) {
      headers.Authorization = `Bearer ${await k.autenticacion.firmarAcceso({ usuarioId: usuario, rol })}`;
    }
    let body: FormData | string | undefined;
    if (cuerpo instanceof FormData) body = cuerpo;
    else if (cuerpo !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(cuerpo);
    }
    const res = await app.request(ruta, { method: metodo, headers, body });
    const tipo = res.headers.get("content-type") ?? "";
    // biome-ignore lint/suspicious/noExplicitAny: las pruebas leen respuestas JSON arbitrarias
    const json: any = tipo.includes("json") ? await res.json() : await res.arrayBuffer();
    return { status: res.status, json };
  };

  const como = (usuario: number, rol: string) => ({
    get: (ruta: string) => llamar("GET", ruta, usuario, rol),
    post: (ruta: string, cuerpo?: unknown) => llamar("POST", ruta, usuario, rol, cuerpo),
    put: (ruta: string, cuerpo?: unknown) => llamar("PUT", ruta, usuario, rol, cuerpo),
  });

  /** Petición cruda a la app, para probar las cabeceras y los cuerpos del servidor OAuth. */
  const cruda = (ruta: string, init?: RequestInit) => app.request(ruta, init);

  return {
    db,
    k,
    cruda,
    llamar,
    comercial: como(USUARIOS.comercial, "COMERCIAL"),
    operaciones: como(USUARIOS.operaciones, "OPERACIONES"),
    gerencia: como(USUARIOS.gerencia, "GERENCIA"),
    asistenteComercial: como(USUARIOS.asistente, "COMERCIAL"),
    asistenteOperaciones: como(USUARIOS.asistente, "OPERACIONES"),
  };
}

export function solicitudBase(fechaCargue: string, extra: Record<string, unknown> = {}) {
  return {
    cliente: { id: 1 },
    canal: "CORREO",
    servicio: "INTERNACIONAL",
    origen: "Manta, Ecuador",
    destino: "Cali, Colombia",
    exportador: "PTKDEL Ecuador S.A",
    fechaCargue,
    tipoCarga: "Pegamentos varios",
    claseCarga: "FRAGIL",
    pesoKg: "2743.39",
    volumenM3: "42",
    bultos: "138 cajas",
    valorMercancia: "49905.14",
    condiciones: "No apilar más de 3 niveles",
    ...extra,
  };
}
