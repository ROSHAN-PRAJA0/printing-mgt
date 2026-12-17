import { methods, statuses, type AdminData, type Customer, type Order, type Status, type WorkshopJob } from '../domain/models'
import { activeJobs, balance, dateKey, isOverdue, jobAmount, orderStatus } from '../domain/rules'

export interface EnrichedOrderRow {
  order: Order
  customer: Customer | undefined
  total: number
  received: number
  outstanding: number
  status: string
  production: Status
}

export interface OrderFilterCriteria {
  search?: string
  production?: string
  payment?: string
  workshop?: string
  product?: string
  from?: string
  to?: string
  due?: string
  dueFrom?: string
  dueTo?: string
  sort?: string
}

export type CustomerStatusFilter = 'ALL' | 'PICKUP' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'NO_ORDERS'

/** Enriches a list of orders with customer metadata, payment balance, and derived production status. */
export function buildOrderRows(data: AdminData, orders = data.orders): EnrichedOrderRow[] {
  const customers = new Map(data.customers.map((customer) => [customer.id, customer]))
  return orders.map((order) => ({
    order,
    customer: customers.get(order.customerId),
    ...balance(order, data.payments),
    production: orderStatus(order),
  }))
}

/** Filters and sorts orders according to admin search, workshop, status, and date criteria. */
export function filterAndSortOrders(data: AdminData, criteria: OrderFilterCriteria): EnrichedOrderRow[] {
  const search = (criteria.search ?? '').trim().toLowerCase()

  const rows = buildOrderRows(data).filter(({ order, customer, production, status }) => {
    const searchable = [
      order.number,
      customer?.name,
      customer?.company,
      customer?.mobile,
      ...order.jobs.map((job) => job.number),
    ]
    if (search && !searchable.some((value) => value?.toLowerCase().includes(search))) return false

    const jobs = activeJobs(order)
    const created = dateKey(new Date(order.createdAt))

    return (
      (!criteria.production || criteria.production === production) &&
      (!criteria.payment || criteria.payment === status) &&
      (!criteria.workshop || jobs.some((job) => job.workshopId === criteria.workshop)) &&
      (!criteria.product || jobs.some((job) => job.product === criteria.product)) &&
      (!criteria.from || created >= criteria.from) &&
      (!criteria.to || created <= criteria.to) &&
      (!criteria.due || order.dueDate === criteria.due) &&
      (!criteria.dueFrom || Boolean(order.dueDate && order.dueDate >= criteria.dueFrom)) &&
      (!criteria.dueTo || Boolean(order.dueDate && order.dueDate <= criteria.dueTo))
    )
  })

  rows.sort((a, b) => {
    if (criteria.sort === 'due') {
      return (
        (a.order.dueDate || '9999').localeCompare(b.order.dueDate || '9999') ||
        b.order.number.localeCompare(a.order.number)
      )
    }
    if (criteria.sort === 'value') {
      return b.total - a.total || b.order.number.localeCompare(a.order.number)
    }
    return (
      (criteria.sort === 'oldest'
        ? a.order.createdAt.localeCompare(b.order.createdAt)
        : b.order.createdAt.localeCompare(a.order.createdAt)) || b.order.number.localeCompare(a.order.number)
    )
  })

  return rows
}

/** Computes dashboard KPIs, production stage counts, and active workshop workloads. */
export function computeDashboardSummary(data: AdminData, range: '7' | '30' | 'all') {
  const start = range === 'all' ? '' : dateKey(new Date(Date.now() - (Number(range) - 1) * 86400000))
  const orders = data.orders
    .filter((order) => dateKey(new Date(order.createdAt)) >= start)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  const rows = buildOrderRows(data, orders)
  const outstanding = buildOrderRows(data).reduce((sum, row) => sum + row.outstanding, 0)
  const stages = statuses.map((status) => ({
    status,
    count: rows.filter((row) => row.production === status).length,
  }))
  const ready = stages.find((stage) => stage.status === 'READY')?.count ?? 0
  const working = stages.find((stage) => stage.status === 'WORKING')?.count ?? 0

  const jobs = data.orders.flatMap((order) => activeJobs(order))
  const workloads = data.workshops
    .filter((workshop) => workshop.active)
    .map((workshop) => ({
      workshop,
      assigned: jobs.filter((job) => job.workshopId === workshop.id && job.status === 'ASSIGNED').length,
      working: jobs.filter((job) => job.workshopId === workshop.id && job.status === 'WORKING').length,
      ready: jobs.filter((job) => job.workshopId === workshop.id && job.status === 'READY').length,
    }))
    .sort((a, b) => b.working + b.assigned - (a.working + a.assigned) || a.workshop.name.localeCompare(b.workshop.name))

  return { start, orders, outstanding, stages, ready, working, workloads }
}

