// Serves the static site. The exceptions:
// - /__/ : Firebase's sign-in pages, passed through from OneCube's own
//   Firebase address so the Google and Apple screens say onecubestudio.com
//   instead of onecube-2765c.firebaseapp.com.
// - POST /account/ : Apple's answer to the login page (see fromApple).
// www.onecubestudio.com sends everyone to onecubestudio.com, so sign-in
// only has one address to trust (Apple allows ten addresses per app).
const FIREBASE = 'onecube-2765c.firebaseapp.com';

// The login page hands out sign-ins to our apps, so it may load only
// what it needs and may never sit inside another site's frame.
const LOGIN_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'none'",
    "script-src 'self' https://www.gstatic.com/firebasejs/ https://apis.google.com",
    "style-src 'self' https://fonts.googleapis.com",
    'font-src https://fonts.gstatic.com',
    "img-src 'self' https://firebasestorage.googleapis.com",
    "connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com https://firebasestorage.googleapis.com https://us-east1-onecube-2765c.cloudfunctions.net",
    "frame-src 'self' https://onecube-2765c.firebaseapp.com",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join('; '),
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  // Only the site's name: Google's key check needs that much.
  'Referrer-Policy': 'strict-origin',
  'Cache-Control': 'no-store',
};

const NO_FRAMES = {
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
};

// Apple answers with a form sent to a page listed on the Services ID,
// and /account/ is one. The answer goes to the login page after a #, the
// part of an address that browsers never send to a server. The login page
// checks its state and nonce before using it.
async function fromApple(request) {
  let form;
  try { form = await request.formData(); } catch { form = new FormData(); }
  const out = new URLSearchParams({apple: '1'});
  for (const k of ['state', 'id_token', 'error']) {
    const v = form.get(k);
    if (typeof v === 'string' && v.length < 8192) out.set(k, v);
  }
  return new Response(null, {
    status: 303,
    headers: {Location: `/login/#${out}`, 'Cache-Control': 'no-store'},
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname === 'www.onecubestudio.com') {
      url.hostname = 'onecubestudio.com';
      return Response.redirect(url.toString(), 301);
    }
    if (url.pathname.startsWith('/__/')) {
      url.hostname = FIREBASE;
      url.port = '';
      url.protocol = 'https:';
      return fetch(new Request(url, request));
    }
    if (request.method === 'POST' && url.pathname === '/account/') return fromApple(request);
    const res = await env.ASSETS.fetch(request);
    const out = new Response(res.body, res);
    // The whole site shares one sign-in, so no page of it may be framed.
    const extra = /^\/login(\/|$)/.test(url.pathname) ? LOGIN_HEADERS : NO_FRAMES;
    for (const [k, v] of Object.entries(extra)) out.headers.set(k, v);
    return out;
  },
};
