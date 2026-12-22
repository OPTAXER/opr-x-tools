/* OPR X Tools — cinematic logo intro, shown every time a page loads.
   Include in <head>:  <script src="assets/intro.js"></script>
   Click / tap / any key skips it. Sound follows the site's mute button (localStorage 'oprx:sfx').
   Browsers only allow sound after the visitor has clicked on the site. When sound is blocked, the intro first
   shows a "Tap to enter" button; that tap unlocks audio and the intro plays with sound. When sound is already
   allowed (arrived by clicking a link on the site, or inside the PC Cleaner app) it plays straight away. */
(function () {
  if (window.__oprxIntro) return; window.__oprxIntro = true;
  var d = document, html = d.documentElement;
  var me = d.currentScript, base = me && me.src ? me.src.replace(/[^\/]*$/, '') : 'assets/';
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var LOGO = base + 'logo-512.webp', pre = new Image(); pre.decoding = 'async'; pre.src = LOGO; // start downloading right away; CORS mode so the <img> and the CSS mask (shine) reuse this one download
  var muted = false; try { muted = localStorage.getItem('oprx:sfx') === 'off'; } catch (e) {}

  /* ---------- styles ---------- */
  var css = [
    'html.oxi-hide body{opacity:0!important}',
    'html.oxi-hide,html.oxi-run{background:#000}',
    'html.oxi-run{overflow:hidden}',
    'html.oxi-run body>:not(#oxi):not(#oxiRing),html.oxi-run body>:not(#oxi):not(#oxiRing) *,html.oxi-run body>:not(#oxi):not(#oxiRing) *::before,html.oxi-run body>:not(#oxi):not(#oxiRing) *::after{animation-play-state:paused!important}',
    '#oxi{position:fixed;inset:0;z-index:2147483000;background:#000;overflow:hidden;display:grid;place-items:center;cursor:pointer;-webkit-user-select:none;user-select:none;font-family:Inter,"Segoe UI",system-ui,sans-serif}',
    '#oxi *{box-sizing:border-box}',
    '#oxi .oxi-bg i{position:absolute;border-radius:50%;filter:blur(90px);opacity:0}',
    '#oxi .b1{width:52vmax;height:52vmax;left:-14vmax;top:-18vmax;background:#b6ff3b}',
    '#oxi .b2{width:46vmax;height:46vmax;right:-16vmax;bottom:-18vmax;background:#22c55e}',
    '#oxi .b3{width:30vmax;height:30vmax;left:40%;top:55%;background:#facc15}',
    '#oxi.go .b1{animation:oxiBlob 1.6s ease-out forwards,oxiDrift1 9s ease-in-out infinite alternate}',
    '#oxi.go .b2{animation:oxiBlob 1.6s .15s ease-out forwards,oxiDrift2 11s ease-in-out infinite alternate}',
    '#oxi.go .b3{animation:oxiBlob3 1.8s .3s ease-out forwards}',
    '@keyframes oxiBlob{to{opacity:.22}}@keyframes oxiBlob3{to{opacity:.07}}',
    '@keyframes oxiDrift1{to{transform:translate(8vmax,6vmax)}}@keyframes oxiDrift2{to{transform:translate(-7vmax,-5vmax)}}',
    '#oxi .oxi-grid{position:absolute;inset:0;opacity:0;background-image:linear-gradient(rgba(255,255,255,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.07) 1px,transparent 1px);background-size:46px 46px;-webkit-mask-image:radial-gradient(circle at 50% 45%,#000,transparent 62%);mask-image:radial-gradient(circle at 50% 45%,#000,transparent 62%)}',
    '#oxi.go .oxi-grid{animation:oxiFade 1.2s .1s ease-out forwards}',
    '@keyframes oxiFade{to{opacity:1}}',
    '#oxi .oxi-line{position:absolute;left:0;right:0;top:50%;height:2px;margin-top:-1px;background:linear-gradient(90deg,transparent,#b6ff3b 30%,#eaffb0 50%,#b6ff3b 70%,transparent);box-shadow:0 0 18px #b6ff3b,0 0 40px rgba(182,255,59,.6);transform:scaleX(0);opacity:0}',
    '#oxi.go .oxi-line{animation:oxiLine .9s .05s cubic-bezier(.7,0,.2,1) forwards}',
    '@keyframes oxiLine{0%{transform:scaleX(0);opacity:1}45%{transform:scaleX(1);opacity:1}100%{transform:scaleX(1) scaleY(.2);opacity:0}}',
    '#oxi .oxi-stage{position:relative;display:flex;flex-direction:column;align-items:center;gap:18px;will-change:transform,filter,opacity}',
    '#oxi .oxi-logo{position:relative;width:min(240px,52vw);aspect-ratio:456/512}',
    '#oxi .oxi-logo img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;-webkit-user-drag:none;clip-path:polygon(-30% 0,-30% 0,-60% 100%,-60% 100%);filter:drop-shadow(0 0 0 rgba(34,197,94,0))}',
    '#oxi.go .oxi-logo img{animation:oxiWipe .85s .35s cubic-bezier(.65,0,.35,1) forwards,oxiPunch .9s 1.2s cubic-bezier(.2,.9,.3,1.3) forwards}',
    '@keyframes oxiWipe{to{clip-path:polygon(-30% 0,160% 0,130% 100%,-60% 100%)}}',
    '@keyframes oxiPunch{0%{transform:scale(1.1);filter:brightness(2.2) drop-shadow(0 0 40px rgba(182,255,59,.95))}35%{transform:scale(.97)}100%{transform:scale(1);filter:brightness(1) drop-shadow(0 0 26px rgba(34,197,94,.55))}}',
    '#oxi .oxi-laser{position:absolute;top:-20%;height:140%;width:4px;margin-left:-2px;left:-45%;border-radius:4px;background:linear-gradient(180deg,transparent,#eaffb0 20%,#fff 50%,#eaffb0 80%,transparent);box-shadow:0 0 14px 3px #b6ff3b,0 0 50px 12px rgba(182,255,59,.45);transform:rotate(15deg);opacity:0}',
    '#oxi.go .oxi-laser{animation:oxiLaser .85s .35s cubic-bezier(.65,0,.35,1) forwards}',
    '@keyframes oxiLaser{0%{left:-45%;opacity:0}12%{opacity:1}88%{opacity:1}100%{left:145%;opacity:0}}',
    '#oxi .oxi-shine{position:absolute;inset:0;pointer-events:none;opacity:0;background:linear-gradient(105deg,transparent 38%,rgba(255,255,255,.95) 50%,transparent 62%) no-repeat;background-size:260% 100%;background-position:160% 0;-webkit-mask-size:contain;mask-size:contain;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;-webkit-mask-position:center;mask-position:center}',
    '#oxi.go .oxi-shine{animation:oxiShine 1s 1.55s ease-in-out forwards}',
    '@keyframes oxiShine{0%{opacity:1;background-position:160% 0}100%{opacity:1;background-position:-60% 0}}',
    '#oxi .oxi-ring{position:absolute;left:50%;top:50%;width:200px;height:200px;margin:-100px 0 0 -100px;border-radius:50%;border:2px solid #b6ff3b;box-shadow:0 0 30px rgba(182,255,59,.7),inset 0 0 30px rgba(182,255,59,.5);opacity:0;transform:scale(.3)}',
    '#oxi.go .oxi-ring{animation:oxiRing 1.1s 1.2s cubic-bezier(.1,.7,.2,1) forwards}',
    '#oxi.go .oxi-ring.r2{animation-delay:1.32s;border-color:#22c55e}',
    '@keyframes oxiRing{0%{opacity:.95;transform:scale(.3)}100%{opacity:0;transform:scale(3.4)}}',
    '#oxi .oxi-word{display:flex;font-weight:900;font-size:clamp(26px,4.4vw,40px);letter-spacing:-.03em;color:#f2f7ea;white-space:pre}',
    '#oxi .oxi-word span{display:inline-block;opacity:0;transform:translateY(16px);filter:blur(8px)}',
    '#oxi .oxi-word .oxi-x{color:#b6ff3b;text-shadow:0 0 18px rgba(182,255,59,.8)}',
    '#oxi.go .oxi-word span{animation:oxiLetter .6s cubic-bezier(.2,.8,.2,1) forwards}',
    '@keyframes oxiLetter{to{opacity:1;transform:none;filter:blur(0)}}',
    '#oxi .oxi-tag{font-size:12px;font-weight:600;letter-spacing:.38em;text-transform:uppercase;color:#9aa58c;opacity:0;margin-top:-8px}',
    '#oxi.go .oxi-tag{animation:oxiTag .8s 1.95s ease-out forwards}',
    '@keyframes oxiTag{from{opacity:0;letter-spacing:.7em}to{opacity:1;letter-spacing:.38em}}',
    '#oxi .oxi-skip{position:absolute;bottom:22px;left:0;right:0;text-align:center;font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:rgba(242,247,234,.28);opacity:0}',
    '#oxi.go .oxi-skip{animation:oxiFade .6s .8s forwards}',
    '#oxi.out .oxi-stage{transition:transform .75s cubic-bezier(.6,0,.4,1),filter .75s,opacity .6s .1s;transform:scale(1.35);filter:blur(10px) brightness(1.6);opacity:0}',
    '#oxi.out .oxi-skip{opacity:0!important}',
    /* "tap to enter" gate: only shown when the browser blocks sound until the visitor clicks */
    '#oxi.pre .oxi-bg i{transition:opacity 1.2s}#oxi.pre .b1,#oxi.pre .b2{opacity:.14}#oxi.pre .oxi-grid{opacity:.7;transition:opacity 1.2s}',
    '#oxi.gated .oxi-skip{display:none}',
    '#oxi .oxi-gate{position:absolute;inset:0;z-index:3;display:grid;place-items:center;background:none;border:0;padding:0;margin:0;cursor:pointer;color:#f2f7ea;font:inherit;-webkit-tap-highlight-color:transparent}',
    '#oxi .oxi-gate .g-in{display:flex;flex-direction:column;align-items:center;gap:18px;animation:oxiGateIn .9s cubic-bezier(.2,.9,.3,1.2) both}',
    '@keyframes oxiGateIn{from{opacity:0;transform:scale(.85)}to{opacity:1;transform:none}}',
    '#oxi .oxi-gate .g-btn{position:relative;width:96px;height:96px;border-radius:50%;display:grid;place-items:center;background:radial-gradient(circle at 50% 40%,#1f2a13,#050604);border:2px solid #b6ff3b;box-shadow:0 0 34px rgba(182,255,59,.55),inset 0 0 22px rgba(182,255,59,.3);transition:transform .25s cubic-bezier(.2,.9,.3,1.4)}',
    '#oxi .oxi-gate:hover .g-btn,#oxi .oxi-gate:focus-visible .g-btn{transform:scale(1.08)}',
    '#oxi .oxi-gate .g-btn::before,#oxi .oxi-gate .g-btn::after{content:"";position:absolute;inset:-2px;border-radius:50%;border:2px solid #b6ff3b;animation:oxiPulse 2.2s ease-out infinite}',
    '#oxi .oxi-gate .g-btn::after{animation-delay:1.1s}',
    '@keyframes oxiPulse{from{transform:scale(1);opacity:.75}to{transform:scale(2);opacity:0}}',
    '#oxi .oxi-gate .g-t{font-weight:800;font-size:19px;letter-spacing:.01em}',
    '#oxi .oxi-gate .g-s{font-size:11.5px;font-weight:600;letter-spacing:.32em;text-transform:uppercase;color:#9aa58c;margin-top:-10px}',
    '#oxi .oxi-gate.bye{opacity:0;transform:scale(1.15);transition:opacity .35s,transform .45s;pointer-events:none}',
    '#oxiRing{position:fixed;left:50%;top:50%;z-index:2147483001;border-radius:50%;pointer-events:none;border:2px solid #b6ff3b;box-shadow:0 0 24px #b6ff3b,0 0 60px rgba(182,255,59,.5),inset 0 0 24px rgba(182,255,59,.5);transform:translate(-50%,-50%)}',
    /* reduced motion: simple fade */
    '#oxi.rm .oxi-logo img{clip-path:none;opacity:0;animation:oxiFade .5s .1s forwards!important}',
    '#oxi.rm .oxi-word span{filter:none;transform:none;animation:oxiFade .5s .2s forwards!important}',
    '#oxi.rm .oxi-laser,#oxi.rm .oxi-ring,#oxi.rm .oxi-line,#oxi.rm .oxi-shine{display:none}'
  ].join('\n');
  var st = d.createElement('style'); st.id = 'oxiCss'; st.textContent = css; (d.head || html).appendChild(st);
  html.classList.add('oxi-hide', 'oxi-run');

  /* ---------- sound (Web Audio, synthesised) ---------- */
  var AC = window.AudioContext || window.webkitAudioContext, ctx = null, out = null, verb = null;
  if (!muted && AC) { try { ctx = new AC(); if (ctx.resume) ctx.resume().catch(function () {}); } catch (e) { ctx = null; } }
  function audioReady() { return ctx && ctx.state === 'running'; }
  function bus() {
    if (out) return;
    var comp = ctx.createDynamicsCompressor(); comp.threshold.value = -10; comp.knee.value = 6; comp.ratio.value = 8; comp.attack.value = 0.003; comp.release.value = 0.2;
    out = ctx.createGain(); out.gain.value = 0.9; out.connect(comp); comp.connect(ctx.destination);
    // generated reverb impulse (2.6 s, darkening tail)
    var len = Math.floor(ctx.sampleRate * 2.6), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (var ch = 0; ch < 2; ch++) { var b = ir.getChannelData(ch); for (var i = 0; i < len; i++) b[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    verb = ctx.createConvolver(); verb.buffer = ir; var wet = ctx.createGain(); wet.gain.value = 0.55; verb.connect(wet); wet.connect(out);
  }
  function noiseBuf(sec) { var n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(1, n, ctx.sampleRate), x = b.getChannelData(0); for (var i = 0; i < n; i++) x[i] = Math.random() * 2 - 1; return b; }
  function env(g, t, peak, a, dcy) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dcy); }
  function tone(t, freq, toFreq, type, peak, a, dcy, rev) {
    var o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (toFreq) o.frequency.exponentialRampToValueAtTime(toFreq, t + a + dcy * 0.6);
    env(g, t, peak, a, dcy); o.connect(g); g.connect(out); if (rev) g.connect(verb); o.start(t); o.stop(t + a + dcy + 0.05);
  }
  function sweep(t, dur, f1, f2, peak, rising, rev) {
    var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noiseBuf(dur + 0.1);
    f.type = 'bandpass'; f.Q.value = 1.6; f.frequency.setValueAtTime(f1, t); f.frequency.exponentialRampToValueAtTime(f2, t + dur);
    if (rising) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + dur * 0.95); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.06); }
    else env(g, t, peak, 0.04, dur);
    s.connect(f); f.connect(g); g.connect(out); if (rev) g.connect(verb); s.start(t); s.stop(t + dur + 0.1);
  }
  function soundIntro(t) {
    bus();
    // 1. riser into the laser cut
    sweep(t + 0.2, 1.0, 220, 6000, 0.32, true, true);
    tone(t + 0.25, 70, 150, 'sine', 0.18, 0.8, 0.2, false);
    // 2. impact: sub drop + thump + shimmering chord in a big room
    var hit = t + 1.2;
    tone(hit, 150, 36, 'sine', 1.0, 0.004, 0.75, false);
    tone(hit, 300, 60, 'triangle', 0.25, 0.002, 0.18, false);
    sweep(hit, 0.28, 1800, 160, 0.5, false, true);
    [329.63, 493.88, 659.25, 987.77, 1318.51].forEach(function (f, i) {
      tone(hit + 0.01 + i * 0.012, f, 0, 'sine', 0.09, 0.015, 2.4, true);
      tone(hit + 0.01 + i * 0.012, f * 1.004, 0, 'triangle', 0.035, 0.02, 1.8, true);
    });
    // 3. sparkles with the light sweep
    [2637, 3136, 3951, 5274].forEach(function (f, i) { tone(t + 1.6 + i * 0.085, f, 0, 'sine', 0.05, 0.004, 0.35, true); });
  }
  function soundOut() { if (!audioReady()) return; bus(); var t = ctx.currentTime + 0.01; sweep(t, 0.7, 3200, 260, 0.28, false, true); tone(t + 0.05, 880, 1760, 'sine', 0.03, 0.2, 0.4, true); }

  /* ---------- overlay ---------- */
  var root, ring, exiting = false, started = false, done = false, timers = [];
  function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
  function finish() {
    if (done) return; done = true; timers.forEach(clearTimeout);
    if (root && root.parentNode) root.parentNode.removeChild(root);
    if (ring && ring.parentNode) ring.parentNode.removeChild(ring);
    html.classList.remove('oxi-hide', 'oxi-run');
    if (ctx) setTimeout(function () { try { ctx.close(); } catch (e) {} }, 2500);
  }
  function exit() {
    if (exiting || done) return; exiting = true; timers.forEach(clearTimeout); timers = [];
    soundOut();
    root.classList.add('out'); html.classList.remove('oxi-run'); // page entrance animations play during the reveal
    if (reduce) { root.style.transition = 'opacity .4s'; root.style.opacity = '0'; return later(finish, 450); }
    ring = d.createElement('div'); ring.id = 'oxiRing'; d.body.appendChild(ring);
    var W = innerWidth, H = innerHeight, maxR = Math.sqrt(W * W + H * H) / 2 + 80, t0 = performance.now(), DUR = 900;
    (function frame(now) {
      if (done) return;
      var p = Math.min(1, (now - t0) / DUR), e = p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2, r = e * maxR;
      var m = 'radial-gradient(circle at 50% 50%, transparent ' + r + 'px, #000 ' + (r + 70) + 'px)';
      root.style.webkitMaskImage = m; root.style.maskImage = m;
      var rr = 2 * (r + 35); ring.style.width = rr + 'px'; ring.style.height = rr + 'px'; ring.style.opacity = String(Math.max(0, 1 - p * 1.1));
      if (p < 1) requestAnimationFrame(frame); else finish();
    })(t0);
  }
  function mount() {
    if (root) return;
    root = d.createElement('div'); root.id = 'oxi'; root.setAttribute('aria-hidden', 'true'); if (reduce) root.className = 'rm';
    var word = 'OPR X Tools'.split('').map(function (ch, i) {
      return '<span' + (ch === 'X' ? ' class="oxi-x"' : '') + ' style="animation-delay:' + (1.4 + i * 0.045).toFixed(3) + 's">' + (ch === ' ' ? '&nbsp;' : ch) + '</span>';
    }).join('');
    root.innerHTML = '<div class="oxi-bg"><i class="b1"></i><i class="b2"></i><i class="b3"></i></div><div class="oxi-grid"></div><div class="oxi-line"></div>' +
      '<div class="oxi-stage"><div class="oxi-logo"><i class="oxi-ring"></i><i class="oxi-ring r2"></i><img alt="" src="' + LOGO + '"><i class="oxi-shine"></i><i class="oxi-laser"></i></div>' +
      '<div class="oxi-word">' + word + '</div><div class="oxi-tag">Simple tools · zero clutter</div></div><div class="oxi-skip">Click to skip</div>';
    var sh = root.querySelector('.oxi-shine'), url = 'url("' + LOGO + '")'; sh.style.webkitMaskImage = url; sh.style.maskImage = url;
    d.body.appendChild(root); html.classList.remove('oxi-hide');
    var gated = false, gate = null, readyDone = false;
    root.addEventListener('pointerdown', function () { if (!gated) exit(); });
    d.addEventListener('keydown', function k(e) {
      if (gated) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); unlock(); } return; }
      d.removeEventListener('keydown', k); if (!done) exit();
    });

    // logo, with backups in case a file is missing or a stale cache points elsewhere
    var img = root.querySelector('img'), backups = [base + 'logo.png', base + 'favicon-192.png'];
    img.onload = ready;
    img.onerror = function () { var n = backups.shift(); if (n) { img.src = n; sh.style.webkitMaskImage = sh.style.maskImage = 'url("' + n + '")'; } else ready(); };
    if (img.complete && img.naturalWidth) ready();
    later(ready, 2500); // very slow network: go anyway

    function ready() {
      if (readyDone) return; readyDone = true;
      soundBlocked(function (blocked) { if (blocked) showGate(); else start(); });
    }
    // Is sound blocked until the visitor clicks? (browser autoplay rule)
    function soundBlocked(cb) {
      if (/[?&]oxigate=1/.test(location.search)) return cb(true); // test switch: always show the gate
      if (!ctx || muted) return cb(false);
      if (ctx.state === 'running') return cb(false);
      try { ctx.resume().catch(function () {}); } catch (e) {}
      setTimeout(function () { cb(ctx.state !== 'running'); }, 140);
    }
    function showGate() {
      gated = true; clearTimeout(failSafe);
      root.classList.add('pre', 'gated');
      gate = d.createElement('button'); gate.type = 'button'; gate.className = 'oxi-gate'; gate.setAttribute('aria-label', 'Enter OPR X Tools');
      gate.innerHTML = '<span class="g-in"><span class="g-btn"><svg width="34" height="34" viewBox="0 0 24 24" fill="#b6ff3b"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5z"/></svg></span>' +
        '<span class="g-t">Tap to enter</span><span class="g-s">🔊 Sound on</span></span>';
      gate.addEventListener('click', unlock); root.appendChild(gate);
      try { gate.focus({ preventScroll: true }); } catch (e) {}
    }
    function unlock() {
      if (!gated) return; gated = false;
      var go = function () { start(); };
      try { ctx.resume().then(go, go); } catch (e) { go(); } // the tap itself is what unlocks audio
      later(go, 300);
      gate.classList.add('bye'); root.classList.remove('gated'); later(function () { if (gate && gate.parentNode) gate.parentNode.removeChild(gate); }, 500);
    }
    function start() {
      if (started) return; started = true;
      clearTimeout(failSafe); failSafe = setTimeout(finish, 9000);
      root.classList.add('go');
      if (audioReady()) { try { soundIntro(ctx.currentTime + 0.03); } catch (e) {} }
      later(exit, reduce ? 1100 : 2700);
    }
  }
  var failSafe = setTimeout(finish, 9000); // fail-safe: never leave the page covered (paused while waiting for "Tap to enter")
  if (d.body) mount(); else d.addEventListener('DOMContentLoaded', mount);
  // pages restored from the back/forward cache must not stay covered
  addEventListener('pageshow', function (e) { if (e.persisted) finish(); });
})();
