import { z } from 'zod'
import { methods, units, type Job, type JobDraft, type Order, type Payment, type Status } from './models'
import { fail } from './errors'

export { BusinessError, fail, messageFor } from './errors'
export const id = () => crypto.randomUUID()
export function token() {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), byte => byte.toString(16).padStart(2, '0')).join('')
}
export async function hash(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}
const businessDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })
export const dateKey = (date = new Date()) => {
  const parts = businessDate.formatToParts(date)
  return ['year', 'month', 'day'].map(field => parts.find(part => part.type === field)?.value).join('-')
}
export const money = (paise: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: paise % 100 ? 2 : 0 }).format(paise / 100)
export const displayDate = (value?: string) => value ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value)) : '—'
export const label = (value: string) => value.toLowerCase().split('_').map(word => word[0].toUpperCase() + word.slice(1)).join(' ')
export const normalizePhone = (value: string) => {
  const digits = value.replace(/\D/g, '')
  return (digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits).slice(0, 10)
}
const phone = z.string().regex(/^[0-9]{10}$/, 'Enter a 10-digit mobile number.')
const name = z.string().trim().min(1, 'Required.').max(100)
const address = z.string().trim().max(250)
const email = z.email('Enter a valid email address.').transform(value => value.toLowerCase())
export const customerSchema = z.object({ name, mobile: phone, company: z.string().trim().max(100), address })
export const workshopSchema = z.object({ name, contact: name, mobile: phone, email, address, active: z.boolean() })
export const workshopPasswordSchema = z
  .string()
  .min(8, 'Use at least 8 characters.')
  .max(100)
  .regex(/[A-Za-z]/, 'Include at least one letter.')
  .regex(/[0-9]/, 'Include at least one number.')
export const hashPassword = async (password: string) => 'sha256:' + (await hash(password))
export const profileSchema = z.object({ name, password: z.union([z.literal(''), z.string().min(8, 'Use at least 8 characters.').max(100)]) })
export const settingsSchema = z.object({ name, phone, email, address, products: z.array(name).min(1) })
const decimalMoney = z.number({ error: 'Enter an amount.' }).min(0, 'Enter a non-negative amount.').max(999999999999.99)
const isMoney = (value: number) => /^\d+(\.\d{1,2})?$/.test(String(value))
const rate = decimalMoney.max(1e8).refine(isMoney, 'Use up to 2 decimal places.')
const dimension = z.number().min(0, 'Enter zero or a positive dimension.').max(1e5).refine(value => /^\d+(\.\d{1,4})?$/.test(String(value)), 'Use up to 4 decimal places.')
export const jobSchema = z.object({
  id: z.string().optional(), product: name, width: dimension, height: dimension, unit: z.enum(units),
  quantity: z.number({ error: 'Enter a quantity.' }).int('Use a whole number.').min(1, 'Enter at least 1.').max(10000), material: z.string().trim().max(100),
  pricing: z.enum(['area', 'quantity', 'fixed']), billingUnit: z.enum(units), rate, workshopRate: rate, instructions: z.string().trim().max(500), workshopId: z.string(),
  dueDate: z.union([z.literal(''), z.iso.date()]).optional(),
}).superRefine((job, context) => {
  for (const field of ['width', 'height'] as const) {
    if ((job.pricing === 'area' || job.width > 0 || job.height > 0) && !job[field]) {
      context.addIssue({ code: 'custom', path: [field], message: 'Enter a positive dimension.' })
    }
  }
})
export const orderSchema = z.object({
  customerId: z.string().min(1, 'Select a customer.'), dueDate: z.union([z.literal(''), z.iso.date()]),
  jobs: z.array(jobSchema).min(1, 'Add at least one job.'), advance: decimalMoney.refine(isMoney, 'Use up to 2 decimal places.'), method: z.enum(methods), reference: z.string().trim().max(100),
})
export const paymentSchema = z.object({ amount: decimalMoney.refine(isMoney, 'Use up to 2 decimal places.').refine(value => value > 0, 'Enter an amount greater than zero.'), method: z.enum(methods), reference: z.string().trim().max(100) })

// Convert through integer micrometres and round only at the final paise boundary.
const metres = { ft: 304800n, in: 25400n, cm: 10000n, m: 1000000n }
export const toPaise = (value: number) => Math.round(value * 100)
export function jobAmount(job: JobDraft) {
  const ratePaise = toPaise(job.rate)
  if (job.pricing === 'fixed') return ratePaise
  if (job.pricing === 'quantity') return ratePaise * job.quantity
  const numerator = BigInt(Math.round(job.width * 10000)) * BigInt(Math.round(job.height * 10000)) *
    metres[job.unit] ** 2n * BigInt(job.quantity) * BigInt(ratePaise)
  const denominator = metres[job.billingUnit] ** 2n * 100000000n
  return Number((numerator + denominator / 2n) / denominator)
}
export const activeJobs = <T extends Pick<Job, 'status'>>(order: { jobs: T[] }) =>
  order.jobs.filter(job => job.status !== 'CANCELLED')
export function orderStatus(order: { jobs: Pick<Job, 'status'>[]; pickedUpAt?: string }): Status {
  const jobs = activeJobs(order)
  if (jobs.length === 0) return 'CANCELLED'
  if (order.pickedUpAt) return 'PICKED_UP'
  if (jobs.every(job => job.status === 'READY')) return 'READY'
  if (jobs.some(job => job.status === 'WORKING' || job.status === 'READY')) return 'WORKING'
  return jobs.some(job => job.status === 'ASSIGNED') ? 'ASSIGNED' : 'PENDING'
}
export const orderTotal = (order: Pick<Order, 'jobs'>) => {
  const total = activeJobs(order).reduce((sum, job) => sum + jobAmount(job), 0)
  if (!Number.isSafeInteger(total) || total > 99999999999999) fail('The order total exceeds the supported limit.')
  return total
}
export function balance(order: Order, ledger: Payment[]) {
  const total = orderTotal(order)
  const received = ledger.filter(entry => entry.orderId === order.id).reduce((sum, entry) => sum + entry.amount, 0)
  return { total, received, outstanding: total - received, status: total === received && orderStatus(order) !== 'CANCELLED' ? 'PAID' : received > 0 ? 'PARTIALLY_PAID' : 'UNPAID' }
}
export const readyCount = (jobs: Pick<Job, 'status'>[]) => jobs.filter(job => job.status === 'READY' || job.status === 'PICKED_UP').length
export const isOverdue = (dueDate: string, status: Status) => Boolean(dueDate && dueDate < dateKey() && status !== 'PICKED_UP' && status !== 'CANCELLED')
export function validated<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input)
  if (!result.success) return fail(result.error.issues[0].message)
  return result.data
}

