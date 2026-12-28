"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";

/**
 * Year-end snow (canvas option 11B, picked 28 Dec 2026). Shows until the end
 * of 4 January 2027 IST, then never loads its code again. Safe to delete this
 * file, Snow.tsx, the `.snowing` rule and the `data-snow` attributes after that.
 */
const ENDS = Date.parse("2027-01-05T00:00:00+05:30");
const Snow = dynamic(() => import("./Snow").then((m) => m.Snow), { ssr: false });
const subscribe = () => () => {};

export function Season() {
  // Decided in the browser, not at build time: pages are cached.
  const on = useSyncExternalStore(subscribe, () => Date.now() < ENDS, () => false);
  return on ? <Snow /> : null;
}
