import { useRef, useState, type FocusEvent } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useFieldArray, useForm, useWatch } from 'react-hook-form'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ClipboardList, Plus, Trash2 } from 'lucide-react'
import type { z } from 'zod'
import { ArtworkInput, useStagedArtwork } from '../components/artwork'
import { Confirm, Field, Heading, InlineError, Loading, Missing, Panel, QueryError, Select, Submit } from '../components/ui'
import { WorkshopPicker } from '../components/WorkshopPicker'
import { methods, units, type AdminData, type Artwork, type JobDraft, type Order } from '../domain/models'
import { customerSchema, dateKey, id, jobAmount, messageFor, money, normalizePhone, orderSchema, orderStatus, toPaise } from '../domain/rules'
import { services } from '../services/provider'
import { computeWorkshopWorkloads } from '../services/selectors'
import { useAdmin, useSession, useToast } from '../state/appStore'

type Values = z.input<typeof orderSchema>

const initialJob = (product: string): JobDraft => ({
  product,
  width: 0,
  height: 0,
  unit: 'ft',
  quantity: 1,
  material: '',
  pricing: 'area',
  billingUnit: 'ft',
  rate: 0,
  workshopRate: 0,
  instructions: '',
  workshopId: '',
  dueDate: '',
})

const selectZeroOnFocus = (event: FocusEvent<HTMLInputElement>) => {
  if (event.currentTarget.value === '0') event.currentTarget.select()
}

export function OrderFormRoute() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const query = useAdmin()
  if (query.isPending) return <Loading />
  if (query.isError) return <QueryError retry={() => void query.refetch()} />
  const order = query.data.orders.find((item) => item.id === id)
  if (id && !order) return <Missing to="/admin/orders" action="Back to orders" />
  if (order && ['PICKED_UP', 'CANCELLED'].includes(orderStatus(order))) {
    return <Missing title="This order is closed" to={'/admin/orders/' + order.id} action="View order" />
  }
  return <OrderForm key={id ?? 'new'} data={query.data} order={order} preselected={params.get('customer') ?? ''} />
}

