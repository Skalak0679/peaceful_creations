// Proofstack Site Editor: the editor page.
import * as core from './core.mjs';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const clone = o => JSON.parse(JSON.stringify(o));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const S = { live: null, draft: null, today: '', site: '', siteUrl: '/', publishes: 0, view: 'overview', saving: false, saveTimer: 0, pages: {}, history: null };
const SITE = core.SITE;
const FREE_PUBLISHES = SITE.freePublishes || 20; // Netlify free plan: about 300 credits a month, 15 per publish.
const PHOTO_RULE = SITE.photoRule || 'Only post photos you have the right to use, and that everyone shown has agreed to.';
// Menu: only the sections this site turned on (the Notice link edits the "announcement" section).
const viewKey = v => v === 'notice' ? 'announcement' : v;
$$('#nav a').forEach(a => { const v = a.dataset.view; if (!['overview', 'history'].includes(v) && !core.has(viewKey(v))) a.remove(); });
if (SITE.support) {
  const s = SITE.support, help = $('.help');
  help.innerHTML = `<strong>Need a bigger change?</strong><p>New sections, layout and anything not here: ${esc(s.name)}.</p>${s.tel ? `<a href="tel:${esc(s.tel)}">${esc(s.phone)}</a>` : ''}${s.email ? `<a href="mailto:${esc(s.email)}">${esc(s.email)}</a>` : ''}`;
}
const LABEL = { dates: 'Dates', prices: 'Prices', faq: 'FAQ', gallery: 'Gallery', photos: 'Site photos', spot: 'Spot the Player', announcement: 'Notice' };

// ---------- server ----------
async function api(path, opts = {}) {
  const r = await fetch('/api/editor/' + path, { credentials: 'same-origin', ...opts, headers: { 'Content-Type': 'application/json', 'X-Editor': '1', ...(opts.headers || {}) } });
  const isJson = (r.headers.get('content-type') || '').includes('json');
  const data = isJson ? await r.json() : await r.text();
  if (!r.ok) { const e = new Error((data && data.error) || 'Something went wrong.'); e.status = r.status; e.data = data; throw e; }
  return data;
}

// ---------- start ----------
async function start() {
  try {
    const st = await api('state');
    Object.assign(S, { live: st.live, draft: st.draft || clone(st.live), today: st.today, site: st.site, siteUrl: st.siteUrl, publishes: st.publishesThisMonth });
    $('#site-name').textContent = st.site;
    $('#site-link').href = st.siteUrl;
    document.title = `${st.site} · Proofstack Site Editor`;
    $('#login').hidden = true; $('#app').hidden = false;
    S.demo = !!st.demo;
    if (S.demo) { $('#signout').hidden = true; banner('Demo mode: try anything. Publish saves inside this editor only, so the demo site itself doesn\'t change.'); }
    else if (st.baseChanged) banner('Proofstack updated your site after you started these changes. Look them over before you publish.');
    go(location.hash.slice(1) || 'overview');
    refreshStatus(st.draftSaved ? 'draft' : null);
  } catch (e) {
    if (e.status === 401) { $('#app').hidden = true; $('#login').hidden = false; $('#pw').focus(); }
    else { document.body.innerHTML = `<p style="padding:30px">The editor couldn't load: ${esc(e.message)}</p>`; }
  }
}

$('#login-form').addEventListener('submit', async e => {
  e.preventDefault();
  const err = $('#login-err'), btn = e.target.querySelector('button');
  err.hidden = true; btn.disabled = true;
  try { await api('login', { method: 'POST', body: JSON.stringify({ password: $('#pw').value }) }); $('#pw').value = ''; await start(); }
  catch (x) { err.textContent = x.message; err.hidden = false; }
  btn.disabled = false;
});
$('#signout').addEventListener('click', async () => { await flushSave(); await api('logout', { method: 'POST' }).catch(() => {}); location.reload(); });

