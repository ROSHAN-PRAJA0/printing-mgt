import type { Command } from '../repository'
import { defaultDemoPassword } from '../../domain/models'
import type { Artwork, History, Job, Order, Payment, State, Status, User } from '../../domain/models'
import { activeJobs, balance, customerSchema, fail, hash, hashPassword, orderSchema, orderStatus, orderTotal, paymentSchema, profileSchema, settingsSchema, token, toPaise, validated, workshopPasswordSchema, workshopSchema } from '../../domain/rules'

const transitions = { start: ['ASSIGNED', 'WORKING'], ready: ['WORKING', 'READY'], reopen: ['READY', 'WORKING'] } as const
const requiredReason = (reason?: string) => reason?.trim().slice(0, 300) || fail('Enter a reason for this change.')
type Dependencies = { checkFile(file: Artwork): Promise<void>; newId(): string }

export async function applyCommand(data: State, user: User, command: Command, { checkFile, newId }: Dependencies): Promise<string | undefined> {
  const workshopUser = user.role === 'workshop'
  if (workshopUser && !['job', 'readNotice', 'profile'].includes(command.type)) fail('You do not have permission for this action.')
  const at = new Date().toISOString()
  const orderById = (id: string) => data.orders.find(order => order.id === id) ?? fail('Order not found.')
  const findWorkshop = (id: string) => data.workshops.find(workshop => workshop.id === id) ?? fail('Workshop not found.')
  const activeWorkshop = (id: string) => {
    if (!findWorkshop(id).active) fail('Choose an active workshop.')
  }
  const history = (order: Order, action: string, details: Partial<History> = {}) => {
    data.history.push({ id: newId(), orderId: order.id, action, at, actor: user.name, ...details })
  }
  const notify = (recipient: string, message: string, href: string) => {
    data.notices.push({ id: newId(), recipient, message, href, at })
  }
  const adminNotice = (order: Order, message: string) => notify('admin', message, '/admin/orders/' + order.id)
  const workshopNotice = (job: Job, message: string) => {
    if (job.workshopId) notify(job.workshopId, job.number + ' ' + message, '/workshop/jobs/' + job.id)
  }
  const updateStatus = (order: Order, before: Status) => {
    const after = orderStatus(order)
    order.version += 1
    if (after !== before) {
      history(order, 'Order status updated', { from: before, to: after })
      if (after === 'READY') adminNotice(order, order.number + ' is ready for pickup.')
    }
  }
  const checkFinancials = (order: Order) => {
    if (balance(order, data.payments).outstanding < 0) fail('Resolve the excess payment in the ledger before making this change.')
  }
  const payment = (order: Order, values: Omit<Payment, 'id' | 'orderId' | 'actor' | 'at'>) => {
    const entry = { id: newId(), orderId: order.id, actor: user.name, at, ...values }
    data.payments.push(entry)
    history(order, values.reverses ? 'Payment reversed' : 'Payment recorded', { reason: values.reference || undefined })
    return entry.id
  }
  const idempotent = async (key: string, work: () => Promise<string>) => {
    const lookup = user.id + ':' + key
    const fingerprint = JSON.stringify(command)
    const request = data.requests[lookup]
    if (request) return request.fingerprint === fingerprint ? request.id : fail('This submission has changed. Submit it again.')
    const id = await work()
    data.requests[lookup] = { id, fingerprint }
    return id
  }

  switch (command.type) {
    case 'customer': {
      const values = validated(customerSchema, command.data)
      const duplicate = data.customers.find(customer => customer.mobile === values.mobile && customer.id !== command.id)
      if (duplicate) fail('This mobile belongs to ' + duplicate.name + '. Select their existing record.')
      const existing = command.id ? data.customers.find(customer => customer.id === command.id) ?? fail('Customer not found.') : null
      if (existing) { Object.assign(existing, values); return existing.id }
      const id = newId()
      data.customers.push({ id, ...values })
      return id
    }
    case 'workshop': {
      const values = validated(workshopSchema, command.data)
      const existing = command.id ? findWorkshop(command.id) : null
      if (data.workshops.some(workshop => workshop.id !== command.id && workshop.name.toLowerCase() === values.name.toLowerCase())) fail('A workshop already uses this name.')
      if (data.users.some(item => item.email === values.email && (!command.id || item.workshopId !== command.id))) fail('This email is already used by another account.')
      if (existing && !values.active && data.orders.some(order => order.jobs.some(job => job.workshopId === existing.id && ['ASSIGNED', 'WORKING', 'READY'].includes(job.status)))) {
        fail('Reassign or resolve active jobs before deactivating this workshop.')
      }
      const rawPassword = command.password?.trim()
      const hashedPassword = rawPassword ? await hashPassword(validated(workshopPasswordSchema, rawPassword)) : undefined
      const id = existing?.id ?? newId()
      if (existing) Object.assign(existing, values)
      else data.workshops.push({ id, ...values })
      const member = data.users.find(item => item.workshopId === id)
      if (member) {
        Object.assign(member, { name: values.contact, email: values.email })
        if (hashedPassword) member.password = hashedPassword
      } else {
        data.users.push({ id: newId(), name: values.contact, email: values.email, role: 'workshop', workshopId: id, password: hashedPassword ?? defaultDemoPassword })
      }
      return id
    }
    case 'resetWorkshopPassword': {
      const workshop = findWorkshop(command.workshopId)
      const member = data.users.find(account => account.workshopId === workshop.id) ?? fail('Workshop account not found.')
      member.password = await hashPassword(defaultDemoPassword)
      return workshop.id
    }
    case 'deleteWorkshop': {
      const workshop = findWorkshop(command.workshopId)
      const hasActive = data.orders.some(order =>
        order.jobs.some(job => job.workshopId === workshop.id && ['ASSIGNED', 'WORKING', 'READY'].includes(job.status)),
      )
      if (hasActive) fail('Reassign or complete active jobs before deleting this workshop.')
      data.workshops = data.workshops.filter(item => item.id !== workshop.id)
      data.users = data.users.filter(account => account.workshopId !== workshop.id)
      return workshop.id
    }
    case 'saveOrder': return idempotent(command.key, async () => {
      const values = validated(orderSchema, command.data)
      if (!data.customers.some(customer => customer.id === values.customerId)) fail('Select an existing customer.')
      const order = command.id ? orderById(command.id) : undefined
      if (order && order.version !== command.version) fail('This order changed in another view. Reload its details before editing.')
      if (order && ['PICKED_UP', 'CANCELLED'].includes(orderStatus(order))) fail('This order is closed.')
      const before = order ? orderStatus(order) : 'PENDING'
      const trackingToken = order?.token ?? token()
      const target: Order = order ?? { id: newId(), number: 'PF-' + String(data.nextOrder++).padStart(5, '0'), customerId: values.customerId,
        createdAt: at, dueDate: values.dueDate, jobs: [], version: 0, nextJob: 1, token: trackingToken, tokenHash: await hash(trackingToken) }
      if (!order) history(target, 'Order created', { to: 'PENDING' })
      const previous = target.jobs
      const retained = new Set<string>()
      const jobs: Job[] = []
      for (let index = 0; index < values.jobs.length; index++) {
        const { id, ...fields } = values.jobs[index]
        const old = id ? previous.find(job => job.id === id) ?? fail('A job no longer exists.') : null
        if (old && retained.has(old.id)) fail('A job appears more than once.')
        if (old) retained.add(old.id)
        if (old && old.status === 'CANCELLED') { jobs.push(old); continue }
        if (fields.workshopId && fields.workshopId !== old?.workshopId) activeWorkshop(fields.workshopId)
        if (old && fields.workshopId !== old.workshopId) fail('Use Reassign on the job to change its workshop.')
        if (old && ['WORKING', 'READY'].includes(old.status)) {
          const changedSpecs = ['product', 'width', 'height', 'unit', 'quantity', 'material', 'instructions'].some(key => {
            const field = key as keyof typeof fields
            return fields[field] !== old[field]
          })
          if (changedSpecs) fail('Production specifications are locked after the job starts.')
        }
        if (!data.settings.products.includes(fields.product) && fields.product !== old?.product) fail('Choose an available printing type.')
        const inputFiles = command.data.jobs[index].files
        const files = [...(old?.files ?? [])]
        if (inputFiles) {
          const keep = new Set(inputFiles.map(file => file.id))
          for (let i = 0; i < files.length; i++) {
            if (!files[i].removedAt && !keep.has(files[i].id)) files[i] = { ...files[i], removedAt: at }
          }
          for (const file of inputFiles) {
            if (!files.some(item => item.id === file.id)) { await checkFile(file); files.push(file) }
          }
        }
        const job: Job = {
          ...fields, id: old?.id ?? newId(), number: old?.number ?? target.number + '-' + String(target.nextJob++).padStart(2, '0'),
          status: old?.status ?? (fields.workshopId ? 'ASSIGNED' : 'PENDING'), files, startedAt: old?.startedAt, readyAt: old?.readyAt,
        }
        if (!old && fields.workshopId) {
          history(target, 'Workshop assigned', { jobId: job.id, from: 'PENDING', to: 'ASSIGNED', workshopId: job.workshopId })
          workshopNotice(job, 'was assigned to your workshop.')
        } else if (old && JSON.stringify(old.files) !== JSON.stringify(files)) {
          history(target, 'Artwork updated', { jobId: job.id })
          workshopNotice(job, 'has updated artwork.')
        }
        jobs.push(job)
      }
      if (previous.some(job => !retained.has(job.id))) fail('Use Cancel job to remove an existing job from production.')
      target.customerId = values.customerId
      const jobDueDates = jobs.filter(j => j.status !== 'CANCELLED' && j.dueDate).map(j => j.dueDate!).sort()
      target.dueDate = values.dueDate || jobDueDates[0] || ''
      target.jobs = jobs
      checkFinancials(target)
      if (values.advance > 0) {
        if (order) fail('Record additional payments in the payment ledger.')
        if (toPaise(values.advance) > orderTotal(target)) fail('The advance cannot exceed the order total.')
        payment(target, { amount: toPaise(values.advance), method: values.method, reference: values.reference })
      }
      if (order) history(target, 'Order edited')
      else data.orders.push(target)
      updateStatus(target, before)
      return target.id
    })
    case 'assign':
    case 'unassign':
    case 'job': {
      const order = data.orders.find(item => item.jobs.some(job => job.id === command.jobId)) ?? fail('Job not found.')
      const job = order.jobs.find(job => job.id === command.jobId)!
      if (workshopUser && job.workshopId !== user.workshopId) fail('This job is unavailable to your workshop.')
      const before = orderStatus(order)
      const from = job.status
      let details: Partial<History> = { jobId: job.id, from }
      let action: string
      if (command.type === 'unassign') {
        if (workshopUser) fail('You do not have permission for this action.')
        if (!job.workshopId || !['ASSIGNED', 'WORKING', 'READY'].includes(from)) fail('This job has no active workshop assignment to cancel.')
        const old = job.workshopId
        details = { ...details, reason: requiredReason(command.reason), previousWorkshop: old }
        delete job.startedAt
        delete job.readyAt
        notify(old, job.number + ' assignment was cancelled.', '/workshop/jobs')
        job.workshopId = ''
        job.status = 'PENDING'
        action = 'Workshop unassigned'
      } else if (command.type === 'assign') {
        if (!['PENDING', 'ASSIGNED', 'WORKING', 'READY'].includes(from) || !command.workshopId || command.workshopId === job.workshopId) fail('Choose a different active workshop for this job.')
        activeWorkshop(command.workshopId)
        const old = job.workshopId
        if (old) details = { ...details, reason: requiredReason(command.reason), previousWorkshop: old }
        if (from === 'WORKING' || from === 'READY') {
          if (!command.restart) fail('Confirm the production reset before reassigning.')
          delete job.startedAt
          delete job.readyAt
        }
        if (old) notify(old, job.number + ' was reassigned.', '/workshop/jobs')
        job.workshopId = command.workshopId
        job.status = 'ASSIGNED'
        details.workshopId = command.workshopId
        action = old ? 'Workshop reassigned' : 'Workshop assigned'
        workshopNotice(job, 'was assigned to your workshop.')
      } else if (command.action === 'cancel') {
        if (workshopUser || ['PICKED_UP', 'CANCELLED'].includes(from)) fail('This job cannot be cancelled.')
        details.reason = requiredReason(command.reason)
        job.status = 'CANCELLED'
        checkFinancials(order)
        action = 'Job cancelled'
        workshopNotice(job, 'was cancelled.')
      } else {
        const [expected, next] = transitions[command.action]
        if (from !== expected || !job.workshopId || (workshopUser && command.action === 'reopen')) fail('This production change is unavailable.')
        if (command.action === 'reopen') {
          details.reason = requiredReason(command.reason)
          delete job.readyAt
          job.startedAt = at
          action = 'Production reopened'
          workshopNotice(job, 'was reopened.')
        } else if (command.action === 'start') {
          job.startedAt = at
          action = 'Production started'
        } else {
          job.readyAt = at
          action = 'Job ready'
        }
        job.status = next
        adminNotice(order, job.number + (next === 'READY' ? ' is ready.' : ' is in production.'))
      }
      history(order, action, { ...details, to: job.status })
      updateStatus(order, before)
      return order.id
    }
    case 'pickup': {
      const order = orderById(command.orderId)
      if (orderStatus(order) !== 'READY') fail('All active jobs must be ready before pickup.')
      order.pickedUpAt = at
      order.pickedUpBy = user.id
      for (const job of activeJobs(order)) {
        job.status = 'PICKED_UP'
        history(order, 'Pickup confirmed', { jobId: job.id, from: 'READY', to: 'PICKED_UP' })
      }
      updateStatus(order, 'READY')
      return order.id
    }
    case 'cancel': {
      const order = orderById(command.orderId)
      const before = orderStatus(order)
      if (['PICKED_UP', 'CANCELLED'].includes(before)) fail('This order cannot be cancelled.')
      const reason = requiredReason(command.reason)
      if (balance(order, data.payments).received) fail('Reverse refunded payments in the ledger before cancelling.')
      for (const job of activeJobs(order)) {
        history(order, 'Job cancelled', { jobId: job.id, from: job.status, to: 'CANCELLED', reason })
        job.status = 'CANCELLED'
        workshopNotice(job, 'was cancelled.')
      }
      history(order, 'Order cancelled', { reason })
      updateStatus(order, before)
      return order.id
    }
    case 'payment': return idempotent(command.key, async () => {
      const order = orderById(command.orderId)
      const values = validated(paymentSchema, command)
      const amount = toPaise(values.amount)
      if (orderStatus(order) === 'CANCELLED' || amount > balance(order, data.payments).outstanding) fail('Payment cannot exceed the outstanding balance.')
      return payment(order, { ...values, amount })
    })
    case 'reverse': {
      const entry = data.payments.find(item => item.id === command.paymentId) ?? fail('Payment not found.')
      if (entry.amount <= 0 || data.payments.some(item => item.reverses === entry.id)) fail('This payment has already been reversed or cannot be reversed.')
      return payment(orderById(entry.orderId), { amount: -entry.amount, method: entry.method, reference: requiredReason(command.reason), reverses: entry.id })
    }
    case 'rotate': {
      const order = orderById(command.orderId)
      order.token = token()
      order.tokenHash = await hash(order.token)
      history(order, 'Tracking link replaced')
      return order.id
    }
    case 'readNotice': {
      const recipient = user.workshopId ?? 'admin'
      const notice = data.notices.find(item => item.id === command.id && item.recipient === recipient)
      if (notice) notice.readAt = at
      else if (command.id.startsWith('due:')) data.notices.push({ id: command.id, recipient, at, readAt: at, href: '', message: '' })
      return command.id
    }
    case 'settings': {
      const values = validated(settingsSchema, command.data)
      if (command.data.logo && command.data.logo.id !== data.settings.logo?.id) await checkFile(command.data.logo)
      data.settings = { ...values, products: [...new Set(values.products)], logo: command.data.logo }
      return undefined
    }
    case 'profile': {
      const values = validated(profileSchema, command)
      const account = data.users.find(item => item.id === user.id)!
      account.name = values.name
      if (values.password) account.password = values.password
      if (user.workshopId) {
        const workshop = findWorkshop(user.workshopId)
        const validatedContact = validated(workshopSchema, { ...workshop, contact: values.name, mobile: command.mobile ?? workshop.mobile, address: command.address ?? workshop.address })
        Object.assign(workshop, validatedContact)
      }
      return undefined
    }
    case 'reset': return fail('Reset must run through the data provider.')
  }
}

