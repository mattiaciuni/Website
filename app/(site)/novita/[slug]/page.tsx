import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarDays } from "lucide-react";
import { prisma } from "@/lib/db";
import { formatDate } from "@/lib/utils";
import { Alert } from "@/components/ui/layout";
import { buttonClass } from "@/components/ui/button";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const post = await prisma.newsPost.findUnique({ where: { slug }, select: { title: true, excerpt: true } });
  return post ? { title: post.title, description: post.excerpt } : { title: "Notizia non trovata" };
}

export default async function NewsDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await prisma.newsPost.findUnique({ where: { slug } });

  if (!post || !post.isPublished) notFound();

  return (
    <div className="container-page max-w-3xl py-12 sm:py-16">
      <Link
        href="/novita"
        className="mb-6 inline-flex items-center gap-2 text-[12px] font-medium text-slate-500 transition hover:text-slate-300"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Tutte le novità
      </Link>

      <article className="glass rounded-3xl p-6 sm:p-9">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-400">
          <CalendarDays className="h-3.5 w-3.5" />
          {formatDate(post.publishedAt)}
        </div>
        <h1 className="mt-4 text-balance text-2xl font-semibold leading-tight tracking-tight text-white sm:text-3xl">
          {post.title}
        </h1>
        <p className="mt-4 border-l-2 border-brand-500/50 pl-4 text-[15px] leading-relaxed text-slate-300">
          {post.excerpt}
        </p>
        <div className="divider my-7" />
        <div className="space-y-4 text-[14.5px] leading-7 text-slate-400">
          {post.content.split("\n\n").map((paragraph, i) => (
            <p key={i}>{paragraph}</p>
          ))}
        </div>
      </article>

      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/bandi" className={buttonClass({ variant: "secondary" })}>
          Scopri i bandi aperti
        </Link>
        <Link href="/login" className={buttonClass()}>
          Accedi al portale
        </Link>
      </div>

      <Alert tone="info" className="mt-6">
        Per comunicazioni ufficiali e supporto apri un ticket nel Discord di Riverside RP.
      </Alert>
    </div>
  );
}
