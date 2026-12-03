# Setting up Casita on Cloudflare

One time, all in the Cloudflare dashboard (dash.cloudflare.com). Free plan, no credit card.

## 1. The database

1. Left menu: **Storage & databases → D1 SQL database → Create database**.
2. Name: `casita` → **Create**.
3. Open it → **Console** tab. Paste all of `server/schema.sql` → **Execute**.
4. Moving the listings from the GitHub version (one time): paste all of `server/import.sql` → **Execute**.

## 2. The site

1. Left menu: **Compute → Workers & Pages → Create → Pages** tab → **Import an existing Git repository**.
2. Connect GitHub, pick the **casita** repo → **Begin setup**.
3. Project name: `casita`. Framework preset: **None**. Build command: *(empty)*. Build output directory: `public`.
4. **Save and Deploy**. Your address is shown at the end (e.g. `casita-xyz.pages.dev`).

## 3. Connect the database and the passwords

In the Pages project → **Settings**:

1. **Bindings → Add → D1 database**: Variable name `DB`, database `casita` → **Save**.
2. **Variables and Secrets → Add** (type **Secret**), for **Production**:
   - `ADMIN_PASSWORD`: the admin password (to see all listings, and edit or delete any of them).
   - `KEY_SECRET`: any long random text. To keep the keys of listings moved over from the GitHub version
     working, use the same value as before: Google Apps Script → Project Settings → Script properties → `KEY_SECRET`.
3. **Deployments** → the latest one → **⋯ → Retry deployment**, so the settings take effect.

Check: open `https://<your address>/api`. It should show `{"ok":true,"service":"casita"}`.

## Good to know

- A listing is live the moment it's posted. Its link is `https://<your address>/<id>/`.
- Owners edit or delete their listing with its key ("Is this your listing?" at the bottom of the listing).
  The admin can do it with the admin password.
- The home page shows all listings only to the admin. That's hidden, not secret: `/listings.json` is public
  (the keys are never in it).
- Limits: 30 new listings an hour (site-wide), 20 wrong admin passwords an hour, 200 wrong keys an hour.
- To see or fix data by hand: D1 → casita → Console, e.g. `SELECT id, data FROM listings;`
