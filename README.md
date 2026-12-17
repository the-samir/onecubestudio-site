# onecubestudio.com

The OneCubeStudio studio website. Plain static files in `public/`, served by a Cloudflare Worker with static assets (`wrangler.jsonc`). Once Cloudflare Workers Builds is connected, every push to `main` deploys to production.

- `public/index.html` the whole site (apps, the one-account demo, how we build, contact).
- `public/account/` the OneCube account page (sign in, profile name, activity sharing per app, data download, delete). Talks to OneCube (onecube-2765c) from the browser. Needs onecubestudio.com in OneCube Auth authorized domains.
- `public/404.html`, `public/favicon.svg`.

When an app's status changes or a new app is added, update the `A` list in `index.html` and the portfolio's ecosystem block (the-samir/portfolio) together.

Don't touch the domain's MX, SPF or DMARC records. Email Routing runs on them.
