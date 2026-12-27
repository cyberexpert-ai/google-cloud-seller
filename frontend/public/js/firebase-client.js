// Firebase Authentication (email + password with verification link, Google sign-in).
// Loaded only when the server reports that FIREBASE_* variables are configured. No secrets live here: the web config is public by design.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, GoogleAuthProvider, signInWithPopup, updateProfile, signOut, RecaptchaVerifier, linkWithPhoneNumber } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';

const MESSAGES = {
  'auth/invalid-credential': 'Invalid email or password.', 'auth/wrong-password': 'Invalid email or password.', 'auth/user-not-found': 'Invalid email or password.',
  'auth/email-already-in-use': 'This email is already registered. Please log in instead.', 'auth/weak-password': 'Password must be at least 8 characters.',
  'auth/invalid-email': 'Enter a valid email address.', 'auth/too-many-requests': 'Too many attempts. Please wait a few minutes and try again.',
  'auth/popup-closed-by-user': 'Sign-in was cancelled.', 'auth/popup-blocked': 'Your browser blocked the sign-in window. Allow pop-ups and try again.',
  'auth/network-request-failed': 'Network problem. Check your connection and try again.', 'auth/unauthorized-domain': 'This website address is not authorised in Firebase (Authentication -> Settings -> Authorized domains).',
  'auth/operation-not-allowed': 'This sign-in method is not enabled in Firebase yet.',
  'auth/invalid-phone-number': 'Enter the phone number with country code, for example +919876543210.', 'auth/invalid-verification-code': 'That code is not correct.', 'auth/code-expired': 'That code expired. Request a new one.',
  'auth/credential-already-in-use': 'This phone number is already linked to another account.', 'auth/captcha-check-failed': 'Security check failed. Reload the page and try again.', 'auth/quota-exceeded': 'SMS limit reached. Try again later.',
};
const nice = (e) => { const err = new Error(MESSAGES[e.code] || e.message || 'Sign-in failed'); err.code = e.code; return err; };

let auth = null; let pending = null; let verifier = null; let confirmation = null;
const FB = {
  init(cfg) { if (!auth) auth = getAuth(initializeApp(cfg)); return FB; },
  async signUp(name, email, password) {
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      if (name) await updateProfile(cred.user, { displayName: name });
      await sendEmailVerification(cred.user, { url: `${location.origin}/app#/login?verified=1` });
      await signOut(auth);
    } catch (e) { throw nice(e); }
  },
  async signIn(email, password) {
    try {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      if (!cred.user.emailVerified) { pending = cred.user; const err = new Error('Please verify your email first. We sent a link to your inbox.'); err.code = 'unverified'; throw err; }
      return await cred.user.getIdToken(true); // stays signed in until FB.out() so a phone step can follow
    } catch (e) { throw e.code === 'unverified' ? e : nice(e); }
  },
  async resend() {
    if (!pending) throw new Error('Log in first, then request a new link.');
    try { await sendEmailVerification(pending, { url: `${location.origin}/app#/login?verified=1` }); } catch (e) { throw nice(e); }
  },
  async google() {
    try {
      const cred = await signInWithPopup(auth, new GoogleAuthProvider());
      return await cred.user.getIdToken(true);
    } catch (e) { throw nice(e); }
  },
  async out() { try { if (verifier) { verifier.clear(); verifier = null; } await signOut(auth); } catch { /* already signed out */ } },
  /** Sends an SMS code to the number (E.164, e.g. +919876543210) and links it to the signed-in user once confirmed. */
  async phoneSend(number, boxId) {
    if (!auth.currentUser) throw new Error('Please sign in again.');
    try {
      if (verifier) { verifier.clear(); verifier = null; }
      verifier = new RecaptchaVerifier(auth, boxId, { size: 'invisible' });
      confirmation = await linkWithPhoneNumber(auth.currentUser, number, verifier);
    } catch (e) { if (verifier) { try { verifier.clear(); } catch { /* ignore */ } verifier = null; } throw nice(e); }
  },
  async phoneConfirm(code) {
    if (!confirmation) throw new Error('Request a code first.');
    try { await confirmation.confirm(String(code).trim()); return await auth.currentUser.getIdToken(true); } catch (e) { throw nice(e); }
  },
  async reset(email) { try { await sendPasswordResetEmail(auth, email, { url: `${location.origin}/app#/login` }); } catch (e) { if (e.code === 'auth/user-not-found') return; throw nice(e); } },
};
window.FB = FB;
window.dispatchEvent(new Event('fb-ready'));
