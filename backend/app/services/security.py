from functools import wraps
from flask import g, request
from .firebase import verify_token, get_db

def authenticated(handler):
    @wraps(handler)
    def wrapped(*args, **kwargs):
        header = request.headers.get('Authorization', '')
        if not header.startswith('Bearer '):
            return {'error': 'Sign in is required.'}, 401
        try:
            g.identity = verify_token(header[7:].strip())
        except ValueError as exc:
            return {'error': str(exc)}, 401
        return handler(*args, **kwargs)
    return wrapped

def admin_required(handler):
    @authenticated
    @wraps(handler)
    def wrapped(*args, **kwargs):
        try:
            profile = get_db().collection('users').document(g.identity['uid']).get()
            if not profile.exists or profile.to_dict().get('role') != 'admin':
                return {'error': 'Administrator access is required.'}, 403
        except RuntimeError as exc:
            return {'error': str(exc)}, 503
        return handler(*args, **kwargs)
    return wrapped
