"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

/**
 * Pixel snow. Flakes fall BEHIND the text and cards, settle on the top edge of
 * cards and buttons, and get swept off by the cursor (or a finger).
 *
 * Three layers, none of which can be clicked:
 *  - back:  fixed canvas at z-index -1 (falling flakes; needs `.snowing` on body)
 *  - piles: one small canvas per ledge at document coordinates, so the browser
 *           scrolls them with the page and they never lag behind their card
 *  - front: fixed canvas for the bits that fly off when swept
 *
 * With reduced motion on, nothing falls or flies: the settled snow just sits.
 */
const P = 4; // pixel size
const KEY = "designator-snow";
const HEADER = 97;

type Ledge = { el: HTMLElement; cv: HTMLCanvasElement; x: number; y: number; w: number; max: number; h: number[]; dirty: boolean };
type Bit = { x: number; y: number; vx: number; vy: number; life: number };
type Flake = { x: number; y: number; size: number; v: number; p: number };

function readPref(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

/** Page position from the layout, so a card's hover lift doesn't move its snow. */
function place(el: HTMLElement) {
  let x = 0;
  let y = 0;
  let n: HTMLElement | null = el;
  while (n) {
    x += n.offsetLeft + (n === el ? 0 : n.clientLeft);
    y += n.offsetTop + (n === el ? 0 : n.clientTop);
    n = n.offsetParent as HTMLElement | null;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

const subscribeScroll = (cb: () => void) => {
  window.addEventListener("scroll", cb, { passive: true });
  return () => window.removeEventListener("scroll", cb);
};

export function Snow() {
  const [on, setOn] = useState(readPref);
  const back = useRef<HTMLCanvasElement>(null);
  const front = useRef<HTMLCanvasElement>(null);
  const piles = useRef<HTMLDivElement>(null);
  // Same rule as ScrollTop, which takes this corner once it appears.
  const lifted = useSyncExternalStore(subscribeScroll, () => window.scrollY > window.innerHeight, () => false);

  useEffect(() => {
    const backCv = back.current;
    const frontCv = front.current;
    const host = piles.current;
    const bg = backCv?.getContext("2d");
    const fg = frontCv?.getContext("2d");
    if (!on || !backCv || !frontCv || !host || !bg || !fg) return;

    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const dark = () => document.documentElement.dataset.theme === "dark";
    let ledges: Ledge[] = [];
    let flakes: Flake[] = [];
    let bits: Bit[] = [];
    let W = 0;
    let H = 0;
    let raf = 0;
    let last = 0;
    let swept = false;
    let cursor: { x: number; y: number } | null = null;
    document.body.classList.add("snowing");

    const resize = () => {
      W = document.documentElement.clientWidth;
      H = window.innerHeight;
      for (const c of [backCv, frontCv]) {
        c.width = W;
        c.height = H;
      }
      const count = Math.round(Math.min(60, Math.max(22, (W * H) / 19_000)));
      flakes = Array.from({ length: count }, () => ({
        x: Math.random() * W,
        y: HEADER + Math.random() * (H - HEADER),
        size: Math.random() < 0.3 ? 6 : 4,
        v: 0.7 + Math.random() * 1.1,
        p: Math.random() * 6.28,
      }));
      measure();
    };

    /** Find the ledges and keep the snow already on the ones that stayed. */
    const measure = () => {
      const els = [...document.querySelectorAll<HTMLElement>("#app-scroll .surface-card, #app-scroll [data-snow]")]
        // Cards in a row that scrolls sideways (Shorts on phones) get none: it
        // would stay behind when the row moves, and widen the page.
        .filter((el) => {
          const row = el.closest<HTMLElement>("[data-side-scroll]");
          return !row || row.scrollWidth <= row.clientWidth;
        });
      const boxes = els.map((el) => ({ el, ...place(el) })).filter((b) => b.w > 40 && b.h > 20);
      // Text outside the cards counts as "above" too, so snow never touches it.
      const text = [...document.querySelectorAll<HTMLElement>("#main h1, #main h2, #main p")]
        .filter((el) => !el.closest(".surface-card, [data-snow]"))
        .map((el) => ({ el, ...place(el) }))
        .filter((b) => b.w > 0 && b.h > 0);
      const above = [...boxes, ...text];
      const kept: Ledge[] = [];
      for (const b of boxes) {
        // Never pile higher than the gap to whatever sits above.
        let gap = Infinity;
        for (const o of above) {
          if (o.el === b.el || o.x + o.w <= b.x || o.x >= b.x + b.w) continue;
          if (o.y < b.y && o.y + o.h <= b.y + 4) gap = Math.min(gap, b.y - (o.y + o.h));
        }
        const max = Math.min(b.w > 600 ? 5 : 4, Math.floor((gap - 6) / P));
        if (max < 1) continue;
        const cols = Math.floor((b.w - 4) / P);
        const old = ledges.find((l) => l.el === b.el);
        if (old && old.h.length === cols && old.max === max) {
          if (old.x !== b.x || old.y !== b.y) {
            old.x = b.x;
            old.y = b.y;
            moveTo(old);
          }
          kept.push(old);
          continue;
        }
        const seed = b.x * 0.013 + b.y * 0.007;
        const cv = old?.cv ?? host.appendChild(document.createElement("canvas"));
        const l: Ledge = {
          el: b.el, cv, x: b.x, y: b.y, w: b.w, max, dirty: true,
          h: Array.from({ length: cols }, (_, i) =>
            Math.max(0, Math.min(max, Math.round(max * 0.5 + Math.sin(i * 0.21 + seed) * 1.1 + Math.sin(i * 0.07 + seed * 2) * 1.2)))),
        };
        moveTo(l);
        kept.push(l);
      }
      for (const l of ledges) if (!kept.some((k) => k.cv === l.cv)) l.cv.remove();
      ledges = kept;
      paintPiles();
    };

    const moveTo = (l: Ledge) => {
      l.cv.style.cssText = `position:absolute;left:${l.x + 2}px;top:${l.y - l.max * P - 2}px;pointer-events:none`;
    };

    const paintPiles = () => {
      const night = dark();
      for (const l of ledges) {
        if (!l.dirty) continue;
        l.dirty = false;
        l.cv.width = l.h.length * P;
        l.cv.height = l.max * P + 4;
        const g = l.cv.getContext("2d");
        if (!g) continue;
        const base = l.max * P + 2;
        for (let i = 0; i < l.h.length; i++) {
          const h = l.h[i] * P;
          if (!h) continue;
          const x = i * P;
          g.fillStyle = night ? "#f5f0e8" : "#ffffff";
          g.fillRect(x, base - h, P, h + 2);
          g.fillStyle = night ? "#b9abff" : "#d9d2ff";
          if (l.h[i] > 1) g.fillRect(x, base - 2, P, 4);
          if (night) continue; // white on navy needs no outline
          g.fillStyle = "#1a1340";
          g.fillRect(x, base - h - 2, P, 2);
          const left = h - (l.h[i - 1] ?? 0) * P;
          const right = h - (l.h[i + 1] ?? 0) * P;
          if (left > 0) g.fillRect(x, base - h, 2, left);
          if (right > 0) g.fillRect(x + P - 2, base - h, 2, right);
        }
      }
    };

    const sweep = (cx: number, cy: number, dx: number, reach: number) => {
      const px = cx + window.scrollX;
      const py = cy + window.scrollY;
      let hit = false;
      for (const l of ledges) {
        if (py < l.y - l.max * P - 14 || py > l.y + 14) continue;
        const c = Math.floor((px - l.x) / P);
        for (let k = Math.max(0, c - reach); k <= Math.min(l.h.length - 1, c + reach); k++) {
          if (!l.h[k]) continue;
          if (!reduced.matches && bits.length < 500) {
            for (let j = 0; j < Math.min(2, l.h[k]); j++) {
              bits.push({
                x: l.x + k * P - window.scrollX,
                y: l.y - j * P - window.scrollY,
                vx: Math.max(-4, Math.min(4, dx * 0.12)) + (Math.random() - 0.5) * 2,
                vy: -1.4 - Math.random() * 2.2,
                life: 1,
              });
            }
          }
          l.h[k] = 0;
          l.dirty = true;
          hit = true;
        }
      }
      if (!hit) return;
      paintPiles();
      if (!swept) {
        swept = true;
        (window as unknown as { clarity?: (...a: unknown[]) => void }).clarity?.("event", "snow_sweep");
      }
    };

    const onPointer = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const from = cursor ?? { x: e.clientX, y: e.clientY };
      const dx = e.clientX - from.x;
      const dy = e.clientY - from.y;
      // Fast moves skip pixels: sweep along the whole path.
      const steps = Math.min(30, Math.max(1, Math.ceil(Math.hypot(dx, dy) / 24)));
      for (let i = 1; i <= steps; i++) sweep(from.x + (dx * i) / steps, from.y + (dy * i) / steps, dx, 4);
      cursor = { x: e.clientX, y: e.clientY };
    };
    const onTouch = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      const dx = cursor && e.type === "touchmove" ? t.clientX - cursor.x : 0;
      sweep(t.clientX, t.clientY, dx, 9);
      cursor = { x: t.clientX, y: t.clientY };
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (now - last < 30) return; // ~30 fps suits the pixels and the battery
      last = now;
      const night = dark();
      bg.clearRect(0, 0, W, H);
      const sx = window.scrollX;
      const sy = window.scrollY;
      const near = ledges.filter((l) => l.y - sy > HEADER && l.y - sy < H + 40);
      for (const f of flakes) {
        f.y += f.v;
        f.p += 0.024;
        f.x += Math.sin(f.p) * 0.5;
        for (const l of near) {
          const c = Math.floor((f.x + sx - l.x) / P);
          if (c < 0 || c >= l.h.length) continue;
          const top = l.y - sy - l.h[c] * P;
          if (f.y + f.size < top || f.y > l.y - sy) continue;
          // Settle, but keep the slope gentle so it reads as a drift.
          if (l.h[c] < l.max && l.h[c] <= Math.min(l.h[c - 1] ?? l.h[c], l.h[c + 1] ?? l.h[c])) {
            l.h[c]++;
            if (c + 1 < l.h.length && l.h[c + 1] < l.h[c]) l.h[c + 1]++;
            l.dirty = true;
          }
          f.y = H + 1;
          break;
        }
        if (f.y > H) {
          f.y = HEADER - f.size;
          f.x = Math.random() * W;
        }
        bg.fillStyle = night ? (f.size > 4 ? "#ffffff" : "#b9abff") : f.size > 4 ? "#8f80f7" : "#b3a8fa";
        bg.fillRect(Math.round(f.x / 2) * 2, Math.round(f.y / 2) * 2, f.size, f.size);
      }
      paintPiles();
      if (bits.length) {
        fg.clearRect(0, 0, W, H);
        for (const b of bits) {
          b.x += b.vx;
          b.y += b.vy;
          b.vy += 0.3;
          b.life -= 0.035;
          fg.fillStyle = night ? "#6455d6" : "#8f80f7";
          fg.fillRect(Math.round(b.x) - 1, Math.round(b.y) - 1, 6, 6);
          fg.fillStyle = "#ffffff";
          fg.fillRect(Math.round(b.x), Math.round(b.y), 4, 4);
        }
        bits = bits.filter((b) => b.life > 0);
        if (!bits.length) fg.clearRect(0, 0, W, H);
      }
    };

    const start = () => {
      cancelAnimationFrame(raf);
      bg.clearRect(0, 0, W, H);
      if (!reduced.matches) raf = requestAnimationFrame(frame);
    };
    const repaint = () => {
      for (const l of ledges) l.dirty = true;
      paintPiles();
    };

    resize();
    start();
    // Images, fonts, page changes and panels all move cards: look again when
    // the page changes size, and every 1.5 s for moves that don't.
    const ro = new ResizeObserver(() => measure());
    ro.observe(document.body);
    const timer = setInterval(() => {
      if (!document.hidden) measure();
    }, 1500);
    const theme = new MutationObserver(repaint);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("touchstart", onTouch, { passive: true });
    window.addEventListener("touchmove", onTouch, { passive: true });
    reduced.addEventListener("change", start);

    return () => {
      cancelAnimationFrame(raf);
      clearInterval(timer);
      ro.disconnect();
      theme.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("touchstart", onTouch);
      window.removeEventListener("touchmove", onTouch);
      reduced.removeEventListener("change", start);
      document.body.classList.remove("snowing");
      host.replaceChildren();
      bg.clearRect(0, 0, W, H);
      fg.clearRect(0, 0, W, H);
    };
  }, [on]);

  const toggle = () => {
    const next = !on;
    setOn(next);
    try {
      localStorage.setItem(KEY, next ? "on" : "off");
    } catch {
      /* private mode: the choice lasts for this page */
    }
    if (!next) (window as unknown as { clarity?: (...a: unknown[]) => void }).clarity?.("event", "snow_off");
  };

  return (
    <>
      <canvas ref={back} aria-hidden className="pointer-events-none fixed left-0 top-0 -z-10" />
      <div ref={piles} aria-hidden className="pointer-events-none absolute left-0 top-0 z-[5] h-0 w-0" />
      <canvas ref={front} aria-hidden className="pointer-events-none fixed left-0 top-0 z-[6]" />
      <button
        type="button"
        onClick={toggle}
        aria-pressed={on}
        aria-label="Snow"
        className={`fixed right-5 z-40 inline-flex h-11 min-w-11 items-center justify-center gap-2 border-[3px] border-[color:var(--card-border)] px-2 font-pixel text-[12px] uppercase tracking-[0.06em] shadow-[3px_3px_0_var(--card-shadow)] transition-[bottom] duration-200 motion-reduce:transition-none sm:px-3 ${lifted ? "bottom-[76px]" : "bottom-5"} ${on ? "bg-[color:var(--color-lime)] text-[#1a1340]" : "bg-[color:var(--color-card)] text-ink"}`}
      >
        <svg width="18" height="18" viewBox="0 0 11 11" fill="currentColor" shapeRendering="crispEdges" aria-hidden>
          <path d="M5 0h1v11H5zM0 5h11v1H0zM2 2h1v1H2zM3 3h1v1H3zM8 2h1v1H8zM7 3h1v1H7zM3 7h1v1H3zM2 8h1v1H2zM7 7h1v1H7zM8 8h1v1H8z" />
        </svg>
        <span className="hidden sm:inline">{on ? "Snow on" : "Snow off"}</span>
      </button>
    </>
  );
}
