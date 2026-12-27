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
    const fb = require('firebase-admin'); // listed in package.json; loaded lazily so the rest of the app runs without it
    if (fb.apps.length) { admin = { fb, app: fb.app(), mode: 'existing' }; return admin; }
    let cred = null; let credProblem = null;
    try { cred = credentials(); } catch (e) { credProblem = 'FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON'; }
    const projectId = (cred && cred.project_id) || process.env.FIREBASE_PROJECT_ID;
    if (!projectId) throw new Error('Firebase project id is not configured (set FIREBASE_PROJECT_ID)');
    // Verifying an ID token only needs the project id and Google's PUBLIC certificates, so a missing, deleted or rotated service-account key must not block sign-in.
    // The key is used only when it loads cleanly (it is then needed for nothing but the optional revoke check below).
    let app; let mode = 'project-id-only';
    if (cred) { try { app = fb.initializeApp({ credential: fb.credential.cert(cred), projectId }); mode = 'service-account'; } catch (e) { credProblem = 'service account key could not be loaded: ' + String(e.message).slice(0, 120); } }
    if (!app) app = fb.initializeApp({ projectId });
    admin = { fb, app, mode, projectId, credProblem };
    if (credProblem) console.warn('[firebase] ' + credProblem + ' - continuing with project id only (token verification still works).');
    return admin;
  } catch (e) { initError = e; throw e; }
}

/** Maps a firebase-admin error to a short, safe reason code + a message the user can act on. */
function classify(e) {
  const code = String((e && (e.code || e.errorInfo && e.errorInfo.code)) || '');
  const msg = String((e && e.message) || '');
  if (/id-token-expired/.test(code) || /expired/i.test(msg)) return { reason: 'expired', text: 'Your sign-in expired. Please sign in again.' };
  if (/id-token-revoked/.test(code)) return { reason: 'revoked', text: 'This session was revoked. Please sign in again.' };
  if (/aud|iss/i.test(msg) && /project|audience|issuer|expected/i.test(msg)) return { reason: 'wrong-project', text: 'Sign-in is set up for a different Firebase project (check FIREBASE_PROJECT_ID on the server).', status: 503 };
  if (/used too early|issued in the future|clock/i.test(msg)) return { reason: 'clock', text: 'Your device clock looks wrong. Set the time automatically and try again.' };
  if (/credentials are not configured|project id is not configured|Cannot find module/.test(msg)) return { reason: 'not-configured', text: 'Sign-in is not configured on the server yet', status: 503 };
  if (/ENOTFOUND|ETIMEDOUT|ECONNRESET|fetch|network|certificate/i.test(msg)) return { reason: 'network', text: 'Could not reach the sign-in service. Please try again in a moment.', status: 503 };
  return { reason: 'invalid', text: 'Sign-in token is invalid or expired. Please sign in again.' };
}

/** Verifies a Firebase ID token and returns the facts we rely on. Throws on any problem. */
async function verifyIdToken(idToken) {
  if (!idToken || typeof idToken !== 'string' || idToken.length > 4096) throw Object.assign(new Error('Missing sign-in token'), { status: 400 });
  let d;
  try {
    const a = getAdmin();
    // The revoke check needs a working service account; use it only when we have one and fall back to plain verification if that call itself fails.
    try { d = await a.fb.auth().verifyIdToken(idToken, a.mode === 'service-account' && process.env.FIREBASE_CHECK_REVOKED === '1'); }
    catch (e) { if (a.mode === 'service-account' && /credential|permission|invalid_grant|PERMISSION|getUser|auth\/internal-error|insufficient/i.test(String(e.message) + String(e.code))) d = await a.fb.auth().verifyIdToken(idToken, false); else throw e; }
  } catch (e) {
    const c = classify(e);
    console.warn(`[firebase] token rejected: reason=${c.reason} code=${(e && e.code) || '-'}`); // never the token itself
    throw Object.assign(new Error(c.text), { status: c.status || 401, reason: c.reason });
  }
  return {
    uid: d.uid, email: String(d.email || '').toLowerCase(), emailVerified: d.email_verified === true,
    name: d.name || null, provider: (d.firebase && d.firebase.sign_in_provider) || 'password', phone: d.phone_number || null,
  };
}

/** Safe status for the admin panel (never returns key material). */
function status() {
  const pub = publicConfig();
  let a = null; let err = null;
  try { a = getAdmin(); } catch (e) { err = String(e.message).slice(0, 160); }
  return { webConfig: pub.enabled, projectId: (a && a.projectId) || process.env.FIREBASE_PROJECT_ID || null, mode: a ? a.mode : 'unavailable', keyProblem: (a && a.credProblem) || null, error: err };
}

module.exports = { publicConfig, verifyIdToken, credentials, status, classify };
