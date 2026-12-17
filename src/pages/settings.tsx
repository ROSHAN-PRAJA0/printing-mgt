import { useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { LogOut, Settings as SettingsIcon, UserRound } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { ArtworkInput, useStagedArtwork } from '../components/artwork'
import { Confirm, Field, Heading, InlineError, Loading, QueryError, Panel, Submit } from '../components/ui'
import { useAdmin, useSession, useToast, useUser, useWorkshop } from '../state/appStore'
import { fail, messageFor, profileSchema } from '../domain/rules'
import { demoMode, services } from '../services/provider'
import { Phone } from './directory'
import type { Artwork, Settings as ShopSettings, User } from '../domain/models'

const shopForm = z.object({
  name: z.string().trim().min(1, 'Enter a business name.').max(100),
  phone: z.string().regex(/^[0-9]{10}$/, 'Enter a 10-digit mobile number.'),
  email: z.email('Enter a valid email address.'),
  address: z.string().trim().max(250),
  products: z.string().trim().min(1, 'Enter at least one printing type.').refine(value => value.split('\n').every(line => line.trim().length <= 100), 'Use up to 100 characters per printing type.'),
})
export function Settings() {
  const query = useAdmin()
  const user = useUser().data
  const { userId, setUserId } = useSession()
  const toast = useToast()
  const navigate = useNavigate()
  const [reset, setReset] = useState(false)
  if (query.isPending || !user) return <Loading/>
  if (query.isError) return <QueryError retry={() => void query.refetch()}/>
  return <><Heading title="Settings" icon={<SettingsIcon size={20}/>}/><div className="settings-grid">
    <ShopProfile initial={query.data.settings}/>
    <AccountProfile user={user}/>
    {demoMode && <Panel title="Demo data"><div className="panel-body"><p className="muted">Restore the original demo records and accounts. Uploaded artwork and changes in this browser will be removed.</p><button className="btn delete" onClick={() => setReset(true)}>Reset demo data</button></div></Panel>}
  </div>{reset && <Confirm title="Reset demo data?" detail="This removes changes and artwork saved in this browser." danger confirm="Reset demo data" onClose={() => setReset(false)} onConfirm={async () => {
    const newUser = await services.execute(userId, { type: 'reset' })
    if (newUser) setUserId(newUser)
    navigate('/admin/dashboard', { replace: true })
    toast('Demo data restored.')
  }}/>}</>
}
function ShopProfile({ initial }: { initial: ShopSettings }) {
  const { userId } = useSession()
  const toast = useToast()
  const files = useStagedArtwork()
  const [logo, setLogo] = useState<Artwork | undefined>(initial.logo)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const running = useRef(false)
  const form = useForm<z.input<typeof shopForm>>({ resolver: zodResolver(shopForm), defaultValues: { ...initial, products: initial.products.join('\n') } })
  const { errors, isSubmitting } = form.formState
  return <Panel title="Business profile"><form className="panel-body stack" noValidate onSubmit={form.handleSubmit(async values => {
    if (running.current || uploading) return
    running.current = true; setError('')
    try {
      await services.execute(userId, { type: 'settings', data: { ...values, logo, products: values.products.split('\n').map(value => value.trim()).filter(Boolean) } })
      toast('Business profile saved.')
    } catch (error) { setError(messageFor(error)) } finally { running.current = false }
  })}>
    <Field title="Business name" error={errors.name?.message}><input {...form.register('name')}/></Field>
    <Field title="Shop phone" error={errors.phone?.message}><Phone registration={form.register('phone')}/></Field>
    <Field title="Shop email" error={errors.email?.message}><input type="email" {...form.register('email')}/></Field>
    <Field title="Address" error={errors.address?.message}><textarea rows={2} {...form.register('address')}/></Field>
    <Field title="Printing types, one per line" error={errors.products?.message}><textarea rows={6} {...form.register('products')}/></Field>
    <dl className="facts"><div><dt>Currency</dt><dd>INR</dd></div><div><dt>Time zone</dt><dd>Asia/Kolkata</dd></div></dl>
    <div><h3>Shop logo</h3><ArtworkInput name="Upload logo" accept=".png,.jpg,.jpeg,.webp" multiple={false} disabled={isSubmitting || uploading} files={logo ? [logo] : []}
      onAdd={async ([file]) => {
        if (!/\.(png|jpe?g|webp)$/i.test(file.name)) fail('Choose a PNG, JPEG or WebP logo.')
        setUploading(true)
        try { const next = await files.add(file); if (logo) await files.discard(logo.id); setLogo(next) }
        finally { setUploading(false) }
      }} onRemove={async fileId => { await files.discard(fileId); setLogo(undefined) }}/></div>
    <InlineError>{error}</InlineError><div className="actions"><Submit busy={isSubmitting || uploading}>Save profile</Submit></div>
  </form></Panel>
}
const contactProfile = profileSchema.extend({ mobile: z.union([z.literal(''), z.string().regex(/^[0-9]{10}$/, 'Enter a 10-digit mobile number.')]), address: z.string().trim().max(250) })
export function AccountProfile({ user, contact }: { user: User; contact?: { mobile: string; address: string } }) {
  const { userId } = useSession()
  const toast = useToast()
  const [error, setError] = useState('')
  const running = useRef(false)
  const form = useForm<z.input<typeof contactProfile>>({ resolver: zodResolver(contactProfile), defaultValues: { name: user.name, password: '', mobile: contact?.mobile ?? '', address: contact?.address ?? '' } })
  const { errors, isSubmitting } = form.formState
  return <Panel title="Account profile"><form className="panel-body stack" noValidate onSubmit={form.handleSubmit(async values => {
    if (running.current) return
    running.current = true; setError('')
    try {
      await services.execute(userId, { type: 'profile', name: values.name, password: values.password, mobile: contact ? values.mobile : undefined, address: contact ? values.address : undefined })
      form.reset({ ...values, password: '' }); toast('Account profile saved.')
    } catch (error) { setError(messageFor(error)) }
    finally { running.current = false }
  })}>
    <Field title="Name" error={errors.name?.message}><input {...form.register('name')}/></Field>
    <Field title="Login email"><input readOnly value={user.email}/></Field>
    {contact && <><Field title="Mobile number" error={errors.mobile?.message}><Phone registration={form.register('mobile')}/></Field><Field title="Address" error={errors.address?.message}><textarea rows={2} {...form.register('address')}/></Field></>}
    <Field title="New demo password" error={errors.password?.message}><input type="password" autoComplete="new-password" placeholder="Leave blank to keep your password" {...form.register('password')}/></Field>
    <InlineError>{error}</InlineError><div className="actions"><Submit busy={isSubmitting}>Save account</Submit></div>
  </form></Panel>
}
export function WorkshopProfile() {
  const navigate = useNavigate()
  const { setUserId } = useSession()
  const user = useUser().data
  const query = useWorkshop()
  if (query.isPending || !user) return <Loading/>
  if (query.isError) return <QueryError retry={() => void query.refetch()}/>
  return <><Heading title="Profile" icon={<UserRound size={20}/>}><button className="btn compact-signout" onClick={() => { setUserId(''); navigate('/login', { replace: true }) }}><LogOut size={16}/> Sign out</button></Heading><div className="settings-grid"><AccountProfile user={user} contact={query.data.workshop}/></div></>
}

