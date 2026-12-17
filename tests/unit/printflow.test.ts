import { describe, expect, it } from 'vitest'
import { applyCommand } from '../../src/data/mock/commands'
import { seed } from '../../src/data/mock/seed'
import { balance, customerSchema, hash, id, jobAmount, normalizePhone, orderStatus, token } from '../../src/domain/rules'
import type { JobDraft, OrderDraft, Status } from '../../src/domain/models'
import { csvCell } from '../../src/utils/csv'

const job: JobDraft = { product: 'Flex', width: 120, height: 60, unit: 'in', quantity: 2, material: '', pricing: 'area', billingUnit: 'ft', rate: 12, workshopRate: 7, instructions: '', workshopId: '' }
const dependencies = { checkFile: async () => {}, newId: id }

describe('validation and calculations', () => {
  it('validates local mobile numbers and normalizes pasted country prefixes', () => {
    expect(normalizePhone('+91 98765-43210')).toBe('9876543210')
    expect(customerSchema.safeParse({ name:'Test', mobile:'98765432101', company:'', address:'' }).success).toBe(false)
    expect(customerSchema.safeParse({ name:'Test', mobile:'9876543210', company:'', address:'' }).success).toBe(true)
  })
  it('converts billing units, preserves fixed pricing and rounds at the job boundary', () => {
    expect(jobAmount(job)).toBe(120000)
    expect(jobAmount({ ...job, pricing:'quantity', rate: 15.55 })).toBe(3110)
    expect(jobAmount({ ...job, pricing:'fixed', rate: 123.45 })).toBe(12345)
    expect(jobAmount({ ...job, width: 6, height: 12, quantity: 1, rate: .01 })).toBe(1)
    expect(csvCell('  =SUM(A1)')).toBe('"\'  =SUM(A1)"')
  })
  it.each<[Status[], Status]>([
    [['CANCELLED','CANCELLED'], 'CANCELLED'], [['READY','CANCELLED'], 'READY'], [['READY','PENDING'], 'WORKING'],
    [['WORKING','ASSIGNED'], 'WORKING'], [['ASSIGNED','PENDING'], 'ASSIGNED'], [['PENDING','PENDING'],'PENDING'],
  ])('derives order status from %j', (inputs, expected) => {
    const jobs = inputs.map(status => ({ ...job, id: id(), number: '', files: [], status }))
    expect(orderStatus({ jobs })).toBe(expected)
    if (expected === 'READY') expect(orderStatus({ jobs, pickedUpAt: new Date().toISOString() })).toBe('PICKED_UP')
  })
  it('generates independent 192-bit tokens and SHA-256 lookups', async () => {
    const first = token(), next = token()
    expect(first).toMatch(/^[0-9a-f]{48}$/)
    expect(next).not.toBe(first)
    expect(await hash(first)).toHaveLength(64)
  })
})

describe('production and ledger commands', () => {
  async function fixture() {
    const state = await seed()
    const admin = state.users[0]
    const workshop = state.workshops[0]
    const operator = state.users[1]
    const other = state.users[2]
    const data: OrderDraft = { customerId: state.customers[0].id, dueDate: '', jobs: [{ ...job, workshopId: workshop.id }], advance: 0, method: 'Cash', reference: '' }
    const draft = { type:'saveOrder' as const, key: 'create', data }
    const orderId = await applyCommand(state, admin, draft, dependencies)
    const order = state.orders.find(order => order.id === orderId)!
    return { state, admin, operator, other, order, draft }
  }
  it('handles retries, stale edits, incorrect transition sequences and out-of-scope workshops', async () => {
    const { state, admin, operator, other, order, draft } = await fixture()
    const jobId = order.jobs[0].id
    const run = (user: typeof admin, command: Parameters<typeof applyCommand>[2]) => applyCommand(state, user, command, dependencies)
    await expect(run(admin,draft)).resolves.toBe(order.id)
    expect(state.orders).toHaveLength(41)
    await expect(run(admin, { ...draft, key:'edit', id:order.id, version: 0 })).rejects.toThrow('changed')
    await expect(run(admin, { type:'pickup', orderId:order.id })).rejects.toThrow('ready')
    await expect(run(operator, { type:'job', jobId, action:'ready' })).rejects.toThrow('unavailable')
    await expect(run(other, { type:'job', jobId, action:'start' })).rejects.toThrow('unavailable')
    await run(operator, { type:'job', jobId, action:'start' })
    await run(operator, { type:'job', jobId, action:'ready' })
    await run(admin, { type:'pickup', orderId:order.id })
    expect(orderStatus(order)).toBe('PICKED_UP')
    expect(balance(order,state.payments).status).toBe('UNPAID')
  })
  it('keeps payments independent and records a full reversal with audit history', async () => {
    const { state, admin, order } = await fixture()
    const run = (command: Parameters<typeof applyCommand>[2]) => applyCommand(state, admin, command, dependencies)
    const installment = { type:'payment' as const, orderId:order.id, key:'part', amount:200, method:'UPI' as const, reference:'' }
    const entry = await run(installment)
    await expect(run(installment)).resolves.toBe(entry)
    await expect(run({ ...installment, key:'over', amount:1000.01 })).rejects.toThrow('outstanding')
    expect(balance(order,state.payments).status).toBe('PARTIALLY_PAID')
    await expect(run({ type:'cancel', orderId:order.id, reason:'Customer request' })).rejects.toThrow('Reverse')
    await run({ type:'reverse', paymentId:entry!, reason:'Refunded' })
    await expect(run({ type:'reverse', paymentId:entry!, reason:'Retry' })).rejects.toThrow('already')
    expect(balance(order,state.payments).received).toBe(0)
    expect(state.history.some(event => event.orderId === order.id && event.action === 'Payment reversed')).toBe(true)
    await run({ type:'cancel', orderId:order.id, reason:'Customer request' })
    expect(orderStatus(order)).toBe('CANCELLED')
  })
  it('reassigns started jobs with a required reset and removes the previous operator’s access', async () => {
    const { state, admin, operator, other, order } = await fixture()
    const jobId = order.jobs[0].id
    await applyCommand(state, operator, { type:'job', jobId, action:'start' }, dependencies)
    const assignment = { type:'assign' as const, jobId, workshopId:other.workshopId!, reason:'Capacity', restart:false }
    await expect(applyCommand(state, admin, assignment, dependencies)).rejects.toThrow('reset')
    await applyCommand(state, admin, { ...assignment, restart:true }, dependencies)
    expect(order.jobs[0].startedAt).toBeUndefined()
    expect(order.jobs[0].status).toBe('ASSIGNED')
    await expect(applyCommand(state, operator, { type:'job', jobId, action:'start' }, dependencies)).rejects.toThrow('unavailable')
  })
})

