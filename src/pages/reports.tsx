import { useState } from 'react'
import { ChartNoAxesColumnIncreasing, CreditCard, Download, IndianRupee, Receipt, Wallet } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { FilterButtons } from '../components/FilterButtons'
import { ReportBarChart } from '../components/ReportChart'
import { Badge, Empty, Field, Heading, Loading, Pagination, Panel, QueryError, SearchBox, Stat } from '../components/ui'
import { env } from '../config/env'
import { paymentStatuses, statuses } from '../domain/models'
import { dateKey, displayDate, label, money } from '../domain/rules'
import { buildOrderRows, buildReportData } from '../services/selectors'
import { useAdmin, useDebounced } from '../state/appStore'
import { exportCsv } from '../utils/csv'
import { OrderTable } from './admin-overview'

/** Payments overview, outstanding order balances, and payment ledger with CSV export. */
export function Payments() {
  const query = useAdmin()
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const term = useDebounced(search).toLowerCase().trim()
  const [page, setPage] = useState(0)
  const status = params.get('status') ?? ''
  const outstanding = params.has('outstanding')
  const ledger = params.has('history')
  if (query.isPending) return <Loading />
  if (query.isError) return <QueryError retry={() => void query.refetch()} />

  const data = query.data
  const rows = buildOrderRows(data).filter((row) =>
    [row.order.number, row.customer?.name, row.customer?.mobile, row.customer?.company].some((value) =>
      value?.toLowerCase().includes(term),
    ),
  )
  const list = rows
    .filter((row) => (!outstanding || row.outstanding > 0) && (!status || row.status === status))
    .sort((a, b) => b.order.createdAt.localeCompare(a.order.createdAt))
  const entries = data.payments
    .filter((entry) => rows.some((row) => row.order.id === entry.orderId))
    .sort((a, b) => b.at.localeCompare(a.at))
  const count = ledger ? entries.length : list.length
  const pageSize = env.pageSize
  const current = Math.min(page, Math.max(0, Math.ceil(count / pageSize) - 1))
  const all = buildOrderRows(data)

  return (
    <>
      <Heading title="Payments" icon={<CreditCard size={20} />}>
        <button
          className="btn"
          onClick={() =>
            ledger
              ? exportCsv('payment-ledger', [
                  ['Order', 'Date', 'Method', 'Amount (INR)', 'Reference'],
                  ...entries.map((entry) => [
                    data.orders.find((order) => order.id === entry.orderId)?.number ?? '',
                    dateKey(new Date(entry.at)),
                    entry.method,
                    entry.amount / 100,
                    entry.reference,
                  ]),
                ])
              : exportCsv('payment-balances', [
                  ['Order', 'Customer', 'Value (INR)', 'Received (INR)', 'Outstanding (INR)', 'Payment status'],
                  ...list.map((row) => [
                    row.order.number,
                    row.customer?.name ?? '',
                    row.total / 100,
                    row.received / 100,
                    row.outstanding / 100,
                    label(row.status),
                  ]),
                ])
          }
        >
          <Download size={17} /> Export CSV
        </button>
      </Heading>
      <div className="stat-grid workshop-stats">
        <Stat title="Order value" value={money(all.reduce((sum, row) => sum + row.total, 0))} icon={<Receipt size={19} />} to="/admin/payments" />
        <Stat title="Net received" value={money(all.reduce((sum, row) => sum + row.received, 0))} icon={<Wallet size={19} />} to="/admin/payments?history=1" tone="green" />
        <Stat title="Outstanding" value={money(all.reduce((sum, row) => sum + row.outstanding, 0))} icon={<IndianRupee size={19} />} to="/admin/payments?outstanding=1" tone="amber" />
      </div>
      <Panel
        title={ledger ? 'Payment ledger' : 'Order balances'}
        action={
          <Link className="text-link" to={ledger ? '/admin/payments' : '/admin/payments?history=1'}>
            {ledger ? 'Order balances' : 'Payment ledger'}
          </Link>
        }
      >
        <div className="filter-bar">
          <SearchBox
            placeholder="Search order or customer"
            value={search}
            setValue={(value) => {
              setSearch(value)
              setPage(0)
            }}
          />
          {!ledger && (
            <FilterButtons
              label="Payment status"
              value={outstanding ? 'outstanding' : status}
              allLabel="All payment statuses"
              options={[
                { value: 'outstanding', label: 'Outstanding' },
                ...paymentStatuses.map((s) => ({ value: s, label: label(s) })),
              ]}
              onChange={(value) => {
                setPage(0)
                setParams(value === 'outstanding' ? { outstanding: '1' } : value ? { status: value } : {}, {
                  replace: true,
                })
              }}
            />
          )}
        </div>
        {!count ? (
          <Empty title="No payments or balances found" />
        ) : ledger ? (
          <div className="record-list">
            {entries.slice(current * pageSize, current * pageSize + pageSize).map((entry) => {
              const order = data.orders.find((o) => o.id === entry.orderId)
              return (
                <Link className="record-row" key={entry.id} to={'/admin/orders/' + entry.orderId}>
                  <div>
                    <strong>{order?.number}</strong>
                    <small>
                      {entry.method} · {displayDate(entry.at)}
                      {entry.reverses ? ' · Reversal' : ''}
                    </small>
                  </div>
                  <strong>{money(entry.amount)}</strong>
                </Link>
              )
            })}
          </div>
        ) : (
          <div className="record-list">
            {list.slice(current * pageSize, current * pageSize + pageSize).map((row) => (
              <Link className="record-row" key={row.order.id} to={'/admin/orders/' + row.order.id}>
                <div>
                  <strong>{row.order.number}</strong>
                  <small>{row.customer?.name}</small>
                </div>
                <Badge value={row.status} />
                <div className="align-end">
                  <strong>{money(row.outstanding)}</strong>
                  <small>Outstanding</small>
                </div>
              </Link>
            ))}
          </div>
        )}
        <Pagination count={count} page={current} size={pageSize} setPage={setPage} />
      </Panel>
    </>
  )
}

