/* Obrazovky, priebeh cvičenia 4-7-8, zvuk, ovládač a meranie plynulosti. Predloha: TvHome, TvSession, BreathingEngine. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var onTv = typeof tizen !== "undefined" && !!tizen.application;      // nainštalovaná appka, inak prehliadač
  var query = new URLSearchParams(location.search);
  var TEST = typeof Skuska === "undefined" ? null : Skuska;              // meranie, vo verejnej podobe nie je

  /** Jednopísmenkové slová neostanú na konci riadka, pomlčka neostane na začiatku. */
  function tidy(text) { return text.replace(/(^|[\s(])([\p{L}]) (?=\S)/gu, "$1$2\u00A0").replace(/ - /g, "\u00A0- "); }

  // MARK: Jazyk: podľa adresy (?lang=sk), inak podľa prehliadača, prepína sa tlačidlom

  var LANGS = { sk: "Slovenčina", cs: "Čeština", en: "English", de: "Deutsch", fr: "Français", it: "Italiano", pl: "Polski", es: "Español", pt: "Português" };
  var lang = [query.get("lang")].concat(navigator.languages || [navigator.language]).map(function (x) { return String(x || "").slice(0, 2).toLowerCase(); })
    .filter(function (x) { return TEXTY[x]; })[0] || "en";
  var T = TEXTY[lang];

  // MARK: Cvičenie 4-7-8 v Lite: jeden cyklus, dve minúty

  var PLAN = [];
  for (var i = 0; i < Math.round(120 / 19); i++) PLAN.push(
    { type: "inhale", duration: 4, from: 0, to: 1 }, { type: "holdIn", duration: 7, from: 1, to: 1, hold: true }, { type: "exhale", duration: 8, from: 1, to: 0 });

  var s = { open: false, started: false, running: false, finished: false, index: 0, elapsed: 0 };
  var live = { fill: 0, progress: 0, index: 0, hold: false };
  var column = { names: [], index: 0, paused: false, alpha: 0 };

  function phase() { return PLAN[s.index]; }

  function enter(index) {
    if (index >= PLAN.length) { finish(); return; }
    s.index = index;
    s.elapsed = 0;
    if (s.running) Zvuk.phase(phase().type, phase().duration);      // preskočenie počas pauzy mlčí
    else Zvuk.stopBreath();
    show();
  }
  function begin() {
    s.started = true; s.finished = false; s.running = true;
    Zvuk.wake();
    saver(false);
    Meranie.session();
    enter(0);
  }
  function finish() {
    s.running = false; s.finished = true;
    Zvuk.stopBreath();
    Zvuk.finish();
    saver(true);
    Meranie.done();
    show();
  }
  function pause() { if (!s.running) return; s.running = false; Zvuk.stopBreath(); saver(true); show(); }
  function resume() { if (!s.started || s.running || s.finished) return; s.running = true; saver(false); Meranie.skip(); if (!s.elapsed) Zvuk.phase(phase().type, phase().duration); show(); }
  function close() { s.open = s.started = s.running = s.finished = false; Zvuk.stopBreath(); saver(true); go("home"); }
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

  // MARK: Zvuk: nahrávka dychu natiahnutá na dĺžku fázy (pripravuje zostav.py) a záver s kvapkou

  var Zvuk = (function () {
    var context = null, buffers = {}, breath = null, state = "nepripravený";
    function bytes(uri) {
      var text = atob(uri.slice(uri.indexOf(",") + 1)), out = new Uint8Array(text.length);
      for (var i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
      return out.buffer;
    }
    function prepare() {
      var Kind = window.AudioContext || window.webkitAudioContext;
      if (!Kind) { state = "chýba"; return; }
      context = new Kind();
      Promise.all(["inhale", "exhale", "finish"].map(function (name) {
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
      try { b.source.stop(now + 0.12); } catch (e) { /* už dohral */ }
    }
    return {
      prepare: prepare, stopBreath: stopBreath,
      wake: function () { if (context && context.state !== "running") context.resume(); },
      phase: function (type, duration) { stopBreath(); if (type !== "holdIn") breath = play(type, duration, 0.9, 0.5, 0.7); },
      finish: function () { play("finish", 99, 0.3, 0, 0); },
      state: function () { return state + (context ? ", " + context.state : ""); }
    };
  })();

  /** Šetrič obrazovky počas cvičenia nesmie zasiahnuť. */
  function saver(on) {
    try { webapis.appcommon.setScreenSaver(on ? webapis.appcommon.AppCommonScreenSaverState.SCREEN_SAVER_ON : webapis.appcommon.AppCommonScreenSaverState.SCREEN_SAVER_OFF); } catch (e) { /* prehliadač */ }
  }

  // MARK: Obrazovky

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
    var now = !s.started ? 0 : s.finished ? 3 : s.running ? 1 : 2;      // pred štartom, beží, pauza, koniec
    var moving = now === 1 || now === 2;
    column.index = s.index; column.paused = now === 2;
    set($("count"), !moving, "hidden"); set($("status"), !moving, "hidden"); set($("message"), moving, "hidden");
    words($("hints"), !moving ? "" : tidy(now === 2 ? T.paused : { inhale: T.hintInhale, holdIn: T.hintHoldIn, exhale: T.hintExhale }[phase().type]));
    words($("footer"), tidy(moving && phase().hold ? T.release : T.free));
    if (now === stage) return;
    stage = now;
    set($("controls"), now === 1, "hidden");
    set($("controls").querySelector(".tip"), now !== 0, "gone");
    if (!moving) {
      $("message").querySelector("h2").textContent = now === 3 ? T.finished : T.name;
      $("message").querySelector(".info").textContent = tidy(now === 3 ? T.done : T.rounds + ": 1\u00A0 · \u00A02\u00A0" + T.min);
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

  /** Dlhší preklad sa zmenší, aby ostal na jednom riadku. */
  function fit(element, size) {
    element.style.fontSize = size + "px";
    if (element.scrollWidth > 916) element.style.fontSize = Math.floor(size * 916 / element.scrollWidth) + "px";
  }

  function translate() {
    T = TEXTY[lang];
    document.documentElement.lang = lang === "pt" ? "pt-BR" : lang;
    [].forEach.call(document.querySelectorAll("[data-t]"), function (e) { e.textContent = tidy(T[e.getAttribute("data-t")]); });
    $("status").textContent = T.name + "\u00A0 · \u00A0" + T.round + " 1 / 1";
    $("language").textContent = LANGS[lang];
    $("enter").innerHTML = ICON + "<span></span>";
    $("enter").lastChild.textContent = T.start;
    var names = { inhale: T.inhale, holdIn: T.holdIn, exhale: T.exhale };
    column.names = PLAN.map(function (p) { return names[p.type]; });
    return [T.inhale, T.holdIn, T.exhale];
  }
  function nextLanguage() {
    var all = Object.keys(LANGS);
    lang = all[(all.indexOf(lang) + 1) % all.length];
    Obraz.labels(translate(), family);
    $("hints").style.top = Math.round(Obraz.hintY()) + "px";
    title();
  }

  var screen = "", lastHome = null;
  function go(name) {
    screen = name;
    set($("home"), name === "home"); set($("session"), name === "session"); set($("gate"), name === "gate");
    if (name === "home") { stage = -1; title(); focus(lastHome || $("open")); }
    if (name === "session") { stage = -1; show(); }
    if (name === "gate") focus($("enter"));
  }
  function title() {
    var h = new Date().getHours();
    $("title").textContent = tidy(h >= 5 && h < 11 ? T.morning : h >= 11 && h < 18 ? T.day : T.evening);
  }

  // MARK: Ovládač

  var focused = null;
  function focus(button) {
    if (focused) focused.classList.remove("focus");
    focused = button || null;
    if (!focused) return;
    focused.classList.add("focus");
    if (screen === "home") lastHome = focused;
  }
  function buttons() { var box = screen === "home" ? $("home") : screen === "session" ? $("controls") : null; return box && !box.classList.contains("hidden") ? [].slice.call(box.querySelectorAll("button")) : []; }

  /** Najbližšie tlačidlo v smere šípky. */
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
  /** Stred ovládača. Prehliadač televízora posiela pri jednom stlačení kláves aj kliknutie, preto krátka poistka. */
  function press(button, pointer) {
    var now = performance.now();
    if (now - last < 300) return;
    last = now;
    Zvuk.wake();
    if (screen === "gate") { enterFromGate(); return; }
    if (skipIntro()) return;
    if (screen === "session" && s.running) { pause(); return; }
    var b = button || (pointer ? null : focused);      // klik mimo tlačidla nič nespustí
    if (!b) return;
    focus(b);
    if (b.action) b.action(); else if (b.id === "open") { s.open = true; go("session"); if (!onTv) history.pushState(1, ""); }
    else if (b.id === "language") nextLanguage();
    else if (b.id === "measure") TEST.toggle();
  }

  /** Späť: bežiace cvičenie najprv pozastaví, druhýkrát ukončí. */
  function back() {
    if (skipIntro()) return true;
    if (screen !== "session") return false;
    if (s.running) pause(); else close();
    return true;
  }

  document.addEventListener("keydown", function (e) {
    var k = e.keyCode;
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
  document.addEventListener("visibilitychange", function () { if (document.hidden) pause(); else Meranie.skip(); });
  if (onTv) try { ["MediaPlayPause", "MediaPlay", "MediaPause"].forEach(function (k) { tizen.tvinputdevice.registerKey(k); }); } catch (e) { /* bez nich funguje stred */ }

  // MARK: Úvod

  var introFrom = -1, leaveFrom = -1, leaveLength = 1, clock = 0, homeAt = 0;
  function intro() {
    introFrom = clock; leaveFrom = -1;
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

  // MARK: Plynulosť: pomalší televízor dostane menej jemný obraz, pohyb je dôležitejší než jemnosť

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
        if (TEST) TEST.report("priebeh", stats(recent), Zvuk.state());
        tested = 0; recent = [];
      },
      done: function () { if (TEST) TEST.report("cvičenie", stats(all), Zvuk.state()); },
      quality: function () { return quality; }
    };
  })();

  // MARK: Štart a snímka

  function resize() {
    var page = document.documentElement, w = page.clientWidth, h = page.clientHeight,      // innerWidth telefón pri širokom obsahu zväčší
       turned = h > w * 1.2, k = turned ? Math.min(h / 1920, w / 1080) : Math.min(w / 1920, h / 1080), c = $("obraz"), q = Meranie.quality();
    $("stage").style.transform = turned ? "translate(" + (w + 1080 * k) / 2 + "px," + (h - 1920 * k) / 2 + "px) rotate(90deg) scale(" + k + ")"
      : "translate(" + (w - 1920 * k) / 2 + "px," + (h - 1080 * k) / 2 + "px) scale(" + k + ")";
    if (c.width !== Math.round(1920 * q)) { c.width = Math.round(1920 * q); c.height = Math.round(1080 * q); }
  }
  window.addEventListener("resize", resize);

  var input = { dt: 0, session: false, live: null, column: null, introTime: -1, introOut: 0 }, before = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    var ms = before ? now - before : 0, dt = Math.min(ms / 1000, 0.25), at = performance.now();
    before = now;
    clock += dt;
    input.dt = dt;
    input.live = tick(dt);
    input.session = s.open;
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
      if (onTv) intro(); else go("gate");
      if (TEST && query.has("rovno")) { s.open = true; go("session"); }      // skúšanie na Macu
    }).catch(fail);
  } catch (e) { fail(e); }
  if (TEST && query.has("rovno")) window.skuska = { s: s, enter: enter, begin: begin, pause: pause, plan: PLAN, obraz: Obraz };
})();
