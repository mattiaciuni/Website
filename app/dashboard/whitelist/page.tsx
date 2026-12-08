import Link from "next/link";
import { CheckCircle2, CircleAlert, FileText, ShieldCheck } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { humanStatus, statusTone } from "@/lib/utils";
import { Alert, Badge, PageHeader } from "@/components/ui/layout";
import { WhitelistForm } from "@/components/dashboard/whitelist-form";

export default async function WhitelistPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser("/dashboard/whitelist");

  const [questions, application, regulation, background, profile] = await Promise.all([
    prisma.whitelistQuestion.findMany({ where: { isActive: true }, orderBy: { order: "asc" } }),
    prisma.whitelistApplication.findFirst({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
      include: { answers: { orderBy: { order: "asc" } } },
    }),
    prisma.regulation.findFirst({
      where: { isPublished: true },
      orderBy: { publishedAt: "desc" },
      select: { id: true, version: true, title: true },
    }),
    prisma.background.findFirst({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
      select: { status: true },
    }),
    prisma.userProfile.findUnique({ where: { userId: user.id } }),
  ]);

  const backgroundOk = Boolean(
    background && ["SUBMITTED", "IN_REVIEW", "APPROVED"].includes(background.status)
  );

  const blockers: string[] = [];
  if (user.verificationStatus !== "VERIFIED") blockers.push("Completa la verifica Discord dalla dashboard.");
  if (!backgroundOk) blockers.push("Invia il background del personaggio dalla sezione Background.");
  if (!regulation) blockers.push("Il regolamento non è ancora pubblicato.");

  const initialBase: Record<string, string> = {
    icName: application?.icName ?? "",
    icSurname: application?.icSurname ?? "",
    oocName:
      application?.oocName ??
      [profile?.firstName, profile?.lastName].filter(Boolean).join(" ") ??
      "",
    realAge: application?.realAge?.toString() ?? "",
    characterAge: application?.characterAge?.toString() ?? "",
    steamHex: application?.steamHex ?? user.steamHex ?? "",
    steamId: application?.steamId ?? user.steamId ?? "",
    fivemHours: application?.fivemHours?.toString() ?? "",
    rpExperience: application?.rpExperience ?? "",
    previousServers: application?.previousServers ?? "",
    playedRoles: application?.playedRoles ?? "",
    motivation: application?.motivation ?? "",
    weeklyAvailability: application?.weeklyAvailability ?? "",
    notes: application?.notes ?? "",
  };

  return (
    <div>
      <PageHeader
        eyebrow="Area personale"
        title="Richiesta di whitelist"
        description="Il questionario ufficiale per entrare a Riverside RP. Le risposte vengono valutate dallo staff competente."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Whitelist" }]}
        actions={
          application ? (
            <Badge tone={statusTone(application.status)} dot>
              {humanStatus(application.status)}
            </Badge>
          ) : (
            <Badge tone="neutral">Non inviata</Badge>
          )
        }
      />

      {params.ok && (
        <Alert tone="success" className="mb-5">
          Whitelist inviata con successo. Trovi lo stato aggiornato in questa pagina e nelle notifiche.
        </Alert>
      )}

      {!application && (
        <div className="mb-5 grid gap-3 sm:grid-cols-3">
          {[
            {
              label: "Verifica Discord",
              done: user.verificationStatus === "VERIFIED",
              href: "/dashboard",
            },
            {
              label: "Background inviato",
              done: backgroundOk,
              href: "/dashboard/background",
            },
            {
              label: "Regolamento disponibile",
              done: Boolean(regulation),
              href: "/regolamento",
            },
          ].map((item) => (
            <Link
              key={item.label}
              href={item.href}
              className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5 transition hover:border-white/15"
            >
              <span
                className={
                  item.done
                    ? "grid h-8 w-8 place-items-center rounded-lg bg-emerald-500/15 text-emerald-400"
                    : "grid h-8 w-8 place-items-center rounded-lg bg-amber-500/10 text-amber-400"
                }
              >
                {item.done ? <CheckCircle2 className="h-4 w-4" /> : <CircleAlert className="h-4 w-4" />}
              </span>
              <div>
                <p className="text-[12.5px] font-medium text-slate-200">{item.label}</p>
                <p className="text-[11px] text-slate-500">{item.done ? "Completato" : "Da completare"}</p>
              </div>
            </Link>
          ))}
        </div>
      )}

      <WhitelistForm
        questions={questions}
        application={application}
        regulation={regulation}
        initialBase={initialBase}
        canSubmit={blockers.length === 0}
        blockers={blockers}
      />

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Link
          href="/dashboard/background"
          className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 transition hover:border-brand-500/30"
        >
          <FileText className="h-5 w-5 text-brand-400" />
          <div>
            <p className="text-[12.5px] font-semibold text-white">Rivedi il background</p>
            <p className="text-[11px] text-slate-500">Storia e identità del personaggio</p>
          </div>
        </Link>
        <Link
          href="/regolamento"
          className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 transition hover:border-brand-500/30"
        >
          <ShieldCheck className="h-5 w-5 text-brand-400" />
          <div>
            <p className="text-[12.5px] font-semibold text-white">Leggi il regolamento</p>
            <p className="text-[11px] text-slate-500">Documento ufficiale della community</p>
          </div>
        </Link>
      </div>
    </div>
  );
}
