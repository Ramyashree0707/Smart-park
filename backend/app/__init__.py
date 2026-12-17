import truststore

# Use Windows' managed certificate store so Firebase Admin HTTPS requests
# trust the same certificates as Edge and Windows-native networking.
truststore.inject_into_ssl()

import os
import ssl
import tempfile
from pathlib import Path
import certifi


def _configure_windows_grpc_roots():
    """Let gRPC trust the same Windows CAs used by Edge and curl."""
    if os.name != 'nt' or os.getenv('GRPC_DEFAULT_SSL_ROOTS_FILE_PATH'):
        return
    windows_roots = []
    for store in ('ROOT', 'CA'):
        for certificate, encoding, _trust in ssl.enum_certificates(store):
            if encoding == 'x509_asn':
                windows_roots.append(ssl.DER_cert_to_PEM_cert(certificate))
    if not windows_roots:
        return
    bundle = Path(tempfile.gettempdir()) / 'parkwise-grpc-roots.pem'
    ca_bundle = Path(certifi.where()).read_text(encoding='ascii')
    bundle.write_text(ca_bundle + '\n' + '\n'.join(windows_roots), encoding='ascii')
    os.environ['GRPC_DEFAULT_SSL_ROOTS_FILE_PATH'] = str(bundle)


_configure_windows_grpc_roots()

from flask import Flask
from flask_cors import CORS
from dotenv import load_dotenv
from .routes.api import api
from .services.firebase import initialize_firebase

def create_app():
    load_dotenv()
    app = Flask(__name__)
    app.config.from_prefixed_env()
    origins = [item.strip() for item in os.getenv('FRONTEND_ORIGINS', '').split(',') if item.strip()]
    # Vite may be opened with either hostname spelling on Windows. Permit both local origins.
    origins.extend(['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:5174', 'http://127.0.0.1:5174'])
    origins = list(dict.fromkeys(origins))
    CORS(app, resources={r'/api/*': {'origins': origins}}, allow_headers=['Content-Type', 'Authorization'], methods=['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'])
    initialize_firebase()
    app.register_blueprint(api, url_prefix='/api')
    @app.get('/health')
    def health():
        return {'status': 'ok', 'service': 'parkwise-api'}
    @app.errorhandler(404)
    def not_found(_):
        return {'error': 'Route not found'}, 404
    return app
