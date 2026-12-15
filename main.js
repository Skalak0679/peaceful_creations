(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var clamp = function (x, a, b) { return Math.min(b, Math.max(a, x)); };
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- header + nav ---------- */
  var header = $("#siteHeader");
  var toggle = $("#navToggle");
  var nav = $("#mainNav");
  function onHeaderScroll() { header.classList.toggle("scrolled", window.scrollY > 24); }
  onHeaderScroll();
  window.addEventListener("scroll", onHeaderScroll, { passive: true });
  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && nav.classList.contains("open")) { nav.classList.remove("open"); toggle.setAttribute("aria-expanded", "false"); toggle.focus(); }
    });
    $$("a", nav).forEach(function (a) { a.addEventListener("click", function () { nav.classList.remove("open"); toggle.setAttribute("aria-expanded", "false"); }); });
  }

  /* ---------- pause loops when the tab is hidden ---------- */
  document.addEventListener("visibilitychange", function () { document.body.classList.toggle("paused", document.hidden); });

  /* ---------- scroll reveal ---------- */
  var rv = $$(".rv");
  if ("IntersectionObserver" in window && !reduced) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    rv.forEach(function (el) { io.observe(el); });
  } else { rv.forEach(function (el) { el.classList.add("in"); }); }

  /* ---------- the thread that draws down the page ---------- */
  var tsvg = $(".thread"), tpath = $("#threadPath"), tlen = 0;
  function buildThread() {
    if (!tsvg || !tpath) return;
    var h = window.innerHeight, w = 22, d = "M11 0", y = 0, dir = 1;
    while (y < h) { var n = Math.min(y + 90, h); d += " C" + (11 + dir * 7) + " " + (y + 30) + " " + (11 - dir * 7) + " " + (y + 60) + " 11 " + n; y = n; dir = -dir; }
    tsvg.setAttribute("viewBox", "0 0 " + w + " " + h);
    tpath.setAttribute("d", d);
    tlen = tpath.getTotalLength();
    tpath.style.strokeDasharray = tlen;
    drawThread();
  }
  function drawThread() {
    if (!tpath || !tlen) return;
    var max = document.documentElement.scrollHeight - window.innerHeight;
    var p = max > 0 ? clamp(window.scrollY / max, 0, 1) : 0;
    tpath.style.strokeDashoffset = reduced ? 0 : tlen * (1 - p);
  }
  if (tsvg) {
    buildThread();
    window.addEventListener("scroll", drawThread, { passive: true });
    window.addEventListener("resize", buildThread);
    window.addEventListener("load", function () { document.body.classList.add("thread-on"); drawThread(); });
  }

  /* ---------- split words for hero animations ---------- */
  $$("[data-split]").forEach(function (el) {
    var words = el.textContent.trim().split(/\s+/);
    el.setAttribute("aria-label", words.join(" "));
    el.innerHTML = words.map(function (w, i) {
      return '<span class="w" aria-hidden="true" style="--th:' + (i / Math.max(1, words.length - 1) * 0.55).toFixed(3) + '">' + w + "</span>";
    }).join(" ");
  });

  /* ---------- the hero ---------- */
  var STATIC_Q = "(max-width:720px),(orientation:portrait) and (max-width:1024px),(orientation:portrait) and (pointer:coarse),(orientation:landscape) and (pointer:coarse) and (max-height:560px),(prefers-reduced-motion:reduce)";
  var mq = window.matchMedia(STATIC_Q);
  var heroEl = $("#hero"), stage = $("#stage"), video = $("#heroVideo");
  var heroStarted = false;

  function startHero() {
    if (heroStarted || !heroEl || !video) return;
    heroStarted = true;
    var VIDEO_URL = "assets/hero-scrub.mp4";
    var ring = $("#ringArc"), RING = 94.25;
    var bands = $$(".band", stage).map(function (el) {
      var n = +el.getAttribute("data-band");
      var cfg = { 1: { a: -1, b: 0, c: 0.13, d: 0.2 }, 2: { a: 0.23, b: 0.33, c: 0.4, d: 0.47 }, 3: { a: 0.49, b: 0.59, c: 0.66, d: 0.73 }, 4: { a: 0.75, b: 0.85, c: 2, d: 3 } }[n];
      return { el: el, n: n, cfg: cfg };
    });
    var introStart = 0, introK = 0, ready = false;
    var cur = 0, seeking = false, seekAt = 0, rafId = 0;

    function progress() {
      var total = heroEl.offsetHeight - window.innerHeight;
      var top = heroEl.getBoundingClientRect().top;
      return total > 0 ? clamp(-top / total, 0, 1) : 0;
    }
    function paintBands(p, now) {
      if (introStart === 0) introStart = now;
      introK = clamp((now - introStart - 250) / 1500, 0, 1);
      stage.classList.toggle("scrolled-a-bit", p > 0.01);
      bands.forEach(function (b) {
        var c = b.cfg, enter = clamp((p - c.a) / (c.b - c.a), 0, 1), exit = clamp((p - c.c) / (c.d - c.c), 0, 1);
        var k = b.n === 1 ? Math.min(enter, introK) : enter;
        var op = (b.n === 1 ? Math.max(0.0001, introK > 0 ? 1 : 0) : enter) * (1 - exit);
        if (b.n === 1) op = (introK > 0 ? 1 : 0) * (1 - exit);
        b.el.style.setProperty("--k", k.toFixed(4));
        b.el.style.opacity = op.toFixed(3);
        b.el.classList.toggle("show", op > 0.01);
      });
    }
    function tick(now) {
      var p = progress();
      paintBands(p, now);
      if (ready) {
        var dur = video.duration || 0;
        var target = p * Math.max(0, dur - 0.05);
        cur += (target - cur) * 0.14;
        if (Math.abs(target - cur) < 0.004) cur = target;
        if (seeking && now - seekAt > 300) seeking = false; /* watchdog */
        if (!seeking && Math.abs(video.currentTime - cur) > 1 / 45) {
          seeking = true; seekAt = now;
          try { video.currentTime = cur; } catch (e) { seeking = false; }
        }
      }
      rafId = requestAnimationFrame(tick);
    }
    video.addEventListener("seeked", function () { seeking = false; });
    function becomeReady() {
      if (ready) return;
      ready = true;
      try { video.pause(); } catch (e) {}
      stage.classList.add("video-ready");
    }
    function fail() { stage.classList.add("video-failed"); }
    video.addEventListener("error", fail);
    video.addEventListener("loadeddata", function () { video.pause(); if (video.readyState >= 2) becomeReady(); });
    video.addEventListener("canplay", becomeReady);

    function loadVideo() {
      var done = false;
      function direct() { if (done) return; done = true; video.src = VIDEO_URL; video.load(); }
      if (!window.fetch || !window.URL || location.protocol === "file:" || location.search.indexOf("direct") > -1) { direct(); return; }
      fetch(VIDEO_URL).then(function (res) {
        if (!res.ok || !res.body || !res.body.getReader) throw new Error("no stream");
        var total = +res.headers.get("content-length") || 0, got = 0, chunks = [], reader = res.body.getReader();
        function pump() {
          return reader.read().then(function (r) {
            if (r.done) return;
            chunks.push(r.value); got += r.value.length;
            if (ring && total) ring.style.strokeDashoffset = String(RING * (1 - got / total));
            return pump();
          });
        }
        return pump().then(function () {
          done = true;
          video.src = URL.createObjectURL(new Blob(chunks, { type: "video/mp4" }));
          video.load();
        });
      }).catch(direct);
    }
    video.muted = true;
    loadVideo();
    rafId = requestAnimationFrame(tick);

    mq.addEventListener && mq.addEventListener("change", function () {
      if (mq.matches) { cancelAnimationFrame(rafId); } else { rafId = requestAnimationFrame(tick); }
    });
  }
  if (!mq.matches) startHero();
  else if (mq.addEventListener) mq.addEventListener("change", function () { if (!mq.matches) startHero(); });

  /* ---------- press and hold to stitch ---------- */
  var hold = $("#hold");
  if (hold) {
    var hl = $("#halfL"), hr = $("#halfR"), sg = $("#stitches"), hint = $("#holdHint"), sec = $("#stitch");
    var N = 12, stitches = [], i, y0 = 22, step = (300 - 44) / N, NS = "http://www.w3.org/2000/svg";
    for (i = 0; i < N; i++) {
      var ln = document.createElementNS(NS, "path");
      var y = y0 + i * step;
      ln.setAttribute("d", "M150 " + y.toFixed(1) + " l0 " + (step * 0.62).toFixed(1));
      ln.style.opacity = "0"; ln.style.transition = "opacity .25s";
      sg.appendChild(ln); stitches.push(ln);
    }
    var prog = 0, holding = false, finished = false, last = 0, running = false;
    var DUR_UP = 2300, DUR_DOWN = 1500;
    function render() {
      var e = prog < 0.5 ? 2 * prog * prog : 1 - Math.pow(-2 * prog + 2, 2) / 2;
      var tx = 30 * (1 - e);
      hl.setAttribute("transform", "translate(" + (-tx).toFixed(2) + " 0)");
      hr.setAttribute("transform", "translate(" + tx.toFixed(2) + " 0)");
      var shown = Math.floor(prog * N + 0.0001);
      for (var j = 0; j < N; j++) stitches[j].style.opacity = j < shown ? "1" : "0";
    }
    function finish() {
      finished = true; holding = false; prog = 1; render();
      sec.classList.add("done");
      hint.textContent = "Stitched. Every pattern is as clear as this.";
      hold.setAttribute("aria-label", "Quilt stitched closed");
    }
    function loop(now) {
      var dt = Math.min(64, now - last); last = now;
      prog = clamp(prog + (holding ? dt / DUR_UP : -dt / DUR_DOWN), 0, 1);
      render();
      if (prog >= 1) { finish(); running = false; return; }
      if (holding || prog > 0) { requestAnimationFrame(loop); } else { running = false; hint.textContent = "Press and hold"; }
    }
    function begin() {
      if (finished) return;
      holding = true; hint.textContent = "Keep holding";
      if (!running) { running = true; last = performance.now(); requestAnimationFrame(loop); }
    }
    function end() { if (finished) return; holding = false; if (prog > 0 && prog < 1) hint.textContent = "Keep going"; }
    hold.addEventListener("pointerdown", function (e) { e.preventDefault(); try { hold.setPointerCapture(e.pointerId); } catch (x) {} begin(); });
    hold.addEventListener("pointerup", end);
    hold.addEventListener("pointercancel", end);
    hold.addEventListener("lostpointercapture", end);
    hold.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    hold.addEventListener("keydown", function (e) { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); begin(); } });
    hold.addEventListener("keyup", function (e) { if (e.key === " " || e.key === "Enter") end(); });
    hold.addEventListener("blur", end);
    if (reduced) { for (i = 0; i < N; i++) stitches[i].style.transition = "none"; finish(); }
    else render();
  }
})();
