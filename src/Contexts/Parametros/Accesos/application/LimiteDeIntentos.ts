/**
 * Frena la adivinanza de contraseñas: tras `maximo` fallos seguidos de un mismo correo, lo bloquea
 * `bloqueoMs`. Vive en memoria: se reinicia con el servicio, suficiente para el MVP.
 */
export class LimiteDeIntentos {
  private readonly fallos = new Map<string, { n: number; hasta: number }>();

  constructor(
    private readonly maximo = 5,
    private readonly bloqueoMs = 15 * 60_000,
    private readonly reloj: () => number = Date.now,
  ) {}

  /** Segundos que faltan para poder intentar otra vez; 0 si puede. */
  espera(clave: string): number {
    const f = this.fallos.get(clave);
    if (!f) return 0;
    const falta = f.hasta - this.reloj();
    if (falta > 0) return Math.ceil(falta / 1000);
    if (f.hasta > 0) this.fallos.delete(clave);
    return 0;
  }

  fallo(clave: string) {
    const f = this.fallos.get(clave) ?? { n: 0, hasta: 0 };
    f.n += 1;
    if (f.n >= this.maximo) f.hasta = this.reloj() + this.bloqueoMs;
    this.fallos.set(clave, f);
  }

  acierto(clave: string) {
    this.fallos.delete(clave);
  }
}
