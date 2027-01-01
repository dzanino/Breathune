/*! © 2026-2027 Ján Šikuta, breathune.eu. Všetky práva vyhradené. All rights reserved. */
var Obraz = (function () {
  "use strict";
  var W = 1920, H = 1080, STRIDE = 16, SOLID = 1000, EDGE = 1.6, PI = Math.PI;
  var MESH = 0, GLOW = 1, OVAL = 2, SPRITE = 3;
  var sin = Math.sin, cos = Math.cos, abs = Math.abs, min = Math.min, max = Math.max, exp = Math.exp, floor = Math.floor, sqrt = Math.sqrt;
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function mix(a, b, k) { return a + (b - a) * k; }
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function wrap(x) { return x - floor(x); }
  var VARY = "varying vec2 q; varying vec4 a; varying vec4 b; varying vec4 p; varying vec2 n;\n";
  var VERTEX = "attribute vec2 aPos; attribute vec2 aQ; attribute vec4 aA; attribute vec4 aB; attribute vec4 aP;\n" +
    "uniform vec2 uSize; uniform float uNoise;\n" + VARY +
    "void main() {\n" +
    "  gl_Position = vec4(aPos.x / uSize.x * 2.0 - 1.0, 1.0 - aPos.y / uSize.y * 2.0, 0.0, 1.0);\n" +
    "  q = aQ; a = aA; b = aB; p = aP; n = aPos * uNoise;\n}";
  var HEAD = "#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n" + VARY +
    "uniform sampler2D uTex; uniform sampler2D uGrainTex; uniform float uScale; uniform float uGrain;\n" +
    "vec4 pre(vec4 c) { return vec4(c.rgb * c.a, c.a); }\n" +
    "vec4 grain(vec4 c) { return vec4(c.rgb + (texture2D(uGrainTex, n).r - 0.5) * uGrain, c.a); }\n";
  var FRAGMENT = [
    "void main() { gl_FragColor = grain(a * clamp((p.y - abs(p.x)) * uScale + 0.5, 0.0, 1.0)); }",
    "void main() {\n float r = length(q); vec4 c;\n" +
    " if (p.y > 0.0) { c = r < p.y ? mix(a, b, r / p.y) : vec4(b.rgb, b.a * max(0.0, 1.0 - (r - p.y) / (1.0 - p.y))); }\n" +
    " else { float g = max(0.0, 1.0 - r); c = vec4(a.rgb, a.a * mix(g, g * g * (3.0 - 2.0 * g), p.x)); }\n" +
    " gl_FragColor = grain(pre(c));\n}",
    "float ellipse(vec2 l, vec2 r) { float k = length(l / r); return k * (k - 1.0) / max(length(l / (r * r)), 0.0002); }\n" +
    "void main() { float d = ellipse(q, p.xy - p.z); gl_FragColor = pre(vec4(a.rgb, a.a * (1.0 - smoothstep(-p.z, p.z, d)))); }",
    "void main() { gl_FragColor = texture2D(uTex, q) * a; }"
  ];
  var SPREAD = "void main() { vec4 g = texture2D(uGrainTex, n); gl_FragColor = vec4(texture2D(uTex, q).rgb + (g.r + g.a - 1.0) * uGrain, 1.0); }";
  var gl = null, webgl2 = false;
  var NAMES = ["aPos", "aQ", "aA", "aB", "aP"], PARTS = [2, 2, 4, 4, 4];
  function program(fragment) {
    var id = gl.createProgram();
    [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, HEAD + fragment]].forEach(function (x) {
      var s = gl.createShader(x[0]);
      gl.shaderSource(s, x[1]);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error("shader: " + gl.getShaderInfoLog(s));
      gl.attachShader(id, s);
    });
    NAMES.forEach(function (name, i) { gl.bindAttribLocation(id, i, name); });
    gl.linkProgram(id);
    if (!gl.getProgramParameter(id, gl.LINK_STATUS)) throw new Error("program: " + gl.getProgramInfoLog(id));
    gl.useProgram(id);
    gl.uniform1i(gl.getUniformLocation(id, "uTex"), 0);
    gl.uniform1i(gl.getUniformLocation(id, "uGrainTex"), 1);
    return { id: id, size: gl.getUniformLocation(id, "uSize"), noise: gl.getUniformLocation(id, "uNoise"),
      scale: gl.getUniformLocation(id, "uScale"), grain: gl.getUniformLocation(id, "uGrain") };
  }
  function Batch(capacity) {
    this.d = new Float32Array(capacity * STRIDE);
    this.at = 0;
    this.ink = new Int32Array(96); this.start = new Int32Array(96); this.tex = new Array(96); this.runs = 0;
    this.ar = this.ag = this.ab = this.aa = this.br = this.bg = this.bb = this.ba = 0;
    this.p0 = this.p1 = this.p2 = this.p3 = 0;
    this.vbo = gl.createBuffer();
  }
  Batch.prototype = {
    begin: function () { this.at = 0; this.runs = 0; },
    a: function (r, g, b, a) { this.ar = r; this.ag = g; this.ab = b; this.aa = a; },
    b: function (r, g, b, a) { this.br = r; this.bg = g; this.bb = b; this.ba = a; },
    p: function (x, y, z, w) { this.p0 = x; this.p1 = y; this.p2 = z; this.p3 = w; },
    use: function (ink, tex) {
      var r = this.runs;
      if (r > 0 && this.ink[r - 1] === ink && this.tex[r - 1] === tex) return;
      if (r === 96) return;
      this.ink[r] = ink; this.tex[r] = tex; this.start[r] = this.at / STRIDE; this.runs++;
    },
    v: function (x, y, u, w) {
      var d = this.d, i = this.at;
      if (i + STRIDE > d.length) return;
      d[i] = x; d[i + 1] = y; d[i + 2] = u; d[i + 3] = w;
      d[i + 4] = this.ar; d[i + 5] = this.ag; d[i + 6] = this.ab; d[i + 7] = this.aa;
      d[i + 8] = this.br; d[i + 9] = this.bg; d[i + 10] = this.bb; d[i + 11] = this.ba;
      d[i + 12] = this.p0; d[i + 13] = this.p1; d[i + 14] = this.p2; d[i + 15] = this.p3;
      this.at = i + STRIDE;
    },
    quad: function (x, y, hw, hh, co, si, u0, v0, u1, v1) {
      var ax = hw * co, ay = hw * si, bx = -hh * si, by = hh * co;
      this.v(x - ax - bx, y - ay - by, u0, v0); this.v(x + ax - bx, y + ay - by, u1, v0); this.v(x - ax + bx, y - ay + by, u0, v1);
      this.v(x + ax - bx, y + ay - by, u1, v0); this.v(x + ax + bx, y + ay + by, u1, v1); this.v(x - ax + bx, y - ay + by, u0, v1);
    },
    draw: function () {
      if (!this.runs || !this.at) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, this.d.subarray(0, this.at), gl.STREAM_DRAW);
      for (var i = 0, offset = 0; i < 5; offset += PARTS[i++]) gl.vertexAttribPointer(i, PARTS[i], gl.FLOAT, false, STRIDE * 4, offset * 4);
      gl.activeTexture(gl.TEXTURE0);
      for (i = 0; i < this.runs; i++) {
        var count = (i + 1 < this.runs ? this.start[i + 1] : this.at / STRIDE) - this.start[i];
        if (count <= 0) continue;
        gl.useProgram(programs[this.ink[i]].id);
        if (this.tex[i]) gl.bindTexture(gl.TEXTURE_2D, this.tex[i]);
        gl.drawArrays(gl.TRIANGLES, this.start[i], count);
      }
    }
  };
  var programs, spread, noise, canvas = null, soft, sharp, introBatch, whole, tex = {};
  var CIRCLE = 96, COS = new Float32Array(97), SIN = new Float32Array(97);
  for (var c = 0; c <= CIRCLE; c++) { COS[c] = cos(2 * PI * c / CIRCLE); SIN[c] = sin(2 * PI * c / CIRCLE); }
  function texture(filter, small, wrapping) {
    var id = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, id);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapping);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapping);
    return id;
  }
  function picture(source, mips) {
    var id = texture(gl.LINEAR, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    return id;
  }
  function grainTexture() {
    var id = texture(gl.NEAREST, gl.NEAREST, gl.REPEAT), bytes = new Uint8Array(64 * 64 * 2), seed = 7;
    for (var i = 0; i < bytes.length; i++) { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; bytes[i] = seed >>> 23; }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE_ALPHA, 64, 64, 0, gl.LUMINANCE_ALPHA, gl.UNSIGNED_BYTE, bytes);
    return id;
  }
  function softCanvas(width, height) {
    function make(inner, type) {
      var t = texture(gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE), frame = gl.createFramebuffer();
      while (gl.getError() !== gl.NO_ERROR);
      gl.texImage2D(gl.TEXTURE_2D, 0, inner, width, height, 0, gl.RGBA, type, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      var ok = gl.getError() === gl.NO_ERROR && gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return ok ? { texture: t, frame: frame, width: width, height: height, fine: type !== gl.UNSIGNED_BYTE } : null;
    }
    var made = null;
    if (webgl2) {
      if (gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float")) made = make(gl.RGBA16F, gl.HALF_FLOAT);
    } else {
      var half = gl.getExtension("OES_texture_half_float");
      if (half && gl.getExtension("OES_texture_half_float_linear") && gl.getExtension("EXT_color_buffer_half_float")) made = make(gl.RGBA, half.HALF_FLOAT_OES);
    }
    return made || make(gl.RGBA, gl.UNSIGNED_BYTE);
  }
  function dice(seed, count) {
    var s = BigInt(seed), out = [];
    for (var i = 0; i < count; i++) {
      s = BigInt.asUintN(64, s * BigInt("6364136223846793005") + BigInt("1442695040888963407"));
      out.push(Number((s >> BigInt(33)) & BigInt(0xFFFF)) / 65535);
    }
    return out;
  }
  function draws(seed, count, ranges, skip) {
    var d = dice(seed, (skip || 0) + count * ranges.length), at = skip || 0, list = [];
    for (var i = 0; i < count; i++) list.push(ranges.map(function (r) { return r ? r[0] + (r[1] - r[0]) * d[at++] : d[at++]; }));
    return list;
  }
  var HAZE = draws(606, 10, [0, 0, 0, 0, [0.050, 0.105], [0.05, 0.12], 0]);
  var DROPS = draws(8723, 84, [0, 0, 0, 0]);
  var RUNS = draws(8723, 6, [[0.06, 0.94], [0.04, 0.66], [40, 170], [2.4, 4.4]], 84 * 4);
  var GLINTS = draws(9090, 18, [0, 0, [0.5, 1.1], [0.004, 0.011]]);
  var CRYSTALS = draws(20260619, 30, [0, 0, 0, [0.012, 0.034], 0, [0.35, 0.75]]);
  var FLAKES = draws(1224, 26, [0, 0, 0, 0, 0]);
  var CALM = 9.0, INTRO_LENGTH = 3.6;
  var f = { cx: W / 2, cy: H / 2, unit: H * 0.62, stage: 0, fill: 0.5, hold: 0, progress: 0, ring: 0, lastRing: 0, time: 0, fog: 0, frost: 0, top: [0.10, 0.40, 0.46], bottom: [0.03, 0.12, 0.18] };
  var clock = 0, active = 0, sessionFill = 0, index = -1, appear = 0;
  var FIGURE_X = 486, FIGURE_Y = 540, FIGURE_UNIT = 864;
  function resetClock() { clock = (Math.floor(Math.random() * 400) + 12 + 0.5) * CALM - INTRO_LENGTH; }
  function ease(v, target, rate, dt) { return v + (target - v) * (1 - exp(-dt * rate)); }
  var theme = "dew", leaving = null, arrive = 1;
  function setTheme(name) { if (name === theme) return; leaving = theme; theme = name; arrive = 0; }
  var wasHold = false, fogScale = 1, holdStart = -1;
  function fog(hold) {
    var clear = 1 - f.fill;
    if (hold !== wasHold) {
      if (hold) holdStart = max(0, clear * fogScale);
      else { fogScale = clear > 0.05 ? min(1, (holdStart < 0 ? 1 : holdStart) * 0.56 / clear) : 1; holdStart = -1; }
      wasHold = hold;
    }
    var p = f.progress;
    f.fog = hold && holdStart >= 0 ? max(0, holdStart * (1 - 0.42 * p) + (0.05 * sin(p * 6.3) + 0.03 * sin(p * 11)) * holdStart) : max(0, clear * fogScale);
    if (f.fill > 0.95) fogScale = 1;
  }
  function step(dt, session, live, visible, tint) {
    clock += dt;
    if (visible) appear = min(1, appear + dt / 0.7);
    f.stage = ease(f.stage, session ? 1 : 0, 3.2, dt);
    f.cx = W / 2 + (FIGURE_X - W / 2) * f.stage;
    f.cy = H / 2 + (FIGURE_Y - H / 2) * f.stage;
    f.unit = H * 0.62 + (FIGURE_UNIT - H * 0.62) * f.stage;
    f.time = clock;
    var calm = 0.5 - 0.5 * cos(clock / CALM * 2 * PI);
    active = clamp(active + (live ? dt / 0.9 : -dt / 1.8), 0, 1);
    if (live) {
      sessionFill = live.fill; f.progress = live.progress;
      if (live.index !== index) { f.lastRing = index >= 0 ? 1 : 0; index = live.index; }
    } else if (index >= 0) { f.lastRing = 0; index = -1; }
    var k = active * active * (3 - 2 * active);
    f.fill = clamp(calm + (sessionFill - calm) * k, 0, 1);
    f.ring = live ? max(k, f.ring - dt / 0.35) : max(0, f.ring - dt / 0.35);
    f.lastRing = max(0, f.lastRing - dt / 0.45);
    f.hold = ease(f.hold, live && live.hold ? 1 : 0, 7, dt);
    for (var i = 0; i < 3; i++) { f.top[i] = ease(f.top[i], tint[0][i], 2.5, dt); f.bottom[i] = ease(f.bottom[i], tint[1][i], 2.5, dt); }
    arrive = min(1, arrive + dt / 1.1);
    if (arrive >= 1) leaving = null;
    fog(!!(live && live.hold));
    f.frost += (f.fog - f.frost) * (1 - Math.pow(1 - (f.fog > f.frost ? 0.35 : 0.08), dt * 30));
  }
  var COLORS = { dew: [0.14, 0.60, 0.64, 0.18, 0.66, 0.54, 0.22, 0.72, 0.74, 0.30, 0.74, 0.62], winter: [0.62, 0.76, 0.88, 0.74, 0.84, 0.92, 0.52, 0.64, 0.78, 0.86, 0.92, 0.97] };
  var P = COLORS.dew, fade = 1;
  function glow(out, x, y, rx, ry, angle, r, g, b, alpha, softness, r2, g2, b2, alpha2, mid) {
    out.use(GLOW, null);
    out.a(r, g, b, alpha * fade);
    out.b(r2 || 0, g2 || 0, b2 || 0, (alpha2 || 0) * fade);
    out.p(softness, mid || 0, 0, 0);
    out.quad(x, y, rx, ry, angle ? cos(angle) : 1, angle ? sin(angle) : 0, -1, -1, 1, 1);
  }
  function oval(x, y, hw, hh, r, g, b, alpha, softness) {
    sharp.use(OVAL, null);
    sharp.a(r, g, b, alpha * fade);
    sharp.p(hw, hh, softness, 0);
    sharp.quad(x, y, hw, hh, 1, 0, -hw, -hh, hw, hh);
  }
  function mesh(out, x, y, r, g, b, alpha) { var k = alpha * fade; out.a(r * k, g * k, b * k, k); out.v(x, y, 0, 0); }
  function sprite(cell, x, y, hw, hh, angle, alpha, light) {
    var l = light * alpha * fade, u = (cell % 4) / 4 + 0.5 / 1024, v = floor(cell / 4) / 2 + 0.5 / 512;
    sharp.use(SPRITE, tex.sprites);
    sharp.a(l, l, l, alpha * fade);
    sharp.quad(x, y, hw, hh, cos(angle), sin(angle), u, v, u + 0.25 - 1 / 1024, v + 0.5 - 1 / 512);
  }
  function arc(x, y, r, line, to, alpha) {
    sharp.use(MESH, null);
    var half = line / 2, out = half + EDGE, parts = max(1, floor(CIRCLE * to) + 1), white = alpha * fade;
    sharp.a(white, white, white, white);
    function point(s, c, side) { sharp.p(side * out, half, 0, 0); sharp.v(x + s * (r + side * out), y - c * (r + side * out), 0, 0); }
    var s0 = 0, c0 = 1;
    for (var i = 0; i < parts; i++) {
      var a1 = to * 2 * PI * (i + 1) / parts, s1 = sin(a1), c1 = cos(a1);
      point(s0, c0, 1); point(s1, c1, 1); point(s0, c0, -1);
      point(s0, c0, -1); point(s1, c1, 1); point(s1, c1, -1);
      s0 = s1; c0 = c1;
    }
    if (to < 1) {
      oval(x, y - r, half + 0.5, half + 0.5, 1, 1, 1, alpha * 0.8, 0.5);
      oval(x + sin(to * 2 * PI) * r, y - cos(to * 2 * PI) * r, half + 0.5, half + 0.5, 1, 1, 1, alpha * 0.8, 0.5);
    }
  }
  function wave(x, y, w, h, angle, ia, aa, ib, ba, line) {
    var co = cos(angle), si = sin(angle), half = line / 2, out = half + EDGE;
    var px0 = 0, py0 = 0, nx0 = 0, ny0 = 0, r0 = 0, g0 = 0, b0 = 0, a0 = 0;
    sharp.use(MESH, null);
    for (var i = 0; i <= CIRCLE; i++) {
      var c0 = COS[i], s0 = SIN[i], nx = c0 / w, ny = s0 / h, len = sqrt(nx * nx + ny * ny);
      nx /= len; ny /= len;
      var lx = c0 * w - nx * half, ly = s0 * h - ny * half;
      var t = i === CIRCLE ? 1 : wrap(Math.atan2(s0 * h, c0 * w) / (2 * PI)), m = 1 - abs(2 * t - 1);
      var a1 = (aa + (ba - aa) * m) * fade;
      var r1 = (P[ia] + (P[ib] - P[ia]) * m) * a1, g1 = (P[ia + 1] + (P[ib + 1] - P[ia + 1]) * m) * a1, b1 = (P[ia + 2] + (P[ib + 2] - P[ia + 2]) * m) * a1;
      var px = x + lx * co - ly * si, py = y + lx * si + ly * co, qx = nx * co - ny * si, qy = nx * si + ny * co;
      if (i > 0) {
        sharp.p(out, half, 0, 0); sharp.a(r0, g0, b0, a0); sharp.v(px0 + nx0 * out, py0 + ny0 * out, 0, 0);
        sharp.a(r1, g1, b1, a1); sharp.v(px + qx * out, py + qy * out, 0, 0);
        sharp.p(-out, half, 0, 0); sharp.a(r0, g0, b0, a0); sharp.v(px0 - nx0 * out, py0 - ny0 * out, 0, 0);
        sharp.v(px0 - nx0 * out, py0 - ny0 * out, 0, 0);
        sharp.p(out, half, 0, 0); sharp.a(r1, g1, b1, a1); sharp.v(px + qx * out, py + qy * out, 0, 0);
        sharp.p(-out, half, 0, 0); sharp.v(px - qx * out, py - qy * out, 0, 0);
      }
      px0 = px; py0 = py; nx0 = qx; ny0 = qy; r0 = r1; g0 = g1; b0 = b1; a0 = a1;
    }
  }
  var CORNERS = [0, 1, 2, 1, 3, 2];
  function band(out, x, y, r0, r1, step, a0, a1, e0, e1, half) {
    out.use(MESH, null);
    half = half || SOLID; e0 = e0 || 0; e1 = e1 || 0;
    var k0 = a0 * fade, k1 = a1 * fade;
    function point(i, r, k, e) { out.p(e, half, 0, 0); out.a(k, k, k, k); out.v(x + COS[i] * r, y + SIN[i] * r, 0, 0); }
    for (var i = 0; i < CIRCLE; i += step) {
      var j = i + step;
      point(i, r1, k1, e1); point(j, r1, k1, e1); point(i, r0, k0, e0);
      if (r0 > 0) { point(i, r0, k0, e0); point(j, r1, k1, e1); point(j, r0, k0, e0); }
    }
  }
  function vertical(top, a, bottom, b) {
    soft.use(MESH, null); soft.p(0, SOLID, 0, 0);
    for (var i = 0; i < 6; i++) {
      var k = CORNERS[i], low = k >> 1, c = low ? bottom : top;
      mesh(soft, k & 1 ? W : 0, low ? H : 0, c[0], c[1], c[2], low ? b : a);
    }
  }
  function tone(into, r, g, b) {
    var keep = 1 - f.fog * 0.22, gray = r * 0.213 + g * 0.715 + b * 0.072;
    into[0] = (gray + (r - gray) * keep) * 0.90; into[1] = (gray + (g - gray) * keep) * 0.90; into[2] = (gray + (b - gray) * keep) * 0.90;
  }
  var TOP = [0, 0, 0], BOTTOM = [0, 0, 0], C = [0, 0, 0];
  function blob(i, bx, by, scale, speed, phase) {
    var d = f.unit * scale, r = d * 0.56;
    tone(C, P[i], P[i + 1], P[i + 2]);
    glow(soft, f.cx + (bx + sin(f.time * speed + phase) * 0.10) * d, f.cy + (by + cos(f.time * speed * 0.8 + phase) * 0.10) * d, r, r, 0, C[0], C[1], C[2], 0.55, 0.6);
  }
  function backdrop() {
    tone(TOP, f.top[0], f.top[1], f.top[2]);
    tone(BOTTOM, f.bottom[0], f.bottom[1], f.bottom[2]);
    vertical(TOP, 1, BOTTOM, 1);
    blob(0, -0.22, -0.20, 0.75, 0.050, 0);
    blob(3, 0.24, 0.16, 0.65, 0.040, 1.7);
    blob(6, -0.12, 0.30, 0.70, 0.035, 3.1);
    blob(9, 0.18, -0.28, 0.55, 0.045, 4.6);
  }
  var SPOTS = [-0.06, -0.10, 0.48, 0.12, 0.10, 0.4, 0.46, 1.35, 0.75, -14, 0.10, 0.14, 0.40, 0.09, 0.13, 2.3, 0.36, 0.80, 1.30, 21,
    0.02, 0.30, 0.32, 0.15, 0.08, 4.1, 0.30, 1.50, 0.70, 7, -0.16, -0.28, 0.28, 0.11, 0.12, 5.6, 0.24, 0.90, 1.20, -31];
  var MISTS = [0.52, 0.56, 0.30, 0, 1, 0.80, 0.22, 0.28, 0.17, 1.7, 0.55, 0.90, 0.78, 0.24, 0.15, 3.1, 0.50, 0.72,
    0.20, 0.78, 0.16, 4.4, 0.55, 0.85, 0.80, 0.74, 0.18, 2.3, 0.60, 0.78, 0.50, 0.13, 0.13, 5.2, 0.45, 0.66];
  var HAZE_TOP = [0.20, 0.24, 0.26], HAZE_BOTTOM = [0.13, 0.17, 0.19];
  function glass() {
    var fg = f.fog, t = f.time, u = f.unit, aw = 2 * max(f.cx, W - f.cx), ah = 2 * max(f.cy, H - f.cy), ox = f.cx - aw / 2, oy = f.cy - ah / 2, i, r, ph;
    vertical(HAZE_TOP, 0.10 + fg * 0.22, HAZE_BOTTOM, 0.10 + fg * 0.22);
    if (fg <= 0.01) return;
    for (i = 0; i < SPOTS.length; i += 10) {
      var sx = SPOTS[i + 3], sy = SPOTS[i + 4];
      ph = SPOTS[i + 5]; r = u * SPOTS[i + 2] * 1.10;
      var dx = (sin(t * sx + ph) * 0.6 + sin(t * sx * 1.7 + ph * 2.1) * 0.4) * u * 0.06, dy = (cos(t * sy + ph) * 0.6 + cos(t * sy * 1.9 + ph * 1.3) * 0.4) * u * 0.06;
      glow(soft, f.cx + SPOTS[i] * aw + dx, f.cy + SPOTS[i + 1] * ah + dy, r * SPOTS[i + 7], r * SPOTS[i + 8], SPOTS[i + 9] * PI / 180, 1, 1, 1, fg * SPOTS[i + 6] * 0.92, 0.75);
    }
    for (i = 0; i < MISTS.length; i += 6) {
      ph = MISTS[i + 3];
      mist(ox + MISTS[i] * aw + sin(t * 0.11 + ph) * u * 0.02, oy + MISTS[i + 1] * ah + cos(t * 0.09 + ph * 1.3) * u * 0.02,
        u * MISTS[i + 2] * (0.75 + fg * 0.35) * 1.75, MISTS[i + 5], ph, 0.30 * fg * MISTS[i + 4] * (0.85 + 0.15 * sin(t * 0.21 + ph * 3.1)));
    }
    for (i = 0; i < 10; i++) {
      var h = HAZE[i];
      r = u * h[4];
      glow(soft, ox + h[0] * aw + sin(t * 0.14 + h[1] * 6.3) * u * 0.015, oy + h[2] * ah + cos(t * 0.10 + h[3] * 6.3) * u * 0.015, r, r, 0, 1, 1, 1, fg * h[5] * (0.8 + 0.2 * sin(t * 0.3 + h[6] * 6.3)), 1);
    }
  }
  function mist(x, y, r, squash, ph, alpha) {
    soft.use(MESH, null); soft.p(0, SOLID, 0, 0);
    var t = f.time, rings = 5, step = 4, mx = x - 0.13 * r, my = y - 0.09 * r * squash, last = 0;
    function point(i, d, a) { var k = a * fade; soft.a(k, k, k, k); soft.v(mx + COS[i] * d, my + SIN[i] * d * squash, 0, 0); }
    for (var i = 0; i <= CIRCLE; i += step) {
      var th = 2 * PI * i / CIRCLE, w = 1 + sin(th * 3 + t * 0.50 + ph) * 0.16 + sin(th * 5 - t * 0.37 + ph * 2.1) * 0.10 + cos(th * 2 + t * 0.15 + ph) * 0.13, edge = r * w * 1.25 / 1.40;
      if (i > 0) for (var k = 0; k < rings; k++) {
        var f0 = k / rings, f1 = (k + 1) / rings, g0 = 1 - f0, g1 = 1 - f1, a0 = alpha * g0 * g0 * (3 - 2 * g0), a1 = alpha * g1 * g1 * (3 - 2 * g1), j = i - step;
        point(j, last * f1, a1); point(i, edge * f1, a1); point(j, last * f0, a0);
        if (k > 0) { point(j, last * f0, a0); point(i, edge * f1, a1); point(i, edge * f0, a0); }
      }
      last = edge;
    }
  }
  function drop(x, y, r, alpha) { sprite(4, x, y, r * 1.45, r * 1.45, 0, alpha, 1); }
  function drops() {
    var fg = f.fog, i;
    if (fg <= 0.05) return;
    var on = smooth(0.05, 0.35, fg);
    for (i = 0; i < DROPS.length; i++) {
      var d = DROPS[i], grow = smooth(d[3] * 0.45, 1, fg);
      drop(d[0] * W, d[1] * H, (2 + 13 * d[2] * d[2] * d[2]) * (0.45 + 0.65 * grow), on * (0.35 + 0.55 * grow));
    }
    if (fg <= 0.45) return;
    var run = smooth(0.45, 1, fg);
    for (i = 0; i < RUNS.length; i++) {
      var o = RUNS[i], x = W * o[0], y = H * o[1], len = o[2] * run;
      oval(x, y + len / 2, o[3] * 0.55, len / 2 + o[3], 1, 1, 1, 0.13 * run, o[3] * 0.5);
      drop(x, y + len, o[3] * 2.1, run);
    }
  }
  function glints() {
    var clarity = 1 - f.fog;
    if (clarity <= 0.15) return;
    for (var i = 0; i < GLINTS.length; i++) {
      var o = GLINTS[i], x = o[0] * W, y = H * (0.24 + 0.66 * o[1]), k = abs(sin(f.time * o[2] + x)), tw = (0.30 + 0.70 * k * k * k) * clarity, r = f.unit * o[3];
      glow(sharp, x, y, r * 4.2, r * 4.2, 0, 1, 0.90, 0.66, 0.16 * tw, 1);
      glow(sharp, x, y, r, r, 0, 1, 0.98, 0.90, 0.90 * tw, 1, 1, 0.93, 0.74, 0.55 * tw, 0.55);
    }
  }
  function frost() {
    var u = f.unit, ice = f.frost, t = f.time, from = u * (0.42 - ice * 0.18), to = u * 0.86, middle = (from + to) / 2, k = 0.4 + ice * 0.6, i;
    band(soft, f.cx, f.cy, from, middle, 2, 0, 0.10 * k);
    band(soft, f.cx, f.cy, middle, to, 2, 0.10 * k, 0.55 * k);
    band(soft, f.cx, f.cy, to, to + 2600, 2, 0.55 * k, 0.55 * k);
    for (i = 0; i < CRYSTALS.length; i++) {
      var o = CRYSTALS[i], x = o[0] * W, y = o[1] * H, ex = (x - f.cx) / (W * 0.52), ey = (y - f.cy) / (H * 0.52), d = min(1, sqrt(ex * ex + ey * ey));
      var grow = min(1, max(0, (ice - 0.15 * o[2]) / 0.85)) * Math.pow(d, 1.5), arm = u * o[3] * (0.35 + 0.65 * grow);
      if (grow > 0.04) sprite(i % 4, x, y, arm, arm, o[4] * PI, o[5] * smooth(0.04, 0.5, grow), 0.90 + 0.18 * sin(t * 1.1 + x));
    }
    for (i = 0; i < FLAKES.length; i++) {
      var q = FLAKES[i], depth = Math.pow(q[0], 1.6), phase = q[1] * 6.28, tilt = 0.62 + 0.38 * abs(sin(t * 0.5 + phase)), size = u * (0.006 + 0.017 * depth);
      sprite(i % 4, q[2] * W + (sin(t * 0.42 + phase) * 0.6 + sin(t * 0.17 + phase * 2) * 0.4) * u * 0.05, wrap(t * (11 + 22 * depth) / (H * 1.14) + q[3]) * H * 1.14 - H * 0.07,
        size * tilt, size, t * (0.12 + 0.10 * q[4]) + phase, 0.30 + 0.48 * depth, 0.92 + 0.16 * tilt);
    }
  }
  function waves(dim) {
    var u = f.unit, open = f.fill, grow = 0.7 + 0.6 * open, a = (0.26 + 0.50 * open) * dim;
    for (var i = 0; i < 6; i++) {
      var w = u * (0.30 + i * 0.13) * grow / 2, h = u * (0.26 + i * 0.11) * grow / 2, an = (f.time * (4 + i * 2.5) + i * 20) * PI / 180, ia = i % 4 * 3;
      if (i % 2 === 0) {
        var ga = (0.06 + 0.10 * open) * dim, r = min(120, h), ic = (i + 2) % 4 * 3;
        glow(soft, f.cx, f.cy, r, r, 0, P[ia], P[ia + 1], P[ia + 2], ga, 0, P[ic], P[ic + 1], P[ic + 2], ga * 0.4, 0.5);
      }
      wave(f.cx, f.cy, w, h, an, ia, a, (i + 1) % 4 * 3, a * 0.55, 2.8);
    }
  }
  var HALO_STEPS = [-54, -38, -24, -10, 0, 10, 24, 38, 54, 78];
  function orb() {
    var r = f.unit * 0.30 * (0.55 + f.fill * 0.45), x = f.cx, y = f.cy, inner = r - 8, bend = r * 1.0667 / 2;
    function body(q) { var g = q / (r * 1.0667); return g < 0.5 ? 0.92 - 0.62 * (g * 2) : 0.30 - 0.26 * (g * 2 - 1); }
    band(sharp, x, y, 0, bend, 2, body(0), body(bend));
    band(sharp, x, y, bend, inner, 2, body(bend), body(inner));
    band(sharp, x, y, inner, r + EDGE, 1, body(inner), body(r), 0, 8 + EDGE, 8);
    var light = (0.5 * f.fill + 0.1) * 0.22, last = -78, lastA = 0;
    for (var i = 0; i < HALO_STEPS.length; i++) {
      var e = HALO_STEPS[i], a = abs(e) >= 78 ? 0 : light * exp(-(e / 34) * (e / 34));
      if (r + last > 0) band(sharp, x, y, r + last, r + e, 2, lastA, a);
      last = e; lastA = a;
    }
    arc(x, y, r, 1.2 + 1.3 * f.hold, 1, 0.5 + 0.4 * f.hold);
  }
  function motif(name, light, background) {
    P = COLORS[name];
    fade = background; backdrop();
    fade = light; glass();
    waves(0.18 + 0.82 * f.fill);
    if (name === "winter") frost(); else glints();
    drops();
    orb();
    if (f.lastRing > 0.01) arc(f.cx, f.cy, f.unit * 0.39, 3, 1, 0.85 * f.lastRing * f.ring);
    if (f.ring > 0.01 && f.progress > 0) arc(f.cx, f.cy, f.unit * 0.39, 3, f.progress, 0.85 * f.ring);
  }
  function scene() {
    var k = arrive * arrive * (3 - 2 * arrive), light = appear * appear * (3 - 2 * appear);
    soft.begin(); sharp.begin();
    if (leaving) motif(leaving, 1 - k, 1);
    motif(theme, k * light, leaving ? k : light);
    shade();
  }
  var SHADE = [0, 0.38, 0.42, 0.46, 0.50, 0.54, 0.58, 0.62, 1];
  function shade() {
    fade = 1;
    sharp.use(MESH, null); sharp.p(0, SOLID, 0, 0);
    function corner(x, y) {
      var home = y < 0.5 ? 0.30 - 0.18 * (y * 2) : 0.12 + 0.50 * (y * 2 - 1);
      var stage = x < 0.62 ? smooth(0.38, 0.64, x) * 0.52 : 0.505 + 0.095 * ((x - 0.62) / 0.38);
      mesh(sharp, x * W, y * H, 0, 0, 0, home + (stage - home) * f.stage);
    }
    for (var j = 0; j < 2; j++) for (var i = 0; i < 8; i++) {
      var x0 = SHADE[i], x1 = SHADE[i + 1], y0 = j * 0.5, y1 = y0 + 0.5;
      corner(x0, y0); corner(x1, y0); corner(x0, y1); corner(x1, y0); corner(x1, y1); corner(x0, y1);
    }
  }
  var COLUMN_LEFT = 950.4, COLUMN_WIDTH = 915.6, COLUMN_Y = 464.4, MAX_PHASE = 167.4, FONT = "";
  var labels = {}, font = MAX_PHASE, rows = {};
  function makeLabels(names, family) {
    FONT = family;
    for (var old in labels) ["sharp", "near", "far"].forEach(function (k) { gl.deleteTexture(labels[old][k]); });
    labels = {}; rows = {};
    var measure = document.createElement("canvas").getContext("2d"), widest = 0;
    measure.font = "bold 100px " + FONT;
    names.forEach(function (n) { widest = max(widest, measure.measureText(n).width); });
    font = min(MAX_PHASE, COLUMN_WIDTH / widest * 100 * 0.98);
    names.forEach(function (n) {
      if (labels[n]) return;
      var margin = Math.ceil(font * 0.18), set = {};
      [["sharp", 0], ["near", 0.022], ["far", 0.04]].forEach(function (x) {
        var el = document.createElement("canvas"), g = el.getContext("2d");
        g.font = "bold " + font + "px " + FONT;
        el.width = Math.ceil(g.measureText(n).width + 2 * margin); el.height = Math.ceil(font * 1.2 + 2 * margin);
        g = el.getContext("2d");
        g.font = "bold " + font + "px " + FONT; g.fillStyle = "#fff"; g.textBaseline = "middle";
        if (x[1]) g.filter = "blur(" + (x[1] * font).toFixed(2) + "px)";
        g.fillText(n, margin, el.height / 2);
        set[x[0]] = picture(el, false); set.w = el.width; set.h = el.height; set.margin = margin;
      });
      labels[n] = set;
    });
  }
  function opacity(o) { return o === 0 ? 1 : o === 1 ? 0.46 : o === 2 ? 0.26 : o === -1 ? 0.18 : 0; }
  function rowY(o) { return o === 0 ? 0 : o < 0 ? 0.98 * o : 1.42 + 0.80 * (o - 1); }
  function spring1(row, key, target, w, dt) {
    var e = row[key] - target, v = row["v" + key], c = v + w * e, k = exp(-w * dt);
    row[key] = target + (e + c * dt) * k;
    row["v" + key] = (v - w * c * dt) * k;
  }
  function drawColumn(column, dt) {
    if (!column) { rows = {}; return; }
    var first = max(0, column.index - 2), last = min(column.names.length - 1, column.index + 3), w = column.paused ? 17.9 : 8.98, id;
    for (id in rows) if (id < first || id > last) delete rows[id];
    for (var i = first; i <= last; i++) {
      var o = i - column.index, row = rows[i], light = column.paused && o > 0 ? 0 : opacity(o) * (column.paused ? 0.6 : 1);
      var goal = { y: rowY(o) * font, size: o === 0 ? 1 : 0.62, light: light, sharp: o === 0 ? 1 : 0, near: o === 1 ? 1 : 0, far: o === 0 || o === 1 ? 0 : 1 }, key;
      if (!row) { row = rows[i] = {}; for (key in goal) { row[key] = goal[key]; row["v" + key] = 0; } }
      else for (key in goal) spring1(row, key, goal[key], w, dt);
      var l = labels[column.names[i]];
      for (var n = 0; n < 3; n++) {
        var kind = n === 0 ? "far" : n === 1 ? "near" : "sharp", a = min(1, max(0, row.light * row[kind])) * column.alpha;
        if (a < 0.004) continue;
        sharp.use(SPRITE, l[kind]);
        sharp.a(a, a, a, a);
        var hw = l.w / 2 * row.size;
        sharp.quad(COLUMN_LEFT - l.margin * row.size + hw, COLUMN_Y + row.y, hw, l.h / 2 * row.size, 1, 0, 0, 0, 1, 1);
      }
    }
  }
  function bezier(k, x1, y1, x2, y2) {
    var x = clamp(k, 0, 1);
    if (x === 0 || x === 1) return x;
    var lo = 0, hi = 1;
    for (var i = 0; i < 24; i++) { var m = (lo + hi) / 2; if (3 * (1 - m) * (1 - m) * m * x1 + 3 * (1 - m) * m * m * x2 + m * m * m < x) lo = m; else hi = m; }
    var t = (lo + hi) / 2;
    return 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
  }
  function softly(k) { return bezier(k, 0.42, 0, 0.58, 1); }
  function part(t, from, length) { return softly((t - from) / length); }
  function keys(k, times, values, eased) {
    if (k <= times[0]) return values[0];
    for (var i = 1; i < times.length; i++) if (k <= times[i]) { var p = (k - times[i - 1]) / (times[i] - times[i - 1]); return mix(values[i - 1], values[i], eased ? softly(p) : p); }
    return values[values.length - 1];
  }
  var COMET = [0, 0, 0.55, 0.35, 0.965, 1, 1, 0], TRAIL = [0, 1, 0.94, 1, 1, 0];
  var HALO = [0.50, 0.42, 0.90, 0.97, 0, 0.555, 0.42, 0.90, 0.97, 0.62, 0.72, 0.42, 0.90, 0.97, 0.20, 1, 0.42, 0.90, 0.97, 0];
  var SPARK = [0, 1, 1, 1, 1, 0.05, 0.85, 1, 1, 0.75, 0.16, 0.42, 0.90, 0.97, 0.26, 0.45, 0.42, 0.90, 0.97, 0.08, 1, 0.42, 0.90, 0.97, 0];
  var CURVE = [24, 25, 29, 29, 25, 29, 36, 36, 27, 18, 14, 13, 14, 18, 26, 35, 42, 45, 42, 33, 21, 11, 7, 6, 7, 10, 16, 26, 37, 47, 51, 52, 49, 39, 25, 11, 2, -2, -2, -2,
    0, 6, 14, 25, 37, 47, 54, 56, 57, 54, 48, 37, 24, 10, -2, -4, 6, 23, 39, 45, 37, 18, -4, -24, -35, -33, -18, 4, 30, 53, 72, 82, 81, 73, 58, 38, 22];
  function curve(x) { var at = clamp((x + 960) / 1137 * (CURVE.length - 1), 0, CURVE.length - 1), i = min(floor(at), CURVE.length - 2); return mix(CURVE[i], CURVE[i + 1], at - i); }
  function plain(t, x, y, half, alpha) {
    if (alpha <= 0) return;
    introBatch.use(SPRITE, t); introBatch.a(alpha, alpha, alpha, alpha);
    introBatch.quad(x, y, half, half, 1, 0, 0, 0, 1, 1);
  }
  function strip(t, cx, cy, left, right, half, flat, scale, origin, stops, length, alpha) {
    introBatch.use(SPRITE, t);
    function cover(x) {
      var p = (x - origin) / length;
      if (p <= stops[0]) return stops[1];
      for (var i = 2; i < stops.length; i += 2) if (p <= stops[i]) return mix(stops[i - 1], stops[i + 1], (p - stops[i - 2]) / (stops[i] - stops[i - 2]));
      return stops[stops.length - 1];
    }
    function point(x, side) {
      var k = cover(x) * alpha;
      introBatch.a(k, k, k, k);
      introBatch.v(cx + x * scale, cy + side * half * flat * scale, (x - left) / (right - left), side > 0 ? 1 : 0);
    }
    var from = left;
    for (var i = 0; i <= stops.length; i += 2) {
      var to = i === stops.length ? right : clamp(origin + stops[i] * length, left, right);
      if (to - from > 0.01) {
        point(from, -1); point(to, -1); point(from, 1); point(to, -1); point(to, 1); point(from, 1);
        from = to;
      }
    }
  }
  function rings(cx, cy, radius, stops, alpha) {
    introBatch.use(MESH, null); introBatch.p(0, SOLID, 0, 0);
    function point(i, n) {
      var r = stops[i] * radius, k = stops[i + 4] * alpha;
      introBatch.a(stops[i + 1] * k, stops[i + 2] * k, stops[i + 3] * k, k);
      introBatch.v(cx + COS[n] * r, cy + SIN[n] * r, 0, 0);
    }
    for (var i = 0; i < stops.length - 5; i += 5) for (var n = 0; n < CIRCLE; n += 2) {
      point(i, n); point(i + 5, n); point(i + 5, n + 2);
      if (stops[i] > 0) { point(i, n); point(i + 5, n + 2); point(i, n + 2); }
    }
  }
  function intro(t, out) {
    var cx = W / 2, cy = H / 2, leave = softly(out), fading = 1 - leave, start = 0.12, half = 298.25, begin = start + 0.35;
    introBatch.begin();
    plain(tex.back, cx, cy, W / 2 * 1.02, fading * part(t, start, 0.6));
    var flown = clamp((t - begin) / 2.1, 0, 1), head = -1080 + 1320 * (1 - (1 - flown) * (1 - flown));
    var breath = mix(mix(1, 1.07, part(t, begin + 0.75, 1.9)), 0.86, leave);
    plain(tex.ball, cx, cy, half * breath * mix(0.88, 1, bezier((t - start - 0.05) / 1.3, 0.16, 1, 0.3, 1)), fading * part(t, start + 0.05, 0.8));
    var halo = keys((t - begin - 0.9) / 2, [0, 0.6, 1], [0, 1, 0.45], true) * fading;
    if (halo > 0) rings(cx, cy, 420 * breath, HALO, halo);
    var line = keys(flown, [0, 0.55, 1], [1, 1, 0], false) * fading;
    if (flown > 0 && line > 0) strip(tex.line, cx, cy, -960, -117, 140, 1, breath, head + 22 - 640, COMET, 640, line);
    if (flown > 0) strip(tex.wave, cx, cy, -half, half, half, mix(1, 0.2, leave), breath, head + 36 - 1200, TRAIL, 1200, fading);
    var spark = keys(flown, [0, 0.08, 0.62, 0.92], [0, 1, 1, 0], false) * fading;
    if (spark > 0) rings(cx + head * breath, cy + curve(head) * breath, 115, SPARK, spark);
  }
  function uniforms(pixels, grain) {
    var scale = pixels / W;
    for (var i = 0; i < programs.length; i++) {
      var p = programs[i];
      gl.useProgram(p.id);
      gl.uniform2f(p.size, W, H);
      if (p.noise) gl.uniform1f(p.noise, scale / 64);
      if (p.scale) gl.uniform1f(p.scale, scale);
      if (p.grain) gl.uniform1f(p.grain, grain / 255);
    }
  }
  function draw(s) {
    var showsIntro = s.introTime >= 0 && s.introOut < 1, covered = showsIntro && s.introOut <= 0;
    step(s.dt, s.session, s.live, !covered, s.tint);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, noise);
    gl.disable(gl.BLEND);
    if (!covered) {
      scene();
      drawColumn(s.column, s.dt);
      gl.bindFramebuffer(gl.FRAMEBUFFER, canvas.frame);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      uniforms(canvas.width, canvas.fine ? 0 : 1);
      soft.draw();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.disable(gl.BLEND);
      gl.useProgram(spread.id);
      gl.uniform2f(spread.size, W, H);
      gl.uniform1f(spread.noise, gl.drawingBufferWidth / W / 64);
      gl.uniform1f(spread.grain, 0.75 / 255);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, canvas.texture);
      gl.bindBuffer(gl.ARRAY_BUFFER, whole);
      for (var i = 0, offset = 0; i < 5; offset += PARTS[i++]) gl.vertexAttribPointer(i, PARTS[i], gl.FLOAT, false, STRIDE * 4, offset * 4);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.enable(gl.BLEND);
      uniforms(gl.drawingBufferWidth, 1);
      sharp.draw();
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.clearColor(3 / 255, 13 / 255, 21 / 255, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      uniforms(gl.drawingBufferWidth, 1);
    }
    if (showsIntro) { intro(s.introTime, s.introOut); introBatch.draw(); }
  }
  function load(name) {
    return new Promise(function (done, fail) {
      var i = new Image();
      i.onload = function () { done(i); };
      i.onerror = function () { fail(new Error("obrázok " + name)); };
      i.src = DATA[name];
    });
  }
  function start(element, names, family) {
    var options = { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: "high-performance" };
    gl = element.getContext("webgl2", options);
    webgl2 = !!gl;
    gl = gl || element.getContext("webgl", options);
    if (!gl) return Promise.reject(new Error("televízor nemá WebGL"));
    programs = FRAGMENT.map(program);
    spread = program(SPREAD);
    noise = grainTexture();
    canvas = softCanvas(480, 270);
    soft = new Batch(16000); sharp = new Batch(24000); introBatch = new Batch(3000);
    for (var i = 0; i < 5; i++) gl.enableVertexAttribArray(i);
    var d = new Float32Array(6 * STRIDE);
    CORNERS.forEach(function (k, n) { d[n * STRIDE] = (k & 1) * W; d[n * STRIDE + 1] = (k >> 1) * H; d[n * STRIDE + 2] = k & 1; d[n * STRIDE + 3] = 1 - (k >> 1); });
    whole = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, whole); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    resetClock();
    return Promise.all(["back", "ball", "wave", "line", "sprites"].map(load)).then(function (all) {
      tex.back = picture(all[0]); tex.ball = picture(all[1]); tex.wave = picture(all[2]); tex.line = picture(all[3]);
      tex.sprites = picture(all[4], true);
      makeLabels(names, family);
    });
  }
  function info() {
    var e = gl.getExtension("WEBGL_debug_renderer_info");
    return { webgl: webgl2 ? 2 : 1, chip: String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)), fine: canvas.fine,
      size: gl.drawingBufferWidth + "x" + gl.drawingBufferHeight, error: gl.getError() };
  }
  return { start: start, draw: draw, labels: makeLabels, theme: setTheme, info: info, part: part, softly: softly, bezier: bezier, resetClock: resetClock, INTRO_LENGTH: INTRO_LENGTH,
    hintY: function () { return COLUMN_Y + font * 0.74; }, frame: f, vertices: function () { return (soft.at + sharp.at) / STRIDE; } };
})();
