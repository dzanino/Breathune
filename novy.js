/* Nálada stránky podľa dennej doby, rovnako ako v appke: ráno Úsvit, cez deň Tichá kniha,
   večer Matné sklo. Voľba návštevníka sa pamätá len v jeho prehliadači, nič sa neodosiela.
   Tri bodky v hlavičke náladu pripnú, druhé ťuknutie na tú istú ju vráti na dennú dobu. */
(function () {
  var KEY = 'breathune-mood', root = document.documentElement;
  var BAR = { dawn: '#22295A', book: '#ECEEE9', glass: '#0A2D31' };
  function auto() {
    var h = new Date().getHours();
    return h >= 5 && h < 11 ? 'dawn' : h >= 11 && h < 18 ? 'book' : 'glass';
  }
  function saved() {
    try { var v = localStorage.getItem(KEY); return BAR[v] ? v : null; } catch (e) { return null; }
  }
  function apply(pick) {
    var mood = pick || auto();
    root.setAttribute('data-mood', mood);
    var buttons = document.querySelectorAll('[data-set-mood]');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute('aria-pressed', String(buttons[i].getAttribute('data-set-mood') === pick));
    }
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var j = 0; j < metas.length; j++) metas[j].setAttribute('content', BAR[mood]);
  }
  apply(saved());
  document.addEventListener('DOMContentLoaded', function () {
    apply(saved());
    if (/Android/i.test(navigator.userAgent)) root.classList.add('android');
    document.addEventListener('click', function (e) {
      var t = e.target;
      var b = t.closest && t.closest('[data-set-mood]');
      if (b) {
        var pick = b.getAttribute('data-set-mood');
        if (pick === saved()) pick = null;
        try { pick ? localStorage.setItem(KEY, pick) : localStorage.removeItem(KEY); } catch (err) {}
        apply(pick);
        return;
      }
      // Zoznam jazykov sa zavrie ťuknutím mimo neho alebo po výbere jazyka.
      var open = document.querySelectorAll('details.lang[open]');
      var jazyk = t.closest && t.closest('[data-set]');
      for (var i = 0; i < open.length; i++) if (jazyk || !open[i].contains(t)) open[i].removeAttribute('open');
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      var open = document.querySelectorAll('details.lang[open]');
      for (var i = 0; i < open.length; i++) open[i].removeAttribute('open');
    });
  });
})();

/* Úvod: videá bežia, len keď ich vidno, a nikdy pri zapnutom Obmedziť pohyb. Ťuknutie video zastaví aj pustí.
   Ukážky nahrávok sa stiahnu až po ťuknutí a hrá vždy len jedna. */
document.addEventListener('DOMContentLoaded', function () {
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches;
  Array.prototype.forEach.call(document.querySelectorAll('.vid'), function (btn) {
    var v = btn.querySelector('video'), stopped = calm;
    if (!v) return;
    var play = function () { v.muted = true; var p = v.play(); if (p && p.catch) p.catch(function () {}); };
    v.addEventListener('play', function () { btn.classList.add('on'); });
    v.addEventListener('pause', function () { btn.classList.remove('on'); });
    btn.addEventListener('click', function () { if (v.paused) { stopped = false; play(); } else { stopped = true; v.pause(); } });
    if ('IntersectionObserver' in window) new IntersectionObserver(function (e) {
      if (!e[e.length - 1].isIntersecting) v.pause(); else if (!stopped) play();
    }, { threshold: .35 }).observe(v);
  });
  // Odkaz priamo na otázku (napríklad /support/#tv) ju rovno rozbalí.
  function otvor() {
    var d = location.hash.length > 1 && document.getElementById(location.hash.slice(1));
    if (d && d.tagName === 'DETAILS') { d.open = true; d.scrollIntoView(); }
  }
  otvor(); window.addEventListener('hashchange', otvor);
  var a = null, cur = null;
  function off() { if (cur) { cur.setAttribute('aria-pressed', 'false'); cur.style.removeProperty('--p'); } if (a) a.pause(); cur = null; }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.snd'); if (!b) return;
    var same = b === cur; off(); if (same) return;
    if (!a) {
      a = new Audio();
      a.addEventListener('ended', off);
      a.addEventListener('timeupdate', function () { if (cur && a.duration) cur.style.setProperty('--p', a.currentTime / a.duration); });
    }
    cur = b; b.setAttribute('aria-pressed', 'true');
    a.src = '/assets/zvuk/' + b.getAttribute('data-snd') + '.m4a?v=1';
    var p = a.play(); if (p && p.catch) p.catch(function () { if (cur === b) off(); });
  });
});
