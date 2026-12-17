import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import useDashboardSection from '../../components/layout/useDashboardSection'
import TableScroll from '../../components/ui/TableScroll'
import {
  AlertCircle,
  Download,
  Camera,
  CameraOff,
  BarChart3,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Folder,
  Home,
  Loader2,
  QrCode,
  ScanLine,
  Settings,
  ShieldCheck,
  SwitchCamera,
  Ticket,
  Upload,
  User,
  Users,
} from 'lucide-react'
import DashboardLayout from '../../components/layout/DashboardLayout'
import DashboardChart from '../../components/ui/DashboardChart'
import { attendanceApi, categoriesApi, eventsApi, organizerApi, venuesApi } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { formatEventDate, getEventLocation, normalizeList } from '../../utils/eventUtils'

const NAV = [
  { key: 'overview', label: 'Overview', icon: Home },
  { key: 'events', label: 'My Events', icon: Calendar },
  { key: 'create', label: 'Create Event', icon: CalendarPlus },
  { key: 'registrations', label: 'Registrations', icon: Folder },
  { key: 'tickets', label: 'Ticket Management', icon: Ticket },
  { key: 'scanner', label: 'QR Scanner', icon: QrCode },
  { key: 'attendees', label: 'Attendees', icon: Users },
  { key: 'analytics', label: 'Analytics', icon: BarChart3 },
  { key: 'profile', label: 'Profile', icon: User },
  { key: 'settings', label: 'Settings', icon: Settings },
]

function StatCard({ icon: Icon, label, value, meta, tone }) {
  return (
    <div className="db-stat-card">
      <div className="db-stat-top">
        <div className="db-stat-label">{label}</div>
        <div className={`db-stat-icon ${tone || ''}`}><Icon size={20} /></div>
      </div>
      <div className="db-stat-value">{value}</div>
      {meta && <div className="db-stat-meta">{meta}</div>}
    </div>
  )
}

function Empty({ icon: Icon, title, text, action }) {
  return (
    <div className="db-empty" role="status">
      <div className="db-empty-icon"><Icon size={24} /></div>
      <h3 className="db-empty-title">{title}</h3>
      <p className="db-empty-text">{text}</p>
      {action && <div className="db-empty-actions">{action}</div>}
    </div>
  )
}

// A dense ticket PNG can fail the decoder's sampling grid at its exact
// exported size. Retry once with a white margin at a different resolution.
async function resampleTicket(file) {
  const image = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  try {
    const scale = Math.min(2 / 3, 640 / Math.max(image.width, image.height))
    const margin = 40
    canvas.width = Math.round(image.width * scale) + 2 * margin
    canvas.height = Math.round(image.height * scale) + 2 * margin
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, margin, margin, canvas.width - 2 * margin, canvas.height - 2 * margin)
  } finally {
    image.close()
  }
  const blob = await new Promise(resolve => canvas.toBlob(resolve))
  if (!blob) throw new Error('Could not prepare ticket image')
  return new File([blob], 'ticket.png', { type: 'image/png' })
}

async function releaseCamera({ scanner, reader }) {
  const video = reader?.querySelector('video')
  if (!scanner || !video) return // still importing or requesting permission
  if (!scanner.isScanning) {
    // start() resolves before the library's play() promise. End the tracks
    // immediately, but don't remove a starting video or start a late scan loop.
    const settled = new Promise(resolve => {
      const timeout = window.setTimeout(resolve, 500)
      video.addEventListener('playing', event => {
        event.stopImmediatePropagation()
        window.clearTimeout(timeout)
        resolve()
      }, { capture: true, once: true })
    })
    video.srcObject?.getTracks().forEach(track => track.stop())
    await settled
  }
  try { await scanner.stop() } catch { /* already stopped */ }
  if (reader.isConnected) {
    try { scanner.clear() } catch { /* nothing to clear */ }
  }
}

