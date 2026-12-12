// أصوات «ارسم وخمّن»: نغمات قصيرة متولّدة في المتصفح (WebAudio)، مفيش أي ملف صوتي ولا ترخيص.
// Short synthesised cues for Draw & Guess: correct, wrong, close, and the last seconds.
(function () {
  'use strict';
  if (window.WaslaDgSound) return;
  let ctx = null;
  function ac() {
    if (ctx) return ctx;
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    try { ctx = new C(); } catch (e) { return null; }
    return ctx;
  }
  function muted() {
    try { return localStorage.getItem('wasla.dg.sound') === 'off'; } catch (e) { return false; }
  }
  function tone(freq, at, dur, type, gain) {
    const a = ac();
    if (!a) return;
    const t0 = a.currentTime + (at || 0);
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain || 0.16, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + (dur || 0.16));
    o.connect(g); g.connect(a.destination);
    o.start(t0); o.stop(t0 + (dur || 0.16) + 0.02);
  }
  function play(fn) {
    if (muted()) return;
    const a = ac();
    if (!a) return;
    if (a.state === 'suspended') { try { a.resume(); } catch (e) { /* ignore */ } }
    try { fn(); } catch (e) { /* الصوت مش هيكسر اللعبة */ }
  }
  function buzz(ms) {
    try { if (!muted() && navigator.vibrate) navigator.vibrate(ms || 14); } catch (e) { /* ignore */ }
  }
  window.WaslaDgSound = {
    buzz: buzz,
    correct: () => { buzz(16); play(() => { tone(660, 0, 0.12, 'triangle'); tone(880, 0.1, 0.16, 'triangle'); tone(1180, 0.22, 0.2, 'triangle'); }); },
    wrong: () => { buzz(30); play(() => { tone(220, 0, 0.16, 'sawtooth', 0.1); tone(160, 0.12, 0.2, 'sawtooth', 0.1); }); },
    close: () => play(() => { tone(520, 0, 0.1, 'square', 0.08); tone(620, 0.09, 0.12, 'square', 0.08); }),
    tick: () => {}, // اتشال بقرار عمرو: مفيش تكتكة كل ثانية
    end: () => play(() => { tone(520, 0, 0.14, 'sine'); tone(392, 0.14, 0.14, 'sine'); tone(523, 0.3, 0.22, 'sine'); }),
    isMuted: muted,
    toggle: () => { const m = !muted(); try { localStorage.setItem('wasla.dg.sound', m ? 'off' : 'on'); } catch (e) { /* ignore */ } return !m; },
  };
})();
