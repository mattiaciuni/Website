import Link from "next/link";
import {
  BadgeCheck,
  CalendarDays,
  CheckCircle2,
  Gamepad2,
  IdCard,
  Lock,
  Mail,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { updateProfileAction } from "@/app/actions/profile";
import { discordAvatarUrl, formatDate, humanStatus, statusTone } from "@/lib/utils";
import { Alert, Avatar, Badge, PageHeader } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Checkbox, Field, FormGrid, Input, Select, Textarea } from "@/components/ui/form";

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; errore?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  const [profile, whitelist] = await Promise.all([
    prisma.userProfile.findUnique({ where: { userId: user.id } }),
    prisma.whitelistApplication.findFirst({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
      select: { status: true },
    }),
  ]);

  const steamLocked =
    Boolean(user.steamHex) &&
    Boolean(whitelist && ["SUBMITTED", "IN_REVIEW", "INTERVIEW", "APPROVED"].includes(whitelist.status));

  return (
    <div>
      <PageHeader
        eyebrow="Area personale"
        title="Profilo"
        description="I tuoi dati personali e la tua esperienza roleplay. Le modifiche ai dati già in valutazione sono limitate."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Profilo" }]}
      />

      {params.ok && (
        <Alert tone="success" className="mb-5">
          Profilo aggiornato correttamente.
        </Alert>
      )}
      {params.errore && (
        <Alert tone="danger" className="mb-5">
          {params.errore}
        </Alert>
      )}

      <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
        <aside className="space-y-4">
          <div className="glass rounded-2xl p-5 text-center">
            <div className="flex justify-center">
              <Avatar src={discordAvatarUrl(user)} name={user.globalName || user.username} size={80} className="ring-2 ring-brand-500/30 ring-offset-2 ring-offset-ink-900" />
            </div>
            <h2 className="mt-3 text-[15px] font-semibold text-white">{user.globalName || user.username}</h2>
            <p className="text-[12px] text-slate-500">@{user.username}</p>
            <div className="mt-3 flex flex-wrap justify-center gap-1.5">
              <Badge tone={statusTone(user.verificationStatus)} dot>
                {humanStatus(user.verificationStatus)}
              </Badge>
              {user.roleNames.map((role) => (
                <Badge key={role} tone="neutral">{role}</Badge>
              ))}
            </div>
            <div className="mt-4 space-y-2 text-left">
              <div className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                <span className="flex items-center gap-1.5 text-[11px] text-slate-500">
                  <IdCard className="h-3 w-3" /> Discord ID
                </span>
                <span className="flex items-center gap-1 font-mono text-[10.5px] text-slate-300">
                  {user.discordId}
                </span>
              </div>
              <CopyButton value={user.discordId} label="Copia Discord ID" className="w-full justify-center" />
              <div className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[11px]">
                <span className="flex items-center gap-1.5 text-slate-500"><Mail className="h-3 w-3" /> Email</span>
                <span className="max-w-[150px] truncate text-slate-300">{user.email || "Non autorizzata"}</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[11px]">
                <span className="flex items-center gap-1.5 text-slate-500"><CalendarDays className="h-3 w-3" /> Registrato</span>
                <span className="text-slate-300">{formatDate(user.firstLoginAt)}</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[11px]">
                <span className="flex items-center gap-1.5 text-slate-500"><Gamepad2 className="h-3 w-3" /> Ultimo accesso</span>
                <span className="text-slate-300">{formatDate(user.lastLoginAt, true)}</span>
              </div>
            </div>
          </div>

          <div className="glass rounded-2xl p-5">
            <p className="flex items-center gap-2 text-[12.5px] font-semibold text-white">
              <ShieldCheck className="h-4 w-4 text-brand-400" /> Stato account
            </p>
            <div className="mt-3 space-y-2 text-[12px]">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Verifica Discord</span>
                <Badge tone={statusTone(user.verificationStatus)}>{humanStatus(user.verificationStatus)}</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Whitelist</span>
                <Badge tone={whitelist ? statusTone(whitelist.status) : "neutral"}>
                  {whitelist ? humanStatus(whitelist.status) : "Non inviata"}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Steam Hex</span>
                <span className="font-mono text-[10.5px] text-slate-300">{user.steamHex || "—"}</span>
              </div>
            </div>
            {user.verificationMessage && (
              <p className="mt-3 rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5 text-[11px] leading-relaxed text-slate-500">
                {user.verificationMessage}
              </p>
            )}
            {user.verificationStatus !== "VERIFIED" && (
              <Link href="/dashboard" className="mt-3 inline-flex text-[11.5px] font-medium text-brand-400 hover:text-brand-300">
                Vai alla verifica →
              </Link>
            )}
          </div>
        </aside>

        <form action={updateProfileAction} className="space-y-5">
          <section className="glass rounded-2xl p-5 sm:p-6">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-lg border border-brand-500/25 bg-brand-500/10 text-brand-300">
                <UserRound className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-[14.5px] font-semibold text-white">Dati anagrafici</h2>
                <p className="text-[11.5px] text-slate-500">Informazioni personali OOC, non visibili pubblicamente.</p>
              </div>
            </div>
            <div className="mt-5 space-y-4">
              <FormGrid>
                <Field label="Nome" htmlFor="firstName">
                  <Input id="firstName" name="firstName" defaultValue={profile?.firstName ?? ""} maxLength={80} placeholder="Mario" />
                </Field>
                <Field label="Cognome" htmlFor="lastName">
                  <Input id="lastName" name="lastName" defaultValue={profile?.lastName ?? ""} maxLength={80} placeholder="Rossi" />
                </Field>
                <Field label="Data di nascita" htmlFor="birthDate">
                  <Input id="birthDate" name="birthDate" type="date" defaultValue={profile?.birthDate ?? ""} />
                </Field>
                <Field label="Luogo di nascita" htmlFor="birthPlace">
                  <Input id="birthPlace" name="birthPlace" defaultValue={profile?.birthPlace ?? ""} placeholder="Roma" />
                </Field>
                <Field label="Residenza" htmlFor="residence">
                  <Input id="residence" name="residence" defaultValue={profile?.residence ?? ""} placeholder="Milano" />
                </Field>
                <Field label="Nazionalità" htmlFor="nationality">
                  <Input id="nationality" name="nationality" defaultValue={profile?.nationality ?? "Italiana"} />
                </Field>
                <Field label="Sesso (facoltativo)" htmlFor="gender">
                  <Select id="gender" name="gender" defaultValue={profile?.gender ?? ""}>
                    <option value="">Non specificato</option>
                    <option value="Uomo">Uomo</option>
                    <option value="Donna">Donna</option>
                    <option value="Altro">Altro</option>
                  </Select>
                </Field>
                <Field label="Telefono" htmlFor="phone">
                  <Input id="phone" name="phone" defaultValue={profile?.phone ?? user.phone ?? ""} placeholder="+39 333 1234567" />
                </Field>
              </FormGrid>
              <Field label="Bio / presentazione" htmlFor="bio" hint="Massimo 1500 caratteri.">
                <Textarea id="bio" name="bio" defaultValue={profile?.bio ?? ""} maxLength={1500} placeholder="Raccontati in poche righe…" />
              </Field>
            </div>
          </section>

          <section className="glass rounded-2xl p-5 sm:p-6">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-lg border border-brand-500/25 bg-brand-500/10 text-brand-300">
                <BadgeCheck className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-[14.5px] font-semibold text-white">Dati di gioco</h2>
                <p className="text-[11.5px] text-slate-500">Steam Hex obbligatorio per whitelist e candidature ai bandi.</p>
              </div>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field
                label="Steam Hex"
                htmlFor="steamHex"
                required
                hint="Es. 110000112345678 oppure steam:110000112345678"
              >
                <div className="relative">
                  <Input
                    id="steamHex"
                    name="steamHex"
                    defaultValue={user.steamHex ?? ""}
                    placeholder="110000112345678"
                    disabled={steamLocked}
                    className="font-mono text-[12.5px]"
                  />
                  {steamLocked && (
                    <Lock className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-amber-400" />
                  )}
                </div>
              </Field>
              <Field label="Steam ID" htmlFor="steamId" hint="17 cifre (facoltativo).">
                <Input
                  id="steamId"
                  name="steamId"
                  defaultValue={user.steamId ?? ""}
                  placeholder="76561198398822840"
                  disabled={steamLocked}
                  className="font-mono text-[12.5px]"
                />
              </Field>
            </div>
            {steamLocked && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-500/20 bg-amber-500/[0.05] p-3 text-[12px] leading-relaxed text-amber-200/90">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Lo Steam Hex è bloccato perché la tua whitelist è in valutazione o approvata. Contatta lo staff per modifiche.
              </div>
            )}
            {!user.steamHex && (
              <p className="mt-4 flex items-center gap-2 text-[12px] text-amber-300">
                <CheckCircle2 className="h-3.5 w-3.5" /> Inserisci lo Steam Hex per poter inviare la whitelist.
              </p>
            )}
          </section>

          <section className="glass rounded-2xl p-5 sm:p-6">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-lg border border-brand-500/25 bg-brand-500/10 text-brand-300">
                <Gamepad2 className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-[14.5px] font-semibold text-white">Esperienza roleplay</h2>
                <p className="text-[11.5px] text-slate-500">Aiutaci a conoscere il tuo background da giocatore.</p>
              </div>
            </div>
            <div className="mt-5 space-y-4">
              <FormGrid>
                <Field label="Ore di esperienza RP" htmlFor="rpExperienceHours">
                  <Input
                    id="rpExperienceHours"
                    name="rpExperienceHours"
                    type="number"
                    min={0}
                    max={100000}
                    defaultValue={profile?.rpExperienceHours ?? 0}
                  />
                </Field>
                <Field label="Disponibilità settimanale" htmlFor="weeklyAvailability">
                  <Input
                    id="weeklyAvailability"
                    name="weeklyAvailability"
                    defaultValue={profile?.weeklyAvailability ?? ""}
                    placeholder="Es. 15 ore, prevalentemente sera"
                  />
                </Field>
              </FormGrid>
              <Field label="Server RP precedenti" htmlFor="previousServers">
                <Textarea
                  id="previousServers"
                  name="previousServers"
                  defaultValue={profile?.previousServers ?? ""}
                  placeholder="Elenca i server in cui hai giocato, con eventuali ruoli ricoperti."
                />
              </Field>
              <Field label="Esperienza generale" htmlFor="generalExperience">
                <Textarea
                  id="generalExperience"
                  name="generalExperience"
                  defaultValue={profile?.generalExperience ?? ""}
                  placeholder="Descrivi la tua esperienza nel roleplay."
                />
              </Field>
              <Field label="Ruoli interpretati" htmlFor="playedRoles">
                <Textarea
                  id="playedRoles"
                  name="playedRoles"
                  defaultValue={profile?.playedRoles ?? ""}
                  placeholder="Es. agente LSPD, meccanico, imprenditore…"
                />
              </Field>
              <Field label="Conoscenza del regolamento" htmlFor="rulesKnowledge">
                <Textarea
                  id="rulesKnowledge"
                  name="rulesKnowledge"
                  defaultValue={profile?.rulesKnowledge ?? ""}
                  placeholder="Quanto ritieni di conoscere le regole del roleplay?"
                />
              </Field>
              <Field label="Motivazione a entrare in Riverside RP" htmlFor="motivation">
                <Textarea
                  id="motivation"
                  name="motivation"
                  defaultValue={profile?.motivation ?? ""}
                  placeholder="Cosa ti attrae di Riverside RP?"
                />
              </Field>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
            <p className="flex items-center gap-2 text-[11.5px] text-slate-500">
              <Lock className="h-3.5 w-3.5" /> I dati sono protetti e visibili solo allo staff autorizzato.
            </p>
            <Button type="submit">
              <CheckCircle2 className="h-4 w-4" /> Salva profilo
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
