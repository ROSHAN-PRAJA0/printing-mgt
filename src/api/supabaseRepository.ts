import type { Command, Repository } from '../data/repository'
import { ApiError, BusinessError } from '../domain/errors'
import type {
  AdminData,
  Artwork,
  Customer,
  History,
  Job,
  Notice,
  Order,
  Payment,
  PublicTracking,
  Settings,
  User,
  Workshop,
  WorkshopJob,
} from '../domain/models'
import { hash, orderStatus, token, toPaise } from '../domain/rules'

export interface SupabaseRepoConfig {
  url: string
  anonKey: string
  schema: string
  bucket: string
  fetchImpl?: typeof fetch
}

const TOKEN_STORAGE_KEY = 'shivaradium:sb_access_token'

interface DbOrder {
  id: string
  number: string
  customer_id: string
  created_at: string
  due_date: string | null
  token_hash: string
  version: number
  next_job: number
  picked_up_at: string | null
  picked_up_by: string | null
}

interface DbJob {
  id: string
  order_id: string
  number: string
  product: string
  width: number
  height: number
  unit: Job['unit']
  quantity: number
  material: string
  pricing: Job['pricing']
  billing_unit: Job['billingUnit']
  rate_paise: number
  workshop_rate_paise: number
  instructions: string
  workshop_id: string | null
  status: Job['status']
  due_date: string | null
  started_at: string | null
  ready_at: string | null
}

interface DbArtwork {
  id: string
  job_id: string
  name: string
  size_bytes: number
  mime_type: string
  storage_path: string
  uploaded_at: string
  removed_at: string | null
}

interface DbPayment {
  id: string
  order_id: string
  amount_paise: number
  method: Payment['method']
  reference: string
  reverses_id: string | null
  actor: string
  at: string
}

interface DbHistory {
  id: string
  order_id: string
  job_id: string | null
  at: string
  actor: string
  action: string
  reason: string | null
  from_status: History['from'] | null
  to_status: History['to'] | null
  previous_workshop_id: string | null
  workshop_id: string | null
}

interface DbNotice {
  id: string
  recipient: string
  message: string
  href: string
  at: string
  read_at: string | null
}

/**
 * Supabase PostgREST + Auth + Storage repository targeting the isolated `shiva_radium` schema.
 * Runs with zero dummy/seed data in the browser.
 */
