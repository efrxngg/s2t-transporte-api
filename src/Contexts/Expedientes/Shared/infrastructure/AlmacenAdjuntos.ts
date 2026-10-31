import { mkdirSync } from "node:fs";
import { join } from "node:path";

export interface AlmacenAdjuntos {
  guardar(clave: string, contenido: ArrayBuffer): Promise<void>;
  leer(clave: string): Promise<ArrayBuffer | null>;
}

export class AlmacenEnDisco implements AlmacenAdjuntos {
  constructor(private readonly carpeta: string) {
    mkdirSync(carpeta, { recursive: true });
  }

  async guardar(clave: string, contenido: ArrayBuffer) {
    await Bun.write(join(this.carpeta, clave), contenido);
  }

  async leer(clave: string) {
    const archivo = Bun.file(join(this.carpeta, clave));
    return (await archivo.exists()) ? archivo.arrayBuffer() : null;
  }
}
