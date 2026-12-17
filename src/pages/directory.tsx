import { useRef, useState, type InputHTMLAttributes } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, type UseFormRegisterReturn } from 'react-hook-form'
import { Eye, EyeOff, Factory, Pencil, Plus, Trash2, UserRound, Users, Phone as PhoneIcon, MessageCircle } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Badge, Confirm, Dialog, Empty, Field, Heading, InlineError, Loading, Missing, Pagination, Panel, QueryError, SearchBox, Submit } from '../components/ui'
import { FilterButtons } from '../components/FilterButtons'
import { env } from '../config/env'
import { useAdmin, useDebounced, useSession, useToast } from '../state/appStore'
import { balance, customerSchema, label, messageFor, money, normalizePhone, orderStatus, workshopPasswordSchema, workshopSchema } from '../domain/rules'
import { services } from '../services/provider'
import { computeWorkshopWorkloads, filterCustomers, type CustomerStatusFilter } from '../services/selectors'
import { OrderTable } from './admin-overview'
import { defaultDemoPassword, type Customer, type Workshop } from '../domain/models'
import type { z } from 'zod'

export function Phone({ registration, ...props }: { registration: UseFormRegisterReturn } & InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} {...registration} type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10}
    onChange={event => { event.target.value = normalizePhone(event.target.value); void registration.onChange(event) }}
    onPaste={event => {
      event.preventDefault()
      event.currentTarget.value = normalizePhone(event.clipboardData.getData('text'))
      void registration.onChange(event)
    }}/>
}
export function Customers({ detail = false }: { detail?: boolean }) {
  const { id } = useParams()
  const query = useAdmin()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const term = useDebounced(search).trim().toLowerCase()
  const [show, setShow] = useState(false)
  const [page, setPage] = useState(0)
  const [statusFilter, setStatusFilter] = useState<CustomerStatusFilter>('ALL')
  if (query.isPending) return <Loading/>
  if (query.isError) return <QueryError retry={() => void query.refetch()}/>
  const data = query.data
  const customer = data.customers.find(customer => customer.id === id)
  if (detail && !customer) return <Missing to="/admin/customers" action="Back to customers"/>
  const customerOrders = (customerId: string) => data.orders.filter(order => order.customerId === customerId)
  const entries = filterCustomers(data, term, statusFilter)
  const pageSize = env.pageSize
  const onSaved = (record: string) => { setShow(false); navigate('/admin/customers/' + record) }
  if (customer) {
    const orders = data.orders.filter(order => order.customerId === customer.id).sort((a,b) => b.createdAt.localeCompare(a.createdAt))
    const totals = orders.map(order => balance(order, data.payments))
    const open = orders.filter(order => !['CANCELLED', 'PICKED_UP'].includes(orderStatus(order)))
    const closed = orders.filter(order => ['CANCELLED', 'PICKED_UP'].includes(orderStatus(order)))
    return <><Heading title={customer.name} icon={<UserRound size={20}/>} back={{ to: '/admin/customers', name: 'Customers' }}>
      <a className="btn" href={'tel:+91' + customer.mobile}><PhoneIcon size={16}/> Call</a><a className="btn" href={'https://wa.me/91' + customer.mobile} target="_blank" rel="noreferrer"><MessageCircle size={16}/> WhatsApp</a><button className="btn" onClick={() => setShow(true)}><Pencil size={16}/> Edit customer</button><Link className="btn primary" to={'/admin/orders/new?customer=' + customer.id}><Plus size={17}/> New order</Link>
    </Heading><div className="stack">
      <Panel title="Customer details"><dl className="facts panel-body"><div><dt>Mobile</dt><dd><a className="text-link" href={'tel:+91' + customer.mobile}>{customer.mobile}</a></dd></div><div><dt>Company</dt><dd>{customer.company || '—'}</dd></div><div><dt>Address</dt><dd>{customer.address || '—'}</dd></div></dl></Panel>
      <Panel title="Account summary"><dl className="facts panel-body">{([['Order value','total'], ['Received','received'], ['Outstanding','outstanding']] as const).map(([name,key]) => <div key={key}><dt>{name}</dt><dd>{money(totals.reduce((sum, entry) => sum + entry[key], 0))}</dd></div>)}</dl></Panel>
      <Panel title="Active orders"><OrderTable data={data} orders={open}/></Panel><Panel title="Closed orders"><OrderTable data={data} orders={closed}/></Panel>
    </div>{show && <CustomerDialog customer={customer} customers={data.customers} onClose={() => setShow(false)} onSaved={onSaved}/>}</>
  }
  return <><Heading title="Customers" icon={<Users size={20}/>}/>
    <Panel><div className="filter-bar customer-filters"><SearchBox placeholder="Search name, company or mobile" value={search} setValue={value => { setSearch(value); setPage(0) }}/>
      <FilterButtons
        label="Customer order status"
        value={statusFilter}
        options={[
          { value: 'ALL', label: 'All customers' },
          { value: 'PICKUP', label: 'Ready for pickup' },
          { value: 'IN_PROGRESS', label: 'Orders in progress' },
          { value: 'COMPLETED', label: 'Picked up / completed' },
          { value: 'CANCELLED', label: 'Cancelled orders' },
        ]}
        onChange={value => { setStatusFilter(value); setPage(0) }}
      /></div>
      {!entries.length && <Empty title="No customers found"/>}
      {entries.length > 0 && <><div className="desktop-table"><table><thead><tr><th>Customer</th><th>Mobile</th><th>Company</th><th>Order status</th><th className="align-end">Orders</th><th className="align-end">Contact</th></tr></thead><tbody>
      {entries.slice(page * pageSize, page * pageSize + pageSize).map(customer => <tr key={customer.id}><td><Link className="order-link" to={'/admin/customers/' + customer.id}>{customer.name}</Link></td><td>{customer.mobile}</td><td>{customer.company || '—'}</td><td>{customerOrders(customer.id).some(order => orderStatus(order) === 'READY') ? <Badge value="READY"/> : customerOrders(customer.id).some(order => ['PENDING','ASSIGNED','WORKING'].includes(orderStatus(order))) ? <Badge value="WORKING"/> : customerOrders(customer.id).some(order => orderStatus(order) === 'PICKED_UP') ? <Badge value="PICKED_UP"/> : <span className="muted">—</span>}</td><td className="align-end">{customerOrders(customer.id).length}</td><td className="align-end"><span className="customer-row-actions"><a href={'tel:+91' + customer.mobile} aria-label={'Call ' + customer.name} title="Call"><PhoneIcon size={16}/></a><a href={'https://wa.me/91' + customer.mobile} target="_blank" rel="noreferrer" aria-label={'WhatsApp ' + customer.name} title="WhatsApp"><MessageCircle size={16}/></a></span></td></tr>)}
      </tbody></table></div><div className="mobile-list">{entries.slice(page * pageSize, page * pageSize + pageSize).map(customer => <Link className="workload-row" key={customer.id} to={'/admin/customers/' + customer.id}><span className="tile-icon tone-teal"><UserRound size={18}/></span><span><strong>{customer.name}</strong><small>{customer.company || customer.mobile}</small></span><span className="customer-row-actions"><a href={'tel:+91' + customer.mobile} aria-label={'Call ' + customer.name} onClick={event => event.stopPropagation()}><PhoneIcon size={16}/></a><a href={'https://wa.me/91' + customer.mobile} target="_blank" rel="noreferrer" aria-label={'WhatsApp ' + customer.name} onClick={event => event.stopPropagation()}><MessageCircle size={16}/></a></span></Link>)}</div></>}
      <Pagination count={entries.length} page={page} size={pageSize} setPage={setPage}/>
    </Panel></>
}
function CustomerDialog({ customer, customers, onClose, onSaved }: { customer?: Customer; customers: Customer[]; onClose: () => void; onSaved: (id: string) => void }) {
  const { userId } = useSession()
  const toast = useToast()
  const [error, setError] = useState('')
  const [duplicate, setDuplicate] = useState<Customer>()
  const running = useRef(false)
  const form = useForm<z.input<typeof customerSchema>>({ resolver: zodResolver(customerSchema), defaultValues: customer ?? { name: '', company: '', mobile: '', address: '' } })
  const { errors, isSubmitting } = form.formState
  return <Dialog title={customer ? 'Edit customer' : 'Add customer'} busy={isSubmitting} onClose={onClose}>
    <form className="stack" noValidate onSubmit={form.handleSubmit(async data => {
      if (running.current) return
      const found = customers.find(entry => entry.mobile === data.mobile && entry.id !== customer?.id)
      if (found) { setDuplicate(found); form.setError('mobile', { message: 'This mobile number is already in use.' }); return }
      running.current = true; setError(''); setDuplicate(undefined)
      try { const saved = await services.execute(userId, { type: 'customer', id: customer?.id, data }); toast(customer ? 'Customer updated.' : 'Customer added.'); if (saved) onSaved(saved) }
      catch (error) { setError(messageFor(error)) } finally { running.current = false }
    })}>
      <Field title="Name" error={errors.name?.message}><input autoComplete="name" {...form.register('name')}/></Field>
      <Field title="Mobile number" error={errors.mobile?.message}><Phone registration={form.register('mobile')}/></Field>
      {duplicate && <button type="button" className="btn" onClick={() => onSaved(duplicate.id)}>Open {duplicate.name}</button>}
      <Field title="Company" error={errors.company?.message}><input {...form.register('company')} placeholder="Optional"/></Field>
      <Field title="Address" error={errors.address?.message}><textarea rows={2} {...form.register('address')} placeholder="Optional"/></Field>
      <InlineError>{error}</InlineError><div className="dialog-actions"><button type="button" className="btn" disabled={isSubmitting} onClick={onClose}>Cancel</button><Submit busy={isSubmitting}>{customer ? 'Save changes' : 'Add customer'}</Submit></div>
    </form>
  </Dialog>
}

