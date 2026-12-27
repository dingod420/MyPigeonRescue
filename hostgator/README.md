# HostGator copy (subdomain root)

This folder holds the files for a self-hosted copy of the web game on HostGator shared hosting,
for example at `https://play.pigeonlife.org`. No VPS and no server code are needed: the game is
plain static files.

## Build and package

1. `npm install`
2. `npm run package:hostgator`
   - builds the web game with `.env.hostgator` (`VITE_PRIVACY_URL=/privacy`), so the Privacy Policy button links to `/privacy` on the same domain;
   - patches the copied `privacy.html` so it names PigeonLife.org / HostGator as the host of this copy;
   - writes `hostgator/My-Pigeon-Rescue-hostgator.zip` with `index.html`, `.htaccess`, `assets/`, `icons/`, `art/`, `audio/`, `privacy.html`, `manifest.webmanifest`, `sw.js` and `workbox-*.js` at the ZIP root.
   - leaves out `_headers` and `_redirects`, which are for Cloudflare Pages only.
3. This build overwrites `dist/`. Run `npm run build` (or `npm run package:builds`) to make `dist/` the default web build again.

## Upload

1. In cPanel, create the subdomain (for example `play.pigeonlife.org`) with its own document root, such as `/public_html/play`.
2. Open File Manager, go into that document root, and upload `My-Pigeon-Rescue-hostgator.zip`.
3. Extract the ZIP in place. The document root must then contain `index.html`, `.htaccess`, `privacy.html`, `manifest.webmanifest`, `sw.js` and the folders `assets/`, `icons/`, `art/`, `audio/`.
4. Make sure the subdomain has a valid SSL certificate (AutoSSL / Let's Encrypt). HTTPS is needed for the home-screen install and offline play.
5. Open `https://play.pigeonlife.org/` and `https://play.pigeonlife.org/privacy`. Both must load.

## Notes

- `.htaccess` rewrites `/privacy` to `privacy.html`, sets the `.webmanifest` MIME type and marks `sw.js`, `index.html` and `manifest.webmanifest` as `no-cache`.
- Do not upload `worker.js` or `manifest.json` from `freebuff-sites-build/`; those are for Freebuff Sites only.
- To update: run `npm run package:hostgator` again, upload the new ZIP to the same document root and extract it over the old files. Returning players get the new build on their next visit.
- The portal and stripped ZIPs in `releases/` (from `npm run package:builds`) are separate and are not part of the HostGator copy.
- Not yet tried on HostGator: the first check is the two addresses in step 5.
