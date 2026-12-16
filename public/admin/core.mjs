// Proofstack Site Editor: render core. Same file for every client; settings come from site.config.mjs.
// One pure module, used in three places so they always agree:
//   build.mjs (Netlify build and local checks), the editor API (publish), and the editor page (preview).
// It only rewrites marked parts of the HTML. Everything outside them is left byte for byte.
//
// Markers a site can use (only for the sections it turns on):
//   <!-- edit:dates --> ... <!-- /edit:dates -->               dates list
//   <!-- edit:faq --> ... <!-- /edit:faq -->                   FAQ, plus the "FAQPage" search data if the page has it
//   <!-- edit:gallery --> ... <!-- /edit:gallery -->           gallery photo list
//   <img data-photo="id" ...>                                  a swappable site photo (any page, any number of times)
//   /* edit:spot */ ... /* /edit:spot */ + <img data-spot-img> Spot the Player rounds (Tiger Paintball)
//   <!-- edit:announcement --> ... <!-- /edit:announcement --> optional notice, on any page
// Prices are swapped everywhere they appear (text, meta tags, search data) when a price changes.
import SITE from './site.config.mjs';

export { SITE };
export const PAGES = SITE.pages;
export const CONTENT_FILES = SITE.sections;
export const has = s => SITE.sections.includes(s);
export const UPLOADS = 'assets/uploads/'; // where photos added in the editor are stored
export const KINDS = SITE.dates?.kinds || {};
export const PRICE_KEYS = SITE.prices?.keys || [];
export const SPOT_LEVELS = SITE.spot?.levels || ['Easy', 'Medium', 'Hard'];

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WD = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const attr = s => esc(s).replace(/"/g, '&quot;');
const h = { esc, attr };

export function todayLocal(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: SITE.timeZone || 'America/Chicago' }).format(now);
}
export const todayCentral = todayLocal; // older name

export function dayParts(day) {
  const [y, m, d] = day.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return { y, m, d, wd, wd3: WD[wd], mon3: MONTHS[m - 1].slice(0, 3).toUpperCase(), month: MONTHS[m - 1], long: `${MONTHS[m - 1]} ${d}` };
}

function region(html, name, body, file, js = false) {
  const open = js ? `/* edit:${name} */` : `<!-- edit:${name} -->`, close = js ? `/* /edit:${name} */` : `<!-- /edit:${name} -->`;
  const a = html.indexOf(open), b = html.indexOf(close);
  if (a < 0 || b < a) throw new Error(`${file}: markers for "${name}" are missing`);
  return html.slice(0, a + open.length) + body + html.slice(b);
}

// ---------- dates ----------
const sortedDays = items => [...items].sort((x, y) => x.day.localeCompare(y.day));
export function renderDates(dates) {
  return sortedDays(dates.items).map(it => SITE.dates.row(it, dayParts(it.day), h)).join('') + SITE.dates.empty(dates.emptyText, h);
}

// ---------- faq ----------
export function renderFaqHtml(faq) { return faq.items.map(f => SITE.faq.item(f, h)).join('') + (SITE.faq.end ?? '\n'); }
export function renderFaqLd(faq) {
  return faq.items.map(i => `        { "@type": "Question", "name": ${JSON.stringify(i.q)}, "acceptedAnswer": { "@type": "Answer", "text": ${JSON.stringify(i.a)} } }`).join(',\n');
}
const FAQ_LD = /("@type": "FAQPage",\s*"mainEntity": \[\n)([\s\S]*?)(\n\s*\])/;

// ---------- gallery ----------
export function renderGallery(gallery) { return gallery.items.map(p => SITE.gallery.item(p, h)).join('') + (SITE.gallery.end ?? '\n'); }

