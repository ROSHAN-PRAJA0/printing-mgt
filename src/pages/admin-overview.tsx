import { useState } from 'react'
import { ArrowUpRight, CalendarDays, ClipboardList, Clock3, Factory, IndianRupee, LayoutGrid, PackageCheck, Plus } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { FilterButtons } from '../components/FilterButtons'
import { Badge, Dialog, Empty, Field, Heading, Loading, Pagination, Panel, QueryError, SearchBox, Stat } from '../components/ui'
import { env } from '../config/env'
import { paymentStatuses, statuses, type AdminData, type Order } from '../domain/models'
import { activeJobs, displayDate, isOverdue, label, money, readyCount } from '../domain/rules'
import { buildOrderRows, computeDashboardSummary, filterAndSortOrders, orderWorkshopCost } from '../services/selectors'
import { useAdmin, useDebounced } from '../state/appStore'

export const orderRows = buildOrderRows

/** Responsive table (desktop) and card list (mobile) for displaying orders. */
export function OrderTable({ data, orders, compact = false }: { data: AdminData; orders: Order[]; compact?: boolean }) {
  if (!orders.length) return <Empty title="No orders found" detail="Try changing your search or filters." />
  const rows = buildOrderRows(data, orders)
  const workshopMap = new Map(data.workshops.map((w) => [w.id, w.name]))
  const orderWorkshops = (order: Order) => {
    const names = [...new Set(activeJobs(order).map((j) => workshopMap.get(j.workshopId)).filter(Boolean))] as string[]
    if (!names.length) return 'Unassigned'
    return names.length === 1 ? names[0] : `${names[0]} +${names.length - 1} more`
  }
  return (
    <>
      <div className="desktop-table">
        <table>
          <thead>
            <tr>
              <th>Order</th>
              <th>Customer</th>
              {!compact && <th>Workshop</th>}
              {!compact && <th>Due date</th>}
              <th>Production</th>
              <th>Payment</th>
              <th className="align-end">Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ order, customer, total, status, production }) => (
              <tr key={order.id}>
                <td>
                  <Link className="order-link" to={'/admin/orders/' + order.id}>
                    {order.number}
                  </Link>
                  <small>{displayDate(order.createdAt)}</small>
                </td>
                <td>
                  <strong>{customer?.company || customer?.name || 'Customer unavailable'}</strong>
                  {customer?.company && <small>{customer.name}</small>}
                </td>
                {!compact && <td>{orderWorkshops(order)}</td>}
                {!compact && (
                  <td>
                    {displayDate(order.dueDate)}
                    {isOverdue(order.dueDate, production) && <small className="overdue">Overdue</small>}
                  </td>
                )}
                <td>
                  <Badge value={production} />
                </td>
                <td>
                  <Badge value={status} />
                </td>
                <td className="align-end strong">
                  {money(total)}
                  {!compact && <small>WS: {money(orderWorkshopCost(order))}</small>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mobile-list">
        {rows.map(({ order, customer, total, status, production }) => (
          <Link className="order-card" to={'/admin/orders/' + order.id} key={order.id}>
            <div>
              <strong className="order-link">{order.number}</strong>
              <small>{customer?.company || customer?.name}</small>
              <small>{orderWorkshops(order)}</small>
            </div>
            <div className="align-end">
              <strong>{money(total)}</strong>
              <small>{displayDate(order.dueDate || order.createdAt)}</small>
            </div>
            <div className="card-badges">
              <Badge value={production} />
              <Badge value={status} />
            </div>
          </Link>
        ))}
      </div>
    </>
  )
}

const rangeOptions = [
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: 'all', label: 'All time' },
] as const

