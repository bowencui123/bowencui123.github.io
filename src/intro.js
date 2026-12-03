/* Landing intro — "BO | pill | WEN" landscape reveal.
   One Web Animations timeline (2.1 s): a hairline between O and W opens into
   a slit, a circle, then a wide pill showing a looping landscape clip, while
   the halves glide apart and the paper, top bar and bottom bar come in.
   After a short hold (or on any click / key / scroll) the overlay fades out
   and the site is revealed. The markup and the head script that decides whether
   to show it (once per session, never with reduced motion) are in index.html. */

(function () {
  'use strict';

  var root = document.documentElement;
  var el = document.getElementById('bc-intro');
  if (!el) return;
  if (!root.classList.contains('bc-intro-on')) {
    el.parentNode.removeChild(el);
    return;
  }
  window.__bcIntroStarted = true;
  try { sessionStorage.setItem('bc-intro-seen', '1'); } catch { /* storage unavailable */ }

  var DUR = 2100;   // reveal
  var HOLD = 2200;  // time the finished frame stays up before auto-exit
  var EXIT = 800;   // fade to the homepage

  var q = function (s) { return el.querySelector(s); };
  var hero = q('.bci-hero');
  var pill = q('.bci-pill');
  var hair = q('.bci-hair');
  var video = q('.bci-video');
  var halfA = q('.bci-a');
  var halfB = q('.bci-b');
  var paper = q('.bci-paper');
  var nav = q('.bci-nav');
  var foot = q('.bci-foot');
  var rule = q('.bci-rule');
  var hint = q('.bci-hint');
  var icons = el.querySelectorAll('.bci-ico');

  var phoneMQ = window.matchMedia('(max-width: 720px)');
  var phone = phoneMQ.matches;
  var anims = [];
  var holdTimer = null;
  var leaving = false;
  var gone = false;

  /* ---------------- paper: ~15 white S-curves sweeping up-right ---------------- */
  (function drawLines() {
    var svg = q('.bci-lines');
    if (!svg) return;
    var seed = 7;
    function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
    var ns = 'http://www.w3.org/2000/svg';
    for (var i = 0; i < 15; i++) {
      var t = i / 14;
      var x0 = -200 + t * 900 + rnd() * 120;
      var y0 = 1020;
      var x3 = 700 + t * 1000 + rnd() * 160;
      var y3 = -80;
      var bow = 160 + rnd() * 220;
      var x1 = x0 + 260 + rnd() * 120, y1 = y0 - 260 - bow;
      var x2 = x3 - 260 - rnd() * 120, y2 = y3 + 260 + bow;
      var p = document.createElementNS(ns, 'path');
      p.setAttribute('d', 'M' + x0.toFixed(1) + ' ' + y0 + ' C' + x1.toFixed(1) + ' ' + y1.toFixed(1) + ' ' +
        x2.toFixed(1) + ' ' + y2.toFixed(1) + ' ' + x3.toFixed(1) + ' ' + y3);
      p.setAttribute('stroke-width', (1.2 + rnd() * 2.7).toFixed(2));
      p.setAttribute('opacity', (0.55 + rnd() * 0.3).toFixed(2));
      svg.appendChild(p);
    }
  })();

  /* ---------------- the reveal timeline ---------------- */
  function run(target, frames) {
    var a = target.animate(frames, { duration: DUR, fill: 'both' });
    anims.push(a);
    return a;
  }

  var E1 = 'cubic-bezier(.5,0,.3,1)';
  var E2 = 'cubic-bezier(.45,0,.3,1)';
  var E3 = 'cubic-bezier(.4,0,.2,1)';
  var SLIDE = 'cubic-bezier(.2,.8,.2,1)';

  function reveal() {
    var main;
    if (!phone) {
      // pill width (em = word size): hairline -> slit -> circle -> stadium
      main = run(pill, [
        { offset: 0, width: '0.012em' },
        { offset: 0.14, width: '0.012em', easing: E1 },
        { offset: 0.30, width: '0.16em', easing: E2 },
        { offset: 0.58, width: '1.81em', easing: E3 },
        { offset: 1, width: '3.62em' }
      ]);
      run(pill, [
        { offset: 0, clipPath: 'inset(50% 0%)', easing: E3 },
        { offset: 0.14, clipPath: 'inset(0% 0%)' },
        { offset: 1, clipPath: 'inset(0% 0%)' }
      ]);
      run(hero, [
        { offset: 0, gap: '0.026em' },
        { offset: 0.14, gap: '0.026em', easing: E2 },
        { offset: 0.58, gap: '0.05em', easing: E3 },
        { offset: 1, gap: '0.085em' }
      ]);
    } else {
      // phone: a horizontal hairline draws out, then the pill grows in height
      var H = (window.innerWidth - 40) / 1.85;
      main = run(pill, [
        { offset: 0, height: '1.5px' },
        { offset: 0.14, height: '1.5px', easing: E1 },
        { offset: 0.30, height: (H * 0.10).toFixed(1) + 'px', easing: E2 },
        { offset: 0.58, height: (H * 0.55).toFixed(1) + 'px', easing: E3 },
        { offset: 1, height: H.toFixed(1) + 'px' }
      ]);
      run(pill, [
        { offset: 0, clipPath: 'inset(0% 50%)', easing: E3 },
        { offset: 0.14, clipPath: 'inset(0% 0%)' },
        { offset: 1, clipPath: 'inset(0% 0%)' }
      ]);
      run(hero, [
        { offset: 0, gap: '0.03em' },
        { offset: 0.14, gap: '0.03em', easing: E3 },
        { offset: 1, gap: '0.1em' }
      ]);
    }

    // grey hairline overlay fades as the picture appears (never the video itself)
    run(hair, [
      { offset: 0, opacity: 1 },
      { offset: 0.14, opacity: 1 },
      { offset: 0.30, opacity: 0 },
      { offset: 1, opacity: 0 }
    ]);
    run(paper, [
      { offset: 0, opacity: 0 },
      { offset: 0.45, opacity: 0, easing: 'ease-in-out' },
      { offset: 0.78, opacity: 1 },
      { offset: 1, opacity: 1 }
    ]);
    run(nav, [
      { offset: 0, transform: 'translateY(-140%)' },
      { offset: 0.50, transform: 'translateY(-140%)', easing: SLIDE },
      { offset: 0.86, transform: 'translateY(0)' },
      { offset: 1, transform: 'translateY(0)' }
    ]);
    run(foot, [
      { offset: 0, transform: 'translateY(160%)' },
      { offset: 0.52, transform: 'translateY(160%)', easing: SLIDE },
      { offset: 0.90, transform: 'translateY(0)' },
      { offset: 1, transform: 'translateY(0)' }
    ]);
    run(rule, [
      { offset: 0, transform: 'scaleX(0)' },
      { offset: 0.40, transform: 'scaleX(0)', easing: SLIDE },
      { offset: 0.95, transform: 'scaleX(1)' },
      { offset: 1, transform: 'scaleX(1)' }
    ]);
    for (var i = 0; i < icons.length; i++) {
      run(icons[i], [
        { offset: 0, opacity: 0 },
        { offset: 0.80, opacity: 0 },
        { offset: 1, opacity: 0.85 }
      ]);
    }
    // "Press any key to skip" comes in early, so the way out is clear from the start
    if (hint) {
      run(hint, [
        { offset: 0, opacity: 0, transform: 'translateY(6px)' },
        { offset: 0.08, opacity: 0, transform: 'translateY(6px)', easing: SLIDE },
        { offset: 0.30, opacity: 1, transform: 'translateY(0)' },
        { offset: 1, opacity: 1, transform: 'translateY(0)' }
      ]);
    }

    main.onfinish = function () {
      if (!leaving) holdTimer = setTimeout(leave, HOLD);
    };
  }

  /* ---------------- leave: halves part, pill swells, overlay fades ---------------- */
  function cleanup() {
    if (gone) return;
    gone = true;
    clearTimeout(holdTimer);
    try { video.pause(); } catch { /* ignore */ }
    root.classList.remove('bc-intro-on');
    if (el.parentNode) el.parentNode.removeChild(el);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('wheel', leave, { passive: true });
    window.removeEventListener('touchmove', leave, { passive: true });
    window.removeEventListener('resize', onResize);
  }

  function leave() {
    if (leaving) return;
    leaving = true;
    clearTimeout(holdTimer);
    var opts = { duration: EXIT, easing: E3, fill: 'forwards' };
    var outA = phone ? 'translateY(-0.35em)' : 'translateX(-0.35em)';
    var outB = phone ? 'translateY(0.35em)' : 'translateX(0.35em)';
    halfA.animate([{ transform: 'none', opacity: 1 }, { transform: outA, opacity: 0 }], opts);
    halfB.animate([{ transform: 'none', opacity: 1 }, { transform: outB, opacity: 0 }], opts);
    pill.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }], opts);
    var fade = el.animate([{ opacity: 1 }, { opacity: 0 }], opts);
    fade.onfinish = cleanup;
    setTimeout(cleanup, EXIT + 400); // in case onfinish never fires
  }

  // Any key skips the intro. Lone modifiers and shortcut combos (Ctrl/Cmd/Alt + key)
  // are left to the browser, so e.g. Cmd+R or Ctrl+T still work as usual.
  var MODIFIER = /^(Shift|Control|Alt|AltGraph|Meta|OS|Super|Hyper|Fn|FnLock|CapsLock|NumLock|ScrollLock)$/;
  var NAV_KEY = /^( |Spacebar|Enter|Tab|Arrow\w+|Page(Up|Down)|Home|End)$/;
  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || MODIFIER.test(e.key)) return;
    // keys that would scroll or move focus on the page underneath are consumed
    if (NAV_KEY.test(e.key)) e.preventDefault();
    leave();
  }

  var lastW = window.innerWidth;
  function onResize() {
    // The phone timeline uses pixel heights, so crossing the breakpoint or
    // rotating a phone would leave the pill mis-sized: get out of the way.
    // Height-only resizes (mobile address bar showing/hiding) are ignored.
    var w = window.innerWidth;
    if (phoneMQ.matches !== phone || (phone && Math.abs(w - lastW) > 1)) leave();
    lastW = w;
  }

  el.addEventListener('click', leave);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('wheel', leave, { passive: true });
  window.addEventListener('touchmove', leave, { passive: true });
  window.addEventListener('resize', onResize);

  /* ---------------- start once the word's font is ready ---------------- */
  function start() {
    if (leaving) return;
    var p = video.play();
    if (p && p.catch) p.catch(function () {});
    reveal();
  }

  function whenVisible(fn) {
    if (!document.hidden) return fn();
    document.addEventListener('visibilitychange', function h() {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', h);
      fn();
    });
  }

  var fontReady = (document.fonts && document.fonts.load)
    ? document.fonts.load('800 100px Inter', 'BOWEN')
    : Promise.resolve();
  var timeout = new Promise(function (r) { setTimeout(r, 1200); });
  Promise.race([fontReady, timeout]).then(
    function () { whenVisible(start); },
    function () { whenVisible(start); }
  );
})();