// ---------- saving ----------
const dirtyParts = () => core.CONTENT_FILES.filter(k => !same(S.draft[k], S.live[k]));
function refreshStatus(force) {
  const el = $('#status'), dirty = dirtyParts();
  el.className = 'status ' + (force || (S.saving ? 'saving' : dirty.length ? 'draft' : 'live'));
  $('.txt', el).textContent = S.saving ? 'Saving…' : force === 'error' ? 'Couldn\'t save. Check your connection.' : dirty.length ? `Saved as a draft · ${dirty.length} section${dirty.length > 1 ? 's' : ''} not published` : 'Everything is published';
  $('#publish-btn').disabled = !dirty.length;
  $('#discard').hidden = !dirty.length;
  $$('#nav a').forEach(a => { const k = a.dataset.view === 'notice' ? 'announcement' : a.dataset.view; let p = $('.pip', a); const d = dirty.includes(k); if (d && !p) { p = document.createElement('span'); p.className = 'pip'; p.title = 'Changed'; a.append(p); } if (!d && p) p.remove(); });
}
function changed() { clearTimeout(S.saveTimer); S.saveTimer = setTimeout(save, 700); refreshStatus('saving'); }
async function save() {
  clearTimeout(S.saveTimer); S.saveTimer = 0; S.saving = true; refreshStatus();
  try {
    if (dirtyParts().length) await api('draft', { method: 'PUT', body: JSON.stringify({ content: S.draft }) });
    else await api('draft', { method: 'DELETE' });
    S.saving = false; refreshStatus();
  } catch (e) { S.saving = false; if (e.status === 401) return start(); refreshStatus('error'); }
}
async function flushSave() { if (S.saveTimer) await save(); }
window.addEventListener('beforeunload', e => { if (S.saveTimer || S.saving) { e.preventDefault(); e.returnValue = ''; } });

