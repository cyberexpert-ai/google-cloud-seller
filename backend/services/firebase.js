'use strict';
// Firebase Authentication (email+password with verification link, Google sign-in).
// The browser SDK config and the Admin SDK credentials both come from environment variables; nothing is hardcoded or committed.
let admin = null; let initError = null;

function publicConfig() {
  const e = process.env;
  const cfg = {
    apiKey: e.FIREBASE_API_KEY, authDomain: e.FIREBASE_AUTH_DOMAIN, projectId: e.FIREBASE_PROJECT_ID,
    storageBucket: e.FIREBASE_STORAGE_BUCKET, messagingSenderId: e.FIREBASE_MESSAGING_SENDER_ID, appId: e.FIREBASE_APP_ID,
    measurementId: e.FIREBASE_MEASUREMENT_ID, databaseURL: e.FIREBASE_DATABASE_URL,
  };
  const enabled = Boolean(cfg.apiKey && cfg.authDomain && cfg.projectId && cfg.appId);
  return { enabled, config: enabled ? Object.fromEntries(Object.entries(cfg).filter(([, v]) => v)) : null };
}

function credentials() {
  const e = process.env;
  if (e.FIREBASE_SERVICE_ACCOUNT_JSON) return JSON.parse(e.FIREBASE_SERVICE_ACCOUNT_JSON);
  if (e.FIREBASE_SERVICE_ACCOUNT_BASE64) return JSON.parse(Buffer.from(e.FIREBASE_SERVICE_ACCOUNT_BASE64, 'base64').toString('utf8'));
  if (e.FIREBASE_CLIENT_EMAIL && e.FIREBASE_PRIVATE_KEY) {
    return { project_id: e.FIREBASE_PROJECT_ID, client_email: e.FIREBASE_CLIENT_EMAIL, private_key: e.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n') };
  }
  return null;
}

function getAdmin() {
  if (admin) return admin;
  if (initError) throw initError;
  try {
    const cred = credentials();
    if (!cred) throw new Error('Firebase Admin credentials are not configured (set FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_SERVICE_ACCOUNT_BASE64)');
    const fb = require('firebase-admin'); // listed in package.json; loaded lazily so the rest of the app runs without it
    const app = fb.apps.length ? fb.app() : fb.initializeApp({ credential: fb.credential.cert(cred) });
    admin = { fb, app };
    return admin;
  } catch (e) { initError = e; throw e; }
}

/** Verifies a Firebase ID token and returns the facts we rely on. Throws on any problem. */
async function verifyIdToken(idToken) {
  if (!idToken || typeof idToken !== 'string' || idToken.length > 4096) throw Object.assign(new Error('Missing sign-in token'), { status: 400 });
  let d;
  try { d = await getAdmin().fb.auth().verifyIdToken(idToken, true); } catch (e) {
    if (/credentials are not configured|Cannot find module/.test(e.message)) throw Object.assign(new Error('Sign-in is not configured on the server yet'), { status: 503 });
    throw Object.assign(new Error('Sign-in token is invalid or expired. Please sign in again.'), { status: 401 });
  }
  return {
    uid: d.uid, email: String(d.email || '').toLowerCase(), emailVerified: d.email_verified === true,
    name: d.name || null, provider: (d.firebase && d.firebase.sign_in_provider) || 'password',
  };
}

module.exports = { publicConfig, verifyIdToken, credentials };