/** Filters and prioritizes customers by search term and order lifecycle status. */
export function filterCustomers(data: AdminData, search: string, statusFilter: CustomerStatusFilter): Customer[] {
  const term = search.trim().toLowerCase()
  const ordersByCustomer = new Map<string, Order[]>()
  for (const order of data.orders) {
    const list = ordersByCustomer.get(order.customerId) ?? []
    list.push(order)
    ordersByCustomer.set(order.customerId, list)
  }

  const priority = (customerId: string) => {
    const orderStatuses = (ordersByCustomer.get(customerId) ?? []).map(orderStatus)
    if (orderStatuses.includes('READY')) return 0
    if (orderStatuses.some((s) => ['WORKING', 'ASSIGNED', 'PENDING'].includes(s))) return 1
    if (orderStatuses.includes('PICKED_UP')) return 2
    if (orderStatuses.includes('CANCELLED')) return 3
    return 4
  }

  const matchesFilter = (customerId: string) => {
    const orderStatuses = (ordersByCustomer.get(customerId) ?? []).map(orderStatus)
    if (statusFilter === 'PICKUP') return orderStatuses.includes('READY')
    if (statusFilter === 'IN_PROGRESS') return orderStatuses.some((s) => ['PENDING', 'ASSIGNED', 'WORKING'].includes(s))
    if (statusFilter === 'COMPLETED') return orderStatuses.includes('PICKED_UP')
    if (statusFilter === 'CANCELLED') return orderStatuses.includes('CANCELLED')
    if (statusFilter === 'NO_ORDERS') return orderStatuses.length === 0
    return true
  }

  return data.customers
    .filter(
      (customer) =>
        [customer.name, customer.mobile, customer.company].some((val) => val.toLowerCase().includes(term)) &&
        matchesFilter(customer.id),
    )
    .sort((a, b) => priority(a.id) - priority(b.id) || a.name.localeCompare(b.name))
}

/** Returns true if a workshop job is in a terminal state (picked up or cancelled). */
export const isWorkshopJobCompleted = (job: Pick<WorkshopJob, 'status'>) =>
  job.status === 'PICKED_UP' || job.status === 'CANCELLED'

/** Computes the workshop-facing payout amount in paise for a job. */
export const workshopJobCost = (job: WorkshopJob) =>
  jobAmount({ ...job, rate: job.workshopRate ?? 0, workshopId: '' })

/** Formats the workshop-facing rate label for display. */
export const workshopRateLabel = (job: WorkshopJob) =>
  job.pricing === 'area'
    ? `₹${(job.workshopRate ?? 0).toFixed(2)} / sq. ${job.billingUnit}`
    : job.pricing === 'quantity'
      ? `₹${(job.workshopRate ?? 0).toFixed(2)} / piece`
      : `₹${(job.workshopRate ?? 0).toFixed(2)} / job`

/** Computes the total workshop payout cost in paise across all active jobs in an order. */
export const orderWorkshopCost = (order: Pick<Order, 'jobs'>): number =>
  activeJobs(order).reduce((sum, job) => sum + jobAmount({ ...job, rate: job.workshopRate ?? 0 }), 0)

