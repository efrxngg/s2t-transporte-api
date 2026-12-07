// Fija la contraseña de un usuario sin pasar por la API: para el primer administrador o para una
// base creada antes de que hubiera contraseñas. Cierra sus sesiones abiertas.
// Uso: bun scripts/clave.ts <correo> <contraseña>
import { crearContenedor } from "../src/apps/transporte/backend/container";
import { esClaveValida, MENSAJE_CLAVE } from "../src/Contexts/Parametros/Accesos/domain/Clave";
import { AlmacenEnDisco } from "../src/Contexts/Shared/infrastructure/AlmacenAdjuntos";
import { abrirBaseDeDatos } from "../src/Contexts/Shared/infrastructure/persistence/db";

const [correo, clave] = process.argv.slice(2);
if (!correo || !clave) {
  console.error("Uso: bun scripts/clave.ts <correo> <contraseña>");
  process.exit(1);
}
if (!esClaveValida(clave)) {
  console.error(MENSAJE_CLAVE);
  process.exit(1);
}
const db = await abrirBaseDeDatos(process.env.DATABASE_URL ?? "file:./data/transporte.db");
const k = crearContenedor(db, new AlmacenEnDisco(process.env.ADJUNTOS_DIR ?? "./data/adjuntos"), {
  secretoAuth: "no-se-usa",
});
await k.accesos.fijarClave(correo, clave);
console.log(`Contraseña de ${correo} actualizada.`);
