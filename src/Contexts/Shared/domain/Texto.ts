// Textos que la API devuelve para leer en pantalla: fechas DD/MM/AAAA y números con formato de Ecuador.

const numero = new Intl.NumberFormat("es-EC", { maximumFractionDigits: 2 });

export function fechaTexto(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

export function numeroTexto(valor: string | number | null | undefined): string {
  return valor == null || valor === "" ? "—" : numero.format(Number(valor));
}
