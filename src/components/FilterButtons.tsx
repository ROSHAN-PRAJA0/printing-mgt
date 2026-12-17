export interface FilterOption<T extends string = string> {
  value: T
  label: string
}

export interface FilterButtonsProps<T extends string = string> {
  label: string
  value: T
  options: readonly FilterOption<T>[]
  onChange: (value: T) => void
  allLabel?: string
  className?: string
}

/**
 * Reusable button-based filter group replacing `<select>` dropdowns across filter bars.
 * Renders accessible toggle buttons with `aria-pressed` state.
 */
export function FilterButtons<T extends string = string>({
  label,
  value,
  options,
  onChange,
  allLabel,
  className = '',
}: FilterButtonsProps<T>) {
  return (
    <div className={'filter-btn-group ' + className} role="group" aria-label={label}>
      {allLabel && (
        <button
          type="button"
          className={'filter-btn' + (value === '' ? ' active' : '')}
          aria-pressed={value === ''}
          onClick={() => onChange('' as T)}
        >
          {allLabel}
        </button>
      )}
      {options.map((option) => {
        const active = value === option.value
        return (
          <button
            key={option.value}
            type="button"
            className={'filter-btn' + (active ? ' active' : '')}
            aria-pressed={active}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
