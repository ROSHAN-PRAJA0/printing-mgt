import { useState } from 'react'
import { Bell, Check, ClipboardList, Clock3, Factory, PackageCheck, Play, Printer } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArtworkList } from '../components/artwork'
import { FilterButtons } from '../components/FilterButtons'
import { Badge, Confirm, Empty, Heading, Loading, Missing, Pagination, Panel, QueryError, SearchBox, Stat } from '../components/ui'
import { env } from '../config/env'
import type { WorkshopJob } from '../domain/models'
import { displayDate, isOverdue, label, money } from '../domain/rules'
import { services } from '../services/provider'
import { filterWorkshopJobs, groupWorkshopJobs, isWorkshopJobCompleted, workshopJobCost, workshopRateLabel } from '../services/selectors'
import { useDebounced, useNotices, useSession, useToast, useWorkshop } from '../state/appStore'

function JobCards({ jobs }: { jobs: WorkshopJob[] }) {
  if (!jobs.length) {
    return (
      <Panel>
        <Empty title="No matching jobs" />
      </Panel>
    )
  }
  return (
    <div className="card-grid">
      {jobs.map((job) => (
        <Link to={'/workshop/jobs/' + job.id} className="panel workshop-card" key={job.id}>
          <div className="job-title">
            <span className="tile-icon tone-teal">
              <Printer size={18} />
            </span>
            <div>
              <h3>{job.product}</h3>
              <small>{job.number}</small>
            </div>
            <Badge value={job.status} />
          </div>
          <dl className="facts">
            <div>
              <dt>Quantity</dt>
              <dd>{job.quantity}</dd>
            </div>
            <div>
              <dt>Due date</dt>
              <dd className={isOverdue(job.dueDate, job.status) ? 'overdue' : ''}>{displayDate(job.dueDate)}</dd>
            </div>
          </dl>
          <div className="workshop-card-footer">
            <strong>{money(workshopJobCost(job))} workshop value</strong>
            <span>{workshopRateLabel(job)}</span>
            {job.width && job.height ? (
              <span>
                {job.width} × {job.height} {job.unit}
              </span>
            ) : null}
            {job.material && <span>{job.material}</span>}
            <span>
              {job.files.length} artwork {job.files.length === 1 ? 'file' : 'files'}
            </span>
          </div>
          {job.instructions && <p className="muted small card-instructions">{job.instructions}</p>}
        </Link>
      ))}
    </div>
  )
}

/** Workshop operator dashboard displaying assignment notices and separate Working, Assigned, and Ready queues. */
export function WorkshopDashboard() {
  const query = useWorkshop()
  const notices = useNotices()
  const { userId } = useSession()
  if (query.isPending) return <Loading />
  if (query.isError) return <QueryError retry={() => void query.refetch()} />

  const { working, assigned, ready } = groupWorkshopJobs(query.data.jobs)
  const unreadAssignments = (notices.data ?? []).filter((n) => !n.readAt).slice(0, 5)

  return (
    <>
      <Heading title={query.data.workshop.name} icon={<Factory size={20} />}>
        <Link className="btn" to="/workshop/completed">
          Picked up & completed
        </Link>
      </Heading>
      <div className="stat-grid workshop-stats">
        <Stat title="Working" value={working.length} icon={<Clock3 size={19} />} to="/workshop/jobs?status=WORKING" tone="amber" />
        <Stat title="Assigned" value={assigned.length} icon={<ClipboardList size={19} />} to="/workshop/jobs?status=ASSIGNED" tone="blue" />
        <Stat title="Ready (Done)" value={ready.length} icon={<PackageCheck size={19} />} to="/workshop/jobs?status=READY" tone="green" />
      </div>

      {unreadAssignments.length > 0 && (
        <Panel
          title="Assignment notifications"
          action={
            <Link className="text-link" to="/workshop/notifications">
              All notifications
            </Link>
          }
        >
          <div className="record-list">
            {unreadAssignments.map((notice) => (
              <div className="record-row" key={notice.id}>
                <Link
                  to={notice.href}
                  className="actions"
                  onClick={() => void services.execute(userId, { type: 'readNotice', id: notice.id })}
                >
                  <span className="tile-icon tone-teal">
                    <Bell size={16} />
                  </span>
                  <span>
                    <strong>{notice.message}</strong>
                    <small>{displayDate(notice.at)}</small>
                  </span>
                </Link>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => void services.execute(userId, { type: 'readNotice', id: notice.id })}
                >
                  Dismiss
                </button>
              </div>
            ))}
          </div>
        </Panel>
      )}

      <div className="stack">
        <div>
          <div className="section-heading">
            <h2>Working now ({working.length})</h2>
            <Link className="text-link" to="/workshop/jobs?status=WORKING">
              View all working
            </Link>
          </div>
          <JobCards jobs={working} />
        </div>

        <div>
          <div className="section-heading">
            <h2>Newly assigned ({assigned.length})</h2>
            <Link className="text-link" to="/workshop/jobs?status=ASSIGNED">
              View all assigned
            </Link>
          </div>
          <JobCards jobs={assigned} />
        </div>

        <div>
          <div className="section-heading">
            <h2>Done / Ready for pickup ({ready.length})</h2>
            <Link className="text-link" to="/workshop/jobs?status=READY">
              View all ready
            </Link>
          </div>
          <JobCards jobs={ready} />
        </div>
      </div>
    </>
  )
}

