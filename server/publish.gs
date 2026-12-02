// Sublet publishing server (Google Apps Script).
//
// create.html sends a new listing here. This script checks it, then saves it to the GitHub repo
// in one commit: the listing goes into listings.json and its photos into photos/<id>/.
// GitHub then builds and publishes the site (about 2 minutes).
//
// Editing or deleting a listing also comes here: by its owner (with the listing key they got when posting)
// or by the admin (with the admin password).
//
// Setup: see server/README.md. The GitHub token and the admin password live in this script's settings
// (Project Settings -> Script properties -> GITHUB_TOKEN, ADMIN_PASSWORD), never in the code.

const REPO = 'meraryz/sublet';
const BRANCH = 'main';
const MAX_PHOTOS = 10;
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;   // photos are shrunk in the browser first, so ~150 KB each
const MAX_POSTS_PER_HOUR = 30;             // simple protection against floods

// ---------- Entry points ----------

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    // Spam trap: people never see the "trap" field, bots fill it in. Pretend it worked.
    if (body.trap) return reply({ ok: true, id: '' });
    if (body.action) return reply(manage(body));

    const listing = clean(body.listing);
    const photos = (Array.isArray(body.photos) ? body.photos : []).slice(0, MAX_PHOTOS);
    rateLimit();
    // Photos are uploaded to GitHub first, all at once (they don't depend on anything else).
    const saved = savePhotos(photos);

    // One listing at a time, so two people posting together don't overwrite each other.
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      const key = newKey();
      return reply({ ok: true, id: publish(listing, saved, keyHash(key)), key });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    console.error(err);
    return reply({ ok: false, error: err.userMessage || 'Something went wrong on our side. Please try again in a minute.' });
  }
}

// Opening the URL in a browser shows this, handy to check the deployment works.
function doGet() {
  return reply({ ok: true, service: 'sublet publishing' });
}

// Run this once from the editor (select testSetup, click Run) to check the token works.
function testSetup() {
  const repo = gh('GET', '');
  console.log(`Connected to ${repo.full_name}. Can write: ${repo.permissions && repo.permissions.push}`);
}

// ---------- Checking the listing ----------

function userError(message) {
  const err = new Error(message);
  err.userMessage = message;
  return err;
}

const str = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max || 200);
const list = (v, maxItems, max) => (Array.isArray(v) ? v : []).map(x => str(x, max || 80)).filter(Boolean).slice(0, maxItems || 30);
const amount = v => { const n = Number(v); return isFinite(n) && n > 0 && n < 10000000 ? Math.round(n) : undefined; };
const day = v => /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
// The form answers a listing was made from (so the admin can reopen the form to edit it).
function answers(v) {
  const out = {};
  if (!v || typeof v !== 'object') return out;
  for (const key of Object.keys(v).slice(0, 40)) {
    if (!/^[A-Za-z]{1,20}$/.test(key)) continue;
    out[key] = Array.isArray(v[key]) ? list(v[key], 20, 100) : str(v[key], 1500);
  }
  return out;
}

// Keep only the fields the site uses, with sane lengths. Whatever the browser sent,
// what gets saved can't break the site build.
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

function rateLimit() {
  const cache = CacheService.getScriptCache();
  const key = 'posts-' + Math.floor(Date.now() / 3600000);
  const n = Number(cache.get(key) || 0);
  if (n >= MAX_POSTS_PER_HOUR) throw userError('Lots of listings are being posted right now. Please try again in an hour.');
  cache.put(key, String(n + 1), 3700);
}

// ---------- Admin password ----------

const MAX_WRONG_PASSWORDS_PER_HOUR = 20;

function checkPassword(password) {
  const cache = CacheService.getScriptCache();
  const key = 'wrong-' + Math.floor(Date.now() / 3600000);
  if (Number(cache.get(key) || 0) >= MAX_WRONG_PASSWORDS_PER_HOUR) throw userError('Too many wrong passwords. Try again in an hour.');
  const real = PropertiesService.getScriptProperties().getProperty('ADMIN_PASSWORD');
  if (!real) throw userError('ADMIN_PASSWORD is not set in the script settings.');
  if (String(password || '') !== real) {
    cache.put(key, String(Number(cache.get(key) || 0) + 1), 3700);
    throw userError('Wrong password.');
  }
}

