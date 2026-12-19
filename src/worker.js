// Serves the static site. The one exception is /__/ : Firebase's sign-in
// pages, passed through from OneCube's own Firebase address so the
// Google and Apple screens say onecubestudio.com instead of
// onecube-2765c.firebaseapp.com.
// www.onecubestudio.com sends everyone to onecubestudio.com, so sign-in
// only has one address to trust (Apple allows ten addresses per app).
const FIREBASE = 'onecube-2765c.firebaseapp.com';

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
    return env.ASSETS.fetch(request);
  },
};
