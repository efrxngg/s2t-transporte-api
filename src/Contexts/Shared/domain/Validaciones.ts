import { hoy } from "./Fecha";

const LETRAS = /\p{L}/gu;

const provinciaValida = (dos: string) => {
  const n = Number(dos);
  return (n >= 1 && n <= 24) || n === 30;
};

/** AAAA-MM-DD que existe en el calendario. */
export function esFechaReal(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(0);
  d.setUTCFullYear(anio, mes - 1, dia);
  return d.getUTCFullYear() === anio && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

export function esCedulaEcuatoriana(s: string): boolean {
  if (!/^\d{10}$/.test(s) || !provinciaValida(s.slice(0, 2)) || Number(s[2]) > 5) return false;
  let suma = 0;
  for (let i = 0; i < 9; i++) {
    const producto = Number(s[i]) * (i % 2 === 0 ? 2 : 1);
    suma += producto > 9 ? producto - 9 : producto;
  }
  return (10 - (suma % 10)) % 10 === Number(s[9]);
}

/** Solo estructura: no verifica el dígito de control módulo 11. */
export function esRucEcuatoriano(s: string): boolean {
  if (!/^\d{13}$/.test(s) || !provinciaValida(s.slice(0, 2)) || s.slice(10) === "000") return false;
  const tercero = Number(s[2]);
  if (tercero <= 5) return esCedulaEcuatoriana(s.slice(0, 10));
  return tercero === 6 || tercero === 9;
}

/** Cliente o transportista, que puede ser extranjero. */
export function esIdentificacionTributaria(s: string): boolean {
  if (!/^[A-Za-z0-9-]{5,20}$/.test(s)) return false;
  if (/^\d{13}$/.test(s)) return esRucEcuatoriano(s);
  if (/^\d{10}$/.test(s) && provinciaValida(s.slice(0, 2))) return esCedulaEcuatoriana(s);
  return true;
}

export function esTelefono(s: string): boolean {
  if (!/^\+?[0-9 ()-]+$/.test(s)) return false;
  const digitos = s.replace(/\D/g, "").length;
  return digitos >= 7 && digitos <= 15;
}

export function esNombrePersona(s: string): boolean {
  return (s.match(LETRAS)?.length ?? 0) >= 2 && !/\d/.test(s);
}

export function tieneLetras(s: string): boolean {
  return /\p{L}/u.test(s);
}

const sinTildes = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

/** Minúsculas, sin tildes ni espacios de más: para comparar textos escritos a mano. */
export function normalizarTexto(s: string): string {
  return sinTildes(s).replace(/\s+/g, " ");
}

export function esPlaca(placa: string, pais?: string | null): boolean {
  const p = placa.trim().toUpperCase();
  const nacional = !pais?.trim() || sinTildes(pais) === "ecuador";
  if (nacional) return /^[A-Z]{2,3}-?\d{3,4}$/.test(p);
  return /^[A-Z0-9-]{4,10}$/.test(p) && /\d/.test(p);
}

/** Entero de 4 dígitos entre 1950 y el año que viene. */
export function esAnioVehiculo(s: string): boolean {
  if (!/^\d{4}$/.test(s)) return false;
  const anio = Number(s);
  return anio >= 1950 && anio <= Number(hoy().slice(0, 4)) + 1;
}

export function esVin(s: string): boolean {
  return /^[A-HJ-NPR-Z0-9]{17}$/.test(s);
}

/** ISO 6346, solo el formato: no calcula el dígito de control. */
export function esNumeroContenedor(s: string): boolean {
  return /^[A-Z]{3}[UJZ]\d{7}$/.test(s);
}

/** Años cumplidos a la fecha `hoy`. */
export function edadEn(fechaNacimiento: string, hoy: string): number {
  const [a, m, d] = fechaNacimiento.split("-").map(Number) as [number, number, number];
  const [ha, hm, hd] = hoy.split("-").map(Number) as [number, number, number];
  return ha - a - (hm < m || (hm === m && hd < d) ? 1 : 0);
}

/** Cédula, pasaporte u otro documento de un chofer según su tipo. */
export function esDocumentoChofer(tipo: "CEDULA" | "PASAPORTE" | "OTRO", documento: string): boolean {
  if (tipo === "CEDULA") return esCedulaEcuatoriana(documento);
  if (tipo === "PASAPORTE") return /^[A-Za-z0-9]{5,20}$/.test(documento);
  return /^[A-Za-z0-9-]{3,20}$/.test(documento);
}

/** Motivo de un rechazo, desactivación o calificación: al menos 5 caracteres y con letras. */
export function esMotivo(s: string): boolean {
  return s.trim().length >= 5 && tieneLetras(s);
}
