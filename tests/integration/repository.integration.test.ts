import { describe, expect, it } from 'vitest'
import { applyCommand } from '../../src/data/mock/commands'
import { seed } from '../../src/data/mock/seed'
import type { AdminData, OrderDraft } from '../../src/domain/models'
import { balance, hash, id, orderStatus } from '../../src/domain/rules'
import { computeDashboardSummary, filterAndSortOrders } from '../../src/services/selectors'

const deps = { checkFile: async () => {}, newId: id }

function toAdminData(state: Awaited<ReturnType<typeof seed>>): AdminData {
  return {
    customers: state.customers,
    workshops: state.workshops,
    orders: state.orders,
    payments: state.payments,
    history: state.history,
    notices: state.notices,
    settings: state.settings,
  }
}

describe('PrintFlow multi-workshop order lifecycle integration', () => {
  it('coordinates admin order creation, multi-workshop production, pickup, and payment', async () => {
    const state = await seed()
    const admin = state.users.find((u) => u.role === 'admin')!
    const ws1 = state.workshops[0]
    const ws2 = state.workshops[1]
    const operator1 = state.users.find((u) => u.workshopId === ws1.id)!
    const operator2 = state.users.find((u) => u.workshopId === ws2.id)!

    // 1. Admin creates a new customer
    const customerId = await applyCommand(
      state,
      admin,
      {
        type: 'customer',
        data: { name: 'Aarav Traders', mobile: '9898989898', company: 'Aarav Print Mart', address: 'MG Road' },
      },
      deps,
    )
    expect(customerId).toBeTruthy()

    // 2. Admin creates an order with two jobs routed to two different workshops
    const draft: OrderDraft = {
      customerId: customerId!,
      dueDate: '',
      advance: 500,
      method: 'UPI',
      reference: 'ADV-01',
      jobs: [
        {
          product: state.settings.products[0],
          width: 10,
          height: 5,
          unit: 'ft',
          quantity: 2,
          material: 'Star Flex',
          pricing: 'area',
          billingUnit: 'ft',
          rate: 20,
          workshopRate: 12,
          instructions: 'Eyelets on all corners',
          workshopId: ws1.id,
        },
        {
          product: state.settings.products[1] ?? state.settings.products[0],
          width: 0,
          height: 0,
          unit: 'in',
          quantity: 500,
          material: '350 GSM Matte',
          pricing: 'fixed',
          billingUnit: 'ft',
          rate: 1000,
          workshopRate: 600,
          instructions: 'Both sides lamination',
          workshopId: ws2.id,
        },
      ],
    }

    const orderId = await applyCommand(state, admin, { type: 'saveOrder', key: 'ord-multi-1', data: draft }, deps)
    const order = state.orders.find((o) => o.id === orderId)!
    expect(order.jobs).toHaveLength(2)
    expect(orderStatus(order)).toBe('ASSIGNED')

    // 3. Dashboard & order selectors reflect the new workload
    const summary = computeDashboardSummary(toAdminData(state), 'all')
    expect(summary.workloads.some((w) => w.workshop.id === ws1.id && w.assigned > 0)).toBe(true)
    const ws2Orders = filterAndSortOrders(toAdminData(state), { workshop: ws2.id })
    expect(ws2Orders.some((row) => row.order.id === order.id)).toBe(true)

    // 4. Workshop 1 completes job 1; order moves to WORKING
    const job1 = order.jobs[0]
    const job2 = order.jobs[1]
    await applyCommand(state, operator1, { type: 'job', jobId: job1.id, action: 'start' }, deps)
    expect(orderStatus(order)).toBe('WORKING')
    await applyCommand(state, operator1, { type: 'job', jobId: job1.id, action: 'ready' }, deps)
    expect(orderStatus(order)).toBe('WORKING')

    // 5. Workshop 2 completes job 2; order moves to READY
    await applyCommand(state, operator2, { type: 'job', jobId: job2.id, action: 'start' }, deps)
    await applyCommand(state, operator2, { type: 'job', jobId: job2.id, action: 'ready' }, deps)
    expect(orderStatus(order)).toBe('READY')

    // 6. Admin confirms customer pickup and settles remaining balance
    await applyCommand(state, admin, { type: 'pickup', orderId: order.id }, deps)
    expect(orderStatus(order)).toBe('PICKED_UP')

    const balBefore = balance(order, state.payments)
    expect(balBefore.total).toBe(300000) // ₹2,000 + ₹1,000 = ₹3,000 (300000 paise)
    expect(balBefore.received).toBe(50000)
    expect(balBefore.outstanding).toBe(250000)

    await applyCommand(
      state,
      admin,
      { type: 'payment', orderId: order.id, key: 'final-pay', amount: 2500, method: 'Bank', reference: 'NEFT-99' },
      deps,
    )
    expect(balance(order, state.payments).status).toBe('PAID')
  })

  it('stores custom workshop passwords hashed and rejects weak passwords', async () => {
    const state = await seed()
    const admin = state.users.find((u) => u.role === 'admin')!

    await expect(
      applyCommand(
        state,
        admin,
        {
          type: 'workshop',
          data: {
            name: 'Weak Pass Print',
            contact: 'Sam',
            mobile: '9111222333',
            email: 'weak@printflow.test',
            address: '',
            active: true,
          },
          password: 'short',
        },
        deps,
      ),
    ).rejects.toThrow(/8 characters/i)

    const wsId = await applyCommand(
      state,
      admin,
      {
        type: 'workshop',
        data: {
          name: 'Secure Print Hub',
          contact: 'Kiran',
          mobile: '9111222444',
          email: 'kiran@printflow.test',
          address: 'Indiranagar',
          active: true,
        },
        password: 'StrongPass123',
      },
      deps,
    )

    const account = state.users.find((u) => u.workshopId === wsId)!
    expect(account.email).toBe('kiran@printflow.test')
    expect(account.password).not.toBe('StrongPass123')
    expect(account.password).toBe('sha256:' + (await hash('StrongPass123')))
  })

  it('unassigns a workshop from a job back to PENDING without cancelling the order', async () => {
    const state = await seed()
    const admin = state.users.find((u) => u.role === 'admin')!
    const ws1 = state.workshops[0]
    const operator1 = state.users.find((u) => u.workshopId === ws1.id)!

    const orderId = await applyCommand(
      state,
      admin,
      {
        type: 'saveOrder',
        key: 'unassign-test',
        data: {
          customerId: state.customers[0].id,
          dueDate: '',
          advance: 0,
          method: 'Cash',
          reference: '',
          jobs: [
            {
              product: state.settings.products[0],
              width: 5,
              height: 4,
              unit: 'ft',
              quantity: 1,
              material: 'Flex',
              pricing: 'area',
              billingUnit: 'ft',
              rate: 25,
              workshopRate: 15,
              instructions: '',
              workshopId: ws1.id,
            },
          ],
        },
      },
      deps,
    )

    const order = state.orders.find((o) => o.id === orderId)!
    const job = order.jobs[0]
    await applyCommand(state, operator1, { type: 'job', jobId: job.id, action: 'start' }, deps)
    expect(orderStatus(order)).toBe('WORKING')

    await applyCommand(
      state,
      admin,
      { type: 'unassign', jobId: job.id, reason: 'Switching to another workshop' },
      deps,
    )

    expect(job.workshopId).toBe('')
    expect(job.status).toBe('PENDING')
    expect(job.startedAt).toBeUndefined()
    expect(orderStatus(order)).toBe('PENDING')
    expect(state.history.some((h) => h.orderId === order.id && h.action === 'Workshop unassigned')).toBe(true)
    await expect(
      applyCommand(state, operator1, { type: 'job', jobId: job.id, action: 'start' }, deps),
    ).rejects.toThrow('unavailable')
  })

  it('stores all seeded and reset passwords hashed (never plaintext)', async () => {
    const state = await seed()
    for (const user of state.users) {
      expect(user.password.startsWith('sha256:')).toBe(true)
    }

    const admin = state.users.find((u) => u.role === 'admin')!
    const ws = state.workshops[0]
    await applyCommand(state, admin, { type: 'resetWorkshopPassword', workshopId: ws.id }, deps)
    const wsUser = state.users.find((u) => u.workshopId === ws.id)!
    expect(wsUser.password.startsWith('sha256:')).toBe(true)
  })

  it('deletes an idle workshop and blocks deleting a workshop with active jobs', async () => {
    const state = await seed()
    const admin = state.users.find((u) => u.role === 'admin')!
    const busyWs = state.workshops[0]

    await expect(
      applyCommand(state, admin, { type: 'deleteWorkshop', workshopId: busyWs.id }, deps),
    ).rejects.toThrow(/active jobs/i)

    const idleId = await applyCommand(
      state,
      admin,
      {
        type: 'workshop',
        data: {
          name: 'Temp Print',
          contact: 'Raj',
          mobile: '9111222555',
          email: 'temp@printflow.test',
          address: '',
          active: true,
        },
        password: 'TempPass123',
      },
      deps,
    )

    await applyCommand(state, admin, { type: 'deleteWorkshop', workshopId: idleId! }, deps)
    expect(state.workshops.some((w) => w.id === idleId)).toBe(false)
    expect(state.users.some((u) => u.workshopId === idleId)).toBe(false)
  })
})
