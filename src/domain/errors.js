export class DomainError extends Error {
  constructor(message, statusCode = 400, code = 'DOMAIN_ERROR') {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
  }
}

export class ValidationError extends DomainError {
  constructor(message) { super(message, 400, 'VALIDATION_ERROR'); }
}

export class ConflictError extends DomainError {
  constructor(message) { super(message, 409, 'CONFLICT'); }
}

export class NotFoundError extends DomainError {
  constructor(message) { super(message, 404, 'NOT_FOUND'); }
}

export class ForbiddenError extends DomainError {
  constructor(message = 'Insufficient access') { super(message, 403, 'FORBIDDEN'); }
}

export class AuthenticationError extends DomainError {
  constructor(message = 'Invalid email or password') { super(message, 401, 'UNAUTHENTICATED'); }
}

export class PayloadTooLargeError extends DomainError {
  constructor(message = 'Request body is too large') { super(message, 413, 'PAYLOAD_TOO_LARGE'); }
}
