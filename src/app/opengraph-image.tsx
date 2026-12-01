import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Social share card (og:image, reused for twitter:image).
 *
 * Mirrors the Product Hunt banner: purple canvas, the lime Pixelify wordmark
 * with a hard navy offset shadow, and a Space Mono tagline. The fonts are
 * bundled (assets/og, OFL, from @fontsource) because ImageResponse can't use
 * next/font; without them the card fell back to a generic sans and didn't
 * look like Designator when links were shared (fixed 2026-12-01).
 */
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Designator: your 5-minute morning briefing for design and product";

const PURPLE = "#5b3df5";
const LIME = "#d4ff3f";
const NAVY = "#1a1340";
const CREAM = "#fffaf0";

export default async function OpengraphImage() {
  const [pixelify, mono] = await Promise.all([
    readFile(join(process.cwd(), "assets/og/pixelify-sans-latin-700-normal.woff")),
    readFile(join(process.cwd(), "assets/og/space-mono-latin-400-normal.woff")),
  ]);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: PURPLE,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
          <div
            style={{
              fontFamily: "Pixelify",
              fontSize: 168,
              lineHeight: 1,
              color: LIME,
              textShadow: `6px 6px 0 ${NAVY}, 10px 10px 0 ${NAVY}`,
              letterSpacing: "-2px",
            }}
          >
            designator
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              marginTop: 56,
              fontFamily: "Space Mono",
              fontSize: 34,
              lineHeight: 1.35,
              color: CREAM,
            }}
          >
            <span>Your 5-minute morning briefing</span>
            <span>for design and product</span>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Pixelify", data: pixelify, weight: 700, style: "normal" },
        { name: "Space Mono", data: mono, weight: 400, style: "normal" },
      ],
    }
  );
}
