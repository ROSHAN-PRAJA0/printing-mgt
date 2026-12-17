import { cloneElement, forwardRef, useEffect, useId, useRef, useState, type FormEvent, type ReactElement, type ReactNode, type HTMLAttributes } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, CircleAlert, FileSearch, LoaderCircle, PackageOpen, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import { label, messageFor } from '../domain/rules'

export function Heading({ title, icon, children, back }: { title: string; icon?: ReactNode; children?: ReactNode; back?: { to: string; name: string } }) {
  return <><div className="page-head">{back && <Link className="back-link" to={back.to}><ChevronLeft size={16}/>{back.name}</Link>}
    <div className="heading-row"><div className="actions">{icon && <span className="tile-icon tone-teal">{icon}</span>}<h1>{title}</h1></div>{children && <div className="actions">{children}</div>}</div>
  </div></>
}
export function Badge({ value }: { value: string }) {
  return <span className={'badge status-' + value.toLowerCase()}><span className="status-dot"/>{label(value)}</span>
}
export function Panel({ title, action, children, className = '' }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  const titleId = useId()
  return <section aria-labelledby={title ? titleId : undefined} className={'panel ' + className}>{(title || action) && <header className="panel-head">{title && <h2 id={titleId}>{title}</h2>}{action}</header>}{children}</section>
}
export function Empty({ title = 'Nothing to show yet', detail, children }: { title?: string; detail?: string; children?: ReactNode }) {
  return <div className="empty"><span className="empty-icon"><PackageOpen size={23}/></span><h2>{title}</h2>{detail && <p>{detail}</p>}{children}</div>
}
export function Loading() {
  return <div role="status" aria-label="Loading" className="skeleton-group"><div/><div/><div/></div>
}
export function QueryError({ retry }: { retry: () => void }) {
  return <div className="empty" role="alert"><CircleAlert size={25}/><h2>Couldn’t load this page</h2><button className="btn" onClick={retry}>Try again</button></div>
}
export function Missing({ title = 'Record not found', to = '/', action = 'Go home' }: { title?: string; to?: string; action?: string }) {
  return <div className="empty missing"><FileSearch size={28}/><h1>{title}</h1><Link className="btn primary" to={to}>{action}</Link></div>
}
type FieldAttributes = { id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }
export function Field({ title, error, children, className = '' }: { title: string; error?: string; children: ReactElement<FieldAttributes>; className?: string }) {
  const id = useId()
  const errorId = id + '-error'
  return <div className={'field ' + className}><label htmlFor={id}>{title}</label>{cloneElement(children, {
    id, 'aria-describedby': error ? errorId : undefined, 'aria-invalid': Boolean(error),
  })}{error && <small className="field-error" id={errorId}>{error}</small>}</div>
}
export const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(function Select({ children, ...props }, ref) {
  return <span className="select"><select ref={ref} {...props}>{children}</select><ChevronDown size={15} aria-hidden="true"/></span>
})
export function SearchBox({ value, setValue, placeholder }: { value: string; setValue: (value: string) => void; placeholder: string }) {
  return <label className="search-box"><Search size={17} aria-hidden="true"/><input aria-label={placeholder} placeholder={placeholder} type="search" value={value} onChange={event => setValue(event.target.value)}/></label>
}
export function Pagination({ count, page, setPage, size = 20 }: { count: number; page: number; setPage: (page: number) => void; size?: number }) {
  const pages = Math.ceil(count / size)
  if (!count) return null
  return <div className="pagination"><span>Showing {page * size + 1}–{Math.min((page + 1) * size, count)} of {count}</span>{pages > 1 && <div className="actions"><button className="btn icon" aria-label="Previous page" disabled={!page} onClick={() => setPage(page - 1)}><ChevronLeft size={17}/></button><span>{page + 1} / {pages}</span><button className="btn icon" aria-label="Next page" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}><ChevronRight size={17}/></button></div>}</div>
}
export function Dialog({ title, onClose, children, className = '', busy = false }: { title: string; onClose: () => void; children: ReactNode; className?: string; busy?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const element = ref.current
    element?.showModal()
    return () => { element?.close() }
  }, [])
  return <dialog ref={ref} aria-labelledby={id} className={'dialog ' + className} onCancel={event => { event.preventDefault(); if (!busy) onClose() }}>
    <div className="dialog-body"><h2 id={id}>{title}</h2>{children}</div>
  </dialog>
}
export function Confirm({ title, detail, onClose, confirm, onConfirm, reason = false, danger = false }: {
  title: string; detail?: string; onClose: () => void; confirm: string; onConfirm: (reason: string) => Promise<unknown> | void; reason?: boolean; danger?: boolean
}) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const running = useRef(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (running.current) return
    if (reason && !note.trim()) { setError('Enter a reason.'); return }
    running.current = true
    setBusy(true)
    setError('')
    try { await onConfirm(note); onClose() }
    catch (error) { setError(messageFor(error)) }
    finally { running.current = false; setBusy(false) }
  }
  return <Dialog title={title} busy={busy} onClose={onClose}><form onSubmit={submit}>
    {detail && <p className="muted dialog-copy">{detail}</p>}{reason && <Field title="Reason"><textarea value={note} onChange={event => setNote(event.target.value)} maxLength={300} rows={3}/></Field>}
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="dialog-actions"><button type="button" className="btn" disabled={busy} onClick={onClose}>Cancel</button><Submit busy={busy} className={danger ? 'danger' : 'primary'}>{confirm}</Submit></div>
  </form></Dialog>
}
export function Submit({ busy, disabled = false, children, className = 'primary' }: { busy: boolean; disabled?: boolean; children: ReactNode; className?: string }) {
  return <button type="submit" className={'btn ' + className} disabled={busy || disabled}>{busy && <LoaderCircle className="spin" size={16}/>} {children}</button>
}
export function Stat({ title, value, icon, to, tone = 'teal', detail }: { title: string; value: ReactNode; icon: ReactNode; to: string; tone?: string; detail?: string }) {
  return <Link className="stat panel" to={to}><div className="stat-top"><span className="stat-top-main"><span className={'tile-icon tone-' + tone}>{icon}</span><span className="stat-label">{title}</span></span><ChevronRight className="stat-arrow" size={15}/></div><strong>{value}</strong>{detail && <small>{detail}</small>}</Link>
}
export function InlineError({ children, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return children ? <p className="inline-error" role="alert" {...props}>{children}</p> : null
}

