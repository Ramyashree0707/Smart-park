from datetime import datetime, timezone
from flask import Blueprint, g, request
from google.cloud.firestore_v1 import FieldFilter
from ..services.firebase import get_db
from ..services.security import authenticated, admin_required
from ..services.bookings import create_booking
from firebase_admin import firestore

api = Blueprint('api', __name__)

@api.get('/health')
def api_health():
    return {'status': 'ok'}

@api.post('/bookings')
@authenticated
def book():
    try:
        result = create_booking(g.identity['uid'], request.get_json(silent=True))
        return result, 201
    except ValueError as exc:
        return {'error': str(exc)}, 400
    except RuntimeError as exc:
        return {'error': str(exc)}, 503

@api.post('/admin/bookings/<booking_id>/fine')
@admin_required
def record_booking_fine(booking_id):
    payload = request.get_json(silent=True) or {}
    reason = payload.get('reason')
    fixed_fines = {'unauthorized': ('Unauthorized parking', 500), 'blocked_access': ('Blocked access', 500)}
    try:
        if reason == 'overstay':
            try:
                extra_hours = int(payload.get('extraHours', 1))
            except (TypeError, ValueError):
                return {'error': 'Overstay duration must be 1 to 24 whole hours.'}, 400
            if not 1 <= extra_hours <= 24:
                return {'error': 'Overstay duration must be 1 to 24 whole hours.'}, 400
            label, amount = f'Overstay ({extra_hours} extra hour(s))', 100 * extra_hours
        elif reason in fixed_fines:
            label, amount = fixed_fines[reason]
        else:
            return {'error': 'Choose a supported parking violation.'}, 400
        ref = get_db().collection('bookings').document(booking_id)
        item = ref.get()
        if not item.exists:
            return {'error': 'Booking not found.'}, 404
        if item.to_dict().get('status') == 'cancelled':
            return {'error': 'A cancelled booking cannot receive a violation fine.'}, 409
        if item.to_dict().get('fineAmount'):
            return {'error': 'A fine has already been recorded for this booking.'}, 409
        ref.update({'fineReason': label, 'fineAmount': amount, 'fineCurrency': 'INR', 'fineStatus': 'unpaid', 'finedAt': datetime.now(timezone.utc)})
        return {'id': booking_id, 'fineReason': label, 'fineAmount': amount, 'fineCurrency': 'INR', 'fineStatus': 'unpaid'}
    except RuntimeError as exc:
        return {'error': str(exc)}, 503

@api.post('/bookings/<booking_id>/cancel')
@authenticated
def cancel_booking(booking_id):
    try:
        db = get_db()
        ref = db.collection('bookings').document(booking_id)
        @firestore.transactional
        def cancel(transaction):
            item = ref.get(transaction=transaction)
            if not item.exists:
                return 'missing'
            data = item.to_dict()
            if data.get('userId') != g.identity['uid']:
                return 'forbidden'
            if data.get('status') != 'reserved':
                return 'conflict'
            transaction.update(ref, {'status': 'cancelled', 'cancelledAt': datetime.now(timezone.utc)})
            return 'ok'
        result = cancel(db.transaction())
        if result == 'missing': return {'error': 'Booking not found.'}, 404
        if result == 'forbidden': return {'error': 'You cannot cancel another user’s booking.'}, 403
        if result == 'conflict': return {'error': 'Only upcoming reservations can be cancelled.'}, 409
        return {'status': 'cancelled'}
    except RuntimeError as exc:
        return {'error': str(exc)}, 503

