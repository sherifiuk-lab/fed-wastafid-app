# Old site redirect (sherifiuk-lab/Fed-what-sapp-)

Copy these two files to the root of the **old** repository (`sherifiuk-lab/Fed-what-sapp-`),
replacing the old `index.html` and `sw.js`, then commit to its Pages branch.

- `index.html` sends every visitor to `https://rontab.com/`
  with the same `?r=…&ad=…&n=…&admin=1` parameters and `#hash`, and keeps the WhatsApp preview.
- `sw.js` removes the old offline cache so phones that installed the old app get the redirect.

The page carries the member's saved account (`wa_fb_user_v6`, or a newer session) to
rontab.com in the URL fragment, so members stay signed in on the new address.

Do this only after rontab.com is live and the production database move is done (docs/RELEASE.md).