// ---------- Spot the Player (Tiger Paintball's game) ----------
// Rounds live in the game script between /* edit:spot */ markers. Hit spots are [x, y, r] as fractions
// of the photo's width and height (r is a fraction of the width). The first view shows round 1's photo.
export function renderSpotScript(spot) {
  const keep = ({ level, src, small, w, h, px, hits, answer }) => ({ level, src, small, w, h, px, hits, answer });
  return '\n  const ROUNDS=[\n' + spot.rounds.map(r => '    ' + JSON.stringify(keep(r)).replace(/</g, '\\u003c')).join(',\n') + '\n  ];\n  ';
}
export function renderSpotImg(html, spot) {
  const r = spot.rounds[0], n = spot.rounds.length;
  html = html.replace(/<img data-spot-img[^>]*>/, tag => {
    let t = tag.replace(/ src="[^"]*"/, ` src="${attr(r.src)}"`).replace(/ width="\d+"/, ` width="${Number(r.w)}"`).replace(/ height="\d+"/, ` height="${Number(r.h)}"`);
    const ss = r.small ? `${attr(r.small)} 900w, ${attr(r.src)} ${Number(r.w)}w` : '';
    if (ss) t = / srcset="/.test(t) ? t.replace(/ srcset="[^"]*"/, ` srcset="${ss}"`) : t.replace(/ src="/, ` srcset="${ss}" src="`);
    else t = t.replace(/ srcset="[^"]*"/, '');
    return t;
  });
  return html.replace(/<span class="chip hud-round">Round 1 of \d+ · [^<]*<\/span>/, `<span class="chip hud-round">Round 1 of ${n} · ${esc(r.level)}</span>`);
}

// ---------- site photos ----------
// Each swappable photo is tagged <img data-photo="id" ...> on every page it appears.
// Swapping rewrites src, width, height and alt in place, and keeps the tag's other attributes.
export const POSITIONS = { '': 'As it is now', '50% 15%': 'Keep the top in view', '50% 50%': 'Keep the middle in view', '50% 85%': 'Keep the bottom in view' };
export function renderPhotos(html, photos) {
  const by = Object.fromEntries(photos.items.map(p => [p.id, p]));
  return html.replace(/<img data-photo="([\w-]+)"[^>]*>/g, (tag, id) => {
    const p = by[id];
    if (!p) return tag;
    let t = tag.replace(/ src="[^"]*"/, ` src="${attr(p.src)}"`)
      .replace(/ width="\d+"/, ` width="${Number(p.width)}"`)
      .replace(/ height="\d+"/, ` height="${Number(p.height)}"`)
      .replace(/ alt="[^"]*"/, ` alt="${attr(p.alt)}"`)
      .replace(/ srcset="[^"]*"/, '').replace(/ sizes="[^"]*"/, '');
    if (p.position) {
      if (/ style="[^"]*object-position:/.test(t)) t = t.replace(/( style="[^"]*object-position:)[^;"]*/, `$1${p.position}`);
      else if (/ style="/.test(t)) t = t.replace(/ style="/, ` style="object-position:${p.position};`);
      else t = t.replace(/>$/, ` style="object-position:${p.position}">`);
    }
    return t;
  });
}

// ---------- announcement ----------
export function renderAnnouncement(a, today) {
  if (!a || !a.on || !a.text || (a.until && a.until < today)) return '';
  const st = SITE.announcement || {};
  const link = a.link && a.linkText ? ` <a href="${attr(a.link)}" style="color:inherit;font-weight:700;text-decoration:underline">${esc(a.linkText)}</a>` : '';
  const until = a.until ? ` data-until="${a.until}"` : '';
  return `<div class="site-note" role="status"${until} style="position:fixed;left:12px;right:12px;bottom:12px;z-index:80;max-width:720px;margin:0 auto;display:flex;gap:12px;align-items:center;padding:12px 14px 12px 18px;border-radius:14px;background:${st.background || '#0B1220'};color:${st.color || '#fff'};font-weight:600;box-shadow:0 10px 30px rgba(0,0,0,.35)"><span style="flex:1">${esc(a.text)}${link}</span><button type="button" aria-label="Close notice" style="border:0;background:rgba(0,0,0,.12);color:inherit;width:36px;height:36px;border-radius:50%;font-size:20px;line-height:1;cursor:pointer">&times;</button></div><script>(()=>{const n=document.currentScript.previousElementSibling,t=new Intl.DateTimeFormat('en-CA',{timeZone:'${SITE.timeZone || 'America/Chicago'}'}).format(new Date());if((n.dataset.until&&n.dataset.until<t)||sessionStorage.getItem('note-closed')===n.textContent){n.remove();return}n.querySelector('button').onclick=()=>{sessionStorage.setItem('note-closed',n.textContent);n.remove()}})()</script>`;
}

