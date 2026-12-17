import { useEffect, useMemo, useRef, useState } from 'react'
import { Bot, CarFront, Check, CircleParking, Clock3, Filter, MapPin, Mic, Search, ShieldCheck, Sparkles, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { watchSlots } from '../services/parking'
import { api } from '../services/api'

const demo = Array.from({ length: 30 }, (_, i) => ({ id: String.fromCharCode(65 + Math.floor(i / 10)) + String(i % 10 + 1).padStart(2, '0'), zone: String.fromCharCode(65 + Math.floor(i / 10)), location: 'Main Parking Lot', status: i % 5 === 0 ? 'occupied' : i % 7 === 0 ? 'reserved' : 'available', ratePerHour: 20 }))
const voiceLanguages = [{ name: 'English', code: 'en-IN' }, { name: 'Hindi', code: 'hi-IN' }, { name: 'Tamil', code: 'ta-IN' }, { name: 'Telugu', code: 'te-IN' }, { name: 'Kannada', code: 'kn-IN' }, { name: 'Malayalam', code: 'ml-IN' }]

function localDate(offset = 0) {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
}

function parseTime(value) {
  const match = value.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i)
  if (!match) return null
  let hour = Number(match[1]); const minute = Number(match[2] || 0); const meridiem = match[3]?.toLowerCase()
  if (hour > 23 || minute > 59 || (meridiem && (hour < 1 || hour > 12))) return null
  if (meridiem === 'pm' && hour !== 12) hour += 12
  if (meridiem === 'am' && hour === 12) hour = 0
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

function understandRequest(text) {
  const normalized = text.toLowerCase()
  const date = /\btomorrow\b/.test(normalized) ? localDate(1) : /\btoday\b/.test(normalized) ? localDate() : (normalized.match(/\b(20\d{2}-\d{2}-\d{2})\b/) || [])[1] || ''
  const range = normalized.match(/(.+?)\s+(?:to|until|till|-)\s+(.+)/)
  const start = range ? parseTime(range[1]) : null
  const end = range ? parseTime(range[2]) : null
  const zoneMatch = normalized.match(/\bzone\s*([a-z0-9]+)\b/)
  const zone = zoneMatch?.[1]?.toUpperCase() || ''
  const missing = []
  if (!date) missing.push('date (say “today”, “tomorrow”, or YYYY-MM-DD)')
  if (!start || !end) missing.push('time range (for example “10 AM to 12 PM”)')
  if (start && end && start >= end) return { error: 'The end time must be later than the start time on the same day.' }
  if (date && date < localDate()) return { error: 'That date is in the past. Please choose today or a future date.' }
  if (missing.length) return { prompt: `Please include the ${missing.join(' and ')}. Example: “Book Zone B tomorrow from 10 AM to 12 PM.”` }
  return { date, start, end, zone }
}

export default function Parking() {
  const { firebaseReady: ready } = useAuth()
  const [slots, setSlots] = useState([]); const [search, setSearch] = useState(''); const [locationSearch, setLocationSearch] = useState(''); const [filter, setFilter] = useState('all'); const [zoneFilter, setZoneFilter] = useState('all'); const [selected, setSelected] = useState(null)
  const [vehicle, setVehicle] = useState(''); const [date, setDate] = useState(''); const [start, setStart] = useState(''); const [end, setEnd] = useState(''); const [error, setError] = useState(''); const [success, setSuccess] = useState(''); const [busy, setBusy] = useState(false)
  const [request, setRequest] = useState(''); const [assistantMessage, setAssistantMessage] = useState(''); const [assistantResults, setAssistantResults] = useState(null); const [listening, setListening] = useState(false); const [voiceLanguage, setVoiceLanguage] = useState('en-IN'); const [bookingLocation, setBookingLocation] = useState('')
  const recognitionRef = useRef(null)
  useEffect(() => { if (!ready) return; return watchSlots(setSlots, e => setError(e.message)) }, [ready])
  useEffect(() => () => recognitionRef.current?.stop(), [])
  const items = ready ? slots : demo
  const filtered = useMemo(() => items.filter(s => (filter === 'all' || s.status === filter) && (zoneFilter === 'all' || String(s.zone || '').toUpperCase() === zoneFilter) && s.id.toLowerCase().includes(search.toLowerCase()) && String(s.location || '').toLowerCase().includes(locationSearch.toLowerCase())), [items, filter, zoneFilter, search, locationSearch])
  const availableCount = items.filter(s => s.status === 'available').length
  const occupiedCount = items.filter(s => s.status === 'occupied').length
  const reservedCount = items.filter(s => s.status === 'reserved').length
  const hours = start && end ? Math.max(0, (new Date('2000-01-01T' + end) - new Date('2000-01-01T' + start)) / 3600000) : 0
  const fee = Math.ceil(hours) * Number(selected?.ratePerHour || 20)

  function chooseSlot(slot, bookingDate = '', bookingStart = '', bookingEnd = '') {
    setSelected(slot); setDate(bookingDate); setStart(bookingStart); setEnd(bookingEnd); setBookingLocation(slot.location || locationSearch); setError(''); setSuccess('')
  }
  function submitRequest(text = request) {
    setRequest(text); setAssistantMessage(''); setAssistantResults(null)
    if (!text.trim()) { setAssistantMessage('Type or say what you need, such as “Book Zone B tomorrow from 10 AM to 12 PM.”'); return }
    const parsed = understandRequest(text)
    if (parsed.error || parsed.prompt) { setAssistantMessage(parsed.error || parsed.prompt); return }
    const choices = items.filter(s => s.status === 'available' && (!parsed.zone || String(s.zone || '').toUpperCase() === parsed.zone)).sort((a, b) => a.id.localeCompare(b.id))
    const summary = choices.length ? `I found ${choices.length} currently available ${parsed.zone ? `Zone ${parsed.zone} ` : ''}space${choices.length === 1 ? '' : 's'} for ${parsed.date}, ${parsed.start}–${parsed.end}. Choose one to review.` : `I couldn't find a currently available ${parsed.zone ? `Zone ${parsed.zone} ` : ''}space. Try another zone or time.`
    setAssistantResults({ ...parsed, choices }); setAssistantMessage(summary); setRequest('')
  }
  function startVoice() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) { setAssistantMessage('Voice input is not supported in this browser. Use the text box, or try current Microsoft Edge or Chrome.'); return }
    const recognition = new SpeechRecognition(); recognition.lang = voiceLanguage; recognition.interimResults = false; recognitionRef.current = recognition
    recognition.onstart = () => setListening(true)
    recognition.onend = () => setListening(false)
    recognition.onerror = () => { setListening(false); setAssistantMessage('I could not hear that clearly. Check microphone permission, then try again or type your request.') }
    recognition.onresult = event => { const spoken = event.results[0][0].transcript; setRequest(spoken); setAssistantMessage('Voice converted to text. Review the transcript, then choose Find parking.') }
    recognition.start()
  }
  async function book(e) {
    e.preventDefault(); setError(''); setSuccess(''); setBusy(true)
    try { const result = await api('/bookings', { method: 'POST', body: JSON.stringify({ slotId: selected.id, location: bookingLocation, vehicleNumber: vehicle, date, startTime: start, endTime: end }) }); setSuccess('Reservation confirmed · ' + result.bookingId); setSelected(null); setVehicle(''); setBookingLocation(''); setDate(''); setStart(''); setEnd(''); setAssistantResults(null); setAssistantMessage('Your booking is confirmed.') }
    catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  return <div className="parking-page">
    <section className="parking-hero relative isolate overflow-hidden rounded-[26px] px-7 py-7 text-white shadow-xl shadow-slate-900/10 sm:px-9 sm:py-9">
      <div className="hero-orb hero-orb-one"/><div className="hero-orb hero-orb-two"/>
      <div className="relative z-10 flex flex-wrap items-start justify-between gap-5">
        <div><div className="mb-3 flex items-center gap-2 text-[10px] font-bold tracking-[.18em] text-emerald-200"><MapPin size={14}/> PARKWISE · SMART PARKING</div><h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Find your space</h1><p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">Less circling, more arriving. Find and reserve a spot in a few quick steps.</p></div>
        <div className="hero-live-pill"><span className="live-dot"/> Live parking <span className="hero-live-divider"/> 24/7</div>
      </div>
      <div className="relative z-10 mt-7 grid grid-cols-1 gap-3 sm:mt-8 sm:grid-cols-3">
        <div className="hero-stat"><span className="hero-stat-icon available-icon"><CircleParking size={18}/></span><span><strong>{availableCount}</strong><small>Available now</small></span></div>
        <div className="hero-stat"><span className="hero-stat-icon occupied-icon"><CarFront size={18}/></span><span><strong>{occupiedCount}</strong><small>Currently occupied</small></span></div>
        <div className="hero-stat"><span className="hero-stat-icon reserved-icon"><Clock3 size={18}/></span><span><strong>{reservedCount}</strong><small>Reserved</small></span></div>
      </div>
    </section>
    {!ready && <div className="setup-banner"><ShieldCheck size={19}/><div><strong>Demo preview</strong><span>Connect Firebase to load live availability and make real reservations.</span></div></div>}
    {success && <div className="success-alert book-success"><Check size={17}/>{success}<button onClick={() => setSuccess('')}><X size={15}/></button></div>}

    <section className="booking-assistant" aria-labelledby="assistant-title">
      <div className="assistant-topline"><div className="assistant-heading"><div className="assistant-mark"><Sparkles size={20}/></div><div><div className="eyebrow muted"><Bot size={14}/> VOICE &amp; TEXT BOOKING</div><h2 id="assistant-title">Your parking, your way</h2><p>Tell us when and where. We’ll find an available spot for you.</p></div></div><span className="assistant-secure"><ShieldCheck size={14}/> Secure booking</span></div>
      <form className="assistant-form" onSubmit={e => { e.preventDefault(); submitRequest() }}><label className="assistant-input-wrap"><Search size={18}/><input aria-label="Describe the parking you need" value={request} onChange={e => setRequest(e.target.value)} placeholder="Try “Zone B tomorrow, 10 AM to 12 PM”"/><kbd>↵</kbd></label><select className="voice-language" aria-label="Voice input language" value={voiceLanguage} onChange={e => setVoiceLanguage(e.target.value)}>{voiceLanguages.map(language => <option key={language.code} value={language.code}>{language.name}</option>)}</select><button className={`assistant-mic ${listening ? 'listening' : ''}`} type="button" onClick={startVoice} aria-label={listening ? 'Listening' : 'Use voice input'} title="Transcribe in selected language"><Mic size={18}/><span>{listening ? 'Listening…' : 'Speak'}</span></button><button className="assistant-submit" type="submit"><Search size={17}/><span>Find parking</span></button></form>
      <div className="assistant-quick-label">QUICK SEARCH</div><div className="assistant-quick-prompts"><button type="button" onClick={() => submitRequest('Find parking today from 2 PM to 4 PM')}><Clock3 size={14}/> Today · 2–4 PM</button><button type="button" onClick={() => submitRequest('Find parking tomorrow from 9 AM to 11 AM')}><Clock3 size={14}/> Tomorrow · 9–11 AM</button><button type="button" onClick={() => submitRequest('Find parking Zone B tomorrow from 10 AM to 12 PM')}><MapPin size={14}/> Zone B · tomorrow</button></div>
      {assistantMessage && <div className={`assistant-message ${assistantResults?.choices.length ? 'assistant-message-good' : ''}`} role="status">{assistantResults?.choices.length ? <Check size={17}/> : <Bot size={17}/>}<span>{assistantMessage}</span></div>}
      {assistantResults?.choices.length > 0 && <div className="assistant-options"><div className="assistant-options-heading"><div><strong>Best matches</strong><small>{assistantResults.date} · {assistantResults.start}–{assistantResults.end}</small></div><span>{assistantResults.choices.length} spots</span></div><div className="assistant-option-grid">{assistantResults.choices.slice(0, 6).map(slot => <article className="assistant-option" key={slot.id}><div className="assistant-option-id"><span><CircleParking size={17}/></span><div><strong>{slot.id}</strong><small>Zone {slot.zone || '—'} · {'\u20B9'}{Number(slot.ratePerHour || 20).toFixed(2)}/hour</small></div></div><button type="button" className="assistant-book-link" onClick={() => chooseSlot(slot, assistantResults.date, assistantResults.start, assistantResults.end)}>Choose spot <span>→</span></button></article>)}</div><small className="assistant-footnote">We’ll check availability again before confirming. You won’t be booked until you confirm.</small></div>}
    </section>

    <section className="parking-directory panel">
      <div className="directory-heading"><div><div className="eyebrow muted">THE PARKING LOT</div><h2>Explore spaces</h2><p>Pick a spot or narrow the list by status and zone.</p></div><div className="directory-count"><strong>{filtered.length}</strong><span>spaces shown</span></div></div>
      <div className="directory-toolbar"><label className="directory-search"><Search size={17}/><input aria-label="Search spaces by ID" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by space ID"/>{search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search"><X size={14}/></button>}</label><label className="directory-search"><MapPin size={17}/><input aria-label="Filter spaces by location" value={locationSearch} onChange={e => setLocationSearch(e.target.value)} placeholder="Enter parking location"/>{locationSearch && <button type="button" onClick={() => setLocationSearch('')} aria-label="Clear location"><X size={14}/></button>}</label><div className="directory-filters" aria-label="Filter spaces by status"><Filter size={16}/>{['all','available','occupied','reserved'].map(x => <button key={x} className={filter === x ? 'filter-active' : ''} onClick={() => setFilter(x)}>{x === 'all' ? 'All spaces' : x[0].toUpperCase() + x.slice(1)}</button>)}</div></div>
      <div className="zone-filter-row"><span>ZONE</span>{['all','A','B','C'].map(zone => <button key={zone} className={zoneFilter === zone ? 'zone-filter-active' : ''} onClick={() => setZoneFilter(zone)}>{zone === 'all' ? 'All zones' : `Zone ${zone}`}</button>)}</div>
      {items.length === 0 && ready ? <div className="empty-slots"><CircleParking size={28}/><h3>No spaces have been added yet</h3><p>Ask an administrator to add parking spaces to this lot.</p></div> : filtered.length === 0 ? <div className="empty-slots"><Search size={25}/><h3>No matching spaces</h3><p>Try changing your search or filters.</p><button type="button" className="assistant-book-link" onClick={() => { setSearch(''); setLocationSearch(''); setFilter('all'); setZoneFilter('all') }}>Clear filters →</button></div> : <div className="slots-grid">{filtered.map(s => <button key={s.id} disabled={s.status !== 'available' || !ready} className={'slot-card slot-' + s.status} onClick={() => chooseSlot(s)}><div className="slot-card-top"><span className="slot-icon"><CarFront size={21}/></span><span className={`space-status status-${s.status}`}><i/> {s.status}</span></div><strong>{s.id}</strong><span className="slot-zone-label">{s.location || 'Main Parking Lot'} · Zone {s.zone || '—'}</span><span className="slot-rate">{'\u20B9'}{Number(s.ratePerHour || 20).toFixed(2)} <small>/ hour</small></span></button>)}</div>}
    </section>
    {selected && <div className="modal-backdrop" onClick={e => { if (e.target === e.currentTarget) setSelected(null) }}><div className="booking-modal"><button className="modal-close" onClick={() => setSelected(null)}><X size={19}/></button><div className="modal-icon"><CarFront size={22}/></div><div className="eyebrow muted">REVIEW YOUR RESERVATION</div><h2>Spot {selected.id}</h2><p className="modal-subtitle">Zone {selected.zone || '—'} · {'\u20B9'}{Number(selected.ratePerHour || 20).toFixed(2)} per hour</p>{error && <div className="error-alert">{error}</div>}<form onSubmit={book}><label>Parking location<input required maxLength="100" value={bookingLocation} onChange={e => setBookingLocation(e.target.value)} placeholder="Enter your destination or lot address"/></label><label>Vehicle registration<input required maxLength="15" value={vehicle} onChange={e => setVehicle(e.target.value.toUpperCase())} placeholder="e.g. KA 01 AB 1234"/></label><label>Parking date<input required type="date" min={localDate()} value={date} onChange={e => setDate(e.target.value)}/></label><div className="form-row"><label>Entry time<input required type="time" value={start} onChange={e => setStart(e.target.value)}/></label><label>Exit time<input required type="time" value={end} onChange={e => setEnd(e.target.value)}/></label></div><div className="fee-estimate"><span><Clock3 size={16}/> Estimated charge</span><strong>{'\u20B9'}{fee.toFixed(2)}</strong></div><button className="primary-button auth-submit" disabled={busy}>{busy ? 'Reserving…' : 'Confirm reservation'}</button></form></div></div>}
  </div>
}