/** Admin overview dashboard with KPIs, production stage breakdown, and workshop workload. */
export function Dashboard() {
  const query = useAdmin()
  const [range, setRange] = useState<'7' | '30' | 'all'>('30')
  if (query.isPending) return <Loading />
  if (query.isError) return <QueryError retry={() => void query.refetch()} />

  const data = query.data
  const { start, orders, outstanding, stages, ready, working, workloads } = computeDashboardSummary(data, range)
  const link = '/admin/orders' + (start ? '?from=' + start : '')
  const scope = (status: string) => link + (start ? '&' : '?') + 'production=' + status

  return (
    <>
      <Heading title="Dashboard" icon={<LayoutGrid size={20} />}>
        <FilterButtons
          label="Dashboard date range"
          value={range}
          options={rangeOptions}
          onChange={setRange}
        />
        <Link className="btn primary" to="/admin/orders/new">
          <Plus size={17} /> New order
        </Link>
      </Heading>
      <div className="stat-grid">
        <Stat
          title="Total orders"
          value={orders.length}
          to={link}
          icon={<ClipboardList size={19} />}
        />
        <Stat
          title="In production"
          value={working}
          to={scope('WORKING')}
          tone="amber"
          icon={<Clock3 size={19} />}
          
        />
        <Stat
          title="Ready for pickup"
          value={ready}
          to={scope('READY')}
          tone="green"
          icon={<PackageCheck size={19} />}
          
        />
        <Stat
          title="Outstanding"
          value={money(outstanding)}
          to="/admin/payments?outstanding=1"
          tone="blue"
          icon={<IndianRupee size={19} />}
          
        />
      </div>
      <div className="dashboard-grid">
        <Panel title="Production overview" className="production-panel">
          <div className="production-body">
            <div className="stack-track" aria-label="Order distribution">
              {stages
                .filter((stage) => stage.count)
                .map((stage) => (
                  <span
                    key={stage.status}
                    className={'bar-' + stage.status.toLowerCase()}
                    style={{ flexGrow: stage.count }}
                  />
                ))}
            </div>
            <div className="stage-grid">
              {stages.map((stage) => (
                <Link to={scope(stage.status)} key={stage.status}>
                  <span className={'legend-dot bar-' + stage.status.toLowerCase()} />
                  <span>{label(stage.status)}</span>
                  <strong>{stage.count}</strong>
                </Link>
              ))}
            </div>
          </div>
        </Panel>
        <Panel
          title="Workshop workload"
          action={
            <Link className="text-link" to="/admin/workshops">
              View all <ArrowUpRight size={14} />
            </Link>
          }
        >
          <div className="workload-list">
            {workloads.length ? (
              workloads.slice(0, 3).map(({ workshop, assigned, working: wsWorking, ready: wsReady }) => (
                <Link to={'/admin/workshops/' + workshop.id} className="workload-row" key={workshop.id}>
                  <span className="tile-icon tone-teal">
                    <Factory size={17} />
                  </span>
                  <span>
                    <strong>{workshop.name}</strong>
                    <small>
                      {assigned} assigned · {wsWorking} working · {wsReady} ready
                    </small>
                  </span>
                  <strong>{assigned + wsWorking + wsReady}</strong>
                </Link>
              ))
            ) : (
              <Empty title="No active workshops" />
            )}
          </div>
        </Panel>
      </div>
      <Panel
        title="Recent orders"
        action={
          <Link className="text-link" to="/admin/orders">
            View all orders <ArrowUpRight size={14} />
          </Link>
        }
      >
        <OrderTable data={data} orders={orders.slice(0, 6)} compact />
      </Panel>
    </>
  )
}

const filterNames = ['production', 'payment', 'workshop', 'product', 'from', 'due', 'sort'] as const
const sortOptions = [
  { value: '', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'due', label: 'Due soonest' },
  { value: 'value', label: 'Highest value' },
]

type FilterTab = 'production' | 'payment' | 'workshop' | 'product' | 'sort'

