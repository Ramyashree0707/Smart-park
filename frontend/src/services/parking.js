import { collection, onSnapshot, query, where } from 'firebase/firestore'
import { db } from './firebase'
export const watchSlots = (callback, error) => onSnapshot(collection(db, 'parking_slots'), snap => callback(snap.docs.map(d => ({ id: d.id, ...d.data() }))), error)
export const watchBookings = (uid, callback, error) => onSnapshot(query(collection(db, 'bookings'), where('userId', '==', uid)), snap => callback(snap.docs.map(d => ({ id: d.id, ...d.data() }))), error)
