/* Phone view helpers for the My Pigeon Rescue interactive overview.
   Adds a fixed top bar with chapter progress and a full-screen chapters sheet.
   Only runs on screens up to 820px wide; the printed PDF is not affected. */
(function () {
  'use strict';
  var mq = window.matchMedia('screen and (max-width: 820px)');
  var sections = Array.prototype.slice.call(document.querySelectorAll('section.page'));
  if (!sections.length) return;

  var chapters = sections.map(function (sec, i) {
    var num = i + 1;
    if (i === 0) return { id: sec.id, num: '★', icon: '🐦', title: 'Cover', desc: 'Start here — tap a chapter or tile to jump.' };
    if (i === 1) return { id: sec.id, num: 2, icon: '📑', title: 'Contents', desc: 'All 16 chapters and the three ways in.' };
    var tile = document.querySelector('#p-02 .toc-grid a[href="#' + sec.id + '"]');
    if (tile) {
      var tt = tile.querySelector('.tt'), td = tile.querySelector('.td');
      return { id: sec.id, num: tile.querySelector('.tnum').textContent, icon: tile.querySelector('.ticon').textContent,
               title: tt ? tt.textContent : sec.id, desc: td ? td.textContent : '' };
    }
    return { id: sec.id, num: num, icon: '🐦', title: 'Page ' + num, desc: '' };
  });
  var byId = {};
  chapters.forEach(function (c) { byId[c.id] = c; });

  var bar, subEl, progEl, openBtn, sheet, listEl, closeBtn, topBtn, rows = [], built = false, current = '';
  var savedText = [];

  function build() {
    if (built) return;
    built = true;
    bar = document.createElement('header');
    bar.className = 'phbar';
    bar.innerHTML = '<div class="phbar-l"><span class="phbar-logo">🐦</span><div class="phbar-t"><b>My Pigeon Rescue</b><span></span></div></div>' +
      '<button type="button" class="phbar-btn" aria-label="Open chapters">☰ Chapters</button><i class="phbar-prog"></i>';
    subEl = bar.querySelector('.phbar-t span');
    progEl = bar.querySelector('.phbar-prog');
    openBtn = bar.querySelector('.phbar-btn');
    document.body.appendChild(bar);

    sheet = document.createElement('div');
    sheet.className = 'phsheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', 'Chapters');
    sheet.innerHTML = '<div class="phsheet-h"><div><b>Chapters</b><span>18 pages · tap to jump</span></div>' +
      '<button type="button" class="phsheet-close" aria-label="Close chapters">✕</button></div>' +
      '<nav class="phsheet-list"></nav>' +
      '<div class="phsheet-f"><a class="btn primary" href="https://my-pigeon-rescue-bdy930.freebuff.site">▶ Play</a>' +
      '<a class="btn sun" href="My-Pigeon-Rescue-Overview.pdf">⬇ PDF</a>' +
      '<button type="button" class="btn" data-top="1">↑ Top</button></div>';
    listEl = sheet.querySelector('.phsheet-list');
    closeBtn = sheet.querySelector('.phsheet-close');
    topBtn = sheet.querySelector('.phsheet-f .btn[data-top]');
    chapters.forEach(function (c) {
      var a = document.createElement('a');
      a.className = 'phrow';
      a.href = '#' + c.id;
      a.setAttribute('data-target', c.id);
      a.innerHTML = '<span class="phrow-n"></span><span class="phrow-i"></span><span class="phrow-t"><b></b><small></small></span><span class="phrow-a">→</span>';
      a.querySelector('.phrow-n').textContent = c.num;
      a.querySelector('.phrow-i').textContent = c.icon;
      a.querySelector('b').textContent = c.title;
      a.querySelector('small').textContent = c.desc;
      listEl.appendChild(a);
      rows.push(a);
    });
    document.body.appendChild(sheet);

    openBtn.addEventListener('click', function () { setSheet(true); });
    closeBtn.addEventListener('click', function () { setSheet(false); });
    topBtn.addEventListener('click', function () { setSheet(false); window.scrollTo({ top: 0, behavior: 'smooth' }); });
    listEl.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('a.phrow') : null;
      if (a) setSheet(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && sheet.classList.contains('open')) setSheet(false);
    });
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
  }

  function setSheet(open) {
    if (!sheet) return;
    sheet.classList.toggle('open', open);
    document.documentElement.classList.toggle('sheet-open', open);
    if (open) {
      updateSheetCurrent();
      var curRow = null;
      for (var i = 0; i < rows.length; i++) if (rows[i].classList.contains('cur')) curRow = rows[i];
      listEl.scrollTop = curRow ? Math.max(0, curRow.offsetTop - 90) : 0;
      if (closeBtn) closeBtn.focus({ preventScroll: true });
    } else if (openBtn) {
      openBtn.focus({ preventScroll: true });
    }
  }

  function updateSheetCurrent() {
    rows.forEach(function (r) { r.classList.toggle('cur', r.getAttribute('data-target') === current); });
  }

  function onScroll() {
    if (!mq.matches || !bar) return;
    var y = window.pageYOffset || document.documentElement.scrollTop || 0;
    var line = y + 110;
    var idx = 0;
    for (var i = 0; i < sections.length; i++) {
      if (sections[i].offsetTop <= line) idx = i; else break;
    }
    var c = chapters[idx];
    if (c.id === current) return;
    current = c.id;
    subEl.textContent = (idx + 1) + ' / ' + sections.length + ' · ' + c.title;
    progEl.style.width = Math.round(((idx + 1) / sections.length) * 100) + '%';
    updateSheetCurrent();
  }

  function swapTexts(on) {
    if (on) {
      if (savedText.length) return;
      var hint = document.querySelector('.cover-note .hint');
      if (hint) { savedText.push([hint, hint.textContent]); hint.textContent = 'Phone view — tap a tile to jump.'; }
      var pdfNotes = document.querySelectorAll('#p-15 .note');
      for (var j = 0; j < pdfNotes.length; j++) {
        if (pdfNotes[j].textContent.indexOf('not inside this PDF') !== -1) {
          savedText.push([pdfNotes[j], pdfNotes[j].innerHTML]);
          pdfNotes[j].innerHTML = pdfNotes[j].innerHTML.replace('not inside this PDF', 'not inside this overview');
        }
      }
      var notes = document.querySelectorAll('#p-02 .note');
      for (var i = 0; i < notes.length; i++) {
        var n = notes[i];
        if (n.textContent.indexOf('How to use this PDF.') !== -1) {
          savedText.push([n, n.innerHTML]);
          n.innerHTML = n.innerHTML.replace('How to use this PDF.', 'How to use this overview.').replace('page by page, or jump straight to a section with the tiles above. Blue links open the web. Page footers always bring you back here.', 'chapter by chapter, or jump straight to a section with the tiles above. Links open the web. The Chapters button at the top always brings you back.');
        }
      }
    } else {
      savedText.forEach(function (pair) {
        if (pair[0].classList && pair[0].classList.contains('hint')) pair[0].textContent = pair[1];
        else pair[0].innerHTML = pair[1];
      });
      savedText = [];
    }
  }

  function apply() {
    var on = mq.matches;
    document.body.classList.toggle('phone-mode', on);
    if (on) {
      build();
      swapTexts(true);
      current = '';
      onScroll();
      if (window.location.hash) {
        var el = document.getElementById(window.location.hash.slice(1));
        if (el) setTimeout(function () { el.scrollIntoView(); }, 60);
      }
    } else {
      swapTexts(false);
      if (sheet && sheet.classList.contains('open')) setSheet(false);
    }
  }

  // A print pass (PDF export) must never trigger the phone UI or text swaps.
  if (window.matchMedia('print').addEventListener) window.matchMedia('print').addEventListener('change', apply);
  if (mq.addEventListener) mq.addEventListener('change', apply);
  else if (mq.addListener) mq.addListener(apply);
  apply();
})();
