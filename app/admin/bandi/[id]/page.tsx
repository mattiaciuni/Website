import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { parseJson } from "@/lib/utils";
import { PageHeader } from "@/components/ui/layout";
import { QuestionEditor, TenderEditor } from "@/components/admin/tender-editor";

export const dynamic = "force-dynamic";

export default async function AdminTenderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requirePermission("tenders.view");
  const { id } = await params;

  const tender = await prisma.tender.findUnique({
    where: { id },
    include: {
      questions: { orderBy: { order: "asc" } },
      _count: { select: { applications: true } },
    },
  });

  if (!tender) notFound();

  const editable = user.permissions.includes("tenders.manage");

  return (
    <div>
      <Link
        href="/admin/bandi"
        className="mb-4 inline-flex items-center gap-2 text-[12px] font-medium text-slate-500 transition hover:text-slate-300"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Torna ai bandi
      </Link>

      <PageHeader
        eyebrow="Gestione bando"
        title={tender.name}
        description={`${tender.category} · ${tender._count.applications} candidature ricevute · /bandi/${tender.slug}`}
      />

      <div className="grid gap-5 xl:grid-cols-[1fr_420px]">
        {editable ? (
          <TenderEditor
            tender={{
              id: tender.id,
              name: tender.name,
              category: tender.category,
              shortDescription: tender.shortDescription,
              description: tender.description,
              requirements: tender.requirements,
              slots: tender.slots,
              status: tender.status,
              isActive: tender.isActive,
              opensAt: tender.opensAt ? tender.opensAt.toISOString().slice(0, 10) : "",
              closesAt: tender.closesAt ? tender.closesAt.toISOString().slice(0, 10) : "",
              sortOrder: tender.sortOrder,
              discordRoleId: tender.discordRoleId ?? "",
              autoAssignRole: tender.autoAssignRole,
              extraInfo: tender.extraInfo ?? "",
            }}
          />
        ) : (
          <section className="glass rounded-2xl p-5 text-[12.5px] text-slate-400">
            Non hai i permessi per modificare questo bando.
          </section>
        )}

        {editable ? (
          <QuestionEditor
            tenderId={tender.id}
            questions={tender.questions.map((question) => ({
              id: question.id,
              label: question.label,
              fieldType: question.fieldType,
              options: parseJson<string[]>(question.options, []).join("\n"),
              placeholder: question.placeholder,
              helpText: question.helpText,
              required: question.required,
              order: question.order,
            }))}
          />
        ) : (
          <section className="glass rounded-2xl p-5">
            <h2 className="text-[14px] font-semibold text-white">Domande</h2>
            <ul className="mt-3 space-y-2 text-[12px] text-slate-400">
              {tender.questions.map((question, index) => (
                <li key={question.id}>
                  {index + 1}. {question.label}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
