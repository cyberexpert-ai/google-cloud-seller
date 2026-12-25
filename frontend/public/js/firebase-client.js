// Firebase Authentication (email + password with verification link, Google sign-in).
// Loaded only when the server reports that FIREBASE_* variables are configured. No secrets live here: the web config is public by design.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, GoogleAuthProvider, signInWithPopup, updateProfile, signOut } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';

const MESSAGES = {
  'auth/invalid-credential': 'Invalid email or password.', 'auth/wrong-password': 'Invalid email or password.', 'auth/user-not-found': 'Invalid email or password.',
  'auth/email-already-in-use': 'This email is already registered. Please log in instead.', 'auth/weak-password': 'Password must be at least 8 characters.',
  'auth/invalid-email': 'Enter a valid email address.', 'auth/too-many-requests': 'Too many attempts. Please wait a few minutes and try again.',
  'auth/popup-closed-by-user': 'Sign-in was cancelled.', 'auth/popup-blocked': 'Your browser blocked the sign-in window. Allow pop-ups and try again.',
  'auth/network-request-failed': 'Network problem. Check your connection and try again.', 'auth/unauthorized-domain': 'This website address is not authorised in Firebase (Authentication -> Settings -> Authorized domains).',
  'auth/operation-not-allowed': 'This sign-in method is not enabled in Firebase yet.',
};
const nice = (e) => { const err = new Error(MESSAGES[e.code] || e.message || 'Sign-in failed'); err.code = e.code; return err; };

let auth = null; let pending = null;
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
      const token = await cred.user.getIdToken(true);
      await signOut(auth);
      return token;
    } catch (e) { throw e.code === 'unverified' ? e : nice(e); }
  },
  async resend() {
    if (!pending) throw new Error('Log in first, then request a new link.');
    try { await sendEmailVerification(pending, { url: `${location.origin}/app#/login?verified=1` }); } catch (e) { throw nice(e); }
  },
  async google() {
    try {
      const cred = await signInWithPopup(auth, new GoogleAuthProvider());
      const token = await cred.user.getIdToken(true);
      await signOut(auth);
      return token;
    } catch (e) { throw nice(e); }
  },
  async reset(email) { try { await sendPasswordResetEmail(auth, email, { url: `${location.origin}/app#/login` }); } catch (e) { if (e.code === 'auth/user-not-found') return; throw nice(e); } },
};
window.FB = FB;
window.dispatchEvent(new Event('fb-ready'));