function OrderForm({ data, order, preselected }: { data: AdminData; order?: Order; preselected: string }) {
  const navigate = useNavigate()
  const { userId } = useSession()
  const toast = useToast()
  const artwork = useStagedArtwork()
  const [error, setError] = useState('')
  const [removeAt, setRemoveAt] = useState<number>()
  const [uploads, setUploads] = useState(0)
  const [newCustomer, setNewCustomer] = useState(false)
  const [customerDetails, setCustomerDetails] = useState({ name: '', mobile: '', company: '', address: '' })
  const [customerError, setCustomerError] = useState('')
  const running = useRef(false)
  const version = useRef(order?.version)
  const attempt = useRef<{ payload: string; key: string }>()
  const today = dateKey()

  const [initial] = useState<Values>(() => ({
    customerId: order?.customerId ?? preselected,
    dueDate: order?.dueDate ?? '',
    jobs: order?.jobs.map((job) => ({ ...job, dueDate: job.dueDate ?? order.dueDate ?? '' })) ?? [
      initialJob(data.settings.products[0] ?? ''),
    ],
    advance: 0,
    method: 'Cash',
    reference: '',
  }))

  const form = useForm<Values>({ resolver: zodResolver(orderSchema), defaultValues: initial })
  const { errors, isSubmitting } = form.formState
  const jobs = useFieldArray({ control: form.control, name: 'jobs', keyName: 'rowKey' })
  const values = useWatch({ control: form.control, name: 'jobs' })
  const watchedAdvance = useWatch({ control: form.control, name: 'advance' }) ?? 0
  const [files, setFiles] = useState<Artwork[][]>(() =>
    order?.jobs.map((job) => job.files.filter((file) => !file.removedAt)) ?? [[]],
  )
  const back = order ? '/admin/orders/' + order.id : '/admin/orders'
  const busy = isSubmitting || uploads > 0

  const total = values.reduce((sum, job, index) => {
    if (order?.jobs[index]?.status === 'CANCELLED') return sum
    try {
      return sum + jobAmount(job)
    } catch {
      return sum
    }
  }, 0)
  const safeTotal = Number.isSafeInteger(total) ? total : 0
  const workshopTotal = values.reduce((sum, job, index) => {
    if (order?.jobs[index]?.status === 'CANCELLED') return sum
    try {
      return sum + jobAmount({ ...job, rate: job.workshopRate ?? 0 })
    } catch {
      return sum
    }
  }, 0)
  const safeWorkshopTotal = Number.isSafeInteger(workshopTotal) ? workshopTotal : 0
  const advancePaise = toPaise(Number.isFinite(watchedAdvance) ? Math.max(0, watchedAdvance) : 0)

  const workloads = computeWorkshopWorkloads(data)
  const filteredCustomers = [...data.customers].sort((a, b) => a.name.localeCompare(b.name))
  const matchedCustomer =
    newCustomer && customerDetails.mobile.length === 10
      ? data.customers.find((customer) => customer.mobile === customerDetails.mobile)
      : undefined

  const handleMobileChange = (raw: string) => {
    const mobile = normalizePhone(raw)
    setCustomerError('')
    const found = mobile.length === 10 ? data.customers.find((customer) => customer.mobile === mobile) : undefined
    if (found) {
      setCustomerDetails({
        name: found.name,
        mobile: found.mobile,
        company: found.company,
        address: found.address,
      })
    } else {
      setCustomerDetails((prev) => ({ ...prev, mobile }))
    }
  }

  const append = () => {
    jobs.append(initialJob(data.settings.products[0] ?? ''))
    setFiles((previous) => [...previous, []])
  }

  const remove = async (index: number) => {
    await Promise.all(files[index].map((file) => artwork.discard(file.id)))
    jobs.remove(index)
    setFiles((previous) => previous.filter((_, slot) => slot !== index))
  }

  const submit = form.handleSubmit(
    async (content) => {
      if (running.current || uploads) return
      for (let i = 0; i < content.jobs.length; i++) {
        const jobDue = content.jobs[i].dueDate ?? ''
        const prevDue = order?.jobs[i]?.dueDate ?? order?.dueDate ?? ''
        if (jobDue && jobDue < today && jobDue !== prevDue) {
          form.setError(`jobs.${i}.dueDate`, { message: 'Expected delivery date cannot be in the past.' })
          toast('Expected delivery date cannot be in the past.', true)
          return
        }
      }
      if (toPaise(content.advance) > safeTotal) {
        form.setError('advance', { message: 'Advance cannot exceed the order total.' })
        toast('Advance cannot exceed the order total.', true)
        return
      }
      running.current = true
      setError('')
      try {
        let customerId = content.customerId
        if (!order && newCustomer) {
          if (matchedCustomer) {
            customerId = matchedCustomer.id
          } else {
            const checked = customerSchema.safeParse({
              ...customerDetails,
              mobile: normalizePhone(customerDetails.mobile),
            })
            if (!checked.success) {
              const msg = checked.error.issues[0]?.message ?? 'Enter valid customer details.'
              setCustomerError(msg)
              toast(msg, true)
              return
            }
            const existing = data.customers.find((customer) => customer.mobile === checked.data.mobile)
            if (existing) customerId = existing.id
            else {
              const created = await services.execute(userId, { type: 'customer', data: checked.data })
              if (!created) throw new Error('Could not save customer.')
              customerId = created
            }
          }
        }
        const jobDueDates = content.jobs
          .filter((_, idx) => order?.jobs[idx]?.status !== 'CANCELLED')
          .map((j) => j.dueDate ?? '')
          .filter(Boolean)
          .sort()
        const draft = {
          ...content,
          customerId,
          dueDate: jobDueDates[0] ?? content.dueDate ?? '',
          jobs: content.jobs.map((job, index) => ({ ...job, files: files[index] })),
        }
        const payload = JSON.stringify(draft)
        if (attempt.current?.payload !== payload) attempt.current = { payload, key: id() }
        const saved = await services.execute(userId, {
          type: 'saveOrder',
          id: order?.id,
          version: version.current,
          key: attempt.current.key,
          data: draft,
        })
        toast(order ? 'Order updated.' : 'Order created.')
        navigate('/admin/orders/' + saved, { replace: true })
      } catch (err) {
        setError(messageFor(err))
      } finally {
        running.current = false
      }
    },
    () => {
      toast('Please fill in all required customer, dimension, and rate fields.', true)
    },
  )

  return (
    <>
      <Heading
        title={order ? 'Edit ' + order.number : 'Create order'}
        icon={<ClipboardList size={20} />}
        back={{ to: back, name: order ? order.number : 'Orders' }}
      />
      <form className="stack order-form" noValidate onSubmit={submit}>
        <Panel
          title="Customer details"
          action={
            !order && (
              <button
                type="button"
                className="text-link"
                onClick={() => {
                  const next = !newCustomer
                  setNewCustomer(next)
                  form.setValue('customerId', next ? 'new-customer' : '', { shouldValidate: true })
                  setCustomerError('')
                }}
              >
                {newCustomer ? 'Select existing customer' : '+ Add new customer'}
              </button>
            )
          }
        >
          <div className="panel-body form-grid">
            {!newCustomer ? (
              <Field title="Select existing customer" error={errors.customerId?.message} className="span-all">
                <Select {...form.register('customerId')}>
                  <option value="">Select a customer</option>
                  {filteredCustomers.map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      {customer.name} · {customer.mobile}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : (
              <div className="span-all form-grid">
                <Field title="Mobile number">
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={customerDetails.mobile}
                    onChange={(event) => handleMobileChange(event.target.value)}
                    placeholder="Enter 10-digit mobile first"
                  />
                </Field>
                <Field title="Customer name">
                  <input
                    value={customerDetails.name}
                    readOnly={Boolean(matchedCustomer)}
                    onChange={(event) => setCustomerDetails((value) => ({ ...value, name: event.target.value }))}
                    placeholder="Full name"
                  />
                </Field>
                <Field title="Company (optional)">
                  <input
                    value={customerDetails.company}
                    readOnly={Boolean(matchedCustomer)}
                    onChange={(event) => setCustomerDetails((value) => ({ ...value, company: event.target.value }))}
                    placeholder="Company name"
                  />
                </Field>
                <Field title="Address (optional)">
                  <input
                    value={customerDetails.address}
                    readOnly={Boolean(matchedCustomer)}
                    onChange={(event) => setCustomerDetails((value) => ({ ...value, address: event.target.value }))}
                    placeholder="Address"
                  />
                </Field>
                {matchedCustomer && (
                  <p className="muted small span-all">
                    Existing customer matched (<strong>{matchedCustomer.name}</strong>) — order will be linked to this
                    customer without creating a duplicate.
                  </p>
                )}
                {customerError && <p className="field-error span-all">{customerError}</p>}
              </div>
            )}
          </div>
        </Panel>

        {jobs.fields.map((row, index) => {
          const job = values[index]
          const prefix = ('jobs.' + index) as `jobs.${number}`
          const jobError = errors.jobs?.[index]
          const previous = order?.jobs.find((item) => item.id === row.id)
          if (previous?.status === 'CANCELLED') {
            return (
              <Panel key={row.rowKey} title={previous.number}>
                <div className="panel-body muted">{previous.product} · Cancelled</div>
              </Panel>
            )
          }
          const locked = previous?.status === 'WORKING' || previous?.status === 'READY'
          const productOptions = [...new Set([...data.settings.products, ...(previous ? [previous.product] : [])])]

          return (
            <Panel
              key={row.rowKey}
              title={'Job ' + (index + 1)}
              action={
                !previous &&
                jobs.fields.length > 1 && (
                  <button
                    type="button"
                    className="btn icon ghost delete"
                    aria-label={'Remove job ' + (index + 1)}
                    disabled={busy}
                    onClick={() => setRemoveAt(index)}
                  >
                    <Trash2 size={18} />
                  </button>
                )
              }
            >
              <div className="panel-body">
                <div className="form-grid job-form-grid">
                  <Field title="Printing type" error={jobError?.product?.message}>
                    <Select
                      {...form.register(`${prefix}.product`)}
                      aria-disabled={locked}
                      onChange={
                        locked
                          ? (event) => {
                              event.target.value = previous.product
                            }
                          : form.register(`${prefix}.product`).onChange
                      }
                    >
                      {productOptions.map((product) => (
                        <option key={product}>{product}</option>
                      ))}
                    </Select>
                  </Field>
                  <Field title="Quantity" error={jobError?.quantity?.message}>
                    <input
                      type="number"
                      min="1"
                      readOnly={locked}
                      onFocus={selectZeroOnFocus}
                      {...form.register(`${prefix}.quantity`, {
                        setValueAs: (v) => (v === '' ? 0 : Number(v)),
                      })}
                    />
                  </Field>
                  <Field title="Material" error={jobError?.material?.message}>
                    <input placeholder="Optional" readOnly={locked} {...form.register(`${prefix}.material`)} />
                  </Field>
                  <Field title="Width" error={jobError?.width?.message}>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      readOnly={locked}
                      onFocus={selectZeroOnFocus}
                      {...form.register(`${prefix}.width`, { setValueAs: (value) => (value === '' ? 0 : Number(value)) })}
                    />
                  </Field>
                  <Field title="Height" error={jobError?.height?.message}>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      readOnly={locked}
                      onFocus={selectZeroOnFocus}
                      {...form.register(`${prefix}.height`, { setValueAs: (value) => (value === '' ? 0 : Number(value)) })}
                    />
                  </Field>
                  <Field title="Dimension unit">
                    <Select
                      {...form.register(`${prefix}.unit`)}
                      aria-disabled={locked}
                      onChange={
                        locked
                          ? (event) => {
                              event.target.value = previous.unit
                            }
                          : form.register(`${prefix}.unit`).onChange
                      }
                    >
                      {units.map((unit) => (
                        <option key={unit}>{unit}</option>
                      ))}
                    </Select>
                  </Field>
                  <Field title="Pricing method">
                    <Select {...form.register(`${prefix}.pricing`)}>
                      <option value="area">By area</option>
                      <option value="quantity">By quantity</option>
                      <option value="fixed">Fixed total</option>
                    </Select>
                  </Field>
                  {job?.pricing === 'area' && (
                    <Field title="Billing unit">
                      <Select {...form.register(`${prefix}.billingUnit`)}>
                        {units.map((unit) => (
                          <option value={unit} key={unit}>
                            Square {unit}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  )}
                  <Field title={job?.pricing === 'fixed' ? 'Job total (INR)' : 'Rate (INR)'} error={jobError?.rate?.message}>
                    <input
                      type="number"
                      min="0"
                      step=".01"
                      onFocus={selectZeroOnFocus}
                      {...form.register(`${prefix}.rate`, { setValueAs: (value) => (value === '' ? 0 : Number(value)) })}
                    />
                  </Field>
                  <Field title="Workshop cost (INR)" error={jobError?.workshopRate?.message}>
                    <input
                      type="number"
                      min="0"
                      step=".01"
                      onFocus={selectZeroOnFocus}
                      {...form.register(`${prefix}.workshopRate`, {
                        setValueAs: (value) => (value === '' ? 0 : Number(value)),
                      })}
                    />
                  </Field>
                  <Field title="Expected delivery date (optional)" error={jobError?.dueDate?.message}>
                    <input type="date" min={today} {...form.register(`${prefix}.dueDate`)} />
                  </Field>
                  <div className="workshop-field-row ">
                    <Field title="Workshop" error={jobError?.workshopId?.message} className="workshop-field-main">
                      {previous ? (
                        <Select {...form.register(`${prefix}.workshopId`)}>
                          <option value={previous.workshopId}>
                            {data.workshops.find((workshop) => workshop.id === previous.workshopId)?.name ?? 'Unassigned'}
                          </option>
                        </Select>
                      ) : (
                        <WorkshopPicker
                          workshops={data.workshops.filter((workshop) => workshop.active)}
                          workloads={workloads}
                          value={job?.workshopId ?? ''}
                          onChange={(val) => form.setValue(`${prefix}.workshopId`, val)}
                        />
                      )}
                    </Field>
                    {!previous && job?.workshopId && (
                      <button
                        type="button"
                        className="btn"
                        onClick={() => form.setValue(`${prefix}.workshopId`, '')}
                      >
                        Assign later
                      </button>
                    )}
                  </div>
                  <Field title="Print instructions" className="span-all" error={jobError?.instructions?.message}>
                    <textarea rows={2} placeholder="Optional" readOnly={locked} {...form.register(`${prefix}.instructions`)} />
                  </Field>
                </div>

                <div className="job-artwork">
                  <h3>Artwork</h3>
                  <ArtworkInput
                    files={files[index] ?? []}
                    disabled={busy}
                    onAdd={async (selected) => {
                      setUploads((count) => count + 1)
                      try {
                        for (const file of selected) {
                          const item = await artwork.add(file)
                          setFiles((previousFiles) =>
                            previousFiles.map((list, slot) => (slot === index ? [...list, item] : list)),
                          )
                        }
                      } finally {
                        setUploads((count) => count - 1)
                      }
                    }}
                    onReplace={async (fileId, chosen) => {
                      setUploads((count) => count + 1)
                      try {
                        const item = await artwork.add(chosen)
                        await artwork.discard(fileId)
                        setFiles((previousFiles) =>
                          previousFiles.map((list, slot) =>
                            slot === index ? list.map((file) => (file.id === fileId ? item : file)) : list,
                          ),
                        )
                      } finally {
                        setUploads((count) => count - 1)
                      }
                    }}
                    onRemove={async (fileId) => {
                      await artwork.discard(fileId)
                      setFiles((previousFiles) =>
                        previousFiles.map((list, slot) =>
                          slot === index ? list.filter((file) => file.id !== fileId) : list,
                        ),
                      )
                    }}
                  />
                </div>
              </div>
            </Panel>
          )
        })}

        <button type="button" className="btn add-job" disabled={busy} onClick={append}>
          <Plus size={17} /> Add another job
        </button>

        <Panel title="Payment & order total" action={<strong className="total-value">{money(safeTotal)}</strong>}>
          {!order && (
            <div className="panel-body form-grid">
              <Field title="Advance paying now (INR)" error={errors.advance?.message}>
                <input
                  type="number"
                  min="0"
                  step=".01"
                  onFocus={selectZeroOnFocus}
                  {...form.register('advance', { setValueAs: (value) => (value === '' ? 0 : Number(value)) })}
                />
              </Field>
              {watchedAdvance > 0 && (
                <>
                  <Field title="Payment method">
                    <Select {...form.register('method')}>
                      {methods.map((method) => (
                        <option key={method}>{method}</option>
                      ))}
                    </Select>
                  </Field>
                  <Field title="Payment reference" error={errors.reference?.message}>
                    <input placeholder="Optional" {...form.register('reference')} />
                  </Field>
                </>
              )}
              <dl className="payment-totals span-all">
                <div>
                  <dt>Client total (to collect)</dt>
                  <dd>{money(safeTotal)}</dd>
                </div>
                <div>
                  <dt>Workshop cost</dt>
                  <dd>{money(safeWorkshopTotal)}</dd>
                </div>
                <div>
                  <dt>Estimated margin</dt>
                  <dd>{money(safeTotal - safeWorkshopTotal)}</dd>
                </div>
                <div>
                  <dt>Paying now</dt>
                  <dd>{money(advancePaise)}</dd>
                </div>
                <div>
                  <dt>Remaining from client</dt>
                  <dd>{money(Math.max(0, safeTotal - advancePaise))}</dd>
                </div>
              </dl>
            </div>
          )}
          <div className="panel-body form-footer">
            <InlineError>{error || errors.jobs?.message}</InlineError>
            <div className="actions">
              <Link className="btn" to={back}>
                Cancel
              </Link>
              <Submit busy={busy}>{order ? 'Save changes' : 'Create order'}</Submit>
            </div>
          </div>
        </Panel>
      </form>
      {removeAt !== undefined && (
        <Confirm
          title="Remove this job?"
          detail="This draft job and its uploaded files will be removed."
          onClose={() => setRemoveAt(undefined)}
          confirm="Remove job"
          danger
          onConfirm={() => remove(removeAt)}
        />
      )}
    </>
  )
}