function QrScannerPanel({ events }) {
  const [eventId, setEventId] = useState('')
  const [token, setToken] = useState('')
  const [manualTicketId, setManualTicketId] = useState('')
  const [busy, setBusy] = useState('')
  const [result, setResult] = useState(null)
  const [history, setHistory] = useState([])
  const [cameraOn, setCameraOn] = useState(false)
  const [cameraBusy, setCameraBusy] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [facingMode, setFacingMode] = useState('environment')
  const [detected, setDetected] = useState(false)
  const [confirmingCheckIn, setConfirmingCheckIn] = useState(false)
  const readerRef = useRef(null)
  const uploadRef = useRef(null)
  const scannerRef = useRef(null)
  const effectiveEventId = eventId || (events.length > 0 ? String(events[0].id) : '')
  const scanBusy = cameraBusy || cameraOn || !!busy

  const pushHistory = (entry) => setHistory((h) => [entry, ...h].slice(0, 8))

  const resetScan = () => {
    setToken('')
    setDetected(false)
    setConfirmingCheckIn(false)
    setResult(null)
    setCameraError('')
  }

  const stopCamera = useCallback(async () => {
    const camera = scannerRef.current
    // Invalidate pending decode callbacks before awaiting the device.
    scannerRef.current = null
    setCameraOn(false)
    if (camera) {
      setCameraBusy(true)
      await releaseCamera(camera)
    }
    setCameraBusy(false)
  }, [])

  useEffect(() => {
    window.addEventListener('pagehide', stopCamera)
    return () => {
      window.removeEventListener('pagehide', stopCamera)
      void stopCamera()
    }
  }, [stopCamera])

  const handleDecoded = (decodedText, source) => {
    setToken(decodedText.trim())
    setDetected(true)
    setConfirmingCheckIn(false)
    setResult({
      tone: 'warn',
      title: 'QR code detected',
      message: `Token captured from ${source}. Verify the ticket before confirming check-in.`,
    })
  }

  const startCamera = async (mode = facingMode) => {
    if (cameraBusy || busy || scannerRef.current) return
    resetScan()
    setCameraBusy(true)
    if (!window.isSecureContext) {
      setCameraError('Camera requires a secure (HTTPS) context. Use localhost in development or HTTPS in production.')
      setCameraBusy(false)
      return
    }
    const camera = { reader: readerRef.current, scanner: null }
    scannerRef.current = camera
    try {
      const { Html5Qrcode } = await import('html5-qrcode')
      if (scannerRef.current !== camera || !camera.reader?.isConnected) return
      camera.scanner = new Html5Qrcode(camera.reader.id)
      await camera.scanner.start(
        { facingMode: mode },
        {
          fps: 10,
          qrbox: (width, height) => {
            const size = Math.floor(Math.min(250, width * 0.9, height * 0.9))
            return { width: size, height: size }
          },
        },
        (decodedText) => {
          if (scannerRef.current !== camera) return
          handleDecoded(decodedText, 'the camera')
          void stopCamera()
        },
        () => { /* per-frame decode failures are expected; keep scanning */ }
      )
      // Permission can be granted after the user has left the panel.
      if (scannerRef.current !== camera) {
        await releaseCamera(camera)
        return
      }
      setCameraOn(true)
    } catch (err) {
      if (scannerRef.current !== camera) return
      const name = err?.name || ''
      const text = String(err || '')
      let message = 'Camera could not be started. Check permissions and try again, or paste the token manually.'
      if (name === 'NotAllowedError' || /permission|denied/i.test(text)) {
        message = 'Camera permission was denied. Allow camera access in your browser settings, or paste the token manually.'
      } else if (name === 'NotFoundError' || /no camera|not found/i.test(text)) {
        message = 'No camera was found on this device. You can upload a QR image or paste the token manually.'
      } else if (name === 'NotReadableError' || /in use|could not be started/i.test(text)) {
        message = 'Camera is already in use by another app. Close it and try again, or paste the token manually.'
      } else if (name === 'OverconstrainedError' || /constraint/i.test(text)) {
        message = 'The selected camera is not available. Try switching cameras, or paste the token manually.'
      } else if (name === 'SecurityError' || /secure context|https/i.test(text)) {
        message = 'Camera requires a secure (HTTPS) context. Use localhost in development or HTTPS in production.'
      } else if (name === 'AbortError') {
        message = 'Camera startup was interrupted. Please try again.'
      }
      setCameraError(message)
      await stopCamera()
    } finally {
      setCameraBusy(false)
    }
  }

  const switchCamera = async () => {
    if (cameraBusy) return
    const next = facingMode === 'environment' ? 'user' : 'environment'
    setFacingMode(next)
    if (cameraOn) {
      await stopCamera()
      await startCamera(next)
    }
  }

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || cameraBusy || busy) return
    resetScan()
    // Validate before touching any scanner instance.
    if (!file.type || !file.type.startsWith('image/')) {
      setCameraError('Unsupported file type. Upload a PNG or JPEG image of the QR code.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setCameraError('Image is too large (max 5 MB). Try a smaller photo.')
      return
    }
    if (file.size === 0) {
      setCameraError('The selected file is empty. Choose a valid QR image.')
      return
    }
    setBusy('upload')
    // Avoid two html5-qrcode instances sharing the #qr-reader element.
    if (cameraOn) await stopCamera()
    let scanner = null
    try {
      const { Html5Qrcode } = await import('html5-qrcode')
      if (!readerRef.current) return
      scanner = new Html5Qrcode('qr-reader')
      let decoded
      try {
        decoded = await scanner.scanFile(file, false)
      } catch (error) {
        if (file.type !== 'image/png' || !readerRef.current) throw error
        const resized = await resampleTicket(file)
        if (!readerRef.current) return
        decoded = await scanner.scanFile(resized, false)
      }
      handleDecoded(decoded, 'the uploaded image')
    } catch {
      setCameraError('No QR code could be read from that image. Try a clearer photo, or paste the token manually.')
    } finally {
      if (scanner && readerRef.current) {
        try { scanner.clear() } catch { /* ignore */ }
      }
      setBusy('')
    }
  }

  const runVerify = async () => {
    if (!effectiveEventId || !token.trim()) return
    setBusy('verify')
    setConfirmingCheckIn(false)
    setResult(null)
    try {
      const res = await attendanceApi.verify(Number(effectiveEventId), token.trim())
      const data = res?.data
      setResult({
        tone: data?.valid ? 'success' : 'warn',
        title: data?.valid ? 'Ticket is valid' : 'Ticket already used',
        message: data?.valid
          ? `Ticket ${data.ticket_number} is valid and not yet checked in. Registration status: ${data.registration_status}.`
          : `Ticket ${data?.ticket_number || ''} has already been checked in (status: ${data?.ticket_status || 'checked_in'}). Do not admit again.`,
      })
      pushHistory({ label: data?.valid ? 'Verified valid' : 'Verified — already used', detail: data?.ticket_number || '', ok: !!data?.valid })
    } catch (err) {
      const msg = err?.response?.data?.detail || 'Verification failed. Check the QR token and selected event.'
      setResult({ tone: 'error', title: 'Verification failed', message: typeof msg === 'string' ? msg : 'Verification failed.' })
      pushHistory({ label: 'Verify failed', detail: typeof msg === 'string' ? msg : '', ok: false })
    } finally {
      setBusy('')
    }
  }

  const runCheckIn = async () => {
    if (!confirmingCheckIn || scanBusy || !effectiveEventId || !token.trim()) return
    setBusy('checkin')
    setResult(null)
    try {
      const res = await attendanceApi.checkIn(Number(effectiveEventId), token.trim())
      const data = res?.data
      setResult({
        tone: 'success',
        title: 'Check-in successful',
        message: `Ticket ${data?.ticket_number || ''} checked in at ${data?.checked_in_at ? formatEventDate(data.checked_in_at) : '—'} (method: ${data?.method || 'qr'}).`,
      })
      pushHistory({ label: 'Checked in', detail: data?.ticket_number || '', ok: true })
    } catch (err) {
      const msg = err?.response?.data?.detail || 'Check-in failed.'
      const duplicate = err?.response?.status === 409 && err.response.data?.code === 'already_checked_in'
      setResult({
        tone: duplicate ? 'warn' : 'error',
        title: duplicate ? 'Already checked in' : 'Check-in failed',
        message: typeof msg === 'string' ? msg : 'Check-in failed.',
      })
      pushHistory({ label: duplicate ? 'Duplicate scan rejected' : 'Check-in failed', detail: typeof msg === 'string' ? msg : '', ok: false })
    } finally {
      setBusy('')
      setConfirmingCheckIn(false)
    }
  }

  const runManual = async () => {
    const ticketId = Number(manualTicketId)
    if (!effectiveEventId || !Number.isFinite(ticketId) || ticketId <= 0) return
    setBusy('manual')
    setResult(null)
    try {
      const res = await attendanceApi.manualCheckIn(Number(effectiveEventId), ticketId)
      const data = res?.data
      setResult({
        tone: 'success',
        title: 'Manual check-in successful',
        message: `Ticket ${data?.ticket_number || `#${ticketId}`} checked in.`,
      })
      pushHistory({ label: 'Manual check-in', detail: data?.ticket_number || String(ticketId), ok: true })
    } catch (err) {
      const msg = err?.response?.data?.detail || 'Manual check-in failed.'
      setResult({ tone: 'error', title: 'Manual check-in failed', message: typeof msg === 'string' ? msg : 'Manual check-in failed.' })
      pushHistory({ label: 'Manual check-in failed', detail: typeof msg === 'string' ? msg : '', ok: false })
    } finally {
      setBusy('')
    }
  }

  if (events.length === 0) {
    return <Empty icon={QrCode} title="No events to scan for" text="You have no events yet. Tickets can only be scanned for events you organize." />
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 20 }}>
      <div>
        <label className="field-label" htmlFor="scan-event">Event</label>
        <select id="scan-event" className="select" value={effectiveEventId} disabled={scanBusy} onChange={(e) => {
          setEventId(e.target.value)
          setManualTicketId('')
          resetScan()
        }}>
          {events.map((ev) => (
            <option key={ev.id} value={ev.id}>{ev.title} — {formatEventDate(ev.start_time || ev.start_datetime || ev.start_date)}</option>
          ))}
        </select>
      </div>

      <div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
          {!cameraOn ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => startCamera()} disabled={cameraBusy || !!busy}>
              {cameraBusy ? <Loader2 size={15} className="animate-spin" /> : <Camera size={15} />} Start Camera
            </button>
          ) : (
            <button type="button" className="btn btn-outline btn-sm" onClick={() => stopCamera()} disabled={cameraBusy}>
              <CameraOff size={15} /> Stop Camera
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-sm" onClick={switchCamera} disabled={cameraBusy || !!busy}>
            <SwitchCamera size={15} /> {facingMode === 'environment' ? 'Use front camera' : 'Use rear camera'}
          </button>
          <button type="button" className="btn btn-outline btn-sm" disabled={cameraBusy || !!busy} onClick={() => uploadRef.current?.click()}>
            <Upload size={15} /> Upload QR image
          </button>
          <input ref={uploadRef} type="file" accept="image/*" onChange={handleImageUpload} hidden aria-label="Upload QR image" />
        </div>
        {/* html5-qrcode measures this element before start() resolves. */}
        <div ref={readerRef} id="qr-reader" style={{ width: '100%', maxWidth: 420, borderRadius: 14, overflow: 'hidden' }} />
        {cameraError && (
          <div className="alert alert-error" role="alert" style={{ marginTop: 12, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{cameraError}</span>
          </div>
        )}
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 8 }}>
          Point the camera at the attendee's QR ticket. Scanning stops automatically after capture — nothing checks in until you confirm.
        </p>
      </div>

      <div>
        <label className="field-label" htmlFor="scan-token">QR token{detected ? ' (captured)' : ''}</label>
        <textarea
          id="scan-token"
          className="input"
          rows={3}
          placeholder="Paste the attendee's QR token here, or scan/upload above"
          value={token}
          disabled={scanBusy}
          onChange={(e) => { setToken(e.target.value); setDetected(false); setConfirmingCheckIn(false); setResult(null) }}
        />
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
          <button type="button" className="btn btn-outline btn-sm" onClick={runVerify} disabled={!token.trim() || scanBusy}>
            {busy === 'verify' ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />} Verify ticket
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setConfirmingCheckIn(true)} disabled={!token.trim() || scanBusy || confirmingCheckIn}>
            {busy === 'checkin' ? <Loader2 size={15} className="animate-spin" /> : <ScanLine size={15} />} Check in ticket
          </button>
        </div>
        {confirmingCheckIn && (
          <div className="db-notice warn" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 12 }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>Confirm check-in for this ticket?</span>
            <button type="button" className="btn btn-primary btn-sm" onClick={runCheckIn} disabled={scanBusy}>Yes, check in</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmingCheckIn(false)} disabled={scanBusy}>Cancel</button>
          </div>
        )}
      </div>

      {result && (
        <div className={`alert ${result.tone === 'error' ? 'alert-error' : result.tone === 'warn' ? 'alert-info' : 'alert-success'}`} role="status" style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          {result.tone === 'error' ? <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} /> : <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />}
          <span><strong>{result.title}.</strong> {result.message}</span>
        </div>
      )}

      <div>
        <label className="field-label" htmlFor="scan-manual">Manual check-in by ticket ID</label>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input id="scan-manual" className="input" type="number" min="1" placeholder="Ticket ID" value={manualTicketId} onChange={(e) => setManualTicketId(e.target.value)} style={{ maxWidth: 220 }} />
          <button type="button" className="btn btn-outline btn-sm" onClick={runManual} disabled={scanBusy || confirmingCheckIn}>
            {busy === 'manual' ? <Loader2 size={15} className="animate-spin" /> : <ScanLine size={15} />} Manual check-in
          </button>
        </div>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 8 }}>
          Check-in opens shortly before the event start (server-enforced window). Duplicate scans are rejected automatically.
        </p>
      </div>

      {history.length > 0 && (
        <div>
          <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 10 }}>Recent scans</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {history.map((h, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '10px 14px', border: '1px solid var(--border)', borderRadius: 10, fontSize: 14, overflowWrap: 'anywhere' }}>
                <span style={{ fontWeight: 600, color: h.ok ? 'var(--success)' : 'var(--danger)' }}>{h.label}</span>
                <span style={{ color: 'var(--text-muted)' }}>{h.detail}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function toLocalInput(value) {
  if (!value) return ''
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function EventEditor({ eventId, ...props }) {
  const [initial, setInitial] = useState(null)
  const [failed, setFailed] = useState(false)

  // The list omits the description, cover and private meeting link. Never
  // initialize an edit form with empty values for those fields.
  useEffect(() => {
    if (!eventId) return
    let mounted = true
    eventsApi.detail(eventId)
      .then(({ data }) => { if (mounted) setInitial(data) })
      .catch(() => { if (mounted) setFailed(true) })
    return () => { mounted = false }
  }, [eventId])

  if (failed) return (
    <div className="db-notice warn" role="alert">
      Could not load event details. <button type="button" className="db-btn db-btn-outline db-btn-sm" onClick={props.onCancel}>Back to My Events</button>
    </div>
  )
  if (eventId && !initial) return <div className="db-skeleton" role="status" aria-label="Loading event details" style={{ height: 180 }} />
  return <EventFormPanel initial={initial} {...props} />
}

function EventFormPanel({ initial = null, categories, venues, onSaved, onCancel }) {
  const isEdit = Boolean(initial?.id)
  const [form, setForm] = useState(() => ({
    title: initial?.title || '',
    slug: initial?.slug || '',
    category_id: initial?.category_id || initial?.category?.id || '',
    venue_id: initial?.venue_id || initial?.venue?.id || '',
    event_type: initial?.event_type || 'physical',
    start_datetime: toLocalInput(initial?.start_datetime || initial?.start_time),
    end_datetime: toLocalInput(initial?.end_datetime || initial?.end_time),
    capacity: initial?.capacity || '',
    ticket_price: initial?.ticket_price ?? initial?.base_price ?? '0',
    currency: initial?.currency || 'INR',
    description: initial?.description || '',
    short_description: initial?.short_description || '',
    banner_url: initial?.banner_url || '',
    online_meeting_url: initial?.online_meeting_url || '',
  }))
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState('')

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const [bannerBroken, setBannerBroken] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setFormError('')
    const banner = (form.banner_url || '').trim()
    if (banner && !banner.startsWith('/') && !banner.startsWith('http://') && !banner.startsWith('https://')) {
      setFormError('Cover image URL must start with http://, https://, or / (e.g. /images/event-music.jpg).')
      return
    }
    const payload = {
      title: form.title.trim(),
      category_id: Number(form.category_id),
      venue_id: form.venue_id ? Number(form.venue_id) : null,
      event_type: form.event_type,
      start_datetime: new Date(form.start_datetime).toISOString(),
      end_datetime: new Date(form.end_datetime).toISOString(),
      capacity: Number(form.capacity),
      ticket_price: String(form.ticket_price || '0'),
      currency: (form.currency || 'INR').toUpperCase(),
      description: form.description || null,
      short_description: form.short_description || null,
      banner_url: form.banner_url || null,
      online_meeting_url: form.online_meeting_url || null,
    }
    if (form.slug.trim()) payload.slug = form.slug.trim()
    if (isEdit) {
      // datetime-local displays minutes; keep the original seconds on unrelated edits.
      for (const key of ['start_datetime', 'end_datetime']) {
        if (form[key] === toLocalInput(initial[key])) delete payload[key]
      }
    }
    if (!isEdit && !payload.venue_id) delete payload.venue_id
    setBusy(true)
    try {
      if (isEdit) await eventsApi.update(initial.id, payload)
      else await eventsApi.create(payload)
      onSaved?.()
    } catch (err) {
      const msg = err?.response?.data?.detail || 'Could not save the event. Check the fields and try again.'
      setFormError(typeof msg === 'string' ? msg : 'Could not save the event.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 16, maxWidth: 860 }}>
      {formError && <div className="db-notice warn" role="alert">{formError}</div>}
      <div>
        <label className="field-label" htmlFor="ev-title">Title *</label>
        <input id="ev-title" className="input" required value={form.title} onChange={set('title')} />
      </div>
      <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
        <div>
          <label className="field-label" htmlFor="ev-category">Category *</label>
          <select id="ev-category" className="select" required value={form.category_id} onChange={set('category_id')}>
            <option value="" disabled>Select category</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label className="field-label" htmlFor="ev-venue">Venue</label>
          <select id="ev-venue" className="select" value={form.venue_id} onChange={set('venue_id')}>
            <option value="">No venue / online</option>
            {venues.map((v) => <option key={v.id} value={v.id}>{v.name} — {v.city}</option>)}
          </select>
        </div>
        <div>
          <label className="field-label" htmlFor="ev-type">Type</label>
          <select id="ev-type" className="select" value={form.event_type} onChange={set('event_type')}>
            <option value="physical">Physical</option>
            <option value="online">Online</option>
            <option value="hybrid">Hybrid</option>
          </select>
        </div>
      </div>
      <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
        <div>
          <label className="field-label" htmlFor="ev-start">Starts *</label>
          <input id="ev-start" className="input" type="datetime-local" required value={form.start_datetime} onChange={set('start_datetime')} />
        </div>
        <div>
          <label className="field-label" htmlFor="ev-end">Ends *</label>
          <input id="ev-end" className="input" type="datetime-local" required value={form.end_datetime} onChange={set('end_datetime')} />
        </div>
        <div>
          <label className="field-label" htmlFor="ev-capacity">Capacity *</label>
          <input id="ev-capacity" className="input" type="number" min="1" required value={form.capacity} onChange={set('capacity')} />
        </div>
        <div>
          <label className="field-label" htmlFor="ev-price">Ticket price (INR)</label>
          <input id="ev-price" className="input" type="number" min="0" step="0.01" value={form.ticket_price} onChange={set('ticket_price')} />
        </div>
      </div>
      <div>
        <label className="field-label" htmlFor="ev-short">Short description</label>
        <input id="ev-short" className="input" value={form.short_description} onChange={set('short_description')} />
      </div>
      <div>
        <label className="field-label" htmlFor="ev-desc">Description</label>
        <textarea id="ev-desc" className="input" rows={4} value={form.description} onChange={set('description')} />
      </div>
      <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
        <div>
          <label className="field-label" htmlFor="ev-banner">Cover image URL</label>
          <input id="ev-banner" className="input" value={form.banner_url} onChange={(e) => { setBannerBroken(false); set('banner_url')(e) }} placeholder="/images/event-music.jpg" />
          {form.banner_url.trim() && !bannerBroken && (
            <img
              src={form.banner_url.trim()}
              alt="Event cover preview"
              style={{ marginTop: 10, width: '100%', maxWidth: 360, aspectRatio: '16/9', objectFit: 'cover', borderRadius: 12, border: '1px solid var(--border)' }}
              onError={() => setBannerBroken(true)}
            />
          )}
          {form.banner_url.trim() && bannerBroken && (
            <p role="alert" style={{ fontSize: 13, color: 'var(--danger)', marginTop: 8 }}>This image could not be loaded. Check the URL — a fallback image will be shown to visitors meanwhile.</p>
          )}
        </div>
        <div>
          <label className="field-label" htmlFor="ev-url">Online meeting URL</label>
          <input id="ev-url" className="input" value={form.online_meeting_url} onChange={set('online_meeting_url')} placeholder="https://…" />
        </div>
      </div>
      <div style={{ display: 'flex', gap: 10 }}>
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : isEdit ? 'Save changes' : 'Create event'}</button>
        {onCancel && <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>Cancel</button>}
      </div>
    </form>
  )
}

function TicketTypesPanel({ event }) {
  const [editing, setEditing] = useState(null)
  const reset = () => {
    setEditing(null); setName(''); setPrice('0'); setQuantity('')
  }
  const [types, setTypes] = useState(null)
  const [loading, setLoading] = useState(true)
  const [name, setName] = useState('')
  const [price, setPrice] = useState('0')
  const [quantity, setQuantity] = useState('')
  const [busy, setBusy] = useState(false)
  const [panelError, setPanelError] = useState('')

  const [reloadKey, setReloadKey] = useState(0)
  const reload = () => setReloadKey((k) => k + 1)

  useEffect(() => {
    let mounted = true
    const load = async () => {
      setLoading(true)
      setPanelError('')
      try {
        const res = await eventsApi.ticketTypes(event.id, { include_inactive: true })
        if (mounted) setTypes(normalizeList(res?.data))
      } catch {
        if (mounted) {
          setTypes(null)
          setPanelError('Could not load ticket types.')
        }
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => { mounted = false }
  }, [event?.id, reloadKey])

  const createType = async (e) => {
    e.preventDefault()
    setBusy(true)
    setPanelError('')
    try {
      const payload = {
        name: name.trim(),
        price: String(price || '0'),
        quantity: Number(quantity),
      }
      if (editing) await eventsApi.updateTicketType(event.id, editing, payload)
      else await eventsApi.createTicketType(event.id, payload)
      reset()
      reload()
    } catch (err) {
      const msg = err?.response?.data?.detail
      setPanelError(typeof msg === 'string' ? msg : 'Could not save ticket type.')
    } finally {
      setBusy(false)
    }
  }

  const toggleActive = async (tt) => {
    setBusy(true)
    setPanelError('')
    try {
      await eventsApi.updateTicketType(event.id, tt.id, { is_active: tt.is_active === false })
      reload()
    } catch {
      setPanelError('Could not update ticket type.')
    } finally {
      setBusy(false)
    }
  }

  if (!event) {
    return <Empty icon={Ticket} title="Select an event" text="Choose an event to manage its ticket types." />
  }

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {panelError && <div className="db-notice warn" role="alert">
        {panelError} {!types && <button type="button" className="db-btn db-btn-outline db-btn-sm" onClick={reload}>Retry</button>}
      </div>}
      {loading ? <div className="db-skeleton" role="status" aria-label="Loading ticket types" style={{ height: 100 }} /> : !types ? null : types.length === 0 ? (
        <Empty icon={Ticket} title="No ticket types yet" text="Add ticket types so attendees can book this event." />
      ) : (
        <TableScroll label="Ticket types">
          <table className="db-table">
            <thead><tr><th>Name</th><th>Price</th><th>Quantity</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {types.map((tt) => (
                <tr key={tt.id}>
                  <td className="db-table-primary">{tt.name}</td>
                  <td>{Number(tt.price) === 0 ? 'Free' : `₹${Number(tt.price).toLocaleString('en-IN')}`}</td>
                  <td>{tt.quantity}</td>
                  <td><span className={`db-badge ${tt.is_active === false ? 'gray' : 'green'}`}>{tt.is_active === false ? 'inactive' : 'active'}</span></td>
                  <td><div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="db-btn db-btn-outline db-btn-sm" disabled={busy} onClick={() => {
                      setEditing(tt.id); setName(tt.name); setPrice(String(tt.price)); setQuantity(String(tt.quantity))
                      document.getElementById('tt-name')?.focus()
                    }}>Edit</button>
                    <button type="button" className="db-btn db-btn-outline db-btn-sm" disabled={busy} onClick={() => toggleActive(tt)}>{tt.is_active === false ? 'Activate' : 'Deactivate'}</button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      )}
      <form onSubmit={createType} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div>
          <label className="field-label" htmlFor="tt-name">Name</label>
          <input id="tt-name" className="input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="General Admission" />
        </div>
        <div>
          <label className="field-label" htmlFor="tt-price">Price (INR)</label>
          <input id="tt-price" className="input" type="number" min="0" step="0.01" required value={price} onChange={(e) => setPrice(e.target.value)} />
        </div>
        <div>
          <label className="field-label" htmlFor="tt-qty">Quantity</label>
          <input id="tt-qty" className="input" type="number" min="1" required value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </div>
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || loading || !types}>{editing ? 'Save ticket type' : 'Add ticket type'}</button>
        {editing && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={reset}>Cancel edit</button>}
      </form>
    </div>
  )
}

function useEventRegistrations(eventId) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  useEffect(() => {
    if (!eventId) return
    let mounted = true
    const load = async () => {
      setLoading(true)
      setLoadError('')
      try {
        const res = await organizerApi.eventRegistrations(eventId)
        if (mounted) setRows(normalizeList(res?.data))
      } catch {
        if (mounted) setLoadError('Could not load registrations for this event.')
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => { mounted = false }
  }, [eventId])
  return { rows, loading, loadError }
}

function EventParticipation({ eventId }) {
  const [data, setData] = useState(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let current = true
    Promise.all([organizerApi.waitlist(eventId), attendanceApi.summary(eventId)])
      .then(([queue, attendance]) => {
        if (current) setData({ queue: queue.data, attendance: attendance.data })
      })
      .catch(() => { if (current) setFailed(true) })
    return () => { current = false }
  }, [eventId])
  if (failed) return <p role="alert">Could not load attendance and waitlist.</p>
  if (!data) return <p role="status">Loading attendance and waitlist…</p>
  const waiting = data.queue.filter(entry => entry.status === 'waiting')
  return (
    <div>
      <p>{data.attendance.total_checked_in} of {data.attendance.total_issued_tickets} tickets checked in</p>
      <details>
        <summary>Waitlist ({waiting.length} waiting)</summary>
        <p className="db-table-muted">General admission is promoted in joining order. For ticket types, customers are notified to choose a ticket.</p>
        {data.queue.length > 0 && <TableScroll label="Event waitlist">
          <table className="db-table">
            <thead><tr><th>User ID</th><th>Joined</th><th>Status</th></tr></thead>
            <tbody>{data.queue.map(entry => <tr key={entry.id}>
              <td>{entry.user_id}</td><td>{formatEventDate(entry.joined_at)}</td>
              <td>{entry.notified_at && entry.status === 'waiting' ? 'notified' : entry.status}</td>
            </tr>)}</tbody>
          </table>
        </TableScroll>}
      </details>
    </div>
  )
}

function EventRegistrationsPanel({ events, title }) {
  const [eventId, setEventId] = useState('')
  const [exportError, setExportError] = useState('')
  const effectiveEventId = eventId || (events.length > 0 ? String(events[0].id) : '')
  const { rows, loading, loadError } = useEventRegistrations(effectiveEventId ? Number(effectiveEventId) : null)

  if (events.length === 0) {
    return <Empty icon={Folder} title="No events yet" text="Create an event first to receive registrations." />
  }

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div>
        <label className="field-label" htmlFor="reg-event">Event</label>
        <select id="reg-event" className="select" value={effectiveEventId} onChange={(e) => { setEventId(e.target.value); setExportError('') }} style={{ maxWidth: 480 }}>
          {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
        </select>
      </div>
      {(loadError || exportError) && <div className="db-notice warn" role="alert">{loadError || exportError}</div>}
      {title && effectiveEventId && <EventParticipation key={effectiveEventId} eventId={effectiveEventId} />}
      <div>
        <button
          type="button"
          className="db-btn db-btn-outline db-btn-sm"
          onClick={async () => {
            try {
              setExportError('')
              const res = await organizerApi.exportRegistrationsCsv(Number(effectiveEventId))
              const blob = new Blob([res.data], { type: 'text/csv' })
              const url = URL.createObjectURL(blob)
              const a = document.createElement('a')
              a.href = url
              a.download = `registrations-event-${effectiveEventId}.csv`
              document.body.appendChild(a)
              a.click()
              a.remove()
              URL.revokeObjectURL(url)
            } catch { setExportError('Could not export registrations. Please try again.') }
          }}
        >
          <Download size={14} /> Export CSV
        </button>
      </div>
      {loading ? <div className="db-skeleton" role="status" aria-label="Loading registrations" style={{ height: 120 }} /> : loadError ? null : rows.length === 0 ? (
        <Empty icon={Folder} title={title || 'No registrations'} text="Registrations for this event will appear here." />
      ) : (
        <TableScroll label="Event registrations">
          <table className="db-table">
            <thead><tr><th>Reference</th><th>User ID</th><th>Qty</th><th>Total</th><th>Status</th><th>Registered</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="db-table-primary">{r.registration_number || `#${r.id}`}</td>
                  <td>{r.user_id}</td>
                  <td>{r.quantity}</td>
                  <td>{Number(r.total_amount) === 0 ? 'Free' : `₹${Number(r.total_amount || 0).toLocaleString('en-IN')}`}</td>
                  <td><span className="db-badge purple">{r.status}</span></td>
                  <td className="db-table-muted">{r.registered_at ? formatEventDate(r.registered_at) : r.created_at ? formatEventDate(r.created_at) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      )}
    </div>
  )
}

function AnalyticsPanel({ events, stats, onSelectEvent }) {
  if (events.length === 0) {
    return <Empty icon={BarChart3} title="No analytics yet" text="Create an event to see performance analytics." />
  }

  const chartData = events.map(ev => ({ name: ev.title.slice(0, 24), registrations: ev.registration_count }))
  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <div className="db-stats-grid" style={{ marginBottom: 0 }}>
        <StatCard icon={Folder} label="Total registrations" value={stats.registrations} meta="Across your events" />
        <StatCard icon={Ticket} label="Confirmed revenue" value={stats.revenue} meta="Demo payments confirmed" tone="green" />
        <StatCard icon={Calendar} label="Events" value={events.length} meta="In your account" tone="amber" />
      </div>
      <DashboardChart data={chartData} field="registrations" label="Registrations" />
      <button type="button" className="db-btn db-btn-outline db-btn-sm" onClick={() => onSelectEvent?.()}>Go to My Events</button>
    </div>
  )
}

export default function OrganizerDashboard() {
  const { user } = useAuth()
  const [section, setSection] = useDashboardSection(NAV)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [eventData, setEventData] = useState(null)
  const events = eventData ?? []
  const [formOptions, setFormOptions] = useState(null)
  const [editingEvent, setEditingEvent] = useState(null)
  const [managedEventId, setManagedEventId] = useState('')
  const [actionBusyId, setActionBusyId] = useState(null)
  const [refreshKey, setRefreshKey] = useState(0)

  const refresh = () => setRefreshKey((k) => k + 1)

  useEffect(() => {
    let mounted = true
    async function load() {
      setLoading(true)
      setError('')
      try {
        const events = await organizerApi.allEvents()
        if (mounted) setEventData(events)
      } catch {
        if (mounted) setError('Could not load organizer events. Please try again.')
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => { mounted = false }
  }, [refreshKey])

  useEffect(() => {
    if (section !== 'create') return
    let current = true
    Promise.all([categoriesApi.list(), venuesApi.list()])
      .then(([cats, venues]) => {
        if (current) setFormOptions({ categories: normalizeList(cats.data), venues: normalizeList(venues.data) })
      })
      .catch(() => { if (current) setError('Some event form options could not be loaded.') })
    return () => { current = false }
  }, [section, refreshKey])

  const managedEvent = events.find((e) => String(e.id) === String(managedEventId)) || events[0] || null

  const runEventAction = async (ev, action) => {
    setActionBusyId(ev.id)
    setError('')
    try {
      if (action === 'publish') await eventsApi.publish(ev.id)
      else await eventsApi.cancel(ev.id)
      refresh()
    } catch (err) {
      const msg = err?.response?.data?.detail || 'Action failed. Please try again.'
      setError(typeof msg === 'string' ? msg : 'Action failed.')
    } finally {
      setActionBusyId(null)
    }
  }

  const startEdit = (ev) => {
    setEditingEvent(ev)
    setSection('create')
  }

  const [now] = useState(Date.now)
  const stats = useMemo(() => {
    if (!eventData) return null
    const published = eventData.filter(e => e.status === 'published')
    const registrations = eventData.reduce((sum, ev) => sum + ev.registration_count, 0)
    const revenue = eventData.reduce((sum, ev) => sum + Number(ev.confirmed_revenue), 0)
    return {
      total: eventData.length, published: published.length,
      upcoming: published.filter(e => Date.parse(e.start_datetime) >= now).length,
      registrations, revenue: `₹${revenue.toLocaleString('en-IN')}`,
    }
  }, [eventData, now])

  const openSection = (key) => {
    setEditingEvent(null)
    setSection(key)
  }
  const navItems = NAV.map((item) => ({ ...item, active: section === item.key, onClick: () => openSection(item.key) }))

  return (
    <DashboardLayout
      title={section === 'overview' ? `Organizer dashboard` : NAV.find(n => n.key === section)?.label}
      subtitle={section === 'overview' ? `Welcome back, ${user?.full_name?.split(' ')[0] || 'Organizer'}. Manage your events and track performance.` : 'Manage your organizer workspace.'}
      navItems={navItems}
      actions={section !== 'create' && <button className="db-btn db-btn-primary" onClick={() => openSection('create')}><CalendarPlus size={16} /> Create event</button>}
    >
      {loading && <span role="status" className="sr-only">Loading organizer data…</span>}
      {error && <div className="db-notice warn" role="alert">{error} <button className="db-btn db-btn-outline db-btn-sm" onClick={refresh}>Retry</button></div>}

      {section === 'overview' && (
        <>
          <div className="db-stats-grid">
            <StatCard icon={Calendar} label="Total events" value={stats?.total ?? '—'} meta="Events in your account" />
            <StatCard icon={Folder} label="Published" value={stats?.published ?? '—'} meta="Live/published events" tone="green" />
            <StatCard icon={Ticket} label="Upcoming" value={stats?.upcoming ?? '—'} meta="Published events starting soon" tone="amber" />
            <StatCard icon={BarChart3} label="Revenue" value={stats?.revenue ?? '—'} meta="Confirmed demo payments" tone="blue" />
          </div>

          <div className="db-panel">
            <div className="db-panel-header">
              <div>
                <h2 className="db-panel-title">Recent events</h2>
                <p className="db-panel-subtitle">Events you created or manage.</p>
              </div>
              <button className="db-btn db-btn-ghost db-btn-sm" onClick={() => setSection('events')}>View all</button>
            </div>
            <div className="db-panel-body">
              {loading ? <div className="db-skeleton" style={{ height: 140 }} /> : events.length === 0 ? (
                <Empty icon={Calendar} title="No events yet" text="Create your first event to start managing registrations and tickets." action={<button className="db-btn db-btn-primary db-btn-sm" onClick={() => setSection('create')}>Create event</button>} />
              ) : (
                <TableScroll label="Recent events">
                  <table className="db-table">
                    <thead><tr><th>Event</th><th>Date</th><th>Location</th><th>Status</th></tr></thead>
                    <tbody>
                      {events.slice(0, 6).map((ev) => (
                        <tr key={ev.id}>
                          <td className="db-table-primary">{ev.title}</td>
                          <td>{formatEventDate(ev.start_time || ev.start_datetime || ev.start_date)}</td>
                          <td className="db-table-muted">{getEventLocation(ev)}</td>
                          <td><span className={`db-badge ${ev.status === 'published' ? 'green' : ev.status === 'cancelled' ? 'red' : 'gray'}`}>{ev.status || 'draft'}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableScroll>
              )}
            </div>
          </div>
        </>
      )}

      {section === 'events' && (
        <div className="db-panel">
          <div className="db-panel-header">
            <div><h2 className="db-panel-title">My events</h2><p className="db-panel-subtitle">All events owned by your organizer account.</p></div>
            <button className="db-btn db-btn-primary db-btn-sm" onClick={() => setSection('create')}>Create event</button>
          </div>
          <div className="db-panel-body">
            {loading ? <div className="db-skeleton" style={{ height: 140 }} /> : events.length === 0 ? (
              <Empty icon={Calendar} title="No events yet" text="Your created events will appear here." action={<button className="db-btn db-btn-primary db-btn-sm" onClick={() => setSection('create')}>Create event</button>} />
            ) : (
              <TableScroll label="My events">
                <table className="db-table">
                  <thead><tr><th>Event</th><th>Date</th><th>Location</th><th>Capacity</th><th>Status</th><th>Actions</th></tr></thead>
                  <tbody>
                    {events.map((ev) => (
                      <tr key={ev.id}>
                        <td className="db-table-primary">{ev.title}</td>
                        <td>{formatEventDate(ev.start_time || ev.start_datetime || ev.start_date)}</td>
                        <td className="db-table-muted">{getEventLocation(ev)}</td>
                        <td className="db-table-muted">{ev.capacity ?? '—'}</td>
                        <td><span className={`db-badge ${ev.status === 'published' ? 'green' : ev.status === 'cancelled' ? 'red' : 'gray'}`}>{ev.status || 'draft'}</span></td>
                        <td>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              <button type="button" className="db-btn db-btn-outline db-btn-sm" onClick={() => startEdit(ev)}>Edit</button>
                              {ev.status === 'draft' && (
                                <button type="button" className="db-btn db-btn-primary db-btn-sm" disabled={actionBusyId === ev.id} onClick={() => runEventAction(ev, 'publish')}>Publish</button>
                              )}
                              {ev.status === 'published' && (
                                <button type="button" className="db-btn db-btn-ghost db-btn-sm" disabled={actionBusyId === ev.id} onClick={() => runEventAction(ev, 'cancel')}>Cancel event</button>
                              )}
                              <button type="button" className="db-btn db-btn-ghost db-btn-sm" onClick={() => { setManagedEventId(String(ev.id)); setSection('tickets') }}>Tickets</button>
                            </div>
                          </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
            )}
          </div>
        </div>
      )}

      {section === 'create' && (
        <div className="db-panel" style={{ maxWidth: 860 }}>
          <div className="db-panel-header">
            <div><h2 className="db-panel-title">{editingEvent ? 'Edit event' : 'Create event'}</h2><p className="db-panel-subtitle">{editingEvent ? 'Update your event details.' : 'New events start as drafts — publish when ready.'}</p></div>
          </div>
          <div className="db-panel-body">
            {!formOptions ? <p role="status">Loading categories and venues…</p> : <EventEditor
              key={editingEvent?.id || 'new'}
              eventId={editingEvent?.id}
              {...formOptions}
              onSaved={() => { setEditingEvent(null); refresh(); setSection('events') }}
              onCancel={() => { setEditingEvent(null); setSection('events') }}
            />}
          </div>
        </div>
      )}

      {section === 'registrations' && (
        <div className="db-panel">
          <div className="db-panel-header"><div><h2 className="db-panel-title">Registrations</h2><p className="db-panel-subtitle">Bookings for your events.</p></div></div>
          <div className="db-panel-body">
            <EventRegistrationsPanel events={events} />
          </div>
        </div>
      )}

      {section === 'tickets' && (
        <div className="db-panel">
          <div className="db-panel-header"><div><h2 className="db-panel-title">Ticket management</h2><p className="db-panel-subtitle">Ticket types for your events.</p></div></div>
          <div className="db-panel-body">
            {events.length === 0 ? (
              <Empty icon={Ticket} title="No events yet" text="Create an event first, then add its ticket types here." action={<button className="db-btn db-btn-primary db-btn-sm" onClick={() => setSection('create')}>Create event</button>} />
            ) : (
              <div style={{ display: 'grid', gap: 18 }}>
                <div>
                  <label className="field-label" htmlFor="ticket-event">Event</label>
                  <select id="ticket-event" className="select" value={String(managedEvent?.id || '')} onChange={(e) => setManagedEventId(e.target.value)} style={{ maxWidth: 480 }}>
                    {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
                  </select>
                </div>
                {managedEvent && <TicketTypesPanel key={managedEvent.id} event={managedEvent} />}
              </div>
            )}
          </div>
        </div>
      )}

      {section === 'scanner' && (
        <div className="db-panel">
          <div className="db-panel-header"><div><h2 className="db-panel-title">QR ticket scanner</h2><p className="db-panel-subtitle">Verify and check in attendee QR tickets for your events.</p></div></div>
          <div className="db-panel-body">
            {loading ? <div className="db-skeleton" style={{ height: 160 }} /> : <QrScannerPanel events={events} />}
          </div>
        </div>
      )}

      {section === 'attendees' && (
        <div className="db-panel">
          <div className="db-panel-header"><div><h2 className="db-panel-title">Attendees</h2><p className="db-panel-subtitle">Registered attendees per event.</p></div></div>
          <div className="db-panel-body">
            <EventRegistrationsPanel events={events} title="No attendees yet" />
          </div>
        </div>
      )}

      {section === 'analytics' && (
        <div className="db-panel">
          <div className="db-panel-header"><div><h2 className="db-panel-title">Analytics</h2><p className="db-panel-subtitle">Registrations and confirmed revenue per event.</p></div></div>
          <div className="db-panel-body">
            {loading ? <div className="db-skeleton" style={{ height: 200 }} /> : stats && <AnalyticsPanel events={events} stats={stats} onSelectEvent={() => setSection('events')} />}
          </div>
        </div>
      )}

      {section === 'profile' && (
        <div className="db-panel" style={{ maxWidth: 760 }}>
          <div className="db-panel-header"><div><h2 className="db-panel-title">Organizer profile</h2><p className="db-panel-subtitle">Your account information.</p></div></div>
          <div className="db-panel-body">
            <div style={{ display: 'grid', gap: 18, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
              <div><div className="db-table-muted" style={{ marginBottom: 4 }}>Name</div><div className="db-table-primary">{user?.full_name || '—'}</div></div>
              <div><div className="db-table-muted" style={{ marginBottom: 4 }}>Email</div><div className="db-table-primary">{user?.email || '—'}</div></div>
              <div><div className="db-table-muted" style={{ marginBottom: 4 }}>Role</div><div><span className="db-badge purple" style={{ textTransform: 'capitalize' }}>{user?.role || 'organizer'}</span></div></div>
            </div>
          </div>
        </div>
      )}

      {section === 'settings' && (
        <div className="db-panel">
          <div className="db-panel-header"><div><h2 className="db-panel-title">Settings</h2><p className="db-panel-subtitle">Organizer settings.</p></div></div>
          <div className="db-panel-body">
<div style={{ display: 'grid', gap: 14, maxWidth: 560 }}>
              <p style={{ color: 'var(--text-muted)', lineHeight: 1.7 }}>Your organizer account is managed from your profile. Event visibility is controlled per event (Publish / Cancel) from My Events.</p>
              <div><span className="db-table-muted">Account email</span><div style={{ fontWeight: 600 }}>{user?.email || '—'}</div></div>
              <div><span className="db-table-muted">Role</span><div><span className="db-badge purple" style={{ textTransform: 'capitalize' }}>{user?.role || 'organizer'}</span></div></div>
              <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>To change your password or display name, use your attendee profile page security settings.</p>
              <Link to="/attendee/profile" className="db-btn db-btn-outline db-btn-sm" style={{ justifySelf: 'start' }}>Open profile &amp; security</Link>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  )
}
