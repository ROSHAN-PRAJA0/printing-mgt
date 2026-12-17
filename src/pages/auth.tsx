import { useRef, useState, type ReactNode } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { ClipboardList, Eye, EyeOff, Factory, LockKeyhole, PackageCheck } from 'lucide-react'
import { Navigate, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { Brand } from '../components/layout'
import { Field, InlineError, Loading, Submit } from '../components/ui'
import { useSession, useUser } from '../state/appStore'
import { services } from '../services/provider'
import { messageFor } from '../domain/rules'
import type { User } from '../domain/models'

const authSchema = z.object({
  email: z.email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.'),
})

function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="auth-shell" id="main-content">
      <aside className="auth-aside">
        <Brand subtitle="RADIUM & DIGITAL" />
        <div className="auth-intro">
          <span className="auth-pill">Print Operations Portal</span>
          <h2>Laser, Flex &amp; Eco Solvent Printing</h2>
          <p>Centralized order intake, multi-workshop production tracking, and customer settlements.</p>
          <div className="auth-steps">
            <div>
              <span>
                <ClipboardList size={18} />
              </span>
              <strong>Order intake</strong>
              <small>Customers, artwork and specifications</small>
            </div>
            <div>
              <span>
                <Factory size={18} />
              </span>
              <strong>Workshop production</strong>
              <small>Live assignment and stage tracking</small>
            </div>
            <div>
              <span>
                <PackageCheck size={18} />
              </span>
              <strong>Pickup &amp; payment</strong>
              <small>Delivery tracking and balance ledger</small>
            </div>
          </div>
        </div>
        <div className="auth-footer">
          <strong>Shiva Radium &amp; Digital</strong>
          <small>Shop No.4, Kestral Pride, Hiraghat, Ulhasnagar-421 003</small>
        </div>
      </aside>
      <section className="auth-main">
        <div className="auth-mobile-brand">
          <Brand subtitle="RADIUM & DIGITAL" />
        </div>
        {children}
      </section>
    </main>
  )
}

export function Login({ recovery = false }: { recovery?: boolean }) {
  const { userId, setUserId } = useSession()
  const user = useUser()
  const navigate = useNavigate()
  const form = useForm<z.input<typeof authSchema>>({
    resolver: zodResolver(authSchema),
    defaultValues: { email: '', password: '' },
  })
  const [busy, setBusy] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const running = useRef(false)
  const { errors, isSubmitting } = form.formState

  const submit = async (signIn: () => Promise<User>) => {
    if (running.current) return
    running.current = true
    setBusy(true)
    setError('')
    try {
      const account = await signIn()
      const target = recovery
        ? '/' + account.role + (account.role === 'admin' ? '/settings' : '/profile')
        : '/' + account.role + '/dashboard'
      setUserId(account.id)
      navigate(target, { replace: true })
    } catch (err) {
      setError(messageFor(err))
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  if (userId && user.isPending && !busy) {
    return (
      <AuthShell>
        <Loading />
      </AuthShell>
    )
  }
  if (user.data && !busy) {
    return (
      <Navigate
        to={
          '/' +
          user.data.role +
          (recovery ? (user.data.role === 'admin' ? '/settings' : '/profile') : '/dashboard')
        }
        replace
      />
    )
  }

  return (
    <AuthShell>
      <div className="auth-card panel">
        <div className="auth-card-head">
          <span className="tile-icon tone-teal auth-icon">
            <LockKeyhole size={21} />
          </span>
          <div>
            <h1>{recovery ? 'Account access' : 'Sign in'}</h1>
            
          </div>
        </div>
        {recovery ? (
          <p className="muted">
            Contact your administrator to update or reset your workshop credentials.
          </p>
        ) : (
          <form
            className="stack"
            noValidate
            onSubmit={form.handleSubmit((values) => submit(() => services.signIn(values.email, values.password)))}
          >
            <Field title="Email address" error={errors.email?.message}>
              <input
                type="email"
                autoComplete="username"
                placeholder="name@example.com"
                {...form.register('email')}
              />
            </Field>
            <div className="password-row">
              <Field title="Password" error={errors.password?.message} className="password-field">
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter password"
                  {...form.register('password')}
                />
              </Field>
              <button
                type="button"
                className="btn icon"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
            <Submit busy={busy || isSubmitting} className="primary full">
              Sign in
            </Submit>
          </form>
        )}
        <InlineError>{error}</InlineError>
      </div>
    </AuthShell>
  )
}
