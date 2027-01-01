import Link from "next/link";
import { CATEGORY_META, SOURCES, type SourceCategory } from "@/data/sources";

const FOOTER_CATEGORIES: SourceCategory[] = [
  "design-tools",
  "ux-thinking",
  "inspiration",
  "youtube",
  "product",
  "tech-news",
  "ai-tools",
  "newsletters",
  "podcasts",
];

export function Footer() {
  return (
    // Always-dark arcade footer — a stable anchor regardless of page theme.
    <footer className="text-[#f5f0e8]" style={{ background: "#1a1340" }}>
      {/* Thick multi-color pixel divider caps the page. */}
      <div
        className="h-1.5"
        style={{
          background:
            "repeating-linear-gradient(90deg, #d4ff3f 0 12px, #ff4fd8 12px 24px, #00e5ff 24px 36px, #ffb800 36px 48px)",
        }}
        aria-hidden
      />
      <div className="site-container py-12">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-10">
          <div className="col-span-2 md:col-span-1">
            <span
              className="font-pixel pixel-crisp font-bold text-[1.4rem] leading-none lowercase tracking-tight"
              style={{ color: "var(--color-lime)", textShadow: "2px 2px 0 #000" }}
            >
              designator
            </span>
            <p className="mt-3 text-[13px] leading-relaxed text-white/60 max-w-xs">
              The daily briefing for product designers. {SOURCES.length}{" "}
              sources, summarized, in one tab.
            </p>
            {/* Product Hunt link without PH's vote-count badge: a live "2"
                upvotes read as weak social proof to new visitors
                (2026-11-26). */}
            <a
              href="https://www.producthunt.com/products/designator-2?utm_source=designator-footer&utm_medium=referral"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex items-center gap-2 font-label text-[12px] uppercase tracking-[0.08em] text-white/70 hover:text-[color:var(--color-lime)] transition-colors"
            >
              <span
                aria-hidden
                className="inline-flex h-6 w-6 items-center justify-center bg-[#ff6154] font-bold text-[13px] text-white"
              >
                P
              </span>
              Featured on Product Hunt ↗
            </a>
          </div>

          <div>
            <h4 className="font-label text-[11px] uppercase tracking-[0.14em] text-white/50">
              Categories
            </h4>
            <ul className="mt-3 space-y-1.5 text-[13px]">
              {FOOTER_CATEGORIES.slice(0, 5).map((slug) => (
                <li key={slug}>
                  <Link
                    href={`/category/${slug}`}
                    className="text-white/70 hover:text-[color:var(--color-lime)] transition-colors"
                  >
                    {CATEGORY_META[slug].label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="font-label text-[11px] uppercase tracking-[0.14em] text-white/50">
              More
            </h4>
            <ul className="mt-3 space-y-1.5 text-[13px]">
              {FOOTER_CATEGORIES.slice(5).map((slug) => (
                <li key={slug}>
                  <Link
                    href={`/category/${slug}`}
                    className="text-white/70 hover:text-[color:var(--color-lime)] transition-colors"
                  >
                    {CATEGORY_META[slug].label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="font-label text-[11px] uppercase tracking-[0.14em] text-white/50">
              About
            </h4>
            <ul className="mt-3 space-y-1.5 text-[13px]">
              <li>
                <Link href="/sources" className="text-white/70 hover:text-[color:var(--color-lime)] transition-colors">
                  All sources
                </Link>
              </li>
              <li>
                <Link href="/about" className="text-white/70 hover:text-[color:var(--color-lime)] transition-colors">
                  About Designator
                </Link>
              </li>
              <li>
                <Link href="/roundup" className="text-white/70 hover:text-[color:var(--color-lime)] transition-colors">
                  Weekly roundups
                </Link>
              </li>
              <li>
                <Link href="/archive" className="text-white/70 hover:text-[color:var(--color-lime)] transition-colors">
                  Archive
                </Link>
              </li>
              <li>
                <Link href="/#subscribe" className="text-white/70 hover:text-[color:var(--color-lime)] transition-colors">
                  Subscribe
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="text-white/70 hover:text-[color:var(--color-lime)] transition-colors">
                  Privacy
                </Link>
              </li>
              {/* RSS deliberately not linked here — autodiscovery lives in the
                  <head> and the About page colophon still points to /api/rss. */}
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-white/15 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-[12px] text-white/50">
          <p>© {new Date().getFullYear()} Designator. Sources retain ownership of their content.</p>
          <p>
            Edition refreshed twice daily.{" "}
            <span style={{ color: "var(--color-lime)" }} aria-hidden>✦</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