export function createSupabaseRepository(config: SupabaseRepoConfig): Repository {
  const baseUrl = config.url.replace(/\/+$/, '')
  const fetchImpl = config.fetchImpl ?? globalThis.fetch.bind(globalThis)
  const listeners = new Set<() => void>()
  const stagedPaths = new Map<string, { path: string; name: string; size: number; type: string; uploadedAt: string }>()

  const getAccessToken = () =>
    typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(TOKEN_STORAGE_KEY) ?? '' : ''

  const setAccessToken = (jwt: string) => {
    if (typeof sessionStorage === 'undefined') return
    if (jwt) sessionStorage.setItem(TOKEN_STORAGE_KEY, jwt)
    else sessionStorage.removeItem(TOKEN_STORAGE_KEY)
  }

  const notifySubscribers = () => listeners.forEach((cb) => cb())

  async function rest<T>(
    method: string,
    path: string,
    body?: unknown,
    extraHeaders: Record<string, string> = {},
  ): Promise<T> {
    if (!baseUrl || !config.anonKey) {
      throw new BusinessError('Supabase URL and Anon Key are not configured in .env.local.')
    }
    const jwt = getAccessToken()
    const headers: Record<string, string> = {
      apikey: config.anonKey,
      Authorization: `Bearer ${jwt || config.anonKey}`,
      'Accept-Profile': config.schema,
      'Content-Profile': config.schema,
      ...extraHeaders,
    }
    if (body !== undefined) headers['Content-Type'] = 'application/json'

    const response = await fetchImpl(`${baseUrl}/rest/v1/${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })

    if (!response.ok) {
      if (response.status === 406) {
        throw new ApiError(
          `Schema "${config.schema}" is not exposed in Supabase. Add "${config.schema}" under Project Settings → Data API → Exposed schemas.`,
          'BAD_REQUEST',
          406,
        )
      }
      let message = 'Database request failed.'
      try {
        const err = (await response.json()) as { message?: string; hint?: string }
        if (err?.message) message = err.message
      } catch {
        // keep generic message
      }
      throw new ApiError(message, response.status === 401 ? 'UNAUTHENTICATED' : 'BAD_REQUEST', response.status)
    }

    if (response.status === 204) return undefined as T
    const text = await response.text()
    return (text ? JSON.parse(text) : undefined) as T
  }

  async function currentUser(): Promise<User | null> {
    const jwt = getAccessToken()
    if (!jwt) return null
    const res = await fetchImpl(`${baseUrl}/auth/v1/user`, {
      headers: { apikey: config.anonKey, Authorization: `Bearer ${jwt}` },
    })
    if (!res.ok) {
      setAccessToken('')
      return null
    }
    const authUser = (await res.json()) as { id: string; email?: string }
    const rows = await rest<
      { id: string; name: string; email: string; role: User['role']; workshop_id: string | null }[]
    >('GET', `users?auth_user_id=eq.${encodeURIComponent(authUser.id)}&active=eq.true&select=id,name,email,role,workshop_id`)
    const profile = rows[0]
    if (!profile) return null
    return {
      id: profile.id,
      name: profile.name,
      email: profile.email,
      role: profile.role,
      workshopId: profile.workshop_id ?? undefined,
    }
  }

  return {
    subscribe(callback) {
      listeners.add(callback)
      return () => listeners.delete(callback)
    },

    async getUser() {
      return currentUser()
    },

    async signIn(email, password) {
      if (!baseUrl || !config.anonKey) {
        throw new BusinessError('Supabase URL and Anon Key are not configured in .env.local.')
      }
      const res = await fetchImpl(`${baseUrl}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { apikey: config.anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
      })
      if (!res.ok) {
        let detail = ''
        try {
          const err = (await res.json()) as { error_description?: string; msg?: string; message?: string }
          detail = err.error_description || err.msg || err.message || ''
        } catch {
          // ignore JSON parse failure
        }
        if (/email not confirmed/i.test(detail)) {
          throw new BusinessError('Email is not confirmed in Supabase Authentication. Confirm the user or enable Auto Confirm.')
        }
        if (detail && !/invalid login credentials/i.test(detail)) {
          throw new BusinessError(detail)
        }
        throw new BusinessError('The email or password is incorrect, or the account is inactive.')
      }
      const auth = (await res.json()) as { access_token: string }
      setAccessToken(auth.access_token)
      const user = await currentUser()
      if (!user) {
        setAccessToken('')
        throw new BusinessError('Account is not linked in shiva_radium.users.')
      }
      return user
    },

    async demoAccounts() {
      return []
    },

    async demoSignIn() {
      throw new BusinessError('Demo sign-in is disabled in database mode.')
    },

    async getAdmin(): Promise<AdminData> {
      const [customers, workshops, dbOrders, dbJobs, dbArtwork, dbPayments, dbHistory, dbNotices, dbSettings] =
        await Promise.all([
          rest<Customer[]>('GET', 'customers?select=id,name,mobile,company,address&order=name.asc'),
          rest<Workshop[]>('GET', 'workshops?select=id,name,contact,mobile,email,address,active&order=name.asc'),
          rest<DbOrder[]>('GET', 'orders?select=*&order=created_at.desc'),
          rest<DbJob[]>('GET', 'jobs?select=*&order=number.asc'),
          rest<DbArtwork[]>('GET', 'artwork?select=*'),
          rest<DbPayment[]>('GET', 'payments?select=*&order=at.desc'),
          rest<DbHistory[]>('GET', 'history?select=*&order=at.desc'),
          rest<DbNotice[]>('GET', 'notices?recipient=eq.admin&select=*&order=at.desc'),
          rest<(Settings & { id: number })[]>('GET', 'settings?id=eq.1&select=name,phone,email,address,products'),
        ])

      const artworkByJob = new Map<string, Artwork[]>()
      for (const art of dbArtwork) {
        const list = artworkByJob.get(art.job_id) ?? []
        list.push({
          id: art.id,
          name: art.name,
          size: art.size_bytes,
          type: art.mime_type,
          uploadedAt: art.uploaded_at,
          removedAt: art.removed_at ?? undefined,
        })
        artworkByJob.set(art.job_id, list)
      }

      const jobsByOrder = new Map<string, Job[]>()
      for (const j of dbJobs) {
        const list = jobsByOrder.get(j.order_id) ?? []
        list.push({
          id: j.id,
          number: j.number,
          product: j.product,
          width: Number(j.width),
          height: Number(j.height),
          unit: j.unit,
          quantity: j.quantity,
          material: j.material,
          pricing: j.pricing,
          billingUnit: j.billing_unit,
          rate: j.rate_paise / 100,
          workshopRate: j.workshop_rate_paise / 100,
          instructions: j.instructions,
          workshopId: j.workshop_id ?? '',
          status: j.status,
          dueDate: j.due_date ?? undefined,
          startedAt: j.started_at ?? undefined,
          readyAt: j.ready_at ?? undefined,
          files: artworkByJob.get(j.id) ?? [],
        })
        jobsByOrder.set(j.order_id, list)
      }

      const orders: Order[] = dbOrders.map((o) => ({
        id: o.id,
        number: o.number,
        customerId: o.customer_id,
        createdAt: o.created_at,
        dueDate: o.due_date ?? '',
        token: '',
        tokenHash: o.token_hash,
        version: o.version,
        nextJob: o.next_job,
        pickedUpAt: o.picked_up_at ?? undefined,
        pickedUpBy: o.picked_up_by ?? undefined,
        jobs: jobsByOrder.get(o.id) ?? [],
      }))

      const payments: Payment[] = dbPayments.map((p) => ({
        id: p.id,
        orderId: p.order_id,
        amount: p.amount_paise,
        method: p.method,
        reference: p.reference,
        reverses: p.reverses_id ?? undefined,
        actor: p.actor,
        at: p.at,
      }))

      const history: History[] = dbHistory.map((h) => ({
        id: h.id,
        orderId: h.order_id,
        jobId: h.job_id ?? undefined,
        at: h.at,
        actor: h.actor,
        action: h.action,
        reason: h.reason ?? undefined,
        from: h.from_status ?? undefined,
        to: h.to_status ?? undefined,
        previousWorkshop: h.previous_workshop_id ?? undefined,
        workshopId: h.workshop_id ?? undefined,
      }))

      const notices: Notice[] = dbNotices.map((n) => ({
        id: n.id,
        recipient: n.recipient,
        message: n.message,
        href: n.href,
        at: n.at,
        readAt: n.read_at ?? undefined,
      }))

      const settings: Settings = dbSettings[0] ?? {
        name: 'Shiva Radium & Digital',
        phone: '9860008462',
        email: 'shivaradiumunr@gmail.com',
        address: '',
        products: ['Glosign Board', 'Flex', 'Vinyl'],
      }

      return { customers, workshops, orders, payments, history, notices, settings }
    },

    async getWorkshop() {
      const user = await currentUser()
      if (!user?.workshopId) throw new BusinessError('Workshop unavailable.')
      const [workshops, dbJobs, dbArtwork] = await Promise.all([
        rest<Workshop[]>('GET', `workshops?id=eq.${encodeURIComponent(user.workshopId)}&select=name,contact,mobile,email,address`),
        rest<DbJob[]>('GET', `jobs?workshop_id=eq.${encodeURIComponent(user.workshopId)}&select=*`),
        rest<DbArtwork[]>('GET', 'artwork?removed_at=is.null&select=*'),
      ])
      const workshop = workshops[0]
      if (!workshop) throw new BusinessError('Workshop unavailable.')

      const orderIds = [...new Set(dbJobs.map((j) => j.order_id))]
      const dbOrders = orderIds.length
        ? await rest<DbOrder[]>(
            'GET',
            `orders?id=in.(${orderIds.map(encodeURIComponent).join(',')})&select=id,number,created_at,due_date`,
          )
        : []
      const orderMap = new Map(dbOrders.map((o) => [o.id, o]))

      const artworkByJob = new Map<string, Artwork[]>()
      for (const art of dbArtwork) {
        const list = artworkByJob.get(art.job_id) ?? []
        list.push({
          id: art.id,
          name: art.name,
          size: art.size_bytes,
          type: art.mime_type,
          uploadedAt: art.uploaded_at,
        })
        artworkByJob.set(art.job_id, list)
      }

      const jobs: WorkshopJob[] = dbJobs.map((j) => {
        const o = orderMap.get(j.order_id)
        return {
          id: j.id,
          number: j.number,
          product: j.product,
          status: j.status,
          width: Number(j.width),
          height: Number(j.height),
          unit: j.unit,
          quantity: j.quantity,
          material: j.material,
          pricing: j.pricing,
          billingUnit: j.billing_unit,
          workshopRate: j.workshop_rate_paise / 100,
          instructions: j.instructions,
          files: artworkByJob.get(j.id) ?? [],
          startedAt: j.started_at ?? undefined,
          readyAt: j.ready_at ?? undefined,
          orderNumber: o?.number ?? '',
          createdAt: o?.created_at ?? '',
          dueDate: j.due_date ?? o?.due_date ?? '',
        }
      })

      return { workshop, jobs }
    },

    async getNotices() {
      const user = await currentUser()
      if (!user) return []
      const recipient = user.role === 'admin' ? 'admin' : user.workshopId ?? ''
      const rows = await rest<DbNotice[]>(
        'GET',
        `notices?recipient=eq.${encodeURIComponent(recipient)}&select=*&order=at.desc`,
      )
      return rows.map((n) => ({
        id: n.id,
        recipient: n.recipient,
        message: n.message,
        href: n.href,
        at: n.at,
        readAt: n.read_at ?? undefined,
      }))
    },

    async track(rawToken): Promise<PublicTracking | null> {
      if (!/^[0-9a-f]{48}$/.test(rawToken)) return null
      const tokenHash = await hash(rawToken)
      const data = await rest<{
        number: string
        createdAt: string
        dueDate: string
        pickedUpAt?: string
        shop: PublicTracking['shop']
        items: PublicTracking['items']
      } | null>('POST', 'rpc/get_public_tracking', { p_token_hash: tokenHash })
      if (!data) return null
      const status = orderStatus({
        pickedUpAt: data.pickedUpAt,
        jobs: data.items.map((item) => ({ status: item.status })),
      })
      return {
        number: data.number,
        createdAt: data.createdAt,
        dueDate: data.dueDate,
        pickedUpAt: data.pickedUpAt,
        status,
        items: data.items,
        milestones: { PENDING: data.createdAt },
        shop: data.shop,
      }
    },

    async publicLogo() {
      return null
    },

    async saveFile(_userId, file) {
      const id = crypto.randomUUID()
      const path = `${id}/${file.name}`
      const jwt = getAccessToken()
      const res = await fetchImpl(`${baseUrl}/storage/v1/object/${config.bucket}/${encodeURIComponent(path)}`, {
        method: 'POST',
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${jwt || config.anonKey}`,
          'Content-Type': file.type || 'application/octet-stream',
        },
        body: file,
      })
      if (!res.ok) throw new BusinessError('Could not upload artwork to storage.')
      const meta = { path, name: file.name, size: file.size, type: file.type, uploadedAt: new Date().toISOString() }
      stagedPaths.set(id, meta)
      return { id, name: file.name, size: file.size, type: file.type, uploadedAt: meta.uploadedAt }
    },

    async discardFile(_userId, fileId) {
      const meta = stagedPaths.get(fileId)
      if (!meta) return
      const jwt = getAccessToken()
      await fetchImpl(`${baseUrl}/storage/v1/object/${config.bucket}/${encodeURIComponent(meta.path)}`, {
        method: 'DELETE',
        headers: { apikey: config.anonKey, Authorization: `Bearer ${jwt || config.anonKey}` },
      })
      stagedPaths.delete(fileId)
    },

    async openFile(_userId, fileId) {
      const rows = await rest<DbArtwork[]>('GET', `artwork?id=eq.${encodeURIComponent(fileId)}&select=storage_path`)
      const path = rows[0]?.storage_path ?? stagedPaths.get(fileId)?.path
      if (!path) throw new BusinessError('This artwork is unavailable.')
      const jwt = getAccessToken()
      const res = await fetchImpl(`${baseUrl}/storage/v1/object/authenticated/${config.bucket}/${encodeURIComponent(path)}`, {
        headers: { apikey: config.anonKey, Authorization: `Bearer ${jwt || config.anonKey}` },
      })
      if (!res.ok) throw new BusinessError('This artwork is unavailable.')
      return res.blob()
    },

    async execute(_userId, command: Command) {
      let result: string | undefined
      const preferReturn = { Prefer: 'return=representation' }

      switch (command.type) {
        case 'customer': {
          if (command.id) {
            await rest('PATCH', `customers?id=eq.${encodeURIComponent(command.id)}`, command.data)
            result = command.id
          } else {
            const rows = await rest<{ id: string }[]>('POST', 'customers', command.data, preferReturn)
            result = rows[0]?.id
          }
          break
        }
        case 'workshop': {
          if (command.id) {
            result = await rest<string>('POST', 'rpc/update_workshop_account', {
              p_workshop_id: command.id,
              p_name: command.data.name,
              p_contact: command.data.contact,
              p_mobile: command.data.mobile,
              p_email: command.data.email,
              p_address: command.data.address,
              p_active: command.data.active,
              p_password: command.password ?? null,
            })
          } else {
            result = await rest<string>('POST', 'rpc/create_workshop_account', {
              p_name: command.data.name,
              p_contact: command.data.contact,
              p_mobile: command.data.mobile,
              p_email: command.data.email,
              p_address: command.data.address,
              p_active: command.data.active,
              p_password: command.password ?? '',
            })
          }
          break
        }
        case 'deleteWorkshop': {
          result = await rest<string>('POST', 'rpc/delete_workshop_account', {
            p_workshop_id: command.workshopId,
          })
          break
        }
        case 'saveOrder': {
          const me = await currentUser()
          const actor = me?.name ?? 'Admin'
          const trackingToken = token()
          const tokenHash = await hash(trackingToken)
          const [orderRow] = command.id
            ? await rest<DbOrder[]>(
                'PATCH',
                `orders?id=eq.${encodeURIComponent(command.id)}`,
                { customer_id: command.data.customerId, due_date: command.data.dueDate || null },
                preferReturn,
              )
            : await rest<DbOrder[]>(
                'POST',
                'orders',
                {
                  customer_id: command.data.customerId,
                  due_date: command.data.dueDate || null,
                  token_hash: tokenHash,
                  next_job: command.data.jobs.length + 1,
                },
                preferReturn,
              )
          if (!command.id) {
            await rest('POST', 'history', {
              order_id: orderRow.id,
              actor,
              action: 'Order created',
              to_status: 'PENDING',
            })
            for (let i = 0; i < command.data.jobs.length; i++) {
              const j = command.data.jobs[i]
              const jobNum = `${orderRow.number}-${String(i + 1).padStart(2, '0')}`
              const [jobRow] = await rest<DbJob[]>(
                'POST',
                'jobs',
                {
                  order_id: orderRow.id,
                  number: jobNum,
                  product: j.product,
                  width: j.width,
                  height: j.height,
                  unit: j.unit,
                  quantity: j.quantity,
                  material: j.material,
                  pricing: j.pricing,
                  billing_unit: j.billingUnit,
                  rate_paise: toPaise(j.rate),
                  workshop_rate_paise: toPaise(j.workshopRate),
                  instructions: j.instructions,
                  workshop_id: j.workshopId || null,
                  status: j.workshopId ? 'ASSIGNED' : 'PENDING',
                  due_date: j.dueDate || null,
                },
                preferReturn,
              )
              for (const file of j.files ?? []) {
                const staged = stagedPaths.get(file.id)
                if (staged) {
                  await rest('POST', 'artwork', {
                    id: file.id,
                    job_id: jobRow.id,
                    name: staged.name,
                    size_bytes: staged.size,
                    mime_type: staged.type,
                    storage_path: staged.path,
                  })
                  stagedPaths.delete(file.id)
                }
              }
              if (j.workshopId) {
                await rest('POST', 'history', {
                  order_id: orderRow.id,
                  job_id: jobRow.id,
                  actor,
                  action: 'Workshop assigned',
                  from_status: 'PENDING',
                  to_status: 'ASSIGNED',
                  workshop_id: j.workshopId,
                })
                await rest('POST', 'notices', {
                  recipient: j.workshopId,
                  message: `${jobNum} was assigned to your workshop.`,
                  href: `/workshop/jobs/${jobRow.id}`,
                })
              }
            }
          }
          if (command.data.advance > 0 && !command.id) {
            await rest('POST', 'payments', {
              order_id: orderRow.id,
              amount_paise: toPaise(command.data.advance),
              method: command.data.method,
              reference: command.data.reference,
              actor,
            })
            await rest('POST', 'history', {
              order_id: orderRow.id,
              actor,
              action: 'Payment recorded',
              reason: command.data.reference || null,
            })
          }
          result = orderRow.id
          break
        }
        case 'assign': {
          const me = await currentUser()
          const [jobRow] = await rest<DbJob[]>(
            'PATCH',
            `jobs?id=eq.${encodeURIComponent(command.jobId)}`,
            {
              workshop_id: command.workshopId,
              status: 'ASSIGNED',
              started_at: null,
              ready_at: null,
            },
            preferReturn,
          )
          if (jobRow) {
            await rest('POST', 'history', {
              order_id: jobRow.order_id,
              job_id: jobRow.id,
              actor: me?.name ?? 'Admin',
              action: 'Workshop assigned',
              reason: command.reason || null,
              to_status: 'ASSIGNED',
              workshop_id: command.workshopId,
            })
            await rest('POST', 'notices', {
              recipient: command.workshopId,
              message: `${jobRow.number} was assigned to your workshop.`,
              href: `/workshop/jobs/${jobRow.id}`,
            })
          }
          result = command.jobId
          break
        }
        case 'unassign': {
          const me = await currentUser()
          const [jobRow] = await rest<DbJob[]>(
            'PATCH',
            `jobs?id=eq.${encodeURIComponent(command.jobId)}`,
            {
              workshop_id: null,
              status: 'PENDING',
              started_at: null,
              ready_at: null,
            },
            preferReturn,
          )
          if (jobRow) {
            await rest('POST', 'history', {
              order_id: jobRow.order_id,
              job_id: jobRow.id,
              actor: me?.name ?? 'Admin',
              action: 'Workshop unassigned',
              reason: command.reason || null,
              to_status: 'PENDING',
            })
          }
          result = command.jobId
          break
        }
        case 'job': {
          const me = await currentUser()
          const patch: Record<string, unknown> = {}
          const now = new Date().toISOString()
          if (command.action === 'start') {
            patch.status = 'WORKING'
            patch.started_at = now
          } else if (command.action === 'ready') {
            patch.status = 'READY'
            patch.ready_at = now
          } else if (command.action === 'reopen') {
            patch.status = 'WORKING'
            patch.ready_at = null
          } else if (command.action === 'cancel') {
            patch.status = 'CANCELLED'
          }
          const [jobRow] = await rest<DbJob[]>(
            'PATCH',
            `jobs?id=eq.${encodeURIComponent(command.jobId)}`,
            patch,
            preferReturn,
          )
          if (jobRow) {
            await rest('POST', 'history', {
              order_id: jobRow.order_id,
              job_id: jobRow.id,
              actor: me?.name ?? 'User',
              action: `Job ${command.action}`,
              reason: command.reason || null,
              to_status: patch.status,
            })
            if (command.action === 'start' || command.action === 'ready') {
              await rest('POST', 'notices', {
                recipient: 'admin',
                message: `${jobRow.number} ${command.action === 'ready' ? 'is ready.' : 'is in production.'}`,
                href: `/admin/orders/${jobRow.order_id}`,
              })
            }
          }
          result = command.jobId
          break
        }
        case 'pickup': {
          const me = await currentUser()
          await rest('PATCH', `orders?id=eq.${encodeURIComponent(command.orderId)}`, {
            picked_up_at: new Date().toISOString(),
            picked_up_by: me?.id ?? null,
          })
          await rest('PATCH', `jobs?order_id=eq.${encodeURIComponent(command.orderId)}&status=eq.READY`, {
            status: 'PICKED_UP',
          })
          await rest('POST', 'history', {
            order_id: command.orderId,
            actor: me?.name ?? 'Admin',
            action: 'Pickup confirmed',
            from_status: 'READY',
            to_status: 'PICKED_UP',
          })
          result = command.orderId
          break
        }
        case 'cancel': {
          const me = await currentUser()
          await rest('PATCH', `jobs?order_id=eq.${encodeURIComponent(command.orderId)}`, {
            status: 'CANCELLED',
          })
          await rest('POST', 'history', {
            order_id: command.orderId,
            actor: me?.name ?? 'Admin',
            action: 'Order cancelled',
            reason: command.reason,
            to_status: 'CANCELLED',
          })
          result = command.orderId
          break
        }
        case 'payment': {
          const me = await currentUser()
          const rows = await rest<{ id: string }[]>(
            'POST',
            'payments',
            {
              order_id: command.orderId,
              amount_paise: toPaise(command.amount),
              method: command.method,
              reference: command.reference,
              actor: me?.name ?? 'Admin',
            },
            preferReturn,
          )
          await rest('POST', 'history', {
            order_id: command.orderId,
            actor: me?.name ?? 'Admin',
            action: 'Payment recorded',
            reason: command.reference || null,
          })
          result = rows[0]?.id
          break
        }
        case 'reverse': {
          const me = await currentUser()
          const [orig] = await rest<DbPayment[]>('GET', `payments?id=eq.${encodeURIComponent(command.paymentId)}&select=*`)
          if (!orig) throw new BusinessError('Payment not found.')
          const rows = await rest<{ id: string }[]>(
            'POST',
            'payments',
            {
              order_id: orig.order_id,
              amount_paise: -Math.abs(orig.amount_paise),
              method: orig.method,
              reference: command.reason,
              reverses_id: orig.id,
              actor: me?.name ?? 'Admin',
            },
            preferReturn,
          )
          await rest('POST', 'history', {
            order_id: orig.order_id,
            actor: me?.name ?? 'Admin',
            action: 'Payment reversed',
            reason: command.reason,
          })
          result = rows[0]?.id
          break
        }
        case 'rotate': {
          const newToken = token()
          const newHash = await hash(newToken)
          await rest('PATCH', `orders?id=eq.${encodeURIComponent(command.orderId)}`, {
            token_hash: newHash,
          })
          result = `${typeof window !== 'undefined' ? window.location.origin : ''}/track/${newToken}`
          break
        }
        case 'profile': {
          const me = await currentUser()
          if (!me) throw new BusinessError('Sign in required.')
          await rest('PATCH', `users?id=eq.${encodeURIComponent(me.id)}`, { name: command.name })
          if (command.password) {
            const jwt = getAccessToken()
            const res = await fetchImpl(`${baseUrl}/auth/v1/user`, {
              method: 'PUT',
              headers: {
                apikey: config.anonKey,
                Authorization: `Bearer ${jwt}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ password: command.password }),
            })
            if (!res.ok) throw new BusinessError('Could not update password.')
          }
          break
        }
        case 'readNotice': {
          await rest('PATCH', `notices?id=eq.${encodeURIComponent(command.id)}`, {
            read_at: new Date().toISOString(),
          })
          result = command.id
          break
        }
        case 'settings': {
          await rest('PATCH', 'settings?id=eq.1', {
            name: command.data.name,
            phone: command.data.phone,
            email: command.data.email,
            address: command.data.address,
            products: command.data.products,
          })
          break
        }
        default:
          throw new BusinessError(`Action "${command.type}" requires server-side RPC support.`)
      }

      notifySubscribers()
      return result
    },
  }
}
