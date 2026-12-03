import { useEffect, useRef } from "react";
import "../css/CodeRain.css";

/* PTX / SASS "compute bursts" in the empty side margins, ported from the previous
   version of this site: short instruction runs pop up at random spots, flicker
   while "computing", hold, then fade. Colours and opacity come from
   --theme-code-rain-* in config/theme.jsonc (with -dark variants for night mode).
   Skipped for prefers-reduced-motion and narrow layouts. */

const GLYPHS = [
  // PTX
  "mov.u32", "ld.global", "st.global", "ld.shared", "st.shared",
  "add.s32", "mad.lo.s32", "mul.wide", "fma.rn.f32", "div.rn.f32",
  "setp.lt", "selp.b32", "bar.sync", "cvta.to", "shl.b32",
  "ld.param", "atom.add", "shfl.sync", "vote.sync", "wmma.load",
  "%tid.x", "%ctaid.x", "%ntid.x", "%laneid", "%warpid",
  // PTX for Blackwell / B200 (sm_100): 5th-gen tensor cores, async copies, clusters
  "tcgen05.mma", "tcgen05.ld", "tcgen05.st", "tcgen05.cp", "tcgen05.wait",
  "tcgen05.commit", "wgmma.mma", "wgmma.wait", "wgmma.fence", "mbarrier",
  "mbarrier.arrive", "cp.async.bulk", "cp.bulk.tensor", "fence.proxy", "elect.sync",
  "st.async", "red.async", "mapa", "getctarank", "cluster.arrive", "cluster.wait",
  // narrow-precision converts (FP4 / FP6 / FP8 MX)
  "cvt.e4m3x2", "cvt.e5m2x2", "cvt.e2m1x2", "cvt.e3m2x2", "cvt.e2m3x2",
  ".mxf8f6f4", ".nvfp4", ".e4m3", ".e2m1",
  // SASS
  "FFMA", "IMAD.WIDE", "HMMA.16816.F32", "LDG.E.128", "STG.E",
  "LDS.128", "STS.128", "LDSM.16.M88.4", "LDGSTS.E.BYPASS.128", "DEPBAR.LE",
  "BAR.SYNC", "SHFL.BFLY", "ISETP.GE.AND", "UTMALDG.2D", "S2R", "EXIT",
];

const TYPE = 155, HOLD = 900, FADE = 1100; // per-glyph type delay, hold and fade (ms)
const MAX_BURSTS = 5, MIN_GUTTER = 52, GAP = 10;

const glyph = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)];

// One or more 6-digit hex colours ("#22d3ee #76b900"); each burst picks one.
function parseColors(value) {
  const colors = (value.match(/#[0-9a-f]{6}\b/gi) || []).map((hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",")})`);
  return colors.length ? colors : ["rgb(100,116,139)"];
}

// Light theme reads --theme-code-rain-color / -opacity; night mode reads the -dark variants.
function rainStyle() {
  const vars = getComputedStyle(document.documentElement);
  const dark = document.documentElement.getAttribute("data-theme") === "dark";
  const read = (name) => (dark && vars.getPropertyValue(`${name}-dark`).trim()) || vars.getPropertyValue(name);
  return { colors: parseColors(read("--theme-code-rain-color")), opacity: parseFloat(read("--theme-code-rain-opacity")) || 0.5 };
}

export default function CodeRain() {
  const leftRef = useRef(null);
  const rightRef = useRef(null);

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return undefined;
    let panes = [];
    let raf = null;

    // Gutters are the free space left of the profile column and right of the content.
    const size = () => {
      const hero = document.querySelector(".hero-left");
      const shell = document.querySelector(".content-shell");
      const left = hero ? hero.getBoundingClientRect().left - GAP : 0;
      const right = shell ? window.innerWidth - shell.getBoundingClientRect().right - GAP : 0;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const h = window.innerHeight;
      panes = [[leftRef.current, left], [rightRef.current, right]].map(([cv, gutter]) => {
        if (!cv) return null;
        if (gutter < MIN_GUTTER) { cv.style.width = "0px"; return null; }
        gutter = Math.floor(gutter);
        cv.style.width = `${gutter}px`;
        cv.width = Math.floor(gutter * dpr);
        cv.height = Math.floor(h * dpr);
        return { ctx: cv.getContext("2d"), dpr, gutter, h, fontSize: 11, lineH: 17, bursts: [], lastSpawn: 0, nextGap: 300 };
      }).filter(Boolean);
    };

    const draw = (now) => {
      const { colors, opacity } = rainStyle();
      for (const r of panes) {
        const ctx = r.ctx;
        ctx.setTransform(r.dpr, 0, 0, r.dpr, 0, 0);
        ctx.clearRect(0, 0, r.gutter, r.h);
        ctx.font = `600 ${r.fontSize}px ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace`;
        ctx.textBaseline = "top";

        if (now - r.lastSpawn > r.nextGap && r.bursts.length < MAX_BURSTS) {
          r.lastSpawn = now;
          r.nextGap = 650 + Math.random() * 1300;
          const len = 2 + Math.floor(Math.random() * 3);
          const cells = Array.from({ length: len }, glyph);
          const indents = Array.from({ length: len }, () => (Math.random() < 0.32 ? 7 : 0));
          const top = 70; // keep clear of the fixed header
          r.bursts.push({
            align: Math.random() < 0.45 ? "R" : "L", indents, cells, len, t0: now,
            tone: Math.random(),
            y0: top + Math.random() * Math.max(1, r.h - top - len * r.lineH - 10),
            reveal: len * TYPE, total: len * TYPE + HOLD + FADE,
          });
        }

        r.bursts = r.bursts.filter((b) => now - b.t0 < b.total);
        for (const b of r.bursts) {
          const age = now - b.t0;
          const fade = age > b.reveal + HOLD ? Math.max(0, 1 - (age - b.reveal - HOLD) / FADE) : 1;
          const lead = Math.min(b.len - 1, Math.floor(age / TYPE));
          ctx.fillStyle = colors[Math.floor(b.tone * colors.length)];
          for (let j = 0; j < b.len; j++) {
            const local = age - j * TYPE;
            if (local < 0) continue;
            if (local < 180 && Math.random() < 0.4) b.cells[j] = glyph();
            const head = j === lead && age < b.reveal + 120;
            ctx.globalAlpha = opacity * Math.min(1, local / 160) * fade * (head ? 1 : 0.62);
            const text = b.cells[j];
            const w = ctx.measureText(text).width;
            const x = b.align === "R"
              ? Math.max(3, r.gutter - w - 4 - b.indents[j])
              : Math.min(4 + b.indents[j], Math.max(3, r.gutter - w - 3));
            ctx.fillText(text, x, b.y0 + j * r.lineH);
          }
        }
        ctx.globalAlpha = 1;
      }
    };

    const loop = (now) => { draw(now); raf = requestAnimationFrame(loop); };
    const start = () => { if (!raf) raf = requestAnimationFrame(loop); };
    const stop = () => { if (raf) cancelAnimationFrame(raf); raf = null; };
    const onVisibility = () => (document.hidden ? stop() : start());

    size();
    start();
    window.addEventListener("resize", size);
    document.addEventListener("visibilitychange", onVisibility);
    document.fonts?.ready?.then(size);
    return () => {
      stop();
      window.removeEventListener("resize", size);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return <>
    <canvas ref={leftRef} className="code-rain left" aria-hidden="true" />
    <canvas ref={rightRef} className="code-rain right" aria-hidden="true" />
  </>;
}
