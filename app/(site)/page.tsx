import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  CalendarCheck2,
  CheckCircle2,
  ChevronRight,
  Compass,
  FileText,
  Fingerprint,
  Gavel,
  Globe2,
  HeartHandshake,
  LayoutGrid,
  LockKeyhole,
  MapPin,
  Sparkles,
  UserRoundCheck,
  Users,
} from "lucide-react";
import { prisma } from "@/lib/db";
import { config } from "@/lib/config";
import { getSessionUser } from "@/lib/auth";
import { openTenderWhere } from "@/lib/tenders";
import { countLabel, formatDate } from "@/lib/utils";
import { buttonClass } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SectionHeading, StatCard } from "@/components/ui/layout";
import { TenderCard } from "@/components/site/tender-card";
import { DiscordIcon } from "@/components/site/social-icons";

export default async function HomePage() {
  const [user, users, whitelistApproved, applicationCount, tenders, news] = await Promise.all([
    getSessionUser(),
    prisma.user.count(),
    prisma.whitelistApplication.count({ where: { status: "APPROVED" } }),
    prisma.tenderApplication.count({ where: { status: { not: "DRAFT" } } }),
    prisma.tender.findMany({
      where: openTenderWhere(),
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        slug: true,
        name: true,
        category: true,
        shortDescription: true,
        slots: true,
        closesAt: true,
        logoUrl: true,
      },
    }),
    prisma.newsPost.findMany({
      where: { isPublished: true },
      orderBy: { publishedAt: "desc" },
      take: 3,
      select: { id: true, slug: true, title: true, excerpt: true, publishedAt: true },
    }),
  ]);

  const approvedGroups = tenders.length
    ? await prisma.tenderApplication.groupBy({
        by: ["tenderId"],
        where: { tenderId: { in: tenders.map((t) => t.id) }, status: "APPROVED" },
        _count: { _all: true },
      })
    : [];
  const approvedByTender = new Map(approvedGroups.map((g) => [g.tenderId, g._count._all]));

  const totalSlots = tenders.reduce((acc, t) => {
    const remaining = Math.max(0, t.slots - (approvedByTender.get(t.id) ?? 0));
    return acc + remaining;
  }, 0);

  const categoryCounts = tenders.reduce<Record<string, number>>((acc, t) => {
    acc[t.category] = (acc[t.category] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <>
      {/* ---------------------------------------------------------------- HERO */}
      <section className="relative overflow-hidden border-b border-white/[0.05]">
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(20,63,134,0.35),transparent_62%)]" />
          <div className="absolute inset-0 grid-bg mask-fade-bottom opacity-50" />
          <div className="absolute left-1/2 top-[-220px] h-[560px] w-[980px] -translate-x-1/2 rounded-full bg-brand-600/20 blur-[130px]" />
          <div className="absolute -left-24 top-1/3 h-72 w-72 rounded-full bg-cyan-500/[0.07] blur-[100px]" />
        </div>

        <div className="container-page relative pb-20 pt-16 sm:pt-20 lg:pb-28 lg:pt-24">
          <div className="grid items-center gap-14 lg:grid-cols-[1.06fr_0.94fr]">
            <div className="animate-fade-up">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="brand" dot>
                  Server FiveM · Serious RP
                </Badge>
                <Badge tone="success" dot>
                  Whitelist aperte
                </Badge>
              </div>

              <h1 className="mt-6 font-display text-[52px] font-semibold uppercase leading-[0.9] tracking-[0.01em] text-white sm:text-[70px] lg:text-[86px]">
                Riverside
                <span className="mt-1 block text-gradient-brand">Roleplay</span>
              </h1>

              <p className="mt-6 text-xl font-medium text-slate-200 sm:text-[22px]">
                La tua storia. Le tue scelte. La tua città.
              </p>
              <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-slate-400 sm:text-base">
                Entra a far parte di Riverside RP, costruisci il tuo personaggio, scrivi la tua
                storia e diventa protagonista di una nuova realtà Roleplay. Un portale completo per
                whitelist, bandi e appuntamenti con le fazioni della città.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link
                  href={user ? "/dashboard" : "/api/auth/discord/login"}
                  className={buttonClass({ variant: "discord", size: "lg" })}
                >
                  <DiscordIcon className="h-5 w-5" />
                  {user ? "Vai alla dashboard" : "Accedi con Discord"}
                </Link>
                <Link
                  href={user ? "/dashboard/whitelist" : "/login?next=/dashboard/whitelist"}
                  className={buttonClass({ size: "lg" })}
                >
                  <Fingerprint className="h-5 w-5" />
                  Richiedi whitelist
                </Link>
                <Link
                  href="/bandi"
                  className={buttonClass({ variant: "secondary", size: "lg" })}
                  aria-label="Scopri i bandi"
                >
                  <LayoutGrid className="h-5 w-5" />
                  Scopri i bandi
                </Link>
              </div>

              <div className="mt-10 grid max-w-lg grid-cols-3 divide-x divide-white/[0.08] rounded-xl border border-white/[0.07] bg-white/[0.02]">
                {[
                  { value: users, label: "Cittadini registrati" },
                  { value: tenders.length, label: "Bandi aperti" },
                  { value: whitelistApproved, label: "Whitelist approvate" },
                ].map((stat) => (
                  <div key={stat.label} className="px-4 py-3.5">
                    <p className="text-xl font-semibold text-white">{stat.value}</p>
                    <p className="mt-0.5 text-[10px] font-semibold uppercase leading-tight tracking-[0.1em] text-slate-500">
                      {stat.label}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Pannello accesso */}
            <div className="relative animate-fade-up [animation-delay:120ms]">
              <div className="absolute -inset-6 -z-10 rounded-[36px] bg-gradient-to-b from-brand-500/20 via-transparent to-transparent blur-2xl" />
              <div className="glass-strong relative overflow-hidden rounded-3xl ring-glow">
                <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-brand-400 to-cyan-500 text-[13px] font-bold text-white">
                      RP
                    </span>
                    <div>
                      <p className="text-[13px] font-semibold text-white">Riverside RP</p>
                      <p className="text-[10px] uppercase tracking-[0.14em] text-slate-500">
                        Portale ufficiale
                      </p>
                    </div>
                  </div>
                  <Badge tone="success" dot>
                    Online
                  </Badge>
                </div>

                <div className="relative h-40 overflow-hidden border-b border-white/[0.07] bg-[radial-gradient(ellipse_at_bottom,rgba(47,141,255,.28),transparent_70%)]">
                  <div className="absolute inset-0 grid-bg opacity-40" />
                  <svg
                    viewBox="0 0 600 200"
                    className="absolute bottom-0 left-0 w-full text-ink-950"
                    fill="currentColor"
                    aria-hidden
                  >
                    <path d="M0 200V150h22v-24h18v-30h16v54h20V95h14V70h18v80h24v-34h16v-42h12v76h26V88h20V58h16v92h30v-40h14v-26h18v66h28v-52h16v-34h14v86h34v-24h16v-46h16v70h26v-36h20v-60h14v96h26v-32h16v-38h18v70h30V96h14V66h18v84h22v-30h16v-40h16v70h26v-26h18v-50h14v76h30v-36h16v-30h18v66h26v-22h20V60h14v90h26v-40h16v-18h18v58h24v-30h16v-34h18v64h30v-20h16v-26h18v46h24v-24h16v-32h16v56h30v-18h16v-22h18v40h20v-30h16v-24h18v54h24v-16h16v-26h18v42h30v-20h16v-20h18v40h24v-18h16v-16h18v34h22v-10h16v-10h18v20H0Z" />
                  </svg>
                  <div className="absolute inset-0 bg-gradient-to-t from-ink-900 via-transparent to-transparent" />
                  <div className="absolute left-5 top-5">
                    <p className="font-display text-[26px] font-medium uppercase leading-none tracking-wide text-white">
                      Los Santos
                    </p>
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-400">
                      <MapPin className="h-3 w-3 text-brand-400" /> Riverside County
                    </p>
                  </div>
                  <div className="absolute bottom-4 right-4 flex gap-2">
                    <span className="rounded-lg border border-white/10 bg-ink-950/60 px-2.5 py-1 text-[10px] font-semibold text-slate-200 backdrop-blur">
                      {tenders.length} bandi
                    </span>
                    <span className="rounded-lg border border-white/10 bg-ink-950/60 px-2.5 py-1 text-[10px] font-semibold text-slate-200 backdrop-blur">
                      {totalSlots} posti
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5 p-5">
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500">
                    Come entrare in città
                  </p>
                  {[
                    { icon: DiscordIcon, label: "Accedi con Discord", note: "Un click, nessuna password" },
                    { icon: BadgeCheck, label: "Verifica automatica", note: "Controllo ruoli e presenza" },
                    { icon: FileText, label: "Background del personaggio", note: "Salvataggio automatico" },
                    { icon: CalendarCheck2, label: "Whitelist e bandi", note: "Tutto dal portale" },
                  ].map((step, i) => (
                    <div
                      key={step.label}
                      className="flex items-center gap-3 rounded-xl border border-transparent px-2.5 py-2 transition hover:border-white/[0.07] hover:bg-white/[0.025]"
                    >
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.04] text-brand-300">
                        <step.icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[12.5px] font-medium text-slate-200">{step.label}</p>
                        <p className="text-[11px] text-slate-500">{step.note}</p>
                      </div>
                      <span className="text-[10px] font-semibold text-slate-600">0{i + 1}</span>
                    </div>
                  ))}
                  <Link
                    href={user ? "/dashboard" : "/login"}
                    className={buttonClass({ className: "mt-3 w-full" })}
                  >
                    {user ? "Apri la dashboard" : "Inizia ora"} <ArrowRight className="h-4 w-4" />
                  </Link>
                  <p className="pt-1 text-center text-[10.5px] text-slate-600">
                    Richiesto un account Discord · accesso sicuro OAuth2
                  </p>
                </div>
              </div>

              <div className="glass absolute -left-5 bottom-24 hidden items-center gap-2.5 rounded-xl px-3.5 py-2.5 shadow-card sm:flex">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-500/15 text-emerald-400">
                  <LockKeyhole className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-[11px] font-semibold text-white">Verifica sicura</p>
                  <p className="text-[10px] text-slate-500">Ruoli Discord controllati</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------- STATS */}
      <section className="container-page -mt-px py-12">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Cittadini registrati" value={users} icon={Users} hint="Community del portale" />
          <StatCard label="Bandi aperti" value={tenders.length} icon={LayoutGrid} tone="success" hint={`${totalSlots} posti disponibili`} />
          <StatCard label="Candidature inviate" value={applicationCount} icon={FileText} tone="warning" hint="Bandi e attività" />
          <StatCard label="Whitelist approvate" value={whitelistApproved} icon={UserRoundCheck} tone="info" hint="Cittadini ammessi" />
        </div>
      </section>

      {/* ---------------------------------------------------------- CHI SIAMO */}
      <section className="container-page py-16 sm:py-20">
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div>
            <SectionHeading
              eyebrow="Chi siamo"
              title="Una città viva, costruita dalle storie dei suoi cittadini"
              description="Riverside RP è un progetto roleplay italiano che mette al centro la qualità della scena, il rispetto della community e la coerenza dei personaggi. Nessun protagonismo forzato: solo storie che meritano di essere raccontate."
            />
            <div className="mt-7 space-y-4">
              {[
                {
                  icon: Compass,
                  title: "Un mondo persistente",
                  text: "Ogni scelta ha conseguenze. Le alleanze, i debiti, le rivalità e la reputazione costruiscono la vita del tuo personaggio.",
                },
                {
                  icon: HeartHandshake,
                  title: "Community prima di tutto",
                  text: "Staff formato, canali di supporto e un regolamento chiaro per garantire un ambiente maturo e inclusivo.",
                },
                {
                  icon: Gavel,
                  title: "Regole chiare, applicate",
                  text: "La whitelist non è una formalità: serve a proteggere la qualità del roleplay e il tempo di chi gioca.",
                },
              ].map((item) => (
                <div key={item.title} className="flex gap-4">
                  <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-brand-500/20 bg-brand-500/[0.07] text-brand-300">
                    <item.icon size={18} />
                  </span>
                  <div>
                    <p className="text-[14px] font-semibold text-white">{item.title}</p>
                    <p className="mt-1 text-[13px] leading-relaxed text-slate-400">{item.text}</p>
                  </div>
                </div>
              ))}
            </div>
            <Link href="/chi-siamo" className={buttonClass({ variant: "outline", className: "mt-7" })}>
              Scopri il progetto <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="relative">
            <div className="pointer-events-none absolute -inset-4 -z-10 rounded-[32px] bg-gradient-to-br from-brand-500/10 via-transparent to-cyan-500/10 blur-2xl" />
            <div className="glass overflow-hidden rounded-3xl">
              <div className="relative h-64 overflow-hidden bg-[linear-gradient(160deg,#0c1523_0%,#12305c_55%,#0b1420_100%)]">
                <div className="absolute inset-0 grid-bg opacity-30" />
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_20%,rgba(47,141,255,.4),transparent_55%)]" />
                <svg viewBox="0 0 600 260" className="absolute bottom-0 w-full text-ink-950/90" fill="currentColor">
                  <path d="M0 260V200h30v-40h20v-26h24v66h30v-30h26v-58h20v88h34v-44h22v-38h26v82h32v-60h20v-36h24v96h36v-50h26v-28h20v78h30v-36h24v-52h20v88h34v-30h26v-26h22v56h30v-40h24v-20h20v60h30v-30h26v-40h22v70h32v-50h24v-26h20v76h34v-34h26v-46h22v80h32v-28h26v-32h20v60h28v-40h24v-20h22v60H0Z" />
                </svg>
                <div className="absolute left-6 top-6 flex items-center gap-2 rounded-full border border-white/15 bg-ink-950/50 px-3 py-1.5 backdrop-blur">
                  <span className="h-1.5 w-1.5 animate-pulseSoft rounded-full bg-emerald-400" />
                  <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-200">
                    Riverside County
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-3 divide-x divide-white/[0.07] border-t border-white/[0.07]">
                {[
                  { value: "20", label: "Bandi attivi" },
                  { value: "6", label: "Categorie" },
                  { value: "24/7", label: "Community" },
                ].map((s) => (
                  <div key={s.label} className="p-4 text-center">
                    <p className="font-display text-xl font-medium text-white">{s.value}</p>
                    <p className="mt-0.5 text-[10px] uppercase tracking-[0.1em] text-slate-500">{s.label}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="glass absolute -bottom-6 left-6 right-6 rounded-2xl p-4 shadow-card">
              <div className="flex items-start gap-3">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-500/15 text-brand-300">
                  <Sparkles className="h-4 w-4" />
                </span>
                <p className="text-[12.5px] leading-relaxed text-slate-300">
                  “Non entri in un server. Entri in una città dove le tue scelte lasciano il segno.”
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* --------------------------------------------------------- PERCHÉ NOI */}
      <section className="border-y border-white/[0.05] bg-white/[0.012] py-16 sm:py-20">
        <div className="container-page">
          <SectionHeading
            eyebrow="Perché Riverside"
            title="Tutto ciò che serve per vivere un roleplay di qualità"
            description="Strumenti reali, processi trasparenti e un'organizzazione pensata per la community."
            align="center"
          />
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: BadgeCheck,
                title: "Whitelist seria",
                text: "Background, questionario e colloquio: ogni cittadino è valutato dallo staff.",
              },
              {
                icon: Globe2,
                title: "20 bandi reali",
                text: "Attività, fazioni e staff con moduli dedicati e candidature tracciate.",
              },
              {
                icon: CalendarCheck2,
                title: "Appuntamenti",
                text: "Prenota EMS e LSPD con calendario, slot esclusivi e notifiche automatiche.",
              },
              {
                icon: LockKeyhole,
                title: "Portale sicuro",
                text: "OAuth2 Discord, permessi verificati lato server e registro operazioni.",
              },
            ].map((f, i) => (
              <div
                key={f.title}
                className="card-hover glass relative overflow-hidden rounded-2xl p-5"
              >
                <span className="absolute right-4 top-4 text-[11px] font-semibold text-slate-700">
                  0{i + 1}
                </span>
                <span className="grid h-11 w-11 place-items-center rounded-xl border border-brand-500/20 bg-brand-500/[0.08] text-brand-300">
                  <f.icon size={20} />
                </span>
                <h3 className="mt-4 text-[14.5px] font-semibold text-white">{f.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-slate-400">{f.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------- OPPORTUNITÀ */}
      <section className="container-page py-16 sm:py-20">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <SectionHeading
            eyebrow="Opportunità"
            title="Trova il tuo posto in città"
            description="Ogni attività e fazione ha requisiti e domande dedicate. Scegli la tua strada e invia la candidatura."
          />
          <Link href="/bandi" className={buttonClass({ variant: "secondary", size: "sm" })}>
            Tutti i bandi <ChevronRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { key: "Attività", icon: Compass, desc: "Locali, officine, negozi e servizi." },
            { key: "Giustizia", icon: Gavel, desc: "LSPD e studio legale." },
            { key: "Sanità", icon: HeartHandshake, desc: "EMS e servizi sanitari." },
            { key: "Staff", icon: Users, desc: "Staff e supporto alla community." },
          ].map((cat) => (
            <Link
              key={cat.key}
              href={`/bandi?categoria=${encodeURIComponent(cat.key)}`}
              className="group relative overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.02] p-5 transition hover:border-brand-500/30 hover:bg-white/[0.035]"
            >
              <div className="flex items-center justify-between">
                <span className="grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-white/[0.03] text-slate-300 transition group-hover:border-brand-500/30 group-hover:text-brand-300">
                  <cat.icon size={18} />
                </span>
                <span className="text-[11px] font-semibold text-slate-500">
                  {countLabel(categoryCounts[cat.key] ?? 0, "bando", "bandi")}
                </span>
              </div>
              <p className="mt-4 text-[14px] font-semibold text-white">{cat.key}</p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-slate-500">{cat.desc}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-[12px] font-medium text-brand-400 opacity-0 transition group-hover:opacity-100">
                Esplora <ArrowRight className="h-3 w-3" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------------- BANDI */}
      <section className="border-y border-white/[0.05] bg-white/[0.012] py-16 sm:py-20">
        <div className="container-page">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <SectionHeading
              eyebrow="Bandi aperti"
              title="Le opportunità del momento"
              description="Candidature reali, numerate e gestite dallo staff competente."
            />
            <Link href="/bandi" className={buttonClass({ variant: "outline", size: "sm" })}>
              Vedi tutti <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {tenders.length === 0 ? (
            <div className="mt-8 rounded-2xl border border-dashed border-white/10 px-6 py-14 text-center">
              <p className="text-sm font-semibold text-slate-200">Nessun bando aperto in questo momento</p>
              <p className="mt-1 text-[13px] text-slate-500">
                Torna presto: lo staff pubblica nuove opportunità periodicamente.
              </p>
            </div>
          ) : (
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {tenders.slice(0, 6).map((tender) => (
                <TenderCard
                  key={tender.id}
                  tender={{ ...tender, approved: approvedByTender.get(tender.id) ?? 0 }}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ------------------------------------------------------------- NEWS */}
      <section className="container-page py-16 sm:py-20">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <SectionHeading
            eyebrow="Ultime novità"
            title="Aggiornamenti dalla città"
            description="Comunicazioni ufficiali, aperture e novità del portale."
          />
        </div>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {news.map((post) => (
            <Link
              key={post.id}
              href={`/novita/${post.slug}`}
              className="group card-hover glass flex flex-col rounded-2xl p-5"
            >
              <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.1em] text-brand-400">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-400" />
                {formatDate(post.publishedAt)}
              </div>
              <h3 className="mt-3 text-[15px] font-semibold leading-snug text-white transition group-hover:text-brand-200">
                {post.title}
              </h3>
              <p className="mt-2 line-clamp-3 text-[13px] leading-relaxed text-slate-400">{post.excerpt}</p>
              <span className="mt-auto pt-4 inline-flex items-center gap-1 text-[12px] font-medium text-slate-400 transition group-hover:text-brand-300">
                Leggi <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* --------------------------------------------------------- COME ENTRARE */}
      <section className="border-y border-white/[0.05] bg-[linear-gradient(180deg,rgba(13,20,32,.7),rgba(5,7,12,1))] py-16 sm:py-20">
        <div className="container-page">
          <SectionHeading
            eyebrow="Come entrare"
            title="Dalla candidatura alla tua prima scena"
            description="Quattro passaggi chiari, tracciati e sicuri."
            align="center"
          />
          <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: DiscordIcon,
                title: "Accedi con Discord",
                text: "Autorizza il portale con OAuth2. Nessuna password aggiuntiva.",
                link: "/login",
                cta: "Accedi",
              },
              {
                icon: BadgeCheck,
                title: "Verifica l'account",
                text: "Controlliamo automaticamente la tua presenza e i ruoli nel Discord ufficiale.",
                link: "/dashboard",
                cta: "Verifica",
              },
              {
                icon: FileText,
                title: "Scrivi il background",
                text: "Compila la storia del personaggio con salvataggio automatico delle bozze.",
                link: "/dashboard/background",
                cta: "Inizia",
              },
              {
                icon: UserRoundCheck,
                title: "Invia la whitelist",
                text: "Rispondi al questionario, accetta il regolamento e attendi la valutazione.",
                link: "/dashboard/whitelist",
                cta: "Richiedi",
              },
            ].map((step, i) => (
              <div key={step.title} className="relative">
                {i < 3 && (
                  <span className="absolute left-1/2 top-6 hidden h-px w-full bg-gradient-to-r from-brand-500/30 to-transparent lg:block" />
                )}
                <div className="glass relative rounded-2xl p-5">
                  <div className="flex items-center justify-between">
                    <span className="grid h-11 w-11 place-items-center rounded-xl border border-brand-500/20 bg-brand-500/[0.08] text-brand-300">
                      <step.icon size={20} />
                    </span>
                    <span className="font-display text-2xl font-medium text-white/10">0{i + 1}</span>
                  </div>
                  <h3 className="mt-4 text-[14px] font-semibold text-white">{step.title}</h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-slate-400">{step.text}</p>
                  <Link
                    href={step.link}
                    className="mt-4 inline-flex items-center gap-1 text-[12px] font-medium text-brand-400 transition hover:text-brand-300"
                  >
                    {step.cta} <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------------- CTA */}
      <section className="container-page py-16 sm:py-20">
        <div className="relative overflow-hidden rounded-3xl border border-brand-500/25 bg-[linear-gradient(120deg,#0a1220_0%,#102b52_55%,#0b1b33_100%)] p-8 sm:p-12">
          <div className="pointer-events-none absolute inset-0 grid-bg opacity-20" />
          <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-brand-500/20 blur-3xl" />
          <div className="relative grid items-center gap-8 lg:grid-cols-[1.4fr_auto]">
            <div>
              <Badge tone="brand" dot>
                Community Discord
              </Badge>
              <h2 className="mt-4 font-display text-3xl font-medium uppercase tracking-wide text-white sm:text-4xl">
                La città ti aspetta
              </h2>
              <p className="mt-3 max-w-2xl text-[14.5px] leading-relaxed text-slate-300">
                Entra nel Discord ufficiale per conoscere lo staff, seguire gli annunci e iniziare il
                tuo percorso a Riverside RP. La whitelist è aperta: è il momento di scrivere la tua storia.
              </p>
              <div className="mt-3 flex items-center gap-2 text-[12px] text-slate-400">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                Verifica automatica dei ruoli Discord
              </div>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:flex-col">
              <Link href="/login" className={buttonClass({ variant: "discord", size: "lg" })}>
                <DiscordIcon className="h-5 w-5" /> Accedi con Discord
              </Link>
              <Link href="/bandi" className={buttonClass({ variant: "secondary", size: "lg" })}>
                Esplora i bandi <ArrowRight className="h-4 w-4" />
              </Link>
              {config.community.invite && (
                <a
                  href={config.community.invite}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-center text-[12px] text-slate-400 underline-offset-4 hover:text-slate-200 hover:underline"
                >
                  Apri il server Discord
                </a>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
