# Casita

Casita: a small site for sublet listings. Plain HTML, CSS and JavaScript: no frameworks, no npm install.
Runs on Cloudflare (a Worker with static files); listings and photos live in a Cloudflare D1 database.

## Files

| File | What it does |
|---|---|
| `public/index.html` | Home page: an example listing; all listings for the admin |
| `public/listing.html` | The listing page template (also works as `listing.html?id=k7mp4qx`) |
| `public/create.html` | Form for a new listing (or editing one), with a live preview. Also draws the WhatsApp preview image |
| `public/listing.js` | Shared code: loads the listings, draws a listing, English / Hebrew |
| `public/style.css` | All styles |
| `public/photos/` | Example photos, and photos of listings moved over from the GitHub version |
| `public/og/` | WhatsApp preview images of listings moved over from the GitHub version |
| `server/casita.js` | The server: posting, editing, deleting, keys, admin, and each listing's page |
| `server/worker.js` + `wrangler.jsonc` | The Cloudflare Worker and its settings (files, database) |
| `server/schema.sql` | The database tables |
| `server/README.md` | **Setup on Cloudflare** |

To change the design of every listing, edit `render()` in `public/listing.js` and/or `public/style.css`.

## How a listing goes live

Anyone can open the form, fill it in and tap **Publish listing**. No login.
The form sends the listing, its photos (shrunk in the browser) and its WhatsApp preview (image + text,
made in the browser) to `/api`. The server saves it all in the database and answers with the listing's
link and key. The link works right away: `/<id>/` is made on request, with the preview tags WhatsApp reads.

## Deploying

Every push to `main` is published by Cloudflare automatically (about 30 seconds).
Listings don't need a deploy: they're in the database.
