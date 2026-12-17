import { describe, expect, it } from 'vitest'
import {
  ApiError,
  AppError,
  BusinessError,
  ConflictError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
  fail,
  messageFor,
  toAppError,
} from '../../src/domain/errors'

describe('structured error handling', () => {
  it('preserves user-facing messages for BusinessError and AppError subclasses', () => {
    expect(messageFor(new BusinessError('Order is already picked up.'))).toBe('Order is already picked up.')
    expect(messageFor(new ValidationError('Invalid mobile number.', 'mobile'))).toBe('Invalid mobile number.')
    expect(messageFor(new ConflictError('Order changed in another session.'))).toBe('Order changed in another session.')
    expect(messageFor(new NotFoundError('Workshop not found.'))).toBe('Workshop not found.')
    expect(messageFor(new UnauthorizedError('Please sign in again.'))).toBe('Please sign in again.')
  })

  it('hides unexpected internal error details behind a safe fallback message', () => {
    expect(messageFor(new Error('SQLITE_BUSY: database is locked'))).toBe('Something went wrong. Please retry.')
    expect(messageFor('raw string error')).toBe('Something went wrong. Please retry.')
  })

  it('maps API error codes to appropriate AppError subclasses', () => {
    const err = ApiError.fromResponse(409, {
      code: 'CONFLICT',
      message: 'Version mismatch',
    })
    expect(err).toBeInstanceOf(AppError)
    expect(err.code).toBe('CONFLICT')
    expect(err.status).toBe(409)
    expect(messageFor(err)).toBe('Version mismatch')
  })

  it('normalizes unknown thrown values via toAppError and throws BusinessError in fail()', () => {
    const normalized = toAppError(new TypeError('Failed to fetch'))
    expect(normalized).toBeInstanceOf(AppError)
    expect(normalized.code).toBe('INTERNAL_ERROR')
    expect(() => fail('Cannot cancel paid order.')).toThrow(BusinessError)
  })
})
