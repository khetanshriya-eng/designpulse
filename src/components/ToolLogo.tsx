"use client";

import { useState } from "react";

/**
 * The tool's own logo for "In your tools": its site's favicon, fetched the
 * same way as source logos (Google's favicon service), so it's the vendor's
 * real asset, never a redrawn one. Hides itself if the icon fails to load.
 */
const DOMAINS: Record<string, string> = {
  figma: "figma.com",
  figjam: "figma.com",
  adobe: "adobe.com",
  photoshop: "adobe.com",
  illustrator: "adobe.com",
  indesign: "adobe.com",
  lightroom: "adobe.com",
  firefly: "adobe.com",
  "after effects": "adobe.com",
  premiere: "adobe.com",
  framer: "framer.com",
  canva: "canva.com",
  sketch: "sketch.com",
  penpot: "penpot.app",
  procreate: "procreate.com",
  spline: "spline.design",
  webflow: "webflow.com",
  rive: "rive.app",
  affinity: "affinity.serif.com",
  protopie: "protopie.io",
  uizard: "uizard.io",
  relume: "relume.io",
};

export function ToolLogo({ tool, className = "" }: { tool: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  const domain = DOMAINS[tool.toLowerCase()];
  if (!domain || failed) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`https://www.google.com/s2/favicons?domain=${domain}&sz=128`}
      alt=""
      aria-hidden
      onError={() => setFailed(true)}
      className={`shrink-0 object-contain bg-[#fffaf0] border-2 border-[#fffaf0] ${className}`}
    />
  );
}
