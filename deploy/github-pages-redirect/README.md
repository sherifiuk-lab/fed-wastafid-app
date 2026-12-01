# github.io → rontab.com

Deployed by `.github/workflows/pages.yml` to `https://sherifiuk-lab.github.io/fed-wastafid-app/`
once the app lives on Cloudflare Pages at `https://rontab.com/`.

- `index.html` / `404.html`: send every visitor to rontab.com with the same link parameters,
  carrying the member's saved session in the URL fragment (`#fw-handoff=…`, read and removed
  by `src/lib/handoff.ts`), and keep the WhatsApp preview for old links.
- `sw.js`: replaces the old app's service worker, clears its caches and unregisters, so phones
  that installed the github.io app reach the redirect instead of a cached copy.
