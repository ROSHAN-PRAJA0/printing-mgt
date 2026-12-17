import { BusinessError, fail, id } from '../../domain/rules'
import type { Artwork } from '../../domain/models'
import { demoArtwork } from './artwork'

const formats = new Set(['jpg', 'jpeg', 'png', 'webp', 'pdf', 'tiff', 'cdr', 'ai', 'psd', 'eps', 'zip'])
export const fileAccept = Array.from(formats, format => '.' + format).join(',')
const knownSignatures: Record<string, (value: string) => boolean> = {
  jpg: v => v.startsWith('\xff\xd8\xff'), jpeg: v => v.startsWith('\xff\xd8\xff'),
  png: v => v.startsWith('\x89PNG\r\n\x1a\n'), webp: v => v.startsWith('RIFF') && v.slice(8, 12) === 'WEBP',
  pdf: v => v.startsWith('%PDF-'), tiff: v => v.startsWith('II*\0') || v.startsWith('MM\0*') || v.startsWith('II+\0') || v.startsWith('MM\0+'),
  psd: v => v.startsWith('8BPS'), zip: v => v.startsWith('PK\x03\x04') || v.startsWith('PK\x05\x06'),
}
interface StoredFile { id: string; owner: string; blob: Blob }
interface StoredBytes { id: string; owner: string; bytes: ArrayBuffer; type: string }
function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('printflow-artwork', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('files', { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = request.onblocked = () => reject(new BusinessError('Local artwork storage is unavailable.'))
  })
}
async function run<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('files', mode)
      const request = operation(transaction.objectStore('files'))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = transaction.onerror = () => reject(new BusinessError('Artwork storage is unavailable or full.'))
    })
  } finally {
    db.close()
  }
}
const sanitizeFileName = (name: string) =>
  name
    .replace(/[/\\]/g, '_')
    .replace(/\.\.+/g, '.')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim() || 'artwork'

export async function stage(owner: string, file: File): Promise<Artwork> {
  const cleanName = sanitizeFileName(file.name)
  const extension = cleanName.toLowerCase().split('.').pop() ?? ''
  if (!formats.has(extension) || !cleanName.includes('.')) fail('Choose a supported artwork format.')
  if (!file.size || file.size > 100 * 1024 ** 2) fail('Select a non-empty file up to 100 MB.')
  const signature = String.fromCharCode(...new Uint8Array(await file.slice(0, 12).arrayBuffer()))
  if (knownSignatures[extension] && !knownSignatures[extension](signature)) fail('The file content does not match its extension.')
  const mime: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' }
  const type = mime[extension] ?? 'application/octet-stream'
  const metadata: Artwork = { id: id(), name: cleanName, size: file.size, type, uploadedAt: new Date().toISOString() }
  const blob = file.slice(0, file.size, type)
  try {
    await run('readwrite', store => store.add({ id: metadata.id, owner, blob }))
  } catch (error) {
    if (!(error instanceof BusinessError)) throw error
    // Some IndexedDB implementations reject Blob writes but support binary buffers.
    const bytes = await blob.arrayBuffer()
    await run('readwrite', store => store.add({ id: metadata.id, owner, bytes, type }))
  }
  return metadata
}
export async function stored(fileId: string): Promise<StoredFile | undefined> {
  const entry = await run<StoredFile | StoredBytes | undefined>('readonly', store => store.get(fileId))
  if (!entry || 'blob' in entry) return entry
  return { id: entry.id, owner: entry.owner, blob: new Blob([entry.bytes], { type: entry.type }) }
}
export const remove = (fileId: string) => run('readwrite', store => store.delete(fileId))
export const clearFiles = () => run('readwrite', store => store.clear())
export async function readArtwork(file: Artwork): Promise<Blob> {
  if (file.seed !== undefined) {
    const response = await fetch(demoArtwork[file.seed].url)
    if (!response.ok) fail('The sample artwork is unavailable.')
    return response.blob()
  }
  return (await stored(file.id))?.blob ?? fail('This artwork is missing from local storage.')
}

