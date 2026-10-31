import { asc, eq, like, or } from "drizzle-orm";
import type { Auditoria } from "../../../Shared/application/Auditoria";
import type { Actor } from "../../../Shared/domain/Actor";
import { Conflicto, NoEncontrado } from "../../../Shared/domain/errors";
import { ahora } from "../../../Shared/domain/Fecha";
import type { Db, DbOTx } from "../../../Shared/infrastructure/persistence/db";
import { clientes } from "../../Shared/infrastructure/schema";

export type DatosClienteNuevo = {
  razonSocial: string;
  identificacion: string;
  direccion: string | null;
  contacto: string;
  telefono: string;
  correo: string;
};

export class ClientesService {
  constructor(
    private readonly db: Db,
    private readonly auditoria: Auditoria,
  ) {}

  buscar(texto?: string) {
    const q = texto?.trim();
    return this.db
      .select()
      .from(clientes)
      .where(q ? or(like(clientes.razonSocial, `%${q}%`), like(clientes.identificacion, `%${q}%`)) : undefined)
      .orderBy(asc(clientes.razonSocial))
      .limit(30);
  }

  async obtener(id: number, db: DbOTx = this.db) {
    const [c] = await db.select().from(clientes).where(eq(clientes.id, id));
    if (!c) throw new NoEncontrado("Cliente", id);
    return c;
  }

  /** Un cliente nuevo entra como prospecto; sus documentos se piden en el registro de cliente. */
  async crearProspecto(tx: DbOTx, actor: Actor, datos: DatosClienteNuevo) {
    const identificacion = datos.identificacion.trim();
    const [existe] = await tx.select().from(clientes).where(eq(clientes.identificacion, identificacion));
    if (existe) {
      throw new Conflicto(
        `${existe.razonSocial} ya está registrado con la identificación ${identificacion}`,
        "CLIENTE_DUPLICADO",
      );
    }
    const [cliente] = await tx
      .insert(clientes)
      .values({ ...datos, identificacion, estado: "PROSPECTO", creadoPor: actor.usuarioId, creadoEn: ahora() })
      .returning();
    if (!cliente) throw new Error("No se creó el cliente");
    await this.auditoria.registrar(tx, actor, "cliente.crear", "cliente", cliente.id, null, datos);
    return cliente;
  }
}
