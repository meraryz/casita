-- The Casita database (Cloudflare D1). Run once: D1 -> casita -> Console -> paste -> Execute.

-- One row per listing. data is the listing as the pages use it (JSON);
-- key_hash is the fingerprint of the owner's key, kept apart so it's never sent to browsers.
CREATE TABLE IF NOT EXISTS listings (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  key_hash TEXT,
  created INTEGER
);
CREATE INDEX IF NOT EXISTS listings_key ON listings (key_hash);

-- Photos and WhatsApp preview images, e.g. path "img/k7mp4qx/1.jpg".
CREATE TABLE IF NOT EXISTS files (
  path TEXT PRIMARY KEY,
  listing TEXT NOT NULL,
  type TEXT NOT NULL,
  bytes BLOB NOT NULL
);
CREATE INDEX IF NOT EXISTS files_listing ON files (listing);

-- Hourly counters for flood protection (posts, wrong passwords, wrong keys).
CREATE TABLE IF NOT EXISTS hits (
  kind TEXT NOT NULL,
  hour INTEGER NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (kind, hour)
);