@api.get('/entry/<entry_code>')
def verify_entry_code(entry_code):
    try:
        matches = get_db().collection('bookings').where(filter=FieldFilter('entryCode', '==', entry_code)).limit(1).stream()
        booking = next(iter(matches), None)
        if booking is None:
            return {'error': 'This parking pass is not valid.'}, 404
        data = booking.to_dict()
        return {
            'valid': data.get('status') in ('reserved', 'active'),
            'bookingId': booking.id,
            'status': data.get('status'),
            'slotId': data.get('slotId'),
            'location': data.get('location'),
            'vehicleNumber': data.get('vehicleNumber'),
            'date': data.get('date'),
            'startTime': data.get('startTime'),
            'endTime': data.get('endTime'),
            'estimatedFee': data.get('estimatedFee'),
        }
    except RuntimeError as exc:
        return {'error': str(exc)}, 503

@api.get('/admin/slots')
@admin_required
def list_slots():
    try:
        docs = get_db().collection('parking_slots').stream()
        return {'slots': [{'id': d.id, **d.to_dict()} for d in docs]}
    except RuntimeError as exc:
        return {'error': str(exc)}, 503

@api.post('/admin/slots')
@admin_required
def add_slot():
    data = request.get_json(silent=True) or {}
    slot_id = str(data.get('id', '')).strip().upper()
    zone = str(data.get('zone', '')).strip().upper()
    location = str(data.get('location', 'Main Parking Lot')).strip()
    try:
        if not slot_id or len(slot_id) > 8 or not slot_id.isalnum() or not zone or len(zone) > 8 or not location or len(location) > 100:
            return {'error': 'Enter a valid space ID, zone, and parking location (up to 100 characters).'}, 400
        rate = float(data.get('ratePerHour', 20))
        if rate <= 0 or rate > 10000: return {'error': 'Rate must be between 0 and 10,000.'}, 400
        db = get_db()
        ref = db.collection('parking_slots').document(slot_id)
        if ref.get().exists: return {'error': 'A space with that ID already exists.'}, 409
        ref.set({'zone': zone, 'location': location, 'status': 'available', 'ratePerHour': rate, 'createdAt': datetime.now(timezone.utc)})
        return {'id': slot_id, 'zone': zone, 'location': location, 'status': 'available', 'ratePerHour': rate}, 201
    except (RuntimeError, ValueError) as exc:
        return {'error': str(exc)}, 503 if isinstance(exc, RuntimeError) else 400

@api.delete('/admin/slots/<slot_id>')
@admin_required
def delete_slot(slot_id):
    try:
        db = get_db()
        ref = db.collection('parking_slots').document(slot_id.upper())
        if not ref.get().exists: return {'error': 'Space not found.'}, 404
        active = list(db.collection('bookings').where(filter=FieldFilter('slotId', '==', slot_id.upper())).where(filter=FieldFilter('status', 'in', ['reserved', 'active'])).limit(1).stream())
        if active: return {'error': 'Cannot delete a space with upcoming or active bookings.'}, 409
        ref.delete()
        return {'status': 'deleted'}
    except RuntimeError as exc:
        return {'error': str(exc)}, 503

@api.patch('/admin/slots/<slot_id>')
@admin_required
def update_slot(slot_id):
    data = request.get_json(silent=True) or {}
    updates = {}
    if 'status' in data:
        if data['status'] not in ('available', 'occupied'):
            return {'error': 'Space status must be available or occupied.'}, 400
        updates['status'] = data['status']
    if 'zone' in data:
        zone = str(data['zone']).strip().upper()
        if not zone or len(zone) > 8:
            return {'error': 'Zone must contain 1 to 8 characters.'}, 400
        updates['zone'] = zone
    if 'location' in data:
        location = str(data['location']).strip()
        if not location or len(location) > 100:
            return {'error': 'Location must contain 1 to 100 characters.'}, 400
        updates['location'] = location
    if 'ratePerHour' in data:
        try:
            rate = float(data['ratePerHour'])
            if rate <= 0 or rate > 10000: raise ValueError()
            updates['ratePerHour'] = rate
        except (TypeError, ValueError):
            return {'error': 'Rate must be between 0 and 10,000.'}, 400
    if not updates:
        return {'error': 'Provide a valid status, zone, location, or ratePerHour to update.'}, 400
    try:
        ref = get_db().collection('parking_slots').document(slot_id.upper())
        if not ref.get().exists:
            return {'error': 'Space not found.'}, 404
        ref.update(updates)
        return {'id': slot_id.upper(), **updates}
    except RuntimeError as exc:
        return {'error': str(exc)}, 503

