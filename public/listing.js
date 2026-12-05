// Shared code for all pages: load the listings, draw one listing, small helpers, English / Hebrew.
// Every page includes this file and uses it as `Sublet.something(...)`.
const Sublet = (() => {

  // ================= Language: English or Hebrew =================
  // Picked with the language button on each page and remembered on this device.
  // First visit: Hebrew if the phone / browser is in Hebrew.
  const LANG_KEY = 'sublet-lang';
  const lang = (() => {
    const asked = new URLSearchParams(location.search).get('lang');   // card.html?id=…&lang=he (preview images)
    if (asked === 'en' || asked === 'he') return asked;
    try { const saved = localStorage.getItem(LANG_KEY); if (saved === 'en' || saved === 'he') return saved; } catch (e) {}
    return /^(he|iw)/i.test(navigator.language || '') ? 'he' : 'en';
  })();
  const he = lang === 'he';
  // t('Share', 'שיתוף'): the text in the current language. Used for text made in code.
  const t = (en, heb) => he ? heb : en;
  function setLang(l) {
    track('language_switch', { to: l });
    try { localStorage.setItem(LANG_KEY, l); } catch (e) {}
    setTimeout(() => location.reload(), 150);   // a moment for the event to be sent
  }

  // ================= Analytics (Google Analytics 4) =================
  // GA_ID: the Measurement ID of the Casita property (analytics.google.com -> Admin -> Data streams).
  // Empty = no analytics. Page views are counted automatically; track() adds events, e.g. track('listing_published').
  // A button with data-track="contact_click" is counted when tapped (its data-* values go along, e.g. data-app).
  const GA_ID = 'G-DPS5MCS5K6';
  // Your own visits don't count: open any page once with ?me=1 on each of your devices
  // (?me=0 turns counting back on). Remembered on that device.
  const ME_KEY = 'casita-not-me';
  let me = false;
  try {
    const asked = new URLSearchParams(location.search).get('me');
    if (asked === '1') localStorage.setItem(ME_KEY, '1');
    if (asked === '0') localStorage.removeItem(ME_KEY);
    me = localStorage.getItem(ME_KEY) === '1';
    if (asked === '1' || asked === '0') {
      const note = document.createElement('div');
      note.textContent = me ? 'Analytics off on this device (your visits won\'t be counted)' : 'Analytics on again on this device';
      note.style.cssText = 'position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:200;background:#12262e;color:#fff;padding:10px 16px;border-radius:999px;font:700 14px system-ui,sans-serif;direction:ltr';
      document.body.append(note);
      setTimeout(() => note.remove(), 4000);
    }
  } catch (e) {}
  if (GA_ID && !me && !/^(localhost|127\.)/.test(location.hostname)) {
    const s = document.createElement('script');
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
    document.head.append(s);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { dataLayer.push(arguments); };
    gtag('js', new Date());
    gtag('config', GA_ID, { site_language: lang, listing_id: window.LISTING_ID || undefined });
  }
  function track(name, params = {}) {
    try { if (window.gtag) gtag('event', name, { listing_id: window.LISTING_ID || undefined, site_language: lang, ...params }); } catch (e) {}
  }
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-track]');
    if (!el) return;
    const { track: name, he, hePh, heLabel, ready, logo: _logo, logoDone, ...params } = el.dataset;   // not the translation attributes
    track(name, params);
  });

  // Text written in the HTML is translated with attributes next to it:
  //   <label data-he="עיר">City<input data-he-ph="למשל תל אביב" placeholder="e.g. Tel Aviv"></label>
  // data-he replaces the element's own text (not its children), data-he-ph the placeholder,
  // data-he-label the aria-label. Any <button class="langbtn"> becomes the language switch.
  // Flags for the language button: the UK for English, Israel for Hebrew. Drawn here, not emoji,
  // because Windows shows flag emoji as letters ("IL").
  const FLAGS = {
    en: '<svg class="flag" viewBox="0 0 60 30" aria-hidden="true"><path d="M0 0h60v30H0z" fill="#012169"/>' +
      '<path d="M0 0l60 30M60 0L0 30" stroke="#fff" stroke-width="6"/>' +
      '<path d="M0 0l30 15M60 30L30 15M60 0L30 15M0 30l30-15" stroke="#c8102e" stroke-width="2"/>' +
      '<path d="M30 0v30M0 15h60" stroke="#fff" stroke-width="10"/><path d="M30 0v30M0 15h60" stroke="#c8102e" stroke-width="6"/></svg>',
    he: '<svg class="flag" viewBox="0 0 220 160" aria-hidden="true"><path d="M0 0h220v160H0z" fill="#fff"/>' +
      '<path d="M0 15h220v25H0zM0 120h220v25H0z" fill="#0038b8"/>' +
      '<path d="M110 44l31.2 54H78.8zM110 116L78.8 62h62.4z" fill="none" stroke="#0038b8" stroke-width="6"/></svg>',
  };

  function translatePage() {
    document.documentElement.lang = lang;
    document.documentElement.dir = he ? 'rtl' : 'ltr';
    for (const el of document.querySelectorAll('[data-logo]:not([data-logo-done])')) {
      el.dataset.logoDone = '1';
      el.insertAdjacentHTML('afterbegin', logo(el.dataset.logo));
    }
    for (const b of document.querySelectorAll('.langbtn:not([data-ready])')) {
      b.dataset.ready = '1';
      b.innerHTML = (he ? FLAGS.en : FLAGS.he) + (he ? 'English' : 'עברית');
      b.lang = he ? 'en' : 'he';
      b.addEventListener('click', () => setLang(he ? 'en' : 'he'));
    }
    if (!he) return;
    for (const el of document.querySelectorAll('[data-he]')) {
      const node = [...el.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
      if (node) node.textContent = node.textContent.replace(node.textContent.trim(), el.dataset.he);
      else el.textContent = el.dataset.he;
    }
    for (const el of document.querySelectorAll('[data-he-ph]')) el.placeholder = el.dataset.hePh;
    for (const el of document.querySelectorAll('[data-he-label]')) el.setAttribute('aria-label', el.dataset.heLabel);
  }

  // ---- Translating listings ----
  // Listings are always saved in English (the form writes the same English chips in both languages),
  // and shown in Hebrew with this dictionary. Text people type (description, address...) stays as written.
  const HE = {
    'Shared apartment': 'דירת שותפים', 'Entire apartment': 'דירה שלמה', 'Studio': 'סטודיו',
    // Who can rent it
    '👤 Single': '👤 יחיד/ה', '👥 Couple': '👥 זוג', '🚺 Women only': '🚺 נשים בלבד', '🚹 Men only': '🚹 גברים בלבד',
    '🎓 Students': '🎓 סטודנטים', '🚭 No smoking': '🚭 ללא עישון', '🐾 Pets welcome': '🐾 חיות מחמד', '🚫 No pets': '🚫 ללא חיות מחמד',
    // What's included
    '🛏️ Bedroom': '🛏️ חדר שינה', '🛏️ Bedrooms': '🛏️ חדרי שינה', '🛏️ Bed': '🛏️ מיטה', '🛏️ Double bed': '🛏️ מיטה זוגית',
    '🍳 Kitchen': '🍳 מטבח', '🍳 Kitchenette': '🍳 מטבחון', '🚿 Bathroom': '🚿 חדר רחצה', '🚽 Separate toilet': '🚽 שירותים נפרדים',
    '🛋️ Living room': '🛋️ סלון', '🛋️ Furnished': '🛋️ מרוהט', '❄️ AC': '❄️ מזגן', '📶 Wi-Fi': '📶 Wi-Fi',
    '🧺 Washing machine': '🧺 מכונת כביסה', '🌿 Balcony': '🌿 מרפסת', '🛗 Elevator': '🛗 מעלית', '🗄️ Closet': '🗄️ ארון',
    '🅿️ Private parking spot': '🅿️ חניה פרטית', '🛡️ Safe room (Mamad)': '🛡️ ממ״ד בדירה', '🛡️ Shelter in the building': '🛡️ מקלט בבניין',
    // Nearby
    '🅿️ Free street parking': '🅿️ חניה חינם ברחוב', '🅿️ Paid parking lot': '🅿️ חניון בתשלום', '🛡️ Public shelter': '🛡️ מקלט ציבורי',
    '🌳 Rothschild Blvd': '🌳 שדרות רוטשילד', '🛒 Carmel Market': '🛒 שוק הכרמל', '🏖️ Beach, 15 min walk': '🏖️ הים, 15 דקות הליכה', '🚌 Bus stop': '🚌 תחנת אוטובוס',
    // Messages from the server
    'Please pick what you are renting out and the neighborhood.': 'צריך לבחור מה משכירים ואת השכונה.',
    'Please check the dates.': 'כדאי לבדוק את התאריכים.',
    'Please add the price.': 'צריך להוסיף מחיר.',
    'Please add your name.': 'צריך להוסיף את השם שלך.',
    'Please check the WhatsApp number.': 'כדאי לבדוק את מספר הוואטסאפ.',
    'Please add a WhatsApp number or a Facebook username.': 'צריך להוסיף מספר וואטסאפ או שם משתמש בפייסבוק.',
    'Lots of listings are being posted right now. Please try again in an hour.': 'הרבה מודעות מתפרסמות עכשיו. נסו שוב בעוד שעה.',
    'Too many wrong passwords. Try again in an hour.': 'יותר מדי סיסמאות שגויות. נסו שוב בעוד שעה.',
    'Wrong password.': 'סיסמה שגויה.',
    "That key doesn't match any listing. Check it and try again.": 'הקוד לא מתאים לאף מודעה. בדקו אותו ונסו שוב.',
    'Too many wrong keys. Try again in an hour.': 'יותר מדי קודים שגויים. נסו שוב בעוד שעה.',
    'This listing no longer exists.': 'המודעה הזו כבר לא קיימת.',
    'One of the photos is too big.': 'אחת התמונות גדולה מדי.',
    'Photos must be JPEG.': 'התמונות צריכות להיות בפורמט JPEG.',
  };
  // " in Florentin" -> " בפלורנטין" (Hebrew name) or " ב-Florentin" (English name)
  const inHe = place => !place ? '' : /^[֐-׿]/.test(place) ? ` ב${place}` : ` ב-${place}`;
  const PATTERNS = [
    [/^🛏️ 1 private bedroom(?:, ([\d.]+) m²)?$/, size => `🛏️ חדר שינה פרטי${size ? `, ${size} מ״ר` : ''}`],
    [/^👥 (\d+) other residents?$/, n => n === '0' ? '👥 אין דיירים נוספים' : n === '1' ? '👥 דייר/ת נוסף/ת' : `👥 ${n} דיירים נוספים`],
    [/^🚪 ([\d.]+) rooms in total$/, n => `🚪 ${n} חדרים בסך הכל`],
    [/^🚪 ([\d.]+) rooms?$/, n => n === '1' ? '🚪 חדר אחד' : `🚪 ${n} חדרים`],
    [/^🛏️ (\d+) bedrooms in total$/, n => `🛏️ ${n} חדרי שינה בסך הכל`],
    [/^🚿 (\d+) bathrooms$/, n => `🚿 ${n} חדרי רחצה`],
    [/^📐 ([\d.]+) m²$/, n => `📐 ${n} מ״ר`],
    // Titles the form writes by itself
    [/^Studio(?: in (.+))?$/, place => `סטודיו${inHe(place)}`],
    [/^Entire ([\d.]+)-room apartment(?: in (.+))?$/, (n, place) => `דירת ${n} חדרים שלמה${inHe(place)}`],
    [/^Private room in a shared apartment(?: in (.+))?$/, place => `חדר פרטי בדירת שותפים${inHe(place)}`],
  ];
  function tx(text) {
    if (!he || !text) return text;
    if (HE[text]) return HE[text];
    for (const [re, make] of PATTERNS) { const m = String(text).match(re); if (m) return make(...m.slice(1)); }
    return text;
  }

  // ================= The publishing server =================
  // server/casita.js (on Cloudflare): new listings, edits, deletes, keys, admin sign-in.
  const PUBLISH_URL = '/api';

  // Sends data to the server.
  async function post(data) {
    const res = await fetch(PUBLISH_URL, { method: 'POST', body: JSON.stringify(data) });
    const result = await res.json();
    if (!result.ok) throw new Error(tx(result.error));
    return result;
  }
  const noConnection = () => t('No connection, try again.', 'אין חיבור, נסו שוב.');

  // ---- Listing keys, remembered on this device ----
  // Posting a listing gives a key (e.g. K7MP-Q4XD) to edit or delete it later. We keep it in this
  // browser as { listingId: { key, at } }, so your listing opens for editing straight away next time.
  const KEYS = 'sublet-keys';
  function savedKeys() {
    try { return JSON.parse(localStorage.getItem(KEYS)) || {}; } catch (e) { return {}; }
  }
  function writeKeys(keys) {
    try { localStorage.setItem(KEYS, JSON.stringify(keys)); } catch (e) {}
  }
  // { listingId: key }
  const myKeys = () => Object.fromEntries(Object.entries(savedKeys()).map(([id, k]) => [id, k.key]));
  function saveKey(id, key) {
    const keys = savedKeys();
    if (key) keys[id] = { key, at: Date.now() }; else delete keys[id];
    writeKeys(keys);
  }
  // Forget keys of listings that are gone (deleted elsewhere). A brand-new listing isn't on the
  // site for a few minutes, so only keys older than 30 minutes are forgotten.
  function forgetGone(ids) {
    const keys = savedKeys();
    for (const id of Object.keys(keys)) if (!ids.includes(id) && Date.now() - keys[id].at > 30 * 60 * 1000) delete keys[id];
    writeKeys(keys);
  }
  // How the server should know you may change listing `id`: the admin password, or your key.
  function auth(id) {
    let password = '';
    try { password = sessionStorage.getItem('adminPassword') || ''; } catch (e) {}
    return password ? { password } : { key: myKeys()[id] || '' };
  }

  // ---- The example listing on the home page (listing.html?id=demo) ----
  // Made-up data and drawn photos, so new visitors see what a listing looks like. Messaging is turned off.
  const DEMO = {
    id: 'demo',
    title: t('Bright room near Rothschild', 'חדר מואר ליד רוטשילד'),
    type: 'Shared apartment',
    address: t('Lev HaIr, Tel Aviv', 'לב העיר, תל אביב'),
    neighborhood: t('Lev HaIr', 'לב העיר'),
    from: '2027-01-15',
    to: '2027-03-15',
    price: { total: 9800, perMonth: 4900, billsIncluded: true },
    lookingFor: ['👤 Single', '🚭 No smoking', '🐾 Pets welcome'],
    place: ['🛏️ 1 private bedroom', '👥 1 other resident', '🚪 3 rooms in total', '📐 70 m²'],
    description: he ? [
      'אני טסה לחודשיים ומשכירה את החדר שלי בדירה שקטה ומוארת, 3 דקות משדרות רוטשילד.',
      'השותפה שלי נועה עובדת מהבית, נחמדה ושומרת על הדירה מסודרת. בתי קפה, שוק הכרמל והים במרחק הליכה.',
    ] : [
      "I'm traveling for two months and subletting my room in a quiet, sunny apartment, 3 minutes from Rothschild Boulevard.",
      'My flatmate Noa works from home, is friendly and keeps the place tidy. Cafés, Carmel Market and the beach are all walking distance.',
    ],
    included: {
      private: ['🛏️ Bedroom', '🛏️ Double bed', '❄️ AC', '🗄️ Closet'],
      shared: ['🍳 Kitchen', '🚿 Bathroom', '🛋️ Living room', '📶 Wi-Fi', '🧺 Washing machine'],
    },
    nearby: ['🌳 Rothschild Blvd', '🛒 Carmel Market', '🏖️ Beach, 15 min walk', '🚌 Bus stop'],
    contact: { name: t('Dana (example)', 'דנה (לדוגמה)'), phone: '972500000000', messenger: 'example' },
    photos: [
      { src: 'photos/demo/1.svg', caption: t('Living room', 'סלון') },
      { src: 'photos/demo/2.svg', caption: t('Your bedroom', 'החדר שלך') },
      { src: 'photos/demo/3.svg', caption: t('Kitchen', 'מטבח') },
    ],
  };

  // ---- Loading data ----
  // All listings, from the database (server/casita.js answers /listings.json).
  async function loadListings() {
    const res = await fetch('/listings.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('Could not load listings.json');
    return res.json();
  }

  // Shown when loading fails. The usual cause is opening the file directly
  // (file://) instead of through a local server.
  function loadError(el) {
    el.innerHTML = `<p class="msg">${t("Couldn't load the listings.", 'לא הצלחנו לטעון את המודעות.')}<br>
      If you opened this file directly, run <code>python3 -m http.server</code>
      in the project folder and open <a href="http://localhost:8000">localhost:8000</a>.</p>`;
  }

  // ---- Formatting helpers ----
  // esc() makes text safe to put inside HTML (typed text can't break the page).
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => '₪' + Number(n).toLocaleString('en-US');
  const date = iso => iso ? iso.split('-').reverse().join('/') : '';   // 2027-03-01 -> 01/03/2027
  const dates = l => `${date(l.from)} – ${date(l.to)}`;
  const firstName = name => String(name || '').trim().split(' ')[0];
  const chips = (items, cls = '') => (items || []).map(x => `<span class="chip ${cls}">${esc(tx(x))}</span>`).join('');
  const list = items => items.map(x => `<li>${esc(tx(x))}</li>`).join('');

  // The message that's already typed when the renter opens the chat.
  const hello = l => t(`Hi, I saw your listing in ${l.neighborhood} for ${dates(l)}`,
                       `היי, ראיתי את המודעה שלך${inHe(l.neighborhood)} לתאריכים ${dates(l)}`);

  function whatsappLink(l) {
    const phone = String(l.contact?.phone || '').replace(/\D/g, '');
    return phone ? `https://wa.me/${phone}?text=${encodeURIComponent(hello(l))}` : '';
  }
  function messengerLink(l) {
    const user = String(l.contact?.messenger || '').replace(/[^A-Za-z0-9.]/g, '');
    // Facebook documents ?text= for Pages; on a personal profile it may be ignored (the chat just opens empty).
    return user ? `https://m.me/${user}?text=${encodeURIComponent(hello(l))}` : '';
  }
  // WhatsApp and/or Messenger buttons. With both, the labels get shorter so they fit side by side.
  // WhatsApp and Messenger logos (from Simple Icons, CC0). logo('whatsapp') -> an inline SVG in the text color.
  // Static HTML gets one with data-logo="whatsapp" (added when the page loads, see translatePage).
  const LOGOS = {
    whatsapp: 'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z',
    messenger: 'M.001 11.639C.001 4.949 5.241 0 12.001 0S24 4.95 24 11.639c0 6.689-5.24 11.638-12 11.638-1.21 0-2.38-.16-3.47-.46a.96.96 0 00-.64.05l-2.39 1.05a.96.96 0 01-1.35-.85l-.07-2.14a.97.97 0 00-.32-.68A11.39 11.389 0 01.002 11.64zm8.32-2.19l-3.52 5.6c-.35.53.32 1.139.82.75l3.79-2.87c.26-.2.6-.2.87 0l2.8 2.1c.84.63 2.04.4 2.6-.48l3.52-5.6c.35-.53-.32-1.13-.82-.75l-3.79 2.87c-.25.2-.6.2-.86 0l-2.8-2.1a1.8 1.8 0 00-2.61.48z',
  };
  const logo = name => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${LOGOS[name]}"/></svg>`;

  function contactButtons(l) {
    const wa = whatsappLink(l), ms = messengerLink(l);
    const who = esc(firstName(l.contact?.name)) || t('host', 'המפרסם/ת');
    const btn = (href, cls, app) => `<a class="btn ${cls}" href="${href}" target="_blank" rel="noopener" data-track="contact_click" data-app="${cls === 'main' ? 'whatsapp' : 'messenger'}">${logo(cls === 'main' ? 'whatsapp' : 'messenger')}${
      wa && ms ? app : t(`Message ${who} on ${app}`, `הודעה ל${who} ב${app}`)}</a>`;
    return (wa ? btn(wa, 'main', t('WhatsApp', 'וואטסאפ')) : '') + (ms ? btn(ms, 'main ms', t('Messenger', 'מסנג׳ר')) : '');
  }

  // Check / cross icons used by the price card and the included sections.
  const ICONS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <symbol id="ok" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></symbol>
    <symbol id="nope" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="M8 8l8 8M16 8l-8 8" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></symbol>
  </defs></svg>`;

  // ---- Drawing one listing ----
  // Takes a listing object (one entry of listings.json) and returns the page HTML.
  // options.back: show the back link (true: "All listings", or the link's text). options.preview: used on the create page.
  function render(l, options = {}) {
    const photos = l.photos?.length ? l.photos : [{ src: 'photos/building.svg', caption: '' }];
    const price = l.price || {};
    const bills = !!price.billsIncluded;
    const priv = l.included?.private || [];
    const shared = l.included?.shared || [];
    const cols = [[t('Private', 'פרטי'), priv], [t('Shared', 'משותף'), shared]].filter(c => c[1].length);
    const nearby = l.nearby || [];
    const back = options.back === true ? t('All listings', 'כל המודעות') : options.back;

    const slides = photos.map(p => `
      <div class="slide"><img src="${esc(p.src)}" alt="${esc(p.caption || t('Photo', 'תמונה'))}">
        ${p.caption ? `<span class="cap" dir="auto">${esc(p.caption)}</span>` : ''}</div>`).join('');

    const rates = [
      price.perMonth ? `${money(price.perMonth)} ${t('per month', 'לחודש')}` : '',
      price.perNight ? `${money(price.perNight)} ${t('per night', 'ללילה')}` : '',
    ].filter(Boolean).map(r => `<span>${r}</span>`).join(' · ');

    return `${ICONS}
    <div class="wrap">
      <div class="hero">
        <div class="gal" tabindex="0" aria-label="${t('Photo gallery, swipe for more photos', 'גלריית תמונות, החליקו לתמונות נוספות')}">${slides}</div>
        ${back ? `<a class="back" href="./">${t('←', '→')} ${esc(back)}</a>` : ''}
        <span class="count"></span>
        <button class="zoom" type="button" aria-label="${t('Show full photos', 'הצגת התמונות המלאות')}">⤢</button>
        <div class="dots" aria-hidden="true"></div>
      </div>

      <div class="body">
        <div class="head">
          <h1 dir="auto">${esc(tx(l.title)) || t('Untitled listing', 'מודעה ללא כותרת')}</h1>
          <div class="info">
            <p class="meta">
              ${l.address ? `<span>📍 ${esc(l.address)}</span>` : ''}
              ${l.from || l.to ? `<strong>📅 ${dates(l)}</strong>` : ''}
            </p>
            ${l.contact?.name ? `<p class="contact">👤 ${esc(l.contact.name)}<span class="sr"> (${t('contact person', 'איש/אשת קשר')})</span></p>` : ''}
          </div>
          <div class="side">
            <div class="fact">
              <span>${t('Total price', 'מחיר כולל')}</span>
              <strong>${price.total ? money(price.total) : '—'}</strong>
              ${rates ? `<small>${rates}</small>` : ''}
              <small class="incl ${bills ? 'yes' : 'no'}"><svg aria-hidden="true"><use href="#${bills ? 'ok' : 'nope'}"/></svg>${
                bills ? t('Bills included', 'כולל חשבונות') : t('Bills not included', 'לא כולל חשבונות')}</small>
            </div>
          </div>
          <div class="tags">
            ${l.lookingFor?.length ? `<div><h3 class="gl">${t('Looking for', 'מחפשים')}</h3><div class="cl">${chips(l.lookingFor)}</div></div>` : ''}
            <div><h3 class="gl">${t('The place', 'הדירה')}</h3><div class="cl">${l.type ? chips([l.type], 'dark') : ''}${chips(l.place)}</div></div>
          </div>
        </div>

        ${l.description?.length ? `<div class="desc">${l.description.map(p => `<p dir="auto">${esc(p)}</p>`).join('')}</div>` : ''}

        <div class="zones">
          ${cols.length ? `
          <section class="inc">
            <h3><svg aria-hidden="true"><use href="#ok"/></svg> ${t('Included', 'מה כלול')}</h3>
            <div class="cols ${cols.length === 1 ? 'one' : ''}">
              ${cols.map(([name, items]) => `<div class="col"><h4>${name}</h4><ul>${list(items)}</ul></div>`).join('')}
            </div>
          </section>` : ''}
          ${nearby.length ? `
          <section class="near">
            <h3><i aria-hidden="true">📍</i> ${t('Nearby', 'בסביבה')}</h3>
            <ul>${list(nearby)}</ul>
          </section>` : ''}
        </div>
      </div>

      <div class="bar">
        <div>
          ${contactButtons(l)}
          <button class="btn alt share" type="button">${t('Share', 'שיתוף')}</button>
        </div>
      </div>
    </div>
    <div class="toast" role="status"></div>`;
  }

  // ---- Making a drawn listing interactive (gallery + share button) ----
  function activate(root, options = {}) {
    const toast = root.querySelector('.toast');
    const say = text => {
      toast.textContent = text;
      toast.classList.add('show');
      setTimeout(() => toast.classList.remove('show'), 2200);
    };

    root.querySelector('.share').addEventListener('click', async () => {
      if (!options.preview) track('share_click');
      if (options.preview) return say(t('Sharing works on the real listing page', 'השיתוף עובד בעמוד המודעה עצמה'));
      const url = options.shareUrl || location.href;
      try {
        if (navigator.share) return await navigator.share({ title: document.title, url });  // phone share sheet
        await navigator.clipboard.writeText(url);
        say(t('Link copied', 'הקישור הועתק'));
      } catch (e) {
        if (e.name !== 'AbortError') say(t('Copy the link from the address bar', 'העתיקו את הקישור משורת הכתובת'));
      }
    });

    // The gallery always scrolls left to right (also in Hebrew), see .gal in style.css.
    const gal = root.querySelector('.gal');
    const dots = root.querySelector('.dots');
    const count = root.querySelector('.count');
    const n = gal.children.length;
    dots.innerHTML = '<i></i>'.repeat(n);
    function sync() {
      const i = Math.min(n - 1, Math.max(0, Math.round(gal.scrollLeft / (gal.clientWidth || 1))));   // hidden: width 0
      [...dots.children].forEach((d, j) => d.className = j === i ? 'on' : '');
      count.textContent = `${i + 1} / ${n}`;
    }
    gal.addEventListener('scroll', () => requestAnimationFrame(sync));
    gal.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight') gal.scrollBy({ left: gal.clientWidth, behavior: 'smooth' });
      if (e.key === 'ArrowLeft') gal.scrollBy({ left: -gal.clientWidth, behavior: 'smooth' });
    });
    sync();

    // Full photos: tap a photo (or ⤢) for a full-screen view that shows each photo whole, not cropped.
    const current = () => Math.round(gal.scrollLeft / (gal.clientWidth || 1));
    gal.addEventListener('click', e => { if (e.target.closest('.slide')) viewer(gal, current()); });
    root.querySelector('.zoom').addEventListener('click', () => viewer(gal, current()));
  }

  function viewer(gal, start) {
    const imgs = [...gal.querySelectorAll('img')];
    const box = document.createElement('div');
    box.className = 'viewer';
    box.setAttribute('role', 'dialog');
    box.innerHTML = `<div class="vstrip">${imgs.map(img => `<div class="vslide"><img src="${esc(img.getAttribute('src'))}" alt="${esc(img.alt)}"></div>`).join('')}</div>
      <span class="vcount"></span>
      <button class="vclose" type="button" aria-label="${t('Close', 'סגירה')}">✕</button>`;
    document.body.append(box);
    document.body.style.overflow = 'hidden';
    const strip = box.querySelector('.vstrip'), vcount = box.querySelector('.vcount');
    const at = () => Math.round(strip.scrollLeft / (strip.clientWidth || 1));
    const sync = () => { vcount.textContent = `${at() + 1} / ${imgs.length}`; };
    strip.scrollLeft = start * strip.clientWidth;
    strip.addEventListener('scroll', () => requestAnimationFrame(sync));
    sync();

    // Closing: ✕, Esc, or the phone's back button (it gets its own history step).
    history.pushState({ viewer: 1 }, '');
    const close = () => {
      removeEventListener('popstate', close); removeEventListener('keydown', key);
      gal.scrollLeft = at() * gal.clientWidth;   // the listing shows the photo you ended on
      box.remove(); document.body.style.overflow = '';
    };
    const key = e => {
      if (e.key === 'Escape') history.back();
      if (e.key === 'ArrowRight') strip.scrollBy({ left: strip.clientWidth, behavior: 'smooth' });
      if (e.key === 'ArrowLeft') strip.scrollBy({ left: -strip.clientWidth, behavior: 'smooth' });
    };
    addEventListener('popstate', close); addEventListener('keydown', key);
    box.querySelector('.vclose').addEventListener('click', () => history.back());
  }

  translatePage();   // every page loads this file at the end of <body>, so the page is already there

  // translate(): run again after adding HTML with data-he / a language button to the page.
  return { PUBLISH_URL, DEMO, lang, t, tx, track, logo, translate: translatePage, noConnection, post, myKeys, saveKey, forgetGone, auth, loadListings, loadError, render, activate, esc, money, dates };
})();
