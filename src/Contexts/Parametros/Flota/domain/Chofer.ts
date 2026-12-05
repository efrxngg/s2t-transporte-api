import { ReglaIncumplida } from "../../../Shared/domain/errors";
import { edadEn } from "../../../Shared/domain/Validaciones";

export const EDAD_MINIMA_CHOFER = 18;
export const EDAD_MAXIMA_CHOFER = 80;

/** La edad sale de la fecha de nacimiento y de hoy; la experiencia no puede empezar antes de los 18 años. */
export function validarEdadYExperiencia(
  datos: { fechaNacimiento: string | null; experienciaAnios: number | null },
  hoy: string,
) {
  if (!datos.fechaNacimiento) return;
  if (datos.fechaNacimiento >= hoy) {
    throw new ReglaIncumplida("La fecha de nacimiento debe ser anterior a hoy", "NACIMIENTO_INVALIDO");
  }
  const edad = edadEn(datos.fechaNacimiento, hoy);
  if (edad < EDAD_MINIMA_CHOFER) {
    throw new ReglaIncumplida(`El chofer debe tener al menos ${EDAD_MINIMA_CHOFER} años`, "CHOFER_MENOR_DE_EDAD");
  }
  if (edad > EDAD_MAXIMA_CHOFER) {
    throw new ReglaIncumplida(`El chofer no puede superar los ${EDAD_MAXIMA_CHOFER} años`, "EDAD_INVALIDA");
  }
  if (datos.experienciaAnios != null && datos.experienciaAnios > edad - EDAD_MINIMA_CHOFER) {
    throw new ReglaIncumplida(
      `La experiencia no puede superar ${edad - EDAD_MINIMA_CHOFER} años: se cuenta desde los ${EDAD_MINIMA_CHOFER}`,
      "EXPERIENCIA_INVALIDA",
    );
  }
}
