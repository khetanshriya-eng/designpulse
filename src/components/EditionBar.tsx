"use client";

import { useEffect, useState } from "react";
import { getEditionName } from "@/lib/editionName";
import { formatEditionDateParts } from "@/lib/format";
import { EditionPicker, loadEditionDates } from "./EditionPicker";
import { todayIst } from "@/lib/lost";
import { ShareEditionButton } from "./ShareEditionButton";
import { SITE_URL } from "@/lib/site";

/**
 * Identity bar for an edition, below the category tabs: the quirky edition
 * name over its date (tap to open the date picker) on the left, share on the
 * right.
 *
 * `live` (homepage only): the day's edition is produced by the morning
 * pipeline (~06:00 IST), so between IST midnight and the drop the newest
 * edition in the DB is still yesterday's. Rather than sit on a stale date all
 * morning, the bar rolls the header to *today* at midnight and shows a
 * countdown to the drop — the existing content stays visible underneath until
 * the pipeline refreshes it (and busts the cache). Per-date edition pages are
 * never `live` — they're fixed snapshots.
 */
const IST_OFFSET_MS = 5.5 * 3_600_000;
const MORNING_DROP_HOUR = 6; // 00:30 UTC pipeline ≈ 06:00 IST
const GRACE_HOUR = 9; // past this (IST) with no drop, stop the optimistic roll

type Live = { rolledDate: string; countdownMs: number | null } | null;

/**
 * Decide the live state from the viewer's clock, entirely in IST (the
 * editorial timezone) so it's identical for every visitor regardless of where
 * they are. Returns null = show the real edition + share (normal bar).
 */
function computeLive(editionDate: string): Live {
  const istMs = Date.now() + IST_OFFSET_MS;
  const d = new Date(istMs); // read its UTC fields as IST wall-clock
  const istDate = d.toISOString().slice(0, 10);
  // Today's edition is already here (or this is a future/edge case) → normal.
  if (editionDate >= istDate) return null;
  // The morning drop should have landed by GRACE_HOUR; if it hasn't, stop
  // pretending and just show the real (previous) edition honestly.
  if (d.getUTCHours() >= GRACE_HOUR) return null;

  const sinceMidnightMs =
    (d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds()) *
      1000 +
    d.getUTCMilliseconds();
  const dropMs = istMs - sinceMidnightMs + MORNING_DROP_HOUR * 3_600_000;
  const remaining = dropMs - istMs;
  // remaining <= 0 → we're in the brief 06:00-09:00 window where the pipeline
  // is running but content hasn't flipped yet: "cooking, any minute".
  return { rolledDate: istDate, countdownMs: remaining > 0 ? remaining : null };
}

function fmtCountdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${hh}:${p(mm)}:${p(ss)}`;
}

export function EditionBar({
  date,
  live = false,
}: {
  date: string;
  live?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // null until mounted — the awaiting state depends on the viewer's clock,
  // which the static/ISR server can't know, so we compute it post-mount to
  // avoid a hydration mismatch (SSR + first paint = the plain, real edition).
  const [liveState, setLiveState] = useState<Live>(null);

  useEffect(() => {
    if (!live) return;
    const tick = () => setLiveState(computeLive(date));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [live, date]);

  // Warm the edition list while the browser is idle so the picker opens
  // instantly (it used to fetch on first click and could take seconds).
  useEffect(() => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    const warm = () => void loadEditionDates();
    if (w.requestIdleCallback) w.requestIdleCallback(warm);
    else setTimeout(warm, 1500);
  }, []);

  const awaiting = liveState !== null;
  const shownDate = awaiting ? liveState.rolledDate : date;
  const name = getEditionName(shownDate);
  const isToday = live || shownDate === todayIst();

  return (
    <div className="site-container">
      <div className="relative grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-3 gap-y-3 pt-4 pb-2 sm:flex sm:flex-wrap sm:justify-between">
        {/* What this is, in words: "Today's edition · date", then the
            edition's own name. A bare name read as a mystery heading to
            first-time visitors (2026-11-26). */}
        <div className="order-1 min-w-0 flex-1">
          <p className="font-label text-[11px] uppercase tracking-[0.14em] text-accent">
            {isToday ? "Today's edition" : "Edition"}
            {/* Weekday only from sm up: on phones it pushed this line edge to edge. */}
            <span className="text-ink-subtle">
              {" · "}
              <span className="hidden sm:inline">{formatEditionDateParts(shownDate).weekday}, </span>
              {formatEditionDateParts(shownDate).date}
            </span>
          </p>
          <h2
            className="mt-0.5 font-heading text-[1.5rem] sm:text-[1.7rem] leading-[1.1] text-ink truncate"
            title="Every daily edition gets its own name"
          >
            {name}
          </h2>
        </div>

        {/* Phones: share sits beside the edition it copies, Past editions
            wraps below. From sm up: both buttons together on the right. */}
        <div className="contents sm:flex sm:order-2 sm:items-center sm:gap-3 sm:shrink-0">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-haspopup="dialog"
            aria-expanded={open}
            data-snow className="order-3 sm:order-none justify-self-start group inline-flex self-start items-center gap-2 p-2 sm:px-3 sm:py-2 font-pixel text-[12px] uppercase tracking-[0.06em] text-ink bg-[color:var(--color-card)] border-[3px] border-[color:var(--card-border)] shadow-[3px_3px_0_var(--card-shadow)] transition-transform hover:-translate-y-0.5"
          >
            Past editions
            <span
              aria-hidden
              className={`inline-flex items-center justify-center w-4 h-4 bg-lime border-2 border-[#1a1340] transition-transform ${
                open ? "rotate-180" : ""
              }`}
            >
              <svg width="8" height="8" viewBox="0 0 10 10" fill="none" shapeRendering="crispEdges">
                <path d="M1 3l4 4 4-4" stroke="#1a1340" strokeWidth="2" />
              </svg>
            </span>
          </button>
          <div className="order-2 sm:order-none shrink-0 self-center sm:self-auto">
            {awaiting ? (
              <NextDropChip ms={liveState.countdownMs} />
            ) : (
              <ShareEditionButton editionUrl={`${SITE_URL}/edition/${date}`} />
            )}
          </div>
        </div>

        <EditionPicker open={open} onClose={() => setOpen(false)} currentDate={date} />
      </div>
    </div>
  );
}

/**
 * Countdown to the morning drop. Pixel chip on the card surface (so it reads
 * in both themes), a pulsing lime dot, and a monospace tabular timer.
 */
function NextDropChip({ ms }: { ms: number | null }) {
  return (
    <div
      data-snow className="shrink-0 self-start inline-flex items-center gap-2.5 p-2 sm:px-3 sm:py-2 border-[3px] border-[color:var(--card-border)] bg-[color:var(--color-card)] shadow-[3px_3px_0_var(--card-shadow)]"
      title="When today's fresh edition is expected"
      aria-live="polite"
    >
      <span
        className="edition-pulse w-2 h-2 shrink-0"
        style={{ background: "var(--color-lime)" }}
        aria-hidden
      />
      <span className="flex flex-col leading-none gap-0.5">
        <span className="font-label text-[10px] sm:text-[11px] uppercase tracking-[0.14em] text-ink-subtle">
          {ms === null ? "Fresh pixels cooking" : "Next drop in"}
        </span>
        <span className="font-mono text-[13px] sm:text-[15px] font-bold text-ink tabular-nums">
          {ms === null ? "any minute…" : fmtCountdown(ms)}
        </span>
      </span>
    </div>
  );
}
