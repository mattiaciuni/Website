import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarClock, Info, Users } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isTenderOpen, tenderAvailability } from "@/lib/tenders";
import { formatDate, humanStatus, statusTone } from "@/lib/utils";
import { Alert, Badge, PageHeader } from "@/components/ui/layout";
import { buttonClass } from "@/components/ui/button";
import { TenderForm } from "@/components/dashboard/tender-form";

export default async function TenderApplicationPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ ok?: string }>;
}) {
  const { slug } = await params;
  const { ok } = await searchParams;
  const user = await requireUser(`/dashboard/candidature/${slug}`);

  const tender = await prisma.tender.findUnique({
    where: { slug },
    include: { questions: { orderBy: { order: "asc" } } },
  });
  if (!tender || !tender.isActive) notFound();

  const [application, approvedCount, profile] = await Promise.all([
    prisma.tenderApplication.findUnique({
      where: { tenderId_userId: { tenderId: tender.id, userId: user.id } },
      include: { answers: { orderBy: { order: "asc" } } },
    }),
    prisma.tenderApplication.count({ where: { tenderId: tender.id, status: "APPROVED" } }),
    prisma.userProfile.findUnique({ where: { userId: user.id } }),
  ]);

  const open = isTenderOpen(tender);
  const { remaining, full } = tenderAvailability(tender.slots, approvedCount);
  const locked = Boolean(
    application && ["SUBMITTED", "IN_REVIEW", "INTERVIEW", "APPROVED"].includes(application.status)
  );

  const blockers: string[] = [];
  if (user.verificationStatus !== "VERIFIED") blockers.push("Completa la verifica Discord dalla dashboard.");
  if (!open) blockers.push("Il bando non è aperto: non è possibile inviare la candidatura.");
  if (full) blockers.push("I posti disponibili sono esauriti.");

  const initialBase: Record<string, string> = {
    icName: application?.icName ?? profile?.firstName ?? "",
    icSurname: application?.icSurname ?? profile?.lastName ?? "",
    oocName:
      application?.oocName ??
      [profile?.firstName, profile?.lastName].filter(Boolean).join(" ") ??
      "",
    steamHex: application?.steamHex ?? user.steamHex ?? "",
    steamId: application?.steamId ?? user.steamId ?? "",
    age: application?.age?.toString() ?? "",
    rpHours: application?.rpHours?.toString() ?? String(profile?.rpExperienceHours ?? ""),
    previousExperience: application?.previousExperience ?? profile?.generalExperience ?? profile?.previousServers ?? "",
    availability: application?.availability ?? profile?.weeklyAvailability ?? "",
    motivation: application?.motivation ?? profile?.motivation ?? "",
    skills: application?.skills ?? profile?.playedRoles ?? "",
  };

  return (
    <div>
      <Link
        href="/dashboard/candidature"
        className="mb-4 inline-flex items-center gap-2 text-[12px] font-medium text-slate-500 transition hover:text-slate-300"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Le tue candidature
      </Link>

      <PageHeader
        eyebrow={tender.category}
        title={`Candidatura — ${tender.name}`}
        description={tender.shortDescription}
        actions={
          application ? (
            <Badge tone={statusTone(application.status)} dot>
              {humanStatus(application.status)}
            </Badge>
          ) : (
            <Badge tone={open ? "success" : "neutral"} dot>
              {open ? "Bando aperto" : "Bando chiuso"}
            </Badge>
          )
        }
      />

      {ok && (
        <Alert tone="success" className="mb-5">
          Candidatura inviata con successo. Lo staff competente la valuterà a breve.
        </Alert>
      )}
      {!open && !application && (
        <Alert tone="warning" className="mb-5">
          Questo bando è chiuso e non accetta nuove candidature.{" "}
          <Link href="/bandi" className="font-medium underline underline-offset-2">
            Scopri gli altri bandi
          </Link>
          .
        </Alert>
      )}

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <div className="glass flex items-center gap-3 rounded-xl p-3.5">
          <Users className="h-4 w-4 text-brand-400" />
          <div>
            <p className="text-[10.5px] uppercase tracking-wider text-slate-500">Posti</p>
            <p className="text-[12.5px] font-semibold text-white">
              {full ? "Esauriti" : `${remaining} disponibili`}
            </p>
          </div>
        </div>
        <div className="glass flex items-center gap-3 rounded-xl p-3.5">
          <CalendarClock className="h-4 w-4 text-brand-400" />
          <div>
            <p className="text-[10.5px] uppercase tracking-wider text-slate-500">Chiusura</p>
            <p className="text-[12.5px] font-semibold text-white">
              {tender.closesAt ? formatDate(tender.closesAt) : "Fino a esaurimento"}
            </p>
          </div>
        </div>
        <div className="glass flex items-center gap-3 rounded-xl p-3.5">
          <Info className="h-4 w-4 text-brand-400" />
          <div>
            <p className="text-[10.5px] uppercase tracking-wider text-slate-500">Requisiti</p>
            <p className="text-[12.5px] font-semibold text-white">{tender.questions.length} domande</p>
          </div>
        </div>
      </div>

      <TenderForm
        tender={{
          id: tender.id,
          slug: tender.slug,
          name: tender.name,
          category: tender.category,
        }}
        questions={tender.questions}
        application={application}
        initialBase={initialBase}
        canSubmit={blockers.length === 0}
        blockers={blockers}
      />

      {!locked && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-5">
          <p className="text-[12px] leading-relaxed text-slate-500">
            Vuoi conoscere meglio il bando? Consulta la pagina pubblica con requisiti e dettagli.
          </p>
          <Link href={`/bandi/${tender.slug}`} className={buttonClass({ variant: "secondary", size: "sm" })}>
            Dettagli del bando
          </Link>
        </div>
      )}
    </div>
  );
}
