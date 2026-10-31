/** Quién hace la llamada. Lo fija el BFF con las cabeceras X-User y X-Role. */
export type Actor = {
  usuarioId: number;
  rol: string | null;
};
