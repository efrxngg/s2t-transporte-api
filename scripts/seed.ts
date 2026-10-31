import { abrirBaseDeDatos } from "../src/Contexts/Shared/infrastructure/persistence/db";
import { sembrar } from "../src/Contexts/Shared/infrastructure/persistence/semilla";

const db = await abrirBaseDeDatos(process.env.DATABASE_URL ?? "file:./data/transporte.db");
const hecho = await sembrar(db, { conEjemplo: !process.argv.includes("--sin-ejemplo") });
console.log(hecho ? "Base sembrada con los valores iniciales del PRD." : "La base ya tenía datos: no se tocó.");
