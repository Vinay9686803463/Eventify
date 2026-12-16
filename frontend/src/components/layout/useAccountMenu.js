import { useEffect, useRef, useState } from 'react'

// Both headers expose the same keyboard-operated account menu.
export default function useAccountMenu() {
  const [open, setOpen] = useState(false)
  const menu = useRef(null)
  const trigger = useRef(null)
  const startAtEnd = useRef(false)

  useEffect(() => {
    if (!open) return
    const items = menu.current.querySelectorAll('[role="menuitem"]')
    items[startAtEnd.current ? items.length - 1 : 0]?.focus()
    function dismiss(event) {
      if (!menu.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [open])

  function onKeyDown(event) {
    const { key } = event
    if (!open && (key === 'ArrowDown' || key === 'ArrowUp')) {
      event.preventDefault()
      startAtEnd.current = key === 'ArrowUp'
      setOpen(true)
    } else if (open && key === 'Escape') {
      event.preventDefault()
      setOpen(false)
      trigger.current.focus()
    } else if (open && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) {
      event.preventDefault()
      const items = [...menu.current.querySelectorAll('[role="menuitem"]')]
      const index = items.indexOf(event.target)
      const next = key === 'Home' ? 0 : key === 'End' ? items.length - 1
        : (index + (key === 'ArrowUp' ? -1 : 1) + items.length) % items.length
      items[next]?.focus()
    }
  }

  return {
    open, close: () => setOpen(false),
    containerProps: { ref: menu, onKeyDown },
    triggerProps: {
      ref: trigger, 'aria-haspopup': 'menu', 'aria-expanded': open,
      onClick: () => { startAtEnd.current = false; setOpen(!open) },
    },
  }
}
