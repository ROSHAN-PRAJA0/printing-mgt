import { describe, expect, it } from 'vitest'
import { seed } from '../../src/data/mock/seed'
import type { AdminData } from '../../src/domain/models'
import {
  buildReportData,
  computeDashboardSummary,
  computeWorkshopWorkloads,
  filterAndSortOrders,
  filterCustomers,
  filterWorkshopJobs,
  groupWorkshopJobs,
  orderWorkshopCost,
  workshopJobCost,
} from '../../src/services/selectors'

async function loadAdminData(): Promise<AdminData> {
  const state = await seed()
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

describe('business selectors (separated from UI)', () => {
  it('filters and sorts orders by workshop, production status, and value', async () => {
    const data = await loadAdminData()
    const targetWorkshop = data.workshops[0].id

    const filtered = filterAndSortOrders(data, {
      workshop: targetWorkshop,
      sort: 'value',
    })

    expect(filtered.length).toBeGreaterThan(0)
    for (const row of filtered) {
      expect(row.order.jobs.some((j) => j.status !== 'CANCELLED' && j.workshopId === targetWorkshop)).toBe(true)
    }
    for (let i = 1; i < filtered.length; i++) {
      expect(filtered[i - 1].total).toBeGreaterThanOrEqual(filtered[i].total)
    }
  })

  it('computes dashboard summary and workshop workloads accurately', async () => {
    const data = await loadAdminData()
    const summary = computeDashboardSummary(data, 'all')

    expect(summary.orders.length).toBe(data.orders.length)
    const stageSum = summary.stages.reduce((sum, s) => sum + s.count, 0)
    expect(stageSum).toBe(data.orders.length)
    expect(summary.workloads.every((w) => w.workshop.active)).toBe(true)
  })

  it('filters customers by order lifecycle stage', async () => {
    const data = await loadAdminData()
    const readyCustomers = filterCustomers(data, '', 'PICKUP')
    for (const c of readyCustomers) {
      const orders = data.orders.filter((o) => o.customerId === c.id)
      expect(orders.length).toBeGreaterThan(0)
    }
  })

  it('filters workshop jobs for active vs completed queues and computes workshop cost', async () => {
    const data = await loadAdminData()
    const workshopId = data.workshops[0].id
    const jobs = data.orders.flatMap((o) =>
      o.jobs
        .filter((j) => j.workshopId === workshopId)
        .map((j) => ({
          ...j,
          orderNumber: o.number,
          createdAt: o.createdAt,
          dueDate: o.dueDate,
        })),
    )

    const active = filterWorkshopJobs(jobs, { completed: false, search: '', status: '', product: '' })
    const completed = filterWorkshopJobs(jobs, { completed: true, search: '', status: '', product: '' })

    expect(active.every((j) => !['PICKED_UP', 'CANCELLED'].includes(j.status))).toBe(true)
    expect(completed.every((j) => ['PICKED_UP', 'CANCELLED'].includes(j.status))).toBe(true)
    if (active[0]) {
      expect(workshopJobCost(active[0])).toBeGreaterThanOrEqual(0)
    }
  })

  it('aggregates report data across workshops, collections, and overdue orders', async () => {
    const data = await loadAdminData()
    const report = buildReportData(data, '', '')

    expect(report.performance.length).toBe(data.workshops.length)
    expect(report.collections.length).toBe(3)
    expect(report.daily.length).toBeGreaterThan(0)
    expect(report.summary.orderCount).toBe(data.orders.length)
    expect(report.summary.clientTotal).toBeGreaterThan(0)
    expect(report.summary.margin).toBe(report.summary.clientTotal - report.summary.workshopCost)

    const invalid = buildReportData(data, '2026-12-31', '2026-01-01')
    expect(invalid.dated).toHaveLength(0)
    expect(invalid.summary.orderCount).toBe(0)
  })

  it('computes orderWorkshopCost across active jobs and groups workshop jobs by stage', async () => {
    const data = await loadAdminData()
    const sampleOrder = data.orders[0]
    expect(orderWorkshopCost(sampleOrder)).toBeGreaterThanOrEqual(0)

    const workshopId = data.workshops[0].id
    const jobs = data.orders.flatMap((o) =>
      o.jobs
        .filter((j) => j.workshopId === workshopId)
        .map((j) => ({
          ...j,
          orderNumber: o.number,
          createdAt: o.createdAt,
          dueDate: o.dueDate,
        })),
    )

    const grouped = groupWorkshopJobs(jobs)
    expect(grouped.working.every((j) => j.status === 'WORKING')).toBe(true)
    expect(grouped.assigned.every((j) => j.status === 'ASSIGNED')).toBe(true)
    expect(grouped.ready.every((j) => j.status === 'READY')).toBe(true)
    expect(grouped.completed.every((j) => j.status === 'PICKED_UP' || j.status === 'CANCELLED')).toBe(true)
  })

  it('computes per-workshop workload counts including assigned, working, ready, and activeTotal', async () => {
    const data = await loadAdminData()
    const workloads = computeWorkshopWorkloads(data)
    expect(workloads.size).toBe(data.workshops.length)
    for (const w of data.workshops) {
      const entry = workloads.get(w.id)!
      expect(entry.activeTotal).toBe(entry.assigned + entry.working)
    }
  })
})
