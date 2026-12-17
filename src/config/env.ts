import { z } from 'zod'

/** Supported data providers for PrintFlow. */
export type DataProvider = 'mock' | 'api' | 'supabase'

/** Validated runtime configuration derived from environment variables. */
export interface AppConfig {
  dataProvider: DataProvider
  apiBaseUrl: string
  supabaseUrl: string
  supabaseAnonKey: string
  storageBucket: string
  dbSchema: string
  demoMode: boolean
  pageSize: number
  debounceMs: number
  toastDurationMs: number
  queryStaleTimeMs: number
  noticeRefetchIntervalMs: number
  apiTimeoutMs: number
}

const envSchema = z.object({
  VITE_DATA_PROVIDER: z.enum(['mock', 'api', 'supabase']).default('supabase'),
  VITE_API_BASE_URL: z.string().trim().min(1).default('/api/v1'),
  VITE_SUPABASE_URL: z.string().trim().default(''),
  VITE_SUPABASE_ANON_KEY: z.string().trim().default(''),
  VITE_STORAGE_BUCKET: z.string().trim().min(1).default('shiva-artwork'),
  VITE_DB_SCHEMA: z
    .string()
    .trim()
    .regex(/^[a-z_][a-z0-9_]*$/, 'Use lowercase snake_case for schema name.')
    .default('shiva_radium'),
  VITE_PAGE_SIZE: z.coerce.number().int().min(5).max(100).default(20),
  VITE_DEBOUNCE_MS: z.coerce.number().int().min(0).max(2000).default(300),
  VITE_TOAST_DURATION_MS: z.coerce.number().int().min(1000).max(15000).default(4500),
  VITE_QUERY_STALE_TIME_MS: z.coerce.number().int().min(0).max(60000).default(1000),
  VITE_NOTICE_REFETCH_MS: z.coerce.number().int().min(5000).max(300000).default(60000),
  VITE_API_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),
})

/**
 * Parses and validates raw environment variables into a typed {@link AppConfig}.
 * Throws an Error with a descriptive message if any environment variable is invalid.
 */
export function parseEnv(raw: Record<string, unknown>): AppConfig {
  const normalized: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(raw)) {
    if (value !== undefined && value !== '') normalized[key] = value
  }
  const result = envSchema.safeParse(normalized)
  if (!result.success) {
    const issue = result.error.issues[0]
    const field = issue.path.join('.') || 'environment'
    throw new Error(`Invalid environment configuration for ${field}: ${issue.message}`)
  }
  const data = result.data
  return {
    dataProvider: data.VITE_DATA_PROVIDER,
    apiBaseUrl: data.VITE_API_BASE_URL.replace(/\/+$/, ''),
    supabaseUrl: data.VITE_SUPABASE_URL.replace(/\/+$/, ''),
    supabaseAnonKey: data.VITE_SUPABASE_ANON_KEY,
    storageBucket: data.VITE_STORAGE_BUCKET,
    dbSchema: data.VITE_DB_SCHEMA,
    demoMode: data.VITE_DATA_PROVIDER === 'mock',
    pageSize: data.VITE_PAGE_SIZE,
    debounceMs: data.VITE_DEBOUNCE_MS,
    toastDurationMs: data.VITE_TOAST_DURATION_MS,
    queryStaleTimeMs: data.VITE_QUERY_STALE_TIME_MS,
    noticeRefetchIntervalMs: data.VITE_NOTICE_REFETCH_MS,
    apiTimeoutMs: data.VITE_API_TIMEOUT_MS,
  }
}

/** Singleton application configuration read from Vite's `import.meta.env`. */
export const env: AppConfig = parseEnv(
  typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {},
)
