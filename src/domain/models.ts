export const statuses = ['PENDING', 'ASSIGNED', 'WORKING', 'READY', 'PICKED_UP', 'CANCELLED'] as const
export type Status = typeof statuses[number]
export const paymentStatuses = ['UNPAID', 'PARTIALLY_PAID', 'PAID'] as const
export const defaultDemoPassword = 'PrintFlow123'
export const methods = ['Cash', 'UPI', 'Bank'] as const
export type Method = typeof methods[number]
export const units = ['ft', 'in', 'cm', 'm'] as const
export type Unit = typeof units[number]
export type Role = 'admin' | 'workshop'
export interface User { id: string; name: string; email: string; role: Role; workshopId?: string }
export interface Account extends User { password: string; demo?: boolean }
export interface Customer { id: string; name: string; mobile: string; company: string; address: string }
export interface Workshop { id: string; name: string; contact: string; mobile: string; email: string; address: string; active: boolean }
export interface Artwork { id: string; name: string; size: number; type: string; uploadedAt: string; removedAt?: string; seed?: number }
export interface JobDraft { product: string; width: number; height: number; unit: Unit; quantity: number; material: string; pricing: 'area' | 'quantity' | 'fixed'; billingUnit: Unit; rate: number; workshopRate: number; instructions: string; workshopId: string; dueDate?: string }
export interface Job extends JobDraft { id: string; number: string; status: Status; files: Artwork[]; startedAt?: string; readyAt?: string }
export interface Order { id: string; number: string; customerId: string; createdAt: string; dueDate: string; jobs: Job[]; token: string; tokenHash: string; version: number; nextJob: number; pickedUpAt?: string; pickedUpBy?: string }
export interface Payment { id: string; orderId: string; amount: number; method: Method; reference: string; at: string; actor: string; reverses?: string }
export interface History { id: string; orderId: string; jobId?: string; at: string; actor: string; action: string; reason?: string; from?: Status; to?: Status; previousWorkshop?: string; workshopId?: string }
export interface Notice { id: string; recipient: string; message: string; href: string; at: string; readAt?: string }
export interface Settings { name: string; phone: string; email: string; address: string; products: string[]; logo?: Artwork }
export interface State { nextOrder: number; users: Account[]; customers: Customer[]; workshops: Workshop[]; orders: Order[]; payments: Payment[]; history: History[]; notices: Notice[]; settings: Settings; requests: Record<string, { fingerprint: string; id: string }> }
export type WorkshopJob = Omit<Job, 'rate' | 'workshopId'> & { orderNumber: string; createdAt: string; dueDate: string }
export type PublicTracking = { number: string; createdAt: string; dueDate: string; pickedUpAt?: string; status: Status; items: { product: string; quantity: number; status: Status }[]; milestones: Partial<Record<Status, string>>; shop: Pick<Settings, 'name' | 'phone' | 'email' | 'address'> }
export type AdminData = Omit<State, 'users' | 'requests' | 'nextOrder'>
export interface OrderDraft { customerId: string; dueDate: string; jobs: (JobDraft & { id?: string; files?: Artwork[] })[]; advance: number; method: Method; reference: string }
export type JobAction = 'start' | 'ready' | 'reopen' | 'cancel'

