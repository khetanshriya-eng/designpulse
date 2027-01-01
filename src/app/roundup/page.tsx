import type { Metadata } from "next";
import Link from "next/link";
import { NewsletterCTA } from "@/components/NewsletterCTA";
import { listEditionDates } from "@/lib/data/queries";
import { listRoundups, roundupName, roundupPath, type Roundup } from "@/lib/roundup";

export const metadata: Metadata = {
  title: "Design news by week and month · Designator",
  description: "The top design stories of each week and month, picked from Designator's daily editions.",
  alternates: { canonical: "/roundup" },
};

export const revalidate = 600;

export default async function RoundupIndex() {
  const all = listRoundups(await listEditionDates(5000));
  return (
    <>
      <article className="site-container pt-14 pb-20">
        <p className="font-label text-[12px] uppercase tracking-[0.16em] text-accent mb-3">Roundups</p>
        <h1 className="font-heading text-[2.4rem] sm:text-[3rem] leading-[1.02] text-ink">Design news by week and month</h1>
        <p className="mt-3 max-w-prose text-[15px] text-ink-muted">
          Each day&apos;s top story and editor&apos;s pick, gathered on one page.
        </p>
        <div className="mt-10 grid gap-10 md:grid-cols-2">
          <List title="By week" items={all.filter((r) => r.kind === "week")} />
          <List title="By month" items={all.filter((r) => r.kind === "month")} />
        </div>
      </article>
      <NewsletterCTA />
    </>
  );
}

function List({ title, items }: { title: string; items: Roundup[] }) {
  return (
    <section>
      <h2 className="font-heading text-[1.6rem] text-ink">{title}</h2>
      <ul className="mt-3">
        {items.map((r) => (
          <li key={r.id} className="border-b border-rule">
            <Link
              href={roundupPath(r)}
              className="group flex min-h-11 items-center justify-between gap-4 py-3 text-[15px] text-ink hover:text-accent transition-colors"
            >
              <span>{roundupName(r)}</span>
              <span className="text-[12px] text-ink-subtle whitespace-nowrap">{r.days} editions</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
