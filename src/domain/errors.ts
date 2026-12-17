import type { ApiErrorCode } from '../../api/contracts'

/** Base application error carrying a machine-readable code and optional HTTP status. */
export class AppError extends Error {
  readonly code: ApiErrorCode
  readonly status: number
  readonly userFacing: boolean

  constructor(
    message: string,
    code: ApiErrorCode = 'INTERNAL_ERROR',
    status = 500,
    userFacing = true,
  ) {
    super(message)
    this.name = new.target.name
    this.code = code
    this.status = status
    this.userFacing = userFacing
  }
}

/** Domain or business-rule error whose message is safe to show directly to users. */
export class BusinessError extends AppError {
  constructor(message: string, code: ApiErrorCode = 'BAD_REQUEST', status = 400) {
    super(message, code, status, true)
  }
}

/** Input validation error optionally tied to a specific form field. */
export class ValidationError extends AppError {
  readonly field?: string

  constructor(message: string, field?: string) {
    super(message, 'VALIDATION_FAILED', 422, true)
    this.field = field
  }
}

/** Error raised when a requested entity does not exist or is out of scope. */
export class NotFoundError extends AppError {
  constructor(message = 'Record not found.') {
    super(message, 'NOT_FOUND', 404, true)
  }
}

/** Error raised on optimistic concurrency version mismatch or duplicate conflict. */
export class ConflictError extends AppError {
  constructor(message = 'This record changed in another session. Reload and try again.') {
    super(message, 'CONFLICT', 409, true)
  }
}

/** Error raised when authentication is missing or expired. */
export class UnauthorizedError extends AppError {
  constructor(message = 'Please sign in to continue.') {
    super(message, 'UNAUTHENTICATED', 401, true)
  }
}

/** Error returned by the HTTP API layer. */
export class ApiError extends AppError {
  readonly fieldErrors?: { field: string; message: string }[]

  constructor(
    message: string,
    code: ApiErrorCode,
    status: number,
    fieldErrors?: { field: string; message: string }[],
  ) {
    super(message, code, status, code !== 'INTERNAL_ERROR')
    this.fieldErrors = fieldErrors
  }

  /** Builds a typed {@link ApiError} from a failed API response payload. */
  static fromResponse(
    status: number,
    payload: { code: ApiErrorCode; message: string; errors?: { field: string; message: string }[] },
  ): ApiError {
    return new ApiError(payload.message, payload.code, status, payload.errors)
  }
}

/** Throws a {@link BusinessError} with the given user-facing message. */
export const fail = (message: string): never => {
  throw new BusinessError(message)
}

/** Returns a user-safe message for any thrown value. */
export function messageFor(error: unknown): string {
  if (error instanceof AppError && error.userFacing) return error.message
  return 'Something went wrong. Please retry.'
}

/** Normalizes any unknown error into an {@link AppError}. */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error
  if (error instanceof Error) return new AppError(error.message, 'INTERNAL_ERROR', 500, false)
  return new AppError('Something went wrong. Please retry.', 'INTERNAL_ERROR', 500, false)
}
