# Parkwise · Smart Parking System

A software-only smart parking mini project built with React, Vite, Tailwind CSS, Firebase Authentication, Cloud Firestore, and a Flask REST API. No physical sensors or paid services are required for local development.

## What is implemented

- Email/password registration, sign-in, logout, and password reset through Firebase Authentication.
- Firestore live listeners for parking spaces and the signed-in user's bookings.
- Slot directory with search, status filters, and a reservation form with estimated charges.
- Flask ID-token verification, authorization, input validation, booking cancellation, slot administration, and sample data seeding.
- Firestore transaction checks for overlapping reservations on the same space and date.
- Firestore security rules and query indexes.
- Responsive dashboard with activity chart, booking history, and admin controls.

Demo parking cards and chart values appear only when Firebase has not been configured. They are not written to local storage and cannot be reserved. Real sign-in, data, and booking operations require a Firebase project and Flask service-account configuration.

## Requirements

- Node.js 20 or later and npm.
- Python 3.10 or later.
- A Firebase project on the no-cost Spark plan. Enable Authentication → Email/Password and create a Cloud Firestore database.
- For local Flask access, a Firebase service-account JSON kept outside this repository. Do not upload or commit it.

## Configure Firebase

1. In the Firebase console, create a project and register a Web app.
2. Enable Email/Password under Authentication → Sign-in method.
3. Create a Firestore database in production mode.
4. Copy the web app configuration values to frontend/.env (copy frontend/.env.example first).
5. In Project settings → Service accounts, create a private key for local backend development. Save it outside this project, then copy backend/.env.example to backend/.env. Set FIREBASE_PROJECT_ID and GOOGLE_APPLICATION_CREDENTIALS to the full path of that key.
6. In Firebase console → Firestore → Rules, deploy or paste firebase/firestore.rules. For local CLI deployment, install Firebase CLI and run: firebase deploy --only firestore:rules,firestore:indexes
7. Promote your own account to admin after registering. In Firestore, open users/{your Firebase Auth UID} and change role from user to admin. Keep the UID and email intact. Admin operations are checked by Flask against this server-side profile.

The web configuration is public by design; Firestore rules and Firebase Authentication provide access control. The Admin SDK key is private and must never be placed in frontend/ or a deployed frontend.

## Run locally in VS Code

Open two integrated terminals in the project folder.

Terminal 1 — frontend:

    cd frontend
    Copy-Item .env.example .env
    npm install
    npm run dev

Fill in frontend/.env before trying account or cloud features. Vite serves the application at http://localhost:5173.

Terminal 2 — Flask API:

    cd backend
    Copy-Item .env.example .env
    py -m venv .venv
    .\.venv\Scripts\Activate.ps1
    py -m pip install -r requirements.txt
    py app.py

Set credentials in backend/.env, then check http://127.0.0.1:5000/health. The first admin can add thirty sample spaces from the Administration page.

## Booking rules

The server accepts same-day reservations whose exit time is after entry time. Charges are calculated server-side from the space's hourly rate. Reservations for the same space and date cannot overlap; the check and booking creation run in one Firestore transaction. A reservation can be cancelled by its owner while its status is reserved. Occupied spaces are unavailable for booking. Date ranges crossing midnight are intentionally not supported in this mini-project version.

## API overview

All private endpoints require Authorization: Bearer <Firebase ID token>.

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | /health, /api/health | Public | Service health |
| POST | /api/bookings | Signed-in user | Create an overlap-checked reservation |
| POST | /api/bookings/{id}/cancel | Booking owner | Cancel an upcoming reservation |
| GET | /api/admin/slots | Admin | List spaces |
| POST | /api/admin/slots | Admin | Add a space |
| DELETE | /api/admin/slots/{id} | Admin | Delete a space with no active bookings |
| POST | /api/admin/seed | Admin | Add 30 sample spaces |
| GET | /api/admin/analytics | Admin | Counts and completed-booking revenue |
| GET | /api/admin/users | Admin | List accounts |
| PATCH | /api/admin/users/{uid}/role | Admin | Change another account's role |
| GET | /api/admin/bookings | Admin | List reservations |
| PATCH | /api/admin/bookings/{id} | Admin | Advance or cancel reservation status |

## Deploy

### Frontend on Firebase Hosting

Firebase Hosting serves the built static React application; it does not run Flask.

    cd frontend
    npm run build
    cd ..
    npx firebase-tools login
    npx firebase-tools use --add
    npx firebase-tools deploy --only hosting,firestore:rules,firestore:indexes

Set VITE_API_URL in the frontend build environment to the public HTTPS URL where Flask is hosted, then rebuild. Add the deployed Hosting domain under Firebase Authentication → Settings → Authorized domains.

### Flask API

Deploy backend/ as a separate Python web service with gunicorn -w 2 -b 0.0.0.0:$PORT app:app (the provider supplies PORT). Configure FIREBASE_PROJECT_ID, FRONTEND_ORIGINS (your Hosting origin), and private service-account credentials as provider secrets. Never place a service-account file in the frontend or public repository.

Free allowances and platform terms change. Verify current quotas before deployment. Firebase Spark covers eligible Firebase usage within its current limits; free third-party Flask hosts may sleep, cap usage, or change plans, and some require billing details. Do not enable billing-dependent Google Cloud services for this project without checking the account and cost terms.

## Validation

The frontend production build can be checked with cd frontend; npm run build. Check Flask imports and startup with the backend environment activated using py -m compileall app and py app.py. End-to-end account, Firestore, and simultaneous-booking checks require configured Firebase credentials and a running Firebase project.
