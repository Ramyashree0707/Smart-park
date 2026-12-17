import re
import uuid
import math
import secrets
from datetime import datetime, timezone
from firebase_admin import firestore
from .firebase import get_db

def create_booking(uid, payload):
    required = ('slotId', 'vehicleNumber', 'date', 'startTime', 'endTime')
    if not isinstance(payload, dict) or any(not isinstance(payload.get(k), str) or not payload[k].strip() for k in required):
        raise ValueError('Provide a parking space, vehicle registration, date, entry time, and exit time.')
    slot_id = payload['slotId'].strip().upper()
    vehicle = re.sub(r'\s+', ' ', payload['vehicleNumber'].strip().upper())
    try:
        start = datetime.strptime(payload['startTime'], '%H:%M').time()
        end = datetime.strptime(payload['endTime'], '%H:%M').time()
        day = datetime.strptime(payload['date'], '%Y-%m-%d').date()
    except ValueError as exc:
        raise ValueError('Use a valid date and 24-hour entry/exit times.') from exc
    if len(vehicle) < 3 or len(vehicle) > 15 or not re.fullmatch(r'[A-Z0-9 -]+', vehicle):
        raise ValueError('Enter a valid vehicle registration (3–15 letters or numbers).')
    if start >= end:
        raise ValueError('Exit time must be later than entry time on the selected date.')
    if day < datetime.now(timezone.utc).date():
        raise ValueError('The parking date cannot be in the past.')
    start_dt = datetime.combine(day, start)
    end_dt = datetime.combine(day, end)
    db = get_db()
    slot_ref = db.collection('parking_slots').document(slot_id)
    # A shared lock document makes concurrent first reservations for an empty
    # slot/day conflict and retry before the overlap query is evaluated again.
    lock_ref = db.collection('booking_locks').document(slot_id + '_' + day.isoformat())
    booking_ref = db.collection('bookings').document(uuid.uuid4().hex)
    query = db.collection('bookings').where('slotId', '==', slot_id).where('date', '==', day.isoformat()).where('status', 'in', ['reserved', 'active'])
    @firestore.transactional
    def reserve(transaction):
        lock = lock_ref.get(transaction=transaction)
        slot = slot_ref.get(transaction=transaction)
        if not slot.exists:
            raise ValueError('That parking space no longer exists.')
        slot_data = slot.to_dict()
        if slot_data.get('status') == 'occupied':
            raise ValueError('That parking space is currently occupied.')
        conflicts = transaction.get(query)
        for conflict in conflicts:
            existing = conflict.to_dict()
            existing_start = datetime.combine(day, datetime.strptime(existing['startTime'], '%H:%M').time())
            existing_end = datetime.combine(day, datetime.strptime(existing['endTime'], '%H:%M').time())
            if start_dt < existing_end and end_dt > existing_start:
                raise ValueError('That parking space is already reserved for part of this time.')
        hours = (end_dt - start_dt).total_seconds() / 3600
        rate = float(slot_data.get('ratePerHour', 20))
        fee = round(math.ceil(hours) * rate, 2)
        location = str(payload.get('location') or slot_data.get('location') or 'Main Parking Lot').strip()[:100]
        data = {'userId': uid, 'slotId': slot_id, 'location': location, 'vehicleNumber': vehicle, 'date': day.isoformat(), 'startTime': start.strftime('%H:%M'), 'endTime': end.strftime('%H:%M'), 'estimatedFee': fee, 'entryCode': secrets.token_urlsafe(18), 'status': 'reserved', 'createdAt': firestore.SERVER_TIMESTAMP}
        transaction.set(lock_ref, {'revision': (lock.to_dict() or {}).get('revision', 0) + 1, 'updatedAt': firestore.SERVER_TIMESTAMP})
        transaction.create(booking_ref, data)
        return {'bookingId': booking_ref.id, **data, 'createdAt': None}
    return reserve(db.transaction())