@api.post('/admin/seed')
@admin_required
def seed_slots():
    try:
        db = get_db()
        batch = db.batch()
        created = 0
        for letter in 'ABC':
            for number in range(1, 11):
                slot_id = letter + str(number).zfill(2)
                ref = db.collection('parking_slots').document(slot_id)
                if not ref.get().exists:
                    batch.set(ref, {'zone': letter, 'location': 'Main Parking Lot', 'status': 'available', 'ratePerHour': 20, 'createdAt': datetime.now(timezone.utc)})
                    created += 1
                else:
                    batch.set(ref, {'location': 'Main Parking Lot', 'ratePerHour': 20}, merge=True)
        batch.commit()
        return {'created': created}
    except RuntimeError as exc:
        return {'error': str(exc)}, 503

@api.get('/admin/analytics')
@admin_required
def analytics():
    try:
        db = get_db()
        slots = list(db.collection('parking_slots').stream())
        bookings = list(db.collection('bookings').stream())
        users = list(db.collection('users').stream())
        values = [b.to_dict() for b in bookings]
        return {'users': len(users), 'totalSlots': len(slots), 'availableSlots': sum(s.to_dict().get('status') == 'available' for s in slots), 'occupiedSlots': sum(s.to_dict().get('status') == 'occupied' for s in slots), 'totalBookings': len(values), 'revenue': round(sum(float(b.get('estimatedFee', 0)) for b in values if b.get('status') == 'completed'), 2)}
    except RuntimeError as exc:
        return {'error': str(exc)}, 503

@api.get('/admin/users')
@admin_required
def list_users():
    try:
        docs = get_db().collection('users').stream()
        return {'users': [{'uid': d.id, **d.to_dict()} for d in docs]}
    except RuntimeError as exc:
        return {'error': str(exc)}, 503

@api.patch('/admin/users/<uid>/role')
@admin_required
def update_user_role(uid):
    role = (request.get_json(silent=True) or {}).get('role')
    if role not in ('user', 'admin'):
        return {'error': 'Role must be user or admin.'}, 400
    if uid == g.identity['uid']:
        return {'error': 'You cannot change your own administrator role.'}, 400
    try:
        ref = get_db().collection('users').document(uid)
        if not ref.get().exists:
            return {'error': 'User not found.'}, 404
        ref.update({'role': role})
        return {'uid': uid, 'role': role}
    except RuntimeError as exc:
        return {'error': str(exc)}, 503

@api.get('/admin/bookings')
@admin_required
def list_all_bookings():
    try:
        docs = get_db().collection('bookings').stream()
        return {'bookings': [{'id': d.id, **d.to_dict()} for d in docs]}
    except RuntimeError as exc:
        return {'error': str(exc)}, 503

@api.patch('/admin/bookings/<booking_id>')
@admin_required
def update_booking_status(booking_id):
    status = (request.get_json(silent=True) or {}).get('status')
    if status not in ('active', 'completed', 'cancelled'):
        return {'error': 'Status must be active, completed, or cancelled.'}, 400
    try:
        ref = get_db().collection('bookings').document(booking_id)
        item = ref.get()
        if not item.exists:
            return {'error': 'Booking not found.'}, 404
        current = item.to_dict().get('status')
        allowed = {'reserved': {'active', 'cancelled'}, 'active': {'completed', 'cancelled'}}
        if status not in allowed.get(current, set()):
            return {'error': 'That reservation status cannot be changed to the requested value.'}, 409
        ref.update({'status': status, 'updatedAt': datetime.now(timezone.utc)})
        return {'id': booking_id, 'status': status}
    except RuntimeError as exc:
        return {'error': str(exc)}, 503
