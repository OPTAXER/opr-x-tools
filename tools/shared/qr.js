/* OPR X Tools — QR code encoder (ISO/IEC 18004, byte mode, versions 1–40, EC levels L/M/Q/H). No libraries. */
(function (g) {
  var ECC = [
    [-1,7,10,15,20,26,18,20,24,30,18,20,24,26,30,22,24,28,30,28,28,28,28,30,30,26,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],
    [-1,10,16,26,18,24,16,18,22,22,26,30,22,22,24,24,28,28,26,26,26,26,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28],
    [-1,13,22,18,26,18,24,18,22,20,24,28,26,24,20,30,24,28,28,26,30,28,30,30,30,30,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],
    [-1,17,28,22,16,22,28,26,26,24,28,24,28,22,24,24,30,28,28,26,28,30,24,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30]];
  var NB = [
    [-1,1,1,1,1,1,2,2,2,2,4,4,4,4,4,6,6,6,6,7,8,8,9,9,10,12,12,12,13,14,15,16,17,18,19,19,20,21,22,24,25],
    [-1,1,1,1,2,2,4,4,4,5,5,5,8,9,9,10,10,11,13,14,16,17,17,18,20,21,23,25,26,28,29,31,33,35,37,38,40,43,45,47,49],
    [-1,1,1,2,2,4,4,6,6,8,8,8,10,12,16,12,17,16,18,21,20,23,23,25,27,29,34,34,35,38,40,43,45,48,51,53,56,59,62,65,68],
    [-1,1,1,2,4,4,4,5,6,8,8,11,11,16,16,18,16,19,21,25,25,25,34,30,32,35,37,40,42,45,48,51,54,57,60,63,66,70,74,77,81]];
  var FMT = [1, 0, 3, 2]; // L M Q H

  function gmul(x, y) { var z = 0; for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z & 255; }
  function rawMods(v) { var r = (16 * v + 128) * v + 64; if (v >= 2) { var na = Math.floor(v / 7) + 2; r -= (25 * na - 10) * na - 55; if (v >= 7) r -= 36; } return r; }
  function dataCW(v, e) { return Math.floor(rawMods(v) / 8) - ECC[e][v] * NB[e][v]; }
  function alignPos(v) { if (v === 1) return []; var na = Math.floor(v / 7) + 2, step = Math.floor((v * 8 + na * 3 + 5) / (na * 4 - 4)) * 2, r = [6]; for (var p = v * 4 + 10; r.length < na; p -= step) r.splice(1, 0, p); return r; }
  function rsDiv(d) { var r = [], i, j; for (i = 0; i < d - 1; i++) r.push(0); r.push(1); var root = 1; for (i = 0; i < d; i++) { for (j = 0; j < r.length; j++) { r[j] = gmul(r[j], root); if (j + 1 < r.length) r[j] ^= r[j + 1]; } root = gmul(root, 2); } return r; }
  function rsRem(data, div) { var r = div.map(function () { return 0; }); data.forEach(function (b) { var f = b ^ r.shift(); r.push(0); div.forEach(function (c, i) { r[i] ^= gmul(c, f); }); }); return r; }

  function penalty(M, n) {
    var res = 0, x, y;
    function addH(len, h) { if (h[0] === 0) len += n; h.pop(); h.unshift(len); }
    function cnt(h) { var c = h[1], core = c > 0 && h[2] === c && h[3] === c * 3 && h[4] === c && h[5] === c; return (core && h[0] >= c * 4 && h[6] >= c ? 1 : 0) + (core && h[6] >= c * 4 && h[0] >= c ? 1 : 0); }
    function term(col, len, h) { if (col) { addH(len, h); len = 0; } len += n; addH(len, h); return cnt(h); }
    for (var pass = 0; pass < 2; pass++) for (var a = 0; a < n; a++) {
      var rc = false, rl = 0, h = [0, 0, 0, 0, 0, 0, 0];
      for (var b = 0; b < n; b++) { var c = pass ? M[b][a] : M[a][b]; if (c === rc) { rl++; if (rl === 5) res += 3; else if (rl > 5) res++; } else { addH(rl, h); if (!rc) res += cnt(h) * 40; rc = c; rl = 1; } }
      res += term(rc, rl, h) * 40;
    }
    for (y = 0; y < n - 1; y++) for (x = 0; x < n - 1; x++) { var c2 = M[y][x]; if (c2 === M[y][x + 1] && c2 === M[y + 1][x] && c2 === M[y + 1][x + 1]) res += 3; }
    var dark = 0; for (y = 0; y < n; y++) for (x = 0; x < n; x++) if (M[y][x]) dark++;
    var tot = n * n; res += (Math.ceil(Math.abs(dark * 20 - tot * 10) / tot) - 1) * 10;
    return res;
  }

  function encode(text, eclName, forceMask, minVersion) {
    var e = 'LMQH'.indexOf(eclName); if (e < 0) e = 1;
    var bytes = Array.from(new TextEncoder().encode(text)), v, cap, i, j;
    for (v = Math.max(1, minVersion || 1); v <= 40; v++) { cap = dataCW(v, e) * 8; if (4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= cap) break; }
    if (v > 40) throw new Error('Too much data for one QR code — shorten it or lower the error correction.');
    var bb = []; function put(val, len) { for (var k = len - 1; k >= 0; k--) bb.push((val >>> k) & 1); }
    put(4, 4); put(bytes.length, v < 10 ? 8 : 16); bytes.forEach(function (b) { put(b, 8); });
    put(0, Math.min(4, cap - bb.length)); put(0, (8 - bb.length % 8) % 8);
    for (var pad = 0xEC; bb.length < cap; pad ^= 0xEC ^ 0x11) put(pad, 8);
    var data = []; for (i = 0; i < bb.length; i += 8) { var by = 0; for (j = 0; j < 8; j++) by = (by << 1) | bb[i + j]; data.push(by); }

    var nb = NB[e][v], el = ECC[e][v], raw = Math.floor(rawMods(v) / 8), nShort = nb - raw % nb, shortLen = Math.floor(raw / nb), div = rsDiv(el), blocks = [], k = 0;
    for (i = 0; i < nb; i++) { var dat = data.slice(k, k + shortLen - el + (i < nShort ? 0 : 1)); k += dat.length; var ecc = rsRem(dat, div); if (i < nShort) dat.push(0); blocks.push(dat.concat(ecc)); }
    var cw = []; for (i = 0; i < blocks[0].length; i++) for (j = 0; j < blocks.length; j++) if (i !== shortLen - el || j >= nShort) cw.push(blocks[j][i]);

    var n = v * 4 + 17, M = [], F = [];
    for (i = 0; i < n; i++) { M.push(new Array(n).fill(false)); F.push(new Array(n).fill(false)); }
    function sf(x, y, d) { M[y][x] = d; F[y][x] = true; }
    for (i = 0; i < n; i++) { sf(6, i, i % 2 === 0); sf(i, 6, i % 2 === 0); }
    [[3, 3], [n - 4, 3], [3, n - 4]].forEach(function (c) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) { var d = Math.max(Math.abs(dx), Math.abs(dy)), xx = c[0] + dx, yy = c[1] + dy; if (xx >= 0 && xx < n && yy >= 0 && yy < n) sf(xx, yy, d !== 2 && d !== 4); }
    });
    var ap = alignPos(v), na = ap.length;
    for (i = 0; i < na; i++) for (j = 0; j < na; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === na - 1) || (i === na - 1 && j === 0)) continue;
      for (var ay = -2; ay <= 2; ay++) for (var ax = -2; ax <= 2; ax++) sf(ap[i] + ax, ap[j] + ay, Math.max(Math.abs(ax), Math.abs(ay)) !== 1);
    }
    function fmtBits(mask) {
      var d = FMT[e] << 3 | mask, r = d, q; for (q = 0; q < 10; q++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      var bits = (d << 10 | r) ^ 0x5412; function gb(t) { return ((bits >>> t) & 1) !== 0; }
      for (q = 0; q <= 5; q++) sf(8, q, gb(q)); sf(8, 7, gb(6)); sf(8, 8, gb(7)); sf(7, 8, gb(8)); for (q = 9; q < 15; q++) sf(14 - q, 8, gb(q));
      for (q = 0; q < 8; q++) sf(n - 1 - q, 8, gb(q)); for (q = 8; q < 15; q++) sf(8, n - 15 + q, gb(q)); sf(8, n - 8, true);
    }
    fmtBits(0);
    if (v >= 7) { var vr = v; for (i = 0; i < 12; i++) vr = (vr << 1) ^ ((vr >>> 11) * 0x1F25); var vb = v << 12 | vr;
      for (i = 0; i < 18; i++) { var bit = ((vb >>> i) & 1) !== 0, a1 = n - 11 + i % 3, b1 = Math.floor(i / 3); sf(a1, b1, bit); sf(b1, a1, bit); } }
    var idx = 0;
    for (var right = n - 1; right >= 1; right -= 2) { if (right === 6) right = 5;
      for (var vert = 0; vert < n; vert++) for (j = 0; j < 2; j++) { var x = right - j, up = ((right + 1) & 2) === 0, y = up ? n - 1 - vert : vert;
        if (!F[y][x] && idx < cw.length * 8) { M[y][x] = ((cw[idx >>> 3] >>> (7 - (idx & 7))) & 1) !== 0; idx++; } } }
    function applyMask(m) { for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) { if (F[y][x]) continue; var inv;
      switch (m) { case 0: inv = (x + y) % 2 === 0; break; case 1: inv = y % 2 === 0; break; case 2: inv = x % 3 === 0; break; case 3: inv = (x + y) % 3 === 0; break;
        case 4: inv = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break; case 5: inv = x * y % 2 + x * y % 3 === 0; break; case 6: inv = (x * y % 2 + x * y % 3) % 2 === 0; break; default: inv = ((x + y) % 2 + x * y % 3) % 2 === 0; }
      if (inv) M[y][x] = !M[y][x]; } }
    var best = forceMask, bestP = Infinity;
    if (best == null || best < 0 || best > 7) { for (var m = 0; m < 8; m++) { applyMask(m); fmtBits(m); var p = penalty(M, n); if (p < bestP) { bestP = p; best = m; } applyMask(m); } }
    applyMask(best); fmtBits(best);
    return { size: n, version: v, ecl: 'LMQH'[e], mask: best, bytes: bytes.length, capacity: dataCW(v, e) - (v < 10 ? 2 : 3),
      get: function (x, y) { return x >= 0 && y >= 0 && x < n && y < n && M[y][x]; } };
  }
  g.QR = { encode: encode };
})(window);