export function Workshops({ detail = false }: { detail?: boolean }) {
  const { id } = useParams()
  const query = useAdmin()
  const { userId } = useSession()
  const toast = useToast()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const term = useDebounced(search).trim().toLowerCase()
  const [show, setShow] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const [resetPassword, setResetPassword] = useState(false)
  const [workshopView, setWorkshopView] = useState<'ALL' | 'ACTIVE' | 'INACTIVE' | 'BUSY' | 'FREE'>('ALL')
  const [jobStage, setJobStage] = useState('')
  if (query.isPending) return <Loading/>
  if (query.isError) return <QueryError retry={() => void query.refetch()}/>
  const data = query.data
  const workloads = computeWorkshopWorkloads(data)
  const workshop = data.workshops.find(workshop => workshop.id === id)
  if (detail && !workshop) return <Missing to="/admin/workshops" action="Back to workshops"/>
  const entries = data.workshops
    .filter(w => [w.name, w.contact, w.mobile].some(value => value.toLowerCase().includes(term)))
    .filter(w => workshopView === 'ACTIVE' ? w.active : workshopView === 'INACTIVE' ? !w.active : true)
    .sort((a, b) => {
      const loadA = workloads.get(a.id)?.activeTotal ?? 0
      const loadB = workloads.get(b.id)?.activeTotal ?? 0
      if (workshopView === 'BUSY') return loadB - loadA || a.name.localeCompare(b.name)
      if (workshopView === 'FREE') return loadA - loadB || a.name.localeCompare(b.name)
      return a.name.localeCompare(b.name)
    })
  const jobs = data.orders.flatMap(order => order.jobs.map(job => ({ ...job, orderId: order.id, orderNumber: order.number })))
  const onSaved = (record: string) => { setShow(false); navigate('/admin/workshops/' + record) }
  if (workshop) {
    const load = workloads.get(workshop.id)
    const assigned = jobs.filter(job => job.workshopId === workshop.id)
    const filteredJobs = jobStage ? assigned.filter(job => job.status === jobStage) : assigned
    const history = data.history.filter(item => item.workshopId === workshop.id || item.previousWorkshop === workshop.id).reverse()
    return <><Heading title={workshop.name} icon={<Factory size={20}/>} back={{ to: '/admin/workshops', name: 'Workshops' }}>
      <a className="btn" href={'tel:+91' + workshop.mobile}><PhoneIcon size={16}/> Call</a><a className="btn" href={'https://wa.me/91' + workshop.mobile} target="_blank" rel="noreferrer"><MessageCircle size={16}/> WhatsApp</a><button className="btn" onClick={() => setShow(true)}><Pencil size={16}/> Edit workshop</button><button className={'btn ' + (workshop.active ? 'delete' : 'primary')} onClick={() => setConfirm(true)}>{workshop.active ? 'Deactivate' : 'Activate'}</button><button className="btn ghost delete" onClick={() => setDeleteConfirm(true)}><Trash2 size={16}/> Delete</button>
    </Heading><div className="stack">
      <div className="workshop-counts panel panel-body">
        <div><strong>{load?.assigned ?? 0}</strong><small>Assigned</small></div>
        <div><strong>{load?.working ?? 0}</strong><small>Working</small></div>
        <div><strong>{load?.ready ?? 0}</strong><small>Ready</small></div>
        <div><strong>{load?.completed ?? 0}</strong><small>Picked up</small></div>
      </div>
      <Panel title="Workshop details" action={<Badge value={workshop.active ? 'ACTIVE' : 'INACTIVE'}/>}>
        <dl className="facts panel-body"><div><dt>Contact person</dt><dd>{workshop.contact}</dd></div><div><dt>Mobile</dt><dd>{workshop.mobile}</dd></div><div><dt>Login email</dt><dd>{workshop.email}</dd></div><div><dt>Address</dt><dd>{workshop.address || '—'}</dd></div></dl>
        <div className="panel-body"><button className="btn" onClick={() => setResetPassword(true)}>Reset demo password</button></div>
      </Panel>
      <Panel
        title={'Assigned jobs (' + filteredJobs.length + ')'}
        action={<FilterButtons label="Filter workshop jobs" value={jobStage} allLabel="All" options={['ASSIGNED', 'WORKING', 'READY', 'PICKED_UP'].map(s => ({ value: s, label: label(s) }))} onChange={setJobStage}/>}
      >
        {filteredJobs.length ? <div className="record-list">{filteredJobs.map(job => <Link className="record-row" key={job.id} to={'/admin/orders/' + job.orderId}><div><strong>{job.number} · {job.product}</strong><small>Qty {job.quantity}{job.material ? ' · ' + job.material : ''}</small></div><Badge value={job.status}/></Link>)}</div> : <Empty title="No matching jobs"/>}
      </Panel>
      <Panel title="Assignment history">{history.length ? <div className="record-list">{history.map(item => <Link className="record-row" key={item.id} to={'/admin/orders/' + item.orderId}><div><strong>{item.action}</strong><small>{item.reason || item.actor}</small></div><small>{new Date(item.at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}</small></Link>)}</div> : <Empty title="No assignments recorded"/>}</Panel>
    </div>{show && <WorkshopDialog workshop={workshop} onClose={() => setShow(false)} onSaved={onSaved}/>}
    {resetPassword && <Confirm title="Reset the workshop demo password?" detail={'The workshop can sign in with ' + defaultDemoPassword + ' after the reset.'} confirm="Reset password" onClose={() => setResetPassword(false)} onConfirm={async () => {
      await services.execute(userId, { type: 'resetWorkshopPassword', workshopId: workshop.id }); toast('Workshop demo password reset.')
    }}/>}
    {confirm && <Confirm title={(workshop.active ? 'Deactivate' : 'Activate') + ' workshop?'} confirm={workshop.active ? 'Deactivate' : 'Activate'} danger={workshop.active} onClose={() => setConfirm(false)} onConfirm={async () => {
      await services.execute(userId, { type: 'workshop', id: workshop.id, data: { ...workshop, active: !workshop.active } }); toast('Workshop updated.')
    }}/>}
    {deleteConfirm && <Confirm title={'Delete ' + workshop.name + '?'} detail="This permanently removes the workshop and its login access. Active jobs must be reassigned first." confirm="Delete workshop" danger onClose={() => setDeleteConfirm(false)} onConfirm={async () => {
      await services.execute(userId, { type: 'deleteWorkshop', workshopId: workshop.id }); toast('Workshop deleted.'); navigate('/admin/workshops', { replace: true })
    }}/>}</>
  }
  return <><Heading title="Workshops" icon={<Factory size={20}/>}><button className="btn primary" onClick={() => setShow(true)}><Plus size={17}/> Add workshop</button></Heading>
    <Panel className="stack">
      <div className="filter-bar customer-filters">
        <SearchBox placeholder="Search workshops" value={search} setValue={setSearch}/>
        <FilterButtons
          label="Filter workshops"
          value={workshopView}
          options={[
            { value: 'ALL', label: 'All (A–Z)' },
            { value: 'ACTIVE', label: 'Active' },
            { value: 'INACTIVE', label: 'Inactive' },
            { value: 'BUSY', label: 'Most busy' },
            { value: 'FREE', label: 'Least busy' },
          ]}
          onChange={setWorkshopView}
        />
      </div>
    </Panel>
    {entries.length ? <div className="card-grid" style={{ marginTop: '.85rem' }}>{entries.map(workshop => {
      const load = workloads.get(workshop.id)
      const initial = workshop.name.trim()[0]?.toUpperCase() ?? 'W'
      return <Link className="panel workshop-card" to={'/admin/workshops/' + workshop.id} key={workshop.id}>
        <div className="job-title"><span className="tile-icon tone-teal strong">{initial}</span><div><h3>{workshop.name}</h3><small>{workshop.contact} · {workshop.mobile}</small></div><Badge value={workshop.active ? 'ACTIVE' : 'INACTIVE'}/></div>
        <div className="workshop-counts">
          <div><strong>{load?.assigned ?? 0}</strong><small>Assigned</small></div>
          <div><strong>{load?.working ?? 0}</strong><small>Working</small></div>
          <div><strong>{load?.ready ?? 0}</strong><small>Ready</small></div>
          <div><strong>{load?.completed ?? 0}</strong><small>Done</small></div>
        </div>
        <div className="workshop-card-footer">
          <strong>{load?.activeTotal ?? 0} active jobs</strong>
          {load && load.overdue > 0 && <span className="overdue">{load.overdue} overdue</span>}
        </div>
      </Link>
    })}</div> : <Empty title="No workshops found"/>}
    {show && <WorkshopDialog onClose={() => setShow(false)} onSaved={onSaved}/>}</>
}
function WorkshopDialog({ workshop, onClose, onSaved }: { workshop?: Workshop; onClose: () => void; onSaved: (id: string) => void }) {
  const { userId } = useSession()
  const toast = useToast()
  const [error, setError] = useState('')
  const [password, setPassword] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const running = useRef(false)
  const form = useForm<z.input<typeof workshopSchema>>({ resolver: zodResolver(workshopSchema), defaultValues: workshop ?? { name: '', contact: '', email: '', mobile: '', address: '', active: true } })
  const { errors, isSubmitting } = form.formState
  return <Dialog title={workshop ? 'Edit workshop' : 'Add workshop'} busy={isSubmitting} onClose={onClose}>
    <form className="stack" noValidate onSubmit={form.handleSubmit(async data => {
      if (running.current) return
      const trimmedPassword = password.trim()
      if (!workshop || trimmedPassword) {
        const checked = workshopPasswordSchema.safeParse(trimmedPassword)
        if (!checked.success) {
          setPasswordError(checked.error.issues[0]?.message ?? 'Enter a valid password.')
          return
        }
      }
      running.current = true; setError(''); setPasswordError('')
      try {
        const saved = await services.execute(userId, { type: 'workshop', id: workshop?.id, data, password: trimmedPassword || undefined })
        toast(workshop ? 'Workshop updated.' : 'Workshop added with custom login credentials.')
        if (saved) onSaved(saved)
      }
      catch (error) { setError(messageFor(error)) } finally { running.current = false }
    })}>
      <Field title="Workshop name" error={errors.name?.message}><input {...form.register('name')}/></Field>
      <Field title="Contact person" error={errors.contact?.message}><input {...form.register('contact')}/></Field>
      <Field title="Mobile number" error={errors.mobile?.message}><Phone registration={form.register('mobile')}/></Field>
      <Field title="Login email" error={errors.email?.message}><input type="email" autoComplete="off" {...form.register('email')}/></Field>
      <div className="actions" style={{ alignItems: 'flex-end' }}>
        <Field title={workshop ? 'New login password (optional)' : 'Login password'} error={passwordError} className="span-all">
          <input
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            value={password}
            onChange={event => { setPassword(event.target.value); setPasswordError('') }}
            placeholder={workshop ? 'Leave blank to keep current password' : 'Min 8 chars, letters & numbers'}
          />
        </Field>
        <button type="button" className="btn icon" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(v => !v)}>
          {showPassword ? <EyeOff size={17}/> : <Eye size={17}/>}
        </button>
      </div>
      <Field title="Address" error={errors.address?.message}><textarea rows={2} {...form.register('address')} placeholder="Optional"/></Field>
      <InlineError>{error}</InlineError><div className="dialog-actions"><button type="button" className="btn" disabled={isSubmitting} onClick={onClose}>Cancel</button><Submit busy={isSubmitting}>{workshop ? 'Save changes' : 'Add workshop'}</Submit></div>
    </form>
  </Dialog>
}

