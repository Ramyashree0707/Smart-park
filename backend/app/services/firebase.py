import os
import firebase_admin
from firebase_admin import credentials
from firebase_admin import auth, firestore
from firebase_admin.exceptions import FirebaseError

_db = None
_init_error = None

def initialize_firebase():
    global _db, _init_error
    try:
        if not firebase_admin._apps:
            options = {}
            project_id = os.getenv('FIREBASE_PROJECT_ID')
            if project_id:
                options['projectId'] = project_id
            credential_path = os.getenv('GOOGLE_APPLICATION_CREDENTIALS')
            # Avoid falling through to Google's cloud-only metadata server on Windows.
            credential = credentials.Certificate(credential_path) if credential_path else credentials.ApplicationDefault()
            firebase_admin.initialize_app(credential=credential, options=options or None)
        _db = firestore.client()
        _init_error = None
    except Exception as exc:
        _db = None
        _init_error = str(exc)

def get_db():
    if _db is None:
        detail = f' Firebase setup detail: {_init_error}' if _init_error else ''
        raise RuntimeError('Firebase Admin is not configured. Check FIREBASE_PROJECT_ID and GOOGLE_APPLICATION_CREDENTIALS in backend/.env.' + detail)
    return _db

def verify_token(token):
    try:
        # Verify the signed Firebase ID token. Revocation checking requires an
        # additional Auth user lookup and can fail for service accounts without
        # the extra Identity Toolkit permissions; ID tokens still expire normally.
        return auth.verify_id_token(token)
    except (FirebaseError, ValueError) as exc:
        # Preserve the verification reason so local setup errors (wrong project,
        # expired token, or certificate/network failure) can be diagnosed.
        message = str(exc)
        if 'CertificateFetchError' in message or 'WinError 10013' in message or 'Failed to establish a new connection' in message:
            raise ValueError('Windows is blocking Flask/Python from reaching Google Firebase over HTTPS (www.googleapis.com:443). Allow Python through Windows Firewall or your antivirus, ensure outbound HTTPS is permitted, then restart Flask and sign in again. Do not change the Firebase API-key restrictions for this certificate-fetch error.') from exc
        raise ValueError(f'Firebase token verification failed ({type(exc).__name__}): {exc}') from exc
