import { ApiClient } from '../api/client'
import { createHttpRepository } from '../api/httpRepository'
import { createSupabaseRepository } from '../api/supabaseRepository'
import { env } from '../config/env'
import { mockRepository } from '../data/mock/repository'
import type { Repository } from '../data/repository'

/** Active repository instance selected from validated environment config. */
export const services: Repository =
  env.dataProvider === 'supabase'
    ? createSupabaseRepository({
        url: env.supabaseUrl,
        anonKey: env.supabaseAnonKey,
        schema: env.dbSchema,
        bucket: env.storageBucket,
      })
    : env.dataProvider === 'api'
      ? createHttpRepository(
          new ApiClient({ baseUrl: env.apiBaseUrl, schema: env.dbSchema, timeoutMs: env.apiTimeoutMs }),
        )
      : mockRepository

/** Whether the application is running against the in-browser mock dataset. */
export const demoMode = env.demoMode