// ---------- Listing keys (the owner's way to edit or delete, no account needed) ----------
// A key looks like K7MP-Q4XD: 8 characters without look-alikes (no 0/O, 1/I/L).
// listings.json is public, so it only stores a keyed fingerprint (HMAC) of each key:
// without KEY_SECRET (made automatically, kept in the script settings) it can't be guessed back.

const KEY_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const MAX_WRONG_KEYS_PER_HOUR = 200;

function newKey() {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid());
  let key = '';
  for (let i = 0; i < 8; i++) key += KEY_CHARS[(bytes[i] + 256) % KEY_CHARS.length];
  return key.slice(0, 4) + '-' + key.slice(4);
}

const normalKey = key => String(key || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function keyHash(key) {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty('KEY_SECRET');
  if (!secret) { secret = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('KEY_SECRET', secret); }
  return Utilities.computeHmacSha256Signature(normalKey(key), secret)
    .map(b => ((b + 256) % 256).toString(16).padStart(2, '0')).join('');
}

function wrongKey() {
  const cache = CacheService.getScriptCache();
  const k = 'wrongkey-' + Math.floor(Date.now() / 3600000);
  cache.put(k, String(Number(cache.get(k) || 0) + 1), 3700);
  return userError("That key doesn't match any listing. Check it and try again.");
}
function checkKeyLimit() {
  const n = Number(CacheService.getScriptCache().get('wrongkey-' + Math.floor(Date.now() / 3600000)) || 0);
  if (n >= MAX_WRONG_KEYS_PER_HOUR) throw userError('Too many wrong keys. Try again in an hour.');
}

// The owner (with the listing's key) or the admin (with the password) may change this listing.
function allowed(body, listing) {
  if (body.password) return checkPassword(body.password);
  checkKeyLimit();
  if (!listing.keyHash || keyHash(body.key) !== listing.keyHash) throw wrongKey();
}

function manage(body) {
  const id = String(body.id || '');
  if (body.action === 'login') { checkPassword(body.password); return { ok: true }; }

  // "Manage my listing": which listing is this key for?
  if (body.action === 'find') {
    checkKeyLimit();
    if (normalKey(body.key).length !== 8) throw wrongKey();
    const hash = keyHash(body.key);
    const head = gh('GET', `/git/ref/heads/${BRANCH}`).object.sha;
    const found = readListings(head).find(l => l.keyHash === hash);
    if (!found) throw wrongKey();
    return { ok: true, id: found.id, title: found.title };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (body.action === 'update') {
      const changes = clean(body.listing);
      let saved;
      commit(listings => {
        const i = listings.findIndex(l => l.id === id);
        if (i < 0) throw userError('This listing no longer exists.');
        allowed(body, listings[i]);
        // Everything can change except the id (its link), the photos and the key.
        saved = Object.assign({}, changes, { id, photos: listings[i].photos || [] });
        if (listings[i].keyHash) saved.keyHash = listings[i].keyHash;
        listings[i] = saved;
        return { message: `Edit listing: ${saved.title}`, tree: [listingsBlob(listings)] };
      });
      return { ok: true };
    }
    if (body.action === 'delete') {
      commit((listings, head) => {
        const entry = listings.find(l => l.id === id);
        if (!entry) throw userError('This listing no longer exists.');
        allowed(body, entry);
        // Its photos folder goes too (a null sha deletes the file).
        const photos = photoFiles(id, head).map(path => ({ path, mode: '100644', type: 'blob', sha: null }));
        return { message: `Remove listing: ${entry.title}`, tree: [listingsBlob(listings.filter(l => l.id !== id)), ...photos] };
      });
      return { ok: true };
    }
    throw userError('Unknown action.');
  } finally {
    lock.releaseLock();
  }
}

function photoFiles(id, head) {
  if (!/^[a-z0-9-]+$/.test(id)) return [];
  try {
    return gh('GET', `/contents/photos/${id}?ref=${head}`).filter(f => f.type === 'file').map(f => f.path);
  } catch (err) {
    return [];   // no photos folder
  }
}

// ---------- Saving to GitHub ----------

const listingsFile = head => ['GET', `/contents/listings.json?ref=${head}`];
const parseListings = file => JSON.parse(Utilities.newBlob(Utilities.base64Decode(file.content.replace(/\s/g, ''))).getDataAsString('UTF-8'));
const readListings = head => parseListings(gh(...listingsFile(head)));

// The new listings.json, written straight into the commit (no separate upload needed for text).
function listingsBlob(listings) {
  return { path: 'listings.json', mode: '100644', type: 'blob', content: JSON.stringify(listings, null, 2) + '\n' };
}

// Makes one commit. change(listings, head) gets the current listings and returns { message, tree }.
// Retries if someone else committed meanwhile.
function commit(change) {
  for (let attempt = 1; ; attempt++) {
    const head = gh('GET', `/git/ref/heads/${BRANCH}`).object.sha;
    const [base, file] = ghAll([['GET', `/git/commits/${head}`], listingsFile(head)]);   // both at once
    const baseTree = base.tree.sha;
    const { message, tree } = change(parseListings(file), head);
    const newTree = gh('POST', '/git/trees', { base_tree: baseTree, tree }).sha;
    const sha = gh('POST', '/git/commits', { message, tree: newTree, parents: [head] }).sha;
    try {
      gh('PATCH', `/git/refs/heads/${BRANCH}`, { sha });
      return;
    } catch (err) {
      if (attempt >= 3) throw err;
      Utilities.sleep(1500);   // someone else committed first; start again from the new state
    }
  }
}

// A short random id like "k7mp4qx", used in the listing's link. No look-alike letters (0/o, 1/l/i).
function uniqueId(listing, listings) {
  const ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
  const taken = new Set(listings.map(l => l.id));
  let id;
  do {
    const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid());
    id = bytes.slice(0, 7).map(b => ABC[(b + 256) % ABC.length]).join('');
  } while (taken.has(id));
  return id;
}

