export class DomainError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 403 | 404 | 409 | 422,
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
