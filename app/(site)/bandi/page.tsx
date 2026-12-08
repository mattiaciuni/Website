import type { Metadata } from "next";
import Link from "next/link";
import { Filter, LayoutGrid, Search, SlidersHorizontal } from "lucide-react";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { isTenderOpen } from "@/lib/tenders";
import { EmptyState, PageHeader } from "@/components/ui/layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { TenderCard } from "@/components/site/tender-card";

export const metadata: Metadata = {
  title: "Bandi",
  description:
    "Tutti i bandi di Riverside RP: attività, fazioni, EMS, LSPD, staff e streamer. Candidature reali dal portale.",
};

const CATEGORIES = ["Attività", "Giustizia", "Sanità", "Staff", "Community"];

export default async function TendersPage({
  searchParams,
}: {
  searchParams: Promise<{ categoria?: string; q?: string; stato?: string }>;
}) {
  const params = await searchParams;
  const user = await getSessionUser();
  const category = params.categoria || "";
  const query = (params.q || "").trim().toLowerCase();
  const statusFilter = params.stato || "tutti";

  const tenders = await prisma.tender.findMany({
    where: { isActive: true, status: { in: ["OPEN", "CLOSED"] } },
    orderBy: [{ sortOrder: "asc" }],
    select: {
      id: true,
      slug: true,
      name: true,
      category: true,
      shortDescription: true,
      slots: true,
      closesAt: true,
      opensAt: true,
      status: true,
      isActive: true,
      logoUrl: true,
    },
  });

  const approvedGroups = tenders.length
    ? await prisma.tenderApplication.groupBy({
        by: ["tenderId"],
        where: { tenderId: { in: tenders.map((t) => t.id) }, status: "APPROVED" },
        _count: { _all: true },
      })
    : [];
  const approvedByTender = new Map(approvedGroups.map((g) => [g.tenderId, g._count._all]));

  const enriched = tenders
    .map((t) => ({
      ...t,
      isOpen: isTenderOpen(t),
      approved: approvedByTender.get(t.id) ?? 0,
    }))
    .filter((t) => {
      if (category && t.category !== category) return false;
      if (query && !`${t.name} ${t.shortDescription} ${t.category}`.toLowerCase().includes(query))
        return false;
      if (statusFilter === "aperti" && !t.isOpen) return false;
      if (statusFilter === "chiusi" && t.isOpen) return false;
      return true;
    })
    .sort((a, b) => Number(b.isOpen) - Number(a.isOpen) || a.name.localeCompare(b.name));

  const openCount = enriched.filter((t) => t.isOpen).length;
  const hasFilters = Boolean(category || query || (params.stato && params.stato !== "tutti"));

  return (
    <div className="container-page py-12 sm:py-16">
      <PageHeader
        eyebrow="Opportunità"
        title="Bandi Riverside RP"
        description="Candidature reali per attività, fazioni e staff. Ogni bando ha requisiti e domande dedicate. La candidatura viene numerata e valutata dallo staff competente."
        crumbs={[{ label: "Home", href: "/" }, { label: "Bandi" }]}
        actions={
          <>
            <Badge tone="success" dot>
              {openCount} aperti
            </Badge>
            <Badge tone="neutral">
              <LayoutGrid className="h-3 w-3" /> {enriched.length} totali
            </Badge>
          </>
        }
      />

      <form className="glass mb-8 grid gap-3 rounded-2xl p-4 sm:grid-cols-[1fr_190px_170px_auto] sm:items-end">
        <div>
          <label className="label-base" htmlFor="q">
            Cerca
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <Input
              id="q"
              name="q"
              defaultValue={params.q ?? ""}
              placeholder="Nome del bando o attività…"
              className="pl-9"
            />
          </div>
        </div>
        <div>
          <label className="label-base" htmlFor="categoria">
            Categoria
          </label>
          <Select id="categoria" name="categoria" defaultValue={category}>
            <option value="">Tutte</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label className="label-base" htmlFor="stato">
            Stato
          </label>
          <Select id="stato" name="stato" defaultValue={statusFilter}>
            <option value="tutti">Tutti</option>
            <option value="aperti">Solo aperti</option>
            <option value="chiusi">Solo chiusi</option>
          </Select>
        </div>
        <Button type="submit">
          <SlidersHorizontal className="h-4 w-4" /> Filtra
        </Button>
      </form>

      {hasFilters && (
        <div className="mb-6 flex flex-wrap items-center gap-2 text-[12px] text-slate-500">
          <Filter className="h-3.5 w-3.5" /> Filtri attivi:
          {query && <Badge tone="brand">ricerca “{params.q}”</Badge>}
          {category && <Badge tone="brand">{category}</Badge>}
          {statusFilter !== "tutti" && <Badge tone="brand">{statusFilter}</Badge>}
          <Link href="/bandi" className="ml-1 text-slate-400 underline-offset-2 hover:text-white hover:underline">
            Azzera
          </Link>
        </div>
      )}

      {enriched.length === 0 ? (
        <EmptyState
          icon={Search}
          title="Nessun bando trovato"
          description="Prova a modificare i filtri o torna più tardi: lo staff pubblica nuove opportunità periodicamente."
          action={
            <Link href="/bandi" className="text-[13px] font-medium text-brand-400 hover:text-brand-300">
              Mostra tutti i bandi
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {enriched.map((tender) => (
            <TenderCard key={tender.id} tender={tender} />
          ))}
        </div>
      )}

      <div className="mt-10 flex flex-col items-start justify-between gap-4 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-5 sm:flex-row sm:items-center">
        <div>
          <p className="text-[13.5px] font-semibold text-white">Come funziona la candidatura</p>
          <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-slate-500">
            Accedi con Discord, compila il modulo dedicato e invia. Puoi seguire lo stato dalla tua
            area personale. Lo staff può richiedere un colloquio o chiedere modifiche.
          </p>
        </div>
        <Link
          href={user ? "/dashboard/candidature" : "/login?next=/dashboard/candidature"}
          className="shrink-0 text-[13px] font-medium text-brand-400 hover:text-brand-300"
        >
          {user ? "Le tue candidature →" : "Accedi per candidarti →"}
        </Link>
      </div>
    </div>
  );
}
