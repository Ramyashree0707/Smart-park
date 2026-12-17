import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, CircleParking, Clock3, MapPin } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { api } from '../services/api'

export default function EntryVerify() {
  const { entryCode } = useParams()
  const [pass, setPass] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => { api('/entry/' + encodeURIComponent(entryCode)).then(setPass).catch(e => setError(e.message)) }, [entryCode])
  const valid = pass?.valid
  return <main className="entry-page"><section className={'entry-card ' + (valid ? 'entry-valid' : '')}><div className="entry-brand"><span><CircleParking size={22}/></span> Parkwise</div>{error ? <><div className="entry-result-icon entry-invalid-icon"><AlertTriangle size={26}/></div><h1>Pass could not be verified</h1><p>{error}</p></> : !pass ? <><div className="entry-result-icon"><CircleParking size={26}/></div><h1>Checking parking pass…</h1><p>Please wait while we verify this booking.</p></> : <><div className={'entry-result-icon ' + (valid ? 'entry-valid-icon' : 'entry-invalid-icon')}>{valid ? <CheckCircle2 size={26}/> : <AlertTriangle size={26}/>}</div><div className="entry-kicker">PARKWISE · PARKING PASS</div><h1>{valid ? 'Booking verified' : 'Pass not valid'}</h1><p>{valid ? 'This reservation is active. Please match the vehicle and time below.' : `This reservation is ${pass.status}. It cannot be used for entry.`}</p><dl className="entry-details"><div><dt><MapPin size={15}/> Location</dt><dd>{pass.location || 'Main Parking Lot'}</dd></div><div><dt><CircleParking size={15}/> Space</dt><dd>{pass.slotId}</dd></div><div><dt><Clock3 size={15}/> Date and time</dt><dd>{pass.date} · {pass.startTime}–{pass.endTime}</dd></div><div><dt>Vehicle</dt><dd>{pass.vehicleNumber}</dd></div><div><dt>Booking</dt><dd>{pass.bookingId}</dd></div><div><dt>Estimated price</dt><dd>₹{Number(pass.estimatedFee || 0).toFixed(2)}</dd></div></dl></>}</section></main>
}
