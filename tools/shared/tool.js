/* OPR X Tools — shared helpers (no libraries, nothing uploaded) */
(function (g) {
  var T = {};
  T.$ = function (id) { return document.getElementById(id); };
  T.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  T.toast = function (m) { var t = T.$('toast'); if (!t) return; t.textContent = m; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove('show'); }, 2600); };
  T.bytes = function (n) { n = +n || 0; if (n < 1024) return n + ' B'; if (n < 1048576) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB'; return (n / 1048576).toFixed(2) + ' MB'; };
  T.debounce = function (fn, ms) { var h; return function () { var a = arguments, s = this; clearTimeout(h); h = setTimeout(function () { fn.apply(s, a); }, ms || 120); }; };
  T.saveBlob = function (blob, name) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    if (window.OPRX_SFX) OPRX_SFX.play('success');
  };
  T.canvasBlob = function (canvas, type, q) { return new Promise(function (ok, no) { canvas.toBlob(function (b) { b ? ok(b) : no(new Error('This browser could not create that image format.')); }, type, q); }); };
  T.loadImage = function (src) {
    return new Promise(function (ok, no) {
      var url = typeof src === 'string' ? src : URL.createObjectURL(src), img = new Image();
      img.onload = function () { ok(img); }; img.onerror = function () { no(new Error('Could not open this image.')); }; img.src = url;
    });
  };
  T.baseName = function (n) { return String(n || 'image').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '_') || 'image'; };
  T.extOf = function (type) { return { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/svg+xml': 'svg' }[type] || 'img'; };
  T.supports = function (type) { var c = document.createElement('canvas'); c.width = c.height = 1; return c.toDataURL(type).indexOf('data:' + type) === 0; };

  /* range fill */
  T.paintRange = function (el) { var p = (el.value - el.min) / ((el.max - el.min) || 1) * 100; el.style.setProperty('--p', p + '%'); };
  T.initRanges = function (root) { [].forEach.call((root || document).querySelectorAll('input[type=range]'), function (r) { T.paintRange(r); r.addEventListener('input', function () { T.paintRange(r); }); }); };

  /* colour pickers: <div class="color"><input type=color><input type=text></div> kept in sync */
  T.initColors = function (root) {
    [].forEach.call((root || document).querySelectorAll('.color'), function (box) {
      var c = box.querySelector('input[type=color]'), t = box.querySelector('input[type=text]'); if (!c || !t) return;
      t.value = c.value.toUpperCase();
      c.addEventListener('input', function () { t.value = c.value.toUpperCase(); });
      t.addEventListener('input', function () { var v = t.value.trim(); if (v[0] !== '#') v = '#' + v; if (/^#[0-9a-f]{6}$/i.test(v)) { c.value = v.toLowerCase(); c.dispatchEvent(new Event('input', { bubbles: true })); } });
    });
  };
  T.setColor = function (input, v) { input.value = v; var t = input.parentNode.querySelector('input[type=text]'); if (t) t.value = v.toUpperCase(); };

  /* drop zone */
  T.dropZone = function (zone, onFiles) {
    var inp = zone.querySelector('input[type=file]');
    zone.addEventListener('click', function (e) { if (e.target !== inp) inp.click(); });
    inp.addEventListener('change', function () { if (inp.files.length) onFiles([].slice.call(inp.files)); inp.value = ''; });
    ['dragenter', 'dragover'].forEach(function (ev) { zone.addEventListener(ev, function (e) { e.preventDefault(); zone.classList.add('over'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { zone.addEventListener(ev, function (e) { e.preventDefault(); zone.classList.remove('over'); }); });
    zone.addEventListener('drop', function (e) { var f = [].slice.call(e.dataTransfer.files || []); if (f.length) onFiles(f); });
    document.addEventListener('paste', function (e) {
      var items = [].slice.call((e.clipboardData || {}).items || []).filter(function (i) { return i.kind === 'file'; }).map(function (i) { return i.getAsFile(); });
      if (items.length) onFiles(items);
    });
  };

  /* segmented control: <div class="seg" data-name="x"><button data-v="a"> */
  T.seg = function (el, onChange) {
    el.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-v]'); if (!b) return;
      [].forEach.call(el.querySelectorAll('button'), function (x) { x.classList.toggle('on', x === b); });
      onChange(b.getAttribute('data-v'));
    });
  };
  T.segSet = function (el, v) { [].forEach.call(el.querySelectorAll('button'), function (x) { x.classList.toggle('on', x.getAttribute('data-v') === v); }); };

  /* animated number */
  T.countTo = function (el, to, fmt, ms) {
    var from = parseFloat(el.getAttribute('data-n') || '0') || 0, t0 = null; el.setAttribute('data-n', to);
    (function f(ts) { t0 = t0 || ts; var p = Math.min(1, (ts - t0) / (ms || 700)), v = from + (to - from) * (1 - Math.pow(1 - p, 3)); el.textContent = fmt ? fmt(v) : Math.round(v); if (p < 1) requestAnimationFrame(f); })(performance.now());
  };

  /* ZIP (store, no compression) — files: [[name, Uint8Array|string], ...] */
  var CRC = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u) { var c = 0xFFFFFFFF; for (var i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  T.crc32 = crc32;
  T.zip = function (files) {
    var enc = new TextEncoder(), parts = [], central = [], off = 0, d = new Date(), used = {};
    var time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    function hdr(n) { var b = new Uint8Array(n); return { b: b, v: new DataView(b.buffer) }; }
    files.forEach(function (f) {
      var nm = f[0], k = 1; while (used[nm.toLowerCase()]) { nm = f[0].replace(/(\.[^.]+)?$/, ' (' + (++k) + ')$1'); } used[nm.toLowerCase()] = 1;
      var name = enc.encode(nm), data = typeof f[1] === 'string' ? enc.encode(f[1]) : f[1], crc = crc32(data);
      var L = hdr(30); L.v.setUint32(0, 0x04034b50, true); L.v.setUint16(4, 20, true); L.v.setUint16(6, 0x0800, true);
      L.v.setUint16(10, time, true); L.v.setUint16(12, date, true); L.v.setUint32(14, crc, true); L.v.setUint32(18, data.length, true); L.v.setUint32(22, data.length, true); L.v.setUint16(26, name.length, true);
      parts.push(L.b, name, data);
      var C = hdr(46); C.v.setUint32(0, 0x02014b50, true); C.v.setUint16(4, 20, true); C.v.setUint16(6, 20, true); C.v.setUint16(8, 0x0800, true);
      C.v.setUint16(12, time, true); C.v.setUint16(14, date, true); C.v.setUint32(16, crc, true); C.v.setUint32(20, data.length, true); C.v.setUint32(24, data.length, true);
      C.v.setUint16(28, name.length, true); C.v.setUint32(42, off, true);
      central.push(C.b, name); off += 30 + name.length + data.length;
    });
    var cs = central.reduce(function (s, x) { return s + x.length; }, 0);
    var E = hdr(22); E.v.setUint32(0, 0x06054b50, true); E.v.setUint16(8, files.length, true); E.v.setUint16(10, files.length, true); E.v.setUint32(12, cs, true); E.v.setUint32(16, off, true);
    return new Blob(parts.concat(central, [E.b]), { type: 'application/zip' });
  };
  T.blobBytes = function (blob) { return blob.arrayBuffer().then(function (b) { return new Uint8Array(b); }); };

  g.T = T;
})(window);
