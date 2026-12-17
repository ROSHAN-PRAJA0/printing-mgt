import type { ApiResponse } from '../../api/contracts'
import { ApiError, AppError } from '../domain/errors'

export interface ApiClientOptions {
  baseUrl: string
  schema?: string
  timeoutMs?: number
  fetchImpl?: typeof fetch
}

/**
 * Typed HTTP client for PrintFlow REST endpoints.
 * Handles JSON envelope unwrapping, request timeouts, and structured {@link ApiError} mapping.
 */
export class ApiClient {
  private readonly baseUrl: string
  private readonly schema?: string
  private readonly timeoutMs: number
  private readonly fetchImpl: typeof fetch

  constructor(options: ApiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '')
    this.schema = options.schema
    this.timeoutMs = options.timeoutMs ?? 15000
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis)
  }

  private headers(hasJsonBody: boolean): Record<string, string> | undefined {
    const map: Record<string, string> = {}
    if (hasJsonBody) map['Content-Type'] = 'application/json'
    if (this.schema) {
      map['Accept-Profile'] = this.schema
      map['Content-Profile'] = this.schema
      map['X-DB-Schema'] = this.schema
    }
    return Object.keys(map).length ? map : undefined
  }

  /** Sends a JSON request and unwraps the {@link ApiResponse} envelope. */
  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const controller = new AbortController()
    const timer = globalThis.setTimeout(() => controller.abort(), this.timeoutMs)
    try {
      const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        credentials: 'include',
        signal: controller.signal,
        headers: this.headers(body !== undefined),
        body: body !== undefined ? JSON.stringify(body) : undefined,
      })
      const payload = (await response.json()) as ApiResponse<T>
      if (!response.ok || !payload.success) {
        if (!payload.success) {
          throw ApiError.fromResponse(response.status, payload)
        }
        throw new ApiError('Request failed.', 'INTERNAL_ERROR', response.status)
      }
      return payload.data
    } catch (error) {
      if (error instanceof AppError) throw error
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw new AppError('Request timed out. Please try again.', 'INTERNAL_ERROR', 408, true)
      }
      throw new AppError('Network error. Please check your connection.', 'INTERNAL_ERROR', 503, true)
    } finally {
      globalThis.clearTimeout(timer)
    }
  }

  /** Uploads multipart form data and unwraps the {@link ApiResponse} envelope. */
  async upload<T>(path: string, formData: FormData): Promise<T> {
    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method: 'POST',
      credentials: 'include',
      body: formData,
    })
    const payload = (await response.json()) as ApiResponse<T>
    if (!response.ok || !payload.success) {
      if (!payload.success) throw ApiError.fromResponse(response.status, payload)
      throw new ApiError('Upload failed.', 'INTERNAL_ERROR', response.status)
    }
    return payload.data
  }

  /** Fetches a binary file (artwork or logo) as a {@link Blob}. */
  async getBlob(path: string): Promise<Blob> {
    const response = await this.fetchImpl(`${this.baseUrl}${path}`, { credentials: 'include' })
    if (!response.ok) {
      throw new ApiError('File could not be loaded.', 'NOT_FOUND', response.status)
    }
    return response.blob()
  }
}
