import type { Command, Repository } from '../repository'
import { activeJobs, fail, hash, hashPassword, id, isOverdue, orderStatus, readyCount } from '../../domain/rules'
import type { Account, Artwork, State, User, WorkshopJob } from '../../domain/models'
import { seed } from './seed'
import { applyCommand } from './commands'
import { clearFiles, readArtwork, remove, stage, stored } from './storage'

const key = 'shivaradium:data:v3'
const loginAttempts = new Map<string, { count: number; lockedUntil: number }>()
const listeners = new Set<() => void>()
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(key)
let remoteUpdate = 0
const broadcast = () => listeners.forEach(callback => callback())
function changedRemotely() {
  window.clearTimeout(remoteUpdate)
  remoteUpdate = window.setTimeout(broadcast, 35)
}
channel?.addEventListener('message', changedRemotely)
window.addEventListener('storage', event => { if (event.key === key || event.key === null) changedRemotely() })
let queue: Promise<unknown> = Promise.resolve()
function locked<T>(work: () => Promise<T>): Promise<T> {
  if (navigator.locks) return navigator.locks.request(key, work).then(result => result)
  const result = queue.then(work)
  queue = result.catch(() => undefined)
  return result
}
function save(data: State) {
  try { localStorage.setItem(key, JSON.stringify(data)) } catch { fail('Changes could not be saved. Local storage may be full.') }
  broadcast()
  channel?.postMessage('changed')
}
async function load(): Promise<State> {
  const raw = localStorage.getItem(key)
  return raw ? JSON.parse(raw) as State : seed()
}
async function read(): Promise<State> {
  if (localStorage.getItem(key)) return load()
  return locked(async () => {
    const existed = localStorage.getItem(key)
    const data = await load()
    if (!existed) save(data)
    return data
  })
}
const sessionUser = ({ id, name, email, role, workshopId }: Account): User => ({ id, name, email, role, workshopId })
function account(data: State, userId: string) {
  return data.users.find(user => user.id === userId &&
    (user.role === 'admin' || data.workshops.some(workshop => workshop.id === user.workshopId && workshop.active)))
}
const authorized = (data: State, userId: string) => account(data, userId) ?? fail('Your session is unavailable. Sign in again.')
function admin(data: State, userId: string) {
  const user = authorized(data, userId)
  if (user.role !== 'admin') fail('You do not have access to this page.')
  return user
}
function getFile(data: State, user: User, fileId: string) {
  if (user.role === 'admin' && data.settings.logo?.id === fileId) return data.settings.logo
  return data.orders.flatMap(order => order.jobs)
    .filter(job => user.role === 'admin' || job.workshopId === user.workshopId)
    .flatMap(job => user.role === 'admin' ? job.files : job.files.filter(file => !file.removedAt))
    .find(file => file.id === fileId)
}
export const mockRepository: Repository = {
  subscribe(callback) { listeners.add(callback); return () => { listeners.delete(callback) } },
  async getUser(userId) { const user = account(await read(), userId); return user ? sessionUser(user) : null },
  async signIn(email, password) {
    const normalized = email.trim().toLowerCase()
    const attempt = loginAttempts.get(normalized)
    if (attempt && attempt.lockedUntil > Date.now()) {
      const waitSec = Math.ceil((attempt.lockedUntil - Date.now()) / 1000)
      fail(`Too many failed sign-in attempts. Wait ${waitSec}s and try again.`)
    }
    const data = await read()
    const hashed = await hashPassword(password)
    const user = data.users.find(
      user => user.email === normalized && (user.password === hashed || user.password === password),
    )
    if (user && account(data, user.id)) {
      loginAttempts.delete(normalized)
      return sessionUser(user)
    }
    const nextCount = (attempt?.count ?? 0) + 1
    loginAttempts.set(normalized, {
      count: nextCount,
      lockedUntil: nextCount >= 5 ? Date.now() + 60000 : 0,
    })
    return fail('The email or password is incorrect, or the account is inactive.')
  },
  async demoAccounts() {
    const data = await read()
    return data.users.filter(user => user.demo && account(data, user.id)).map(sessionUser)
  },
  async demoSignIn(userId) {
    const user = authorized(await read(), userId)
    return user.demo ? sessionUser(user) : fail('Use the workshop credentials to sign in.')
  },
  async getAdmin(userId) {
    const data = await read()
    admin(data, userId)
    const { orders, payments, customers, workshops, history, notices, settings } = data
    return { orders, payments, customers, workshops, history, notices: notices.filter(n => n.recipient === 'admin'), settings }
  },
  async getWorkshop(userId) {
    const data = await read()
    const user = authorized(data, userId)
    const workshop = data.workshops.find(item => item.id === user.workshopId) ?? fail('Workshop unavailable.')
    const { name, contact, mobile, email, address } = workshop
    const jobs: WorkshopJob[] = data.orders.flatMap(order => order.jobs.filter(job => job.workshopId === workshop.id).map(job => ({
      id: job.id, number: job.number, product: job.product, status: job.status, width: job.width, height: job.height, unit: job.unit,
      quantity: job.quantity, material: job.material, pricing: job.pricing, billingUnit: job.billingUnit, workshopRate: job.workshopRate ?? 0, instructions: job.instructions, files: job.files.filter(file => !file.removedAt),
      startedAt: job.startedAt, readyAt: job.readyAt, orderNumber: order.number, createdAt: order.createdAt, dueDate: job.dueDate || order.dueDate,
    })))
    return { workshop: { name, contact, mobile, email, address }, jobs }
  },
  async getNotices(userId) {
    const data = await read()
    const user = authorized(data, userId)
    const recipient = user.workshopId ?? 'admin'
    const due = data.orders.flatMap(order => {
      if (!isOverdue(order.dueDate, orderStatus(order))) return []
      if (user.role === 'admin') return [{ id: 'due:' + order.id + ':' + order.dueDate, href: '/admin/orders/' + order.id, message: order.number + ' is overdue.' }]
      return activeJobs(order).filter(job => job.workshopId === recipient && ['ASSIGNED', 'WORKING'].includes(job.status))
        .map(job => ({ id: 'due:' + job.id + ':' + order.dueDate, href: '/workshop/jobs/' + job.id, message: job.number + ' is overdue.' }))
    }).map(item => ({ ...item, recipient, at: new Date().toISOString(), readAt: data.notices.find(n => n.id === item.id && n.recipient === recipient)?.readAt }))
    const currentJobs = new Set(data.orders.flatMap(order => order.jobs.filter(job => job.workshopId === recipient).map(job => job.id)))
    const notices = data.notices.filter(n => n.recipient === recipient && n.message).map(notice => {
      const prefix = '/workshop/jobs/'
      return notice.href.startsWith(prefix) && !currentJobs.has(notice.href.slice(prefix.length)) ? { ...notice, href: '/workshop/jobs' } : notice
    })
    return [...notices, ...due].sort((a,b) => b.at.localeCompare(a.at))
  },
  async track(value) {
    if (!/^[0-9a-f]{48}$/.test(value)) return null
    const data = await read()
    const tokenHash = await hash(value)
    const order = data.orders.find(item => item.tokenHash === tokenHash)
    if (!order) return null
    const { number, createdAt, dueDate, pickedUpAt } = order
    const { name, phone, email, address } = data.settings
    const status = orderStatus(order)
    const milestones: Partial<Record<typeof status, string>> = { PENDING: createdAt }
    for (const item of data.history.filter(item => item.orderId === order.id && !item.jobId).sort((a,b) => a.at.localeCompare(b.at))) {
      if (item.to) milestones[item.to] = item.at
    }
    if (!milestones.READY && readyCount(activeJobs(order)) === activeJobs(order).length) {
      milestones.READY = activeJobs(order).map(job => job.readyAt).filter(Boolean).sort().at(-1)
    }
    return { number, createdAt, dueDate, pickedUpAt, status, milestones, shop: { name, phone, email, address },
      items: order.jobs.map(({ product, quantity, status }) => ({ product, quantity, status })) }
  },
  async publicLogo(value) {
    if (!/^[0-9a-f]{48}$/.test(value)) return null
    const data = await read()
    const tokenHash = await hash(value)
    if (!data.settings.logo || !data.orders.some(order => order.tokenHash === tokenHash)) return null
    return readArtwork(data.settings.logo)
  },
  async saveFile(userId, file) {
    return locked(async () => { admin(await readInitialized(), userId); return stage(userId, file) })
  },
  async discardFile(userId, fileId) {
    return locked(async () => {
      const data = await readInitialized()
      const user = admin(data, userId)
      if (!getFile(data, user, fileId) && (await stored(fileId))?.owner === user.id) await remove(fileId)
    })
  },
  async openFile(userId, fileId) {
    const data = await read()
    const user = authorized(data, userId)
    const file: Artwork | undefined = getFile(data, user, fileId)
    if (file) return readArtwork(file)
    const staged = user.role === 'admin' ? await stored(fileId) : undefined
    return staged?.owner === userId ? staged.blob : fail('This artwork is unavailable.')
  },
  async execute(userId, command: Command) {
    return locked(async () => {
      const data = await readInitialized()
      const user = authorized(data, userId)
      if (command.type === 'reset') {
        admin(data, userId)
        const replacement = await seed()
        await clearFiles()
        save(replacement)
        return replacement.users[0].id
      }
      const checkFile = async (file: Artwork) => {
        const entry = await stored(file.id)
        if (entry?.owner !== userId || entry.blob.size !== file.size || entry.blob.type !== file.type) fail('Upload the artwork again before saving.')
      }
      const result = await applyCommand(data, user, command, { checkFile, newId: id })
      save(data)
      return result
    })
  },
}
async function readInitialized() {
  const existed = localStorage.getItem(key)
  const data = await load()
  if (!existed) save(data)
  return data
}


