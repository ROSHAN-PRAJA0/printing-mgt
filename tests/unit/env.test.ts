import { describe, expect, it } from 'vitest'
import { parseEnv } from '../../src/config/env'

describe('environment configuration', () => {
  it('uses safe defaults when environment variables are omitted', () => {
    const config = parseEnv({})
    expect(config.dataProvider).toBe('supabase')
    expect(config.apiBaseUrl).toBe('/api/v1')
    expect(config.dbSchema).toBe('shiva_radium')
    expect(config.demoMode).toBe(false)
    expect(config.pageSize).toBe(20)
    expect(config.debounceMs).toBe(300)
    expect(config.toastDurationMs).toBe(4500)
  })

  it('supports configuring the HTTP API provider and custom base URL', () => {
    const config = parseEnv({
      VITE_DATA_PROVIDER: 'api',
      VITE_API_BASE_URL: 'https://api.printflow.example/api/v1',
      VITE_PAGE_SIZE: '50',
    })
    expect(config.dataProvider).toBe('api')
    expect(config.apiBaseUrl).toBe('https://api.printflow.example/api/v1')
    expect(config.demoMode).toBe(false)
    expect(config.pageSize).toBe(50)
  })

  it('rejects unsupported data providers with a clear configuration error', () => {
    expect(() => parseEnv({ VITE_DATA_PROVIDER: 'sqlite' })).toThrow(/VITE_DATA_PROVIDER/i)
  })
})
