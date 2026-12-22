/* OPR X Tools — tiny UI sound effects, synthesised with Web Audio (no audio files).
   Auto: taps on buttons, pops on checkboxes. Manual: OPRX_SFX.play('success' | 'error' | 'whoosh' | ...).
   A mute button is added bottom-left (remembered per device). Opt out: <html data-sfx-button="none">. */
(function () {
  if (window.OPRX_SFX) return;
  var KEY = 'oprx:sfx', ctx = null, master = null, last = 0, BOOST = 3.4; // BOOST = overall loudness
  function muted() { try { return localStorage.getItem(KEY) === 'off'; } catch (e) { return false; } }
  function setMuted(m) { try { localStorage.setItem(KEY, m ? 'off' : 'on'); } catch (e) {} paintBtn(); }
  function ac() {
    if (!ctx) { var C = window.AudioContext || window.webkitAudioContext; if (!C) return null; ctx = new C(); master = ctx.createGain(); master.gain.value = 1;
      // limiter: lets sounds be loud without crackling when several overlap
      var lim = ctx.createDynamicsCompressor(); lim.threshold.value = -6; lim.knee.value = 4; lim.ratio.value = 12; lim.attack.value = 0.002; lim.release.value = 0.12;
      master.connect(lim); lim.connect(ctx.destination); }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function tone(f1, f2, dur, type, vol, delay) {
    var c = ac(); if (!c) return; var t = c.currentTime + (delay || 0), o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f1, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime((vol || 0.08) * BOOST, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, from, to, vol) {
    var c = ac(); if (!c) return; var n = Math.floor(c.sampleRate * dur), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime((vol || 0.12) * BOOST, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.buffer = b; s.connect(f); f.connect(g); g.connect(master); s.start(t);
  }
  var SOUNDS = {
    tap: function () { tone(1250, 820, 0.05, 'sine', 0.06); },
    select: function () { tone(660, 0, 0.06, 'triangle', 0.07); tone(990, 0, 0.08, 'triangle', 0.07, 0.05); },
    deselect: function () { tone(760, 480, 0.09, 'triangle', 0.06); },
    toggle: function () { tone(540, 720, 0.07, 'square', 0.03); },
    whoosh: function () { noise(0.28, 400, 3200, 0.14); },
    scan: function () { tone(420, 1400, 0.35, 'sine', 0.05); },
    success: function () { [1047, 1319, 1568, 2093].forEach(function (f, i) { tone(f, 0, 0.22, 'sine', 0.07, i * 0.075); tone(f * 2, 0, 0.12, 'sine', 0.015, i * 0.075); }); },
    error: function () { tone(240, 170, 0.16, 'square', 0.035); tone(200, 150, 0.2, 'square', 0.03, 0.12); }
  };
  function play(name) {
    if (muted() || !SOUNDS[name]) return;
    var now = Date.now(); if (name === 'tap' && now - last < 40) return; last = now;
    try { SOUNDS[name](); } catch (e) {}
  }

  // automatic sounds
  var TAP = 'button, a.btn, a.card, a.home, a.hm, .chip, .tile, .type, .fmt, .tb, summary, [role="button"], [data-sfx]';
  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest(TAP); if (!el || el.disabled || el.id === 'oprxSfx') return;
    play(el.getAttribute('data-sfx') || 'tap');
  }, true);
  document.addEventListener('change', function (e) {
    var t = e.target; if (t && t.type === 'checkbox') play(t.checked ? 'select' : 'deselect');
    else if (t && t.type === 'file' && t.files && t.files.length) play('whoosh');
  }, true);
  document.addEventListener('drop', function () { play('whoosh'); }, true);

  // mute button
  var btn = null;
  function paintBtn() {
    if (!btn) return; var m = muted();
    btn.title = m ? 'Sound effects off — click to turn on' : 'Sound effects on — click to mute';
    btn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H3v6h3l5 4z"/>' +
      (m ? '<path d="M22 9l-6 6M16 9l6 6"/>' : '<path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>') + '</svg>';
    btn.style.opacity = m ? '.55' : '1';
  }
  function addBtn() {
    if (document.documentElement.getAttribute('data-sfx-button') === 'none' || document.getElementById('oprxSfx')) return;
    btn = document.createElement('button'); btn.id = 'oprxSfx'; btn.type = 'button'; btn.setAttribute('aria-label', 'Toggle sound effects');
    btn.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:70;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;cursor:pointer;' +
      'color:#b6ff3b;background:rgba(12,14,10,.85);border:1px solid rgba(182,255,59,.3);backdrop-filter:blur(10px);box-shadow:0 8px 24px -10px rgba(0,0,0,.8);transition:transform .2s,opacity .2s';
    btn.onmouseenter = function () { btn.style.transform = 'scale(1.08)'; }; btn.onmouseleave = function () { btn.style.transform = ''; };
    btn.onclick = function () { var m = !muted(); setMuted(m); if (!m) play('toggle'); };
    document.body.appendChild(btn); paintBtn();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addBtn); else addBtn();

  window.OPRX_SFX = { play: play, muted: muted, setMuted: setMuted };
})();