// ---------- prices ----------
// "$30" but not "$300" or "$30.50"; a sentence period after it ("for $30.") still counts.
export const priceRe = v => new RegExp('\\$' + String(v).replace('.', '\\.') + '(?!\\d|\\.\\d)', 'g');
export function swapPrices(text, oldP, newP) {
  if (!oldP || !newP) return text;
  // Swap through placeholders first, so two prices can trade places safely.
  let out = text;
  PRICE_KEYS.forEach((k, i) => {
    if (String(oldP[k]) !== String(newP[k])) out = out.replace(priceRe(oldP[k]), `\u0000P${i}\u0000`);
  });
  PRICE_KEYS.forEach((k, i) => { out = out.split(`\u0000P${i}\u0000`).join('$' + newP[k]); });
  return out;
}

// ---------- checks ----------
export function validate(c) {
  const errs = [];
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (has('dates')) {
    if (!c.dates.items.length) errs.push('Dates: keep at least one date on the list. Remove it when the next one is posted.');
    c.dates.items.forEach((d, i) => {
      if (!day.test(d.day) || isNaN(Date.parse(d.day))) errs.push(`Dates: row ${i + 1} needs a real date.`);
      if (!KINDS[d.kind]) errs.push(`Dates: row ${i + 1} needs a type.`);
      if (!d.title.trim() || d.title.length > 60) errs.push(`Dates: row ${i + 1} needs a name of 60 characters or less.`);
      if (d.note.length > 140) errs.push(`Dates: row ${i + 1} note is over 140 characters.`);
    });
  }
  if (has('prices')) {
    const seen = new Set();
    PRICE_KEYS.forEach(k => {
      const v = String(c.prices[k]);
      if (!/^\d{1,4}(\.\d{2})?$/.test(v)) errs.push(`Prices: "${c.prices.labels[k]}" must be a plain number, like 30.`);
      if (seen.has(v)) errs.push('Prices: two prices can\'t be the same amount. Ask Proofstack if you need this.');
      seen.add(v);
    });
  }
  if (has('faq')) {
    if (!c.faq.items.length) errs.push('FAQ: keep at least one question.');
    c.faq.items.forEach((f, i) => {
      if (!f.q.trim() || f.q.length > 160) errs.push(`FAQ: question ${i + 1} needs text (160 characters or less).`);
      if (!f.a.trim() || f.a.length > 1500) errs.push(`FAQ: answer ${i + 1} needs text (1,500 characters or less).`);
    });
  }
  if (has('gallery')) c.gallery.items.forEach((p, i) => {
    if (!p.alt.trim()) errs.push(`Gallery: photo ${i + 1} needs a description for people who can't see it.`);
    if (p.caption.length > 140) errs.push(`Gallery: photo ${i + 1} caption is over 140 characters.`);
  });
  if (has('spot')) {
    const want = SITE.spot?.rounds || 3;
    if (c.spot.rounds.length !== want) errs.push(`Spot the Player: the game needs exactly ${want} rounds.`);
    c.spot.rounds.forEach((r, i) => {
      const n = `Spot the Player, round ${i + 1}`;
      if (!r.hits.length) errs.push(`${n}: click on the photo where the player is hiding.`);
      if (r.hits.length > 4) errs.push(`${n}: use 4 circles or fewer.`);
      r.hits.forEach(([x, y, rad]) => { if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1 && rad >= 0.01 && rad <= 0.15)) errs.push(`${n}: a circle is off the photo. Remove it and click again.`); });
      if (!r.answer.trim() || r.answer.length > 220) errs.push(`${n}: write where the player is (220 characters or less).`);
      if (!SPOT_LEVELS.includes(r.level)) errs.push(`${n}: pick ${SPOT_LEVELS.join(', ')}.`);
      if (!(r.px >= 0 && r.px <= 100)) errs.push(`${n}: the phone view setting is out of range.`);
      if (!(r.w > 0 && r.h > 0)) errs.push(`${n}: the photo size is missing. Upload it again.`);
    });
  }
  if (has('photos')) c.photos.items.forEach(p => {
    if (!p.alt.trim()) errs.push(`Site photos: "${p.label}" needs a description for people who can't see it.`);
    if (p.position && !(p.position in POSITIONS)) errs.push(`Site photos: "${p.label}" has an unknown position.`);
  });
  if (has('announcement')) {
    const a = c.announcement;
    if (a.on && !a.text.trim()) errs.push('Notice: write the message, or switch the notice off.');
    if (a.text.length > 160) errs.push('Notice: keep the message to 160 characters.');
    if (a.until && !day.test(a.until)) errs.push('Notice: the end date isn\'t a real date.');
    if (a.link && !/^(https:\/\/|tel:|mailto:|#|\/|[\w-]+\.html)/.test(a.link)) errs.push('Notice: the link must start with https://, or be a page on the site.');
  }
  return errs;
}

// ---------- the whole site ----------
// files: { 'index.html': '<html…', ... }. prev: the content the files were last built from (for price swaps).
export function renderSite(files, content, prev = content, today = todayLocal()) {
  const out = {};
  for (const [name, src] of Object.entries(files)) {
    // Works on Windows (CRLF) and GitHub (LF) copies alike: render on LF, then put the file's own line endings back.
    const crlf = src.includes('\r\n');
    let html = crlf ? src.replace(/\r\n/g, '\n') : src;
    if (has('dates') && name === SITE.dates.page) {
      html = region(html, 'dates', renderDates(content.dates), name);
      if (SITE.dates.extra) html = SITE.dates.extra(html, sortedDays(content.dates.items).filter(i => i.day >= today).map(i => ({ ...i, d: dayParts(i.day) })), h);
    }
    if (has('faq') && name === SITE.faq.page) {
      html = region(html, 'faq', renderFaqHtml(content.faq), name);
      if (FAQ_LD.test(html)) html = html.replace(FAQ_LD, (_, a, __, c) => a + renderFaqLd(content.faq) + c);
    }
    if (has('spot') && name === SITE.spot.page) {
      html = region(html, 'spot', renderSpotScript(content.spot), name, true);
      html = renderSpotImg(html, content.spot);
    }
    if (has('gallery') && name === SITE.gallery.page) html = region(html, 'gallery', renderGallery(content.gallery), name);
    if (has('photos')) html = renderPhotos(html, content.photos);
    if (has('announcement') && html.includes('<!-- edit:announcement -->')) html = region(html, 'announcement', renderAnnouncement(content.announcement, today), name);
    if (has('prices')) html = swapPrices(html, prev.prices, content.prices);
    out[name] = crlf ? html.replace(/\n/g, '\r\n') : html;
  }
  return out;
}

// When a price changes, the same swap is applied to the editable text (FAQ answers, date notes, notice),
// so the content files never disagree with the pages.
export function applyPriceSwapToContent(content, prev) {
  if (!has('prices')) return content;
  const sw = t => swapPrices(t, prev.prices, content.prices);
  const c = { ...content };
  if (has('dates')) c.dates = { ...content.dates, items: content.dates.items.map(d => ({ ...d, title: sw(d.title), note: sw(d.note) })) };
  if (has('faq')) c.faq = { ...content.faq, items: content.faq.items.map(f => ({ q: sw(f.q), a: sw(f.a) })) };
  if (has('announcement')) c.announcement = { ...content.announcement, text: sw(content.announcement.text) };
  return c;
}
