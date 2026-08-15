/* Grubbel.
   Få ur dig tanken. Spara den. Fortsätt med dagen. */

(function () {
  'use strict';

  var MAX = 300;
  var STORE_KEY = 'grubbel.entries.v1';
  var THEME_KEY = 'grubbel.theme';

  var MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni',
    'juli', 'augusti', 'september', 'oktober', 'november', 'december'];

  var $ = function (id) { return document.getElementById(id); };

  /* ---------- Lagring ---------- */

  /* Namnbyte från ODB: flytta över gamla nycklar en gång.
     grubbel.geo och odb.geo hörde till soluppgångsläget och städas bort. */
  (function migrate() {
    var pairs = [
      ['odb.entries.v1', STORE_KEY],
      ['odb.theme', THEME_KEY]
    ];
    try {
      pairs.forEach(function (p) {
        var old = localStorage.getItem(p[0]);
        if (old === null) return;
        if (localStorage.getItem(p[1]) === null) localStorage.setItem(p[1], old);
        localStorage.removeItem(p[0]);
      });
      localStorage.removeItem('odb.geo');
      localStorage.removeItem('grubbel.geo');
    } catch (e) { /* privat läge eller fullt utrymme */ }
  }());

  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      var list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function save(list) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(list));
      return true;
    } catch (e) {
      return false;
    }
  }

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      var v = c === 'x' ? r : ((r & 0x3) | 0x8);
      return v.toString(16);
    });
  }

  function pad(n) { return n < 10 ? '0' + n : String(n); }

  /* ISO 8601 med lokal tidszon, t.ex. 2026-08-15T07:31:00+02:00 */
  function localISO(d) {
    var off = -d.getTimezoneOffset();
    var sign = off >= 0 ? '+' : '-';
    var abs = Math.abs(off);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) +
      sign + pad(Math.floor(abs / 60)) + ':' + pad(abs % 60);
  }

  function timeOf(d) { return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function dayKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function dayLabel(d) { return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear(); }

  function addEntry(text, inputMethod) {
    var now = new Date();
    var list = load();
    list.push({
      id: uuid(),
      createdAt: localISO(now),
      text: text,
      inputMethod: inputMethod
    });
    var ok = save(list);
    return ok ? now : null;
  }

  /* ---------- Ikoner ---------- */

  function icon(name) {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    var use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', '#' + name);
    svg.appendChild(use);
    return svg;
  }

  /* ---------- Vyer ---------- */

  var views = {};
  Array.prototype.forEach.call(document.querySelectorAll('.view'), function (el) {
    views[el.dataset.view] = el;
  });

  var current = 'home';

  function show(name) {
    Object.keys(views).forEach(function (k) { views[k].hidden = k !== name; });
    current = name;
    if (name !== 'record') stopRecognition();
    if (name === 'history') renderHistory();
    if (name === 'settings') renderSettings();
    window.scrollTo(0, 0);
  }

  function goHome() { show('home'); }

  Array.prototype.forEach.call(document.querySelectorAll('[data-go]'), function (b) {
    b.addEventListener('click', function () { show(b.dataset.go); });
  });

  $('go-settings').addEventListener('click', function () { show('settings'); });

  /* ---------- Teckenräknare ---------- */

  function bindCounter(area, counter) {
    function update() {
      var n = area.value.length;
      counter.textContent = n + ' / ' + MAX;
      counter.classList.toggle('full', n >= MAX);
    }
    area.addEventListener('input', update);
    return update;
  }

  var writeArea = $('write-text');
  var reviewArea = $('review-text');
  var updateWriteCount = bindCounter(writeArea, $('write-counter'));
  var updateReviewCount = bindCounter(reviewArea, $('review-counter'));

  /* ---------- Sparande ---------- */

  var toast = $('toast');

  function flash(text, ms) {
    toast.textContent = text;
    toast.hidden = false;
    setTimeout(function () { toast.hidden = true; }, ms);
  }

  function saveAndReturn(text, method) {
    text = text.trim().slice(0, MAX);
    if (!text) return;
    var when = addEntry(text, method);
    if (!when) {
      flash('Kunde inte spara', 1600);
      return;
    }
    writeArea.value = '';
    reviewArea.value = '';
    updateWriteCount();
    updateReviewCount();
    goHome();
    flash('Sparad ' + timeOf(when), 1200);
  }

  /* ---------- Start ---------- */

  $('go-write').addEventListener('click', function () {
    show('write');
    writeArea.focus();
  });

  $('write-save').addEventListener('click', function () {
    saveAndReturn(writeArea.value, 'text');
  });

  $('review-save').addEventListener('click', function () {
    saveAndReturn(reviewArea.value, 'voice');
  });

  $('review-again').addEventListener('click', function () {
    reviewArea.value = '';
    updateReviewCount();
    startRecording();
  });

  $('nospeech-write').addEventListener('click', function () {
    show('write');
    writeArea.focus();
  });

  /* ---------- Tal ---------- */

  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var recognition = null;
  var transcript = '';
  var stopping = false;
  var restarts = 0;

  $('go-speak').addEventListener('click', startRecording);
  $('stop-record').addEventListener('click', function () { stopRecognition(true); });

  function startRecording() {
    if (!SR) {
      $('nospeech-text').textContent =
        'Taligenkänning är inte tillgänglig i den här webbläsaren.';
      show('nospeech');
      return;
    }
    transcript = '';
    stopping = false;
    restarts = 0;
    $('record-hint').textContent = 'Lyssnar';
    show('record');

    recognition = new SR();
    recognition.lang = 'sv-SE';
    recognition.continuous = true;
    recognition.interimResults = false;

    recognition.onresult = function (ev) {
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        if (ev.results[i].isFinal) {
          transcript += (transcript ? ' ' : '') + ev.results[i][0].transcript.trim();
        }
      }
    };

    recognition.onerror = function (ev) {
      recognition = null;
      if (ev.error === 'aborted' || ev.error === 'no-speech') return;
      var msg = 'Taligenkänningen kunde inte användas.';
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        msg = 'Mikrofonen är inte tillåten.';
      } else if (ev.error === 'network') {
        msg = 'Taligenkänningen kräver internetanslutning.';
      }
      $('nospeech-text').textContent = msg;
      show('nospeech');
    };

    recognition.onend = function () {
      var ended = recognition;
      recognition = null;
      if (!stopping) {
        /* Vissa webbläsare avslutar vid tystnad. Fortsätt lyssna. */
        if (current === 'record' && restarts < 20) {
          restarts++;
          try {
            ended.start();
            recognition = ended;
          } catch (e) { /* ignoreras */ }
        }
        return;
      }
      stopping = false;
      reviewArea.value = transcript.slice(0, MAX);
      updateReviewCount();
      show('review');
      reviewArea.focus();
      var len = reviewArea.value.length;
      reviewArea.setSelectionRange(len, len);
    };

    try {
      recognition.start();
    } catch (e) {
      recognition = null;
      $('nospeech-text').textContent = 'Inspelningen kunde inte startas.';
      show('nospeech');
    }
  }

  function stopRecognition(toReview) {
    if (!recognition) {
      if (toReview) {
        reviewArea.value = transcript.slice(0, MAX);
        updateReviewCount();
        show('review');
      }
      return;
    }
    stopping = !!toReview;
    if (toReview) $('record-hint').textContent = 'Transkriberar';
    try {
      if (toReview) recognition.stop(); else recognition.abort();
    } catch (e) { /* ignoreras */ }
  }

  /* ---------- Historik ---------- */

  var historyList = $('history-list');
  var historyTools = $('history-tools');

  function grouped() {
    var list = load().map(function (e) {
      return { entry: e, date: new Date(e.createdAt) };
    }).filter(function (e) {
      return !isNaN(e.date.getTime());
    });

    list.sort(function (a, b) { return b.date - a.date; });

    var days = [];
    var byKey = {};
    list.forEach(function (item) {
      var key = dayKey(item.date);
      if (!byKey[key]) {
        byKey[key] = { label: dayLabel(item.date), items: [] };
        days.push(byKey[key]);
      }
      byKey[key].items.push(item);
    });
    return days;
  }

  function renderHistory() {
    historyList.textContent = '';
    var days = grouped();

    historyTools.hidden = !days.length;

    if (!days.length) {
      var empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'Inga noteringar än.';
      historyList.appendChild(empty);
      return;
    }

    days.forEach(function (day) {
      var section = document.createElement('section');
      section.className = 'day';

      var h2 = document.createElement('h2');
      h2.textContent = day.label;
      section.appendChild(h2);

      day.items.forEach(function (item) {
        section.appendChild(entryNode(item));
      });

      historyList.appendChild(section);
    });
  }

  function entryNode(item) {
    var wrap = document.createElement('article');
    wrap.className = 'entry';

    var time = document.createElement('time');
    time.dateTime = item.entry.createdAt;
    time.textContent = timeOf(item.date);
    wrap.appendChild(time);

    var p = document.createElement('p');
    p.textContent = item.entry.text;
    wrap.appendChild(p);

    var removeBtn = document.createElement('button');
    removeBtn.className = 'remove';
    removeBtn.setAttribute('aria-label', 'Ta bort noteringen');
    removeBtn.appendChild(icon('i-close'));
    wrap.appendChild(removeBtn);

    removeBtn.addEventListener('click', function () {
      removeBtn.hidden = true;
      wrap.appendChild(confirmNode(item.entry.id, function () {
        removeBtn.hidden = false;
      }));
    });

    return wrap;
  }

  function confirmNode(id, onCancel) {
    var box = document.createElement('div');
    box.className = 'confirm';

    var q = document.createElement('p');
    q.textContent = 'Ta bort orostanken?';
    box.appendChild(q);

    var row = document.createElement('div');
    row.className = 'row';

    var cancel = document.createElement('button');
    cancel.textContent = 'Behåll';
    cancel.addEventListener('click', function () {
      box.remove();
      onCancel();
    });

    var yes = document.createElement('button');
    yes.className = 'yes';
    yes.textContent = 'Ta bort';
    yes.addEventListener('click', function () {
      remove(id);
      renderHistory();
    });

    row.appendChild(cancel);
    row.appendChild(yes);
    box.appendChild(row);
    return box;
  }

  function remove(id) {
    save(load().filter(function (e) { return e.id !== id; }));
  }

  /* Radera all lokal data */
  var clearAll = $('clear-all');
  var clearTimer = null;

  function resetClearAll() {
    clearTimer = null;
    clearAll.dataset.armed = '0';
    clearAll.textContent = 'Radera all historik';
  }

  clearAll.addEventListener('click', function () {
    if (clearAll.dataset.armed === '1') {
      if (clearTimer) clearTimeout(clearTimer);
      save([]);
      resetClearAll();
      renderHistory();
      flash('Historiken är raderad', 1200);
      return;
    }
    clearAll.dataset.armed = '1';
    clearAll.textContent = 'Tryck igen för att radera allt';
    clearTimer = setTimeout(function () {
      if (clearAll.dataset.armed === '1') resetClearAll();
    }, 5000);
  });

  /* ---------- Export ---------- */

  function exportText() {
    var out = ['Grubbel', ''];
    grouped().forEach(function (day) {
      out.push(day.label, '');
      day.items.forEach(function (item) {
        out.push(timeOf(item.date), item.entry.text, '');
      });
    });
    return out.join('\n');
  }

  $('export').addEventListener('click', function () {
    var text = exportText();
    var name = 'grubbel-' + dayKey(new Date()) + '.txt';
    var file = null;

    try {
      file = new File([text], name, { type: 'text/plain' });
    } catch (e) { /* File-konstruktorn saknas */ }

    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: 'Grubbel' }).catch(function () { });
      return;
    }

    if (navigator.share) {
      navigator.share({ title: 'Grubbel', text: text })
        .catch(function () { download(text, name); });
      return;
    }

    download(text, name);
  });

  function download(text, name) {
    var url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* ---------- Inställningar ---------- */

  var mediaDark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function themeMode() {
    try {
      var m = localStorage.getItem(THEME_KEY);
      return (m === 'light' || m === 'dark' || m === 'auto') ? m : 'auto';
    } catch (e) {
      return 'auto';
    }
  }

  function applyTheme() {
    var mode = themeMode();
    var dark = mode === 'dark' ||
      (mode === 'auto' && !!(mediaDark && mediaDark.matches));

    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#000000' : '#ffffff');

    Array.prototype.forEach.call(document.querySelectorAll('[data-theme-choice]'), function (b) {
      b.setAttribute('aria-pressed', b.dataset.themeChoice === mode ? 'true' : 'false');
    });
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-theme-choice]'), function (b) {
    b.addEventListener('click', function () {
      try {
        localStorage.setItem(THEME_KEY, b.dataset.themeChoice);
      } catch (e) { /* privat läge */ }
      applyTheme();
    });
  });

  function renderSettings() {
    $('settings-count').textContent = String(load().length);
    applyTheme();
  }

  if (mediaDark) {
    var onChange = function () { if (themeMode() === 'auto') applyTheme(); };
    if (mediaDark.addEventListener) mediaDark.addEventListener('change', onChange);
    else if (mediaDark.addListener) mediaDark.addListener(onChange);
  }

  /* ---------- Uppstart ---------- */

  applyTheme();
  show('home');

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { });
    });
  }
})();
