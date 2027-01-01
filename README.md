# onecubestudio.com

The OneCubeStudio studio website. Plain static files in `public/`, served by a Cloudflare Worker with static assets (`wrangler.jsonc`). Once Cloudflare Workers Builds is connected, every push to `main` deploys to production.

- `public/index.html` the whole site (apps, the one-account demo, how we build, contact).
- `public/account/` the OneCube account page (sign in, profile name, activity sharing per app, data download, delete). Talks to OneCube (onecube-2765c) from the browser. Needs onecubestudio.com and www in OneCube Auth authorized domains.
- `public/login/` "Continue with OneCube": the one sign-in page the apps open. It goes back to the app with a one-time code. The flow and how to add an app are in the-samir/onecube-backend README. Every app is listed in `CLIENTS` in `login.js` and in the backend's `functions/sso.js`, and both must match.
- `src/worker.js` serves `public/`, and passes `/__/*` through to onecube-2765c.firebaseapp.com so sign-in runs on our own address (authDomain). It also sends www.onecubestudio.com to onecubestudio.com (301). It gives `/login/` its security headers, and passes Apple's sign-in answer (a POST to `/account/`, already a return URL on the Services ID `com.onecubestudio.signin`) on to `/login/`. Tests: `node --test test/*.test.mjs`, and the account and login pages in a browser with `node test/pages.browser.cjs` (needs Playwright). Google needs `https://onecubestudio.com/__/auth/handler` in the OAuth web client's redirect URIs, Apple in the Services ID `abyssal.works.vein.signin` return URLs. That Services ID is full (Apple allows 10 domains plus return URLs), so www is not registered there.
- `public/404.html`, `public/favicon.svg`.

When an app's status changes or a new app is added, update the `A` list in `index.html` and the portfolio's ecosystem block (the-samir/portfolio) together.

Don't touch the domain's MX, SPF or DMARC records. Email Routing runs on them.
