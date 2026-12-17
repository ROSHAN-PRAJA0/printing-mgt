import { useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Check, Clipboard, ClipboardList, ExternalLink, Link2, Pencil, Plus, Printer } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { ArtworkList } from '../components/artwork'
import { Badge, Confirm, Dialog, Empty, Field, Heading, InlineError, Loading, Missing, Panel, QueryError, Select, Submit } from '../components/ui'
import { WorkshopPicker } from '../components/WorkshopPicker'
import { useAdmin, useSession, useToast } from '../state/appStore'
import { methods, type Job, type Order, type Payment, type Workshop } from '../domain/models'
import { activeJobs, balance, displayDate, id, jobAmount, label, messageFor, money, orderStatus, paymentSchema, toPaise } from '../domain/rules'
import { services } from '../services/provider'
import { computeWorkshopWorkloads, orderWorkshopCost, type WorkshopWorkload } from '../services/selectors'
import type { Command } from '../data/repository'
import { ProductionProgress } from './admin-overview'
import type { z } from 'zod'

type Confirmation = { title: string; label: string; command: (reason: string) => Command; detail?: string; reason?: boolean; danger?: boolean }
export function OrderDetail() {
  const { id } = useParams()
  const query = useAdmin()
  const { userId } = useSession()
  const toast = useToast()
  const [confirm, setConfirm] = useState<Confirmation>()
  const [assign, setAssign] = useState<Job>()
  const [pay, setPay] = useState(false)
  const [share, setShare] = useState(false)
  if (query.isPending) return <Loading/>
  if (query.isError) return <QueryError retry={() => void query.refetch()}/>
  const data = query.data
  const order = data.orders.find(order => order.id === id)
  if (!order) return <Missing to="/admin/orders" action="Back to orders"/>
  const customer = data.customers.find(customer => customer.id === order.customerId)
  const state = orderStatus(order)
  const totals = balance(order, data.payments)
  const workshopTotal = orderWorkshopCost(order)
  const workloads = computeWorkshopWorkloads(data)
  const history = data.history.filter(item => item.orderId === order.id).reverse().sort((a,b) => b.at.localeCompare(a.at))
  const ledger = data.payments.filter(payment => payment.orderId === order.id).reverse().sort((a,b) => b.at.localeCompare(a.at))
  const closed = state === 'PICKED_UP' || state === 'CANCELLED'
  const execute = async (command: Command, success: string) => {
    await services.execute(userId, command)
    toast(success)
  }
  const confirmJob = (job: Job, action: 'start' | 'ready' | 'reopen' | 'cancel', title: string, danger = false, detail?: string) => setConfirm({
    title: title + '?', label: title, detail, reason: danger || action === 'reopen', danger,
    command: reason => ({ type: 'job', jobId: job.id, action, reason }),
  })
  return <>
    <Heading title={order.number} icon={<ClipboardList size={20}/>} back={{ to: '/admin/orders', name: 'Orders' }}>
      <button className="btn" onClick={() => setShare(true)}><Link2 size={17}/> Tracking link</button>
      {!closed && <Link to={'/admin/orders/' + order.id + '/edit'} className="btn"><Pencil size={16}/> Edit order</Link>}
      {state === 'READY' && <button className="btn primary" onClick={() => setConfirm({ title: 'Confirm customer pickup?', label: 'Confirm pickup', detail: 'All active jobs will be marked as picked up.', command: () => ({ type: 'pickup', orderId: order.id }) })}><Check size={17}/> Confirm pickup</button>}
    </Heading>
    <div className="detail-grid">
      <div className="stack">
        <Panel title="Production" action={<Badge value={state}/>}>
          <div className="panel-body"><ProductionProgress order={order}/>
            {order.pickedUpAt && <p className="muted small">Pickup confirmed on {displayDate(order.pickedUpAt)}{totals.status === 'PAID' ? ' · Completed' : ''}</p>}
          </div>
        </Panel>
        <Panel title="Printing jobs">
          {order.jobs.map(job => {
            const workshop = data.workshops.find(workshop => workshop.id === job.workshopId)
            const jobClosed = closed || job.status === 'CANCELLED'
            const oldFiles = job.files.filter(file => file.removedAt)
            return <article key={job.id} className="job-detail">
              <div className="job-title"><span className="tile-icon tone-teal"><Printer size={18}/></span><div><h3>{job.product}</h3><small>{job.number}</small></div><Badge value={job.status}/></div>
              <dl className="facts">
                <div><dt>Dimensions</dt><dd>{job.width && job.height ? job.width + ' × ' + job.height + ' ' + job.unit : '—'}</dd></div>
                <div><dt>Quantity</dt><dd>{job.quantity}</dd></div>
                <div><dt>Workshop</dt><dd>{workshop?.name ?? 'Unassigned'}</dd></div>
                {(job.dueDate || order.dueDate) && <div><dt>Expected delivery</dt><dd>{displayDate(job.dueDate || order.dueDate)}</dd></div>}
                <div><dt>Customer job value</dt><dd>{money(jobAmount(job))}</dd></div><div><dt>Workshop cost</dt><dd>{money(jobAmount({ ...job, rate: job.workshopRate ?? 0 }))}</dd></div><div><dt>Gross margin</dt><dd>{money(jobAmount(job) - jobAmount({ ...job, rate: job.workshopRate ?? 0 }))}</dd></div>
                {job.material && <div><dt>Material</dt><dd>{job.material}</dd></div>}
                {job.instructions && <div className="span-all"><dt>Instructions</dt><dd>{job.instructions}</dd></div>}
              </dl>
              <ArtworkList files={job.files.filter(file => !file.removedAt)}/>
              {oldFiles.length > 0 && <details className="artwork-history"><summary>Previous artwork versions</summary><ArtworkList files={oldFiles}/></details>}
              {!jobClosed && <div className="actions job-actions">
                <button className="btn" onClick={() => setAssign(job)}>{job.workshopId ? 'Reassign workshop' : 'Assign workshop'}</button>
                {job.workshopId && <button className="btn" onClick={() => setConfirm({
                  title: 'Unassign workshop?',
                  label: 'Unassign workshop',
                  detail: 'The job will return to Pending so you can assign it to another workshop. The customer order will remain active.',
                  reason: true,
                  command: reason => ({ type: 'unassign', jobId: job.id, reason }),
                })}>Unassign workshop</button>}
                {job.status === 'ASSIGNED' && <button className="btn" onClick={() => confirmJob(job, 'start', 'Start working')}>Start working</button>}
                {job.status === 'WORKING' && <button className="btn primary" onClick={() => confirmJob(job, 'ready', 'Mark as ready')}>Mark as ready</button>}
                {job.status === 'READY' && <button className="btn" onClick={() => confirmJob(job, 'reopen', 'Reopen job')}>Reopen job</button>}
                <button className="btn ghost delete" onClick={() => confirmJob(
                  job,
                  'cancel',
                  'Cancel job',
                  true,
                  activeJobs(order).length === 1
                    ? 'Cancelling the last active job will cancel the entire order. To only remove the workshop, use Unassign workshop instead.'
                    : 'This job item will be cancelled from the order.',
                )}>Cancel job</button>
              </div>}
            </article>
          })}
        </Panel>
        <Panel title="Activity history">{history.length ? <ol className="history">{history.map(item => <li key={item.id}><span className="history-dot"/><div><strong>{item.action}</strong>
          {item.jobId && <small>{order.jobs.find(job => job.id === item.jobId)?.number}</small>}{item.from && item.to && <small>{label(item.from)} → {label(item.to)}</small>}
          {item.workshopId && <small>{item.previousWorkshop ? (data.workshops.find(workshop => workshop.id === item.previousWorkshop)?.name ?? 'Previous workshop') + ' → ' : ''}{data.workshops.find(workshop => workshop.id === item.workshopId)?.name}</small>}
          {item.reason && <p>{item.reason}</p>}</div><small>{item.actor} · {displayDate(item.at)}</small></li>)}</ol> : <Empty title="No activity recorded"/>}</Panel>
      </div>
      <div className="stack">
        <Panel title="Order details"><dl className="facts panel-body">
          <div className="span-all"><dt>Customer</dt><dd>{customer ? <Link className="text-link" to={'/admin/customers/' + customer.id}>{customer.name}</Link> : '—'}</dd></div>
          <div><dt>Order date</dt><dd>{displayDate(order.createdAt)}</dd></div><div><dt>Expected delivery</dt><dd>{displayDate(order.dueDate)}</dd></div>
        </dl></Panel>
        <Panel title="Payment" action={<Badge value={totals.status}/>}>
          <div className="panel-body"><dl className="payment-totals">
            <div><dt>Client total</dt><dd>{money(totals.total)}</dd></div>
            <div><dt>Workshop cost</dt><dd>{money(workshopTotal)}</dd></div>
            <div><dt>Gross margin</dt><dd>{money(totals.total - workshopTotal)}</dd></div>
            <div><dt>Received</dt><dd>{money(totals.received)}</dd></div>
            <div><dt>Outstanding</dt><dd>{money(totals.outstanding)}</dd></div>
          </dl>{totals.outstanding > 0 && state !== 'CANCELLED' && <button className="btn primary full" onClick={() => setPay(true)}><Plus size={17}/>{state === 'PICKED_UP' ? 'Payment done' : 'Record payment'}</button>}</div>
          <div className="payment-history"><h3>Payment history</h3>{ledger.length ? <ul>{ledger.map(entry => <li key={entry.id}>
            <div><strong>{money(entry.amount)}</strong><small>{entry.method} · {displayDate(entry.at)}</small>{entry.reference && <small>{entry.reference}</small>}</div>
            {entry.amount > 0 && !ledger.some(item => item.reverses === entry.id) && <button className="btn ghost" onClick={() => setConfirm({
              title: 'Reverse this payment?', label: 'Reverse payment', detail: 'Record a full reversal of ' + money(entry.amount) + ' after resolving the funds with the customer.',
              reason: true, danger: true, command: reason => ({ type: 'reverse', paymentId: entry.id, reason }),
            })}>Reverse</button>}
          </li>)}</ul> : <p className="muted small">No payments recorded.</p>}</div>
        </Panel>
        {!closed && <Panel className="order-cancel"><button className="btn ghost delete" onClick={() => setConfirm({
          title: 'Cancel this order?', label: 'Cancel order', detail: 'All active jobs will be cancelled. Resolve any recorded payments first.',
          reason: true, danger: true, command: reason => ({ type: 'cancel', orderId: order.id, reason }),
        })}>Cancel order</button></Panel>}
      </div>
    </div>
    {confirm && <Confirm title={confirm.title} detail={confirm.detail} confirm={confirm.label} reason={confirm.reason} danger={confirm.danger} onClose={() => setConfirm(undefined)} onConfirm={reason => execute(confirm.command(reason), 'Changes saved.')}/>}
    {assign && <Assignment job={assign} workshops={data.workshops} workloads={workloads} onClose={() => setAssign(undefined)} save={command => execute(command, 'Workshop assignment saved.')}/>}
    {pay && <PaymentDialog order={order} ledger={data.payments} onClose={() => setPay(false)} save={command => execute(command, 'Payment recorded.')}/>}
    {share && <TrackingDialog order={order} onClose={() => setShare(false)} rotate={() => execute({ type: 'rotate', orderId: order.id }, 'Tracking link replaced.')}/>}
  </>
}
function Assignment({ job, workshops, workloads, onClose, save }: { job: Job; workshops: Workshop[]; workloads: Map<string, WorkshopWorkload>; onClose: () => void; save: (command: Command) => Promise<void> }) {
  const [workshopId, setWorkshop] = useState('')
  const [reason, setReason] = useState('')
  const [restart, setRestart] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const running = useRef(false)
  const started = job.status === 'WORKING' || job.status === 'READY'
  const available = workshops.filter(workshop => workshop.active && workshop.id !== job.workshopId)
  return <Dialog title={job.workshopId ? 'Reassign workshop' : 'Assign workshop'} busy={busy} onClose={onClose}>
    <form className="stack" onSubmit={async event => {
      event.preventDefault()
      if (running.current) return
      if (!workshopId) { setError('Select a workshop.'); return }
      running.current = true; setBusy(true); setError('')
      try { await save({ type: 'assign', jobId: job.id, workshopId, reason, restart }); onClose() }
      catch (error) { setError(messageFor(error)) }
      finally { running.current = false; setBusy(false) }
    }}>
      <Field title="Workshop">
        <WorkshopPicker
          workshops={available}
          workloads={workloads}
          value={workshopId}
          allowEmpty={false}
          emptyLabel="Select a workshop"
          onChange={setWorkshop}
        />
      </Field>
      {job.workshopId && <Field title="Reason"><textarea value={reason} onChange={event => setReason(event.target.value)} required maxLength={300} rows={3}/></Field>}
      {started && <label className="check"><input type="checkbox" required checked={restart} onChange={event => setRestart(event.target.checked)}/> Reset this job to Assigned</label>}
      <InlineError>{error}</InlineError><div className="dialog-actions"><button type="button" className="btn" disabled={busy} onClick={onClose}>Cancel</button><Submit busy={busy}>Save assignment</Submit></div>
    </form>
  </Dialog>
}
export function PaymentDialog({ order, ledger, onClose, save }: { order: Order; ledger: Payment[]; onClose: () => void; save: (command: Command) => Promise<void> }) {
  const summary = balance(order, ledger)
  const max = summary.outstanding
  const form = useForm<z.input<typeof paymentSchema>>({ resolver: zodResolver(paymentSchema), defaultValues: { amount: max / 100, method: 'Cash', reference: '' } })
  const running = useRef(false)
  const request = useRef<{ key: string; payload: string }>()
  const [error, setError] = useState('')
  const { errors, isSubmitting } = form.formState
  const entered = form.watch('amount')
  const enteredPaise = Number.isFinite(entered) ? toPaise(Math.max(0, entered)) : 0
  const remainingAfter = Math.max(0, max - enteredPaise)
  return <Dialog title="Record payment" busy={isSubmitting} onClose={onClose}>
    <form className="stack" noValidate onSubmit={form.handleSubmit(async values => {
      if (running.current) return
      if (toPaise(values.amount) > max) { form.setError('amount', { message: 'Amount exceeds the outstanding balance.' }); return }
      running.current = true; setError('')
      const payload = JSON.stringify(values)
      if (request.current?.payload !== payload) request.current = { key: id(), payload }
      try { await save({ type: 'payment', orderId: order.id, key: request.current.key, ...values }); onClose() }
      catch (error) { setError(messageFor(error)) } finally { running.current = false }
    })}>
      <dl className="payment-totals">
        <div><dt>Total cost</dt><dd>{money(summary.total)}</dd></div>
        <div><dt>Already paid</dt><dd>{money(summary.received)}</dd></div>
        <div><dt>Remaining due</dt><dd>{money(max)}</dd></div>
      </dl>
      <Field title="Amount (INR)" error={errors.amount?.message}><input type="number" min="0.01" step=".01" onFocus={event => { if (event.currentTarget.value === '0') event.currentTarget.select() }} {...form.register('amount', { valueAsNumber: true })}/></Field>
      <p className="muted small">Balance after this payment: <strong>{money(remainingAfter)}</strong></p>
      <Field title="Method"><Select {...form.register('method')}>{methods.map(method => <option key={method}>{method}</option>)}</Select></Field>
      <Field title="Reference" error={errors.reference?.message}><input {...form.register('reference')} placeholder="Optional"/></Field>
      <InlineError>{error}</InlineError><div className="dialog-actions"><button type="button" className="btn" disabled={isSubmitting} onClick={onClose}>Cancel</button><Submit busy={isSubmitting}>Save payment</Submit></div>
    </form>
  </Dialog>
}
function TrackingDialog({ order, onClose, rotate }: { order: Order; onClose: () => void; rotate: () => Promise<void> }) {
  const toast = useToast()
  const [replacing, setReplacing] = useState(false)
  const url = window.location.origin + '/track/' + order.token
  return <>{!replacing && <Dialog title="Customer tracking link" onClose={onClose}>
    <p className="muted dialog-copy">This link opens in a browser profile that has this order’s demo data.</p>
    <Field title="Tracking URL"><input readOnly value={url} onFocus={event => event.target.select()}/></Field>
    <div className="actions share-actions"><button className="btn" onClick={async () => {
      try { await navigator.clipboard.writeText(url); toast('Tracking link copied.') } catch { toast('Select the tracking URL to copy it.', true) }
    }}><Clipboard size={16}/> Copy link</button>
      <a className="btn" href={url} target="_blank" rel="noopener noreferrer"><ExternalLink size={16}/> Open</a>
      <a className="btn primary" href={'https://wa.me/?text=' + encodeURIComponent('Track your Shiva Radium & Digital order ' + order.number + ': ' + url)} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>
    </div>
    <div className="dialog-actions"><button className="btn ghost" onClick={() => setReplacing(true)}>Replace link</button><button className="btn" onClick={onClose}>Close</button></div>
  </Dialog>}
  {replacing && <Confirm title="Replace the tracking link?" detail="The previous link will stop working." onClose={() => setReplacing(false)} confirm="Replace link" danger onConfirm={rotate}/>}</>
}