const reports = ['Production', 'Workshops', 'Outstanding', 'Collections', 'Pickup & overdue'] as const
const REPORTS_PAGE_SIZE = 10

/** Business intelligence reports with charts, compact 2-column layout, 10-per-page pagination, and CSV export. */
export function Reports() {
  const query = useAdmin()
  const [mode, setMode] = useState<(typeof reports)[number]>('Production')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(0)
  const [overduePage, setOverduePage] = useState(0)
  if (query.isPending) return <Loading />
  if (query.isError) return <QueryError retry={() => void query.refetch()} />

  const data = query.data
  const { dated, performance, outstanding, collections, daily, pickup, overdue, summary } = buildReportData(data, from, to)
  const safePage = (count: number, current: number) => Math.min(current, Math.max(0, Math.ceil(count / REPORTS_PAGE_SIZE) - 1))
  const dailyPage = safePage(daily.length, page)
  const wsPage = safePage(performance.length, page)
  const outPage = safePage(outstanding.length, page)
  const pickPage = safePage(pickup.length, page)
  const overPage = safePage(overdue.length, overduePage)

  function download() {
    const rows = {
      Production: [
        ['Date', 'Orders', 'Order value (INR)'],
        ...daily.map((row) => [row.day, row.count, row.total / 100]),
        [],
        ['Status', 'Orders'],
        ...statuses.map((status) => [label(status), dated.filter((row) => row.production === status).length]),
      ],
      Workshops: [
        ['Workshop', 'Assigned jobs', 'Completed jobs', 'Workshop payout (INR)', 'Mean production minutes'],
        ...performance.map((row) => [row.workshop.name, row.assigned, row.completed, row.workshopCost / 100, row.average ?? '']),
      ],
      Outstanding: [
        ['Customer', 'Mobile', 'Outstanding (INR)'],
        ...outstanding.map((row) => [row.customer.name, row.customer.mobile, row.total / 100]),
      ],
      Collections: [
        ['Payment method', 'Net received (INR)'],
        ...collections.map((row) => [row.method, row.total / 100]),
      ],
      'Pickup & overdue': [
        ['Order', 'Status', 'Picked up', 'Due date'],
        ...[...pickup, ...overdue].map((row) => [
          row.order.number,
          label(row.production),
          row.order.pickedUpAt ?? '',
          row.order.dueDate,
        ]),
      ],
    }
    exportCsv('shiva-radium-' + mode.toLowerCase().replaceAll(/[^a-z]+/g, '-'), rows[mode])
  }

  return (
    <>
      <Heading title="Reports" icon={<ChartNoAxesColumnIncreasing size={20} />}>
        <button className="btn" disabled={!!(from && to && from > to)} onClick={download}>
          <Download size={17} /> Export CSV
        </button>
      </Heading>
      <Panel className="report-controls">
        <div className="panel-body stack">
          <FilterButtons
            label="Report type"
            value={mode}
            options={reports.map((report) => ({ value: report, label: report }))}
            onChange={(value) => {
              setMode(value)
              setPage(0)
              setOverduePage(0)
            }}
          />
          <div className="form-grid">
            <Field title="From date">
              <input
                type="date"
                value={from}
                onChange={(event) => {
                  setFrom(event.target.value)
                  setPage(0)
                  setOverduePage(0)
                }}
              />
            </Field>
            <Field title="To date" error={from && to && from > to ? 'Choose an end date on or after the start date.' : undefined}>
              <input
                type="date"
                value={to}
                onChange={(event) => {
                  setTo(event.target.value)
                  setPage(0)
                  setOverduePage(0)
                }}
              />
            </Field>
          </div>
        </div>
      </Panel>
      <div className="stack">
        {mode === 'Production' && (
          <div className="report-grid">
            <Panel title="Summary">
              <dl className="facts panel-body">
                <div><dt>Orders</dt><dd>{summary.orderCount}</dd></div>
                <div><dt>Client value</dt><dd>{money(summary.clientTotal)}</dd></div>
                <div><dt>Workshop cost</dt><dd>{money(summary.workshopCost)}</dd></div>
                <div><dt>Estimated margin</dt><dd>{money(summary.margin)}</dd></div>
              </dl>
            </Panel>
            <Panel title="Production totals">
              <div className="panel-body stack">
                <div className="stack-track" aria-label="Production stage chart">
                  {statuses
                    .map((status) => ({ status, count: dated.filter((row) => row.production === status).length }))
                    .filter((item) => item.count > 0)
                    .map((item) => (
                      <span
                        key={item.status}
                        className={'bar-' + item.status.toLowerCase()}
                        style={{ flexGrow: item.count }}
                        title={`${label(item.status)}: ${item.count}`}
                      />
                    ))}
                </div>
                <div className="stage-grid">
                  {statuses.map((status) => (
                    <div key={status}>
                      <Badge value={status} />
                      <strong>{dated.filter((row) => row.production === status).length}</strong>
                    </div>
                  ))}
                </div>
              </div>
            </Panel>
            <Panel title="Daily revenue chart (latest 10)">
              <ReportBarChart
                emptyText="No orders in this date range"
                items={daily.slice(0, 10).map((row) => ({
                  label: displayDate(row.day),
                  value: row.total,
                  displayValue: `${money(row.total)} (${row.count})`,
                  tone: 'gold',
                }))}
              />
            </Panel>
            <Panel title={'Daily orders (' + daily.length + ')'}>
              {daily.length ? (
                <>
                  {daily
                    .slice(dailyPage * REPORTS_PAGE_SIZE, dailyPage * REPORTS_PAGE_SIZE + REPORTS_PAGE_SIZE)
                    .map((row) => (
                      <div className="record-row" key={row.day}>
                        <div>
                          <strong>{displayDate(row.day)}</strong>
                          <small>{row.count} orders</small>
                        </div>
                        <strong>{money(row.total)}</strong>
                      </div>
                    ))}
                  <Pagination count={daily.length} page={dailyPage} size={REPORTS_PAGE_SIZE} setPage={setPage} />
                </>
              ) : (
                <Empty title="No orders in this date range" />
              )}
            </Panel>
          </div>
        )}
        {mode === 'Workshops' && (
          <div className="report-grid">
            <Panel title="Workshop payout chart">
              <ReportBarChart
                emptyText="No workshops found"
                items={performance
                  .slice(wsPage * REPORTS_PAGE_SIZE, wsPage * REPORTS_PAGE_SIZE + REPORTS_PAGE_SIZE)
                  .map((row) => ({
                    label: row.workshop.name,
                    value: row.workshopCost,
                    displayValue: `${money(row.workshopCost)} (${row.completed}/${row.assigned})`,
                    tone: 'navy',
                  }))}
              />
            </Panel>
            <Panel title={'Workshop performance (' + performance.length + ')'}>
              {performance.length ? (
                <>
                  {performance
                    .slice(wsPage * REPORTS_PAGE_SIZE, wsPage * REPORTS_PAGE_SIZE + REPORTS_PAGE_SIZE)
                    .map((row) => (
                      <Link className="record-row" to={'/admin/workshops/' + row.workshop.id} key={row.workshop.id}>
                        <div>
                          <strong>{row.workshop.name}</strong>
                          <small>
                            {row.assigned} assigned · {row.completed} completed
                          </small>
                        </div>
                        <div>
                          <strong>{money(row.workshopCost)}</strong>
                          <small>{row.average === null ? 'No completed timing' : row.average + ' min avg'}</small>
                        </div>
                      </Link>
                    ))}
                  <Pagination count={performance.length} page={wsPage} size={REPORTS_PAGE_SIZE} setPage={setPage} />
                </>
              ) : (
                <Empty title="No workshops found" />
              )}
            </Panel>
          </div>
        )}
        {mode === 'Outstanding' && (
          <div className="report-grid">
            <Panel title="Top outstanding balances">
              <ReportBarChart
                emptyText="No outstanding balances"
                items={outstanding
                  .slice(outPage * REPORTS_PAGE_SIZE, outPage * REPORTS_PAGE_SIZE + REPORTS_PAGE_SIZE)
                  .map((row) => ({
                    label: row.customer.name,
                    value: row.total,
                    displayValue: money(row.total),
                    tone: 'amber',
                  }))}
              />
            </Panel>
            <Panel title={'Outstanding by customer (' + outstanding.length + ')'}>
              {outstanding.length ? (
                <>
                  {outstanding
                    .slice(outPage * REPORTS_PAGE_SIZE, outPage * REPORTS_PAGE_SIZE + REPORTS_PAGE_SIZE)
                    .map((row) => (
                      <Link className="record-row" to={'/admin/customers/' + row.customer.id} key={row.customer.id}>
                        <div>
                          <strong>{row.customer.name}</strong>
                          <small>{row.customer.mobile}</small>
                        </div>
                        <strong>{money(row.total)}</strong>
                      </Link>
                    ))}
                  <Pagination count={outstanding.length} page={outPage} size={REPORTS_PAGE_SIZE} setPage={setPage} />
                </>
              ) : (
                <Empty title="No outstanding balances" />
              )}
            </Panel>
          </div>
        )}
        {mode === 'Collections' && (
          <div className="report-grid">
            <Panel title="Collections chart">
              <ReportBarChart
                items={collections.map((row) => ({
                  label: row.method,
                  value: row.total,
                  displayValue: money(row.total),
                  tone: 'green',
                }))}
              />
            </Panel>
            <Panel title="Net collections by payment method">
              {collections.map((row) => (
                <div className="record-row" key={row.method}>
                  <strong>{row.method}</strong>
                  <strong>{money(row.total)}</strong>
                </div>
              ))}
            </Panel>
          </div>
        )}
        {mode === 'Pickup & overdue' && (
          <div className="report-grid">
            <Panel title={'Pickup history (' + pickup.length + ')'}>
              <OrderTable
                data={data}
                orders={pickup
                  .slice(pickPage * REPORTS_PAGE_SIZE, pickPage * REPORTS_PAGE_SIZE + REPORTS_PAGE_SIZE)
                  .map((row) => row.order)}
                compact
              />
              <Pagination count={pickup.length} page={pickPage} size={REPORTS_PAGE_SIZE} setPage={setPage} />
            </Panel>
            <Panel title={'Overdue orders (' + overdue.length + ')'}>
              <OrderTable
                data={data}
                orders={overdue
                  .slice(overPage * REPORTS_PAGE_SIZE, overPage * REPORTS_PAGE_SIZE + REPORTS_PAGE_SIZE)
                  .map((row) => row.order)}
                compact
              />
              <Pagination count={overdue.length} page={overPage} size={REPORTS_PAGE_SIZE} setPage={setOverduePage} />
            </Panel>
          </div>
        )}
      </div>
    </>
  )
}
