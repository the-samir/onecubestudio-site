// "Continue with OneCube": the one sign-in page for every OneCube app.
// An app opens it in the phone's own browser, the person signs in and taps
// Continue, and the page goes back to the app with a one-time code. How
// the whole flow works: functions/sso.js in the-samir/onecube-backend.
//
// Google and Apple run as full page redirects, not pop-ups: the in-app
// browser sheets on phones lose a pop-up's way back to its page.
import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import * as A from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import {getFirestore, doc, getDoc} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore-lite.js';
import {getStorage, ref, getDownloadURL} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-storage.js';
import {getFunctions, httpsCallable} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-functions.js';

// Every app that may use the page. The backend keeps its own copy
// (CLIENTS in functions/sso.js) and has the last word.
const CLIENTS = {
  heyo: {
    name: 'Heyo',
    redirectUris: ['https://heyochat.app/signed-in'],
    androidPackage: 'com.onecubestudio.heyo',
    privacy: 'https://heyochat.app/privacy',
  },
};
const APPLE_ID = 'com.onecubestudio.signin';
const APPLE_RETURN = 'https://onecubestudio.com/account/';

const $ = (id) => document.getElementById(id);
const say = (id, text, err = false) => {
  $(id).textContent = text;
  $(id).classList.toggle('err', err);
};
function only(id) {
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== id;
}

// ---- what the app asked for ----

const SAVED = 'ocLogin'; // the trip to Apple and back (this tab only)
function takeSaved() {
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(SAVED)); } catch { /* none */ }
  sessionStorage.removeItem(SAVED);
  return saved;
}
function readRequest(search) {
  const q = new URLSearchParams(search);
  const id = q.get('client_id') || '';
  const client = Object.hasOwn(CLIENTS, id) ? CLIENTS[id] : null;
  const redirectUri = q.get('redirect_uri') || '';
  if (!client || !client.redirectUris.includes(redirectUri) ||
      q.get('response_type') !== 'code' ||
      q.get('code_challenge_method') !== 'S256' ||
      !/^[A-Za-z0-9_-]{43}$/.test(q.get('code_challenge') || '') ||
      !/^[A-Za-z0-9._~-]{16,256}$/.test(q.get('state') || '')) return null;
  return {
    client, redirectUri, clientId: id,
    state: q.get('state'),
    codeChallenge: q.get('code_challenge'),
    fresh: q.get('prompt') === 'login',
  };
}

// Apple's answer, put after the # by src/worker.js.
let apple = null;
if (location.hash.startsWith('#apple=')) {
  const h = new URLSearchParams(location.hash.slice(1));
  const saved = takeSaved();
  history.replaceState(null, '', `/login/${saved?.search || ''}`);
  if (saved && h.get('state') && h.get('state') === saved.appleState) {
    apple = {idToken: h.get('id_token'), error: h.get('error'), rawNonce: saved.rawNonce};
  } else apple = {error: 'mismatch'};
}
const req = readRequest(location.search);

// ---- OneCube ----

// Public web client settings, none of them secret.
const app = initializeApp({
  apiKey: 'AIzaSyA7J24_mHY3WjgZZVxGzzAWI8_toeul25M',
  authDomain: location.hostname === 'onecubestudio.com'
    ? location.hostname : 'onecube-2765c.firebaseapp.com',
  projectId: 'onecube-2765c',
  storageBucket: 'onecube-2765c.firebasestorage.app',
  messagingSenderId: '499883705492',
  appId: '1:499883705492:web:b3d695e584c24eba5c6081',
});
const auth = A.getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);
const fns = getFunctions(app, 'us-east1');

const authError = (e) => ({
  'auth/network-request-failed': 'No connection. Check your internet and try again.',
  'auth/invalid-credential': 'That email and password do not match.',
  'auth/wrong-password': 'That password is not right.',
  'auth/invalid-email': 'That email address does not look right.',
  'auth/missing-password': 'Type a password.',
  'auth/weak-password': 'Use at least 8 characters for the password.',
  'auth/password-does-not-meet-requirements': 'Use at least 8 characters for the password.',
  'auth/email-already-in-use': 'This email already has an account. Sign in, or reset the password.',
  'auth/account-exists-with-different-credential': 'This email already has an account with another sign-in. Use that one.',
  'auth/user-disabled': 'This account is switched off.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes and try again.',
}[e?.code] || 'Something went wrong. Please try again.');

const needsVerify = (u) => !u.emailVerified &&
  u.providerData.every((p) => p.providerId === 'password');

// ---- the three ways in ----

$('google').onclick = async () => {
  say('outMsg', '');
  try {
    const p = new A.GoogleAuthProvider();
    p.setCustomParameters({prompt: 'select_account'});
    await A.signInWithRedirect(auth, p);
  } catch (e) { say('outMsg', authError(e), true); }
};

