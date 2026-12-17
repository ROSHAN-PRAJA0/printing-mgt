import type { Command, Repository } from '../data/repository'
import type {
  AdminData,
  Artwork,
  Notice,
  PublicTracking,
  User,
  Workshop,
  WorkshopJob,
} from '../domain/models'
import { ApiClient } from './client'

/**
 * Creates a {@link Repository} implementation backed by the REST API contracts.
 * Allows switching seamlessly between in-browser mock mode and a Node/Express backend
 * via `VITE_DATA_PROVIDER=api`.
 */
export function createHttpRepository(client: ApiClient): Repository {
  const commandRoutes: {
    [K in Command['type']]: (cmd: Extract<Command, { type: K }>) => Promise<string | undefined>
  } = {
    customer: async (cmd) => {
      const path = cmd.id ? `/customers/${encodeURIComponent(cmd.id)}` : '/customers'
      const method = cmd.id ? 'PATCH' : 'POST'
      const res = await client.request<{ id: string }>(method, path, cmd.data)
      return res.id
    },
    workshop: async (cmd) => {
      const path = cmd.id ? `/workshops/${encodeURIComponent(cmd.id)}` : '/workshops'
      const method = cmd.id ? 'PATCH' : 'POST'
      const body = cmd.password ? { ...cmd.data, password: cmd.password } : cmd.data
      const res = await client.request<{ id: string }>(method, path, body)
      return res.id
    },
    resetWorkshopPassword: async (cmd) => {
      await client.request<void>('POST', `/workshops/${encodeURIComponent(cmd.workshopId)}/reset-password`)
      return undefined
    },
    deleteWorkshop: async (cmd) => {
      await client.request<void>('DELETE', `/workshops/${encodeURIComponent(cmd.workshopId)}`)
      return cmd.workshopId
    },
    saveOrder: async (cmd) => {
      if (cmd.id) {
        const res = await client.request<{ id: string }>('PATCH', `/orders/${encodeURIComponent(cmd.id)}`, {
          version: cmd.version,
          key: cmd.key,
          data: cmd.data,
        })
        return res.id
      }
      const res = await client.request<{ id: string }>('POST', '/orders', {
        key: cmd.key,
        data: cmd.data,
      })
      return res.id
    },
    assign: async (cmd) => {
      const res = await client.request<{ id: string }>('POST', `/jobs/${encodeURIComponent(cmd.jobId)}/assign`, {
        workshopId: cmd.workshopId,
        reason: cmd.reason,
        restart: cmd.restart,
      })
      return res.id
    },
    unassign: async (cmd) => {
      const res = await client.request<{ id: string }>('POST', `/jobs/${encodeURIComponent(cmd.jobId)}/unassign`, {
        reason: cmd.reason,
      })
      return res.id
    },
    job: async (cmd) => {
      const body = cmd.reason ? { reason: cmd.reason } : undefined
      const res = await client.request<{ id: string }>(
        'POST',
        `/jobs/${encodeURIComponent(cmd.jobId)}/${cmd.action}`,
        body,
      )
      return res.id
    },
    pickup: async (cmd) => {
      const res = await client.request<{ id: string }>('POST', `/orders/${encodeURIComponent(cmd.orderId)}/pickup`)
      return res.id
    },
    cancel: async (cmd) => {
      const res = await client.request<{ id: string }>('POST', `/orders/${encodeURIComponent(cmd.orderId)}/cancel`, {
        reason: cmd.reason,
      })
      return res.id
    },
    payment: async (cmd) => {
      const res = await client.request<{ id: string }>(
        'POST',
        `/orders/${encodeURIComponent(cmd.orderId)}/payments`,
        { key: cmd.key, amount: cmd.amount, method: cmd.method, reference: cmd.reference },
      )
      return res.id
    },
    reverse: async (cmd) => {
      const res = await client.request<{ id: string }>('POST', `/payments/${encodeURIComponent(cmd.paymentId)}/reverse`, {
        reason: cmd.reason,
      })
      return res.id
    },
    rotate: async (cmd) => {
      const res = await client.request<{ trackingUrl: string }>(
        'POST',
        `/orders/${encodeURIComponent(cmd.orderId)}/tracking-token`,
      )
      return res.trackingUrl
    },
    readNotice: async (cmd) => {
      const res = await client.request<{ id: string }>('PATCH', `/notifications/${encodeURIComponent(cmd.id)}/read`)
      return res.id
    },
    settings: async (cmd) => {
      await client.request<void>('PATCH', '/settings', cmd.data)
      return undefined
    },
    profile: async (cmd) => {
      await client.request<void>('PATCH', '/auth/me', cmd)
      return undefined
    },
    reset: async () => undefined,
  }

  return {
    subscribe: () => () => {},
    getUser: () => client.request<User | null>('GET', '/auth/me'),
    signIn: (email, password) => client.request<User>('POST', '/auth/login', { email, password }),
    demoAccounts: async () => [],
    demoSignIn: () => Promise.reject(new Error('Demo sign-in is disabled in API mode.')),
    getAdmin: () => client.request<AdminData>('GET', '/admin/snapshot'),
    getWorkshop: () =>
      client.request<{
        workshop: Pick<Workshop, 'name' | 'contact' | 'mobile' | 'email' | 'address'>
        jobs: WorkshopJob[]
      }>('GET', '/workshop/me/jobs'),
    getNotices: () => client.request<Notice[]>('GET', '/notifications'),
    track: (token) => client.request<PublicTracking | null>('GET', `/public/track/${encodeURIComponent(token)}`),
    publicLogo: async (token) => {
      try {
        return await client.getBlob(`/public/track/${encodeURIComponent(token)}/logo`)
      } catch {
        return null
      }
    },
    saveFile: (_userId, file) => {
      const formData = new FormData()
      formData.append('file', file)
      return client.upload<Artwork>('/files', formData)
    },
    discardFile: (_userId, fileId) => client.request<void>('DELETE', `/files/${encodeURIComponent(fileId)}`),
    openFile: (_userId, fileId) => client.getBlob(`/files/${encodeURIComponent(fileId)}`),
    execute: (_userId, command) => {
      const handler = commandRoutes[command.type] as (cmd: Command) => Promise<string | undefined>
      return handler(command)
    },
  }
}
