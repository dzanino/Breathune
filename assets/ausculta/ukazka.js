/* Ukážka na stránkach Ausculta: prehrá ozvy srdca a posúva krivku presne podľa času zvuku. */
(function () {
  var f = document.querySelector('.ozvy'); if (!f || !window.Audio) return;
  var b = f.querySelector('.ozvy-btn'), o = f.querySelector('.ozvy-okno'), k = f.querySelector('.k'), a = null, r = 0, PX = 150;
  f.classList.add('ozvy-ok');
  function kresli() {
    var p = a.currentTime * PX; k.setAttribute('transform', 'translate(' + p.toFixed(1) + ' 0)');
    o.scrollLeft = p - o.clientWidth / 2;
    if (!a.paused) r = requestAnimationFrame(kresli);
  }
  function stop() {
    cancelAnimationFrame(r); if (a) a.pause();
    f.removeAttribute('data-hra'); b.setAttribute('aria-pressed', 'false'); b.lastChild.textContent = b.getAttribute('data-hraj');
  }
  b.addEventListener('click', function () {
    if (f.hasAttribute('data-hra')) return stop();
    if (!a) { a = new Audio('/assets/ausculta/ozvy-srdca.wav?v=1'); a.addEventListener('ended', stop); a.addEventListener('playing', function () { cancelAnimationFrame(r); kresli(); }); }
    a.currentTime = 0; f.setAttribute('data-hra', ''); b.setAttribute('aria-pressed', 'true'); b.lastChild.textContent = b.getAttribute('data-stop');
    var p = a.play(); if (p && p.catch) p.catch(stop);
  });
  document.addEventListener('visibilitychange', function () { if (document.hidden && f.hasAttribute('data-hra')) stop(); });
})();
