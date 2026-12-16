import { useEffect, useRef, useState } from 'react'

// Only introduce a tab stop when keyboard scrolling is actually needed.
export default function TableScroll({ label, children }) {
  const wrapper = useRef(null)
  const [scrollable, setScrollable] = useState(false)

  useEffect(() => {
    const element = wrapper.current
    const observer = new ResizeObserver(() => setScrollable(element.scrollWidth > element.clientWidth))
    observer.observe(element)
    observer.observe(element.firstElementChild)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={wrapper} className="db-table-wrap" tabIndex={scrollable ? 0 : undefined}
      role={scrollable ? 'region' : undefined} aria-label={scrollable ? label : undefined}>
      {children}
    </div>
  )
}
