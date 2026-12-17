import type { AdminData, Artwork, Customer, JobAction, Method, Notice, OrderDraft, PublicTracking, Settings, User, Workshop, WorkshopJob } from '../domain/models'

export type Command =
  | { type: 'customer'; id?: string; data: Omit<Customer, 'id'> }
  | { type: 'workshop'; id?: string; data: Omit<Workshop, 'id'>; password?: string }
  | { type: 'deleteWorkshop'; workshopId: string }
  | { type: 'resetWorkshopPassword'; workshopId: string }
  | { type: 'saveOrder'; id?: string; version?: number; key: string; data: OrderDraft }
  | { type: 'assign'; jobId: string; workshopId: string; reason: string; restart: boolean }
  | { type: 'unassign'; jobId: string; reason: string }
  | { type: 'job'; jobId: string; action: JobAction; reason?: string }
  | { type: 'pickup'; orderId: string }
  | { type: 'cancel'; orderId: string; reason: string }
  | { type: 'payment'; orderId: string; key: string; amount: number; method: Method; reference: string }
  | { type: 'reverse'; paymentId: string; reason: string }
  | { type: 'rotate'; orderId: string }
  | { type: 'readNotice'; id: string }
  | { type: 'settings'; data: Settings }
  | { type: 'profile'; name: string; password: string; mobile?: string; address?: string }
  | { type: 'reset' }

export interface Repository {
  subscribe(callback: () => void): () => void
  getUser(userId: string): Promise<User | null>
  signIn(email: string, password: string): Promise<User>
  demoAccounts(): Promise<User[]>
  demoSignIn(userId: string): Promise<User>
  getAdmin(userId: string): Promise<AdminData>
  getWorkshop(userId: string): Promise<{ workshop: Pick<Workshop, 'name' | 'contact' | 'mobile' | 'email' | 'address'>; jobs: WorkshopJob[] }>
  getNotices(userId: string): Promise<Notice[]>
  track(token: string): Promise<PublicTracking | null>
  publicLogo(token: string): Promise<Blob | null>
  saveFile(userId: string, file: File): Promise<Artwork>
  discardFile(userId: string, fileId: string): Promise<void>
  openFile(userId: string, fileId: string): Promise<Blob>
  execute(userId: string, command: Command): Promise<string | undefined>
}

