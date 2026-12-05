import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'

const LIST_MAX_HEIGHT = 180 // ~4 rows; the rest scroll inside the list
const GAP = 6

/**
 * Compact dropdown for time slots. Unlike a native <select>, the open list has a
 * fixed small height with its own scrollbar. It is position: fixed so parents
 * with overflow: hidden can't clip it, and it opens upward when space below is short.
 */
function TimeSlotPicker({ id, value, options, onChange, disabled, placeholder }) {
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [position, setPosition] = useState(null)
  const triggerRef = useRef(null)
  const listRef = useRef(null)
  const listId = useId()

  const selected = options.find((opt) => opt.value === value)

  const updatePosition = useCallback(() => {
    const rect = triggerRef.current?.closest('.appointment-form__input')?.getBoundingClientRect()
    if (!rect) return
    const spaceBelow = window.innerHeight - rect.bottom
    const openUp = spaceBelow < LIST_MAX_HEIGHT + GAP && rect.top > spaceBelow
    setPosition({
      left: rect.left,
      width: rect.width,
      ...(openUp ? { bottom: window.innerHeight - rect.top + GAP } : { top: rect.bottom + GAP }),
    })
  }, [])

  useLayoutEffect(() => {
    if (open) updatePosition()
  }, [open, updatePosition])

  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (event) => {
      if (!triggerRef.current?.contains(event.target) && !listRef.current?.contains(event.target)) setOpen(false)
    }
    // Scrolls inside the list itself shouldn't move it; page scrolls should.
    const onScroll = (event) => {
      if (!listRef.current?.contains(event.target)) updatePosition()
    }
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', updatePosition)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', updatePosition)
    }
  }, [open, updatePosition])

  // Keep the highlighted option visible inside the scrolling list.
  useEffect(() => {
    if (open && activeIndex >= 0) {
      listRef.current?.children[activeIndex]?.scrollIntoView({ block: 'nearest' })
    }
  }, [open, activeIndex])

  const openList = () => {
    if (disabled || options.length === 0) return
    setActiveIndex(Math.max(0, options.findIndex((opt) => opt.value === value)))
    setOpen(true)
  }

  const choose = (opt) => {
    onChange(opt.value)
    setOpen(false)
    triggerRef.current?.focus()
  }

  const handleKeyDown = (event) => {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
        event.preventDefault()
        openList()
      }
      return
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((i) => Math.min(options.length - 1, i + 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((i) => Math.max(0, i - 1))
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      if (options[activeIndex]) choose(options[activeIndex])
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      setOpen(false)
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className={`time-picker__trigger${selected ? '' : ' time-picker__trigger--placeholder'}`}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={handleKeyDown}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
      >
        <span>{selected ? selected.label : placeholder}</span>
        <ChevronDown size={16} className={`time-picker__chevron${open ? ' time-picker__chevron--open' : ''}`} />
      </button>

      {open && position && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          className="time-picker__list"
          style={{ ...position, maxHeight: LIST_MAX_HEIGHT }}
        >
          {options.map((opt, index) => (
            <li
              key={opt.value}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={opt.value === value}
              className={`time-picker__option${index === activeIndex ? ' time-picker__option--active' : ''}${
                opt.value === value ? ' time-picker__option--selected' : ''
              }`}
              onPointerEnter={() => setActiveIndex(index)}
              onClick={() => choose(opt)}
            >
              {opt.label}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

export default TimeSlotPicker
