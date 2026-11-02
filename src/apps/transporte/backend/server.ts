import { AlmacenEnDisco } from "../../../Contexts/Shared/infrastructure/AlmacenAdjuntos";
import { abrirBaseDeDatos } from "../../../Contexts/Shared/infrastructure/persistence/db";
import { crearApp } from "./app";
import { crearContenedor } from "./container";

const port = Number(process.env.PORT ?? 3002);
const db = await abrirBaseDeDatos(process.env.DATABASE_URL ?? "file:./data/transporte.db");
const almacen = new AlmacenEnDisco(process.env.ADJUNTOS_DIR ?? "./data/adjuntos");
const contenedor = crearContenedor(db, almacen);
// Los permisos que trae una versión nueva se agregan solos a una base ya sembrada.
const { agregados } = await contenedor.accesos.sincronizarCatalogo();
if (agregados.length) console.log(`Permisos del sistema agregados: ${agregados.join(", ")}`);
const app = crearApp(contenedor, { corsOrigin: process.env.CORS_ORIGIN, log: true });

export default { port, fetch: app.fetch };
console.log(`s2t-transporte-api escuchando en http://localhost:${port}`);
