"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { slugify } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* BANDI                                                               */
/* ------------------------------------------------------------------ */

function parseDate(value: string | undefined | null) {
  if (!value) return null;
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export async function saveTender(input: Record<string, unknown>) {
  const actor = await assertPermission("tenders.manage");

  const id = typeof input.id === "string" ? input.id : "";
  const name = String(input.name ?? "").trim();
  if (name.length < 3) return { ok: false as const, error: "Il nome del bando è troppo corto." };

  const category = String(input.category ?? "").trim() || "Attività";
  const shortDescription = String(input.shortDescription ?? "").trim();
  const description = String(input.description ?? "").trim();
  const requirements = String(input.requirements ?? "").trim();
  if (shortDescription.length < 10) {
    return { ok: false as const, error: "La descrizione breve deve avere almeno 10 caratteri." };
  }
  if (description.length < 20) {
    return { ok: false as const, error: "La descrizione deve avere almeno 20 caratteri." };
  }

  const slots = Math.max(1, Math.min(500, Number.parseInt(String(input.slots ?? "1"), 10) || 1));
  const status = String(input.status ?? "OPEN");
  if (!["OPEN", "CLOSED", "DRAFT", "ARCHIVED"].includes(status)) {
    return { ok: false as const, error: "Stato del bando non valido." };
  }

  const data = {
    name,
    category,
    shortDescription,
    description,
    requirements,
    slots,
    status,
    isActive: input.isActive !== false && input.isActive !== "false",
    opensAt: parseDate(input.opensAt as string | undefined),
    closesAt: parseDate(input.closesAt as string | undefined),
    sortOrder: Number.parseInt(String(input.sortOrder ?? "0"), 10) || 0,
    discordRoleId: String(input.discordRoleId ?? "").trim() || null,
    autoAssignRole: input.autoAssignRole === true || input.autoAssignRole === "true",
    extraInfo: String(input.extraInfo ?? "").trim() || null,
  };

  if (id) {
    const existing = await prisma.tender.findUnique({ where: { id } });
    if (!existing) return { ok: false as const, error: "Bando non trovato." };

    await prisma.tender.update({ where: { id }, data });
    await logAudit({
      actorId: actor.id,
      action: "tender_updated",
      entityType: "tender",
      entityId: id,
      meta: { name, status, slots },
    });
    revalidatePath("/admin/bandi");
    revalidatePath(`/admin/bandi/${id}`);
    revalidatePath("/bandi");
    revalidatePath(`/bandi/${existing.slug}`);
    return { ok: true as const, id };
  }

  const baseSlug = slugify(name) || `bando-${Date.now()}`;
  let slug = baseSlug;
  let counter = 1;
  while (await prisma.tender.findUnique({ where: { slug } })) {
    slug = `${baseSlug}-${++counter}`;
  }

  const created = await prisma.tender.create({
    data: { ...data, slug, requirements: requirements || "Nessun requisito specificato." },
  });

  await logAudit({
    actorId: actor.id,
    action: "tender_created",
    entityType: "tender",
    entityId: created.id,
    meta: { name, slug },
  });

  revalidatePath("/admin/bandi");
  revalidatePath("/bandi");
  return { ok: true as const, id: created.id };
}

export async function toggleTenderStatus(id: string) {
  const actor = await assertPermission("tenders.manage");
  const tender = await prisma.tender.findUnique({ where: { id } });
  if (!tender) return { ok: false as const, error: "Bando non trovato." };

  const nextStatus = tender.status === "OPEN" ? "CLOSED" : "OPEN";
  await prisma.tender.update({ where: { id }, data: { status: nextStatus } });

  await logAudit({
    actorId: actor.id,
    action: "tender_status_changed",
    entityType: "tender",
    entityId: id,
    meta: { from: tender.status, to: nextStatus },
  });

  revalidatePath("/admin/bandi");
  revalidatePath("/bandi");
  revalidatePath(`/bandi/${tender.slug}`);
  return { ok: true as const, status: nextStatus };
}

export async function deleteTender(id: string) {
  const actor = await assertPermission("tenders.manage");
  const tender = await prisma.tender.findUnique({
    where: { id },
    include: { _count: { select: { applications: true } } },
  });
  if (!tender) return { ok: false as const, error: "Bando non trovato." };
  if (tender._count.applications > 0) {
    return {
      ok: false as const,
      error: "Il bando ha candidature: archivialo invece di eliminarlo.",
    };
  }

  await prisma.tender.delete({ where: { id } });
  await logAudit({
    actorId: actor.id,
    action: "tender_deleted",
    entityType: "tender",
    entityId: id,
    meta: { name: tender.name, slug: tender.slug },
  });

  revalidatePath("/admin/bandi");
  revalidatePath("/bandi");
  return { ok: true as const };
}

export async function saveTenderQuestion(input: Record<string, unknown>) {
  const actor = await assertPermission("tenders.manage");
  const tenderId = String(input.tenderId ?? "");
  const tender = await prisma.tender.findUnique({ where: { id: tenderId } });
  if (!tender) return { ok: false as const, error: "Bando non trovato." };

  const id = typeof input.id === "string" ? input.id : "";
  const label = String(input.label ?? "").trim();
  if (label.length < 3) return { ok: false as const, error: "La domanda è troppo corta." };

  const fieldType = String(input.fieldType ?? "TEXTAREA");
  if (!["TEXT", "TEXTAREA", "NUMBER", "URL", "SELECT", "CHECKBOX"].includes(fieldType)) {
    return { ok: false as const, error: "Tipo campo non valido." };
  }

  const options = String(input.options ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 20);

  const data = {
    label,
    fieldType,
    options: JSON.stringify(options),
    placeholder: String(input.placeholder ?? "").trim() || null,
    helpText: String(input.helpText ?? "").trim() || null,
    required: input.required === true || input.required === "true",
    order: Number.parseInt(String(input.order ?? "0"), 10) || 0,
  };

  if (id) {
    const existing = await prisma.tenderQuestion.findUnique({ where: { id } });
    if (!existing || existing.tenderId !== tenderId) {
      return { ok: false as const, error: "Domanda non trovata." };
    }
    await prisma.tenderQuestion.update({ where: { id }, data });
  } else {
    const baseKey = slugify(label).slice(0, 40) || `domanda-${Date.now()}`;
    let key = baseKey;
    let counter = 1;
    while (
      await prisma.tenderQuestion.findUnique({ where: { tenderId_key: { tenderId, key } } })
    ) {
      key = `${baseKey}-${++counter}`;
    }
    const count = await prisma.tenderQuestion.count({ where: { tenderId } });
    await prisma.tenderQuestion.create({
      data: { ...data, tenderId, key, order: data.order || count },
    });
  }

  await logAudit({
    actorId: actor.id,
    action: id ? "tender_question_updated" : "tender_question_created",
    entityType: "tender",
    entityId: tenderId,
    meta: { label },
  });

  revalidatePath(`/admin/bandi/${tenderId}`);
  revalidatePath(`/bandi/${tender.slug}`);
  return { ok: true as const };
}

export async function deleteTenderQuestion(id: string) {
  const actor = await assertPermission("tenders.manage");
  const question = await prisma.tenderQuestion.findUnique({
    where: { id },
    include: { tender: { select: { id: true, slug: true } } },
  });
  if (!question) return { ok: false as const, error: "Domanda non trovata." };

  await prisma.tenderQuestion.delete({ where: { id } });
  await logAudit({
    actorId: actor.id,
    action: "tender_question_deleted",
    entityType: "tender",
    entityId: question.tender.id,
    meta: { label: question.label },
  });

  revalidatePath(`/admin/bandi/${question.tender.id}`);
  revalidatePath(`/bandi/${question.tender.slug}`);
  return { ok: true as const };
}

/* ------------------------------------------------------------------ */
/* REGOLAMENTO                                                         */
/* ------------------------------------------------------------------ */

export async function publishRegulation(input: { id: string; publish: boolean }) {
  const actor = await assertPermission("regulations.manage");
  const regulation = await prisma.regulation.findUnique({ where: { id: input.id } });
  if (!regulation) return { ok: false as const, error: "Regolamento non trovato." };

  if (input.publish) {
    await prisma.$transaction([
      prisma.regulation.updateMany({ data: { isPublished: false } }),
      prisma.regulation.update({
        where: { id: regulation.id },
        data: { isPublished: true, publishedAt: regulation.publishedAt ?? new Date() },
      }),
    ]);
  } else {
    await prisma.regulation.update({ where: { id: regulation.id }, data: { isPublished: false } });
  }

  await logAudit({
    actorId: actor.id,
    action: input.publish ? "regulation_published" : "regulation_unpublished",
    entityType: "regulation",
    entityId: regulation.id,
    meta: { version: regulation.version },
  });

  revalidatePath("/admin/regolamento");
  revalidatePath("/regolamento");
  return { ok: true as const };
}

export async function createRegulationVersion(input: {
  version: string;
  title: string;
  sections: { title: string; content: string }[];
}) {
  const actor = await assertPermission("regulations.manage");
  const version = input.version.trim().slice(0, 20);
  const title = input.title.trim().slice(0, 160);

  if (!version) return { ok: false as const, error: "Indica la versione." };
  if (title.length < 3) return { ok: false as const, error: "Titolo troppo corto." };
  if (!Array.isArray(input.sections) || input.sections.length === 0) {
    return { ok: false as const, error: "Aggiungi almeno una sezione." };
  }

  const exists = await prisma.regulation.findUnique({ where: { version } });
  if (exists) return { ok: false as const, error: "Questa versione esiste già." };

  const cleanSections = input.sections
    .map((section) => ({
      title: section.title.trim().slice(0, 160),
      content: section.content.trim().slice(0, 20000),
    }))
    .filter((section) => section.title && section.content);

  if (cleanSections.length === 0) {
    return { ok: false as const, error: "Le sezioni devono avere titolo e contenuto." };
  }

  const created = await prisma.regulation.create({
    data: {
      version,
      title,
      isPublished: false,
      sections: {
        create: cleanSections.map((section, index) => ({
          title: section.title,
          content: section.content,
          order: index,
        })),
      },
    },
  });

  await logAudit({
    actorId: actor.id,
    action: "regulation_version_created",
    entityType: "regulation",
    entityId: created.id,
    meta: { version },
  });

  revalidatePath("/admin/regolamento");
  return { ok: true as const, id: created.id };
}

export async function updateRegulationSection(input: {
  id: string;
  title: string;
  content: string;
}) {
  const actor = await assertPermission("regulations.manage");
  const section = await prisma.regulationSection.findUnique({ where: { id: input.id } });
  if (!section) return { ok: false as const, error: "Sezione non trovata." };

  await prisma.regulationSection.update({
    where: { id: input.id },
    data: {
      title: input.title.trim().slice(0, 160) || section.title,
      content: input.content.trim().slice(0, 20000) || section.content,
    },
  });

  await logAudit({
    actorId: actor.id,
    action: "regulation_section_updated",
    entityType: "regulation_section",
    entityId: input.id,
    meta: { regulationId: section.regulationId },
  });

  revalidatePath("/admin/regolamento");
  revalidatePath(`/admin/regolamento/${section.regulationId}`);
  revalidatePath("/regolamento");
  return { ok: true as const };
}

/* ------------------------------------------------------------------ */
/* RUOLI E PERMESSI                                                    */
/* ------------------------------------------------------------------ */

export async function toggleRolePermission(input: {
  roleId: string;
  permissionId: string;
  enabled: boolean;
}) {
  const actor = await assertPermission("roles.manage");
  const [role, permission] = await Promise.all([
    prisma.role.findUnique({ where: { id: input.roleId } }),
    prisma.permission.findUnique({ where: { id: input.permissionId } }),
  ]);
  if (!role || !permission) return { ok: false as const, error: "Ruolo o permesso non trovato." };

  if (role.key === "FOUNDER" && !input.enabled) {
    return {
      ok: false as const,
      error: "Il ruolo Founder deve mantenere tutti i permessi.",
    };
  }

  if (input.enabled) {
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: role.id, permissionId: permission.id } },
      update: {},
      create: { roleId: role.id, permissionId: permission.id },
    });
  } else {
    await prisma.rolePermission.deleteMany({
      where: { roleId: role.id, permissionId: permission.id },
    });
  }

  await logAudit({
    actorId: actor.id,
    action: input.enabled ? "role_permission_added" : "role_permission_removed",
    entityType: "role",
    entityId: role.id,
    meta: { role: role.key, permission: permission.key },
  });

  revalidatePath("/admin/ruoli");
  return { ok: true as const };
}

export async function updateRoleDiscordMapping(input: {
  roleId: string;
  discordRoleId: string;
}) {
  const actor = await assertPermission("roles.manage");
  const role = await prisma.role.findUnique({ where: { id: input.roleId } });
  if (!role) return { ok: false as const, error: "Ruolo non trovato." };

  await prisma.role.update({
    where: { id: role.id },
    data: { discordRoleId: input.discordRoleId.trim().slice(0, 40) || null },
  });

  await logAudit({
    actorId: actor.id,
    action: "role_discord_mapping_updated",
    entityType: "role",
    entityId: role.id,
    meta: { discordRoleId: input.discordRoleId || null },
  });

  revalidatePath("/admin/ruoli");
  return { ok: true as const };
}
