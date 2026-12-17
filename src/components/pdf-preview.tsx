import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import { InlineError, Loading } from './ui'

export default function PdfPreview({ url, name }: { url: string; name: string }) {
  const [document, setDocument] = useState<PDFDocumentProxy>()
  const [page, setPage] = useState(1)
  const [error, setError] = useState('')
  const [rendering, setRendering] = useState(true)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let disposed = false
    let close: (() => Promise<void>) | undefined
    Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]).then(([pdf, worker]) => {
      if (disposed) return
      pdf.GlobalWorkerOptions.workerSrc = worker.default
      const loading = pdf.getDocument({ url, isEvalSupported: false, disableFontFace: true, useSystemFonts: true })
      close = () => loading.destroy()
      return loading.promise.then(file => { if (!disposed) setDocument(file) })
    }).catch(() => { if (!disposed) setError('This PDF could not be previewed. Download the original file to open it.') })
    return () => { disposed = true; if (close) void close().catch(() => undefined) }
  }, [url])
  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!document || !canvas || !context) return
    let disposed = false
    let render: RenderTask | undefined
    document.getPage(page).then(pdfPage => {
      if (disposed) return
      const width = pdfPage.getViewport({ scale: 1 }).width
      const viewport = pdfPage.getViewport({ scale: Math.min(2, 1400 / width) })
      canvas.width = viewport.width
      canvas.height = viewport.height
      render = pdfPage.render({ canvasContext: context, viewport })
      return render.promise.then(() => { if (!disposed) setRendering(false) })
    }).catch(() => { if (!disposed) setError('This page could not be previewed. Download the original PDF to view it.') })
    return () => { disposed = true; render?.cancel() }
  }, [document, page])
  if (error) return <InlineError>{error}</InlineError>
  return <>
    {rendering && <Loading/>}
    <canvas ref={canvasRef} className="artwork-preview pdf-canvas" role="img" aria-label={name + ', page ' + page} hidden={rendering}/>
    {document && document.numPages > 1 && <div className="pdf-controls">
      <button className="btn icon" aria-label="Previous PDF page" disabled={rendering || page === 1} onClick={() => { setRendering(true); setPage(page - 1) }}><ChevronLeft size={18}/></button>
      <small aria-live="polite">Page {page} of {document.numPages}</small>
      <button className="btn icon" aria-label="Next PDF page" disabled={rendering || page === document.numPages} onClick={() => { setRendering(true); setPage(page + 1) }}><ChevronRight size={18}/></button>
    </div>}
  </>
}

