/* Gallery: skill-level filter and an enlarged view. Without JavaScript every picture is a plain link to its pattern. */
(function () {
  'use strict';
  var list = document.querySelector('.gal');
  if (!list) return;
  var chips = Array.prototype.slice.call(document.querySelectorAll('.chip'));
  var items = Array.prototype.slice.call(list.children);
  var count = document.getElementById('galCount');
  var box = document.getElementById('lightbox');
  var img = document.getElementById('lbImg');
  var nameEl = document.getElementById('lbName');
  var metaEl = document.getElementById('lbMeta');
  var link = document.getElementById('lbLink');
  var current = -1, opener = null;

  function visible() { return items.filter(function (li) { return !li.hidden; }); }

  function applyFilter(level) {
    items.forEach(function (li) { li.hidden = level !== 'all' && li.getAttribute('data-level') !== level; });
    chips.forEach(function (c) { c.setAttribute('aria-pressed', String(c.getAttribute('data-filter') === level)); });
    var n = visible().length;
    count.textContent = level === 'all' ? '' : 'Showing ' + n + (n === 1 ? ' design' : ' designs') + '.';
  }
  chips.forEach(function (c) { c.addEventListener('click', function () { applyFilter(c.getAttribute('data-filter')); }); });

  function show(i) {
    var vis = visible();
    if (!vis.length) return;
    current = (i + vis.length) % vis.length;
    var a = vis[current].querySelector('.tile'), pic = a.querySelector('img');
    img.src = pic.currentSrc || pic.src;
    img.alt = pic.alt;
    nameEl.textContent = a.getAttribute('data-name');
    metaEl.textContent = a.getAttribute('data-level') + ' \u00b7 ' + a.getAttribute('data-size');
    link.href = a.getAttribute('href');
    link.textContent = 'Open the ' + a.getAttribute('data-name') + ' pattern';
  }

  list.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('.tile') : null;
    if (!a || !box || typeof box.showModal !== 'function') return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
    e.preventDefault();
    opener = a;
    show(visible().indexOf(a.parentNode));
    box.showModal();
  });

  if (!box) return;
  box.querySelector('.lb-close').addEventListener('click', function () { box.close(); });
  box.querySelector('.lb-prev').addEventListener('click', function () { show(current - 1); });
  box.querySelector('.lb-next').addEventListener('click', function () { show(current + 1); });
  box.addEventListener('click', function (e) { if (e.target === box) box.close(); });
  box.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowLeft') { show(current - 1); }
    else if (e.key === 'ArrowRight') { show(current + 1); }
  });
  box.addEventListener('close', function () { if (opener) opener.focus(); });

  /* Arriving from a link such as gallery.html#rose-window opens that quilt. */
  var id = (location.hash || '').slice(1);
  if (id) {
    var t = list.querySelector('.tile[href$="#' + id + '"]');
    if (t) t.scrollIntoView({ block: 'center' });
  }
})();
