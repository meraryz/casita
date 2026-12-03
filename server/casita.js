// Casita server: runs on Cloudflare (Pages Functions), with the listings and photos in a D1 database.
// functions/_middleware.js sends every request here first.
//
//   POST /api               post, edit or delete a listing; find a listing by its key; admin sign-in
//   GET  /listings.json     all listings (what the pages load)
//   GET  /img/<id>/1.jpg    a photo (or the WhatsApp preview image) stored in the database
//   GET  /<id>/             a listing's page, with its WhatsApp preview tags filled in
//   GET  /                  the home page, with the site's own address in its preview tags
// Anything else is a file from public/.
//
// A listing is live the moment it's saved: its page is made on request, nothing needs rebuilding.
// Setup and the database tables: see server/README.md and server/schema.sql.
// Settings (Cloudflare: Settings -> Variables and secrets): ADMIN_PASSWORD, KEY_SECRET.

const MAX_PHOTOS = 10;
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;   // photos are shrunk in the browser first, so ~150 KB each
const MAX_POSTS_PER_HOUR = 30;             // simple protection against floods
const MAX_WRONG_PASSWORDS_PER_HOUR = 20;
const MAX_WRONG_KEYS_PER_HOUR = 200;
const PAGES = new Set(['create', 'listing', 'index', 'photos', 'og']);   // not listing ids

export async function handle({ request, env, next }) {
  const url = new URL(request.url);
  const path = url.pathname;
  try {
    if (path === '/api') {
      if (request.method !== 'POST') return json({ ok: true, service: 'casita' });
      return json(await api(await request.json(), env));
    }
    if (path === '/listings.json') return listingsJson(env);
    if (path.startsWith('/img/')) return (await stored(env, path.slice(1))) || notFound();
    if (path === '/') return homePage(await next(), url);
    const m = path.match(/^\/([a-z0-9-]+)\/?$/);
    if (m && !PAGES.has(m[1]) && request.method === 'GET') {
      const page = await listingPage(m[1], url, env);
      if (page) return path.endsWith('/') ? page : Response.redirect(`${url.origin}/${m[1]}/${url.search}`, 301);
    }
  } catch (err) {
    if (!err.userMessage) console.error(err);   // not the "please check the dates" kind
    if (path === '/api') return json({ ok: false, error: err.userMessage || 'Something went wrong on our side. Please try again in a minute.' });
    throw err;
  }
  return next();
}

const json = data => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const notFound = () => new Response('Not found', { status: 404 });

// ================= Pages =================

async function listingsJson(env) {
  const { results } = await env.DB.prepare('SELECT data FROM listings').all();
  return new Response(`[${results.map(r => r.data).join(',')}]`, {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-cache' },
  });
}

async function stored(env, path) {
  const row = await env.DB.prepare('SELECT type, bytes FROM files WHERE path = ?').bind(path).first();
  if (!row) return null;
  // A file never changes (an edited preview image gets a new name), so browsers may keep it forever.
  return new Response(new Uint8Array(row.bytes), { headers: { 'content-type': row.type, 'cache-control': 'public, max-age=31536000, immutable' } });
}

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const date = iso => String(iso || '').split('-').reverse().join('/');

// WhatsApp doesn't run JavaScript: it only reads these tags. So each listing's page gets them here.
function previewTags({ title, desc, url, image }) {
  return [
    `<meta name="description" content="${esc(desc)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="Casita">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:image" content="${esc(image)}">`,
    `<meta property="og:image:secure_url" content="${esc(image)}">`,
    `<meta property="og:image:type" content="image/jpeg">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta name="twitter:card" content="summary_large_image">`,
  ].join('\n');
}

