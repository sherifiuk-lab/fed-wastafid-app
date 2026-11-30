# Old site redirect (sherifiuk-lab/Fed-what-sapp-)

Copy these two files to the root of the **old** repository (`sherifiuk-lab/Fed-what-sapp-`),
replacing the old `index.html` and `sw.js`, then commit to its Pages branch.

- `index.html` sends every visitor to `https://sherifiuk-lab.github.io/fed-wastafid-app/`
  with the same `?r=…&ad=…&n=…&admin=1` parameters and `#hash`, and keeps the WhatsApp preview.
- `sw.js` removes the old offline cache so phones that installed the old app get the redirect.

Both sites are on `sherifiuk-lab.github.io`, so members stay signed in: the new app reads the
old saved account (`wa_fb_user_v6`) on first open.

Do this only after the new site is live and has been checked (docs/RELEASE.md).
