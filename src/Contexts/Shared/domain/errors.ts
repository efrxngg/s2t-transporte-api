export class DomainError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 401 | 403 | 404 | 409 | 422 | 429,
    readonly code: string,
    readonly detalle?: unknown,
  ) {
    super(message);
  }
}

export class NoEncontrado extends DomainError {
  constructor(entidad: string, id: string | number) {
    super(`${entidad} ${id} no existe`, 404, "NO_ENCONTRADO");
  }
}

export class ReglaIncumplida extends DomainError {
  constructor(message: string, code = "REGLA_INCUMPLIDA", detalle?: unknown) {
    super(message, 422, code, detalle);
  }
}

export class Conflicto extends DomainError {
  constructor(message: string, code = "CONFLICTO") {
    super(message, 409, code);
  }
}

export class Prohibido extends DomainError {
  constructor(message: string, code = "PROHIBIDO") {
    super(message, 403, code);
  }
}

export class NoAutenticado extends DomainError {
  constructor(message: string, code = "NO_AUTENTICADO") {
    super(message, 401, code);
  }
}

export class DemasiadosIntentos extends DomainError {
  constructor(message: string, code = "DEMASIADOS_INTENTOS", detalle?: unknown) {
    super(message, 429, code, detalle);
  }
}