async function listingPage(id, url, env) {
  const row = await env.DB.prepare('SELECT data FROM listings WHERE id = ?').bind(id).first();
  if (!row) return null;
  const l = JSON.parse(row.data);
  const site = url.origin + '/';
  // The preview text and image were made in the browser when the listing was posted (see create.html).
  const og = l.og || {};
  const title = og.title || l.title;
  const desc = og.desc || [`${date(l.from)} – ${date(l.to)}`, l.address || l.neighborhood, `₪${Number(l.price?.total || 0).toLocaleString('en-US')} total`].join(' · ');
  const image = site + (og.src || l.photos?.[0]?.src || 'og-home.jpg');
  const head = `<base href="../">\n` + previewTags({ title, desc, url: `${site}${id}/`, image }) +
    `\n<script>window.LISTING_ID = ${JSON.stringify(id)};\nwindow.LISTING = ${row.data.replace(/</g, '\\u003c')};</script>`;
  const template = await (await env.ASSETS.fetch(new URL('/listing', url))).text();
  const html = template
    .replace(/<!-- BUILD:HEAD[^>]*-->/, () => head)
    .replace(/<title>.*?<\/title>/, () => `<title>${esc(title)} · ${date(l.from)}–${date(l.to)}</title>`);
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
}

// The home page's preview tags need full addresses: use whatever address the site is on.
async function homePage(res, url) {
  if (!(res.headers.get('content-type') || '').includes('text/html')) return res;
  const html = (await res.text()).replaceAll('https://SITE/', url.origin + '/');
  return new Response(html, { status: res.status, headers: res.headers });
}

// ================= The API =================

function userError(message) {
  const err = new Error(message);
  err.userMessage = message;
  return err;
}

async function api(body, env) {
  // Spam trap: people never see the "trap" field, bots fill it in. Pretend it worked.
  if (body.trap) return { ok: true, id: '' };
  const db = env.DB;
  const id = String(body.id || '');

  if (body.action === 'login') { await checkPassword(body.password, env); return { ok: true }; }

  // "Is this your listing?": which listing is this key for?
  if (body.action === 'find') {
    await checkKeyLimit(env);
    if (normalKey(body.key).length !== 8) throw await wrongKey(env);
    const row = await db.prepare('SELECT id, data FROM listings WHERE key_hash = ?').bind(await keyHash(body.key, env)).first();
    if (!row) throw await wrongKey(env);
    return { ok: true, id: row.id, title: JSON.parse(row.data).title };
  }

  if (body.action === 'update') {
    const changes = clean(body.listing);
    const old = await getListing(db, id);
    await allowed(body, old, env);
    // Everything can change except the id (its link), the photos and the key.
    const saved = { ...changes, id, photos: old.data.photos || [] };
    const writes = [];
    const ogImage = body.og?.image ? jpeg(body.og.image) : null;
    saved.og = { ...ogText(body.og), src: old.data.og?.src };
    if (ogImage) {
      saved.og.src = `img/${id}/og-${Date.now().toString(36)}.jpg`;   // a new name, so WhatsApp can't show the old one
      writes.push(fileWrite(db, saved.og.src, id, ogImage));
      if (old.data.og?.src?.startsWith('img/')) writes.push(db.prepare('DELETE FROM files WHERE path = ?').bind(old.data.og.src));
    }
    writes.push(db.prepare('UPDATE listings SET data = ? WHERE id = ?').bind(JSON.stringify(saved), id));
    await db.batch(writes);
    return { ok: true };
  }

  if (body.action === 'delete') {
    const old = await getListing(db, id);
    await allowed(body, old, env);
    await db.batch([
      db.prepare('DELETE FROM listings WHERE id = ?').bind(id),
      db.prepare('DELETE FROM files WHERE listing = ?').bind(id),
    ]);
    return { ok: true };
  }

  if (body.action) throw userError('Unknown action.');

  // ---- A new listing ----
  const listing = clean(body.listing);
  const photos = (Array.isArray(body.photos) ? body.photos : []).slice(0, MAX_PHOTOS)
    .map(p => ({ bytes: jpeg(p.data), caption: str(p.caption, 60) }));
  const ogImage = body.og?.image ? jpeg(body.og.image) : null;
  await rateLimit(env);

  const newId = await uniqueId(db);
  const key = newKey();
  const writes = [];
  listing.id = newId;
  listing.photos = photos.map((p, i) => {
    const src = `img/${newId}/${i + 1}.jpg`;
    writes.push(fileWrite(db, src, newId, p.bytes));
    return { src, caption: p.caption };
  });
  listing.og = ogText(body.og);
  if (ogImage) {
    listing.og.src = `img/${newId}/og-${Date.now().toString(36)}.jpg`;
    writes.push(fileWrite(db, listing.og.src, newId, ogImage));
  }
  writes.push(db.prepare('INSERT INTO listings (id, data, key_hash, created) VALUES (?, ?, ?, ?)')
    .bind(newId, JSON.stringify(listing), await keyHash(key, env), Date.now()));
  await db.batch(writes);   // all or nothing
  return { ok: true, id: newId, key };
}

