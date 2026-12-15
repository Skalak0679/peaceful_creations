/*!
 * Peaceful Creation Patterns Helper, Proofstack AI Engage (offline edition) v1.0.0
 * A self-contained question helper. No AI service, no tracking, no cookies,
 * no outside requests. It answers only from pc-engage-kb.js.
 * Built by Proofstack AI Consulting.
 */
(function (root) {
  'use strict';

  /* ------------------------------------------------------------------ */
  /*  1. MATCHING ENGINE (works in the browser and in Node for testing) */
  /* ------------------------------------------------------------------ */

  var STOPWORDS = toSet(('a an the is are am was were be been being do does did doing i im ive me my we our us you your ' +
    'it its this that these those to of for and or but in on at by with from as so if then than there here ' +
    'can could would should will shall may might must have has had get got just about any some all also ' +
    'what how which please thanks thank tell know want like need into out up down over ok okay hi hey ' +
    'there their they them he she his her him one much many more most very really yes no not dont isnt ' +
    'go going come coming let lets say said use using make').split(' '));
  // "need", "out", "much" etc. are removed here; phrases below turn the useful ones into keywords first.

  var WEAK = toSet(['where', 'when', 'why', 'who', 'sell', 'offer', 'available', 'peaceful', 'creation', 'pattern', 'quilt', 'site', 'website', 'shop', 'life', 'hope', 'glass', 'stained']);

  // Phrase rewrites run on lower-cased text before splitting into words.
  var PHRASES = [
    [/\bhow much\b/g, ' price '],
    [/\bhow long\b/g, ' duration '],
    [/\bsewing circle\b/g, ' church '],
    [/\bprayer quilts?\b/g, ' prayer quilt '],
    [/\bfirst[\s-]?time\b/g, ' beginner '],
    [/\bhalf[\s-]?square triangles?\b/g, ' hst '],
    [/\bsquare ruler\b/g, ' ruler '],
    [/\bwalking foot\b/g, ' walkingfoot '],
    [/\bsample pages?\b/g, ' sample '],
    [/\$\s?\d+(?:\.\d+)?/g, ' price ']
  ];

  // Word -> shared meaning. Both questions and the knowledge base go through this.
  var SYNONYMS = {
    cost: 'price', costs: 'price', fee: 'price', fees: 'price', charge: 'price', charges: 'price', pricing: 'price',
    prices: 'price', rate: 'price', rates: 'price', dollar: 'price', dollars: 'price', expensive: 'price', cheap: 'price',
    guns: 'gun', marker: 'gun', markers: 'gun', rifle: 'gun',
    ages: 'age', minimum: 'min',
    kids: 'kid', child: 'kid', children: 'kid', son: 'kid', daughter: 'kid', sons: 'kid', daughters: 'kid',
    teen: 'kid', teens: 'kid', teenager: 'kid', teenagers: 'kid', minor: 'kid', minors: 'kid', young: 'kid', youth: 'kid',
    hurts: 'hurt', pain: 'hurt', painful: 'hurt', sting: 'hurt', stings: 'hurt', bruise: 'hurt', bruises: 'hurt', welts: 'hurt', ouch: 'hurt',
    shoes: 'shoe', boots: 'shoe', boot: 'shoe', sneakers: 'shoe', sneaker: 'shoe', footwear: 'shoe', cleats: 'shoe',
    photos: 'photo', pictures: 'photo', picture: 'photo', pics: 'photo', photography: 'photo', photographer: 'photo', camera: 'photo',
    parties: 'party', birthday: 'party', birthdays: 'party', bday: 'party', celebration: 'party', bachelor: 'party',
    company: 'corporate', coworkers: 'corporate', office: 'corporate', business: 'corporate', employees: 'corporate', teambuilding: 'corporate',
    booking: 'book', reserve: 'book', reservation: 'book', reservations: 'book', register: 'book', registration: 'book',
    dates: 'date', schedule: 'date', calendar: 'date', upcoming: 'date',
    clinics: 'clinic', lesson: 'clinic', lessons: 'clinic', class: 'clinic', classes: 'clinic', training: 'clinic', teach: 'clinic',
    socialclub: 'club', membership: 'club', member: 'club', members: 'club', clubs: 'club',
    camouflage: 'camo',
    clothes: 'wear', clothing: 'wear', dress: 'wear', outfit: 'wear', wearing: 'wear',
    paintballs: 'paint', balls: 'paint', ammo: 'paint',
    located: 'location', address: 'location', directions: 'location', map: 'location', gps: 'location',
    bathroom: 'restroom', bathrooms: 'restroom', restrooms: 'restroom', toilet: 'restroom', toilets: 'restroom', porta: 'restroom',
    raining: 'rain', rainy: 'rain', storm: 'rain', storms: 'rain',
    refunds: 'refund', deposits: 'deposit', payment: 'pay', paying: 'pay',
    discounts: 'discount', coupon: 'discount', coupons: 'discount', promo: 'discount', deal: 'discount', deals: 'discount',
    beginners: 'beginner', newbie: 'beginner', rookie: 'beginner', novice: 'beginner',
    robot: 'bot', chatbot: 'bot', automated: 'bot', artificial: 'bot', ai: 'bot',
    phone: 'contact', email: 'contact', reach: 'contact',
    snacks: 'food', snack: 'food', drinks: 'food', drink: 'food', lunch: 'food', eat: 'food', pizza: 'food', cake: 'food', concessions: 'food',
    people: 'person', persons: 'person', players: 'person', player: 'person', guys: 'person',
    acres: 'acre', woods: 'wood', trees: 'tree',
    rules: 'rule', games: 'game',
    purchase: 'buy', purchases: 'buy', buying: 'buy', order: 'buy', orders: 'buy', checkout: 'buy', shop: 'buy', pay: 'buy',
    printing: 'print', printer: 'print', printed: 'print', prints: 'print',
    share: 'resell', sharing: 'resell', redistribute: 'resell', copyright: 'resell', copies: 'resell', copying: 'resell',
    tools: 'supply', supplies: 'supply', equipment: 'supply', materials: 'supply', notions: 'supply',
    fabrics: 'fabric', yardage: 'fabric', yards: 'fabric', yard: 'fabric',
    sizes: 'size', dimensions: 'size', dimension: 'size', finished: 'size',
    verse: 'scripture', verses: 'scripture', bible: 'scripture', biblical: 'scripture', kjv: 'scripture',
    churches: 'church', ministry: 'church', congregation: 'church',
    difficulty: 'skill', difficult: 'skill', hard: 'skill', easy: 'skill', level: 'skill', experience: 'skill', intermediate: 'skill',
    quilts: 'quilt', quilting: 'quilt', quilter: 'quilt', quilters: 'quilt',
    download: 'download', downloads: 'download', downloadable: 'download', instant: 'download', delivery: 'download', deliver: 'download', pdf: 'download', pdfs: 'download',
    illustration: 'photo', illustrations: 'photo', rendering: 'photo', mockup: 'photo', real: 'photo',
    newsletter: 'notify', subscribe: 'notify', waitlist: 'notify', list: 'notify', updates: 'notify',
    safe: 'safety', dangerous: 'safety', danger: 'safety', injury: 'safety', injuries: 'safety'
  };

  function toSet(list) { var s = {}; for (var i = 0; i < list.length; i++) s[list[i]] = true; return s; }

  function stem(w) {
    if (SYNONYMS[w]) return SYNONYMS[w];
    var s = w;
    if (s.length > 4 && /ies$/.test(s)) s = s.slice(0, -3) + 'y';
    else if (s.length > 3 && /s$/.test(s) && !/ss$/.test(s) && !/us$/.test(s)) s = s.slice(0, -1);
    return SYNONYMS[s] || s;
  }

  function tokenize(text) {
    var t = ' ' + String(text || '').toLowerCase().replace(/[‘’]/g, "'") + ' ';
    t = t.replace(/'s\b/g, '').replace(/'/g, '');
    for (var i = 0; i < PHRASES.length; i++) t = t.replace(PHRASES[i][0], PHRASES[i][1]);
    var raw = t.replace(/[^a-z0-9]+/g, ' ').split(' ');
    var out = [];
    for (var j = 0; j < raw.length; j++) {
      var w = raw[j];
      if (!w || STOPWORDS[w]) continue;
      if (/^\d+$/.test(w) && w !== '12' && w !== '15' && w !== '30') continue;
      out.push(stem(w));
    }
    return out;
  }

  function unique(arr) { var s = {}, o = []; for (var i = 0; i < arr.length; i++) if (!s[arr[i]]) { s[arr[i]] = 1; o.push(arr[i]); } return o; }

  function editDistance(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i]; var best = i;
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (cur[j] < best) best = cur[j];
      }
      if (best > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  }

  var GREETING = /^(hi|hello|hey|howdy|yo|hiya|good (morning|afternoon|evening))[!. ]*$/i;
  var THANKS = /^(thanks|thank you|thx|ty|thanks a lot|thank you so much|awesome|great|cool|perfect|ok thanks|okay thanks)[!. ]*$/i;
  var BYE = /^(bye|goodbye|see ya|see you|later)[!. ]*$/i;

  function createEngine(kb, opts) {
    opts = opts || {};
    var entries = kb.entries || [];
    var byId = {};
    var docs = [];
    var df = {};
    var N = entries.length;

    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      byId[e.id] = e;
      var weights = {};
      var add = function (tokens, w) { for (var k = 0; k < tokens.length; k++) if (!weights[tokens[k]] || weights[tokens[k]] < w) weights[tokens[k]] = w; };
      add(tokenize(e.title), 1);
      var qTokens = [];
      for (var q = 0; q < (e.questions || []).length; q++) { var qt = tokenize(e.questions[q]); qTokens.push(unique(qt)); add(qt, 1); }
      for (var kw = 0; kw < (e.keywords || []).length; kw++) add(tokenize(e.keywords[kw]), 1.6);
      docs.push({ entry: e, weights: weights, questionSets: qTokens });
      for (var tok in weights) df[tok] = (df[tok] || 0) + 1;
    }
    var vocab = Object.keys(df);
    function idf(t) { return df[t] ? Math.log(1 + N / df[t]) : Math.log(1 + N) * 0.6; }

    var fuzzy = {};
    // Fixes small typos ("pricse" -> "price"). Only for longer words, same first letter,
    // and a corrected word counts for less than a word typed correctly.
    function correct(tok) {
      if (df[tok] || tok.length < 5) return tok;
      var max = tok.length >= 8 ? 2 : 1, best = null, bestD = max + 1;
      for (var v = 0; v < vocab.length; v++) {
        if (vocab[v].charAt(0) !== tok.charAt(0) || Math.abs(vocab[v].length - tok.length) > max) continue;
        var d = editDistance(tok, vocab[v], max);
        if (d < bestD) { bestD = d; best = vocab[v]; }
      }
      if (best) fuzzy[best] = true;
      return best || tok;
    }

    function score(text) {
      fuzzy = {};
      var tokens = unique(tokenize(text).map(correct));
      var tw = function (t) { return (WEAK[t] ? 0.35 : 1) * (fuzzy[t] ? 0.6 : 1); };
      if (!tokens.length) return { tokens: tokens, ranked: [] };
      var qTotal = 0;
      for (var t = 0; t < tokens.length; t++) qTotal += idf(tokens[t]) * (WEAK[tokens[t]] ? 0.35 : 1);
      var ranked = [];
      for (var d = 0; d < docs.length; d++) {
        var doc = docs[d], raw = 0, covered = 0, exact = false;
        for (var k = 0; k < tokens.length; k++) {
          var tk = tokens[k], ew = doc.weights[tk];
          if (!ew) continue;
          var qw = tw(tk);
          if (!fuzzy[tk]) exact = true;
          raw += idf(tk) * ew * qw;
          covered += idf(tk) * qw;
        }
        if (!raw) continue;
        var bestJ = 0;
        for (var s = 0; s < doc.questionSets.length; s++) {
          var qs = doc.questionSets[s]; if (!qs.length) continue;
          var inter = 0; for (var x = 0; x < tokens.length; x++) if (qs.indexOf(tokens[x]) !== -1) inter++;
          var j = inter / (tokens.length + qs.length - inter);
          if (j > bestJ) bestJ = j;
        }
        var coverage = covered / qTotal;
        ranked.push({ id: doc.entry.id, entry: doc.entry, score: raw * (0.5 + coverage) + 3 * bestJ, coverage: coverage, jaccard: bestJ, exact: exact });
      }
      ranked.sort(function (a, b) { return b.score - a.score; });
      return { tokens: tokens, ranked: ranked };
    }

    var ANSWER_MIN = opts.answerMin || 2.2;
    var ANSWER_COVERAGE = opts.answerCoverage || 0.45;
    var CLARIFY_MIN = opts.clarifyMin || 1.2;

    function ask(text) {
      var clean = String(text || '').trim();
      if (!clean) return { type: 'empty' };
      if (GREETING.test(clean)) return { type: 'greeting' };
      if (THANKS.test(clean)) return { type: 'thanks' };
      if (BYE.test(clean)) return { type: 'bye' };
      var r = score(clean);
      var top = r.ranked[0];
      if (top && top.score >= ANSWER_MIN && top.coverage >= ANSWER_COVERAGE) {
        return { type: 'answer', entry: top.entry, score: top.score, coverage: top.coverage, alternatives: r.ranked.slice(1, 4) };
      }
      if (top && top.score >= CLARIFY_MIN && top.coverage >= 0.3 && top.exact) {
        return { type: 'clarify', options: r.ranked.slice(0, 3).map(function (x) { return x.entry; }), score: top.score };
      }
      return { type: 'fallback', score: top ? top.score : 0 };
    }

    /* ---- schedule placeholders ---- */
    function parseISO(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
    function fmt(d) {
      var days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return days[d.getDay()] + ', ' + months[d.getMonth()] + ' ' + d.getDate();
    }
    function upcoming(type, today) {
      var t = today ? new Date(today.getFullYear(), today.getMonth(), today.getDate()) : new Date(0);
      var list = (kb.schedule || []).filter(function (s) {
        return (!type || s.type.toLowerCase() === type.toLowerCase()) && parseISO(s.date) >= t;
      });
      list.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
      return list;
    }
    function render(answer, today) {
      var settings = kb.settings || {};
      var max = settings.maxDatesShown || 6;
      var phone = (kb.contact && kb.contact.phoneDisplay) || '';
      var none = 'No upcoming dates are posted right now. Call or text ' + phone + ' to ask about the next one.';
      return String(answer).replace(/\{\{schedule:([^}]+)\}\}/g, function (_, key) {
        if (key === 'next') {
          var n = upcoming(null, today)[0];
          return n ? 'The next posted date is **' + fmt(parseISO(n.date)) + '**: ' + n.type + ' at ' + n.time + '.' : none;
        }
        var list = upcoming(key === 'all' ? null : key, today).slice(0, max);
        if (!list.length) return none;
        return list.map(function (s) {
          return '- **' + fmt(parseISO(s.date)) + ':** ' + (key === 'all' ? s.type + ', ' : '') + s.time;
        }).join('\n');
      });
    }

    return { ask: ask, score: score, tokenize: tokenize, render: render, upcoming: upcoming, byId: byId, kb: kb };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { createEngine: createEngine, tokenize: tokenize };
  }
  if (typeof document === 'undefined') return;

  /* ------------------------------------------------------------------ */
  /*  2. CHAT WIDGET (browser only)                                      */
  /* ------------------------------------------------------------------ */

  var script = document.currentScript || (function () { var s = document.getElementsByTagName('script'); return s[s.length - 1]; })();
  var cfg = {
    kbUrl: script.getAttribute('data-kb') || script.src.replace(/[^\/?#]*(?:[?#].*)?$/, '') + 'pc-engage-kb.json',
    linkBase: (script.getAttribute('data-link-base') || '').replace(/\/$/, ''),
    bottom: script.getAttribute('data-bottom') || '24px',
    side: script.getAttribute('data-side') === 'left' ? 'left' : 'right',
    startOpen: script.getAttribute('data-open') === 'true'
  };

  var CSS = [
    ':host{font-family:inherit;}',
    '*{box-sizing:border-box;}',
    '.te{--bg:#141a42;--panel:#0b0e2a;--bubble:#232b66;--line:#4a5398;--text:#efe8da;--muted:#cdc9e0;--accent:#b8913f;--accent-ink:#17193a;--gold:#e6cf94;',
    'font-family:inherit;font-size:15px;line-height:1.45;color:var(--text);text-align:left;}',
    '.launch{position:fixed;' + cfg.side + ':20px;bottom:' + cfg.bottom + ';z-index:2147483000;display:flex;align-items:center;gap:8px;',
    'background:var(--accent);color:var(--accent-ink);border:0;border-radius:999px;padding:12px 18px 12px 14px;font:inherit;font-weight:700;',
    'box-shadow:0 6px 20px rgba(0,0,0,.35);cursor:pointer;}',
    '.launch:hover{filter:brightness(1.07);} .launch:focus-visible,button:focus-visible,a:focus-visible,input:focus-visible{outline:3px solid var(--gold);outline-offset:2px;}',
    '.launch svg{width:22px;height:22px;flex:none;}',
    '.panel{position:fixed;' + cfg.side + ':20px;bottom:calc(' + cfg.bottom + ' + 64px);z-index:2147483001;width:380px;max-width:calc(100vw - 24px);',
    'height:600px;max-height:calc(100vh - ' + cfg.bottom + ' - 84px);display:flex;flex-direction:column;background:var(--bg);',
    'border:1px solid var(--line);border-radius:18px;overflow:hidden;box-shadow:0 18px 50px rgba(0,0,0,.5);}',
    '.panel[hidden]{display:none;}',
    '.head{display:flex;align-items:center;gap:10px;padding:14px 14px 12px 16px;background:var(--panel);border-bottom:1px solid var(--line);}',
    '.dot{width:10px;height:10px;border-radius:50%;background:var(--accent);flex:none;}',
    '.titles{flex:1;min-width:0;} .title{font-weight:800;font-size:16px;margin:0;} .sub{font-size:12.5px;color:var(--muted);margin:2px 0 0;}',
    '.x{background:transparent;border:0;color:var(--text);width:36px;height:36px;border-radius:10px;cursor:pointer;font-size:22px;line-height:1;}',
    '.x:hover{background:var(--bubble);}',
    '.log{flex:1;overflow-y:auto;padding:16px 14px;display:flex;flex-direction:column;gap:10px;overscroll-behavior:contain;}',
    '.msg{max-width:88%;padding:10px 13px;border-radius:14px;word-wrap:break-word;}',
    '.bot{background:var(--bubble);border-bottom-left-radius:4px;align-self:flex-start;}',
    '.user{background:var(--accent);color:var(--accent-ink);border-bottom-right-radius:4px;align-self:flex-end;font-weight:600;}',
    '.msg p{margin:0 0 8px;} .msg p:last-child{margin-bottom:0;} .msg ul{margin:4px 0 8px;padding-left:18px;} .msg li{margin:2px 0;}',
    '.msg strong{color:#fff;} .user strong{color:inherit;}',
    '.msg a{color:var(--gold);text-decoration:underline;}',
    '.row{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;}',
    '.btn{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:7px 12px;border-radius:999px;font:inherit;font-size:14px;font-weight:700;',
    'text-decoration:none;cursor:pointer;border:1px solid var(--accent);background:var(--accent);color:var(--accent-ink);}',
    '.btn.alt{background:transparent;color:var(--text);border-color:var(--line);}',
    '.chips{display:flex;flex-wrap:wrap;gap:6px;align-self:flex-start;max-width:100%;}',
    '.chip{min-height:36px;padding:7px 12px;border-radius:999px;border:1px solid var(--line);background:transparent;color:var(--text);',
    'font:inherit;font-size:14px;cursor:pointer;text-align:left;}',
    '.chip:hover,.btn.alt:hover{border-color:var(--gold);}',
    '.chiplabel{font-size:12.5px;color:var(--muted);margin:2px 0 -4px;align-self:flex-start;}',
    '.form{display:flex;gap:8px;padding:10px 12px;border-top:1px solid var(--line);background:var(--panel);}',
    '.form input{flex:1;min-width:0;min-height:44px;border-radius:12px;border:1px solid var(--line);background:var(--bg);color:var(--text);',
    'padding:10px 12px;font:inherit;font-size:16px;}',
    '.form input::placeholder{color:#b3afcc;}',
    '.send{min-width:48px;min-height:44px;border-radius:12px;border:0;background:var(--accent);color:var(--accent-ink);font:inherit;font-weight:800;cursor:pointer;}',
    '.foot{padding:6px 14px 10px;background:var(--panel);font-size:11.5px;color:var(--muted);}',
    '.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;}',
    '.typing{display:inline-flex;gap:4px;} .typing i{width:6px;height:6px;border-radius:50%;background:var(--muted);animation:b 1s infinite;}',
    '.typing i:nth-child(2){animation-delay:.15s;} .typing i:nth-child(3){animation-delay:.3s;}',
    '@keyframes b{0%,80%,100%{opacity:.3}40%{opacity:1}}',
    '@media (max-width:520px){.panel{left:0;right:0;top:0;bottom:0;width:100%;max-width:none;height:100%;max-height:none;border-radius:0;border:0;}',
    '.launch .lbl{display:none;} .launch{padding:14px;}}',
    '@media (prefers-reduced-motion:reduce){.typing i{animation:none;}}'
  ].join('');

  var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>';

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function el(tag, cls, html) { var n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; }

  function init(kb) {
    var engine = createEngine(kb);
    var S = kb.settings || {}, C = kb.contact || {};
    var host = document.createElement('div');
    host.id = 'pc-engage';
    document.body.appendChild(host);
    var sr = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    // Constructed style sheets keep working on sites with a strict Content-Security-Policy.
    var sheetDone = false;
    try {
      if (sr !== host && 'adoptedStyleSheets' in sr && typeof CSSStyleSheet === 'function') {
        var sheet = new CSSStyleSheet(); sheet.replaceSync(CSS); sr.adoptedStyleSheets = [sheet]; sheetDone = true;
      }
    } catch (err) { sheetDone = false; }
    if (!sheetDone) { var style = document.createElement('style'); style.textContent = CSS; sr.appendChild(style); }
    var wrap = el('div', 'te'); sr.appendChild(wrap);

    var launch = el('button', 'launch', ICON + '<span class="lbl">' + esc(S.launcherLabel || 'Ask AI') + '</span>');
    launch.type = 'button';
    launch.setAttribute('aria-expanded', 'false');
    launch.setAttribute('aria-controls', 'te-panel');
    launch.setAttribute('aria-label', 'Open ' + (S.assistantName || 'chat') + ' (automated assistant)');

    var panel = el('div', 'panel');
    panel.id = 'te-panel'; panel.hidden = true;
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'false');
    panel.setAttribute('aria-labelledby', 'te-title');
    panel.innerHTML =
      '<div class="head"><span class="dot" aria-hidden="true"></span><div class="titles">' +
      '<p class="title" id="te-title">' + esc(S.assistantName || 'Helper') + '</p>' +
      '<p class="sub">' + esc(S.subtitle || 'Automated assistant') + '</p></div>' +
      '<button class="x" type="button" aria-label="Close chat">&times;</button></div>' +
      '<div class="log" role="log" aria-live="polite" aria-relevant="additions" tabindex="0" aria-label="Conversation"></div>' +
      '<form class="form" autocomplete="off"><label class="sr" for="te-input">Type your question</label>' +
      '<input id="te-input" type="text" maxlength="300" placeholder="Ask a question…" enterkeyhint="send">' +
      '<button class="send" type="submit" aria-label="Send">&#10148;</button></form>' +
      '<div class="foot">' + esc(S.privacyNote || '') + '</div>';
    wrap.appendChild(panel);
    wrap.appendChild(launch);

    var log = panel.querySelector('.log'), form = panel.querySelector('.form'), input = panel.querySelector('input');
    var started = false;

    function link(href) { return /^\//.test(href) && cfg.linkBase ? cfg.linkBase + href : href; }

    function formatAnswer(text) {
      var html = esc(text);
      html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
      if (C.phoneDisplay) html = html.split(esc(C.phoneDisplay)).join('<a href="tel:' + esc(C.phone) + '">' + esc(C.phoneDisplay) + '</a>');
      if (C.email) html = html.split(esc(C.email)).join('<a href="mailto:' + esc(C.email) + '">' + esc(C.email) + '</a>');
      var blocks = html.split(/\n\s*\n/), out = '';
      for (var b = 0; b < blocks.length; b++) {
        var lines = blocks[b].split('\n'), list = [], para = [];
        var flush = function () {
          if (para.length) { out += '<p>' + para.join('<br>') + '</p>'; para = []; }
          if (list.length) { out += '<ul>' + list.map(function (l) { return '<li>' + l + '</li>'; }).join('') + '</ul>'; list = []; }
        };
        for (var l = 0; l < lines.length; l++) {
          var m = lines[l].match(/^\s*-\s+(.*)$/);
          if (m) { if (para.length) { out += '<p>' + para.join('<br>') + '</p>'; para = []; } list.push(m[1]); }
          else { if (list.length) flush(); if (lines[l].trim()) para.push(lines[l]); }
        }
        flush();
      }
      return out;
    }

    function scrollDown() { log.scrollTop = log.scrollHeight; }

    function addUser(text) { var m = el('div', 'msg user'); m.textContent = text; log.appendChild(m); scrollDown(); }

    function actionsRow(actions) {
      var row = el('div', 'row');
      var map = {
        contact: ['Write to us', 'contact.html'],
        patterns: ['See the patterns', 'patterns.html']
      };
      actions.forEach(function (a, i) {
        if (!map[a]) return;
        var x = el('a', 'btn' + (i ? ' alt' : ''), esc(map[a][0])); x.href = map[a][1]; row.appendChild(x);
      });
      return row;
    }

    function addBot(text, extras) {
      extras = extras || {};
      var m = el('div', 'msg bot', formatAnswer(text));
      if (extras.links && extras.links.length) {
        var r = el('div', 'row');
        extras.links.forEach(function (lk) { var a = el('a', 'btn alt', esc(lk.label) + ' &rarr;'); a.href = link(lk.href); r.appendChild(a); });
        m.appendChild(r);
      }
      if (extras.actions && extras.actions.length) m.appendChild(actionsRow(extras.actions));
      log.appendChild(m);
      if (extras.chips && extras.chips.length) {
        if (extras.chipLabel) log.appendChild(el('p', 'chiplabel', esc(extras.chipLabel)));
        var c = el('div', 'chips');
        extras.chips.forEach(function (entry) {
          var b = el('button', 'chip', esc(entry.title)); b.type = 'button';
          b.addEventListener('click', function () { addUser(entry.title); reply({ type: 'answer', entry: entry }); });
          c.appendChild(b);
        });
        log.appendChild(c);
      }
      scrollDown();
    }

    function ids(list) { return (list || []).map(function (id) { return engine.byId[id]; }).filter(Boolean); }

    function reply(res) {
      var typing = el('div', 'msg bot', '<span class="typing" aria-label="typing"><i></i><i></i><i></i></span>');
      log.appendChild(typing); scrollDown();
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      setTimeout(function () {
        typing.remove();
        var starters = ids(S.starterChips);
        if (res.type === 'answer') {
          var e = res.entry;
          addBot(engine.render(e.answer, new Date()), {
            links: e.links, actions: e.actions,
            chips: ids(e.followups), chipLabel: (e.followups || []).length ? 'You might also ask:' : ''
          });
        } else if (res.type === 'clarify') {
          addBot(S.clarify || 'Did you mean one of these?', { chips: res.options });
        } else if (res.type === 'greeting') {
          addBot('Hi there! What would you like to know?', { chips: starters });
        } else if (res.type === 'thanks') {
          addBot('You’re welcome! Anything else I can help with?', { chips: starters.slice(0, 3) });
        } else if (res.type === 'bye') {
          addBot('Thanks for stopping by. Happy sewing!');
        } else if (res.type !== 'empty') {
          addBot(S.fallback || 'I don’t have an answer for that.', { actions: ['contact'], chips: starters.slice(0, 3), chipLabel: 'Or try one of these:' });
        }
      }, reduce ? 0 : 450);
    }

    function start() {
      if (started) return; started = true;
      addBot(S.welcome || 'Hi! How can I help?', { chips: ids(S.starterChips), chipLabel: 'Popular questions:' });
    }

    function open() {
      panel.hidden = false; launch.setAttribute('aria-expanded', 'true');
      start(); setTimeout(function () { input.focus(); }, 30);
    }
    function close() {
      panel.hidden = true; launch.setAttribute('aria-expanded', 'false'); launch.focus();
    }

    launch.addEventListener('click', function () { panel.hidden ? open() : close(); });
    panel.querySelector('.x').addEventListener('click', close);
    panel.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') close(); });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var q = input.value.trim(); if (!q) return;
      input.value = '';
      addUser(q);
      reply(engine.ask(q));
    });

    root.PCEngage = { open: open, close: close, ask: function (q) { open(); addUser(q); reply(engine.ask(q)); }, engine: engine };
    if (cfg.startOpen) open();
  }

  function boot() {
    if (root.PC_ENGAGE_KB) return init(root.PC_ENGAGE_KB);
    if (!root.fetch) return;
    fetch(cfg.kbUrl, { cache: 'no-cache' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(init)
      .catch(function (err) { if (root.console) console.warn('[PC Engage] Could not load the answers file (' + cfg.kbUrl + '):', err.message); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(typeof window !== 'undefined' ? window : this);
