import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { createAdmin } from "@/lib/supabase/admin";

// A private intro page: one person sees who they were matched with, why, and
// a way to start talking. The random token in the link is the only key, so
// these pages are kept out of search engines.
export const metadata: Metadata = {
  title: "Your neighbor match · Tejido",
  robots: { index: false, follow: false },
};

type Detail = { label: string; value: string };

export default async function IntroPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const admin = createAdmin();
  const { data: intro } = await admin
    .from("intro_links")
    .select(
      "id, recipient_name, match_name, match_subtitle, match_about, match_details, match_profile_url, why_matched, icebreaker, next_step, viewed_at",
    )
    .eq("token", token)
    .maybeSingle();
  if (!intro) notFound();

  if (!intro.viewed_at) {
    await admin
      .from("intro_links")
      .update({ viewed_at: new Date().toISOString() })
      .eq("id", intro.id);
  }

  const details = (intro.match_details ?? []) as Detail[];
  const why = (intro.why_matched ?? []) as string[];

  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-10 sm:px-8 sm:py-14">
      <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-[var(--accent)]">
        ESM neighbor match
      </p>
      <h1 className="mt-3 font-display text-[2.2rem] leading-[1.08] tracking-[-0.01em] text-foreground sm:text-[2.8rem]">
        {intro.recipient_name}, meet {intro.match_name}
      </h1>
      {intro.match_subtitle && (
        <p className="mt-2 text-sm text-muted-foreground">{intro.match_subtitle}</p>
      )}

      <section className="mt-8 space-y-4 rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
        <h2 className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
          About {intro.match_name}
        </h2>
        <p className="whitespace-pre-line text-[0.98rem] leading-[1.65] text-foreground/90">
          {intro.match_about}
        </p>
        {details.length > 0 && (
          <dl className="grid gap-3 border-t pt-4 sm:grid-cols-[9rem_1fr]">
            {details.map((d) => (
              <div key={d.label} className="contents">
                <dt className="text-xs font-medium text-muted-foreground">{d.label}</dt>
                <dd className="text-sm leading-relaxed text-foreground/90">{d.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {intro.match_profile_url && (
          <a
            href={intro.match_profile_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block text-sm font-medium text-[var(--primary)] underline underline-offset-4"
          >
            See {intro.match_name}&apos;s full profile in the ESM directory
          </a>
        )}
      </section>

      {why.length > 0 && (
        <section className="mt-8 space-y-3">
          <h2 className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
            Why we matched you
          </h2>
          <ul className="space-y-2">
            {why.map((w) => (
              <li key={w} className="flex gap-3 text-[0.98rem] leading-[1.6] text-foreground/90">
                <span className="mt-[0.6em] size-1.5 shrink-0 rounded-full bg-[var(--accent)]" aria-hidden />
                <span>{w}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {intro.icebreaker && (
        <section className="mt-8 rounded-2xl border border-dashed border-[var(--accent)]/40 bg-[var(--accent)]/5 p-5 sm:p-6">
          <h2 className="font-mono text-[10px] uppercase tracking-[0.22em] text-[var(--accent)]">
            A way to start
          </h2>
          <p className="mt-2 font-display text-[1.2rem] italic leading-[1.5] text-foreground/90">
            {intro.icebreaker}
          </p>
        </section>
      )}

      {intro.next_step && (
        <p className="mt-8 text-sm leading-relaxed text-muted-foreground">{intro.next_step}</p>
      )}
    </main>
  );
}