async function getListing(db, id) {
  const row = await db.prepare('SELECT data, key_hash FROM listings WHERE id = ?').bind(id).first();
  if (!row) throw userError('This listing no longer exists.');
  return { data: JSON.parse(row.data), keyHash: row.key_hash };
}

const fileWrite = (db, path, listing, bytes) =>
  db.prepare('INSERT OR REPLACE INTO files (path, listing, type, bytes) VALUES (?, ?, ?, ?)')
    .bind(path, listing, 'image/jpeg', bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));

// A photo sent as a data URL -> its bytes, after checking it's a JPEG of a sane size.
function jpeg(dataUrl) {
  let bytes;
  try { bytes = Uint8Array.from(atob(String(dataUrl || '').replace(/^data:[^,]*,/, '')), c => c.charCodeAt(0)); }
  catch (e) { throw userError('Photos must be JPEG.'); }
  if (bytes.length > MAX_PHOTO_BYTES) throw userError('One of the photos is too big.');
  if (!(bytes[0] === 0xff && bytes[1] === 0xd8)) throw userError('Photos must be JPEG.');   // JPEG files start with FF D8
  return bytes;
}

// ---------- Checking the listing ----------

const str = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max || 200);
const list = (v, maxItems, max) => (Array.isArray(v) ? v : []).map(x => str(x, max || 80)).filter(Boolean).slice(0, maxItems || 30);
const amount = v => { const n = Number(v); return isFinite(n) && n > 0 && n < 10000000 ? Math.round(n) : undefined; };
const day = v => /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
const ogText = og => ({ title: str(og?.title, 150), desc: str(og?.desc, 300) });

// The form answers a listing was made from (so the form can be reopened to edit it).
function answers(v) {
  const out = {};
  if (!v || typeof v !== 'object') return out;
  for (const key of Object.keys(v).slice(0, 40)) {
    if (!/^[A-Za-z]{1,20}$/.test(key)) continue;
    out[key] = Array.isArray(v[key]) ? list(v[key], 20, 100) : str(v[key], 1500);
  }
  return out;
}

// Keep only the fields the site uses, with sane lengths, whatever the browser sent.
function clean(l) {
  if (!l || typeof l !== 'object') throw userError('No listing received.');
  const price = l.price || {}, included = l.included || {}, contact = l.contact || {};
  const out = {
    id: '',
    title: str(l.title, 120),
    type: str(l.type, 40),
    address: str(l.address, 150),
    neighborhood: str(l.neighborhood, 60),
    from: day(l.from),
    to: day(l.to),
    price: {
      total: amount(price.total),
      perMonth: amount(price.perMonth),
      perNight: amount(price.perNight),
      billsIncluded: !!price.billsIncluded,
    },
    lookingFor: list(l.lookingFor),
    place: list(l.place),
    description: list(l.description, 10, 1500),
    included: { private: list(included.private), shared: list(included.shared) },
    notIncluded: list(l.notIncluded),
    nearby: list(l.nearby),
    contact: {
      name: str(contact.name, 60),
      phone: String(contact.phone || '').replace(/\D/g, '').slice(0, 15),
      messenger: String(contact.messenger || '').replace(/[^A-Za-z0-9.]/g, '').slice(0, 60),
    },
    photos: [],
    form: answers(l.form),
    lang: l.lang === 'he' ? 'he' : 'en',
  };
  if (!out.title || !out.neighborhood) throw userError('Please pick what you are renting out and the neighborhood.');
  if (!out.from || !out.to || out.to <= out.from) throw userError('Please check the dates.');
  if (!out.price.total) throw userError('Please add the price.');
  if (!out.contact.name) throw userError('Please add your name.');
  const { phone, messenger } = out.contact;
  if (phone && phone.length < 11) throw userError('Please check the WhatsApp number.');
  if (!phone && messenger.length < 3) throw userError('Please add a WhatsApp number or a Facebook username.');
  return out;
}