// ---------- views ----------
const views = {};
function go(v) {
  if (!views[v] || (!['overview', 'history'].includes(v) && !core.has(viewKey(v)))) v = 'overview';
  S.view = v;
  if (location.hash.slice(1) !== v) history.replaceState(null, '', '#' + v);
  $$('#nav a').forEach(a => a.dataset.view === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  render();
  loadFor(v);
}
// History and the price counts load in the background the first time those views open.
async function loadFor(v) {
  if (v === 'history' && !S.history) { try { S.history = (await api('history')).items; } catch { S.history = []; } if (S.view === 'history') render(); }
  if (v === 'prices' && !S.pages['index.html']) { try { await loadPages(); } catch {} if (S.view === 'prices') render(); }
}
function render() { $('#view').innerHTML = views[S.view](); bind(); refreshStatus(); if (S.view === 'notice') updateNoteDemo(); }
window.addEventListener('hashchange', () => go(location.hash.slice(1)));

// Inputs carry data-path="faq.items.2.a"; typing writes straight into the draft.
function setPath(path, value) {
  const keys = path.split('.'); let o = S.draft;
  keys.slice(0, -1).forEach(k => { o = o[k]; });
  o[keys.at(-1)] = value;
}
function bind() {
  $$('#view [data-path]').forEach(el => {
    const ev = el.type === 'checkbox' || el.tagName === 'SELECT' || el.type === 'date' ? 'change' : 'input';
    el.addEventListener(ev, () => {
      setPath(el.dataset.path, el.type === 'checkbox' ? el.checked : el.dataset.num ? Number(el.value) : el.value);
      const c = el.parentElement.querySelector('.count');
      if (c) { const max = +el.maxLength || +c.dataset.max; c.textContent = `${el.value.length} / ${max}`; c.classList.toggle('over', el.value.length > max); }
      if (el.dataset.rerender) render();
      if (S.view === 'notice') updateNoteDemo();
      changed();
    });
  });
  $$('#view [data-act]').forEach(el => el.addEventListener('click', () => actions[el.dataset.act](el.dataset)));
  if (S.view === 'gallery') bindDrop();
  if (S.view === 'spot') bindSpot();
}
// Spot the Player: a click on the photo drops a circle there; the sliders resize circles.
function bindSpot() {
  $$('.spot-pic').forEach(pic => pic.addEventListener('click', e => {
    if (e.target.closest('.hit')) return;
    const r = S.draft.spot.rounds[+pic.dataset.round], img = $('img', pic), box = img.getBoundingClientRect();
    if (r.hits.length >= 4) { toast('Four circles is the most. Remove one first.'); return; }
    const x = (e.clientX - box.left) / box.width, y = (e.clientY - box.top) / box.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    r.hits.push([+x.toFixed(4), +y.toFixed(4), 0.035]);
    render(); changed();
  }));
  $$('[data-hit]').forEach(el => el.addEventListener('input', () => {
    const [i, k] = el.dataset.hit.split('.').map(Number);
    S.draft.spot.rounds[i].hits[k][2] = Number(el.value);
    const dot = $$(`.spot-pic[data-round="${i}"] .hit`)[k];
    if (dot) dot.style.width = Number(el.value) * 200 + '%';
    changed();
  }));
}
const count = (v, max) => `<div class="count${v.length > max ? ' over' : ''}" data-max="${max}">${v.length} / ${max}</div>`;
const fmtDay = d => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

views.overview = () => {
  const dirty = dirtyParts(), left = Math.max(0, FREE_PUBLISHES - S.publishes);
  const next = core.has('dates') && S.live.dates.items.filter(d => d.day >= S.today).sort((a, b) => a.day.localeCompare(b.day))[0];
  return `
  <h1>Welcome back</h1>
  <p class="lead">Change your dates, prices, questions, photos and notices here. Your changes save as a draft while you work. Nothing goes live until you press <b>Publish changes</b>.</p>
  <div class="grid2">
    ${core.has('dates') ? `<div class="card"><h2>Next date on your site</h2><p class="sub">${next ? esc(next.title) : 'No upcoming dates'}</p><div class="stat">${next ? fmtDay(next.day).replace(/, \d{4}$/, '') : '—'}</div>
      <p class="hint">${core.has('dates') ? S.live.dates.items.filter(d => d.day >= S.today).length : 0} upcoming date(s) posted. Past dates hide themselves.</p>
      <button class="btn btn-ghost btn-sm" data-act="nav" data-to="dates">Edit dates</button></div>` : ''}
    <div class="card"><h2>Publishes this month</h2><p class="sub">Your plan covers about ${FREE_PUBLISHES} a month, including Proofstack's updates.</p><div class="stat">${S.publishes}</div>
      <div class="meter${left < 5 ? ' hot' : ''}"><span style="width:${Math.min(100, S.publishes / FREE_PUBLISHES * 100)}%"></span></div>
      <p class="hint">Tip: make all your changes, then publish once.</p></div>
  </div>
  <div class="card"><h2>Waiting to publish</h2>
    ${dirty.length ? `<p class="sub">These sections have changes that aren't live yet:</p><div class="toolbar">${dirty.map(k => `<span class="badge new">${LABEL[k]}</span>`).join(' ')}</div><button class="btn btn-ghost btn-sm" data-act="preview">Preview</button>` : '<p class="sub" style="margin:0">Nothing. Everything you see in the editor is live on your site.</p>'}
  </div>`;
};

views.dates = () => {
  const items = S.draft.dates.items;
  const kinds = Object.keys(core.KINDS);
  return `
  <h1>Dates</h1>
  <p class="lead">These show in "Next dates" on your home page and in the booking form's date list. A date stays on the site through its own day, then hides itself.</p>
  <div class="toolbar">
    ${kinds.map(k => `<button class="btn btn-primary btn-sm" data-act="addDate" data-kind="${esc(k)}">+ Add ${esc(core.KINDS[k].title.toLowerCase())}</button>`).join('')}
    ${items.some(d => d.day < S.today) ? '<button class="btn btn-quiet btn-sm" data-act="clearPast">Remove past dates</button>' : ''}
  </div>
  <div class="card">
    ${items.map((d, i) => ({ d, i })).sort((a, b) => a.d.day.localeCompare(b.d.day)).map(({ d, i }) => `
      <div class="date-item${d.day < S.today ? ' past' : ''}">
        <div class="field"><label for="d${i}">Date ${d.day < S.today ? '<span class="badge past">Past · hidden</span>' : ''}</label><input id="d${i}" type="date" value="${esc(d.day)}" data-path="dates.items.${i}.day" data-rerender="1" required></div>
        <div class="field"><label for="k${i}">Type</label><select id="k${i}" data-path="dates.items.${i}.kind">${kinds.map(k => `<option${k === d.kind ? ' selected' : ''}>${esc(k)}</option>`).join('')}</select></div>
        <div class="field wide"><label for="t${i}">Name on the site</label><input id="t${i}" value="${esc(d.title)}" maxlength="60" data-path="dates.items.${i}.title"></div>
        <div class="date-tools"><button class="icon-btn" title="Remove this date" aria-label="Remove ${esc(d.title)} on ${esc(d.day)}" data-act="delDate" data-i="${i}">✕</button></div>
        <div class="field" style="grid-column:1/-1"><label for="n${i}">Short note</label><input id="n${i}" value="${esc(d.note)}" maxlength="140" data-path="dates.items.${i}.note">${count(d.note, 140)}</div>
      </div>`).join('') || '<p class="hint">No dates. Add one above.</p>'}
  </div>
  <div class="card"><div class="field"><label for="empty">Message when there are no upcoming dates</label><input id="empty" value="${esc(S.draft.dates.emptyText)}" maxlength="200" data-path="dates.emptyText"></div></div>`;
};

views.prices = () => {
  const p = S.draft.prices;
  const places = k => Object.values(S.pages).reduce((n, h) => n + (h.match(core.priceRe(S.live.prices[k])) || []).length, 0);
  return `
  <h1>Prices</h1>
  <p class="lead">Change a price once and it updates everywhere it appears: the price cards, the FAQ answers, the play pages and the information Google reads.</p>
  ${core.PRICE_KEYS.map(k => `
    <div class="card">
      <div class="field"><label for="p-${k}">${esc(p.labels[k])}</label>
        <div class="money"><span>$</span><input id="p-${k}" inputmode="decimal" value="${esc(p[k])}" data-path="prices.${k}"></div>
        <span class="hint">Live now: $${esc(S.live.prices[k])}${S.pages['index.html'] ? ` · appears in ${places(k)} places` : ''}</span>
      </div>
    </div>`).join('')}
  <p class="hint">Plain numbers only, like 30 or 32.50. Need a new kind of price or a sale? Ask Proofstack.</p>`;
};

views.faq = () => `
  <h1>FAQ</h1>
  <p class="lead">Questions and answers on your home page. Google reads these too, so plain, direct answers work best.</p>
  <div class="toolbar"><button class="btn btn-primary btn-sm" data-act="addQ">+ Add a question</button></div>
  ${S.draft.faq.items.map((f, i, all) => `
    <div class="qa">
      <div class="qa-head"><span class="qa-num">Question ${i + 1}</span>
        <span class="date-tools"><button class="icon-btn" aria-label="Move up" data-act="moveQ" data-i="${i}" data-d="-1"${i === 0 ? ' disabled' : ''}>↑</button><button class="icon-btn" aria-label="Move down" data-act="moveQ" data-i="${i}" data-d="1"${i === all.length - 1 ? ' disabled' : ''}>↓</button><button class="icon-btn" aria-label="Remove question ${i + 1}" data-act="delQ" data-i="${i}">✕</button></span></div>
      <div class="field"><label for="q${i}">Question</label><input id="q${i}" value="${esc(f.q)}" maxlength="160" data-path="faq.items.${i}.q"></div>
      <div class="field"><label for="a${i}">Answer</label><textarea id="a${i}" maxlength="1500" data-path="faq.items.${i}.a">${esc(f.a)}</textarea>${count(f.a, 1500)}</div>
    </div>`).join('')}`;

// A photo added in the editor isn't on the site until it's published, so show it from the draft store.
const isPending = src => src.startsWith(core.UPLOADS) && (S.demo || !JSON.stringify(S.live).includes(src));
const imgSrc = src => isPending(src) ? '/api/editor/upload/' + src.split('/').pop() : '/' + src;

views.photos = () => `
  <h1>Site photos</h1>
  <p class="lead">The main photos around your site. Replace one and it changes everywhere it appears. The logo and the video at the top of the home page are set up by Proofstack.</p>
  <div class="photos">
  ${S.draft.photos.items.map((p, i) => {
    const live = S.live.photos.items.find(x => x.id === p.id), changedP = live && live.src !== p.src;
    return `
    <div class="photo">
      <img src="${esc(imgSrc(p.src))}" alt="" style="object-position:${esc(p.position || '50% 50%')}">
      <div class="body">
        <div><b>${esc(p.label)}</b> ${changedP ? '<span class="badge new">New photo</span>' : ''}<div class="hint">${esc(p.where)}</div></div>
        <div class="field"><label for="pa${i}">Describe the photo</label><input id="pa${i}" value="${esc(p.alt)}" maxlength="200" data-path="photos.items.${i}.alt"></div>
        <div class="field"><label for="pp${i}">When the photo is cropped</label><select id="pp${i}" data-path="photos.items.${i}.position" data-rerender="1">${Object.entries(core.POSITIONS).map(([v, l]) => `<option value="${v}"${v === p.position ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="tools"><button class="btn btn-ghost btn-sm" data-act="replacePhoto" data-i="${i}">Replace photo</button>${changedP ? `<button class="btn btn-quiet btn-sm" data-act="undoPhoto" data-i="${i}">Put back the old one</button>` : ''}</div>
      </div>
    </div>`;
  }).join('')}
  </div>
  <p class="hint" style="margin-top:16px">${esc(PHOTO_RULE)}</p>`;

views.spot = () => `
  <h1>Spot the Player</h1>
  <p class="lead">Three rounds, easy to hard. To change a round, replace the photo, then <b>click on the photo where the player is hiding</b>. Add a second circle if part of them shows somewhere else, like a barrel sticking out.</p>
  ${S.draft.spot.rounds.map((r, i) => `
    <div class="card spot-round">
      <div class="qa-head"><h2>Round ${i + 1}</h2>
        <span class="date-tools"><button class="btn btn-ghost btn-sm" data-act="replaceSpot" data-i="${i}">Replace photo</button>${r.hits.length ? `<button class="btn btn-quiet btn-sm" data-act="clearHits" data-i="${i}">Clear circles</button>` : ''}</span></div>
      <div class="spot-pic" data-round="${i}" title="Click where the player is hiding">
        <img src="${esc(imgSrc(r.src))}" alt="Round ${i + 1} photo">
        ${r.hits.map(([x, y, rad], k) => `<span class="hit" style="left:${x * 100}%;top:${y * 100}%;width:${rad * 200}%;aspect-ratio:1"><b>${k + 1}</b></span>`).join('')}
        <span class="phone-band" style="left:${phoneBand(r).left}%;width:${phoneBand(r).width}%"></span>
      </div>
      ${r.hits.length ? '' : '<p class="err" style="margin:10px 0 0">Click on the photo where the player is hiding.</p>'}
      <div class="hit-list">
        ${r.hits.map((h, k) => `<div class="hit-row"><b>Circle ${k + 1}</b>
          <label class="hint" for="hs${i}-${k}">Size</label><input id="hs${i}-${k}" type="range" min="0.015" max="0.08" step="0.005" value="${h[2]}" data-hit="${i}.${k}">
          <button class="icon-btn" aria-label="Remove circle ${k + 1}" data-act="delHit" data-i="${i}" data-k="${k}">✕</button></div>`).join('')}
      </div>
      <div class="grid2" style="margin-top:12px">
        <div class="field"><label for="sl${i}">Level</label><select id="sl${i}" data-path="spot.rounds.${i}.level">${core.SPOT_LEVELS.map(l => `<option${l === r.level ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="field"><label for="sp${i}">On phones, keep this part in view <span class="hint">(shaded band)</span></label><input id="sp${i}" type="range" min="0" max="100" step="1" value="${r.px}" data-path="spot.rounds.${i}.px" data-num="1" data-rerender="1"></div>
      </div>
      <div class="field" style="margin-top:12px"><label for="sa${i}">"Show me where" says</label><textarea id="sa${i}" maxlength="220" style="min-height:70px" data-path="spot.rounds.${i}.answer">${esc(r.answer)}</textarea>${count(r.answer, 220)}</div>
    </div>`).join('')}
  <p class="hint">Use the Preview button to play the rounds before you publish.</p>`;
// On a phone the board is roughly 4:5, so only a slice of a wide photo shows. px slides that slice.
function phoneBand(r) {
  const vis = Math.min(1, (4 / 5) / (r.w / r.h));
  return { width: vis * 100, left: (1 - vis) * r.px };
}

views.gallery = () => `
  <h1>Gallery</h1>
  <p class="lead">Photos on your gallery page. They're shrunk to web size automatically, so phone photos are fine.</p>
  <label class="drop" id="drop"><input type="file" id="file" accept="image/jpeg,image/png,image/webp" multiple hidden>
    <strong>Add photos</strong><br>Drop them here or click to choose. JPG or PNG.</label>
  <p class="hint" style="margin:10px 0 18px">${esc(PHOTO_RULE)}</p>
  <div class="photos">
  ${S.draft.gallery.items.map((p, i, all) => `
    <div class="photo">
      <img src="${esc(imgSrc(p.src))}" alt="">
      <div class="body">
        <div class="field"><label for="c${i}">Caption</label><input id="c${i}" value="${esc(p.caption)}" maxlength="140" data-path="gallery.items.${i}.caption"></div>
        <div class="field"><label for="al${i}">Describe the photo <span class="hint">(for screen readers and Google)</span></label><input id="al${i}" value="${esc(p.alt)}" maxlength="200" data-path="gallery.items.${i}.alt" placeholder="Who or what is in it"></div>
        <div class="tools"><span class="date-tools"><button class="icon-btn" aria-label="Move earlier" data-act="moveP" data-i="${i}" data-d="-1"${i === 0 ? ' disabled' : ''}>←</button><button class="icon-btn" aria-label="Move later" data-act="moveP" data-i="${i}" data-d="1"${i === all.length - 1 ? ' disabled' : ''}>→</button></span>
          <span><button class="btn btn-ghost btn-sm" data-act="replaceP" data-i="${i}">Replace</button><button class="btn btn-danger btn-sm" data-act="delP" data-i="${i}">Remove</button></span></div>
      </div>
    </div>`).join('')}
  </div>
  ${SITE.gallery?.videosNote ? `<p class="hint" style="margin-top:16px">${esc(SITE.gallery.videosNote)}</p>` : ''}`;

views.notice = () => {
  const a = S.draft.announcement;
  return `
  <h1>Notice</h1>
  <p class="lead">A short message that pops up at the bottom of every page, like a weather closing or a new date. Visitors can close it.</p>
  <div class="card">
    <label class="switch"><input type="checkbox" ${a.on ? 'checked' : ''} data-path="announcement.on"> Show the notice on the site</label>
  </div>
  <div class="card" style="display:grid;gap:14px">
    <div class="field"><label for="nt">Message</label><input id="nt" value="${esc(a.text)}" maxlength="160" data-path="announcement.text" placeholder="Field closed Saturday for weather. See you next week!">${count(a.text, 160)}</div>
    <div class="grid2">
      <div class="field"><label for="nlt">Button text <span class="hint">(optional)</span></label><input id="nlt" value="${esc(a.linkText)}" maxlength="30" data-path="announcement.linkText" placeholder="Book now"></div>
      <div class="field"><label for="nl">Button goes to <span class="hint">(optional)</span></label><input id="nl" value="${esc(a.link)}" maxlength="300" data-path="announcement.link" placeholder="index.html#signup"></div>
    </div>
    <div class="field" style="max-width:240px"><label for="nu">Stop showing after <span class="hint">(optional)</span></label><input id="nu" type="date" value="${esc(a.until)}" data-path="announcement.until"></div>
    <div><span class="lbl">How it looks</span><div class="note-demo" id="note-demo"></div></div>
  </div>`;
};
function updateNoteDemo() {
  const a = S.draft.announcement, el = $('#note-demo'); if (!el) return;
  el.innerHTML = `<span>${esc(a.text || 'Your message here')}${a.linkText ? ` <u><b>${esc(a.linkText)}</b></u>` : ''}</span><span aria-hidden="true">×</span>`;
  el.style.opacity = a.on ? 1 : .45;
}

views.history = () => `
  <h1>History</h1>
  <p class="lead">Every publish is saved. To go back, load an older version as a draft, check it, then publish it.</p>
  <div class="card" id="hist">${S.history ? (S.history.length ? S.history.map(h => `
    <div class="hist"><div><b>${esc(h.message.replace(/^Site editor: /, '').replace(/^\w/, c => c.toUpperCase()))}</b><small>${new Date(h.date).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })} · ${esc(h.by)}</small></div>
    <button class="btn btn-ghost btn-sm" data-act="restore" data-sha="${esc(h.sha)}">Load this version</button></div>`).join('') : '<p class="hint" style="margin:0">No publishes yet.</p>') : '<p class="hint" style="margin:0">Loading…</p>'}</div>`;

// ---------- actions ----------
const actions = {
  nav: d => go(d.to),
  preview: () => openPreview(),
  addDate: d => {
    const last = [...S.draft.dates.items].sort((a, b) => b.day.localeCompare(a.day))[0];
    const base = last && last.day > S.today ? last.day : S.today;
    const dt = new Date(base + 'T12:00:00'); dt.setDate(dt.getDate() + 7);
    const day = dt.toISOString().slice(0, 10);
    S.draft.dates.items.push({ day, kind: d.kind, title: core.KINDS[d.kind].title, note: core.KINDS[d.kind].note });
    render(); changed();
    toast('Date added. Check the date before you publish.');
  },
  delDate: d => { S.draft.dates.items.splice(+d.i, 1); render(); changed(); },
  clearPast: () => { S.draft.dates.items = S.draft.dates.items.filter(x => x.day >= S.today); render(); changed(); },
  addQ: () => { S.draft.faq.items.push({ q: '', a: '' }); render(); changed(); $(`#q${S.draft.faq.items.length - 1}`).focus(); },
  delQ: d => { if (confirm('Remove this question?')) { S.draft.faq.items.splice(+d.i, 1); render(); changed(); } },
  moveQ: d => { move(S.draft.faq.items, +d.i, +d.d); render(); changed(); },
  moveP: d => { move(S.draft.gallery.items, +d.i, +d.d); render(); changed(); },
  delP: d => { if (confirm('Remove this photo from the gallery?')) { S.draft.gallery.items.splice(+d.i, 1); render(); changed(); } },
  replaceP: async d => {
    const up = await pickPhoto(); if (!up) return;
    Object.assign(S.draft.gallery.items[+d.i], { src: up.src, width: up.width, height: up.height });
    render(); changed(); toast('Photo replaced. Update the caption and description if they no longer fit.', 5000);
  },
  replacePhoto: async d => {
    const up = await pickPhoto(); if (!up) return;
    Object.assign(S.draft.photos.items[+d.i], { src: up.src, width: up.width, height: up.height });
    render(); changed(); toast('Photo replaced. Check the description still fits.', 5000);
  },
  undoPhoto: d => {
    const p = S.draft.photos.items[+d.i], live = S.live.photos.items.find(x => x.id === p.id);
    Object.assign(p, clone(live)); render(); changed();
  },
  replaceSpot: async d => {
    const up = await pickPhoto(); if (!up) return;
    Object.assign(S.draft.spot.rounds[+d.i], { src: up.src, small: '', w: up.width, h: up.height, hits: [] });
    render(); changed(); toast('Now click on the photo where the player is hiding.', 6000);
  },
  clearHits: d => { S.draft.spot.rounds[+d.i].hits = []; render(); changed(); },
  delHit: d => { S.draft.spot.rounds[+d.i].hits.splice(+d.k, 1); render(); changed(); },
  restore: async d => {
    if (dirtyParts().length && !confirm('This replaces the changes you haven\'t published. Continue?')) return;
    await api('restore', { method: 'POST', body: JSON.stringify({ sha: d.sha }) });
    const st = await api('state'); S.draft = st.draft; go('overview');
    toast('Older version loaded as a draft. Preview it, then publish to put it back.');
  }
};
function move(arr, i, d) { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; }

// ---------- photos ----------
function bindDrop() {
  const drop = $('#drop'), file = $('#file');
  file.addEventListener('change', () => addPhotos([...file.files]));
  ['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => addPhotos([...e.dataTransfer.files].filter(f => f.type.startsWith('image/'))));
}
async function shrink(file) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { throw new Error(`"${file.name}" can't be opened here. Save it as a JPG and try again.`); }
  const s = Math.min(1, 1600 / bmp.width);
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  let blob = await new Promise(r => c.toBlob(r, 'image/webp', 0.82));
  if (!blob || blob.type !== 'image/webp') blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
  const data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); });
  return { data, width: c.width, height: c.height };
}
async function uploadFile(f) {
  toast(`Adding ${f.name}…`, 20000);
  const img = await shrink(f);
  const r = await api('upload', { method: 'POST', body: JSON.stringify({ name: f.name, data: img.data }) });
  return { src: r.src, width: img.width, height: img.height };
}
// Opens the file chooser for one photo; resolves with the uploaded photo, or null if cancelled or failed.
function pickPhoto() {
  return new Promise(resolve => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/jpeg,image/png,image/webp' });
    input.addEventListener('change', async () => {
      const f = input.files[0]; if (!f) return resolve(null);
      try { resolve(await uploadFile(f)); } catch (e) { toast(e.message, 6000); resolve(null); }
    });
    input.click();
  });
}
async function addPhotos(files) {
  let added = 0;
  for (const f of files) {
    try {
      const up = await uploadFile(f);
      S.draft.gallery.items.unshift({ src: up.src, width: up.width, height: up.height, alt: '', caption: '' });
      added++; render(); changed();
    } catch (e) { toast(e.message, 6000); }
  }
  if (added) toast(`${added > 1 ? added + ' photos' : 'Photo'} added. Add a caption and a short description.`, 4500);
}

// ---------- preview ----------
async function loadPages() {
  for (const p of core.PAGES) if (!S.pages[p]) S.pages[p] = await api('page?f=' + p);
}
async function openPreview(page) {
  await flushSave();
  const dlg = $('#preview'), sel = $('#preview-page');
  if (page) sel.value = page;
  if (!dlg.open) dlg.showModal();
  const frame = $('#preview-frame');
  frame.srcdoc = '<p style="font:16px system-ui;color:#ccc;padding:30px">Building the preview…</p>';
  try {
    await loadPages();
    const f = sel.value;
    const content = core.applyPriceSwapToContent(S.draft, S.live);
    let html = core.renderSite({ [f]: S.pages[f] }, content, S.live, S.today)[f];
    html = html.replace(/assets\/uploads\/([a-z0-9-]+\.(?:webp|jpg))/g, (m, n) => isPending(m) ? `/api/editor/upload/${n}` : m);
    html = html.replace(/<head>/i, `<head><base href="${location.origin}/">`);
    frame.srcdoc = html;
  } catch (e) { frame.srcdoc = `<p style="font:16px system-ui;color:#fff;padding:30px">Preview failed: ${esc(e.message)}</p>`; }
}
$('#preview-btn').addEventListener('click', () => openPreview(S.view === 'gallery' ? 'gallery.html' : 'index.html'));
$('#preview-page').addEventListener('change', () => openPreview());
$('#preview-close').addEventListener('click', () => $('#preview').close());

// ---------- publish ----------
$('#publish-btn').addEventListener('click', async () => {
  await flushSave();
  const problems = core.validate(S.draft);
  const dlg = $('#confirm'), err = $('#confirm-err');
  err.hidden = true;
  $('#confirm-list').innerHTML = dirtyParts().map(k => `<li>${LABEL[k]}</li>`).join('');
  $('#confirm-meter').textContent = `This is publish ${S.publishes + 1} of about ${FREE_PUBLISHES} this month. Your site updates in about a minute.`;
  if (problems.length) { err.innerHTML = `Fix these first:<ul>${problems.map(p => `<li>${esc(p)}</li>`).join('')}</ul>`; err.hidden = false; }
  $('#confirm-go').disabled = !!problems.length;
  $('#confirm-go').textContent = 'Publish';
  $('#confirm-go').dataset.force = '';
  dlg.showModal();
});
$('#confirm-cancel').addEventListener('click', () => $('#confirm').close());
$('#confirm-go').addEventListener('click', async e => {
  const btn = e.currentTarget, err = $('#confirm-err');
  btn.disabled = true; btn.textContent = 'Publishing…'; err.hidden = true;
  try {
    await api('publish', { method: 'POST', body: JSON.stringify({ force: !!btn.dataset.force }) });
    const st = await api('state');
    Object.assign(S, { live: st.live, draft: st.draft || clone(st.live), publishes: st.publishesThisMonth, pages: {}, history: null });
    $('#confirm').close(); if (!S.demo) banner(''); render();
    toast(S.demo ? 'Published (demo): saved in the editor. Check History to see it.' : 'Published. Your site will show the changes in about a minute.', 6000);
  } catch (x) {
    err.hidden = false;
    if (x.status === 409) { err.textContent = x.message; btn.dataset.force = '1'; btn.textContent = 'Publish anyway'; btn.disabled = false; return; }
    err.innerHTML = esc(x.message) + (x.data?.problems ? `<ul>${x.data.problems.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : '');
    btn.textContent = 'Try again'; btn.disabled = false;
  }
});
$('#discard').addEventListener('click', async () => {
  if (!confirm('Throw away all changes you haven\'t published?')) return;
  S.draft = clone(S.live); await api('draft', { method: 'DELETE' }); render(); toast('Changes discarded.');
});

// ---------- bits ----------
function banner(t) { const b = $('#banner'); b.textContent = t; b.hidden = !t; }
let toastT;
function toast(t, ms = 3000) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, ms); }

$$('#nav a').forEach(a => a.addEventListener('click', e => { e.preventDefault(); go(a.dataset.view); }));

start();
