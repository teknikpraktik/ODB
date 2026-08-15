/* Grubbel.
   Få ur dig tanken. Spara den. Fortsätt med dagen. */

(function () {
  'use strict';

  var MAX = 300;
  var STORE_KEY = 'grubbel.entries.v1';
  var THEME_KEY = 'grubbel.theme';
  var GEO_KEY = 'grubbel.geo';

  var MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni',
    'juli', 'augusti', 'september', 'oktober', 'november', 'december'];

  var $ = function (id) { return document.getElementById(id); };

  /* ---------- Lagring ---------- */

  /* Namnbyte från ODB: flytta över gamla nycklar en gång. */
  (function migrate() {
    var pairs = [
      ['odb.entries.v1', STORE_KEY],
      ['odb.theme', THEME_KEY],
      ['odb.geo', GEO_KEY]
    ];
    try {
      pairs.forEach(function (p) {
        var old = localStorage.getItem(p[0]);
        if (old === null) return;
        if (localStorage.getItem(p[1]) === null) localStorage.setItem(p[1], old);
        localStorage.removeItem(p[0]);
      });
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
    window.scrollTo(0, 0);
  }

  function goHome() { show('home'); }

  Array.prototype.forEach.call(document.querySelectorAll('[data-home]'), function (b) {
    b.addEventListener('click', goHome);
  });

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

  function saveAndReturn(text, method) {
    text = text.trim().slice(0, MAX);
    if (!text) return;
    var when = addEntry(text, method);
    if (!when) {
      toast.textContent = 'Kunde inte spara';
      toast.hidden = false;
      setTimeout(function () { toast.hidden = true; }, 1600);
      return;
    }
    writeArea.value = '';
    reviewArea.value = '';
    updateWriteCount();
    updateReviewCount();
    toast.textContent = 'Sparad ' + timeOf(when);
    toast.hidden = false;
    goHome();
    setTimeout(function () { toast.hidden = true; }, 1200);
  }

  /* ---------- Start ---------- */

  $('go-write').addEventListener('click', function () {
    show('write');
    writeArea.focus();
  });

  $('go-history').addEventListener('click', function () { show('history'); });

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
    removeBtn.textContent = 'Ta bort';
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
    cancel.textContent = 'Avbryt';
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
  clearAll.addEventListener('click', function () {
    if (clearAll.dataset.armed === '1') {
      save([]);
      clearAll.dataset.armed = '0';
      clearAll.textContent = 'Radera all historik';
      renderHistory();
      return;
    }
    clearAll.dataset.armed = '1';
    clearAll.textContent = 'Radera allt? Tryck igen för att bekräfta';
    setTimeout(function () {
      if (clearAll.dataset.armed === '1') {
        clearAll.dataset.armed = '0';
        clearAll.textContent = 'Radera all historik';
      }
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

  /* ---------- Ljust och mörkt läge ---------- */

  var mediaDark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  var sunNote = $('sun-note');
  var useLocation = $('use-location');

  function themeMode() {
    var m = localStorage.getItem(THEME_KEY);
    return (m === 'light' || m === 'dark' || m === 'auto') ? m : 'auto';
  }

  function geo() {
    try {
      var raw = localStorage.getItem(GEO_KEY);
      if (!raw) return null;
      var g = JSON.parse(raw);
      return (typeof g.lat === 'number' && typeof g.lng === 'number') ? g : null;
    } catch (e) {
      return null;
    }
  }

  function applyTheme() {
    var mode = themeMode();
    var dark;

    if (mode === 'light') dark = false;
    else if (mode === 'dark') dark = true;
    else {
      var g = geo();
      var bySun = g ? isDarkBySun(new Date(), g.lat, g.lng) : null;
      dark = bySun !== null ? bySun : !!(mediaDark && mediaDark.matches);
    }

    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#000000' : '#ffffff');

    Array.prototype.forEach.call(document.querySelectorAll('[data-theme-choice]'), function (b) {
      b.setAttribute('aria-pressed', b.dataset.themeChoice === mode ? 'true' : 'false');
    });

    var auto = mode === 'auto';
    var g2 = geo();
    useLocation.hidden = !auto || !!g2 || !navigator.geolocation;
    sunNote.hidden = !auto || !g2;
    if (auto && g2) {
      var t = sunTimes(new Date(), g2.lat, g2.lng);
      sunNote.textContent = (t && t.sunrise)
        ? 'Ljust ' + timeOf(t.sunrise) + ', mörkt ' + timeOf(t.sunset)
        : 'Följer soluppgång och solnedgång';
    }
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-theme-choice]'), function (b) {
    b.addEventListener('click', function () {
      localStorage.setItem(THEME_KEY, b.dataset.themeChoice);
      applyTheme();
    });
  });

  useLocation.addEventListener('click', function () {
    if (!navigator.geolocation) return;
    useLocation.textContent = 'Hämtar plats …';
    navigator.geolocation.getCurrentPosition(function (pos) {
      localStorage.setItem(GEO_KEY, JSON.stringify({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude
      }));
      useLocation.textContent = 'Använd plats för soluppgång';
      applyTheme();
    }, function () {
      useLocation.textContent = 'Platsen kunde inte hämtas';
      setTimeout(function () {
        useLocation.textContent = 'Använd plats för soluppgång';
      }, 2500);
    }, { maximumAge: 6 * 3600 * 1000, timeout: 10000 });
  });

  if (mediaDark) {
    var onChange = function () { if (themeMode() === 'auto') applyTheme(); };
    if (mediaDark.addEventListener) mediaDark.addEventListener('change', onChange);
    else if (mediaDark.addListener) mediaDark.addListener(onChange);
  }

  /* Kontrollera solens läge en gång i minuten. */
  setInterval(function () { if (themeMode() === 'auto' && geo()) applyTheme(); }, 60000);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) applyTheme();
  });

  /* Soluppgång och solnedgång (NOAA-approximation, beräknas lokalt). */
  var rad = Math.PI / 180;
  var dayMs = 86400000;
  var J1970 = 2440588;
  var J2000 = 2451545;
  var obliquity = rad * 23.4397;

  function toDays(date) { return date.valueOf() / dayMs - 0.5 + J1970 - J2000; }
  function fromJulian(j) { return new Date((j + 0.5 - J1970) * dayMs); }
  function meanAnomaly(d) { return rad * (357.5291 + 0.98560028 * d); }

  function eclipticLongitude(M) {
    var C = rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
    return M + C + rad * 102.9372 + Math.PI;
  }

  function transitJ(ds, M, L) {
    return J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
  }

  function sunTimes(date, lat, lng) {
    var lw = rad * -lng;
    var phi = rad * lat;
    var d = toDays(date);
    var n = Math.round(d - 0.0009 - lw / (2 * Math.PI));
    var ds = 0.0009 + lw / (2 * Math.PI) + n;
    var M = meanAnomaly(ds);
    var L = eclipticLongitude(M);
    var dec = Math.asin(Math.sin(obliquity) * Math.sin(L));
    var Jnoon = transitJ(ds, M, L);

    var cosH = (Math.sin(rad * -0.833) - Math.sin(phi) * Math.sin(dec)) /
      (Math.cos(phi) * Math.cos(dec));

    if (cosH > 1) return { polar: 'night' };   /* solen går aldrig upp */
    if (cosH < -1) return { polar: 'day' };    /* solen går aldrig ner */

    var w = Math.acos(cosH);
    var Jset = transitJ(0.0009 + (w + lw) / (2 * Math.PI) + n, M, L);
    return { sunrise: fromJulian(Jnoon - (Jset - Jnoon)), sunset: fromJulian(Jset) };
  }

  function isDarkBySun(now, lat, lng) {
    var t = sunTimes(now, lat, lng);
    if (!t) return null;
    if (t.polar === 'night') return true;
    if (t.polar === 'day') return false;
    return now < t.sunrise || now >= t.sunset;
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