/** Workshop jobs queue with button-based status and printing-type filters. */
export function WorkshopJobs({ completed = false }: { completed?: boolean }) {
  const query = useWorkshop()
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const term = useDebounced(search)
  const [page, setPage] = useState(0)
  const [product, setProduct] = useState('')
  const status = params.get('status') ?? ''
  const entries = query.data?.jobs ?? []
  const jobs = filterWorkshopJobs(entries, { completed, search: term, status, product })
  const pageSize = env.pageSize
  const current = Math.min(page, Math.max(0, Math.ceil(jobs.length / pageSize) - 1))
  const statusList = completed ? ['PICKED_UP', 'CANCELLED'] : ['ASSIGNED', 'WORKING', 'READY']
  const productList = [...new Set(entries.map((job) => job.product))].sort()

  return (
    <>
      <Heading title={completed ? 'Completed jobs' : 'Assigned jobs'} icon={completed ? <PackageCheck size={20} /> : <ClipboardList size={20} />} />
      <div className="filter-bar job-filter">
        <SearchBox
          placeholder="Search jobs"
          value={search}
          setValue={(value) => {
            setSearch(value)
            setPage(0)
          }}
        />
        <FilterButtons
          label="Job status"
          value={status}
          allLabel="All statuses"
          options={statusList.map((value) => ({ value, label: label(value) }))}
          onChange={(value) => {
            setParams(value ? { status: value } : {}, { replace: true })
            setPage(0)
          }}
        />
        <FilterButtons
          label="Printing type"
          value={product}
          allLabel="All printing types"
          options={productList.map((value) => ({ value, label: value }))}
          onChange={(value) => {
            setProduct(value)
            setPage(0)
          }}
        />
      </div>
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <QueryError retry={() => void query.refetch()} />
      ) : (
        <>
          <JobCards jobs={jobs.slice(current * pageSize, current * pageSize + pageSize)} />
          <Pagination count={jobs.length} page={current} size={pageSize} setPage={setPage} />
        </>
      )}
    </>
  )
}

/** Workshop job detail view for downloading artwork and transitioning job status. */
export function WorkshopJobDetail() {
  const { id } = useParams()
  const query = useWorkshop()
  const { userId } = useSession()
  const toast = useToast()
  const [action, setAction] = useState<'start' | 'ready'>()
  if (query.isPending) return <Loading />
  if (query.isError) return <QueryError retry={() => void query.refetch()} />
  const job = query.data.jobs.find((entry) => entry.id === id)
  if (!job) return <Missing title="Job unavailable" to="/workshop/jobs" action="Back to jobs" />
  const back = isWorkshopJobCompleted(job) ? '/workshop/completed' : '/workshop/jobs'

  return (
    <>
      <Heading title={job.number} icon={<Printer size={20} />} back={{ to: back, name: 'Jobs' }}>
        {job.status === 'ASSIGNED' && (
          <button className="btn primary" onClick={() => setAction('start')}>
            <Play size={17} /> Start working
          </button>
        )}
        {job.status === 'WORKING' && (
          <button className="btn primary" onClick={() => setAction('ready')}>
            <Check size={17} /> Mark as ready
          </button>
        )}
      </Heading>
      <div className="detail-grid">
        <Panel title={job.product} action={<Badge value={job.status} />}>
          <dl className="facts panel-body">
            <div>
              <dt>Quantity</dt>
              <dd>{job.quantity}</dd>
            </div>
            <div>
              <dt>Dimensions</dt>
              <dd>{job.width && job.height ? job.width + ' × ' + job.height + ' ' + job.unit : '—'}</dd>
            </div>
            <div>
              <dt>Material</dt>
              <dd>{job.material || '—'}</dd>
            </div>
            <div>
              <dt>Workshop rate</dt>
              <dd>{workshopRateLabel(job)}</dd>
            </div>
            <div>
              <dt>Workshop job value</dt>
              <dd>{money(workshopJobCost(job))}</dd>
            </div>
            <div>
              <dt>Expected delivery</dt>
              <dd>{displayDate(job.dueDate)}</dd>
            </div>
            {job.instructions && (
              <div className="span-all">
                <dt>Instructions</dt>
                <dd>{job.instructions}</dd>
              </div>
            )}
            {job.startedAt && (
              <div>
                <dt>Started</dt>
                <dd>{displayDate(job.startedAt)}</dd>
              </div>
            )}
            {job.readyAt && (
              <div>
                <dt>Ready</dt>
                <dd>{displayDate(job.readyAt)}</dd>
              </div>
            )}
          </dl>
        </Panel>
        <Panel title="Artwork">
          <div className="panel-body">
            <ArtworkList files={job.files} />
          </div>
        </Panel>
      </div>
      {action && (
        <Confirm
          title={action === 'start' ? 'Start working on this job?' : 'Mark this job as ready?'}
          confirm={action === 'start' ? 'Start working' : 'Mark as ready'}
          onClose={() => setAction(undefined)}
          onConfirm={async () => {
            await services.execute(userId, { type: 'job', jobId: job.id, action })
            toast(action === 'start' ? 'Production started.' : 'Job marked as ready.')
          }}
        />
      )}
    </>
  )
}