// ---------- Hourly counters (flood protection), kept in the "hits" table ----------

const hour = () => Math.floor(Date.now() / 3600000);
async function count(env, kind) {
  const row = await env.DB.prepare('SELECT n FROM hits WHERE kind = ? AND hour = ?').bind(kind, hour()).first();
  return row ? row.n : 0;
}
async function bump(env, kind) {
  await env.DB.batch([
    env.DB.prepare('INSERT INTO hits (kind, hour, n) VALUES (?, ?, 1) ON CONFLICT (kind, hour) DO UPDATE SET n = n + 1').bind(kind, hour()),
    env.DB.prepare('DELETE FROM hits WHERE hour < ?').bind(hour() - 24),
  ]);
}

async function rateLimit(env) {
  if (await count(env, 'post') >= MAX_POSTS_PER_HOUR) throw userError('Lots of listings are being posted right now. Please try again in an hour.');
  await bump(env, 'post');
}

// ---------- Admin password ----------

async function checkPassword(password, env) {
  if (await count(env, 'wrong-password') >= MAX_WRONG_PASSWORDS_PER_HOUR) throw userError('Too many wrong passwords. Try again in an hour.');
  if (!env.ADMIN_PASSWORD) throw userError('ADMIN_PASSWORD is not set in the Cloudflare settings.');
  if (String(password || '') !== env.ADMIN_PASSWORD) {
    await bump(env, 'wrong-password');
    throw userError('Wrong password.');
  }
}

// ---------- Listing keys (the owner's way to edit or delete, no account needed) ----------
// A key looks like K7MP-Q4XD: 8 characters without look-alikes (no 0/O, 1/I/L).
// The database only keeps a keyed fingerprint (HMAC with KEY_SECRET) of each key.

const KEY_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ID_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';
const randomText = (chars, n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => chars[b % chars.length]).join('');

function newKey() {
  const key = randomText(KEY_CHARS, 8);
  return key.slice(0, 4) + '-' + key.slice(4);
}

// A short random id like "k7mp4qx", used in the listing's link.
async function uniqueId(db) {
  for (;;) {
    const id = randomText(ID_CHARS, 7);
    if (!await db.prepare('SELECT 1 FROM listings WHERE id = ?').bind(id).first()) return id;
  }
}

const normalKey = key => String(key || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

async function keyHash(key, env) {
  if (!env.KEY_SECRET) throw userError('KEY_SECRET is not set in the Cloudflare settings.');
  const enc = new TextEncoder();
  const secret = await crypto.subtle.importKey('raw', enc.encode(env.KEY_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', secret, enc.encode(normalKey(key)));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function wrongKey(env) {
  await bump(env, 'wrong-key');
  return userError("That key doesn't match any listing. Check it and try again.");
}
async function checkKeyLimit(env) {
  if (await count(env, 'wrong-key') >= MAX_WRONG_KEYS_PER_HOUR) throw userError('Too many wrong keys. Try again in an hour.');
}

// The owner (with the listing's key) or the admin (with the password) may change this listing.
async function allowed(body, listing, env) {
  if (body.password) return checkPassword(body.password, env);
  await checkKeyLimit(env);
  if (!listing.keyHash || await keyHash(body.key, env) !== listing.keyHash) throw await wrongKey(env);
}
