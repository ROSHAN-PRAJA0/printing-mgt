import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import type { Workshop } from '../domain/models'
import { formatWorkshopWorkload, type WorkshopWorkload } from '../services/selectors'

export interface WorkshopPickerProps {
  workshops: Workshop[]
  workloads: Map<string, WorkshopWorkload>
  value: string
  onChange: (workshopId: string) => void
  allowEmpty?: boolean
  emptyLabel?: string
  disabled?: boolean
  label?: string
}

/**
 * Scrollable workshop selector displaying up to 5 workshops at a time with live active
 * workload counts (Assigned + Working, excluding Ready).
 */
export function WorkshopPicker({
  workshops,
  workloads,
  value,
  onChange,
  allowEmpty = true,
  emptyLabel = 'Assign later',
  disabled = false,
  label = 'Workshop',
}: WorkshopPickerProps) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const listId = useId()

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const selected = workshops.find((w) => w.id === value)
  const selectedText = selected
    ? `${selected.name} · ${formatWorkshopWorkload(workloads.get(selected.id))}`
    : emptyLabel

  return (
    <div className="workshop-picker" ref={containerRef}>
      <button
        type="button"
        className="workshop-picker-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={label}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="workshop-picker-value">{selectedText}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {open && (
        <ul id={listId} role="listbox" aria-label={label} className="workshop-picker-list">
          {allowEmpty && (
            <li role="option" aria-selected={value === ''}>
              <button
                type="button"
                className={'workshop-picker-option' + (value === '' ? ' active' : '')}
                onClick={() => {
                  onChange('')
                  setOpen(false)
                }}
              >
                <span>{emptyLabel}</span>
              </button>
            </li>
          )}
          {workshops.map((workshop) => {
            const load = workloads.get(workshop.id)
            const isSelected = value === workshop.id
            return (
              <li key={workshop.id} role="option" aria-selected={isSelected}>
                <button
                  type="button"
                  className={'workshop-picker-option' + (isSelected ? ' active' : '')}
                  onClick={() => {
                    onChange(workshop.id)
                    setOpen(false)
                  }}
                >
                  <span className="workshop-picker-name">
                    <strong>{workshop.name}</strong>
                    <small>{workshop.contact}</small>
                  </span>
                  <span className="workshop-picker-load">{formatWorkshopWorkload(load)}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
