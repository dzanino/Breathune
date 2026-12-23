// Zimné okno: námraza v rohoch, vločky a vetvička. Zmizne po 31. 12. 2026 o 23:59
(function () {
  var hlava = document.querySelector('.hero,.page-head,.sc-hero');
  if (!hlava) return;
  // Námraza rastie z rohu ako papradie, vždy rovnaká (vlastný generátor čísel)
  var n = 7;
  function nah() { n = (n * 16807) % 2147483647; return n / 2147483647; }
  function list(x, y, uhol, dlzka, hlbka, von) {
    var d = 'M' + x.toFixed(1) + ' ' + y.toFixed(1), krok = dlzka / 9, i, s = 1;
    var vetvy = [];
    for (i = 0; i < 9; i++) {
      uhol += (nah() - .5) * .16;
      x += Math.cos(uhol) * krok; y += Math.sin(uhol) * krok;
      d += 'L' + x.toFixed(1) + ' ' + y.toFixed(1);
      if (hlbka && i < 8) { vetvy.push([x, y, uhol + s * 1.03, dlzka * (.36 - i * .026)]); vetvy.push([x, y, uhol - s * 1.03, dlzka * (.33 - i * .026)]); s = -s; }
    }
    von[hlbka].push(d);
    vetvy.forEach(function (v) { list(v[0], v[1], v[2], v[3], hlbka - 1, von); });
  }
  var von = [[], [], []];
  [[.12, 250], [.42, 215], [.78, 235], [1.12, 185], [1.44, 215]].forEach(function (u) { list(-4, -4, u[0], u[1], 2, von); });
  function roh(trieda) {
    return '<svg class="mraz ' + trieda + '" viewBox="0 0 270 270"><path d="' + von[2].join('') + '" stroke-width="1.5"/><path d="' + von[1].join('') + '" stroke-width=".9"/><path d="' + von[0].join('') + '" stroke-width=".5"/></svg>';
  }
  function vlocka(x, y, r, c) {
    var d = '', i, a, b;
    for (i = 0; i < 6; i++) {
      a = i * Math.PI / 3;
      d += 'M0 0L' + (Math.cos(a) * 10).toFixed(2) + ' ' + (Math.sin(a) * 10).toFixed(2);
      [4.5, 7].forEach(function (k) {
        [-1, 1].forEach(function (z) {
          b = a + z * Math.PI / 3;
          d += 'M' + (Math.cos(a) * k).toFixed(2) + ' ' + (Math.sin(a) * k).toFixed(2) + 'l' + (Math.cos(b) * 2.8).toFixed(2) + ' ' + (Math.sin(b) * 2.8).toFixed(2);
        });
      });
    }
    return '<svg class="vl v' + c + '" viewBox="-11 -11 22 22" style="left:' + x + '%;top:' + y + '%;width:' + r + 'px"><path d="' + d + '"/></svg>';
  }
  function ihly(x1, y1, x2, y2, pocet, dl) {
    var d = 'M' + x1 + ' ' + y1 + 'L' + x2 + ' ' + y2, i, t, u = Math.atan2(y2 - y1, x2 - x1), px, py, l;
    for (i = 0; i <= pocet; i++) {
      t = i / pocet; px = x1 + (x2 - x1) * t; py = y1 + (y2 - y1) * t; l = dl * (1 - t * .55);
      [-1, 1].forEach(function (z) { var a = u + z * .72; d += 'M' + px.toFixed(1) + ' ' + py.toFixed(1) + 'l' + (Math.cos(a) * l).toFixed(1) + ' ' + (Math.sin(a) * l).toFixed(1); });
    }
    return d;
  }
  var vetva = '<svg class="vetva" viewBox="0 0 190 150"><g fill="none" stroke-linecap="round" stroke-width="2.2">' +
    '<path class="i2" d="' + ihly(188, 4, 70, 58, 24, 21) + '"/><path class="i1" d="' + ihly(188, 0, 22, 22, 30, 21) + '"/><path class="i2" d="' + ihly(150, 14, 118, 74, 13, 17) + '"/></g>' +
    '<g class="gula"><path d="M84 46V88" stroke="#B98A2E" stroke-width="1.2"/><rect x="80" y="86" width="8" height="6" rx="1.5" fill="#C99A3B"/><circle cx="84" cy="107" r="16" fill="#B3363B"/><path d="M69 103q15 7 30 0M69.5 111q14.5 7 29 0" fill="none" stroke="#F2D08A" stroke-width="1.6"/><path d="M75 99a12 12 0 0 1 6-4" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="2.2" stroke-linecap="round"/></g></svg>';
  var css = document.createElement('style');
  css.textContent = '.hero,.page-head,.sc-hero{position:relative}.hero>.wrap,.page-head>.wrap,.sc-hero>.wide{position:relative;z-index:1}' +
    '.zima{--lad:#7FA3AE;--ihla1:#3F6F4A;--ihla2:#2F5839;position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:0}' +
    ':root[data-mood="glass"] .zima{--lad:#BFE6E4;--ihla1:#4F9A78;--ihla2:#2F6F58}:root[data-mood="dawn"] .zima{--lad:#E6E4FF;--ihla1:#7FB08C;--ihla2:#558766}' +
    '@media (prefers-color-scheme:dark){:root:not([data-mood]) .zima{--lad:#BFE6E4;--ihla1:#4F9A78;--ihla2:#2F6F58}}' +
    '.zima::before{content:"";position:absolute;inset:0;background:radial-gradient(420px 260px at 0 0,color-mix(in srgb,var(--lad) 26%,transparent),transparent 72%),radial-gradient(420px 260px at 100% 0,color-mix(in srgb,var(--lad) 26%,transparent),transparent 72%)}' +
    '.mraz{position:absolute;top:0;width:clamp(104px,15vw,230px);height:auto;fill:none;stroke:var(--lad);stroke-linecap:round;opacity:.62;animation:nadych 12s ease-in-out infinite}' +
    '.ml{left:0}.mp{right:0;transform:scaleX(-1)}@keyframes nadych{0%,100%{opacity:.42}33%,50%{opacity:.72}}' +
    '.vl{position:absolute;height:auto;fill:none;stroke:var(--lad);stroke-width:1.1;stroke-linecap:round;opacity:.6}' +
    '.vetva{position:absolute;top:0;right:max(0px,calc(50% - 640px));width:clamp(112px,14vw,176px);height:auto;overflow:visible}.i1{stroke:var(--ihla1)}.i2{stroke:var(--ihla2)}' +
    '.gula{transform-origin:84px 46px;animation:kyv 12s ease-in-out infinite}@keyframes kyv{0%,100%{transform:rotate(-3deg)}50%{transform:rotate(3deg)}}' +
    '@media (max-width:700px){.vl{display:none}.page-head .vetva,.sc-hero .vetva{width:92px}}' +
    '@media (prefers-reduced-motion:reduce){.mraz,.gula{animation:none}}';
  document.head.appendChild(css);
  var z = document.createElement('div');
  z.className = 'zima'; z.setAttribute('aria-hidden', 'true');
  z.innerHTML = roh('ml') + roh('mp') + vlocka(47, 9, 20, 1) + vlocka(91, 62, 26, 2) + vlocka(3, 66, 24, 3) + vlocka(55, 82, 16, 4) + vlocka(72, 6, 14, 5) + vetva;
  hlava.insertBefore(z, hlava.firstChild);
})();
