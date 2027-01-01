/*! © 2026-2027 Ján Šikuta, breathune.eu. Všetky práva vyhradené. All rights reserved. */
if (!/(^|\.)breathune\.eu$|^localhost$|^127\.0\.0\.1$/.test(location.hostname)) location.replace("https://breathune.eu/tv/");
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var onTv = typeof tizen !== "undefined" && !!tizen.application;
  var query = new URLSearchParams(location.search);
  var TEST = typeof Skuska === "undefined" ? null : Skuska;
  function tidy(text) { return text.replace(/(^|[\s(])([\p{L}]) (?=\S)/gu, "$1$2\u00A0").replace(/ - /g, "\u00A0- "); }
  var LANGS = { sk: "Slovenčina", cs: "Čeština", en: "English", de: "Deutsch", fr: "Français", it: "Italiano", pl: "Polski", es: "Español", pt: "Português" };
  var lang = [query.get("lang")].concat(navigator.languages || [navigator.language]).map(function (x) { return String(x || "").slice(0, 2).toLowerCase(); })
    .filter(function (x) { return TEXTY[x]; })[0] || "en";
  var T = TEXTY[lang];
  function buildPlan(p) {
    var plan = [];
    function add(type, duration) {
      if (!(duration > 0)) return;
      var from = plan.length ? plan[plan.length - 1].to : 0;
      plan.push({ type: type, duration: duration, from: from, to: type === "inhale" || type === "holdIn" ? 1 : 0, hold: type === "holdIn" || type === "holdOut" });
    }
    if (p.calm) { add("rest", p.calm); add("inhale", p.inhale * 1.6); add("holdIn", Math.min(p.hold + 1, 3)); add("exhale", p.exhale * 1.3); }
    for (var i = Math.round(p.seconds / (p.inhale + p.hold + p.exhale)); i > 0; i--) { add("inhale", p.inhale); add("holdIn", p.hold); add("exhale", p.exhale); }
    if (p.lastIn) { add("inhale", p.inhale); add("holdIn", p.lastIn); add("exhale", p.exhale); add("holdOut", p.lastOut); }
    return plan;
  }
  var PROGRAMS = {
    sikuta: { inhale: 4, hold: 2, exhale: 6, seconds: 150, calm: 4, lastIn: 15, lastOut: 60, tint: [[0.10, 0.40, 0.46], [0.03, 0.12, 0.18]] },
    relax: { inhale: 4, hold: 7, exhale: 8, seconds: 120, tint: [[0.20, 0.18, 0.42], [0.05, 0.04, 0.14]] }
  };
  var id = "sikuta", PLAN = buildPlan(PROGRAMS.sikuta);
  function choose(name) { id = name; PLAN = buildPlan(PROGRAMS[name]); labels(); }
  function minutes() { var sum = 0; PLAN.forEach(function (p) { sum += p.duration; }); return Math.max(1, Math.round(sum / 60)); }
  var s = { open: false, started: false, running: false, finished: false, index: 0, elapsed: 0 };
  var live = { fill: 0, progress: 0, index: 0, hold: false };
  var column = { names: [], index: 0, paused: false, alpha: 0 };
  function phase() { return PLAN[s.index]; }
  function enter(index) {
    if (index >= PLAN.length) { finish(); return; }
    s.index = index;
    s.elapsed = 0;
    if (s.running) Zvuk.phase(phase().type, phase().duration);
    else Zvuk.stopBreath();
    show();
  }
  function begin() {
    s.started = true; s.finished = false; s.running = true;
    Zvuk.wake();
    Bdenie.check();
    Meranie.session();
    enter(0);
  }
  function finish() {
    s.running = false; s.finished = true;
    Zvuk.stopBreath();
    Zvuk.finish();
    Bdenie.touch();
    Meranie.done();
    show();
  }
  function pause() { if (!s.running) return; s.running = false; Zvuk.stopBreath(); Bdenie.touch(); show(); }
  function resume() { if (!s.started || s.running || s.finished) return; s.running = true; Bdenie.check(); Meranie.skip(); if (!s.elapsed) Zvuk.phase(phase().type, phase().duration); show(); }
  function close() { s.open = s.started = s.running = s.finished = false; Zvuk.stopBreath(); Bdenie.touch(); go("home"); }
  function playPause() { if (!s.open) return; if (!s.started || s.finished) begin(); else if (s.running) pause(); else resume(); }
  function tick(dt) {
    if (!s.open || !s.started || s.finished) return null;
    if (s.running) {
      s.elapsed += Math.min(dt, 0.5);
      if (s.elapsed >= phase().duration) {
        var over = s.elapsed - phase().duration;
        enter(s.index + 1);
        if (s.finished) return null;
        s.elapsed = over;
      }
    }
    var p = phase(), x = Math.min(1, s.elapsed / p.duration);
    live.progress = x; live.index = s.index; live.hold = !!p.hold;
    live.fill = p.from + (p.to - p.from) * x * x * x * (x * (x * 6 - 15) + 10);
    var left = String(Math.max(1, Math.ceil(p.duration - s.elapsed - 0.001)));
    if (count !== left) { count = left; $("count").textContent = left; }
    return live;
  }
  var count = "";
  var Zvuk = (function () {
    var context = null, buffers = {}, breath = null, opening = null, state = "nepripravený";
    function bytes(uri) {
      var text = atob(uri.slice(uri.indexOf(",") + 1)), out = new Uint8Array(text.length);
      for (var i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
      return out.buffer;
    }
    function prepare() {
      var Kind = window.AudioContext || window.webkitAudioContext;
      if (!Kind) { state = "chýba"; return; }
      context = new Kind();
      Promise.all(["inhale", "inhaleLong", "exhale", "exhaleLong", "finish", "welcome"].map(function (name) {
        return new Promise(function (done, fail) { context.decodeAudioData(bytes(DATA[name]), function (b) { buffers[name] = b; done(); }, fail); });
      })).then(function () { state = "pripravený"; }, function (e) { state = "chyba: " + e; });
    }
    function play(name, duration, level, fadeIn, fadeOut) {
      if (!context || !buffers[name]) return null;
      var source = context.createBufferSource(), gain = context.createGain(), now = context.currentTime, end = Math.min(duration, buffers[name].duration);
      source.buffer = buffers[name];
      if (fadeIn > 0) { gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(level, now + fadeIn); } else gain.gain.setValueAtTime(level, now);
      if (fadeOut > 0) { gain.gain.setValueAtTime(level, now + end - fadeOut); gain.gain.linearRampToValueAtTime(0, now + end); }
      source.connect(gain); gain.connect(context.destination);
      source.start();
      return { source: source, gain: gain };
    }
    function stopBreath() {
      if (!breath) return;
      var b = breath, now = context.currentTime;
      breath = null;
      b.gain.gain.cancelScheduledValues(now); b.gain.gain.setTargetAtTime(0, now, 0.02);
      try { b.source.stop(now + 0.12); } catch (e) {  }
    }
    return {
      prepare: prepare, stopBreath: stopBreath,
      wake: function () { if (context && context.state !== "running") context.resume(); },
      phase: function (type, duration) {
        stopBreath();
        if (type === "inhale" || type === "exhale") breath = play(type + (duration > (type === "inhale" ? 5 : 7) ? "Long" : ""), duration, 0.9, 0.5, 0.7);
      },
      welcome: function () { opening = play("welcome", 99, 0.9, 0, 0); },
      hush: function (seconds) {
        if (!opening) return;
        var g = opening.gain.gain, now = context.currentTime;
        g.cancelScheduledValues(now); g.setTargetAtTime(0, now, seconds / 3);
        opening = null;
      },
      finish: function () { play("finish", 99, 0.3, 0, 0); },
      state: function () { return state + (context ? ", " + context.state : ""); }
    };
  })();
  var Bdenie = (function () {
    var IDLE = 10 * 60 * 1000, film = $("film"), lock = null, asking = false, refused = !navigator.wakeLock, until = 0, app = null;
    var tv = TEST && query.has("film") || /\bTV\b|SmartTV|Tizen|Web0S|webOS|BRAVIA|AFT[A-Z]|HbbTV|VIDAA/i.test(navigator.userAgent);
    function wanted() { return !document.hidden && (s.running || performance.now() < until); }
    function ask() {
      if (lock || asking || refused) return;
      asking = true;
      navigator.wakeLock.request("screen").then(function (x) {
        asking = false; lock = x;
        x.addEventListener("release", function () { if (lock === x) lock = null; });
        check();
      }, function () { asking = false; refused = true; check(); });
    }
    function check() {
      var on = wanted();
      if (on) ask(); else if (lock) { var old = lock; lock = null; old.release().catch(function () { }); }
      if (on && (tv || refused)) { if (film.paused) { var p = film.play(); if (p) p.catch(function () { }); } } else if (!film.paused) film.pause();
      if (app !== on) {
        app = on;
        try { webapis.appcommon.setScreenSaver(webapis.appcommon.AppCommonScreenSaverState[on ? "SCREEN_SAVER_OFF" : "SCREEN_SAVER_ON"]); } catch (e) {  }
      }
    }
    setInterval(check, 5000);
    return {
      check: check,
      touch: function () { until = performance.now() + IDLE; check(); },
      state: function () { return (wanted() ? "bdie" : "nebdie") + ", žiadosť " + (lock ? "áno" : refused ? "nejde" : "nie") + ", film " + (film.paused ? "nie" : "áno " + film.currentTime.toFixed(1)); }
    };
  })();
  function set(element, on, name) { element.classList.toggle(name || "on", on); }
  function words(box, text) {
    var old = box.querySelector("p.on");
    if (old && old.textContent === text) return;
    if (old) { old.classList.remove("on"); setTimeout(function () { old.remove(); }, 260); }
    if (!text) return;
    var p = document.createElement("p");
    p.textContent = text;
    box.appendChild(p);
    if (box.id === "hints") fit(p, 43);
    void p.offsetWidth;
    p.classList.add("on");
  }
  var ICON = '<svg viewBox="0 0 24 24" width="36" height="36"><path d="M7.5,4.9v14.2a1,1 0 0,0 1.53,0.85l11.1,-7.1a1,1 0 0,0 0,-1.7l-11.1,-7.1a1,1 0 0,0 -1.53,0.85z"/></svg>';
  var stage = -1;
  function show() {
    var now = !s.started ? 0 : s.finished ? 3 : s.running ? 1 : 2;
    var moving = now === 1 || now === 2;
    column.index = s.index; column.paused = now === 2;
    set($("count"), !moving, "hidden"); set($("status"), !moving, "hidden"); set($("message"), moving, "hidden");
    words($("hints"), !moving ? "" : tidy(now === 2 ? T.paused : { rest: T.hintRest, inhale: T.hintInhale, holdIn: T.hintHoldIn, exhale: T.hintExhale, holdOut: T.hintHoldOut }[phase().type]));
    words($("footer"), tidy(!moving || !phase().hold ? T.free : phase().type === "holdIn" ? T.release : T.releaseOut));
    if (now === stage) return;
    stage = now;
    set($("phone"), now === 3);
    set($("controls"), now === 1, "hidden");
    set($("controls").querySelector(".tip"), now !== 0, "gone");
    if (!moving) {
      $("message").querySelector("h2").textContent = now === 3 ? T.finished : T[id];
      $("message").querySelector(".info").textContent = tidy(now === 3 ? T.done : T.rounds + ": 1\u00A0 · \u00A0" + minutes() + "\u00A0" + T.min);
      $("message").querySelector(".safety").textContent = tidy(now === 3 ? T.thanks : T.safety);
    }
    var list = now === 0 ? [[T.start, begin, 1]] : now === 2 ? [[T.resume, resume, 1], [T.next, function () { enter(s.index + 1); }], [T.end, close]] : now === 3 ? [[T.again, begin, 1], [T.close, close]] : [];
    var box = $("controls").querySelector(".buttons");
    box.textContent = "";
    list.forEach(function (x) {
      var b = document.createElement("button");
      b.innerHTML = (x[2] ? ICON : "") + "<span></span>";
      b.lastChild.textContent = x[0];
      b.action = x[1];
      box.appendChild(b);
    });
    fit($("message").querySelector("h2"), 96);
    focus(box.firstChild);
  }
  function fit(element, size) {
    element.style.fontSize = size + "px";
    if (element.scrollWidth > 916) element.style.fontSize = Math.floor(size * 916 / element.scrollWidth) + "px";
  }
  function translate() {
    T = TEXTY[lang];
    document.documentElement.lang = lang === "pt" ? "pt-BR" : lang;
    [].forEach.call(document.querySelectorAll("[data-t]"), function (e) { e.textContent = tidy(T[e.getAttribute("data-t")]); });
    $("language").lastChild.textContent = LANGS[lang];
    $("theme").lastChild.textContent = T[theme];
    $("enter").innerHTML = ICON + "<span></span>";
    $("enter").lastChild.textContent = T.start;
    return phases();
  }
  function phases() {
    $("status").textContent = T[id] + "\u00A0 · \u00A0" + T.round + " 1 / 1";
    return column.names = PLAN.map(function (p) { return p.hold ? T.hold : T[p.type]; });
  }
  function labels() {
    Obraz.labels(phases(), family);
    $("hints").style.top = Math.round(Obraz.hintY()) + "px";
  }
  var theme = "dew";
  function nextTheme() {
    theme = theme === "dew" ? "winter" : "dew";
    Obraz.theme(theme);
    $("theme").lastChild.textContent = T[theme];
  }
  function nextLanguage() {
    var all = Object.keys(LANGS);
    lang = all[(all.indexOf(lang) + 1) % all.length];
    translate();
    labels();
    title();
  }
  var screen = "", lastHome = null;
  function go(name) {
    screen = name;
    set($("home"), name === "home"); set($("session"), name === "session"); set($("gate"), name === "gate");
    if (name === "home") { stage = -1; title(); focus(lastHome || $("sikuta")); }
    if (name === "session") { stage = -1; show(); }
    if (name === "gate") focus($("enter"));
  }
  function title() {
    var h = new Date().getHours();
    $("title").textContent = tidy(h >= 5 && h < 11 ? T.morning : h >= 11 && h < 18 ? T.day : T.evening);
  }
  var focused = null;
  function focus(button) {
    if (focused) focused.classList.remove("focus");
    focused = button || null;
    if (!focused) return;
    focused.classList.add("focus");
    if (screen === "home") lastHome = focused;
  }
  function buttons() { var box = screen === "home" ? $("home") : screen === "session" ? $("controls") : null; return box && !box.classList.contains("hidden") ? [].slice.call(box.querySelectorAll("button")) : []; }
  function move(dx, dy) {
    if (!focused) { focus(buttons()[0]); return; }
    var a = focused.getBoundingClientRect(), best = null, score = 1e9;
    buttons().forEach(function (b) {
      if (b === focused) return;
      var r = b.getBoundingClientRect(), x = r.left + r.width / 2 - a.left - a.width / 2, y = r.top + r.height / 2 - a.top - a.height / 2;
      var along = x * dx + y * dy, side = Math.abs(x * dy) + Math.abs(y * dx);
      if (along < 20 || along + side * 2 >= score) return;
      if (dx && side > r.height) return;
      best = b; score = along + side * 2;
    });
    if (best) focus(best);
  }
  var last = 0;
  function press(button, pointer) {
    var now = performance.now();
    if (now - last < 300) return;
    last = now;
    Zvuk.wake();
    Bdenie.touch();
    if (screen === "gate") { enterFromGate(); return; }
    if (skipIntro()) return;
    if (screen === "session" && s.running) { pause(); return; }
    var b = button || (pointer ? null : focused);
    if (!b) return;
    focus(b);
    if (b.action) b.action(); else if (PROGRAMS[b.id]) { choose(b.id); s.open = true; go("session"); if (!onTv) history.pushState(1, ""); }
    else if (b.id === "theme") nextTheme();
    else if (b.id === "language") nextLanguage();
    else if (b.id === "measure") TEST.toggle();
  }
  function back() {
    if (skipIntro()) return true;
    if (screen !== "session") return false;
    if (s.running) pause(); else close();
    return true;
  }
  document.addEventListener("keydown", function (e) {
    var k = e.keyCode;
    if (screen !== "gate") Bdenie.touch();
    if (k === 13 || k === 32) { if (!e.repeat) press(); e.preventDefault(); return; }
    if (k === 10009 || k === 27 || k === 8) { if (!back() && onTv) tizen.application.getCurrentApplication().exit(); e.preventDefault(); return; }
    if (k === 10252 || k === 415 || k === 19) { Zvuk.wake(); if (k !== 415 || !s.running) if (k !== 19 || s.running) playPause(); e.preventDefault(); return; }
    var way = { 37: [-1, 0], 38: [0, -1], 39: [1, 0], 40: [0, 1] }[k];
    if (!way) return;
    e.preventDefault();
    if (!skipIntro()) move(way[0], way[1]);
  });
  document.addEventListener("click", function (e) { press(e.target.closest ? e.target.closest("button") : null, true); });
  document.addEventListener("mouseover", function (e) { var b = e.target.closest && e.target.closest("button"); if (b && b !== focused) focus(b); });
  window.addEventListener("popstate", function () { if (screen === "session") { back(); if (screen === "session") history.pushState(1, ""); } });
  document.addEventListener("visibilitychange", function () { if (document.hidden) pause(); else Meranie.skip(); Bdenie.check(); });
  if (onTv) try { ["MediaPlayPause", "MediaPlay", "MediaPause"].forEach(function (k) { tizen.tvinputdevice.registerKey(k); }); } catch (e) {  }
  var introFrom = -1, leaveFrom = -1, leaveLength = 1, clock = 0, homeAt = 0;
  function intro() {
    introFrom = clock; leaveFrom = -1;
    Zvuk.welcome();
    Obraz.resetClock();
    screen = "intro";
    set($("home"), false); set($("gate"), false);
    focus(null);
  }
  function leave(seconds) {
    if (introFrom < 0 || leaveFrom >= 0) return;
    leaveFrom = clock; leaveLength = seconds; homeAt = clock + seconds * 0.25;
  }
  function skipIntro() {
    if (introFrom < 0) return false;
    leave(0.3);
    Zvuk.hush(0.3);
    return true;
  }
  function enterFromGate() {
    var full = document.documentElement.requestFullscreen;
    if (full) full.call(document.documentElement).catch(function () { });
    intro();
  }
  function names(t, out) {
    [["app-name", 1, 0], ["motto", 0.78, 1]].forEach(function (x) {
      var at = 0.12 + 0.35 + 1.2 + 0.28 * x[2], el = $(x[0]);
      el.style.opacity = (x[1] * Obraz.part(t, at, 0.7) * (1 - Obraz.softly(out))).toFixed(3);
      el.style.transform = "translateY(" + (16 * (1 - Obraz.bezier((t - at) / 0.9, 0.16, 1, 0.3, 1))).toFixed(2) + "px)";
    });
  }
  var Meranie = (function () {
    var all = [], recent = [], work = [], from = 0, quality = 1, slow = 0, tested = 0;
    function rate(list) { var sum = 0; for (var i = 0; i < list.length; i++) sum += list[i]; return sum ? 1000 * list.length / sum : 0; }
    function middle(list) { var c = list.slice().sort(function (a, b) { return a - b; }); return c[c.length >> 1] || 0; }
    function stats(list) {
      var m = middle(list), late = 0, worst = 0;
      list.forEach(function (x) { if (x > m * 1.5) late++; worst = Math.max(worst, x); });
      return { fps: +rate(list).toFixed(1), usual: +(m ? 1000 / m : 0).toFixed(1), late: late, frames: list.length, worst: Math.round(worst), work: +middle(work).toFixed(1) };
    }
    return {
      session: function () { all = []; from = 1; },
      skip: function () { from = 1; },
      frame: function (ms, js) {
        if (ms > 400) return;
        recent.push(ms);
        if (TEST) { work.push(js); if (work.length > 240) work.shift(); if (from) { if (from++ > 3) from = 0; } else if (s.running) all.push(ms); }
        tested += ms;
        if (tested < 2000) return;
        slow = rate(recent) < 48 ? slow + 1 : 0;
        if (slow === 2 && quality > 0.6 && !query.has("plne")) { quality = quality === 1 ? 0.8 : 0.6; resize(); slow = 0; }
        if (TEST) TEST.report("priebeh", stats(recent), Zvuk.state() + "; " + Bdenie.state());
        tested = 0; recent = [];
      },
      done: function () { if (TEST) TEST.report("cvičenie", stats(all), Zvuk.state()); },
      quality: function () { return quality; }
    };
  })();
  function resize() {
    var page = document.documentElement, w = page.clientWidth, h = page.clientHeight,
       turned = h > w * 1.2, k = turned ? Math.min(h / 1920, w / 1080) : Math.min(w / 1920, h / 1080), c = $("obraz"), q = Meranie.quality();
    $("stage").style.transform = turned ? "translate(" + (w + 1080 * k) / 2 + "px," + (h - 1920 * k) / 2 + "px) rotate(90deg) scale(" + k + ")"
      : "translate(" + (w - 1920 * k) / 2 + "px," + (h - 1080 * k) / 2 + "px) scale(" + k + ")";
    if (c.width !== Math.round(1920 * q)) { c.width = Math.round(1920 * q); c.height = Math.round(1080 * q); }
  }
  window.addEventListener("resize", resize);
  var input = { dt: 0, session: false, live: null, column: null, tint: null, introTime: -1, introOut: 0 }, before = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    var ms = before ? now - before : 0, dt = Math.min(ms / 1000, 0.25), at = performance.now();
    before = now;
    clock += dt;
    input.dt = dt;
    input.live = tick(dt);
    input.session = s.open;
    input.tint = PROGRAMS[s.open ? id : "sikuta"].tint;
    var moving = s.open && s.started && !s.finished;
    column.alpha = Math.max(0, Math.min(1, column.alpha + (moving ? dt / 0.4 : -dt / 0.25)));
    input.column = column.alpha > 0 ? column : null;
    input.introTime = introFrom < 0 ? -1 : clock - introFrom;
    if (introFrom >= 0 && leaveFrom < 0 && input.introTime > Obraz.INTRO_LENGTH) leave(1);
    input.introOut = leaveFrom < 0 ? 0 : Math.min(1, (clock - leaveFrom) / leaveLength);
    if (introFrom >= 0) names(input.introTime, input.introOut);
    Obraz.draw(input);
    if (leaveFrom >= 0 && clock >= homeAt && screen === "intro") go("home");
    if (leaveFrom >= 0 && input.introOut >= 1) introFrom = leaveFrom = -1;
    if (ms) Meranie.frame(ms, performance.now() - at);
  }
  function fail(e) { document.body.textContent = "Breathune: " + e.message; if (TEST) TEST.report("chyba", String(e), ""); }
  resize();
  if (TEST) TEST.start();
  var family = getComputedStyle(document.body).fontFamily;
  Zvuk.prepare();
  try {
    Obraz.start($("obraz"), translate(), family).then(function () {
      $("hints").style.top = Math.round(Obraz.hintY()) + "px";
      if (TEST) TEST.report("štart", null, Zvuk.state());
      requestAnimationFrame(frame);
      if (onTv) { Bdenie.touch(); intro(); } else go("gate");
      if (TEST && query.has("rovno")) { s.open = true; go("session"); }
    }).catch(fail);
  } catch (e) { fail(e); }
  if (TEST && query.has("rovno")) window.skuska = { s: s, enter: enter, begin: begin, pause: pause, choose: choose, go: go, bdenie: Bdenie, theme: nextTheme, plan: function () { return PLAN; }, obraz: Obraz };
})();
