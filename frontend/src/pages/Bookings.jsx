import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, CalendarDays, CarFront, CircleParking, Clock3, MapPin, QrCode, X } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { watchBookings } from '../services/parking'
import { api } from '../services/api'

function passText(b) {
  return `${window.location.origin}/entry/${encodeURIComponent(b.entryCode)}`
}

export default function Bookings() {
  const { user, firebaseReady: ready } = useAuth(); const [bookings, setBookings] = useState([]); const [filter, setFilter] = useState('all'); const [error, setError] = useState('')
  useEffect(() => { if (!ready) return; return watchBookings(user.uid, setBookings, e => setError(e.message)) }, [ready, user.uid])
  const filtered = useMemo(() => bookings.filter(b => filter === 'all' || b.status === filter), [bookings, filter])
  async function cancel(id) { try { await api('/bookings/' + id + '/cancel', { method: 'POST' }) } catch (e) { setError(e.message) } }
  return <div className="bookings-page"><div className="page-heading"><div><div className="eyebrow muted"><CalendarDays size={14}/> YOUR PARKING</div><h1>My bookings</h1><p>Keep track of every reservation, past and upcoming.</p></div><Link to="/parking" className="primary-button"><CarFront size={17}/> Find a spot</Link></div>
    {!ready && <div className="setup-banner"><CircleParking size={19}/><div><strong>Your bookings will appear here</strong><span>Connect Firebase and sign in to create and manage cloud reservations.</span></div><Link to="/parking">Browse parking <ArrowRight size={15}/></Link></div>}
    {error && <div className="error-alert">{error}</div>}<div className="booking-filters">{['all','reserved','active','completed','cancelled'].map(x => <button onClick={() => setFilter(x)} className={filter === x ? 'filter-active' : ''} key={x}>{x[0].toUpperCase() + x.slice(1)}{x === 'all' && <span>{bookings.length}</span>}</button>)}</div>
    {filtered.length ? <div className="booking-list">{filtered.map(b => <article className="booking-card booking-card-ticket" key={b.id}><div className="booking-card-icon"><CarFront size={21}/></div><div className="booking-card-main"><div className="booking-card-title"><h3>Spot {b.slotId}</h3><span className={'status-pill ' + b.status}>{b.status}</span></div><span className="booking-ref">Booking {b.id}</span><div className="booking-meta"><span><MapPin size={15}/>{b.location || 'Main Parking Lot'}</span><span><CalendarDays size={15}/>{b.date}</span><span><Clock3 size={15}/>{b.startTime}–{b.endTime}</span><span><CarFront size={15}/>{b.vehicleNumber}</span></div>{b.fineAmount > 0 && <div className="fine-notice"><strong>Fine: ₹{Number(b.fineAmount).toFixed(2)} · {b.fineStatus || 'unpaid'}</strong><span>{b.fineReason}</span></div>}</div><div className="booking-price"><strong>₹{Number(b.estimatedFee || 0).toFixed(2)}</strong><span>estimated fee</span>{b.status === 'reserved' && <button onClick={() => cancel(b.id)} className="cancel-booking"><X size={14}/> Cancel</button>}</div><div className="booking-qr-wrap">{b.entryCode ? <><div className="booking-qr"><QRCodeSVG value={passText(b)} size={100} level="M" includeMargin/></div><span><QrCode size={13}/> Show at entry</span></> : <span className="qr-unavailable">QR pass is available for new bookings</span>}</div></article>)}</div> : <div className="empty-bookings"><div className="empty-icon"><CalendarDays size={20}/></div><h3>{ready ? 'No bookings found' : 'No bookings to show'}</h3><p>{ready ? 'Try a different filter or book your next parking spot.' : 'Once you make a reservation, it will be listed here.'}</p><Link to="/parking" className="outline-button">Find a parking spot <ArrowRight size={15}/></Link></div>}
  </div>
}