/** Admin orders list with expandable single-section, horizontally scrollable filter buttons. */
export function Orders() {
  const query = useAdmin()
  const [params, setParams] = useSearchParams()
  const [term, setTerm] = useState(params.get('q') ?? '')
  const search = useDebounced(term)
  const page = Math.max(0, Number(params.get('page')) || 0)
  const [activeTab, setActiveTab] = useState<FilterTab | null>(null)
  const [mobileFilters, setMobileFilters] = useState(false)

  function change(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (key !== 'page') next.delete('page')
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  if (query.isPending) return <Loading />
  if (query.isError) return <QueryError retry={() => void query.refetch()} />

  const data = query.data
  const rows = filterAndSortOrders(data, {
    search,
    production: params.get('production') ?? undefined,
    payment: params.get('payment') ?? undefined,
    workshop: params.get('workshop') ?? undefined,
    product: params.get('product') ?? undefined,
    from: params.get('from') ?? undefined,
    due: params.get('due') ?? undefined,
    sort: params.get('sort') ?? undefined,
  })

  const pageSize = env.pageSize
  const current = Math.min(page, Math.max(0, Math.ceil(rows.length / pageSize) - 1))
  const products = [...new Set([...data.settings.products, ...data.orders.flatMap((order) => order.jobs.map((job) => job.product))])]
  const applied = filterNames.filter((key) => params.has(key)).length

  const toggleTab = (tab: FilterTab) => setActiveTab((prev) => (prev === tab ? null : tab))
  const workshopName = data.workshops.find((w) => w.id === params.get('workshop'))?.name
  const sortLabel = sortOptions.find((s) => s.value === (params.get('sort') ?? ''))?.label

  const filterSection = (tab: FilterTab) => {
    if (tab === 'production') {
      return (
        <FilterButtons
          label="Production status"
          className="filter-scroll"
          value={params.get('production') ?? ''}
          allLabel="All"
          options={statuses.map((s) => ({ value: s, label: label(s) }))}
          onChange={(val) => change('production', val)}
        />
      )
    }
    if (tab === 'payment') {
      return (
        <FilterButtons
          label="Payment status"
          className="filter-scroll"
          value={params.get('payment') ?? ''}
          allLabel="All"
          options={paymentStatuses.map((s) => ({ value: s, label: label(s) }))}
          onChange={(val) => change('payment', val)}
        />
      )
    }
    if (tab === 'workshop') {
      return (
        <FilterButtons
          label="Workshop"
          className="filter-scroll"
          value={params.get('workshop') ?? ''}
          allLabel="All workshops"
          options={data.workshops.map((w) => ({ value: w.id, label: w.name }))}
          onChange={(val) => change('workshop', val)}
        />
      )
    }
    if (tab === 'product') {
      return (
        <FilterButtons
          label="Printing type"
          className="filter-scroll"
          value={params.get('product') ?? ''}
          allLabel="All types"
          options={products.map((item) => ({ value: item, label: item }))}
          onChange={(val) => change('product', val)}
        />
      )
    }
    return (
      <FilterButtons
        label="Sort orders"
        className="filter-scroll"
        value={params.get('sort') ?? ''}
        options={sortOptions}
        onChange={(val) => change('sort', val)}
      />
    )
  }

  const controls = (
    <div className="stack">
      <div className="filter-group-row">
        <span className="filter-group-title">Production</span>
        {filterSection('production')}
      </div>
      <div className="filter-group-row">
        <span className="filter-group-title">Payment</span>
        {filterSection('payment')}
      </div>
      <div className="filter-group-row">
        <span className="filter-group-title">Workshop</span>
        {filterSection('workshop')}
      </div>
      <div className="filter-group-row">
        <span className="filter-group-title">Product</span>
        {filterSection('product')}
      </div>
      <div className="filter-group-row">
        <span className="filter-group-title">Sort</span>
        {filterSection('sort')}
      </div>
    </div>
  )

  const desktopTabs = (
    <div className="filter-tabs">
      <button
        type="button"
        className={'filter-btn' + (activeTab === 'production' || params.has('production') ? ' active' : '')}
        aria-expanded={activeTab === 'production'}
        onClick={() => toggleTab('production')}
      >
        Production{params.get('production') ? ': ' + label(params.get('production')!) : ''}
      </button>
      <button
        type="button"
        className={'filter-btn' + (activeTab === 'payment' || params.has('payment') ? ' active' : '')}
        aria-expanded={activeTab === 'payment'}
        onClick={() => toggleTab('payment')}
      >
        Payment{params.get('payment') ? ': ' + label(params.get('payment')!) : ''}
      </button>
      <button
        type="button"
        className={'filter-btn' + (activeTab === 'workshop' || params.has('workshop') ? ' active' : '')}
        aria-expanded={activeTab === 'workshop'}
        onClick={() => toggleTab('workshop')}
      >
        Workshop{workshopName ? ': ' + workshopName : ''}
      </button>
      <button
        type="button"
        className={'filter-btn' + (activeTab === 'product' || params.has('product') ? ' active' : '')}
        aria-expanded={activeTab === 'product'}
        onClick={() => toggleTab('product')}
      >
        Product{params.get('product') ? ': ' + params.get('product') : ''}
      </button>
      <button
        type="button"
        className={'filter-btn' + (activeTab === 'sort' || params.has('sort') ? ' active' : '')}
        aria-expanded={activeTab === 'sort'}
        onClick={() => toggleTab('sort')}
      >
        Sort{params.get('sort') && sortLabel ? ': ' + sortLabel : ''}
      </button>
    </div>
  )

  const deliveryDate = (
    <label className="date-control" aria-label="Delivery date">
      <CalendarDays size={15} />
      <input
        type="date"
        aria-label="Delivery date"
        value={params.get('due') ?? ''}
        onChange={(event) => change('due', event.target.value)}
      />
    </label>
  )

  const clear = (
    <button className="btn ghost" onClick={() => setParams(term ? { q: term } : {}, { replace: true })}>
      Clear filters
    </button>
  )

  return (
    <>
      <Heading title="Orders" icon={<ClipboardList size={20} />}>
        <Link className="btn primary" to="/admin/orders/new">
          <Plus size={17} /> New order
        </Link>
      </Heading>
      <Panel>
        <div className="filter-bar">
          <SearchBox
            value={term}
            setValue={(value) => {
              setTerm(value)
              change('q', value)
            }}
            placeholder="Search orders, jobs or customers"
          />
          <button className="btn mobile-filter" onClick={() => setMobileFilters(true)} aria-haspopup="dialog">
            Filters{applied ? ' (' + applied + ')' : ''}
          </button>
          <div className="filter-controls">
            {desktopTabs}
            {deliveryDate}
            {applied > 0 && clear}
          </div>
        </div>
        {activeTab && <div className="filter-drawer-row">{filterSection(activeTab)}</div>}
        {mobileFilters && (
          <Dialog title="Order filters" onClose={() => setMobileFilters(false)} className="nav-dialog">
            <div className="stack mobile-filter-fields">
              {controls}
              <Field title="Delivery date">
                <input
                  type="date"
                  value={params.get('due') ?? ''}
                  onChange={(event) => change('due', event.target.value)}
                />
              </Field>
            </div>
            <div className="dialog-actions">
              {applied > 0 && clear}
              <button className="btn primary" onClick={() => setMobileFilters(false)}>
                Done
              </button>
            </div>
          </Dialog>
        )}
        <OrderTable
          data={data}
          orders={rows.slice(current * pageSize, current * pageSize + pageSize).map((row) => row.order)}
        />
        <Pagination
          count={rows.length}
          page={current}
          size={pageSize}
          setPage={(value) => change('page', value ? String(value) : '')}
        />
      </Panel>
    </>
  )
}

/** Progress bar showing how many active jobs in an order are ready or picked up. */
export function ProductionProgress({ order }: { order: Order }) {
  const jobs = activeJobs(order)
  const ready = readyCount(jobs)
  return (
    <div className="progress-group">
      <span>
        <strong>
          {ready} of {jobs.length}
        </strong>{' '}
        jobs ready
      </span>
      <progress max={jobs.length || 1} value={ready} aria-label="Jobs ready" />
    </div>
  )
}
