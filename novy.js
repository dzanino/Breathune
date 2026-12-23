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
