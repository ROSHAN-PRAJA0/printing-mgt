import type { Command, Repository } from '../src/data/repository'

export const apiPrefix = '/api/v1'
export type ApiErrorCode =
  | 'BAD_REQUEST' | 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND' | 'CONFLICT'
  | 'INVALID_STATUS_TRANSITION' | 'VALIDATION_FAILED' | 'RATE_LIMITED' | 'INTERNAL_ERROR'

export type ApiResponse<T> = { success: true; data: T; message?: string } |
  { success: false; code: ApiErrorCode; message: string; errors?: { field: string; message: string }[] }

type Body<C extends Command['type']> = Omit<Extract<Command, { type: C }>, 'type'>
type Result<K extends keyof Repository> = Awaited<ReturnType<Repository[K]>>
export interface ApiRoutes {
  'GET /auth/me': { response: Result<'getUser'> }
  'GET /dashboard/summary': { response: { production: Record<string, number>; outstanding: number } }
  'GET /customers': { response: Result<'getAdmin'>['customers'] }
  'POST /customers': { body: Body<'customer'>['data']; response: { id: string } }
  'PATCH /customers/:id': { body: Body<'customer'>['data']; response: { id: string } }
  'GET /workshops': { response: Result<'getAdmin'>['workshops'] }
  'POST /workshops': { body: Body<'workshop'>['data']; response: { id: string } }
  'PATCH /workshops/:id': { body: Body<'workshop'>['data']; response: { id: string } }
  'GET /orders': { response: { items: Result<'getAdmin'>['orders']; total: number } }
  'GET /orders/:id': { response: Result<'getAdmin'>['orders'][number] }
  'POST /orders': { body: Pick<Body<'saveOrder'>, 'data' | 'key'>; response: { id: string } }
  'PATCH /orders/:id': { body: Omit<Body<'saveOrder'>, 'id'>; response: { id: string } }
  'GET /orders/:id/history': { response: Result<'getAdmin'>['history'] }
  'POST /orders/:id/pickup': { response: { id: string } }
  'POST /orders/:id/cancel': { body: Pick<Body<'cancel'>, 'reason'>; response: { id: string } }
  'POST /orders/:id/tracking-token': { response: { trackingUrl: string } }
  'GET /workshop/me/jobs': { response: Result<'getWorkshop'>['jobs'] }
  'POST /jobs/:id/assign': { body: Omit<Body<'assign'>, 'jobId'>; response: { id: string } }
  'POST /jobs/:id/start': { response: { id: string } }
  'POST /jobs/:id/ready': { response: { id: string } }
  'POST /jobs/:id/reopen': { body: { reason: string }; response: { id: string } }
  'POST /jobs/:id/cancel': { body: { reason: string }; response: { id: string } }
  'GET /orders/:id/payments': { response: Result<'getAdmin'>['payments'] }
  'POST /orders/:id/payments': { body: Omit<Body<'payment'>, 'orderId'>; response: { id: string } }
  'POST /payments/:id/reverse': { body: Pick<Body<'reverse'>, 'reason'>; response: { id: string } }
  'GET /notifications': { response: Result<'getNotices'> }
  'PATCH /notifications/:id/read': { response: { id: string } }
  'GET /public/track/:token': { response: NonNullable<Result<'track'>> }
}