// Checks the photos and uploads them to GitHub, all at the same time. Returns [{ sha, caption }].
// They only become part of the site with the listing's commit (see publish).
function savePhotos(photos) {
  const checked = photos.map(p => {
    const base64 = String(p.data || '').replace(/^data:[^,]*,/, '');
    const bytes = Utilities.base64Decode(base64);
    if (bytes.length > MAX_PHOTO_BYTES) throw userError('One of the photos is too big.');
    if (!(bytes[0] === -1 && bytes[1] === -40)) throw userError('Photos must be JPEG.');   // JPEG files start with FF D8
    return { base64, caption: str(p.caption, 60) };
  });
  if (!checked.length) return [];
  const blobs = ghAll(checked.map(p => ['POST', '/git/blobs', { content: p.base64, encoding: 'base64' }]));
  return checked.map((p, i) => ({ sha: blobs[i].sha, caption: p.caption }));
}

// Adds the listing and its (already uploaded) photos in a single commit.
function publish(listing, photos, keyHash) {
  let id;
  commit(listings => {
    id = uniqueId(listing, listings);
    const entry = Object.assign({}, listing, { id, keyHash });
    const tree = photos.map((p, i) => ({ path: `photos/${id}/${i + 1}.jpg`, mode: '100644', type: 'blob', sha: p.sha }));
    entry.photos = photos.map((p, i) => ({ src: `photos/${id}/${i + 1}.jpg`, caption: p.caption }));
    listings.push(entry);
    tree.push(listingsBlob(listings));
    return { message: `Add listing: ${entry.title}`, tree };
  });
  return id;
}

// ---- GitHub API ----
// gh('GET', '/git/ref/heads/main') makes one request; ghAll([[method, path, body], ...]) makes several at once.
function ghRequest(method, path, body) {
  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if (!token) throw new Error('GITHUB_TOKEN is missing in Script properties');
  const request = {
    url: `https://api.github.com/repos/${REPO}${path}`,
    method,
    muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
  };
  if (body) { request.contentType = 'application/json'; request.payload = JSON.stringify(body); }
  return request;
}
function ghResult(res, method, path) {
  const code = res.getResponseCode();
  if (code >= 300) throw new Error(`GitHub ${method} ${path} -> ${code}: ${res.getContentText().slice(0, 300)}`);
  return JSON.parse(res.getContentText());
}
function gh(method, path, body) {
  const request = ghRequest(method, path, body);
  return ghResult(UrlFetchApp.fetch(request.url, request), method, path);
}
function ghAll(calls) {
  const responses = UrlFetchApp.fetchAll(calls.map(c => ghRequest(...c)));
  return responses.map((res, i) => ghResult(res, calls[i][0], calls[i][1]));
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
