# Setting up Casita on Cloudflare

One time, all in the Cloudflare dashboard (dash.cloudflare.com). Free plan, no credit card.

## 1. The database

1. Left menu: **Storage & databases → D1 SQL database → Create database**.
2. Name: `casita`, location: **Eastern Europe** (closest to Israel) → **Create**.
3. Open it → **Console** tab. Paste all of `server/schema.sql` → **Execute**.
4. Moving the listings from the GitHub version (one time): paste all of `server/import.sql` → **Execute**.
5. Copy its **Database ID** (on the database's page) into `wrangler.jsonc` (`database_id`), commit and push.

## 2. The site (a Worker connected to this repo)

1. First deploy, from the project folder: `npx wrangler login`, then `npx wrangler deploy`.
   This creates the Worker `casita` (the `"name"` in `wrangler.jsonc`) with the files and the database.
   Address: `casita.<your-subdomain>.workers.dev` (subdomain: Workers & Pages → Account details → Subdomain).
2. Automatic deploys: Worker **casita → Settings → Build → Connect** → GitHub → **meraryz/casita**,
   branch `main`, build command empty, deploy command `npx wrangler deploy`. Preview builds: off
   (previews would use the real database).

## 3. The passwords

In the Worker → **Settings → Variables and Secrets → Add**, type **Secret**:

- `ADMIN_PASSWORD`: the admin password (to see all listings, and edit or delete any of them).
- `KEY_SECRET`: any long random text. To keep the keys of listings moved over from the GitHub version
  working, use the same value as before: Google Apps Script → Project Settings → Script properties → `KEY_SECRET`.

Check: open `https://<your address>/api`. It should show `{"ok":true,"service":"casita"}`.

## Good to know

- A listing is live the moment it's posted. Its link is `https://<your address>/<id>/`.
- Every push to `main` deploys the site again (about 30 seconds). Listings don't need a deploy.
- Owners edit or delete their listing with its key ("Is this your listing?" at the bottom of the listing).
  The admin can do it with the admin password.
- The home page shows all listings only to the admin. That's hidden, not secret: `/listings.json` is public
  (the keys are never in it).
- Limits: 30 new listings an hour (site-wide), 20 wrong admin passwords an hour, 200 wrong keys an hour.
- To see or fix data by hand: D1 → casita → Console, e.g. `SELECT id, data FROM listings;`
