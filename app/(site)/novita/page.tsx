import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Newspaper } from "lucide-react";
import { prisma } from "@/lib/db";
import { formatDate } from "@/lib/utils";
import { EmptyState, PageHeader } from "@/components/ui/layout";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Novità",
  description: "Comunicazioni ufficiali, aggiornamenti e novità di Riverside RP.",
};

export default async function NewsPage() {
  const posts = await prisma.newsPost.findMany({
    where: { isPublished: true },
    orderBy: { publishedAt: "desc" },
    select: { id: true, slug: true, title: true, excerpt: true, publishedAt: true },
  });

  return (
    <div className="container-page py-12 sm:py-16">
      <PageHeader
        eyebrow="Comunicazioni"
        title="Novità dalla città"
        description="Annunci ufficiali, aperture, aggiornamenti del regolamento e iniziative della community."
        crumbs={[{ label: "Home", href: "/" }, { label: "Novità" }]}
      />

      {posts.length === 0 ? (
        <EmptyState
          icon={Newspaper}
          title="Nessuna notizia pubblicata"
          description="Lo staff pubblicherà presto i primi annunci ufficiali."
          action={
            <Link href="/" className={buttonClass({ variant: "secondary", size: "sm" })}>
              Torna alla home
            </Link>
          }
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {posts.map((post) => (
            <article
              key={post.id}
              className="card-hover glass group flex flex-col rounded-2xl p-6"
            >
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-400">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-400" />
                {formatDate(post.publishedAt)}
              </div>
              <h2 className="mt-4 text-[17px] font-semibold leading-snug text-white transition group-hover:text-brand-200">
                <Link href={`/novita/${post.slug}`}>{post.title}</Link>
              </h2>
              <p className="mt-2.5 text-[13px] leading-relaxed text-slate-400">{post.excerpt}</p>
              <Link
                href={`/novita/${post.slug}`}
                className="mt-auto inline-flex items-center gap-1.5 pt-5 text-[12px] font-medium text-brand-400 transition hover:text-brand-300"
              >
                Leggi l&apos;annuncio
                <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
              </Link>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