/** Groups a workshop's jobs into Working (top priority), Assigned, Ready, and Completed buckets. */
export function groupWorkshopJobs(jobs: WorkshopJob[]) {
  const byUrgency = (a: WorkshopJob, b: WorkshopJob) =>
    (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || b.createdAt.localeCompare(a.createdAt)
  const sorted = [...jobs].sort(byUrgency)
  return {
    working: sorted.filter((job) => job.status === 'WORKING'),
    assigned: sorted.filter((job) => job.status === 'ASSIGNED'),
    ready: sorted.filter((job) => job.status === 'READY'),
    completed: sorted.filter((job) => job.status === 'PICKED_UP' || job.status === 'CANCELLED'),
  }
}

/** Filters and urgency-sorts workshop jobs for active or completed queues. */
export function filterWorkshopJobs(
  jobs: WorkshopJob[],
  criteria: { completed: boolean; search: string; status: string; product: string },
): WorkshopJob[] {
  const term = criteria.search.toLowerCase().trim()
  return jobs
    .filter(
      (job) =>
        isWorkshopJobCompleted(job) === criteria.completed &&
        (!criteria.status || job.status === criteria.status) &&
        (!criteria.product || criteria.product === job.product) &&
        [job.number, job.product, job.material].some((value) => value.toLowerCase().includes(term)),
    )
    .sort(
      (a, b) =>
        (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || a.createdAt.localeCompare(b.createdAt),
    )
}

export interface WorkshopWorkload {
  assigned: number
  working: number
  ready: number
  completed: number
  overdue: number
  activeTotal: number
}

/** Computes live job counts (assigned, working, ready, completed, overdue) keyed by workshopId. */
export function computeWorkshopWorkloads(data: AdminData): Map<string, WorkshopWorkload> {
  const map = new Map<string, WorkshopWorkload>()
  for (const workshop of data.workshops) {
    map.set(workshop.id, { assigned: 0, working: 0, ready: 0, completed: 0, overdue: 0, activeTotal: 0 })
  }
  for (const order of data.orders) {
    for (const job of order.jobs) {
      if (!job.workshopId) continue
      const entry = map.get(job.workshopId)
      if (!entry) continue
      if (job.status === 'ASSIGNED') entry.assigned += 1
      else if (job.status === 'WORKING') entry.working += 1
      else if (job.status === 'READY') entry.ready += 1
      else if (job.status === 'PICKED_UP') entry.completed += 1
      if (['ASSIGNED', 'WORKING', 'READY'].includes(job.status) && isOverdue(order.dueDate, job.status)) {
        entry.overdue += 1
      }
      entry.activeTotal = entry.assigned + entry.working
    }
  }
  return map
}

/** Formats a concise workload summary string for workshop dropdowns and badges (Assigned + Working only). */
export function formatWorkshopWorkload(load: WorkshopWorkload | undefined): string {
  if (!load || load.activeTotal === 0) return 'Free (0 active)'
  const parts: string[] = []
  if (load.assigned) parts.push(`${load.assigned} assigned`)
  if (load.working) parts.push(`${load.working} working`)
  return `${load.activeTotal} active (${parts.join(', ')})`
}

/** Aggregates production, workshop performance, customer outstanding, and collection reports. */
export function buildReportData(data: AdminData, from: string, to: string) {
  const invalidRange = Boolean(from && to && from > to)
  const includes = (value: string) => !invalidRange && (!from || value >= from) && (!to || value <= to)
  const dated = invalidRange
    ? []
    : buildOrderRows(data).filter((row) => includes(dateKey(new Date(row.order.createdAt))))
  const payments = invalidRange
    ? []
    : data.payments.filter((entry) => includes(dateKey(new Date(entry.at))))
  const jobs = dated.flatMap((row) => activeJobs(row.order))

  const performance = data.workshops
    .map((workshop) => {
      const current = jobs.filter((job) => job.workshopId === workshop.id)
      const completed = current.filter((job) => job.status === 'READY' || job.status === 'PICKED_UP')
      const durations = completed.flatMap((job) =>
        job.startedAt && job.readyAt ? [(Date.parse(job.readyAt) - Date.parse(job.startedAt)) / 60000] : [],
      )
      const workshopCost = current.reduce(
        (sum, job) => sum + jobAmount({ ...job, rate: job.workshopRate ?? 0 }),
        0,
      )
      return {
        workshop,
        assigned: current.length,
        completed: completed.length,
        workshopCost,
        average: durations.length
          ? Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length)
          : null,
      }
    })
    .sort((a, b) => a.workshop.name.localeCompare(b.workshop.name))

  const outstanding = data.customers
    .map((customer) => ({
      customer,
      total: dated
        .filter((row) => row.order.customerId === customer.id)
        .reduce((sum, row) => sum + row.outstanding, 0),
    }))
    .filter((row) => row.total > 0)
    .sort((a, b) => b.total - a.total)

  const collections = methods.map((method) => ({
    method,
    total: payments.filter((entry) => entry.method === method).reduce((sum, entry) => sum + entry.amount, 0),
  }))

  const daily = [...new Set(dated.map((row) => dateKey(new Date(row.order.createdAt))))]
    .sort()
    .reverse()
    .map((day) => {
      const entries = dated.filter((row) => dateKey(new Date(row.order.createdAt)) === day)
      return { day, count: entries.length, total: entries.reduce((sum, row) => sum + row.total, 0) }
    })

  const pickup = invalidRange
    ? []
    : buildOrderRows(data)
        .filter((row) => row.order.pickedUpAt && includes(dateKey(new Date(row.order.pickedUpAt))))
        .sort((a, b) => b.order.pickedUpAt!.localeCompare(a.order.pickedUpAt!))

  const overdue = invalidRange
    ? []
    : buildOrderRows(data)
        .filter((row) => isOverdue(row.order.dueDate, row.production) && includes(row.order.dueDate))
        .sort((a, b) => a.order.dueDate.localeCompare(b.order.dueDate))

  const clientTotal = dated.reduce((sum, row) => sum + row.total, 0)
  const workshopCost = dated.reduce((sum, row) => sum + orderWorkshopCost(row.order), 0)
  const summary = {
    orderCount: dated.length,
    clientTotal,
    workshopCost,
    margin: clientTotal - workshopCost,
    netCollections: collections.reduce((sum, row) => sum + row.total, 0),
  }

  return { dated, performance, outstanding, collections, daily, pickup, overdue, summary }
}
