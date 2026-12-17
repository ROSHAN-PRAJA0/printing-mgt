import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CalendarDays, Check, Clock3, FileQuestion, Mail, MapPin, Phone, Printer } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { Brand } from '../components/layout'
import { Badge, Loading, Panel, QueryError } from '../components/ui'
import { services } from '../services/provider'
import { displayDate, readyCount } from '../domain/rules'

const stages = ['PENDING', 'WORKING', 'READY', 'PICKED_UP'] as const
const names: Record<typeof stages[number], string> = { PENDING: 'Order received', WORKING: 'In production', READY: 'Ready for pickup', PICKED_UP: 'Picked up' }
export function Tracking() {
  const { token = '' } = useParams()
  const query = useQuery({ queryKey: ['tracking', token], queryFn: () => services.track(token), refetchInterval: 12000 })
  const data = query.data
  const logo = useQuery({ queryKey: ['tracking-logo', token], queryFn: () => services.publicLogo(token), enabled: !!data }).data
  const [logoUrl, setLogoUrl] = useState('')
  useEffect(() => {
    if (!logo) { setLogoUrl(''); return }
    const url = URL.createObjectURL(logo)
    setLogoUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [logo])
  const stage = (data?.status === 'ASSIGNED' ? 'PENDING' : data?.status) as typeof stages[number]
  const position = stages.indexOf(stage)
  return <div className="public-shell">
    <header className="public-header">{data && logoUrl ? <img className="public-logo" src={logoUrl} alt={data.shop.name}/> : <Brand/>}</header>
    <main className="tracking-content" id="main-content">
      {query.isPending ? <Loading/> : query.isError ? <QueryError retry={() => void query.refetch()}/> : !data ?
        <Panel><div className="empty missing"><FileQuestion size={30}/><h1>Tracking link unavailable</h1><p>Ask the print shop for your current tracking link.</p></div></Panel> :
        <>
          <Panel className="tracking-summary">
            <div className="tracking-title"><div><p className="muted small">Order tracking</p><h1>{data.number}</h1></div><Badge value={data.status}/></div>
            <dl className="facts"><div><dt><CalendarDays size={15}/> Order date</dt><dd>{displayDate(data.createdAt)}</dd></div><div><dt><CalendarDays size={15}/> Expected delivery</dt><dd>{displayDate(data.dueDate)}</dd></div></dl>
          </Panel>
          <Panel title="Production progress"><div className="panel-body">
            {data.status === 'CANCELLED' ? <p className="inline-error">This order was cancelled. Contact the shop if you have questions.</p> : <ol className="tracking-timeline">
              {stages.map((status, index) => {
                const done = index < position || (index === position && status === 'PICKED_UP')
                const current = index === position
                const at = data.milestones[status]
                return <li className={done || current ? 'reached' : ''} key={status} aria-current={current ? 'step' : undefined}><span className="timeline-icon">{done ? <Check size={17}/> : <Clock3 size={17}/>}</span><div><strong>{names[status]}</strong><small>{done || current ? at ? displayDate(at) : current ? 'Current stage' : 'Complete' : 'Upcoming'}</small></div></li>
              })}
            </ol>}
          </div></Panel>
          <Panel title="Order items" action={<small className="muted">{readyCount(data.items)} of {data.items.filter(item => item.status !== 'CANCELLED').length} ready</small>}>
            <ul className="tracking-items">{data.items.map((item, index) => <li key={index}><span className="tile-icon tone-teal"><Printer size={18}/></span><span><strong>{item.product}</strong><small>Quantity {item.quantity}</small></span><Badge value={item.status}/></li>)}</ul>
          </Panel>
          <Panel title={data.shop.name}><div className="panel-body contact-panel">
            {data.shop.address && <p><MapPin size={17}/>{data.shop.address}</p>}
            <a className="btn primary" href={'tel:+91' + data.shop.phone}><Phone size={17}/> Contact shop</a>
            {data.shop.email && <a className="btn" href={'mailto:' + data.shop.email}><Mail size={17}/> Email shop</a>}
          </div></Panel>
        </>}
    </main>
  </div>
}

