import { createContext, useCallback, useContext, useEffect, useReducer, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { env } from '../config/env'
import { messageFor } from '../domain/errors'
import { services } from '../services/provider'

const SESSION_STORAGE_KEY = 'printflow:session'

interface ToastMessage {
  text: string
  error: boolean
}

interface AppStoreState {
  userId: string
  toast: ToastMessage | null
}

type AppAction =
  | { type: 'SET_USER'; userId: string }
  | { type: 'SHOW_TOAST'; toast: ToastMessage }
  | { type: 'DISMISS_TOAST' }

function appReducer(state: AppStoreState, action: AppAction): AppStoreState {
  switch (action.type) {
    case 'SET_USER':
      return { ...state, userId: action.userId }
    case 'SHOW_TOAST':
      return { ...state, toast: action.toast }
    case 'DISMISS_TOAST':
      return { ...state, toast: null }
  }
}

const SessionContext = createContext({
  userId: '',
  setUserId: (_value: string) => {
    void _value
  },
})

const ToastContext = createContext((_message: string, _error?: boolean) => {
  void _message
  void _error
})

/**
 * Root application state provider managing authenticated session state,
 * global toast notifications, and live repository cache invalidation.
 */
export function AppState({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [state, dispatch] = useReducer(appReducer, undefined, () => ({
    userId: sessionStorage.getItem(SESSION_STORAGE_KEY) ?? '',
    toast: null,
  }))

  useEffect(() => services.subscribe(() => void queryClient.invalidateQueries()), [queryClient])

  useEffect(() => {
    if (!state.toast) return
    const timer = window.setTimeout(() => dispatch({ type: 'DISMISS_TOAST' }), env.toastDurationMs)
    return () => clearTimeout(timer)
  }, [state.toast])

  const setUserId = useCallback(
    (id: string) => {
      if (id) sessionStorage.setItem(SESSION_STORAGE_KEY, id)
      else sessionStorage.removeItem(SESSION_STORAGE_KEY)
      if (state.userId !== id) {
        queryClient.removeQueries({ predicate: (query) => query.queryKey[1] === state.userId })
      }
      dispatch({ type: 'SET_USER', userId: id })
    },
    [queryClient, state.userId],
  )

  const showToast = useCallback((text: string, error = false) => {
    dispatch({ type: 'SHOW_TOAST', toast: { text, error } })
  }, [])

  return (
    <SessionContext.Provider value={{ userId: state.userId, setUserId }}>
      <ToastContext.Provider value={showToast}>
        {children}
        {state.toast && (
          <div
            className={'toast ' + (state.toast.error ? 'toast-error' : '')}
            role={state.toast.error ? 'alert' : 'status'}
          >
            {state.toast.text}
            <button
              type="button"
              className="toast-close"
              aria-label="Dismiss message"
              onClick={() => dispatch({ type: 'DISMISS_TOAST' })}
            >
              ×
            </button>
          </div>
        )}
      </ToastContext.Provider>
    </SessionContext.Provider>
  )
}

/** Accesses the current session userId and setter. */
export const useSession = () => useContext(SessionContext)

/** Accesses the global toast notification dispatcher. */
export const useToast = () => useContext(ToastContext)

/** Fetches the currently authenticated user profile. */
export function useUser() {
  const { userId } = useSession()
  return useQuery({
    queryKey: ['session', userId],
    queryFn: () => services.getUser(userId),
    enabled: !!userId,
  })
}

/** Fetches the admin workspace snapshot (orders, workshops, customers, payments, settings). */
export function useAdmin() {
  const { userId } = useSession()
  return useQuery({
    queryKey: ['admin', userId],
    queryFn: () => services.getAdmin(userId),
  })
}

/** Fetches the active workshop's assigned and completed jobs. */
export function useWorkshop() {
  const { userId } = useSession()
  return useQuery({
    queryKey: ['workshop', userId],
    queryFn: () => services.getWorkshop(userId),
  })
}

/** Polls notifications for the current user at the configured interval. */
export function useNotices() {
  const { userId } = useSession()
  return useQuery({
    queryKey: ['notices', userId],
    queryFn: () => services.getNotices(userId),
    refetchInterval: env.noticeRefetchIntervalMs,
  })
}

/** Returns a handler that displays a user-safe error toast for any thrown error. */
export function useErrorToast() {
  const toast = useToast()
  return useCallback((error: unknown) => toast(messageFor(error), true), [toast])
}

/** Debounces a string value by the configured debounce delay. */
export function useDebounced(value: string) {
  const [result, setResult] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setResult(value), env.debounceMs)
    return () => clearTimeout(timer)
  }, [value])
  return result
}
