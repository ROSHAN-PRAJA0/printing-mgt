import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Download, Eye, File, FileImage, LoaderCircle, Replace, Upload, X } from 'lucide-react'
import type { Artwork } from '../domain/models'
import { fileAccept } from '../data/mock/storage'
import { services } from '../services/provider'
import { useSession, useToast } from '../state/appStore'
import { messageFor } from '../domain/rules'
import { Confirm, Dialog, Loading } from './ui'

const PdfPreview = lazy(() => import('./pdf-preview'))

export function useStagedArtwork() {
  const { userId } = useSession()
  const staged = useRef(new Set<string>())
  const alive = useRef(true)
  useEffect(() => {
    const pending = staged.current
    alive.current = true
    return () => {
      alive.current = false
      for (const fileId of pending) void services.discardFile(userId, fileId).catch(() => undefined)
      pending.clear()
    }
  }, [userId])
  return {
    async add(file: File) {
      const artwork = await services.saveFile(userId, file)
      if (!alive.current) await services.discardFile(userId, artwork.id)
      else staged.current.add(artwork.id)
      return artwork
    },
    async discard(fileId: string) {
      if (!staged.current.has(fileId)) return
      await services.discardFile(userId, fileId)
      staged.current.delete(fileId)
    },
  }
}
const formatBytes = (value: number) => value >= 1048576 ? (value / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(value / 1024)) + ' KB'
const canPreview = (file: Artwork) => ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'].includes(file.type)
export function ArtworkList({ files, onRemove, onReplace }: { files: Artwork[]; onRemove?: (id: string) => Promise<void>; onReplace?: (id: string, file: File) => Promise<void> }) {
  const { userId } = useSession()
  const toast = useToast()
  const [preview, setPreview] = useState<{ url: string; file: Artwork }>()
  const [remove, setRemove] = useState<Artwork>()
  const [busy, setBusy] = useState('')
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url) }, [preview])
  const handle = async (file: Artwork, download: boolean) => {
    if (busy) return
    setBusy(file.id)
    try {
      const blob = await services.openFile(userId, file.id)
      const url = URL.createObjectURL(blob)
      if (!download) { setPreview({ url, file }); return }
      const link = document.createElement('a')
      link.href = url
      link.download = file.name
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) { toast(messageFor(error), true) }
    finally { setBusy('') }
  }
  if (!files.length) return <p className="muted small">No artwork attached.</p>
  return <><ul className="file-list">{files.map(file => <li key={file.id}>
    <span className="tile-icon tone-teal">{canPreview(file) ? <FileImage size={18}/> : <File size={18}/>}</span>
    <span className="file-name"><strong>{file.name}</strong><small>{formatBytes(file.size)}{file.removedAt ? ' · Previous version' : ''}</small></span>
    <div className="file-actions">
      {canPreview(file) && <button type="button" className="btn icon ghost" aria-label={'Preview ' + file.name} disabled={!!busy} onClick={() => void handle(file, false)}><Eye size={18}/></button>}
      <button type="button" className="btn icon ghost" aria-label={'Download ' + file.name} disabled={!!busy} onClick={() => void handle(file, true)}>{busy === file.id ? <LoaderCircle size={17} className="spin"/> : <Download size={18}/>}</button>
      {onReplace && <label className="btn icon ghost replace-file" title={'Replace ' + file.name}>
        <input type="file" aria-label={'Replace ' + file.name} accept={fileAccept} disabled={!!busy} onChange={async event => {
          const selected = event.target.files?.[0]
          event.target.value = ''
          if (selected) await onReplace(file.id, selected)
        }}/><Replace size={17} aria-hidden="true"/>
      </label>}
      {onRemove && <button type="button" className="btn icon ghost" aria-label={'Remove ' + file.name} onClick={() => setRemove(file)}><X size={18}/></button>}
    </div>
  </li>)}</ul>
    {preview && <Dialog title={preview.file.name} onClose={() => setPreview(undefined)} className="preview-dialog">
      {preview.file.type === 'application/pdf' ? <Suspense fallback={<Loading/>}><PdfPreview url={preview.url} name={preview.file.name}/></Suspense> :
        <img className="artwork-preview" alt={preview.file.name} src={preview.url}/>}
      <div className="dialog-actions"><button type="button" className="btn" onClick={() => setPreview(undefined)}>Close</button></div>
    </Dialog>}
    {remove && onRemove && <Confirm title="Remove artwork?" detail={remove.name} onClose={() => setRemove(undefined)} confirm="Remove artwork" danger onConfirm={() => onRemove(remove.id)}/>}
  </>
}
export function ArtworkInput({ files, onAdd, onRemove, onReplace, disabled, name = 'Upload artwork', accept = fileAccept, multiple = true }: {
  files: Artwork[]; onAdd: (files: File[]) => Promise<void>; onRemove: (id: string) => Promise<void>; onReplace?: (id: string, file: File) => Promise<void>; disabled: boolean; name?: string; accept?: string; multiple?: boolean
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return <div className="artwork-field">
    <label className={'upload-control ' + (disabled || busy ? 'disabled' : '')}><input aria-label={name} type="file" multiple={multiple} accept={accept} disabled={disabled || busy} onChange={async event => {
      const selected = Array.from(event.target.files ?? [])
      event.target.value = ''
      if (!selected.length) return
      setBusy(true); setError('')
      try { await onAdd(selected) } catch (error) { setError(messageFor(error)) } finally { setBusy(false) }
    }}/>{busy ? <LoaderCircle className="spin" size={17}/> : <Upload size={17}/>}<span>{busy ? 'Storing artwork…' : name}</span></label>
    {error && <p className="field-error" role="alert">{error}</p>}
    <ArtworkList files={files} onRemove={disabled || busy ? undefined : onRemove} onReplace={!onReplace || disabled || busy ? undefined : async (fileId, chosen) => {
      setBusy(true); setError('')
      try { await onReplace(fileId, chosen) } catch (error) { setError(messageFor(error)) } finally { setBusy(false) }
    }}/>
  </div>
}