const random = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
async function sha256Hex(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
$('apple').onclick = async () => {
  const rawNonce = random();
  const appleState = random();
  sessionStorage.setItem(SAVED, JSON.stringify({search: location.search, rawNonce, appleState}));
  const u = new URL('https://appleid.apple.com/auth/authorize');
  u.search = new URLSearchParams({
    client_id: APPLE_ID,
    redirect_uri: APPLE_RETURN,
    response_type: 'code id_token',
    response_mode: 'form_post',
    scope: 'name email',
    state: appleState,
    nonce: await sha256Hex(rawNonce),
  }).toString().replace(/\+/g, '%20');
  location.assign(u);
};

$('emailOpen').onclick = () => {
  $('emailForm').hidden = false;
  $('emailOpen').hidden = true;
  $('emailOpen').setAttribute('aria-expanded', 'true');
  $('em').focus();
};
const emailOf = () => $('em').value.trim();
$('emailForm').onsubmit = async (ev) => {
  ev.preventDefault();
  say('outMsg', '');
  try { await A.signInWithEmailAndPassword(auth, emailOf(), $('pw').value); }
  catch (e) { say('outMsg', authError(e), true); }
};
$('emCreate').onclick = async () => {
  say('outMsg', '');
  if ($('pw').value.length < 8) { say('outMsg', 'Use at least 8 characters for the password.', true); return; }
  try {
    const {user} = await A.createUserWithEmailAndPassword(auth, emailOf(), $('pw').value);
    await A.sendEmailVerification(user);
  } catch (e) {
    if (auth.currentUser) say('vMsg', authError(e), true);
    else say('outMsg', authError(e), true);
  }
};
$('emReset').onclick = async () => {
  if (!emailOf()) { say('outMsg', 'Type your email first, then tap Forgot password.', true); return; }
  try {
    await A.sendPasswordResetEmail(auth, emailOf());
    say('outMsg', 'If that email has an account, a link to set a new password is on its way.');
  } catch (e) { say('outMsg', authError(e), true); }
};
$('vSend').onclick = async () => {
  try { await A.sendEmailVerification(auth.currentUser); say('vMsg', 'Sent. Check your inbox and spam folder.'); }
  catch (e) { say('vMsg', authError(e), true); }
};
$('vDone').onclick = async () => {
  try {
    await A.reload(auth.currentUser);
    if (needsVerify(auth.currentUser)) { say('vMsg', 'Not confirmed yet. Open the link in the email first.', true); return; }
    await auth.currentUser.getIdToken(true);
    await show(auth.currentUser);
  } catch (e) { say('vMsg', authError(e), true); }
};
for (const b of [$('switch'), ...document.querySelectorAll('.switch')]) b.onclick = () => A.signOut(auth);

// ---- back to the app ----

// On Android the way back names the app's package. Before Android 12 any
// app may offer to open our https address, and this one can only open
// ours. Without the app installed, the plain page shows, with no code.
function backTo(url) {
  const to = new URL(url);
  if (!/Android/.test(navigator.userAgent)) { location.assign(to); return; }
  location.assign(`intent://${to.host}${to.pathname}${to.search}#Intent;scheme=https;` +
    `package=${req.client.androidPackage};` +
    `S.browser_fallback_url=${encodeURIComponent(req.redirectUri)};end`);
}

$('go').onclick = async () => {
  $('go').disabled = true;
  say('goMsg', '');
  try {
    const {data} = await httpsCallable(fns, 'ssoAuthorize')({
      clientId: req.clientId,
      redirectUri: req.redirectUri,
      state: req.state,
      codeChallenge: req.codeChallenge,
      codeChallengeMethod: 'S256',
    });
    backTo(data.redirectTo);
  } catch (e) {
    if (e?.code === 'functions/permission-denied' || e?.code === 'functions/unauthenticated') {
      await A.signOut(auth);
      say('outMsg', 'Please sign in again.', true);
    } else {
      say('goMsg', 'Could not continue. Check your internet and try again.', true);
    }
  } finally { $('go').disabled = false; }
};
for (const b of document.querySelectorAll('.cancel')) {
  b.onclick = () => {
    const to = new URL(req.redirectUri);
    to.searchParams.set('error', 'access_denied');
    to.searchParams.set('state', req.state);
    backTo(to);
  };
}

async function show(user) {
  // Not left in the box for whoever uses this phone next.
  $('pw').value = '';
  if (!user) { only('out'); return; }
  if (needsVerify(user)) { $('vEmail').textContent = user.email; only('verify'); return; }
  $('who').textContent = user.displayName || user.email || 'Your OneCube account';
  $('mail').textContent = user.displayName ? user.email || '' : '';
  $('av').hidden = true;
  $('avBlank').hidden = false;
  only('confirm');
  // The profile is only decoration here, so nothing waits for it.
  getDoc(doc(db, `users/${user.uid}/profile/public`)).then((s) => {
    const p = s.data();
    if (!p?.handle || auth.currentUser?.uid !== user.uid) return;
    $('who').textContent = `${p.displayName || p.handle} · @${p.handle}`;
    $('mail').textContent = user.email || '';
  }).catch(() => {});
  getDownloadURL(ref(storage, `avatars/${user.uid}`)).then((src) => {
    if (auth.currentUser?.uid !== user.uid) return;
    $('av').src = src;
    $('av').hidden = false;
    $('avBlank').hidden = true;
  }).catch(() => {});
}

async function start() {
  if (!req) { only('broken'); return; }
  for (const s of document.querySelectorAll('.appName')) s.textContent = req.client.name;
  document.title = `Sign in to ${req.client.name} with OneCube`;
  $('appPrivacy').href = req.client.privacy;
  $('appPrivacy').textContent = `${req.client.name} privacy`;
  $('appPrivacy').hidden = false;

  await auth.authStateReady();
  // prompt=login: whoever was signed in here has to sign in again, once
  // per request (the state names the request).
  const asked = `ocFresh:${req.state}`;
  if (req.fresh && !sessionStorage.getItem(asked)) {
    await A.signOut(auth);
    sessionStorage.setItem(asked, '1');
  }
  try {
    if (apple?.idToken) {
      await A.signInWithCredential(auth, new A.OAuthProvider('apple.com')
        .credential({idToken: apple.idToken, rawNonce: apple.rawNonce}));
    } else if (apple?.error && apple.error !== 'user_cancelled_authorize') {
      throw new Error(apple.error);
    } else await A.getRedirectResult(auth);
  } catch (e) { say('outMsg', authError(e), true); }
  A.onAuthStateChanged(auth, show);
}
start().catch(() => only('broken'));
